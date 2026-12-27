-- Stops a release if a caller can choose the time, see supabase/local/test-clock.sql.
do $$
begin
  perform pg_catalog.set_config('request.headers', '{"x-test-clock": "2001-01-01T00:00:00Z"}', true);
  if public.app_now() <> pg_catalog.now() then
    raise exception 'The test clock is installed in this database. It must only be in a local one.';
  end if;
end
$$;
