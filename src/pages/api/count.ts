import type { APIRoute } from 'astro';
import { countSubmissions, getLiveEvent } from '../../lib/supabase';

// Public: the number of submissions for an event, for the event page. Never game names.
export const GET: APIRoute = async ({ url }) => {
  const event = await getLiveEvent(url.searchParams.get('slug') ?? '');
  if (!event) return Response.json({ error: 'Not found' }, { status: 404 });
  return Response.json({ count: await countSubmissions(event.id) }, { headers: { 'cache-control': 'no-store' } });
};
