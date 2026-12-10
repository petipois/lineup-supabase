import type { APIRoute } from 'astro';
import { getOwnedEvent, getRows, manageCookie } from '../../lib/supabase';

export const GET: APIRoute = async ({ url, cookies }) => {
  const slug = url.searchParams.get('slug') ?? '';
  const event = await getOwnedEvent(slug, cookies.get(manageCookie(slug))?.value);
  if (!event) return Response.json({ error: 'Not found' }, { status: 404 });
  return Response.json(await getRows(event.id));
};
