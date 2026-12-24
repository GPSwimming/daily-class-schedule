-- Execute ONLY on a fresh unlinked local Supabase project; all fictional rows roll back.
begin;
do $$ begin
 if exists(select 1 from public.swim_app_data) or exists(select 1 from auth.users) or exists(select 1 from public.swim_billing_invoice) then
   raise exception 'Billing test requires an empty disposable database';
 end if;
end $$;
insert into auth.users(id,email,email_confirmed_at) values
('00000000-0000-4000-8000-000000000011','invoice-admin@example.invalid',now()),
('00000000-0000-4000-8000-000000000012','invoice-other@example.invalid',now());
insert into public.swim_app_admin(user_id) values('00000000-0000-4000-8000-000000000011');
insert into public.swim_app_data(students,suite,revision) values
('[{"id":"s1","name":"Synthetic student","studentNumber":"TEST001","remaining":2,"unpaidLessons":1,"enrollments":[{"id":"e1","courseName":"Synthetic course","netFee":280,"classSize":"1:1"}]}]',
 '{"payments":[{"id":"old","receiptNo":"TEST-OLD","amount":280}],"poolLocations":[{"id":"p1","pool":"Synthetic pool","poolType":"public"}]}', 1);
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000011',true);
do $$ begin
 begin perform document from public.swim_billing_invoice; raise exception 'Admin client direct table read permitted'; exception when insufficient_privilege then null; end;
 begin perform public.swim_billing_issue_invoice('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000021','{}'); raise exception 'Client RPC permitted'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role service_role;
do $$
declare actor uuid:='00000000-0000-4000-8000-000000000011'; req uuid:='00000000-0000-4000-8000-000000000021'; x jsonb; a jsonb; b jsonb; rejected boolean; original jsonb;
begin
 select to_jsonb(s) into original from public.swim_app_data s;
 x:=jsonb_build_object('scene','NEW','studentId','s1','enrollmentId','e1','qty',4,'known',0,'issueDate',(now() at time zone 'Asia/Hong_Kong')::date,'route','FPS','template','T02','identity','academy','manualSlots','[]'::jsonb,'singleType','','actualPoolId','','actualPool','','otherPool','','showFirst',false,'revision',1,'expectedTotal',112000);
 a:=public.swim_billing_issue_invoice(actor,req,x);
 if a->>'official'<>'true' or (a->>'total')::bigint<>112000 or (a->>'grant')::int<>0 then raise exception 'Bad invoice'; end if;
 b:=public.swim_billing_issue_invoice(actor,req,x);
 if a is distinct from b then raise exception 'Idempotency failed'; end if;
 b:=public.swim_billing_issue_invoice(actor,'00000000-0000-4000-8000-000000000022',x);
 if a is distinct from b or (select count(*) from public.swim_billing_invoice)<>1 then raise exception 'Duplicate invoice'; end if;
 rejected:=false;begin perform public.swim_billing_issue_invoice(actor,'00000000-0000-4000-8000-000000000023',x||'{"template":"T03"}');exception when others then rejected:=true;end;if not rejected then raise exception 'Formatting duplicate';end if;
 rejected:=false;begin perform public.swim_billing_issue_invoice(actor,'00000000-0000-4000-8000-000000000024',x||'{"qty":3,"revision":0,"expectedTotal":84000}');exception when others then rejected:=true;end;if not rejected then raise exception 'Stale revision';end if;
 rejected:=false;begin perform public.swim_billing_issue_invoice(actor,'00000000-0000-4000-8000-000000000025',x||'{"qty":3,"expectedTotal":1}');exception when others then rejected:=true;end;if not rejected then raise exception 'Client price accepted';end if;
 rejected:=false;begin perform public.swim_billing_issue_invoice(actor,'00000000-0000-4000-8000-000000000026',x||'{"known":5}');exception when others then rejected:=true;end;if not rejected then raise exception 'Excess lessons accepted';end if;
 rejected:=false;begin perform public.swim_billing_issue_invoice('00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000027',x);exception when insufficient_privilege then rejected:=true;end;if not rejected then raise exception 'Non-admin actor accepted';end if;
 -- Independent year sequences based on document date, not creation date.
 a:=public.swim_billing_issue_invoice(actor,'00000000-0000-4000-8000-000000000028',x||'{"issueDate":"2025-03-31"}');
 b:=public.swim_billing_issue_invoice(actor,'00000000-0000-4000-8000-000000000029',x||'{"issueDate":"2025-04-01"}');
 if a->>'no'<>'INV20250001' or b->>'no'<>'INV20260001' then raise exception 'Fiscal boundary failed'; end if;
 b:=public.swim_billing_issue_invoice(actor,'00000000-0000-4000-8000-000000000030',x||'{"issueDate":"2025-03-30"}');
 if b->>'no'<>'INV20250002' then raise exception 'Backdated issuance order failed'; end if;
 if (select to_jsonb(s) from public.swim_app_data s) is distinct from original then raise exception 'Source changed';end if;
 begin update public.swim_billing_invoice set document='{}';raise exception 'Service update unexpectedly allowed';exception when insufficient_privilege then null;end;
 begin delete from public.swim_billing_invoice;raise exception 'Service delete unexpectedly allowed';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
