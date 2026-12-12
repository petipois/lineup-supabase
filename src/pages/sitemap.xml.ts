import type { APIRoute } from 'astro';
import { admin } from '../lib/supabase';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// The home page, the events directory, contact, privacy and terms, plus every live event page and its lineup.
export const GET: APIRoute = async ({ url }) => {
  const { data } = await admin.from('lineup_events').select('*').neq('status', 'draft');
  const urls: { loc: string; lastmod?: string }[] = [{ loc: `${url.origin}/` }, { loc: `${url.origin}/directory` }, ...['contact', 'privacy', 'terms'].map((p) => ({ loc: `${url.origin}/${p}` }))];
  for (const e of data ?? []) {
    const lastmod = e.updated_at ?? e.created_at ?? undefined;
    urls.push({ loc: `${url.origin}/showcase/${e.slug}`, lastmod });
    urls.push({ loc: `${url.origin}/showcase/${e.slug}/lineup`, lastmod });
  }
  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls
      .map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${new Date(u.lastmod).toISOString()}</lastmod>` : ''}</url>`)
      .join('\n') +
    '\n</urlset>\n';
  return new Response(body, { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
};
