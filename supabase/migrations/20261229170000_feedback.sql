-- Members can send feedback from the app. The words go straight to the list at GitHub and are NEVER saved here.
-- See docs/feedback.md. The database only counts, so that nobody can flood the list.

-- The day in Denmark that a member last sent something, and how many times that day. Gone when the account is closed.
alter table public.members
  add column feedback_on date,
  add column feedback_count int not null default 0;

-- The program at Cloudflare calls it as the member, before it passes on what they wrote.
create function public.count_feedback() returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  today date := public.danish_date(public.app_now());
begin
  -- One statement, so that two at the same moment can't both be the last one allowed.
  update public.members
  set feedback_count = case when feedback_on = today then feedback_count + 1 else 1 end, feedback_on = today
  where id = auth.uid() and (feedback_on is distinct from today or feedback_count < 5);
  if found then
    return;
  end if;
  if exists (select from public.members where id = auth.uid()) then
    raise exception 'too_much_feedback';
  end if;
  raise exception 'not_a_member';
end
$$;

grant execute on function public.count_feedback() to authenticated;
