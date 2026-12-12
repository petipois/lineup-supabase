import type { APIRoute } from 'astro';
import { setSchedule } from '../../lib/supabase';

// Organiser only: setSchedule checks the signed-in user owns the event.
// { slug, action: 'close' } closes submissions now.
// { slug, action: 'reschedule', closes_at } sets a new closing time in the future (and reopens a closed event).
export const POST: APIRoute = async ({ request, locals }) => {
  const { userId } = locals.auth();
  if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 });
  const body = await request.json().catch(() => null);
  const slug = String(body?.slug ?? '');
  if (!slug) return Response.json({ error: 'Bad request' }, { status: 400 });

  let r;
  if (body.action === 'close') r = await setSchedule(userId, slug, { action: 'close' });
  else if (body.action === 'reschedule') r = await setSchedule(userId, slug, { action: 'reschedule', closesAt: body.closes_at });
  else return Response.json({ error: 'Bad request' }, { status: 400 });

  if (!r.ok) return Response.json({ error: r.error }, { status: r.status });
  return Response.json(r);
};
