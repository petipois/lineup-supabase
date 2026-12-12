import type { APIRoute } from 'astro';
import { WAITLIST_NOTIFY_EMAIL } from 'astro:env/server';
import { joinWaitlist } from '../../lib/supabase';
import { sendEmail, waitlistEmail } from '../../lib/email';

export const prerender = false;

// Organiser only: saves their answers about wanting more than one event,
// then emails the Lineup team (WAITLIST_NOTIFY_EMAIL) so they hear about it.
export const POST: APIRoute = async ({ request, locals, url }) => {
  const { userId } = locals.auth();
  if (!userId) return Response.json({ error: 'Sign in first.' }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (!body) return Response.json({ error: 'Bad request' }, { status: 400 });

  const result = await joinWaitlist(userId, body);
  if (!result.ok) return Response.json({ error: result.error }, { status: 400 });

  if (WAITLIST_NOTIFY_EMAIL) {
    const e = result.entry;
    await sendEmail(
      waitlistEmail(WAITLIST_NOTIFY_EMAIL, {
        email: e.email,
        events_per_year: e.events_per_year!,
        price_per_event: e.price_per_event!,
        billing: e.billing!,
        notes: e.notes,
        current_events: e.current_events,
        updated: result.updated,
        site: url.origin,
      }),
    );
  } else {
    console.log('[waitlist] WAITLIST_NOTIFY_EMAIL is not set, no alert sent');
  }
  return Response.json({ ok: true });
};
