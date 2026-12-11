-- Organisers who wanted a second event: one row per organiser, updated if they answer again.
-- Written only by the server (service role); row level security keeps it closed to the browser.

create table if not exists public.lineup_waitlist (
  id uuid primary key default gen_random_uuid(),
  -- Clerk user id of the organiser.
  user_id text not null unique,
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  -- How many events they run a year: '2', '3-5', '6-10', '10+'.
  events_per_year text,
  -- What they would pay for each extra event: '0', '1-10', '10-20', '20-30', '30+' (GBP).
  price_per_event text,
  -- Preferred billing: 'per_event', 'yearly' or 'either'.
  billing text check (billing in ('per_event', 'yearly', 'either')),
  -- Anything else they want from multiple events.
  notes text check (char_length(notes) <= 2000),
  -- How many events they already had when they joined.
  current_events integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.lineup_waitlist enable row level security;
-- No policies on purpose: the anon and authenticated roles can't read or write it.

create or replace function public.lineup_waitlist_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists lineup_waitlist_touch on public.lineup_waitlist;
create trigger lineup_waitlist_touch before update on public.lineup_waitlist
  for each row execute function public.lineup_waitlist_touch();
