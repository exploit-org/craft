-- The complete list of what the browser can touch: table, operation, columns, functions.
-- A new grant or function fails here until somebody adds it to the list and to a test.
-- Copy to supabase/tests/, edit the schemas and the list, run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(1);

create function pg_temp.surface(p_schemas regnamespace[]) returns setof text language sql as $$
  with object as (
    select c.oid, c.oid::regclass::text as name from pg_class c
    where c.relnamespace = any (p_schemas) and c.relkind in ('r', 'p', 'v', 'm', 'f')
      and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
  )
  select r || ': ' || p || ' ' || name
  from object, unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete', 'truncate']) p
  where has_table_privilege(r, oid, p)
  union all
  select r || ': ' || p || ' ' || name || ' (' || string_agg(attname, ', ' order by attname) || ')'
  from object join pg_attribute on attrelid = oid and attnum > 0 and not attisdropped,
    unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update']) p
  where has_column_privilege(r, oid, attnum, p) and not has_table_privilege(r, oid, p)
  group by r, p, name
  union all
  select r || ': execute ' || f.oid::regprocedure
  from pg_proc f, unnest(array['anon', 'authenticated']) r
  where f.pronamespace = any (p_schemas) and has_function_privilege(r, f.oid, 'execute')
    and not exists (select 1 from pg_depend d where d.objid = f.oid and d.deptype = 'e')
$$;

select set_eq($$select * from pg_temp.surface(array['public']::regnamespace[])$$, array[
  'authenticated: delete projects',
  'authenticated: execute remove_member(uuid,uuid)',
  'authenticated: insert projects (tenant_id, title)',
  'authenticated: select memberships',
  'authenticated: select projects',
  'authenticated: select tenants',
  'authenticated: update projects (title)',
  'authenticated: update tenants (name)'
], 'the browser can touch exactly what is listed');

select * from finish();
rollback;
