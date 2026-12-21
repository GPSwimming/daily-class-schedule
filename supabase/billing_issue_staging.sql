-- REVIEW/STAGING ONLY. Do not run against production. No series initialized automatically.
-- Formal immutable document ledger. Separate from the browser-synchronized JSON collections.
begin;
create table if not exists public.swim_billing_series (
  doc_type text not null check (doc_type in ('INV','OR')),
  fiscal_end integer not null check (fiscal_end between 2000 and 2199),
  channel text not null check (channel in ('','FPS','PM','AP','WP','AH')),
  last_no integer not null check (last_no between 0 and 9999),
  is_open boolean not null default false,
  primary key(doc_type,fiscal_end,channel),
  check ((doc_type='INV' and channel='') or (doc_type='OR' and channel<>''))
);
create table if not exists public.swim_billing_documents (
  id uuid primary key default gen_random_uuid(), request_id uuid unique not null,
  doc_type text not null, fiscal_end integer not null, channel text not null,
  sequence_no integer not null check (sequence_no between 1 and 9999),
  document_no text unique not null, effective_date date not null,
  issued_at timestamptz not null default now(), actor_id uuid not null,
  student_id text not null, payment_id text unique, invoice_id uuid references public.swim_billing_documents(id),
  total_cents bigint not null check(total_cents>=0), snapshot jsonb not null,
  request_payload jsonb not null,
  unique(doc_type,fiscal_end,channel,sequence_no),
  foreign key(doc_type,fiscal_end,channel) references public.swim_billing_series(doc_type,fiscal_end,channel),
  check ((doc_type='INV' and payment_id is null and invoice_id is null) or (doc_type='OR' and payment_id is not null))
);
create table if not exists public.swim_billing_voids (
  document_id uuid primary key references public.swim_billing_documents(id), reason text not null check(length(trim(reason))>0),
  voided_at timestamptz not null default now(), actor_id uuid not null
);
alter table public.swim_billing_series enable row level security;
alter table public.swim_billing_documents enable row level security;
alter table public.swim_billing_voids enable row level security;
revoke all on public.swim_billing_series,public.swim_billing_documents,public.swim_billing_voids from public,anon,authenticated;
grant select,insert,update on public.swim_billing_series to service_role;
grant select,insert on public.swim_billing_documents, public.swim_billing_voids to service_role;
-- Every call is made by a future admin-only Edge Function after revalidating JWT + admin allowlist.
-- This is an invoker function, not a public authenticated-client endpoint. The service role stays server-side.
create or replace function public.swim_billing_issue_staging(
  p_request_id uuid,p_actor_id uuid,p_doc_type text,p_effective_date date,p_channel text,
  p_student_id text,p_payment_id text,p_invoice_id uuid,p_lines jsonb,p_backdate_reason text,p_expected_revision bigint
) returns public.swim_billing_documents
language plpgsql security invoker set search_path='' as $$
declare
  v_fy integer; v_series text; v_seq integer; v_no text; v_student jsonb; v_payment jsonb; v_company jsonb;
  v_row public.swim_billing_documents; v_invoice public.swim_billing_documents; v_payload jsonb; v_snapshot jsonb;
  v_data public.swim_app_data%rowtype; v_line jsonb; v_enrollment jsonb; v_qty integer; v_fee bigint; v_sum bigint:=0;
