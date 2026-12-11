import type { APIRoute } from 'astro';
import { setStatus } from '../../lib/supabase';
import { notifyDecision } from '../../lib/notify';

const allowed = ['pending', 'accepted', 'rejected'] as const;

// Organiser only: setStatus checks the signed-in user owns the submission's event.
export const POST: APIRoute = async (context) => {
  const { request, locals } = context;
  const { userId } = locals.auth();
  if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 });
  const { id, status } = await request.json().catch(() => ({}));
  if (!id || !allowed.includes(status)) return Response.json({ error: 'Bad request' }, { status: 400 });

  const sub = await setStatus(userId, id, status);
  if (!sub) return Response.json({ error: 'Not found' }, { status: 404 });

  // Emails the developer when the game is newly approved or rejected.
  await notifyDecision(context, sub, status);
  return Response.json({ ok: true });
};
