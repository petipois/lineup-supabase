import type { APIContext } from 'astro';
import { clerkClient } from '@clerk/astro/server';
import { admin, getOwnedEvent, type DecidedSubmission, type SubmittedGame } from './supabase';
import {
  acceptedEmail,
  isEmail,
  organiserDigestEmail,
  rejectedEmail,
  sendEmail,
  submissionReceivedEmail,
  type SendResult,
} from './email';
import { FREE_PLAN_EMAILS } from './plans';

/* When Lineup emails people, and who. Server only. Every function here swallows email
   failures (they are logged), so a submission or a decision never fails because of email. */

export const DEFAULT_NOTIFY_EVERY = 10;
export const MAX_NOTIFY_EVERY = 1000;

type EventLike = { owner_id: string | null; notify_every?: number | null; notify_email?: string | null };

/** How often the organiser hears about new submissions. Events from before the migration get the default. */
export const notifyEvery = (event: EventLike) =>
  typeof event.notify_every === 'number' ? event.notify_every : DEFAULT_NOTIFY_EVERY;

/** The organiser's Clerk sign-in email. */
async function clerkEmail(context: APIContext, userId: string | null) {
  if (!userId) return null;
  try {
    const user = await clerkClient(context).users.getUser(userId);
    const primary = user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId) ?? user.emailAddresses[0];
    return primary?.emailAddress ?? null;
  } catch (err) {
    console.error('[notify] could not look up the organiser in Clerk', err);
    return null;
  }
}

/** Where organiser emails for this event go: their chosen address, else their sign-in email. */
export async function organiserEmail(context: APIContext, event: EventLike) {
  return event.notify_email || (await clerkEmail(context, event.owner_id));
}

const links = (context: APIContext, slug: string) => {
  const site = context.url.origin;
  return { site, eventUrl: `${site}/showcase/${slug}`, manageUrl: `${site}/showcase/${slug}/manage` };
};

/** After a developer submits: thank them, and every N submissions update the organiser. */
export async function notifyOnSubmit(context: APIContext, s: SubmittedGame) {
  if (!FREE_PLAN_EMAILS) return; // Emails come with the paid plan.
  const { site, eventUrl, manageUrl } = links(context, s.event.slug);
  const jobs: Promise<unknown>[] = [
    sendEmail({
      ...submissionReceivedEmail(s.email, { game: s.game_name, event: s.event.title, image: s.header_image, site, eventUrl }),
      idempotencyKey: `submitted/${s.id}`,
    }),
  ];

  const every = notifyEvery(s.event);
  if (every > 0) {
    jobs.push(
      (async () => {
        const [{ count: total }, { count: pending }] = await Promise.all([
          admin.from('lineup_submissions').select('id', { count: 'exact', head: true }).eq('event_id', s.event.id),
          admin.from('lineup_submissions').select('id', { count: 'exact', head: true }).eq('event_id', s.event.id).eq('status', 'pending'),
        ]);
        if (!total || total % every !== 0) return;
        const to = await organiserEmail(context, s.event);
        if (!to) return console.warn('[notify] no organiser email for event', s.event.id);
        await sendEmail({
          ...organiserDigestEmail(to, { event: s.event.title, total, pending: pending ?? 0, site, manageUrl }),
          // One update per milestone (10, 20, 30…), even if two submissions arrive at once.
          idempotencyKey: `digest/${s.event.id}/${total}`,
        });
      })().catch((err) => console.error('[notify] organiser update failed', err)),
    );
  }
  // Awaited, because the serverless function stops once the response is sent.
  await Promise.all(jobs);
}

