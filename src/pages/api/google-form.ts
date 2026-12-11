import type { APIRoute } from 'astro';
import { fetchGoogleForm, FormImportError } from '../../lib/googleForm';

export const prerender = false;

const fail = (error: string, status = 400) => Response.json({ error }, { status });

// Organiser only: read a public Google Form's questions to prefill the new event form.
export const POST: APIRoute = async ({ request, locals }) => {
  const { userId } = locals.auth();
  if (!userId) return fail('Sign in to import a form.', 401);

  const b = await request.json().catch(() => null);
  const url = String(b?.url ?? '').slice(0, 500);
  if (!url) return fail('Paste your Google Form link.');

  try {
    return Response.json(await fetchGoogleForm(url));
  } catch (e) {
    if (e instanceof FormImportError) return fail(e.message, 422);
    console.error('[google-form] import failed', e);
    return fail('We couldn\'t open that form. You can still fill the form in by hand.', 502);
  }
};
