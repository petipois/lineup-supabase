import type { APIRoute } from 'astro';
import { getOwnedEvent } from '../../lib/supabase';
import { IMPORT_MAX_BYTES, importCsv } from '../../lib/submissionsCsv';
import { FREE_PLAN_CSV_IMPORT } from '../../lib/plans';

// Organiser only: the signed-in Clerk user must own the event.
// Send { slug, csv, apply: false } to check a file, then the same with apply: true to save it.
export const POST: APIRoute = async ({ request, locals }) => {
  const { userId } = locals.auth();
  if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 });
  if (!FREE_PLAN_CSV_IMPORT) return Response.json({ error: 'CSV import comes with the paid plan.' }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const csv = typeof body.csv === 'string' ? body.csv : '';
  if (!csv.trim()) return Response.json({ error: 'Choose a CSV file.' }, { status: 400 });
  if (new TextEncoder().encode(csv).length > IMPORT_MAX_BYTES) return Response.json({ error: 'CSV files can be up to 1 MB.' }, { status: 400 });

  const event = await getOwnedEvent(String(body.slug ?? ''), userId);
  if (!event) return Response.json({ error: 'Not found' }, { status: 404 });

  return Response.json(await importCsv(event, csv, body.apply !== true));
};
