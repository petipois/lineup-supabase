import type { APIRoute } from 'astro';
import { joinWaitlist } from '../../lib/supabase';

export const prerender = false;

// Organiser only: saves their answers about wanting more than one event.
export const POST: APIRoute = async ({ request, locals }) => {
  const { userId } = locals.auth();
  if (!userId) return Response.json({ error: 'Sign in first.' }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (!body) return Response.json({ error: 'Bad request' }, { status: 400 });

  const result = await joinWaitlist(userId, body);
  if (!result.ok) return Response.json({ error: result.error }, { status: 400 });
  return Response.json({ ok: true });
};
