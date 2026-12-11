-- Organisers now sign in with Clerk, and events are free (Stripe removed).

-- Clerk user id (e.g. "user_2abc…") of the organiser who created the event.
alter table public.lineup_events add column if not exists owner_id text;
create index if not exists lineup_events_owner_id_idx on public.lineup_events (owner_id);

-- Payment is gone: every event counts as live. The paid, stripe_session_id and
-- manage_token columns are no longer read by the app and can be dropped later.
alter table public.lineup_events alter column paid set default true;
update public.lineup_events set paid = true where paid = false;
