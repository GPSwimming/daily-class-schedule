-- R6 payment workflow foundation. Apply ONLY to an unlinked synthetic environment.
-- No production activation; no mutation of student balances or existing invoices.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('swim-billing-proof','swim-billing-proof',false,5242880,array['image/jpeg','image/png','application/pdf'])
on conflict(id) do nothing;

create table if not exists public.swim_billing_claim (
 id uuid primary key,
 invoice_id uuid not null references public.swim_billing_invoice(id) on delete restrict,
 submitted_by uuid not null references auth.users(id) on delete restrict,
 proof_path text not null unique,
 claimed_at timestamptz not null default now()
);
create table if not exists public.swim_billing_review (
 claim_id uuid primary key references public.swim_billing_claim(id) on delete restrict,
 invoice_id uuid not null references public.swim_billing_invoice(id) on delete restrict,
 reviewed_by uuid not null references auth.users(id) on delete restrict,
 accepted boolean not null,
 amount_cents bigint,
 payment_date date,
 channel text,
 bank_reference text,
 reviewed_at timestamptz not null default now(),
 check (not accepted or (amount_cents is not null and amount_cents>0 and payment_date is not null and channel in ('FPS','PM','AP','WP','AH') and nullif(trim(bank_reference),'') is not null))
);
create unique index if not exists swim_billing_one_accepted_per_invoice on public.swim_billing_review(invoice_id) where accepted;
create unique index if not exists swim_billing_one_reference on public.swim_billing_review(channel,lower(trim(bank_reference))) where accepted;
create table if not exists public.swim_billing_receipt (
 id uuid primary key,
 claim_id uuid not null unique references public.swim_billing_review(claim_id) on delete restrict,
 receipt_no text not null unique,
 receipt_date date not null,
 fiscal_year integer not null,
 channel text not null check(channel in ('FPS','PM','AP','WP','AH')),
 issued_by uuid not null references auth.users(id) on delete restrict,
 document jsonb not null,
 created_at timestamptz not null default now()
);
alter table public.swim_billing_claim enable row level security;
alter table public.swim_billing_review enable row level security;
alter table public.swim_billing_receipt enable row level security;
revoke all on public.swim_billing_claim,public.swim_billing_review,public.swim_billing_receipt from public,anon,authenticated,service_role;
grant select,insert on public.swim_billing_claim,public.swim_billing_review,public.swim_billing_receipt to service_role;

