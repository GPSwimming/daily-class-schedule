-- R6 historical invoices and explicitly authorized test-only reset.
-- Install after billing_invoice_phase1. No student or finance records are changed by installation.
begin;
create table if not exists public.swim_billing_generation (
 singleton boolean primary key default true check(singleton), generation bigint not null default 0 check(generation>=0)
);
insert into public.swim_billing_generation(singleton) values(true) on conflict do nothing;
create table if not exists public.swim_billing_lesson_link (
 student_id text not null, booking_id text not null, invoice_id uuid not null references public.swim_billing_invoice(id) on delete restrict,
 lesson_date date not null, primary key(student_id,booking_id)
);
-- Imported only by a trusted database operator after matching actual bank/payment evidence.
-- Not writable by the browser or gateway. A reference is unique per payment allocation.
create table if not exists public.swim_billing_paid_lesson (
 student_id text not null, booking_id text not null, amount_cents bigint not null check(amount_cents>0),
 payment_date date not null, channel text not null check(channel in ('FPS','PM','AP','WP','AH')),
 proof_reference text not null check(length(trim(proof_reference)) between 1 and 240),
 verified_by uuid not null references auth.users(id), verified_at timestamptz not null default now(),
 primary key(student_id,booking_id), unique(channel,proof_reference)
);
alter table public.swim_billing_generation enable row level security;
alter table public.swim_billing_lesson_link enable row level security;
alter table public.swim_billing_paid_lesson enable row level security;
revoke all on public.swim_billing_generation,public.swim_billing_lesson_link,public.swim_billing_paid_lesson from public,anon,authenticated,service_role;
grant select on public.swim_billing_generation,public.swim_billing_lesson_link,public.swim_billing_paid_lesson to service_role;
grant insert on public.swim_billing_lesson_link to service_role;

create or replace function public.swim_billing_backdate_ready()
returns boolean language sql stable security invoker set search_path=pg_catalog as $$ select true $$;
revoke all on function public.swim_billing_backdate_ready() from public,anon,authenticated;
grant execute on function public.swim_billing_backdate_ready() to service_role;

create or replace function public.swim_billing_history_status()
returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
 select jsonb_build_object('generation',generation,'historyReady',true,'paidLessons',
  coalesce((select jsonb_agg(jsonb_build_object('studentId',student_id,'id',booking_id,'fee',amount_cents,'channel',channel))
  from public.swim_billing_paid_lesson),'[]'::jsonb)) from public.swim_billing_generation where singleton
$$;
revoke all on function public.swim_billing_history_status() from public,anon,authenticated;
grant execute on function public.swim_billing_history_status() to service_role;

