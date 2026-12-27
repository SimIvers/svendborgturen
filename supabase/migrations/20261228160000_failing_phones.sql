-- A phone can be connected while its notification service refuses every message. The app used to say that
-- notifications were on, and nobody noticed. Now the member is told, and people on their trips are asked to call them.

-- When messages to this phone started to fail. Empty again as soon as one gets through.
alter table public.phones add column failing_since timestamptz;

-- One failure is common and is tried again after a minute, so it only counts after five minutes. By then there have been three tries.
create function public.is_failing(failing_since timestamptz) returns boolean
language sql stable
set search_path = ''
as $$ select coalesce(failing_since <= public.app_now() - interval '5 minutes', false) $$;

-- Members look at the views below, and a view runs its functions as the person who looks.
grant execute on function public.is_failing(timestamptz) to authenticated;

-- As before, and also takes `failed`: phones that a message could not be handed over to.
-- The previous version of the program doesn't send it, so it can be left out.
drop function public.report_deliveries(text, jsonb, uuid[]);
create function public.report_deliveries(sender_key text, delivered jsonb, gone uuid[], failed uuid[] default '{}') returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.check_sender(sender_key);
  delete from public.deliveries
  using jsonb_to_recordset(delivered) as done (message_id bigint, phone_id uuid)
  where deliveries.message_id = done.message_id and deliveries.phone_id = done.phone_id;
  delete from public.phones where id = any (gone);

  update public.phones set failing_since = null
  where failing_since is not null
    and id in (select done.phone_id from jsonb_to_recordset(delivered) as done (phone_id uuid));
  update public.phones set failing_since = public.app_now()
  where failing_since is null and id = any (failed)
    and id not in (select done.phone_id from jsonb_to_recordset(delivered) as done (phone_id uuid));
end
$$;

grant execute on function public.report_deliveries(text, jsonb, uuid[], uuid[]) to anon;

-- As before, and also says whether messages fail to reach the phone that asks. That is the phone this sign-in
-- connected last. It says nothing about the member's other phones.
create or replace view public.my_notifications with (security_barrier) as
  select
    new_trip_alerts,
    public.push_public_key() as push_public_key,
    coalesce((
      select public.is_failing(phones.failing_since)
      from public.phones
      where phones.member_id = members.id
        and phones.session_id = ((select auth.jwt()) ->> 'session_id')::uuid
      order by phones.connected_at desc
      limit 1
    ), false) as phone_is_failing
  from public.members where id = (select auth.uid());

-- As before, but a phone that messages don't reach no longer counts.
create or replace view public.members_with_phones as
  select phones.member_id
  from public.phones
  join auth.sessions on sessions.id = phones.session_id
  where not public.is_failing(phones.failing_since);
