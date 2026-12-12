import type { APIRoute } from 'astro';
import { fetchSteamMedia, parseAppId } from '../../lib/steam';

// Trailer, screenshots and genres for the review popup on the manage page.
// Loaded when the popup opens, so it works for games submitted before this existed.
export const GET: APIRoute = async ({ url }) => {
  const appId = parseAppId(url.searchParams.get('app') ?? '');
  if (!appId) return Response.json({ error: 'Enter a Steam app ID (numbers only)' }, { status: 400 });
  const media = await fetchSteamMedia(appId).catch(() => null);
  if (!media) return Response.json({ error: 'Game not found' }, { status: 404 });
  // Browsers keep it for an hour, Netlify's CDN for a day.
  return Response.json(media, {
    headers: { 'Cache-Control': 'public, max-age=3600', 'Netlify-CDN-Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=86400' },
  });
};
