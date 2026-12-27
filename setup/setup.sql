-- WHERE THE LAND ENDS v0.9 — run ONCE in your own Supabase SQL Editor.
-- No passwords, service keys or user data belong in this script.
-- Encrypted payload only; metadata (owner, revision, timestamp, size) is still visible to provider/admin.
-- This creates a NEW table, not a migration of an existing table. An unexpected
-- table or function with the same name causes the transaction to fail.
begin;
create table public.wtle_private_vault (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null default 1 check (revision >= 1),
  payload text not null check (octet_length(payload) between 1 and 6291456),
  updated_at timestamptz not null default now()
);
alter table public.wtle_private_vault enable row level security;
revoke all on table public.wtle_private_vault from public, anon, authenticated;
grant select on table public.wtle_private_vault to authenticated;
grant insert (owner_id, payload) on public.wtle_private_vault to authenticated;
grant update (payload) on public.wtle_private_vault to authenticated;
create policy "wtle owner select" on public.wtle_private_vault
 for select to authenticated using ((select auth.uid()) = owner_id);
create policy "wtle owner insert" on public.wtle_private_vault
 for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "wtle owner update" on public.wtle_private_vault
 for update to authenticated using ((select auth.uid()) = owner_id)
 with check ((select auth.uid()) = owner_id);
-- A write cannot alter the owner or explicitly set a revision through the Data API.
-- The client supplies its expected revision in a PATCH filter for optimistic concurrency.
create function public.wtle_vault_revision_bump() returns trigger
 language plpgsql security invoker set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := pg_catalog.now();
  return new;
end
$$;
revoke all on function public.wtle_vault_revision_bump() from public, anon, authenticated;
create trigger wtle_vault_revision_bump
 before update on public.wtle_private_vault
 for each row execute function public.wtle_vault_revision_bump();
commit;
-- Confirm that row security and only the intended policies are present.
select relrowsecurity as row_level_security_on
from pg_class where oid = 'public.wtle_private_vault'::regclass;
select policyname, roles, cmd, qual, with_check
from pg_policies where schemaname='public' and tablename='wtle_private_vault'
order by cmd;
-- Expected: false/false/false/false. No anonymous read or write.
select has_table_privilege('anon','public.wtle_private_vault','SELECT') as anon_select,
has_any_column_privilege('anon','public.wtle_private_vault','INSERT') as anon_insert,
has_any_column_privilege('anon','public.wtle_private_vault','UPDATE') as anon_update,
has_table_privilege('anon','public.wtle_private_vault','DELETE') as anon_delete;
