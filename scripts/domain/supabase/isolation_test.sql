-- No outsider reads, writes, changes or deletes a row of another tenant, in any table of an exposed schema.
-- Finds the tables itself. A new table fails until it has row level security and a row for tenants A and B below.
-- Copy to supabase/tests/, edit the marked part, run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- ---- Edit from here ------------------------------------------------------------------------------------
create temp table exposed as select unnest(array['public']::regnamespace[]) as schema;

-- Tables whose tenant column has another name. Null: belongs to no tenant, everybody may read it, nobody writes.
create temp table exception (relation regclass, tenant_column text);
insert into exception values ('public.tenants', 'id');

\set tenant_a '''aaaaaaaa-0000-0000-0000-000000000000'''
\set tenant_b '''bbbbbbbb-0000-0000-0000-000000000000'''
\set owner_a '''a0000000-0000-0000-0000-000000000001'''
\set owner_b '''b0000000-0000-0000-0000-000000000001'''
insert into auth.users (id, email) values (:owner_a, 'owner-a@example.com'), (:owner_b, 'owner-b@example.com');

insert into public.tenants (id, name) values (:tenant_a, 'A'), (:tenant_b, 'B');
insert into public.memberships (tenant_id, user_id, role) values
  (:tenant_a, :owner_a, 'owner'), (:tenant_b, :owner_b, 'owner');
insert into public.projects (tenant_id, title, created_by) values
  (:tenant_a, 'A', :owner_a), (:tenant_b, 'B', :owner_b);
-- ---- to here -------------------------------------------------------------------------------------------

create temp table outsider (name text, role text, id text);
insert into outsider values
  ('a visitor', 'anon', null),
  ('a token without a user', 'authenticated', null),
  ('a user without a tenant', 'authenticated', 'c0000000-0000-0000-0000-000000000001'),
  ('the owner of B', 'authenticated', :owner_b);

create temp table target as
  select c.oid::regclass as relation, c.relkind in ('r', 'p') as is_table, c.relrowsecurity as is_protected,
    case when e.relation is null then 'tenant_id' else e.tenant_column end as tenant_column
  from pg_class c join exposed s on s.schema = c.relnamespace left join exception e on e.relation = c.oid
  where c.relkind in ('r', 'p', 'v', 'm', 'f')
    and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e');

-- Runs one statement as somebody else and undoes it. Returns 'denied', or the number of rows it reached.
create function pg_temp.reach(p_role text, p_user text, p_sql text) returns text language plpgsql as $$
declare
  v_rows bigint;
begin
  -- auth.uid() reads one or the other, depending on its version.
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', p_role)::text, true);
  perform set_config('request.jwt.claim.sub', coalesce(p_user, ''), true);
  perform set_config('role', p_role, true);
  execute p_sql;
  get diagnostics v_rows = row_count;
  raise exception 'undo' using errcode = 'UNDO0';
exception
  when sqlstate 'UNDO0' then return v_rows::text;
  when insufficient_privilege then return 'denied';
  when others then return 'passed the policy: ' || sqlerrm;
end
$$;

-- The columns that a role may insert or update.
create function pg_temp.writable(p_role text, p_relation regclass, p_privilege text) returns text[] language sql as $$
  select array_agg(quote_ident(attname) order by attnum) from pg_attribute
  where attrelid = p_relation and attnum > 0 and not attisdropped and attgenerated = ''
    and has_column_privilege(p_role, attrelid, attnum, p_privilege)
$$;

create function pg_temp.isolation(p_a text, p_b text) returns setof text language plpgsql as $$
declare
  t record;
  o record;
  v_columns text[];
  v_rows bigint;
  v_of_a text;
begin
  for t in select * from target order by relation::text loop
    if t.is_table then
      return next ok(t.is_protected, format('%s has row level security', t.relation));
    end if;

    if t.tenant_column is null then
      return next ok(not exists (select 1 from outsider w, unnest(array['insert', 'update']) p
        where pg_temp.writable(w.role, t.relation, p) is not null or has_table_privilege(w.role, t.relation, 'delete')),
        format('%s belongs to no tenant and cannot be written', t.relation));
      continue;
    end if;

    v_of_a := format('where %I::text = %L', t.tenant_column, p_a);
    execute format('select count(*) from %s %s', t.relation, v_of_a) into v_rows;
    return next ok(v_rows > 0, format('%s has a row of tenant A in this test', t.relation));

    for o in select * from outsider loop
      return next ok(pg_temp.reach(o.role, o.id, format('select 1 from %s %s', t.relation, v_of_a))
        in ('denied', '0'), format('%s cannot read %s', o.name, t.relation));

      continue when not t.is_table;

      -- Reading is open from here on. Otherwise a correct policy for select hides a wrong one for update or delete.
      execute format('create policy test_open on %s for select using (true)', t.relation);

      v_columns := pg_temp.writable(o.role, t.relation, 'insert');
      if v_columns is not null then
        return next is(pg_temp.reach(o.role, o.id, format('insert into %1$s (%2$s) select %2$s from %1$s %3$s limit 1',
          t.relation, array_to_string(v_columns, ', '), v_of_a)),
          'denied', format('%s cannot insert into %s', o.name, t.relation));
      end if;

      v_columns := pg_temp.writable(o.role, t.relation, 'update');
      if v_columns is not null then
        return next ok(pg_temp.reach(o.role, o.id, format('update %1$s set %2$s = %2$s %3$s',
          t.relation, v_columns[1], v_of_a)) in ('denied', '0'),
          format('%s cannot update %s', o.name, t.relation));
      end if;

      if quote_ident(t.tenant_column) = any (v_columns) then
        return next is(pg_temp.reach(o.role, o.id, format('update %1$s set %2$I = %3$L where %2$I::text = %4$L',
          t.relation, t.tenant_column, p_a, p_b)),
          'denied', format('%s cannot move a row into tenant A in %s', o.name, t.relation));
      end if;

      return next ok(pg_temp.reach(o.role, o.id, format('delete from %s %s', t.relation, v_of_a))
        in ('denied', '0'), format('%s cannot delete from %s', o.name, t.relation));

      execute format('drop policy test_open on %s', t.relation);
    end loop;
  end loop;
end
$$;

select * from pg_temp.isolation(:tenant_a, :tenant_b);
select * from finish();
rollback;
