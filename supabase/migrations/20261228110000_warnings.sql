-- What the owner is warned about, see docs/warnings.md.

-- When each regular job last finished. A job that is added later puts itself here in its migration, and says when it
-- has finished: with job_finished() if the program at Cloudflare runs it, or with an update if the database does.
-- Names of jobs end up in Sentry, so never put anything about a member in one.
create table public.jobs (
  name text primary key check (name ~ '^[a-z_]+$'),
  -- How long after it last finished the owner is warned. Leave room for one run that is late.
  late_after interval not null,
  finished_at timestamptz not null default public.app_now()
);
alter table public.jobs enable row level security;

-- Runs every six hours. See stay_awake.
insert into public.jobs (name, late_after) values ('use_the_database', '13 hours');

create function public.job_finished(sender_key text, job text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.check_sender(sender_key);
  update public.jobs set finished_at = public.app_now() where name = job_finished.job;
  if not found then
    raise exception 'job_unknown';
  end if;
end
$$;

grant execute on function public.job_finished(text, text) to anon;

-- What has stopped working. The names are the ones in src/errorReports.ts.
create function public.problems_to_report(sender_key text) returns table (warning text, job text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.check_sender(sender_key);

  -- The fifth try is a quarter of an hour after the first. A message that has waited half an hour for a try
  -- was not even collected.
  if exists (
    select from public.deliveries
    where attempts >= 5 or next_try_at <= public.app_now() - interval '30 minutes'
  ) then
    return query select 'notifications_failing', null::text;
  end if;

  return query
  select 'job_late', jobs.name from public.jobs
  where jobs.finished_at + jobs.late_after <= public.app_now()
  order by jobs.name;
end
$$;

grant execute on function public.problems_to_report(text) to anon;