/** After the organiser approves or rejects: tell the developer. Only when the decision changes. */
export async function notifyDecision(context: APIContext, sub: DecidedSubmission, status: 'pending' | 'accepted' | 'rejected') {
  if (!FREE_PLAN_EMAILS) return; // Emails come with the paid plan.
  if (status === 'pending' || !sub.changed || status === sub.previous) return;
  const { site, eventUrl } = links(context, sub.event.slug);
  const info = { game: sub.game_name, event: sub.event.title, image: sub.header_image, site, eventUrl };
  const email = status === 'accepted' ? acceptedEmail(sub.dev_email, info) : rejectedEmail(sub.dev_email, info);
  // At most one approval and one rejection email per game a day, however often the button is pressed.
  await sendEmail({ ...email, idempotencyKey: `decision/${sub.id}/${status}` });
}

/* ───────────── organiser settings ───────────── */

export async function getNotificationSettings(context: APIContext, event: EventLike) {
  return {
    every: notifyEvery(event),
    email: event.notify_email ?? '',
    signInEmail: (await clerkEmail(context, event.owner_id)) ?? '',
  };
}

export async function saveNotificationSettings(userId: string | null | undefined, slug: string, input: { every: unknown; email: unknown }) {
  const event = await getOwnedEvent(slug, userId);
  if (!event) return { ok: false as const, status: 404, error: 'Event not found' };
  const every = Number(input.every);
  if (!Number.isInteger(every) || every < 0 || every > MAX_NOTIFY_EVERY)
    return { ok: false as const, status: 400, error: `Choose a whole number from 0 to ${MAX_NOTIFY_EVERY}.` };
  const email = String(input.email ?? '').trim().toLowerCase();
  if (email && !isEmail(email)) return { ok: false as const, status: 400, error: 'Enter a valid email, or leave it empty.' };

  const { error } = await admin.from('lineup_events').update({ notify_every: every, notify_email: email || null }).eq('id', event.id);
  if (error) {
    console.error('[notify] save failed', error);
    const missing = /notify_(every|email)/.test(error.message ?? '');
    return {
      ok: false as const,
      status: 500,
      error: missing ? 'The database is missing the notification columns. Run the submission emails migration first.' : 'Could not save.',
    };
  }
  return { ok: true as const };
}

/** Organiser only: send one of each email, filled with this event's details, to the organiser. */
export async function sendTestEmails(context: APIContext, userId: string | null | undefined, slug: string, to?: string) {
  if (!FREE_PLAN_EMAILS) return { ok: false as const, status: 403, error: 'Email updates come with the paid plan.' };
  const event = await getOwnedEvent(slug, userId);
  if (!event) return { ok: false as const, status: 404, error: 'Event not found' };
  const address = (to ?? '').trim() || (await organiserEmail(context, event));
  if (!address || !isEmail(address)) return { ok: false as const, status: 400, error: 'Enter an email to send the tests to.' };

  // A real game from this event if there is one, so the test looks like the real thing.
  const { data: sample } = await admin
    .from('lineup_submissions')
    .select('game_name, header_image')
    .eq('event_id', event.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const game = sample?.game_name ?? 'Your Game';
  const image = sample?.header_image ?? null;
  const { site, eventUrl, manageUrl } = links(context, event.slug);
  const info = { game, event: event.title, image, site, eventUrl };
  const [{ count: total }, { count: pending }] = await Promise.all([
    admin.from('lineup_submissions').select('id', { count: 'exact', head: true }).eq('event_id', event.id),
    admin.from('lineup_submissions').select('id', { count: 'exact', head: true }).eq('event_id', event.id).eq('status', 'pending'),
  ]);

  const emails = [
    submissionReceivedEmail(address, info),
    organiserDigestEmail(address, { event: event.title, total: total || notifyEvery(event) || 10, pending: pending ?? 0, site, manageUrl }),
    acceptedEmail(address, info),
    rejectedEmail(address, info),
  ];

  const results: SendResult[] = [];
  // One at a time: Resend's default limit is a few requests per second.
  for (const e of emails) results.push(await sendEmail(e));
  const failed = results.find((r) => !r.ok) as { ok: false; error: string } | undefined;
  if (failed) return { ok: false as const, status: 502, error: failed.error };
  return { ok: true as const, to: address, sent: emails.length };
}
