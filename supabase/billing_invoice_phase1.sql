-- Phase 1: append-only invoices, no existing financial data mutation.
-- Apply ONLY to an approved isolated environment first. No production deployment implied.
begin;
create table if not exists public.swim_billing_invoice (
  id uuid primary key,
  request_body jsonb not null,
  intent_key text not null unique,
  invoice_no text not null unique,
  student_id text not null,
  enrollment_id text not null,
  created_by uuid not null references auth.users(id) on delete restrict,
  invoice_date date not null,
  fiscal_year integer not null,
  total_cents bigint not null check (total_cents > 0),
  document jsonb not null check (jsonb_typeof(document)='object'),
  created_at timestamptz not null default now()
);
alter table public.swim_billing_invoice enable row level security;
revoke all on public.swim_billing_invoice from public, anon, authenticated, service_role;
grant select, insert on public.swim_billing_invoice to service_role;
-- No client mutation, no direct ordinary-user reads. Gateway verifies current admin.
create or replace function public.swim_billing_issue_invoice(actor uuid, request_id uuid, input jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
  snapshot public.swim_app_data%rowtype;
  existing public.swim_billing_invoice%rowtype;
  st jsonb; en jsonb; qty integer; known integer; day date; fy integer;
  fee bigint; total bigint; serial integer; no text; intent text; norm jsonb;
  slots jsonb; slot jsonb; details jsonb := '[]'::jsonb; pool text;
  result jsonb; hk_today date := (now() at time zone 'Asia/Hong_Kong')::date;
begin
  if actor is null or not exists(select 1 from public.swim_app_admin where user_id=actor) then
    raise exception 'Administrator authorization required' using errcode='42501';
  end if;
  if request_id is null or jsonb_typeof(input) is distinct from 'object' or input->>'scene' is distinct from 'NEW'
    or coalesce(input->>'template','') not in ('T02','T03') or coalesce(input->>'identity','') not in ('academy','legal')
    or coalesce(input->>'route','') not in ('FPS','PM','AP','WP','AH')
    or coalesce(input->>'qty','') !~ '^[0-9]{1,3}$' or coalesce(input->>'known','') !~ '^[0-9]{1,3}$'
    or coalesce(input->>'issueDate','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or coalesce(input->>'studentId','')='' or coalesce(input->>'enrollmentId','')='' then
    raise exception 'Invalid invoice request' using errcode='22023';
  end if;
  qty := (input->>'qty')::integer; known := (input->>'known')::integer; day := (input->>'issueDate')::date;
  fy := extract(year from day)::integer + case when extract(month from day)>=4 then 1 else 0 end;
  if qty not between 1 and 999 or known not between 0 and qty or day>hk_today or day<date '2000-01-01' then
    raise exception 'Invalid dates or quantities' using errcode='22023';
  end if;
  if qty=1 and coalesce(input->>'singleType','') not in ('trial','perLesson') then
    raise exception 'Single lesson purpose required' using errcode='22023';
  end if;
  slots := coalesce(input->'manualSlots','[]'::jsonb);
  if jsonb_typeof(slots) is distinct from 'array' then raise exception 'Invalid dates'; end if;
  if jsonb_array_length(slots)<>known then raise exception 'Confirmed quantity must equal selected dates'; end if;
  if exists(select 1 from jsonb_array_elements(slots) x where x->>'date' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or x->>'start' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or x->>'end' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
      or x->>'end'<=x->>'start' or x->>'date' is null or x->>'start' is null or x->>'end' is null)
      or (select count(distinct x->>'date') from jsonb_array_elements(slots) x)<>known then
    raise exception 'Invalid or duplicate lesson slots';
  end if;
  -- Parse every date, and reject malformed or outside supported range.
  for slot in select value from jsonb_array_elements(slots) order by value->>'date' loop
    if (slot->>'date')::date not between date '2000-01-01' and date '2199-12-31' then raise exception 'Invalid lesson date'; end if;
    details:=details||jsonb_build_array((slot->>'date')||'（星期'||substr('日一二三四五六',extract(dow from (slot->>'date')::date)::integer+1,1)||'） '||(slot->>'start')||'-'||(slot->>'end'));
  end loop;
  norm := jsonb_build_object('scene','NEW','studentId',input->>'studentId','enrollmentId',input->>'enrollmentId','qty',qty,'known',known,
      'issueDate',day,'singleType',case when qty=1 then input->>'singleType' else '' end,'route',input->>'route','template',input->>'template','identity',input->>'identity',
      'actualPoolId',coalesce(input->>'actualPoolId',''),'actualPool',coalesce(input->>'actualPool',''),'expectedTotal',input->>'expectedTotal','otherPool',left(coalesce(input->>'otherPool',''),160),
      'showFirst',coalesce(input->'showFirst','false'::jsonb),'slots',(select coalesce(jsonb_agg(jsonb_build_object('date',x->>'date','start',x->>'start','end',x->>'end') order by x->>'date'),'[]') from jsonb_array_elements(slots) x));
  -- Formatting, venue, and channel changes must not create a second invoice for
  -- the same student, product, quantity, date and scheduled dates.
  intent := (norm - 'route' - 'template' - 'identity' - 'showFirst' - 'expectedTotal' - 'actualPoolId' - 'actualPool' - 'otherPool')::text;
  -- Existing single-row lock serializes invoice issuance against student edits and other invoices.
  select * into snapshot from public.swim_app_data where singleton=true for update;
  if not found then raise exception 'Student source unavailable'; end if;
  select * into existing from public.swim_billing_invoice where id=request_id;
  if found then
    if existing.request_body<>norm then raise exception 'Request ID already used for different contents'; end if;
    return existing.document;
  end if;
  select * into existing from public.swim_billing_invoice where intent_key=md5(intent);
  if found then
    if existing.request_body<>norm then raise exception 'Possible duplicate invoice; existing record requires review'; end if;
    return existing.document;
  end if;
  if (input->>'revision') is null or (input->>'revision')::bigint<>snapshot.revision then
    -- Application-level stale revision, not a transaction serialization failure.
    raise exception 'Student data changed; reload before issuing' using errcode='22023';
  end if;
  select x into st from jsonb_array_elements(snapshot.students) x where x->>'id'=input->>'studentId';
  if not found then raise exception 'Student missing'; end if;
  select x into en from jsonb_array_elements(coalesce(st->'enrollments','[]')) x where x->>'id'=input->>'enrollmentId';
  if not found or coalesce(en->>'courseName','')='' or coalesce(en->>'classSize','')='' or jsonb_typeof(en->'netFee') is distinct from 'number' then raise exception 'Enrollment or fee missing'; end if;
  if (en->>'netFee')::numeric<=0 or (en->>'netFee')::numeric>999999 or (en->>'netFee')::numeric*100<>trunc((en->>'netFee')::numeric*100) then raise exception 'Invalid enrollment fee'; end if;
  fee := ((en->>'netFee')::numeric*100)::bigint; total:=fee*qty;
  if (input->>'expectedTotal') is null or (input->>'expectedTotal')::bigint<>total then raise exception 'Course price changed; reload before issuing'; end if;
  pool:=nullif(trim(coalesce(input->>'actualPool','')),'');
  if length(coalesce(pool,''))>160 then raise exception 'Invalid pool'; end if;
  if coalesce(input->>'actualPoolId','')='other' then
    if pool is null or pool is distinct from nullif(trim(input->>'otherPool'),'') then raise exception 'Other pool required'; end if;
  elsif coalesce(input->>'actualPoolId','')<>'' then
    if pool is null or not exists(select 1 from jsonb_array_elements(coalesce(snapshot.suite->'poolLocations','[]')) p where p->>'pool'=pool) then raise exception 'Pool missing from settings'; end if;
  elsif pool is not null then raise exception 'Unselected pool'; end if;
  if known=0 then details:=jsonb_build_array(case when qty=1 and input->>'singleType'='trial' then '試堂日期待確認' else '課堂日期待確認' end);
  elsif input->>'singleType' is distinct from 'perLesson' and input->>'showFirst'='true' then
    details:=details||jsonb_build_array('首堂日期：'||(select min(x->>'date') from jsonb_array_elements(slots) x));
  end if;
  if qty>known and known>0 then details:=details||jsonb_build_array('其餘'||(qty-known)||'堂待安排'); end if;
  details:=details||jsonb_build_array('課堂地點 : '||coalesce(pool,'待確認'),'課堂模式 : '||(en->>'classSize'));
  select greatest(
    coalesce((select max(right(invoice_no,4)::int) from public.swim_billing_invoice where fiscal_year=fy),0),
    coalesce((select max(substring(x->>'invoiceNo' from 8 for 4)::int) from jsonb_array_elements(coalesce(snapshot.suite->'invoices','[]')) x where x->>'invoiceNo' ~ ('^INV'||fy||'[0-9]{4}(/.*)?$')),0)
  )+1 into serial;
  if serial>9999 then raise exception 'Fiscal invoice sequence exhausted'; end if;
  no:='INV'||fy||lpad(serial::text,4,'0');
  result:=jsonb_build_object('id',request_id,'no',no,'invoiceNo',no,'scene','NEW','mode','normal','student',jsonb_build_object('id',st->>'id','name',st->>'name','guardian',coalesce(st->>'guardianName',''),'studentNo',coalesce(st->>'studentNumber',''),'phone',coalesce(st->>'whatsapp','')),
    'enrollmentId',en->>'id','qty',qty,'scheduled',known,'grant',0,'route',input->>'route','effective',day,'fy',fy,'paid',0,'sourceIds','[]'::jsonb,'template',input->>'template','identity',input->>'identity',
    'total',total,'items',jsonb_build_array(jsonb_build_object('name',(en->>'courseName')||case when qty=1 and input->>'singleType'='trial' then ' — 新生試堂' else '' end,'qty',qty,'fee',fee,'total',total,'detail',details)),
    'official',true,'issuedAt',now(),'invoiceTerms',coalesce(snapshot.suite #>> '{settings,companyProfile,invoiceTerms}',''));
  insert into public.swim_billing_invoice(id,request_body,intent_key,invoice_no,student_id,enrollment_id,created_by,invoice_date,fiscal_year,total_cents,document)
    values(request_id,norm,md5(intent),no,st->>'id',en->>'id',actor,day,fy,total,result);
  return result;
end $$;
revoke all on function public.swim_billing_issue_invoice(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.swim_billing_issue_invoice(uuid,uuid,jsonb) to service_role;
-- Capability is true only where this revision of the function has been installed.
create or replace function public.swim_billing_backdate_ready()
returns boolean language sql stable security invoker set search_path=pg_catalog as $$ select true $$;
revoke all on function public.swim_billing_backdate_ready() from public,anon,authenticated;
grant execute on function public.swim_billing_backdate_ready() to service_role;
commit;
