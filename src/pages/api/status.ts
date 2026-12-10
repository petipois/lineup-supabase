import type { APIRoute } from 'astro';
import { setStatus } from '../../lib/supabase';

const allowed = ['pending', 'accepted', 'rejected'] as const;

// Organiser only: setStatus checks the manage cookie for the submission's event.
export const POST: APIRoute = async ({ request, cookies }) => {
  const { id, status } = await request.json().catch(() => ({}));
  if (!id || !allowed.includes(status)) return Response.json({ error: 'Bad request' }, { status: 400 });

  const sub = await setStatus(cookies, id, status);
  if (!sub) return Response.json({ error: 'Not found' }, { status: 404 });

  if (status !== 'pending') {
    // Stretch goal: replace this log line with a Resend call that emails dev_email.
    console.log(`[decision email] ${sub.game_name} was ${status}`);
  }
  return Response.json({ ok: true });
};
