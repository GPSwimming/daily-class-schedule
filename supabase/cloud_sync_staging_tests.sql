-- STAGING ONLY: uses fictional records and rollback. Never execute on production.
begin;
do $$ begin
  if exists (select 1 from public.swim_app_data)
     or exists (select 1 from public.swim_app_admin)
     or exists (select 1 from auth.users) then
    raise exception 'Staging must have no business rows or Auth users before this test';
  end if;
end $$;
insert into auth.users(id,email,email_confirmed_at) values
('00000000-0000-4000-8000-000000000001','sync-admin@example.invalid',now()),
('00000000-0000-4000-8000-000000000002','sync-parent@example.invalid',now()),
('00000000-0000-4000-8000-000000000003','sync-tutor@example.invalid',now());
insert into public.swim_app_admin(user_id) values('00000000-0000-4000-8000-000000000001');
insert into public.swim_parent_portal(user_id, family_id, login_email) values
('00000000-0000-4000-8000-000000000002','fixture-student','sync-parent@example.invalid');
insert into public.swim_tutor_portal(email,user_id,snapshot) values
('sync-tutor@example.invalid','00000000-0000-4000-8000-000000000003','{"assignments":[]}');
insert into public.swim_app_data(students,suite,revision) values
('[{"id":"fixture-student","studentNumber":"KTEST1"}]', '{"lessonBookings":[{"id":"fixture-lesson"}],"payments":[]}', 0);
set local role anon;
do $$ begin
  begin
    perform students from public.swim_app_data;
    raise exception 'Anonymous role unexpectedly has read access';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
  if exists (select 1 from public.swim_app_data) then raise exception 'Parent can read admin data'; end if;
  update public.swim_app_data set revision=revision+1;
  if found then raise exception 'Parent can write admin data'; end if;
  if not exists (select 1 from public.swim_parent_portal) then raise exception 'Parent cannot read own link'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$ begin
  if exists (select 1 from public.swim_app_data) then raise exception 'Tutor can read admin data'; end if;
  update public.swim_app_data set revision=revision+1;
  if found then raise exception 'Tutor can write admin data'; end if;
  if not exists (select 1 from public.swim_tutor_portal) then raise exception 'Tutor cannot read own portal'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$
declare rejected boolean; count_updated integer;
begin
  if (select count(*) from public.swim_app_data) <> 1 then raise exception 'Admin read failed'; end if;
  update public.swim_app_data set suite=jsonb_set(suite,'{payments}','[{"id":"p1","receiptNo":"R-TEST-001","amount":100}]'), revision=1 where revision=0;
  get diagnostics count_updated = row_count;
  if count_updated<>1 then raise exception 'Admin CAS failed'; end if;
  -- A second device with the same stale revision must not overwrite.
  update public.swim_app_data set revision=1 where revision=0;
  if found then raise exception 'Stale CAS unexpectedly mutated a row'; end if;
  rejected := false;
  begin update public.swim_app_data set revision=1 where singleton;
  exception when serialization_failure then rejected:=true; end;
  if not rejected then raise exception 'Unconditional stale write was accepted'; end if;
  rejected := false;
  begin update public.swim_app_data set students='[{"id":"s1","studentNumber":"X"},{"id":"s2","studentNumber":"x"}]', revision=2;
  exception when raise_exception then rejected:=true; end;
  if not rejected then raise exception 'Duplicate student number accepted'; end if;
  rejected := false;
  begin update public.swim_app_data set suite=jsonb_set(suite,'{lessonBookings}','[{"id":"l1"},{"id":"l1"}]'), revision=2;
  exception when raise_exception then rejected:=true; end;
  if not rejected then raise exception 'Duplicate lesson ID accepted'; end if;
  rejected := false;
  begin update public.swim_app_data set suite=jsonb_set(suite,'{payments}','[{"id":"p1","receiptNo":"R-TEST-001","amount":100},{"id":"p2","receiptNo":"r-test-001","amount":100}]'), revision=2;
  exception when raise_exception then rejected:=true; end;
  if not rejected then raise exception 'Duplicate receipt number accepted'; end if;
  rejected := false;
  begin update public.swim_app_data set suite=jsonb_set(suite,'{payments}','[]'), revision=2;
  exception when raise_exception then rejected:=true; end;
  if not rejected then raise exception 'Payment removal accepted'; end if;
  rejected := false;
  begin update public.swim_app_data set suite=jsonb_set(suite,'{payments}','[{"id":"p1","receiptNo":"R-TEST-001","amount":200}]'), revision=2;
  exception when raise_exception then rejected:=true; end;
  if not rejected then raise exception 'Payment overwrite accepted'; end if;
  rejected := false;
  begin delete from public.swim_app_data where singleton;
  exception when insufficient_privilege then rejected:=true; end;
  if not rejected then raise exception 'Admin could delete the database row'; end if;
  if (select revision from public.swim_app_data)<>1 then raise exception 'Rejected writes changed revision'; end if;
end $$;
reset role;
rollback;
select 'PASS: anonymous, parent and tutor isolation; admin CAS; duplicate student, lesson and receipt guards; immutable payment and delete restriction; rollback' as result;
