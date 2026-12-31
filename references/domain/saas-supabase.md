# SaaS on Supabase

## Applies when

Several customers share the tables, and the browser or a mobile application reaches Postgres itself: `supabase-js`, PostgREST,
GraphQL, Realtime, Storage. When only a server connects and the data API is off, use the language file.

The role in the token decides everything: `anon` is a visitor, `authenticated` is **anybody who signed up**, also an
anonymous user. The publishable key is public. Rights in the interface protect nothing.

## What goes wrong

The most frequent first:

- a policy accepts everybody who signed in: `auth.uid() is not null`, `to authenticated using (true)`;
- a policy is `true` on a table that is written to or holds personal data;
- a `security definer` function takes the tenant or the user as an argument and does not check the caller;
- a table has no row level security;
- users raise their own rights: role, plan or tenant is a column of a row that they may update;
- a server route uses the secret key and does not check the caller or the path.

## Guarantees

```yaml
- id: G-TENANT-ISOLATION
  title: A tenant is invisible to everybody outside it
  claim: >
    A visitor, a user of another tenant and a removed member cannot read, insert, change or delete a row of the
    tenant, in any table or view of an exposed schema. This includes tables added later.
  scope: [supabase/migrations/**]
  enforcement: Row level security with private.tenant_ids in the policy of every table. No update grant on tenant_id.
  checks:
    functional: { status: gap, evidence: [] }
    security: # the same with "insert into", "update" and "delete from"
      { status: partial, evidence: ["supabase/tests/isolation_test.sql#%s cannot read %s"] }
    property: { status: gap, evidence: [] }
  gaps: [Files in Storage and channels in Realtime]
```

| Id | Claim | Enforced by |
| --- | --- | --- |
| G-SURFACE | The browser reaches only the listed tables, columns and functions | Revoked defaults, `surface_test.sql` |
| G-ROLE | Nobody raises the own role, plan or limit. Nobody grants a role above the own. | No write grant; the owner function |
| G-MEMBER-REMOVED | A removed member loses access with the next request, also with a token that is still valid | Membership read from the table, not from the token |
| G-LAST-OWNER | A tenant always has an owner, also when two leave at once | Lock in `private.remove_member` |
| G-SECRET-KEY | The secret key is in no bundle, and no route uses it for a target that the caller may not reach | Owner on the server, search in the bundle |

## Rules

### Rights before policies

Postgres checks the grant first and the policy second. A policy selects rows and never columns.

```sql
-- First migration. Nothing in public is reachable until a migration grants it.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, service_role;
-- Without "in schema": every new function gets execute for PUBLIC from a global default.
alter default privileges for role postgres revoke execute on functions from public;

-- Never add this schema to the exposed ones. It holds owners, helpers and secrets.
create schema private;
grant usage on schema private to authenticated;
```

