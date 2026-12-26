-- Supabase pauses a free database that is not used for a week. The hosting calls stay_awake()
-- a few times a day (see worker/index.ts). It writes to a real table, because that surely counts as use.
create table public.last_wake (
  only_row boolean primary key default true check (only_row),
  woken_at timestamptz not null
);
alter table public.last_wake enable row level security;

-- Anyone may call it, as the hosting doesn't sign in. It takes nothing, returns nothing and only sets this one time.
-- It uses now() and not app_now(), because this is a real event and not a rule about time.
create function public.stay_awake() returns void
language sql volatile security definer
set search_path = ''
as $$
  insert into public.last_wake (woken_at) values (pg_catalog.now())
  on conflict (only_row) do update set woken_at = excluded.woken_at
$$;

grant execute on function public.stay_awake() to anon;
