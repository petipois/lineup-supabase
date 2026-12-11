import type { APIRoute } from 'astro';
import { submitGame } from '../../lib/supabase';

// Public route: no login for developers. Validation lives in submitGame.
export const POST: APIRoute = async ({ request, clientAddress }) => {
  const body = await request.json().catch(() => null);
  if (!body) return Response.json({ error: 'Bad request' }, { status: 400 });

  const result = await submitGame({
    slug: String(body.slug ?? ''),
    steam: String(body.steam ?? ''),
    email: String(body.email ?? ''),
    answers: body.answers ?? {},
    captcha: String(body.captcha ?? ''),
    ip: clientAddress,
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ ok: true });
};
