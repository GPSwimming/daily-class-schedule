do $$
declare d public.swim_app_data%rowtype; sp jsonb; other jsonb; blocked boolean:=false;
begin
 select * into strict d from public.swim_app_data where singleton=true;
 sp:=d.students->0; other:=d.students->1;
 if d.revision<>11 or jsonb_array_length(d.suite->'payments')<>0 or
    (sp->>'prepaid')::int<>0 or (sp->>'remaining')::int<>0 or (sp->>'unpaidLessons')::int<>2 or
    sp->'history'<>'[{"id":"completed-fixture","type":"completed"}]'::jsonb or
    other<>'{"id":"fixture-other","prepaid":0,"remaining":0,"unpaidLessons":3,"history":[]}'::jsonb or
    d.suite->'lessonBookings'<>'[{"id":"test-lesson"}]'::jsonb or
    d.suite->'settings'<>'{"brandName":"Synthetic"}'::jsonb then raise exception 'Incorrect cutover';end if;
 begin
  update public.swim_app_data set suite=jsonb_set(suite,'{payments}','[{"id":"test-payment","studentId":"fixture-paid","receiptNo":"SYNTHETIC-LEGACY","amount":1250,"lessons":5}]'),revision=12;
 exception when invalid_parameter_value then blocked:=true;end;
 if not blocked then raise exception 'Old payment reappeared';end if;
 update public.swim_app_data set suite=jsonb_set(suite,'{settings,brandName}','"Updated synthetic"'),revision=12;
 if (select revision from public.swim_app_data where singleton=true)<>12 then raise exception 'Ordinary sync blocked';end if;
end $$;
select 'PASS synthetic-only cutover, exact inverse, attendance preserved, stale legacy record rejected, normal cloud update allowed';
