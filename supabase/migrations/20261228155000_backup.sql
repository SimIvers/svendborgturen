-- What a restored backup needs to know about, see docs/backups.md.

-- Every account that was closed, however it happened. A backup made before that still has the account, so after a
-- restore it is closed again from this list. The list is saved outside Supabase every hour.
-- NEVER add who it was or why: an id says nothing once the account is gone.
create table public.closed_accounts (
  id uuid primary key,
  closed_at timestamptz not null default public.app_now()
);
alter table public.closed_accounts enable row level security;

create function public.note_closed_account() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.closed_accounts (id) values (old.id) on conflict do nothing;
  return null;
end
$$;

-- On Supabase's own table, so that it also covers people who never finished signing up.
create trigger note_closed_account after delete on auth.users
for each row execute function public.note_closed_account();

-- Backups are kept for 30 days, so older lines are of no use. The program at Cloudflare calls it every night.
create function public.forget_closed_accounts(sender_key text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.check_sender(sender_key);
  delete from public.closed_accounts where closed_at < public.app_now() - interval '35 days';
end
$$;

grant execute on function public.forget_closed_accounts(text) to anon;
