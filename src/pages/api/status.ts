import type { APIRoute } from 'astro';
import { setStatus } from '../../lib/supabase';

const allowed = ['pending', 'accepted', 'rejected'] as const;

// Organiser only: setStatus checks the signed-in user owns the submission's event.
export const POST: APIRoute = async ({ request, locals }) => {
  const { userId } = locals.auth();
  if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 });
  const { id, status } = await request.json().catch(() => ({}));
  if (!id || !allowed.includes(status)) return Response.json({ error: 'Bad request' }, { status: 400 });

  const sub = await setStatus(userId, id, status);
  if (!sub) return Response.json({ error: 'Not found' }, { status: 404 });

  if (status !== 'pending') {
    // Stretch goal: replace this log line with a Resend call that emails dev_email.
    console.log(`[decision email] ${sub.game_name} was ${status}`);
  }
  return Response.json({ ok: true });
};
