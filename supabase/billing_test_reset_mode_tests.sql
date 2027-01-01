-- Entirely fictional data in a fresh disposable CI database. Roll back all writes.
begin;
do $$begin
 if exists(select 1 from auth.users) or exists(select 1 from public.swim_app_data) or exists(select 1 from public.swim_billing_invoice) then raise exception 'Empty test DB required';end if;
 if (select enabled from swim_billing_private.test_reset_mode where singleton) then raise exception 'Mode must install disabled';end if;
end$$;
insert into auth.users(id,email) values('00000000-0000-4000-8000-000000000091','reset-mode@example.invalid'),('00000000-0000-4000-8000-000000000092','other@example.invalid');
insert into public.swim_app_admin(user_id) values('00000000-0000-4000-8000-000000000091');
insert into public.swim_app_data(students,suite,revision) values
('[{"id":"s1","name":"Fictional","prepaid":0,"remaining":0,"enrollments":[{"id":"e1","courseName":"Test","classSize":"1:2","netFee":330}]}]','{"lessonBookings":[]}',1);
create function public.swim_test_issue_mode_fixture(qty int, gen bigint) returns jsonb language sql as $$
select public.swim_billing_issue_invoice_v2('00000000-0000-4000-8000-000000000091',gen_random_uuid(),jsonb_build_object('scene','NEW','studentId','s1','enrollmentId','e1','qty',qty,'known',0,'issueDate',(now() at time zone 'Asia/Hong_Kong')::date,'route','FPS','template','T02','identity','academy','manualSlots','[]'::jsonb,'revision',1,'generation',gen,'expectedTotal',33000*qty))
$$;
revoke all on function public.swim_test_issue_mode_fixture(int,bigint) from public,anon,authenticated;
grant execute on function public.swim_test_issue_mode_fixture(int,bigint) to service_role;
set local role service_role;
select public.swim_test_issue_mode_fixture(2,0);
do $$begin
 if (public.swim_billing_reset('00000000-0000-4000-8000-000000000091')->>'ready')::boolean then raise exception 'Disabled mode allowed reset';end if;
 begin update swim_billing_private.test_reset_mode set enabled=true;raise exception 'Service can enable mode';exception when insufficient_privilege then null;end;
end$$;
reset role;
update swim_billing_private.test_reset_mode set enabled=true,session_id=gen_random_uuid() where singleton;
set local role service_role;
do $$begin
 if (public.swim_billing_reset('00000000-0000-4000-8000-000000000091')->>'ready')::boolean then raise exception 'Existing invoice silently approved';end if;
end$$;
reset role;
-- Simulate specific owner approval of the pre-existing unpaid test invoice.
insert into swim_billing_private.reset_allowed select i.id,md5(i.document::text),'test-mode:'||m.session_id::text from public.swim_billing_invoice i cross join swim_billing_private.test_reset_mode m where m.singleton;
set local role service_role;
select public.swim_test_issue_mode_fixture(3,0);
do $$declare a uuid:='00000000-0000-4000-8000-000000000091'; token uuid; r jsonb; old jsonb; y jsonb; rejected boolean:=false;
begin
 select to_jsonb(s) into old from public.swim_app_data s;
 r:=public.swim_billing_reset(a);
 if r->>'ready'<>'true' or r->>'count'<>'2' then raise exception 'New test invoice not automatically approved';end if;
 token:=(r->>'token')::uuid;
 begin perform public.swim_billing_reset(a,token,'wrong');exception when others then rejected:=true;end;
 if not rejected then raise exception 'No confirmation enforcement';end if;
 r:=public.swim_billing_reset(a,token,'確認剷除測試財務資料');
 if r->>'reset'<>'true' or r->>'generation'<>'1' or exists(select 1 from public.swim_billing_invoice) then raise exception 'First reset failed';end if;
 y:=public.swim_test_issue_mode_fixture(2,1);
 if right(y->>'no',4)<>'0001' then raise exception 'Sequence did not restart';end if;
 r:=public.swim_billing_reset(a);
 if r->>'ready'<>'true' then raise exception 'Repeat reset not ready';end if;
 r:=public.swim_billing_reset(a,(r->>'token')::uuid,'確認剷除測試財務資料');
 if r->>'reset'<>'true' or r->>'generation'<>'2' then raise exception 'Second reset failed';end if;
 if (select to_jsonb(s) from public.swim_app_data s) is distinct from old then raise exception 'Student data changed';end if;
 perform public.swim_test_issue_mode_fixture(2,2);
end$$;
reset role;
-- Simulate a later payment; the exact-document approval and paid-amount gate both protect it.
update public.swim_billing_invoice set document=jsonb_set(document,'{paid}','33000');
set local role service_role;
do $$begin
 if (public.swim_billing_reset('00000000-0000-4000-8000-000000000091')->>'ready')::boolean then raise exception 'Paid invoice reset allowed';end if;
end$$;
reset role;
update swim_billing_private.test_reset_mode set enabled=false,session_id=gen_random_uuid() where singleton;
set local role service_role;
do $$begin
 if (public.swim_billing_reset('00000000-0000-4000-8000-000000000091')->>'ready')::boolean then raise exception 'Disabled mode allowed reset';end if;
end$$;
reset role;
set local role authenticated;
do $$begin
 begin perform public.swim_billing_reset('00000000-0000-4000-8000-000000000091');raise exception 'Client reset allowed';exception when insufficient_privilege then null;end;
 begin update swim_billing_private.test_reset_mode set enabled=true;raise exception 'Client can enable test mode';exception when insufficient_privilege then null;end;
end$$;
reset role;
rollback;
