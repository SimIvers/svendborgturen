-- The owner gets an email when someone has finished signing up, see docs/emails.md.

-- One row for each new member that the owner has not been told about. NEVER add who it is: the email doesn't say.
create table public.new_members (
  id bigint primary key generated always as identity,
  joined_at timestamptz not null default public.app_now()
);
alter table public.new_members enable row level security;

create function public.note_new_member() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.new_members default values;
  return null;
end
$$;
create trigger note_new_member after insert on public.members
for each row execute function public.note_new_member();

-- How many of these emails have been tried on a day, and when the next may be.
create table public.owner_emails (
  day date primary key,
  tried int not null default 0,
  next_try_at timestamptz not null default public.app_now()
);
alter table public.owner_emails enable row level security;

-- What to put in the next email to the owner, or nothing. The program at Cloudflare asks every minute, see
-- worker/emails.ts. One email for each new member, but at most 20 a day: the codes that people need to sign up come out
-- of the same 300 a day. The rest are told together when the day is over.
create function public.new_members_to_tell(sender_key text) returns table (ids bigint[], members int)
language plpgsql security definer
set search_path = ''
as $$
declare
  today date := public.danish_date(public.app_now());
  waiting bigint[];
begin
  perform public.check_sender(sender_key);
  if not exists (select from public.new_members) then
    return;
  end if;

  select array_agg(id) into waiting from public.new_members where public.danish_date(joined_at) < today;
  if waiting is null then
    select array[min(id)] into waiting from public.new_members;
  end if;

  delete from public.owner_emails where day < today;
  insert into public.owner_emails (day) values (today) on conflict do nothing;
  -- Counted before it is sent. If we never hear how it went, the same email can't go out again every minute.
  update public.owner_emails
  set tried = tried + 1, next_try_at = public.app_now() + interval '10 minutes'
  where day = today and tried < 20 and next_try_at <= public.app_now();
  if not found then
    return;
  end if;

  return query
  -- Without those who come in a later email, so that the number grows by one each time.
  select waiting, (
    (select count(*) from public.members)
    - (select count(*) from public.new_members where id <> all (waiting))
  )::int;
end
$$;

-- Call it when the email service has taken the email.
create function public.owner_told(sender_key text, told bigint[]) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.check_sender(sender_key);
  delete from public.new_members where id = any (told);
  update public.owner_emails set next_try_at = public.app_now() where day = public.danish_date(public.app_now());
end
$$;

grant execute on function public.new_members_to_tell(text), public.owner_told(text, bigint[]) to anon;
