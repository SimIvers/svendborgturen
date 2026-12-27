-- What restore.sh does once the data is back, in the same step: what has been deleted since must not return.

-- Emails that were removed since. Nobody is taken off the list here: that is safer than letting someone back in.
insert into public.removed_emails (scrambled_email)
select value from closed_since where kind = 'removed'
on conflict do nothing;

-- Accounts that were closed since, by the member, the owner or the nightly clean-up.
insert into public.closed_accounts (id, closed_at)
select value::uuid, closed_at from closed_since where kind = 'closed' and closed_at < :'closed_before'
on conflict do nothing;
-- An email that was removed counts whatever `closed_before` says: a mistake never puts an email on that list.
select public.close_account(users.id)
from auth.users
where users.id in (select id from public.closed_accounts)
  or public.scrambled_email(users.email) in (select scrambled_email from public.removed_emails)
order by users.id;

-- The nightly clean-up of trips. It only listens to the sender, and this database has none before its first release.
insert into public.sender (key_hash, push_public_key)
values (encode(sha256(convert_to('only during the restore', 'UTF8')), 'hex'), '');
select public.clean_up_trips('only during the restore');
delete from public.sender;
