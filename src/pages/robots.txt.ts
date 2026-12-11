import type { APIRoute } from 'astro';

// Organiser-only pages, forms and APIs stay out of search; event pages and the lineup are public.
export const GET: APIRoute = ({ url }) =>
  new Response(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /new',
      'Disallow: /login',
      'Disallow: /events',
      'Disallow: /showcase/*/manage',
      '',
      `Sitemap: ${url.origin}/sitemap.xml`,
      '',
    ].join('\n'),
    { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } },
  );
