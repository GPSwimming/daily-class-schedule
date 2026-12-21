-- OWNER ONLY. Run after auditing. External encrypted backup must be verified before any production integrity migration or backend deployment.
-- One explicitly requested checkpoint of the existing row; no data is changed.
-- Private schema (not public API). Re-running for the same revision is a no-op.
begin;
create schema if not exists swim_sync_recovery;
revoke all on schema swim_sync_recovery from public, anon, authenticated;
create table if not exists swim_sync_recovery.checkpoints (
  revision bigint primary key,
  captured_at timestamptz not null default now(),
  source_updated_at timestamptz not null,
  students jsonb not null,
  suite jsonb not null
);
alter table swim_sync_recovery.checkpoints enable row level security;
revoke all on swim_sync_recovery.checkpoints from public, anon, authenticated;
insert into swim_sync_recovery.checkpoints (revision, source_updated_at, students, suite)
select revision, updated_at, students, suite from public.swim_app_data where singleton
on conflict (revision) do nothing;
commit;
select revision, captured_at, octet_length(students::text)+octet_length(suite::text) as json_bytes
from swim_sync_recovery.checkpoints order by revision desc limit 1;