create or replace function public.swim_billing_cents(v jsonb)
returns bigint language sql immutable security invoker set search_path=pg_catalog as $$
 select case when jsonb_typeof(v) in ('number','string') and (v#>>'{}') ~ '^[0-9]{1,6}(\.[0-9]{1,2})?$'
 then ((v#>>'{}')::numeric*100)::bigint else null end
$$;
revoke all on function public.swim_billing_cents(jsonb) from public,anon,authenticated;
grant execute on function public.swim_billing_cents(jsonb) to service_role;

create or replace function public.swim_billing_issue_invoice_v2(actor uuid, request_id uuid, input jsonb)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
 src public.swim_app_data%rowtype; prior public.swim_billing_invoice%rowtype;
 st jsonb; en jsonb; b jsonb; h jsonb; att jsonb; pick jsonb; course jsonb; candidates jsonb;
 disc jsonb; adv jsonb; rows jsonb:='[]'; items jsonb; document jsonb; norm jsonb; ids jsonb; raw_ids jsonb;
 bid text; sid text; mode text; course_name text; ratio text; start_at text; end_at text;
 fee bigint; recorded bigint; chosen bigint; reduction bigint; total bigint:=0; generation_now bigint; serial int; fy int; target int;
 day date; lesson_day date; today date:=(now() at time zone 'Asia/Hong_Kong')::date; paid_mode boolean; date_only boolean; evidence public.swim_billing_paid_lesson%rowtype;
begin
 if actor is null or not exists(select 1 from public.swim_app_admin where user_id=actor) then raise exception 'Administrator required' using errcode='42501'; end if;
 if request_id is null or jsonb_typeof(input) is distinct from 'object' then raise exception 'Invalid request'; end if;
 select * into strict src from public.swim_app_data where singleton=true for update;
 select generation into strict generation_now from public.swim_billing_generation where singleton;
 if coalesce(input->>'generation',case when generation_now=0 then '0' else '' end)<>generation_now::text then raise exception 'Billing generation changed; refresh'; end if;
 sid:=input->>'studentId';
 if input->>'scene'='NEW' then
   -- Existing unscheduled packages are not evidence of paid lessons; prevent exact historical date overlaps.
   if exists(select 1 from public.swim_billing_lesson_link l cross join lateral jsonb_array_elements(coalesce(input->'manualSlots','[]')) s where l.student_id=sid and l.lesson_date::text=s->>'date') then raise exception 'Lesson already invoiced'; end if;
   return public.swim_billing_issue_invoice(actor,request_id,input-'generation');
 end if;
 if input->>'scene' is distinct from 'PURSUE' or coalesce(input->>'mode','') not in ('H01','H02','H03','H04') or
    coalesce(input->>'route','') not in ('FPS','PM','AP','WP','AH') or coalesce(input->>'template','') not in ('T02','T03') or
    coalesce(input->>'identity','') not in ('academy','legal') or coalesce(input->>'issueDate','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Invalid historical request';end if;
 mode:=input->>'mode';paid_mode:=mode in ('H03','H04'); date_only:=coalesce(input->>'dateOnly'='true',false);day:=(input->>'issueDate')::date;
 if day>today or day<date '2000-01-01' then raise exception 'Invalid invoice date';end if;
 fy:=extract(year from day)::int+case when extract(month from day)>=4 then 1 else 0 end;
 target:=extract(year from today)::int+case when extract(month from today)>=4 then 1 else 0 end-case when mode in ('H02','H04') then 1 else 0 end;
 raw_ids:=input->'sourceIds';if jsonb_typeof(raw_ids) is distinct from 'array' then raise exception 'Select lesson IDs';end if;
 if jsonb_array_length(raw_ids) not between 1 and 999 or exists(select 1 from jsonb_array_elements(raw_ids) x where jsonb_typeof(x)<>'string' or length(x#>>'{}') not between 1 and 200) then raise exception 'Invalid lesson IDs';end if;
 select jsonb_agg(distinct x order by x) into ids from jsonb_array_elements(raw_ids) x;
 if jsonb_array_length(ids)<>jsonb_array_length(raw_ids) then raise exception 'Duplicate lesson IDs';end if;
 norm:=jsonb_build_object('scene','PURSUE','mode',mode,'studentId',sid,'enrollmentId',input->>'enrollmentId','sourceIds',ids,'issueDate',day,'dateOnly',date_only,'route',input->>'route','template',input->>'template','identity',input->>'identity','expectedTotal',input->>'expectedTotal','generation',generation_now);
 select * into prior from public.swim_billing_invoice where id=request_id;
 if found then if prior.request_body<>norm then raise exception 'Request already used';end if;return prior.document;end if;
 select * into prior from public.swim_billing_invoice where intent_key=md5((norm-'template'-'identity'-'dateOnly'-'route'-'expectedTotal'-'issueDate'-'enrollmentId'-'mode')::text);
 if found then if prior.request_body<>norm then raise exception 'Existing invoice requires review';end if;return prior.document;end if;
 if coalesce(input->>'revision','')<>src.revision::text then raise exception 'Student data changed';end if;
 select value into strict st from jsonb_array_elements(src.students) where value->>'id'=sid;
 select value into strict en from jsonb_array_elements(coalesce(st->'enrollments','[]')) where value->>'id'=input->>'enrollmentId';
 -- Aggregate credits or legacy records cannot prove which lesson was paid.
 if coalesce((st->>'prepaid')::numeric,0)>0 or coalesce((st->>'remaining')::numeric,0)>0
 or exists(select 1 from jsonb_array_elements(coalesce(src.suite->'payments','[]')) p where p->>'studentId'=sid)
 or exists(select 1 from jsonb_array_elements(coalesce(src.suite->'invoices','[]')) p where p->>'studentId'=sid)
 or exists(select 1 from jsonb_array_elements(coalesce(src.suite->'officialReceipts','[]')) p where p->>'studentId'=sid)
 or exists(select 1 from public.swim_billing_invoice i where i.student_id=sid and i.document->>'scene'='NEW') then raise exception 'Unallocated prior invoice or credit; reconcile first';end if;
 for bid in select jsonb_array_elements_text(ids) loop
  if exists(select 1 from public.swim_billing_lesson_link l where l.student_id=sid and l.booking_id=bid) or
     exists(select 1 from public.swim_billing_invoice i where i.student_id=sid and coalesce(i.document->'sourceIds','[]') ? bid) then raise exception 'Lesson already invoiced';end if;
  -- Require an authoritative saved booking, not a client-supplied price or an unlinked history event.
  select value into strict b from jsonb_array_elements(coalesce(src.suite->'lessonBookings','[]')) where value->>'id'=bid and coalesce(value->'studentIds','[]') ? sid;
  att:=b->'attendance'->sid;
  if coalesce(att->>'leave','false')='true' or not coalesce(att->>'status'='present' or (att->>'status'='absent' and att->>'deduct'='true'),false) then raise exception 'Lesson not chargeable';end if;
  lesson_day:=(b->>'date')::date;
  if lesson_day>today or (extract(year from lesson_day)::int+(case when extract(month from lesson_day)>=4 then 1 else 0 end))<>target then raise exception 'Lesson not in selected fiscal year';end if;
  select value into h from jsonb_array_elements(coalesce(st->'history','[]')) with ordinality x(value,ord)
   where value->>'bookingId'=bid and value->>'type' in ('completed','rescheduled') order by ord limit 1;
  if coalesce(h->>'parentLeave','false')='true' then raise exception 'Conflicting leave record';end if;
  course:=coalesce(b->'studentCourses'->sid,b);course_name:=coalesce(nullif(course->>'courseName',''),h->>'courseName');
  pick:=b->'studentFeeSelections'->sid;recorded:=public.swim_billing_cents(h->'lessonFee');
  chosen:=case when lower(trim(pick->>'courseName'))=lower(trim(course_name)) then public.swim_billing_cents(pick->'fee') end;
  if recorded is not null and chosen is not null and recorded<>chosen then raise exception 'Conflicting historical price';end if;
  select coalesce(jsonb_agg(x),'[]') into candidates from jsonb_array_elements(coalesce(st->'enrollments','[]')) x
    where lower(trim(x->>'courseName'))=lower(trim(course_name)) and (recorded is null or public.swim_billing_cents(coalesce(x->'netFee',x->'originalFee'))=recorded);
  fee:=coalesce(recorded,chosen,case when jsonb_array_length(candidates)=1 then public.swim_billing_cents(coalesce(candidates->0->'netFee',candidates->0->'originalFee')) end);
  ratio:=coalesce(nullif(h->>'classSize',''),case when chosen is not null then nullif(pick->>'classSize','') end,case when jsonb_array_length(candidates)=1 then candidates->0->>'classSize' end);
  disc:=coalesce(nullif(h->'lessonDiscount','null'),b->'studentDiscounts'->sid);
  reduction:=case when disc->>'reason' in ('class','trial') then public.swim_billing_cents(disc->'amount') else 0 end;
  adv:=coalesce(nullif(h->'lessonAdvanceCharges','null'),b->'studentAdvanceCharges'->sid,'[]');
  if fee is null or reduction is null or fee<=reduction or coalesce(course_name,'')='' or coalesce(ratio,'')='' or adv<>'[]'::jsonb then raise exception 'Lesson fee or ratio needs review';end if;
  fee:=fee-reduction;
  select * into evidence from public.swim_billing_paid_lesson p where p.student_id=sid and p.booking_id=bid;
  if paid_mode then
   if not found or evidence.amount_cents<>fee or evidence.payment_date>today or evidence.channel<>input->>'route' then raise exception 'Verified matching payment evidence required';end if;
  elsif found then raise exception 'Lesson already paid';end if;
  start_at:=coalesce(b->'studentSlots'->sid->>'start',b->>'start','');end_at:=coalesce(b->'studentSlots'->sid->>'end',b->>'end','');
  rows:=rows||jsonb_build_array(jsonb_build_object('id',bid,'date',lesson_day,'course',course_name,'ratio',ratio,'fee',fee,'start',start_at,'end',end_at));total:=total+fee;
 end loop;
 if coalesce(input->>'expectedTotal','')<>total::text then raise exception 'Lesson price changed; refresh';end if;
 select jsonb_agg(jsonb_build_object('name',g.course,'ratio',g.ratio,'fee',g.fee,'qty',g.qty,'total',g.fee*g.qty,'detail',g.details||jsonb_build_array('課堂模式 : '||g.ratio)) order by g.newest desc,g.course,g.ratio,g.fee) into items
 from (select r.course,r.ratio,r.fee,count(*) qty,max(r.d) newest,
 case when date_only then jsonb_build_array(string_agg(r.d,'・' order by r.d,r.id)) else jsonb_agg(r.d||case when r.start_at<>'' and r.end_at<>'' then '（星期'||substr('日一二三四五六',extract(dow from r.d::date)::int+1,1)||'） '||r.start_at||'-'||r.end_at else '' end order by r.d desc,r.start_at desc,r.id) end details
 from (select x->>'course' course,x->>'ratio' ratio,(x->>'fee')::bigint fee,x->>'date' d,x->>'start' start_at,x->>'end' end_at,x->>'id' id from jsonb_array_elements(rows) x) r group by r.course,r.ratio,r.fee) g;
 select greatest(coalesce((select max(right(invoice_no,4)::int) from public.swim_billing_invoice where fiscal_year=fy),0),
 coalesce((select max(substring(x->>'invoiceNo' from 8 for 4)::int) from jsonb_array_elements(coalesce(src.suite->'invoices','[]')) x where x->>'invoiceNo' ~ ('^INV'||fy||'[0-9]{4}(/.*)?$')),0))+1 into serial;
 if serial>9999 then raise exception 'Fiscal invoice sequence exhausted';end if;
 document:=jsonb_build_object('id',request_id,'no','INV'||fy||lpad(serial::text,4,'0'),'invoiceNo','INV'||fy||lpad(serial::text,4,'0'),'scene','PURSUE','mode',mode,'student',jsonb_build_object('id',sid,'name',st->>'name','guardian',coalesce(st->>'guardianName',''),'studentNo',coalesce(st->>'studentNumber',''),'phone',coalesce(st->>'whatsapp','')),'enrollmentId',en->>'id','qty',jsonb_array_length(ids),'scheduled',jsonb_array_length(ids),'grant',0,'route',input->>'route','effective',day,'fy',fy,'paid',case when paid_mode then total else 0 end,'sourceIds',ids,'template',input->>'template','identity',input->>'identity','total',total,'items',items,'official',true,'issuedAt',now(),'invoiceTerms',coalesce(src.suite#>>'{settings,companyProfile,invoiceTerms}',''));
 insert into public.swim_billing_invoice(id,request_body,intent_key,invoice_no,student_id,enrollment_id,created_by,invoice_date,fiscal_year,total_cents,document)
 values(request_id,norm,md5((norm-'template'-'identity'-'dateOnly'-'route'-'expectedTotal'-'issueDate'-'enrollmentId'-'mode')::text),document->>'no',sid,en->>'id',actor,day,fy,total,document);
 insert into public.swim_billing_lesson_link(student_id,booking_id,invoice_id,lesson_date) select sid,x->>'id',request_id,(x->>'date')::date from jsonb_array_elements(rows) x;
 return document;
end $$;
revoke all on function public.swim_billing_issue_invoice_v2(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.swim_billing_issue_invoice_v2(uuid,uuid,jsonb) to service_role;

-- Reset is intentionally limited to explicitly approved test invoices, never real payments.
-- Operator-only allowlist is empty on install. Never grant browser/service role access.
create schema if not exists swim_billing_private;
revoke all on schema swim_billing_private from public,anon,authenticated;
grant usage on schema swim_billing_private to service_role;
create table if not exists swim_billing_private.reset_allowed(invoice_id uuid primary key, document_hash text not null, approval_reference text not null check(length(trim(approval_reference))>0));
create table if not exists swim_billing_private.reset_ticket(token uuid primary key, actor uuid not null, generation bigint not null, fingerprint text not null, expires_at timestamptz not null);
revoke all on all tables in schema swim_billing_private from public,anon,authenticated,service_role;
create or replace function swim_billing_private.reset_action(actor uuid, confirmation uuid, phrase text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,swim_billing_private as $$
declare src public.swim_app_data%rowtype; gen bigint; fp text; n bigint; dependent_count bigint; rel text; ticket swim_billing_private.reset_ticket%rowtype; token_id uuid;
begin
 if actor is null or not exists(select 1 from public.swim_app_admin where user_id=actor) then raise exception 'Administrator required' using errcode='42501';end if;
 select * into strict src from public.swim_app_data where singleton=true for update;
 select generation into strict gen from public.swim_billing_generation where singleton;
 select count(*),md5(coalesce(string_agg(id::text||md5(document::text),',' order by id),'')||':'||src.revision||':'||gen) into n,fp from public.swim_billing_invoice;
 if exists(select 1 from public.swim_billing_invoice i left join swim_billing_private.reset_allowed a on a.invoice_id=i.id and a.document_hash=md5(i.document::text) where a.invoice_id is null or coalesce((i.document->>'paid')::bigint,0)<>0) then return jsonb_build_object('ready',false,'count',n,'message','尚有未明確批准為測試嘅單據或已收款單據；拒絕重置。');end if;
 if exists(select 1 from jsonb_array_elements(src.students) s where coalesce((s->>'prepaid')::numeric,0)>0 or coalesce((s->>'remaining')::numeric,0)>0 or exists(select 1 from jsonb_array_elements(coalesce(s->'history','[]')) h where h->>'type'='payment')) or
  coalesce(src.suite->'payments','[]')<>'[]' or coalesce(src.suite->'invoices','[]')<>'[]' or coalesce(src.suite->'officialReceipts','[]')<>'[]' or exists(select 1 from public.swim_billing_paid_lesson) then return jsonb_build_object('ready',false,'count',n,'message','有舊收款、付款證據或堂數權益，須另行核對及復原方案。');end if;
 foreach rel in array array['swim_billing_claim','swim_billing_review','swim_billing_receipt'] loop
  if to_regclass('public.'||rel) is not null then execute format('select count(*) from public.%I',rel) into dependent_count;
    if dependent_count>0 then return jsonb_build_object('ready',false,'count',n,'message','有收據或付款憑證依賴，拒絕清除。');end if;end if;
 end loop;
 if to_regclass('storage.objects') is not null then execute 'select count(*) from storage.objects where bucket_id = ''swim-billing-proof''' into dependent_count; if dependent_count>0 then return jsonb_build_object('ready',false,'count',n,'message','有付款憑證檔案，拒絕重置。');end if;end if;
 if n=0 then return jsonb_build_object('ready',false,'count',0,'message','沒有可重置的測試單據。');end if;
 if confirmation is null then
  delete from swim_billing_private.reset_ticket where expires_at<now() or reset_ticket.actor=reset_action.actor;
  token_id:=gen_random_uuid();insert into swim_billing_private.reset_ticket values(token_id,actor,gen,fp,now()+interval '5 minutes');
  return jsonb_build_object('ready',true,'count',n,'token',token_id,'expiresIn',300);
 end if;
 if phrase is distinct from '確認剷除測試財務資料' then raise exception 'Confirmation required';end if;
 select * into ticket from swim_billing_private.reset_ticket where token=confirmation;
 if not found or ticket.actor<>actor or ticket.generation<>gen or ticket.fingerprint<>fp or ticket.expires_at<=now() then raise exception 'Reset confirmation stale or used';end if;
 delete from public.swim_billing_lesson_link;
 delete from public.swim_billing_invoice;
 delete from swim_billing_private.reset_allowed;
 delete from swim_billing_private.reset_ticket;
 update public.swim_billing_generation set generation=gen+1 where singleton;
 return jsonb_build_object('ready',true,'reset',true,'count',n,'generation',gen+1);
end $$;
revoke all on function swim_billing_private.reset_action(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function swim_billing_private.reset_action(uuid,uuid,text) to service_role;
create or replace function public.swim_billing_reset(actor uuid, confirmation uuid default null, phrase text default null)
returns jsonb language sql security invoker set search_path=pg_catalog,swim_billing_private as $$ select swim_billing_private.reset_action(actor,confirmation,phrase) $$;
revoke all on function public.swim_billing_reset(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.swim_billing_reset(uuid,uuid,text) to service_role;
commit;