-- Actor is supplied by the trusted gateway after JWT validation, never by a browser.
create or replace function public.swim_billing_claim_payment(actor uuid, request_id uuid, invoice uuid, proof text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare item public.swim_billing_invoice%rowtype; prior public.swim_billing_claim%rowtype; source public.swim_app_data%rowtype;
begin
 if actor is null or request_id is null or invoice is null or proof is null or
   proof !~ ('^'||actor::text||'/'||request_id::text||'\.(pdf|jpg|png)$') then
   raise exception 'Invalid proof request' using errcode='22023';
 end if;
 select * into source from public.swim_app_data where singleton=true for update;
 select * into item from public.swim_billing_invoice where id=invoice;
 if item.id is null or not exists (
   select 1 from public.swim_parent_portal p, jsonb_array_elements(source.students) s
    where p.user_id=actor and p.active and s->>'id'=item.student_id and p.family_id=coalesce(nullif(s->>'parentFamilyId',''),s->>'id')
 ) then raise exception 'Invoice not available to this family' using errcode='42501'; end if;
 select * into prior from public.swim_billing_claim where id=request_id;
 if found then
  if prior.invoice_id<>invoice or prior.proof_path<>proof or prior.submitted_by<>actor then raise exception 'Request already used'; end if;
  return to_jsonb(prior);
 end if;
 if exists(select 1 from public.swim_billing_claim c left join public.swim_billing_review r on r.claim_id=c.id where c.invoice_id=invoice and (r.claim_id is null or r.accepted)) then
  raise exception 'Invoice already has pending or accepted evidence';
 end if;
 if not exists(select 1 from storage.objects o join storage.buckets b on b.id=o.bucket_id where o.bucket_id='swim-billing-proof' and o.name=proof and not b.public) then
  raise exception 'Private payment proof missing';
 end if;
 insert into public.swim_billing_claim(id,invoice_id,submitted_by,proof_path) values(request_id,invoice,actor,proof) returning * into prior;
 return to_jsonb(prior);
end $$;

-- First-step verification only. Full payment for one invoice, no split payments
-- or partial allocation until the entitlement and reconciliation workflows are approved.
create or replace function public.swim_billing_verify_payment(actor uuid, claim uuid, accept boolean, amount bigint, paid_on date, route text, reference text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare c public.swim_billing_claim%rowtype; i public.swim_billing_invoice%rowtype; r public.swim_billing_review%rowtype; today date:=(now() at time zone 'Asia/Hong_Kong')::date;
begin
 if actor is null or not exists(select 1 from public.swim_app_admin where user_id=actor) then raise exception 'Administrator required' using errcode='42501'; end if;
 if accept is null then raise exception 'Verification decision required'; end if;
 perform 1 from public.swim_app_data where singleton=true for update;
 select * into c from public.swim_billing_claim where id=claim;
 if not found then raise exception 'Unknown claim'; end if;
 select * into i from public.swim_billing_invoice where id=c.invoice_id;
 if accept then
   if amount is distinct from i.total_cents or paid_on is null or paid_on<date '2000-01-01' or paid_on>today or route is null or route not in ('FPS','PM','AP','WP','AH') or nullif(trim(reference),'') is null or length(reference)>200 then
     raise exception 'Check full amount, payment date, channel and bank reference';
   end if;
   reference:=trim(reference);
 else amount:=null;paid_on:=null;route:=null;reference:=null;
 end if;
 select * into r from public.swim_billing_review where claim_id=claim;
 if found then
   if (r.accepted,r.amount_cents,r.payment_date,r.channel,r.bank_reference) is distinct from (accept,amount,paid_on,route,reference) then raise exception 'Review already recorded; no overwrite'; end if;
   return to_jsonb(r);
 end if;
 insert into public.swim_billing_review(claim_id,invoice_id,reviewed_by,accepted,amount_cents,payment_date,channel,bank_reference)
 values(claim,c.invoice_id,actor,accept,amount,paid_on,route,reference) returning * into r;
 return to_jsonb(r);
end $$;

-- Second document sequence, independent for each fiscal year and payment route.
-- Receipt is not a second payment. The transaction records the immutable receipt
-- snapshot; entitlement allocation is deliberately not activated in this draft.
create or replace function public.swim_billing_make_receipt(actor uuid, request_id uuid, claim uuid, dated date)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare r public.swim_billing_review%rowtype; i public.swim_billing_invoice%rowtype; o public.swim_billing_receipt%rowtype; fy integer; serial integer; no text; doc jsonb;
begin
 if actor is null or not exists(select 1 from public.swim_app_admin where user_id=actor) then raise exception 'Administrator required' using errcode='42501'; end if;
 if request_id is null or dated is null or dated<date '2000-01-01' or dated>(now() at time zone 'Asia/Hong_Kong')::date then raise exception 'Invalid receipt date'; end if;
 perform 1 from public.swim_app_data where singleton=true for update;
 select * into r from public.swim_billing_review where claim_id=claim and accepted;
 if not found then raise exception 'Verified payment required'; end if;
 if dated<r.payment_date then raise exception 'Receipt cannot predate payment';end if;
 select * into o from public.swim_billing_receipt where id=request_id;
 if not found then select * into o from public.swim_billing_receipt where claim_id=claim; end if;
 if found then
  if o.claim_id<>claim or o.receipt_date<>dated then raise exception 'Receipt already recorded; no overwrite';end if;
  return o.document;
 end if;
 select * into i from public.swim_billing_invoice where id=r.invoice_id;
 fy:=extract(year from dated)::integer+case when extract(month from dated)>=4 then 1 else 0 end;
 select coalesce(max(substring(receipt_no from 7 for 4)::integer),0)+1 into serial from public.swim_billing_receipt where fiscal_year=fy and channel=r.channel;
 if serial>9999 then raise exception 'Receipt sequence exhausted'; end if;
 no:='OR'||fy||lpad(serial::text,4,'0')||'/'||r.channel;
 doc:=jsonb_build_object('id',request_id,'no',no,'invoiceNo',i.invoice_no,'invoiceId',i.id,'student',i.document->'student','items',i.document->'items','total',r.amount_cents,'paid',r.amount_cents,'route',r.channel,'paymentDate',r.payment_date,'effective',dated,'fy',fy,'official',true,'kind','OR','template',i.document->'template','identity',i.document->'identity');
 insert into public.swim_billing_receipt(id,claim_id,receipt_no,receipt_date,fiscal_year,channel,issued_by,document)
 values(request_id,claim,no,dated,fy,r.channel,actor,doc);
 return doc;
end $$;
revoke all on function public.swim_billing_claim_payment(uuid,uuid,uuid,text),public.swim_billing_verify_payment(uuid,uuid,boolean,bigint,date,text,text),public.swim_billing_make_receipt(uuid,uuid,uuid,date) from public,anon,authenticated;
grant execute on function public.swim_billing_claim_payment(uuid,uuid,uuid,text),public.swim_billing_verify_payment(uuid,uuid,boolean,bigint,date,text,text),public.swim_billing_make_receipt(uuid,uuid,uuid,date) to service_role;
commit;
