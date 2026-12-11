-- Submission emails (sent with Resend). Organisers choose how often they hear about
-- new submissions under Notifications on the manage page.

-- Email the organiser after every N submissions. 0 turns the update emails off.
alter table public.lineup_events add column if not exists notify_every integer not null default 10;
alter table public.lineup_events drop constraint if exists lineup_events_notify_every_check;
alter table public.lineup_events add constraint lineup_events_notify_every_check check (notify_every between 0 and 1000);

-- Where those emails go. Null means the organiser's Clerk sign-in email.
alter table public.lineup_events add column if not exists notify_email text;
