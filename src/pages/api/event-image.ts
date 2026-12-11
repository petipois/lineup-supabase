import type { APIRoute } from 'astro';
import { removeEventImage, setEventImage } from '../../lib/supabase';

// Organiser only: both handlers check that the signed-in Clerk user owns the event.

/** Upload or replace the cover image. Body: multipart form with `slug` and `image`. */
export const POST: APIRoute = async ({ request, locals }) => {
  const { userId } = locals.auth();
  if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 });
  const form = await request.formData().catch(() => null);
  const slug = String(form?.get('slug') ?? '');
  const file = form?.get('image');
  if (!slug || !(file instanceof File) || !file.size) return Response.json({ error: 'Choose an image.' }, { status: 400 });

  const res = await setEventImage(userId, slug, file);
  if (!res.ok) return Response.json({ error: res.error }, { status: res.status });
  return Response.json({ url: res.url });
};

/** Remove the cover image. Body: JSON `{ slug }`. */
export const DELETE: APIRoute = async ({ request, locals }) => {
  const { userId } = locals.auth();
  if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 });
  const { slug } = await request.json().catch(() => ({}));
  if (!(await removeEventImage(userId, String(slug ?? '')))) return Response.json({ error: 'Not found' }, { status: 404 });
  return Response.json({ ok: true });
};