Do not rely on the platform: it announced the end of automatic grants in 2026, and at the end of October the
[default had not changed](https://github.com/supabase/cli/issues/7286#issuecomment-6436372983). Existing tables keep their grants: revoke all, then grant what is needed. Never answer `42501` with a grant on all tables.

### Tables and policies

```sql
create table public.tenants (id uuid primary key default gen_random_uuid(), name text not null, plan text not null default 'free');

create table public.memberships (
  tenant_id uuid not null references public.tenants on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null check (role in ('owner', 'admin', 'member')),
  primary key (tenant_id, user_id)
);
create index on public.memberships (user_id);

-- The tenants of the caller at the time of the request. Definer, so that policies do not call each other.
create function private.tenant_ids(p_roles text[] default array['owner', 'admin', 'member']) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.tenant_id from public.memberships m where m.user_id = (select auth.uid()) and m.role = any (p_roles)
$$;
grant execute on function private.tenant_ids(text[]) to authenticated;

alter table public.tenants enable row level security;
grant select, update (name) on public.tenants to authenticated;
create policy tenants_select on public.tenants for select to authenticated using (id in (select private.tenant_ids()));
create policy tenants_update on public.tenants for update to authenticated
  using (id in (select private.tenant_ids(array['owner', 'admin'])));

alter table public.memberships enable row level security;
grant select on public.memberships to authenticated;
create policy memberships_select on public.memberships for select to authenticated
  using (tenant_id in (select private.tenant_ids()));

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants on delete cascade,
  title text not null check (length(title) between 1 and 200),
  created_by uuid not null default auth.uid() references auth.users,
  unique (tenant_id, id)
);
alter table public.projects enable row level security;
grant select, delete, insert (tenant_id, title), update (title) on public.projects to authenticated;
create policy projects_select on public.projects for select to authenticated using (tenant_id in (select private.tenant_ids()));
create policy projects_insert on public.projects for insert to authenticated with check (tenant_id in (select private.tenant_ids()));
create policy projects_update on public.projects for update to authenticated using (tenant_id in (select private.tenant_ids()));
create policy projects_delete on public.projects for delete to authenticated
  using (tenant_id in (select private.tenant_ids(array['owner', 'admin'])));
```

- One change contains the table, its grants and policies, and its rows in the isolation test.
- Put `tenant_id not null` in every table of a tenant, also in child tables. Reference parents with
  `foreign key (tenant_id, project_id) references projects (tenant_id, id)`. A foreign key ignores policies.
- Grant insert and update by column. Never grant update on `tenant_id`, `role`, `plan`, a balance, a foreign
  identifier of a payment provider or `created_by`.
- Write one policy per operation, always with `to`. For update, `using` also checks the new row when `with check` is absent.
- No `auth.uid() is null or ...`: a token without a user passes. No rights from `user_metadata`: the user edits it. Rights in
  `app_metadata` outlive their removal until the token expires, one hour by default.
- Create views with `security_invoker = true`. Do not grant materialized and foreign tables. Drop `pg_graphql` when unused.

### Functions

- Use `security invoker`. A `security definer` function is in `private`, has `set search_path = ''`, takes the caller from
  `auth.uid()` and checks that the caller may act on every identifier in its arguments.
- Write checks so that null refuses: `if (...) is not true then raise`. `auth.uid() <> p_user` is null for a visitor and passes.
- Refuse a missing and a foreign target with the same error. Drop functions that nobody calls.
- `revoke execute ... from public` leaves the direct grants. Revoke from `public, anon, authenticated`.

### Secret key and server

- The secret key and a connection string with the role `postgres` ignore every policy. In a request of a user, call the
  database with the token of the user. Use the secret key only inside an operation owner on the server.
- With the secret key, take a storage path or an identifier from a row that was checked, never from the request.
- Edge functions: `verify_jwt` accepts the publishable key. Use `withSupabase({ auth: 'user' }, ...)` or verify the user yourself.
- Move to `sb_publishable_` and `sb_secret_` keys, then disable the old ones: both work until then. One secret key per service.

### Storage and Realtime

```sql
-- Path: <tenant_id>/<file>. The same condition for insert and delete. An upsert also needs update.
create policy tenant_files_select on storage.objects for select to authenticated using (
  bucket_id = 'tenant-files' and (storage.foldername(name))[1] in (select t::text from private.tenant_ids() t));

create policy tenant_channel_receive on realtime.messages for select to authenticated using (
  extension in ('broadcast', 'presence') and (select realtime.topic()) in (select 'tenant:' || t from private.tenant_ids() t));
```

- Customer files are in a private bucket. A public bucket serves every file by its path, whatever the policies say. A signed URL
  works until it expires, also for a removed member.
- Turn off "Allow public access" for channels and open them with `private: true`. A connection keeps its rights until the next
  token. `DELETE` events reach every subscriber without policies: the primary key must reveal nothing.

### Invitations

- Store hash, address, role, inviter and expiry in `private`. The inviter cannot give a role above the own.
- Accept with one `delete ... returning`: hash, expiry, confirmed address of the caller, and an inviter who still has the
  right. No row means refusal. Tenant and role come from the deleted row. An existing membership keeps its role.

## Operation owner

`rpc (public, security invoker) -> owner (private, security definer) -> table without a write grant`

```sql
create function private.remove_member(p_tenant uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_actor_role text; v_target_role text;
begin
  perform 1 from public.tenants t where t.id = p_tenant for update;  -- one change of members at a time
  select m.role into v_actor_role from public.memberships m where m.tenant_id = p_tenant and m.user_id = v_actor;
  select m.role into v_target_role from public.memberships m where m.tenant_id = p_tenant and m.user_id = p_user;

  if (v_target_role is not null and (v_actor = p_user or v_actor_role = 'owner'
      or (v_actor_role = 'admin' and v_target_role = 'member'))) is not true then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  if v_target_role = 'owner' and not exists (select 1 from public.memberships m
      where m.tenant_id = p_tenant and m.role = 'owner' and m.user_id <> p_user) then
    raise exception 'LAST_OWNER';
  end if;

  delete from public.memberships m where m.tenant_id = p_tenant and m.user_id = p_user;
end
$$;
create function public.remove_member(p_tenant uuid, p_user uuid) returns void
language sql set search_path = '' as $$ select private.remove_member(p_tenant, p_user) $$;
grant execute on function private.remove_member(uuid, uuid), public.remove_member(uuid, uuid) to authenticated;
```

- Owned: memberships, roles, plans, balances, invitations, sign-on settings. For ordinary rows policies are enough.
- Neither `authenticated` nor `service_role` has a write grant on an owned table. The server calls it with the token of the user.
- An operation with an effect outside the database has its owner on the server, as in the language file. The browser gets
  `select` on its tables and nothing else.
- The owner check of the build does not follow calls in SQL. The missing grant enforces the owner, `surface_test.sql` proves it.

## Tests

| Test | Proves |
| --- | --- |
| [isolation_test.sql](../../scripts/domain/supabase/isolation_test.sql) | Finds every table and view. A visitor, a token without a user, a user without a tenant and the owner of B reach nothing of A by select, insert, update, delete or moving a row. A new table fails until it has a row in the test. |
| [surface_test.sql](../../scripts/domain/supabase/surface_test.sql) | The complete list of grants and functions of the browser. A new one fails until it is listed. |
| One pgTAP file per owner | Every role, a foreign tenant, no user, the last owner, and that a refusal changed nothing |
| Testcontainers with `supabase/postgres` | Two connections at once, and server routes with the secret key. The image lacks the tables of Storage and Realtime: when migrations name them, run `supabase start` and connect to that stack. |

Copy both files to `supabase/tests/`, edit the marked part, run `supabase test db`. For the registry check run
`pg_prove --verbose -d "$LOCAL_DB" supabase/tests/*.sql > reports/database.tap`. Roles **inside** a tenant and each listed
function need tests of their own. A missing grant and `with check` raise `42501`; `using` raises nothing: compare the row.

```ts
// callAs, on a connection of its own: begin, set_config('request.jwt.claim.sub', id, true), set local role authenticated, sql, commit
const results = await Promise.all(OWNERS.map((id) => callAs(id, 'select public.remove_member($1, $2)', [TENANT, id])));
expect(results.sort()).toEqual(['LAST_OWNER', 'done']); // both owners leave at once
```

## Tools and checks

| Tool | Finds | Misses |
| --- | --- | --- |
| [Splinter](https://github.com/supabase/splinter), the source of the Security Advisor | No row level security, writing policies with `true`, views, `user_metadata`, functions with `security definer` | `select` with `true`, "signed in is enough", editable role or tenant, a table with only a write grant, partitioned tables, missing tests |
| `supabase issues --type security --fail-on warning`, CLI 3.8.0 | The same with 20 of 30 checks | Also 0025, 0028, 0029, 0031, 0032: listing of buckets, **functions that can be called** |
| `supabase db lint` | Type errors in PL/pgSQL | Everything about access |
| The two tests above | What the others miss, except `user_metadata` and logic inside functions | |

```shell
# LOCAL_DB: a clean local database built from the migrations. No access to production is needed.
psql "$LOCAL_DB" -XAtq1 -v ON_ERROR_STOP=1 -F '|' -c "set pgrst.db_schemas = 'public'" -f splinter.sql > splinter.txt &&
  ! grep -E '\|(ERROR|WARN)\|' splinter.txt
```

Pin `splinter.sql` by commit. List every exposed schema in `pgrst.db_schemas` and in both tests. Search the browser bundle for
`sb_secret_` and for old keys with the role `service_role`. A change made in the dashboard is in none of these checks.

## Sources and licenses

- Supabase documentation, read on 2026-12-31: [API](https://supabase.com/docs/guides/api/securing-your-api),
  [policies](https://supabase.com/docs/guides/database/postgres/row-level-security), [functions](https://supabase.com/docs/guides/database/functions),
  [keys](https://supabase.com/docs/guides/getting-started/api-keys), [Storage](https://supabase.com/docs/guides/storage/security/access-control),
  [Realtime](https://supabase.com/docs/guides/realtime/authorization), [edge functions](https://supabase.com/docs/guides/functions/auth).
- Splinter and pgTAP: PostgreSQL License. The SQL and both tests are written for this skill.
