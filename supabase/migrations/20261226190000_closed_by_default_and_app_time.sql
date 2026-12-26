-- Nothing new is open to the app until a migration opens it on purpose.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated;
alter default privileges for role postgres
  revoke execute on functions from public;

-- The time that every rule uses. Rules call this instead of now(), so that tests can set the clock.
create function public.app_now() returns timestamptz
language sql stable
set search_path = ''
as $$ select pg_catalog.now() $$;

grant execute on function public.app_now() to authenticated, service_role;
