-- The email that warns someone before their unused account is deleted. The program at Cloudflare calls the two
-- operations below every night, see worker/emails.ts. They have email addresses, so they need the sender's key.

-- Who to email, and the last day they can open the app and keep the account. The order is random, so that a few
-- addresses that can never be emailed don't hold back the others.
create function public.accounts_to_email(sender_key text, most int)
returns table (account_id uuid, email text, open_by date)
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.check_sender(sender_key);
  return query
  select accounts_to_warn.id, accounts_to_warn.email::text, public.danish_date(public.app_now() + interval '30 days')
  from public.accounts_to_warn
  where accounts_to_warn.email <> ''
  order by random()
  limit most;
end
$$;

-- Call it ONLY for those whose email the email service has taken. It starts the 30 days.
create function public.accounts_warned(sender_key text, accounts uuid[]) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.check_sender(sender_key);
  insert into public.unused_account_warnings (account_id)
  -- Someone may have deleted their account in the meantime.
  select id from auth.users where id = any (accounts)
  on conflict do nothing;
end
$$;

grant execute on function public.accounts_to_email(text, int), public.accounts_warned(text, uuid[]) to anon;
