-- Synthetic database only, all fixture rows roll back.
begin;
do $$ begin
 if exists(select 1 from public.swim_app_data) or exists(select 1 from auth.users) or exists(select 1 from public.swim_billing_invoice) then raise exception 'Requires isolated empty database'; end if;
end $$;
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-4000-8000-000000000011','pay-admin@example.invalid',now()),
 ('00000000-0000-4000-8000-000000000012','pay-parent@example.invalid',now()),
 ('00000000-0000-4000-8000-000000000013','pay-other@example.invalid',now());
insert into public.swim_app_admin(user_id) values('00000000-0000-4000-8000-000000000011');
insert into public.swim_parent_portal(user_id,family_id,login_email) values
 ('00000000-0000-4000-8000-000000000012','s1','pay-parent@example.invalid'),
 ('00000000-0000-4000-8000-000000000013','s2','pay-other@example.invalid');
insert into public.swim_app_data(students,suite,revision) values
 ('[{"id":"s1","name":"Synthetic student","studentNumber":"TEST001","remaining":0,"prepaid":0,"unpaidLessons":0,"enrollments":[{"id":"e1","courseName":"Synthetic course","netFee":280,"classSize":"1:1"}]}]','{}',1);
insert into storage.objects(bucket_id,name) values('swim-billing-proof','00000000-0000-4000-8000-000000000012/00000000-0000-4000-8000-000000000031.png');
set local role authenticated;
do $$ begin
 begin perform * from public.swim_billing_claim; raise exception 'Direct claim read permitted'; exception when insufficient_privilege then null;end;
 begin perform public.swim_billing_verify_payment(null,null,true,1,current_date,'FPS','test');raise exception 'Direct verification permitted';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role service_role;
do $$
declare admin uuid:='00000000-0000-4000-8000-000000000011'; p uuid:='00000000-0000-4000-8000-000000000012'; stranger uuid:='00000000-0000-4000-8000-000000000013';
 invoice uuid:='00000000-0000-4000-8000-000000000021'; claim uuid:='00000000-0000-4000-8000-000000000031'; receipt uuid:='00000000-0000-4000-8000-000000000041';
 proof text:=p::text||'/'||claim::text||'.png'; a jsonb; b jsonb; rejected boolean; original jsonb;
begin
 select to_jsonb(s) into original from public.swim_app_data s;
 a:=public.swim_billing_issue_invoice(admin,invoice,jsonb_build_object('scene','NEW','studentId','s1','enrollmentId','e1','qty',1,'known',0,'issueDate','2025-03-31','route','FPS','template','T02','identity','academy','manualSlots','[]'::jsonb,'singleType','perLesson','revision',1,'expectedTotal',28000));
 rejected:=false;begin perform public.swim_billing_claim_payment(stranger,claim,invoice,stranger::text||'/'||claim::text||'.png');exception when insufficient_privilege then rejected:=true;end;if not rejected then raise exception 'Cross-family access';end if;
 rejected:=false;begin perform public.swim_billing_make_receipt(admin,receipt,claim,'2025-04-01');exception when others then rejected:=true;end;if not rejected then raise exception 'Unverified receipt';end if;
 a:=public.swim_billing_claim_payment(p,claim,invoice,proof); b:=public.swim_billing_claim_payment(p,claim,invoice,proof);
 if a is distinct from b then raise exception 'Claim retry changed result';end if;
 rejected:=false;begin perform public.swim_billing_verify_payment(p,claim,true,28000,'2025-03-31','FPS','SYN1');exception when insufficient_privilege then rejected:=true;end;if not rejected then raise exception 'Parent verified payment';end if;
 rejected:=false;begin perform public.swim_billing_verify_payment(admin,claim,true,1,'2025-03-31','FPS','SYN1');exception when others then rejected:=true;end;if not rejected then raise exception 'Wrong amount accepted';end if;
 a:=public.swim_billing_verify_payment(admin,claim,true,28000,'2025-03-31','FPS','SYN1'); b:=public.swim_billing_verify_payment(admin,claim,true,28000,'2025-03-31','FPS','SYN1');
 if a is distinct from b then raise exception 'Verification retry changed result';end if;
 a:=public.swim_billing_make_receipt(admin,receipt,claim,'2025-04-01');b:=public.swim_billing_make_receipt(admin,receipt,claim,'2025-04-01');
 if a is distinct from b or a->>'no'<>'OR20260001/FPS' or a->>'invoiceNo'<>'INV20250001' then raise exception 'Receipt sequence or retry failed';end if;
 if (select count(*) from public.swim_billing_receipt)<>1 then raise exception 'Duplicate receipt';end if;
 if (select to_jsonb(s) from public.swim_app_data s) is distinct from original then raise exception 'Unapproved student balance mutation';end if;
 begin delete from public.swim_billing_review;raise exception 'Review deletion allowed';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
