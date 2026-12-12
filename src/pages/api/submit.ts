import type { APIRoute } from 'astro';
import { submitGame } from '../../lib/supabase';
import { notifyOnSubmit } from '../../lib/notify';

// Public route: no login for developers (but an organiser can't submit to their own event). Validation lives in submitGame.
export const POST: APIRoute = async (context) => {
  const { request, clientAddress, locals } = context;
  const body = await request.json().catch(() => null);
  if (!body) return Response.json({ error: 'Bad request' }, { status: 400 });

  const result = await submitGame({
    slug: String(body.slug ?? ''),
    steam: String(body.steam ?? ''),
    email: String(body.email ?? ''),
    answers: body.answers ?? {},
    captcha: String(body.captcha ?? ''),
    ip: clientAddress,
    // Signed-in organisers are refused on their own event.
    userId: locals.auth().userId,
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });

  // Confirmation to the developer, and every N submissions an update to the organiser.
  await notifyOnSubmit(context, result);
  return Response.json({ ok: true });
};
