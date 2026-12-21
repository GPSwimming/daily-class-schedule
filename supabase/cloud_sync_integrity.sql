-- Run only after cloud_sync_audit.sql and verified private + external backups.
-- Does not replace business data; protects the existing singleton against stale revisions
-- and duplicate financial/student identifiers, including legacy clients/direct REST.
begin;
create or replace function public.swim_cloud_validate_identifiers(records jsonb, key_name text, required boolean)
returns void language plpgsql set search_path = pg_catalog as $$
begin
  if jsonb_typeof(records) is distinct from 'array' then
    raise exception 'Invalid sync collection';
  end if;
  if required and exists (select 1 from jsonb_array_elements(records) x where nullif(btrim(x->>key_name),'') is null) then
    raise exception 'Missing sync identifier';
  end if;
  if exists (
    select 1 from jsonb_array_elements(records) x
    where nullif(btrim(x->>key_name),'') is not null
    group by upper(btrim(x->>key_name)) having count(*)>1
  ) then
    raise exception 'Duplicate sync identifier';
  end if;
end;
$$;

create or replace function public.swim_cloud_guard()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
declare
  collection text;
  number_key text;
  previous_records jsonb;
  next_records jsonb;
begin
  if tg_op = 'UPDATE' and new.revision <> old.revision + 1 then
    raise exception 'Stale cloud revision' using errcode = '40001';
  end if;
  perform public.swim_cloud_validate_identifiers(new.students,'id',true);
  perform public.swim_cloud_validate_identifiers(new.students,'studentNumber',false);
  foreach collection in array array['courses','rooms','poolLocations','lessonBookings','payments','manualItems','accounts','products','announcements','invoices','officialReceipts'] loop
    next_records := coalesce(new.suite->collection,'[]'::jsonb);
    perform public.swim_cloud_validate_identifiers(next_records,'id',true);
    if collection in ('payments','invoices','officialReceipts') then
      number_key := case when collection='invoices' then 'invoiceNo' else 'receiptNo' end;
      perform public.swim_cloud_validate_identifiers(next_records,number_key,true);
      if tg_op='UPDATE' then
        previous_records := coalesce(old.suite->collection,'[]'::jsonb);
        if exists (
          select 1 from jsonb_array_elements(previous_records) p
          where not exists (select 1 from jsonb_array_elements(next_records) n where n=p)
        ) then raise exception 'Financial records cannot be overwritten/deleted via sync'; end if;
      end if;
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.swim_cloud_validate_identifiers(jsonb,text,boolean) from public, anon, authenticated;
revoke all on function public.swim_cloud_guard() from public, anon, authenticated;
-- SECURITY INVOKER: the trigger must be able to execute the validator as calling role.
-- Only a table-authorized caller can use the trigger; direct validator reveals no data.
grant execute on function public.swim_cloud_validate_identifiers(jsonb,text,boolean) to authenticated, service_role;
drop trigger if exists swim_cloud_guard_v2 on public.swim_app_data;
create trigger swim_cloud_guard_v2 before insert or update on public.swim_app_data
for each row execute function public.swim_cloud_guard();
commit;
