-- Parent accounts are linked to one confirmed family identity, never directly to a phone number.
-- Apply in the same Supabase project as swim_app_data. No existing student rows are changed.
begin;
create table if not exists public.swim_parent_portal (
  user_id uuid primary key references auth.users(id) on delete cascade,
  family_id text not null,
  login_email text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists swim_parent_portal_family_id_idx on public.swim_parent_portal (family_id);
alter table public.swim_parent_portal enable row level security;
revoke all on public.swim_parent_portal from anon, authenticated;
grant select on public.swim_parent_portal to authenticated;

drop policy if exists swim_parent_read_self on public.swim_parent_portal;
create policy swim_parent_read_self on public.swim_parent_portal
  for select to authenticated
  using (user_id = (select auth.uid()) and active);
commit;
