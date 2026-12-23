-- One-time cutover: only a specifically approved synthetic legacy payment.
-- Never run against a business payment. Caller must provide the exact freshly
-- encrypted-and-verified snapshot checksum and revision in session settings:
-- gp.legacy_cutover_revision, gp.legacy_cutover_md5.
-- No source IDs or personal information belong in this file or in Git.
begin;
lock table public.swim_app_data in access exclusive mode;
-- DDL and row update are transactional. Any exception rolls back the trigger
-- change as well. This cannot become a general-purpose client delete operation.
alter table public.swim_app_data disable trigger swim_cloud_guard_v2;
do $cutover$
declare
  src public.swim_app_data%rowtype;
  p jsonb; student jsonb; corrected jsonb; h jsonb; revised_students jsonb;
  qty integer; remaining integer; covered integer;
  expected_revision bigint := nullif(current_setting('gp.legacy_cutover_revision',true),'')::bigint;
  expected_md5 text := nullif(current_setting('gp.legacy_cutover_md5',true),'');
begin
  select * into strict src from public.swim_app_data where singleton=true;
  if expected_revision is null or expected_md5 is null or src.revision<>expected_revision
    or md5(row_to_json(src)::text)<>expected_md5 then
    raise exception 'Cutover refused: current snapshot differs from verified backup';
  end if;
  if jsonb_array_length(coalesce(src.suite->'payments','[]'))<>1
    or jsonb_array_length(coalesce(src.suite->'invoices','[]'))<>0
    or jsonb_array_length(coalesce(src.suite->'officialReceipts','[]'))<>0 then
    raise exception 'Cutover refused: unexpected financial records';
  end if;
  p:=src.suite->'payments'->0;
  if coalesce(p->>'id','')='' or coalesce(p->>'receiptNo','')='' or coalesce(p->>'studentId','')=''
    or coalesce(p->>'lessons','') !~ '^[1-9][0-9]{0,2}$' then raise exception 'Cutover refused: invalid synthetic record'; end if;
  qty:=(p->>'lessons')::integer;
  select value into strict student from jsonb_array_elements(src.students) where value->>'id'=p->>'studentId';
  if (select count(*) from jsonb_array_elements(src.students) s cross join lateral jsonb_array_elements(coalesce(s->'history','[]')) e where e->>'type'='payment')<>1 then
    raise exception 'Cutover refused: unexpected student payment history';
  end if;
  h:=student->'history'->0;
  if h->>'type' is distinct from 'payment' or h->>'lessons' is distinct from p->>'lessons'
    or h->>'amount' is distinct from p->>'amount'
    or coalesce((student->>'prepaid')::integer,-1)<>qty or coalesce((student->>'unpaidLessons')::integer,-1)<>0
    or coalesce((student->>'remaining')::integer,-1) not between 0 and qty then
    raise exception 'Cutover refused: cannot prove exact inverse of synthetic payment';
  end if;
  -- The payment is the newest history event. Old payment code covered existing
  -- debt first; no newer lesson events have consumed this synthetic credit.
  remaining:=(student->>'remaining')::integer; covered:=qty-remaining;
  corrected:=student||jsonb_build_object('prepaid',0,'remaining',0,'unpaidLessons',covered,'history',(student->'history')-0);
  select jsonb_agg(case when value->>'id'=p->>'studentId' then corrected else value end order by ord)
    into revised_students from jsonb_array_elements(src.students) with ordinality as s(value,ord);
  update public.swim_app_data
    set students=revised_students,suite=jsonb_set(src.suite,'{payments}','[]'::jsonb),revision=src.revision+1,updated_at=now()
    where singleton=true and revision=src.revision;
  if not found then raise exception 'Cutover refused: source changed';end if;
end $cutover$;
alter table public.swim_app_data enable trigger swim_cloud_guard_v2;
-- The replaced payment subsystem is closed permanently to old clients. Its
-- historical collections remain immutable; a stale browser cannot recreate
-- the removed synthetic record or create a legacy receipt.
create or replace function public.swim_billing_legacy_frozen()
returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $freeze$
declare k text;
begin
  foreach k in array array['payments','invoices','officialReceipts'] loop
    if coalesce(new.suite->k,'[]'::jsonb) is distinct from
      (case when tg_op='UPDATE' then coalesce(old.suite->k,'[]'::jsonb) else '[]'::jsonb end) then
      raise exception 'Legacy payment/receipt entry is retired; use new billing' using errcode='22023';
    end if;
  end loop;
  return new;
end $freeze$;
revoke all on function public.swim_billing_legacy_frozen() from public,anon,authenticated;
create trigger swim_billing_legacy_freeze before insert or update on public.swim_app_data
for each row execute function public.swim_billing_legacy_frozen();
commit;
