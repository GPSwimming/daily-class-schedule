-- Disposable empty CI only. Every change rolls back.
begin;
do $$begin
 if exists(select 1 from auth.users) or exists(select 1 from public.swim_app_data) or exists(select 1 from public.swim_billing_invoice) then raise exception 'Empty test DB required';end if;
end$$;
insert into auth.users(id,email) values('00000000-0000-4000-8000-000000000091','history@example.invalid'),('00000000-0000-4000-8000-000000000092','other@example.invalid');
insert into public.swim_app_admin(user_id) values('00000000-0000-4000-8000-000000000091');
insert into public.swim_app_data(students,suite,revision)
select jsonb_agg(jsonb_build_object('id','s'||n,'name','Fictional '||n,'prepaid',0,'remaining',0,'enrollments',jsonb_build_array(jsonb_build_object('id','e'||n,'courseName','Test','classSize','1:2','netFee',330)))),
jsonb_build_object('lessonBookings',jsonb_agg(jsonb_build_object('id','b'||n,'date',make_date(extract(year from now())::int-case when extract(month from now())<4 then 1 else 0 end-case when n in (2,4) then 1 else 0 end,4,1),'studentIds',jsonb_build_array('s'||n),'courseName','Test','attendance',jsonb_build_object('s'||n,jsonb_build_object('status','present')), 'start','10:00','end','11:00'))),1
from generate_series(1,4) n;
insert into public.swim_billing_paid_lesson(student_id,booking_id,amount_cents,payment_date,channel,proof_reference,verified_by)
select 's'||n,'b'||n,33000,current_date,'FPS','synthetic-proof-'||n,'00000000-0000-4000-8000-000000000091' from generate_series(3,4) n;
set local role authenticated;
do $$begin
 begin perform public.swim_billing_reset('00000000-0000-4000-8000-000000000091');raise exception 'Client reset allowed';exception when insufficient_privilege then null;end;
 begin perform public.swim_billing_history_status();raise exception 'Client history allowed';exception when insufficient_privilege then null;end;
end$$;
reset role;
set local role service_role;
do $$
declare a uuid:='00000000-0000-4000-8000-000000000091'; r uuid; x jsonb; y jsonb; old jsonb; n int; rejected boolean; d date:=(now() at time zone 'Asia/Hong_Kong')::date; fy int:=extract(year from d)::int+case when extract(month from d)>=4 then 1 else 0 end;
begin
 select to_jsonb(s) into old from public.swim_app_data s;
 for n in 1..4 loop
  x:=jsonb_build_object('scene','PURSUE','mode','H0'||n,'studentId','s'||n,'enrollmentId','e'||n,'sourceIds',jsonb_build_array('b'||n),'issueDate',case when n in (2,4) then make_date(fy-1,3,31) else d end,'route','FPS','template','T03','identity','academy','revision',1,'generation',0,'expectedTotal',33000);
  r:=gen_random_uuid();
  y:=public.swim_billing_issue_invoice_v2(a,r,x);
  if y->>'official'<>'true' or y->>'no'<>('INV'||(fy-case when n in (2,4) then 1 else 0 end)||lpad((case when n>2 then 2 else 1 end)::text,4,'0')) or (y->>'paid')::int<>(case when n>2 then 33000 else 0 end) then raise exception 'Wrong historical document %',n;end if;
  if public.swim_billing_issue_invoice_v2(a,gen_random_uuid(),x) is distinct from y then raise exception 'Dedup failed';end if;
  rejected:=false;begin perform public.swim_billing_issue_invoice_v2(a,gen_random_uuid(),x||'{"template":"T02"}');exception when others then rejected:=true;end;if not rejected then raise exception 'Formatting duplicate';end if;
 end loop;
 if (select count(*) from public.swim_billing_lesson_link)<>4 then raise exception 'Missing lesson links';end if;
 if (public.swim_billing_reset(a)->>'ready')::boolean then raise exception 'Unapproved reset allowed';end if;
 if (select to_jsonb(s) from public.swim_app_data s) is distinct from old then raise exception 'Source changed';end if;
end$$;
reset role;
-- ONLY synthetic CI records: remove fixture evidence and invoices to test safe reset.
delete from public.swim_billing_lesson_link;
delete from public.swim_billing_invoice;
delete from public.swim_billing_paid_lesson;
set local role service_role;
select public.swim_billing_issue_invoice_v2('00000000-0000-4000-8000-000000000091',gen_random_uuid(),jsonb_build_object('scene','NEW','studentId','s1','enrollmentId','e1','qty',2,'known',0,'issueDate',(now() at time zone 'Asia/Hong_Kong')::date,'route','FPS','template','T02','identity','academy','manualSlots','[]'::jsonb,'revision',1,'generation',0,'expectedTotal',66000));
reset role;
insert into swim_billing_private.reset_allowed select id,md5(document::text),'Synthetic CI only' from public.swim_billing_invoice;
set local role service_role;
do $$declare a uuid:='00000000-0000-4000-8000-000000000091'; x jsonb; token uuid; old jsonb; rejected boolean:=false;
begin
 select to_jsonb(s) into old from public.swim_app_data s;
 token:=(public.swim_billing_reset(a)->>'token')::uuid;
 if token is null then raise exception 'Missing approved reset ticket';end if;
 begin perform public.swim_billing_reset(a,token,'wrong');exception when others then rejected:=true;end;
 if not rejected then raise exception 'Missing confirmation accepted';end if;
 x:=public.swim_billing_reset(a,token,'確認剷除測試財務資料');
 if x->>'reset'<>'true' or x->>'generation'<>'1' or exists(select 1 from public.swim_billing_invoice) then raise exception 'Reset failed';end if;
 if (select to_jsonb(s) from public.swim_app_data s) is distinct from old then raise exception 'Reset modified student or booking data';end if;
 rejected:=false;begin perform public.swim_billing_issue_invoice_v2(a,gen_random_uuid(),'{"generation":0}');exception when others then rejected:=true;end;if not rejected then raise exception 'Stale generation accepted';end if;
end$$;
reset role;
rollback;