begin
  if p_request_id is null or p_actor_id is null or not exists(select 1 from public.swim_app_admin a where a.user_id=p_actor_id) then raise exception 'Admin authorization required'; end if;
  if p_doc_type not in ('INV','OR') or p_doc_type is null or p_effective_date is null or p_channel is null or p_channel not in ('FPS','PM','AP','WP','AH') then raise exception 'Invalid document type, date or channel'; end if;
  if p_effective_date>(now() at time zone 'Asia/Hong_Kong')::date then raise exception 'Future issue date not allowed'; end if;
  if p_effective_date<>(now() at time zone 'Asia/Hong_Kong')::date and coalesce(trim(p_backdate_reason),'')='' then raise exception 'Backdate reason required'; end if;
  if p_doc_type='INV' and (p_payment_id is not null or p_invoice_id is not null) then raise exception 'Invoice is unpaid'; end if;
  if p_doc_type='OR' and nullif(trim(p_payment_id),'') is null then raise exception 'Verified payment required'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100 then raise exception 'Invalid line list'; end if;
  v_payload:=jsonb_build_object('actorId',p_actor_id,'type',p_doc_type,'effectiveDate',p_effective_date,'channel',p_channel,'studentId',p_student_id,'paymentId',p_payment_id,'invoiceId',p_invoice_id,'lines',p_lines,'backdateReason',p_backdate_reason);
  -- Same request, including a lost HTTP response, always returns the original document.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_id::text,0));
  select * into v_row from public.swim_billing_documents where request_id=p_request_id;
  if found then if v_row.request_payload<>v_payload then raise exception 'Request ID reused for different data'; end if; return v_row; end if;
  -- Lock authoritative source and verify exact revision before any financial allocation.
  select * into v_data from public.swim_app_data where singleton=true for update;
  if not found or v_data.revision<>p_expected_revision or p_expected_revision is null then raise exception 'Cloud revision conflict'; end if;
  select x into v_student from jsonb_array_elements(v_data.students) x where x->>'id'=p_student_id;
  if v_student is null then raise exception 'Student not found'; end if;
  v_company:=v_data.suite#>'{settings,companyProfile}';
  if v_company is null then raise exception 'Company profile not configured'; end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    if (v_line->>'quantity') !~ '^[0-9]{1,3}$' or (v_line->>'feeCents') !~ '^-?[0-9]{1,9}$' or nullif(trim(v_line->>'name'),'') is null then raise exception 'Invalid item'; end if;
    v_qty:=(v_line->>'quantity')::integer;v_fee:=(v_line->>'feeCents')::bigint;
    if v_qty is null or v_fee is null or v_qty not between 1 and 999 then raise exception 'Invalid quantity or fee'; end if;
    if v_line->>'type'='course' then
      select e into v_enrollment from jsonb_array_elements(coalesce(v_student->'enrollments','[]'::jsonb)) e where e->>'id'=v_line->>'enrollmentId';
      if v_enrollment is null or v_enrollment->>'netFee' is null or v_fee<0 or v_fee<>round((v_enrollment->>'netFee')::numeric*100) or v_line->>'name'<>v_enrollment->>'courseName' then raise exception 'Course fee or enrollment changed'; end if;
    elsif v_line->>'type'='discount' then if v_fee>0 then raise exception 'Discount must be negative'; end if;
    elsif v_line->>'type'='extra' then if v_fee<0 then raise exception 'Extra charge must be nonnegative'; end if;
    else raise exception 'Unknown item type'; end if;
    v_sum:=v_sum+v_qty*v_fee;
  end loop;
  if v_sum<0 then raise exception 'Negative invoice total'; end if;
  if p_doc_type='OR' then
    select x into v_payment from jsonb_array_elements(coalesce(v_data.suite->'payments','[]'::jsonb)) x where x->>'id'=p_payment_id and x->>'studentId'=p_student_id;
    if v_payment is null or v_payment->>'amount' is null or v_payment->>'date' is null or round((v_payment->>'amount')::numeric*100)<>v_sum or (v_payment->>'date')::date<>p_effective_date then raise exception 'Confirmed payment does not match receipt'; end if;
    -- Legacy methods do not distinguish the two FPS accounts: do not issue until a future gateway supplies an audited routing mapping.
    if v_payment->>'billingChannel' is distinct from p_channel then raise exception 'Payment route has not been independently verified'; end if;
    if exists(select 1 from public.swim_billing_documents where payment_id=p_payment_id) then raise exception 'Payment already receipted'; end if;
    if p_invoice_id is not null then
      select * into v_invoice from public.swim_billing_documents where id=p_invoice_id and doc_type='INV' and student_id=p_student_id for update;
      if not found or v_invoice.total_cents<>v_sum or exists(select 1 from public.swim_billing_voids where document_id=p_invoice_id) or exists(select 1 from public.swim_billing_documents where invoice_id=p_invoice_id) then raise exception 'Invoice cannot be linked or already settled'; end if;
    end if;
  end if;
  v_fy:=extract(year from p_effective_date)::integer + case when extract(month from p_effective_date)>=4 then 1 else 0 end;
  v_series:=case when p_doc_type='INV' then '' else p_channel end;
  -- A single row update locks the series, and transaction rollback restores the counter if insert fails.
  update public.swim_billing_series set last_no=last_no+1 where doc_type=p_doc_type and fiscal_end=v_fy and channel=v_series and is_open and last_no<9999 returning last_no into v_seq;
  if not found then raise exception 'Series not approved/open or full'; end if;
  v_no:=p_doc_type||v_fy::text||lpad(v_seq::text,4,'0')||case when p_doc_type='OR' then '/'||p_channel else '' end;
  v_snapshot:=jsonb_build_object('templateVersion','invoice-pdf-v4','student',jsonb_build_object('id',v_student->>'id','name',v_student->>'name','guardianName',v_student->>'guardianName','whatsapp',v_student->>'whatsapp'),'company',v_company,'lines',p_lines,'payment',v_payment,'paymentChannel',p_channel,'backdateReason',p_backdate_reason,'cloudRevision',v_data.revision);
  insert into public.swim_billing_documents(request_id,doc_type,fiscal_end,channel,sequence_no,document_no,effective_date,actor_id,student_id,payment_id,invoice_id,total_cents,snapshot,request_payload)
  values(p_request_id,p_doc_type,v_fy,v_series,v_seq,v_no,p_effective_date,p_actor_id,p_student_id,p_payment_id,p_invoice_id,v_sum,v_snapshot,v_payload) returning * into v_row;
  return v_row;
end $$;
revoke execute on function public.swim_billing_issue_staging(uuid,uuid,text,date,text,text,text,uuid,jsonb,text,bigint) from public,anon,authenticated;
grant execute on function public.swim_billing_issue_staging(uuid,uuid,text,date,text,text,text,uuid,jsonb,text,bigint) to service_role;
commit;
-- No inserts into series here. Seed each reviewed accounting-year series with the highest USED number, including voids.
-- Never reset an existing series; reconcile all offline/legacy official receipts before opening.
