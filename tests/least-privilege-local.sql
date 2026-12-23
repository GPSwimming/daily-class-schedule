-- Strictly isolated CI only. All fixture rows and grant changes are rolled back.
begin;
do $$ begin
  if exists(select 1 from auth.users) or exists(select 1 from public.swim_app_data) or exists(select 1 from public.swim_app_admin) then
    raise exception 'Expected empty isolated database';
  end if;
end $$;
revoke execute on function public.swim_link_tutor_auth_user() from public, anon, authenticated;
do $$ begin
  if has_function_privilege('anon','public.swim_link_tutor_auth_user()','EXECUTE')
     or has_function_privilege('authenticated','public.swim_link_tutor_auth_user()','EXECUTE') then
    raise exception 'Trigger EXECUTE grant remains';
  end if;
end $$;
insert into public.swim_tutor_portal(email,snapshot) values ('ci-tutor@example.invalid','{}');
insert into auth.users(id,email,email_confirmed_at) values ('00000000-0000-4000-8000-000000000099','ci-tutor@example.invalid',now());
do $$ begin
  if not exists(select 1 from public.swim_tutor_portal where email='ci-tutor@example.invalid' and user_id='00000000-0000-4000-8000-000000000099') then
    raise exception 'Revocation broke confirmed tutor linkage';
  end if;
end $$;
rollback;
select 'PASS: trigger least-privilege revocation, existing trigger linkage, full rollback' as result;
