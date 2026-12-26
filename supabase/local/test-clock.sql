-- ONLY for the database on a developer's own computer and in the automatic checks.
-- Never run this on the test version or the live version: it lets the caller choose the time,
-- and so get around every rule about time.
--
-- `supabase start` and `supabase db reset` run it after the migrations.

-- Supabase's own servers use encrypted connections (ssl). The local copy doesn't.
do $$
begin
  if pg_catalog.current_setting('ssl') = 'on' then
    raise exception 'The test clock may only be installed in a local database.';
  end if;
end
$$;

create or replace function public.app_now() returns timestamptz
language sql stable
set search_path = ''
as $$
  select coalesce(
    (nullif(pg_catalog.current_setting('request.headers', true), '')::json ->> 'x-test-clock')::timestamptz,
    pg_catalog.now()
  )
$$;
