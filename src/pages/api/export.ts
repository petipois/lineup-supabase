import type { APIRoute } from 'astro';
import { getOwnedEvent } from '../../lib/supabase';
import { exportCsv } from '../../lib/submissionsCsv';

// Organiser only: the signed-in Clerk user must own the event.
export const GET: APIRoute = async ({ url, locals }) => {
  const { userId } = locals.auth();
  const event = await getOwnedEvent(url.searchParams.get('slug') ?? '', userId);
  if (!event) return new Response('Not found', { status: 404 });

  const date = new Date().toISOString().slice(0, 10);
  return new Response(await exportCsv(event), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${event.slug}-submissions-${date}.csv"`,
      'cache-control': 'private, no-store',
    },
  });
};
