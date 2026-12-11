import type { APIRoute } from 'astro';
import { getOwnedEvent, getRows } from '../../lib/supabase';

// Organiser only: the signed-in Clerk user must own the event.
export const GET: APIRoute = async ({ url, locals }) => {
  const { userId } = locals.auth();
  const slug = url.searchParams.get('slug') ?? '';
  const event = await getOwnedEvent(slug, userId);
  if (!event) return Response.json({ error: 'Not found' }, { status: 404 });
  return Response.json(await getRows(event.id));
};
