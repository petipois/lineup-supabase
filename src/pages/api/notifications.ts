import type { APIRoute } from 'astro';
import { saveNotificationSettings, sendTestEmails } from '../../lib/notify';

// Organiser only: both helpers check the signed-in Clerk user owns the event.
// { action: 'save', slug, every, email } saves the settings.
// { action: 'test', slug, to? } sends one of each email to the organiser.
export const POST: APIRoute = async (context) => {
  const { userId } = context.locals.auth();
  if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 });
  const body = await context.request.json().catch(() => null);
  const slug = String(body?.slug ?? '');
  if (!slug) return Response.json({ error: 'Bad request' }, { status: 400 });

  if (body.action === 'test') {
    const r = await sendTestEmails(context, userId, slug, body.to ? String(body.to) : undefined);
    if (!r.ok) return Response.json({ error: r.error }, { status: r.status });
    return Response.json(r);
  }
  if (body.action === 'save') {
    const r = await saveNotificationSettings(userId, slug, { every: body.every, email: body.email });
    if (!r.ok) return Response.json({ error: r.error }, { status: r.status });
    return Response.json({ ok: true });
  }
  return Response.json({ error: 'Bad request' }, { status: 400 });
};
