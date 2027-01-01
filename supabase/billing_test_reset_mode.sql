-- Temporary, operator-controlled test-reset mode. Disabled by default.
-- Installation does not delete or approve any production invoice.
begin;
create table if not exists swim_billing_private.test_reset_mode (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 session_id uuid not null default gen_random_uuid()
);
alter table swim_billing_private.test_reset_mode enable row level security;
revoke all on swim_billing_private.test_reset_mode from public,anon,authenticated,service_role;
insert into swim_billing_private.test_reset_mode(singleton) values(true) on conflict do nothing;
-- Only inserts made while the operator has enabled this session are eligible.
-- Paid, unknown-payment and pre-existing invoices are not auto-approved.
create or replace function swim_billing_private.approve_test_invoice_insert()
returns trigger language plpgsql security definer set search_path=pg_catalog,swim_billing_private as $$
declare mode_session uuid;
begin
 if TG_OP <> 'INSERT' or TG_TABLE_SCHEMA <> 'public' or TG_TABLE_NAME <> 'swim_billing_invoice' then
  raise exception 'Invalid test approval trigger';
 end if;
 if new.document->>'paid' is distinct from '0' then return new; end if;
 select session_id into mode_session from swim_billing_private.test_reset_mode where singleton and enabled for share;
 if found then
  insert into swim_billing_private.reset_allowed(invoice_id,document_hash,approval_reference)
  values(new.id,md5(new.document::text),'test-mode:'||mode_session::text);
 end if;
 return new;
end $$;
revoke all on function swim_billing_private.approve_test_invoice_insert() from public,anon,authenticated,service_role;
drop trigger if exists swim_billing_test_invoice_insert on public.swim_billing_invoice;
create trigger swim_billing_test_invoice_insert after insert on public.swim_billing_invoice for each row execute function swim_billing_private.approve_test_invoice_insert();
create or replace function swim_billing_private.reset_action(actor uuid, confirmation uuid, phrase text)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public,swim_billing_private as $$
declare src public.swim_app_data%rowtype; gen bigint; fp text; n bigint; dependent_count bigint; rel text; ticket swim_billing_private.reset_ticket%rowtype; token_id uuid; mode_session uuid; reset_ids uuid[]; removed_count bigint;
begin
 if actor is null or not exists(select 1 from public.swim_app_admin where user_id=actor) then raise exception 'Administrator required' using errcode='42501';end if;
 select * into strict src from public.swim_app_data where singleton=true for update;
 -- Serialize mode changes with issuance and reset using the existing source lock.
 select session_id into mode_session from swim_billing_private.test_reset_mode where singleton and enabled for share;
 if not found then return jsonb_build_object('ready',false,'message','測試重置模式未啟用。');end if;
 select generation into strict gen from public.swim_billing_generation where singleton;
 select count(*),md5(coalesce(string_agg(id::text||md5(document::text),',' order by id),'')||':'||src.revision||':'||gen||':'||mode_session::text) into n,fp from public.swim_billing_invoice;
 if exists(select 1 from public.swim_billing_invoice i left join swim_billing_private.reset_allowed a on a.invoice_id=i.id and a.document_hash=md5(i.document::text) and a.approval_reference='test-mode:'||mode_session::text where a.invoice_id is null or (i.document->>'paid') is distinct from '0') then return jsonb_build_object('ready',false,'count',n,'message','尚有未明確批准為測試嘅單據或已收款單據；拒絕重置。');end if;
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
 -- Hosted PostgreSQL rejects DELETE without WHERE. Restrict every deletion
 -- to the exact, confirmed, unpaid test session; never bypass that guard.
 select coalesce(array_agg(i.id),array[]::uuid[]) into reset_ids
 from public.swim_billing_invoice i join swim_billing_private.reset_allowed a
 on a.invoice_id=i.id and a.document_hash=md5(i.document::text)
 where a.approval_reference='test-mode:'||mode_session::text and i.document->>'paid'='0';
 if cardinality(reset_ids)<>n then raise exception 'Reset invoice scope changed';end if;
 delete from public.swim_billing_lesson_link where invoice_id=any(reset_ids);
 delete from public.swim_billing_invoice where id=any(reset_ids) and document->>'paid'='0';
 get diagnostics removed_count=row_count;
 if removed_count<>n then raise exception 'Reset invoice scope changed';end if;
 delete from swim_billing_private.reset_allowed where invoice_id=any(reset_ids) and approval_reference='test-mode:'||mode_session::text;
 delete from swim_billing_private.reset_ticket where generation<=gen;
 update public.swim_billing_generation set generation=gen+1 where singleton;
 return jsonb_build_object('ready',true,'reset',true,'count',n,'generation',gen+1);
end $$;
revoke all on function swim_billing_private.reset_action(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function swim_billing_private.reset_action(uuid,uuid,text) to service_role;

commit;
