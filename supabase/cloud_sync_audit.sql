-- READ ONLY. Run against the verified production project before any migration.
-- Returns counts and byte sizes only; does not expose names, contact data, or documents.
select revision, updated_at,
       jsonb_array_length(students) as students,
       jsonb_array_length(coalesce(suite->'lessonBookings','[]'::jsonb)) as lessons,
       jsonb_array_length(coalesce(suite->'payments','[]'::jsonb)) as payments,
       octet_length(students::text) as students_json_bytes,
       octet_length(suite::text) as suite_json_bytes,
       pg_column_size(students) as students_column_bytes,
       pg_column_size(suite) as suite_column_bytes,
       pg_total_relation_size('public.swim_app_data') as total_relation_bytes,
       pg_database_size(current_database()) as total_database_bytes,
       (select count(*) from public.swim_app_data) as snapshot_rows
from public.swim_app_data where singleton;
-- All duplicate groups, not their private values. Any nonzero value is a deployment blocker.
with records as (
  select 'students/id' as kind, value->>'id' as identifier from public.swim_app_data cross join lateral jsonb_array_elements(students)
  union all
  select 'students/studentNumber', upper(btrim(value->>'studentNumber')) from public.swim_app_data cross join lateral jsonb_array_elements(students)
  union all
  select 'lessons/id', value->>'id' from public.swim_app_data cross join lateral jsonb_array_elements(coalesce(suite->'lessonBookings','[]'::jsonb))
  union all
  select 'payments/id', value->>'id' from public.swim_app_data cross join lateral jsonb_array_elements(coalesce(suite->'payments','[]'::jsonb))
  union all
  select 'payments/receiptNo', upper(btrim(value->>'receiptNo')) from public.swim_app_data cross join lateral jsonb_array_elements(coalesce(suite->'payments','[]'::jsonb))
), duplicates as (
  select kind, identifier from records where nullif(identifier,'') is not null group by kind,identifier having count(*)>1
)
select kind, count(*) as duplicate_groups from duplicates group by kind order by kind;
-- Storage includes brand assets and other files; metadata bytes are not DB table bytes.
select bucket_id, count(*) as objects,
       coalesce(sum(case when metadata->>'size' ~ '^[0-9]+$' then (metadata->>'size')::bigint else 0 end),0) as object_bytes
from storage.objects group by bucket_id order by bucket_id;
