-- Disposable blank CI database only; no hosted project.
do $$ begin
 if exists(select 1 from public.swim_app_data) then raise exception 'Requires empty local fixture';end if;
end $$;
insert into public.swim_app_data(students,suite,revision)
values ('[{"id":"fixture-paid","prepaid":5,"remaining":3,"unpaidLessons":0,"history":[{"id":"test-history","type":"payment","lessons":5,"amount":1250},{"id":"completed-fixture","type":"completed"}]},{"id":"fixture-other","prepaid":0,"remaining":0,"unpaidLessons":3,"history":[]}]',
'{"payments":[{"id":"test-payment","studentId":"fixture-paid","receiptNo":"SYNTHETIC-LEGACY","amount":1250,"lessons":5}],"lessonBookings":[{"id":"test-lesson"}],"settings":{"brandName":"Synthetic"}}',10);
select set_config('gp.legacy_cutover_revision',revision::text,false),
       set_config('gp.legacy_cutover_md5',md5(row_to_json(d)::text),false)
from public.swim_app_data d where singleton=true;
