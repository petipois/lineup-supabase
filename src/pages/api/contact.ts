import type { APIRoute } from 'astro';
import { createHash } from 'node:crypto';
import { WAITLIST_NOTIFY_EMAIL } from 'astro:env/server';
import { sendEmail } from '../../lib/email';
import { checkContact, contactEmail } from '../../lib/contact';

export const prerender = false;

// Anyone can write in, signed in or not. The message goes to the same inbox as the
// waitlist alerts (WAITLIST_NOTIFY_EMAIL), sent from the feedback address. Nothing is stored.
export const POST: APIRoute = async ({ request, locals, url }) => {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') return Response.json({ error: 'Bad request' }, { status: 400 });

  const check = checkContact(body);
  if (!check.ok && check.spam) {
    console.log('[contact] dropped a message that looked like spam');
    return Response.json({ ok: true });
  }
  if (!check.ok) return Response.json({ error: check.error }, { status: 400 });

  if (!WAITLIST_NOTIFY_EMAIL) {
    console.log('[contact] WAITLIST_NOTIFY_EMAIL is not set, message not sent');
    return Response.json({ error: 'The contact form is not set up yet. Please try again later.' }, { status: 503 });
  }

  const m = check.message;
  const signedIn = !!locals.auth?.().userId;
  const sent = await sendEmail({
    ...contactEmail(WAITLIST_NOTIFY_EMAIL, m, { site: url.origin, signedIn }),
    // A double click or a retry sends one email, not two.
    idempotencyKey: `contact-${createHash('sha256').update(`${m.email}\n${m.topic}\n${m.message}`).digest('hex').slice(0, 40)}`,
  });
  if (!sent.ok) return Response.json({ error: 'Your message could not be sent. Please try again in a minute.' }, { status: 502 });
  return Response.json({ ok: true });
};
