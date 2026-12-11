import type { APIRoute } from 'astro';
import { fetchSteam, parseAppId } from '../../lib/steam';

export const GET: APIRoute = async ({ url }) => {
  const appId = parseAppId(url.searchParams.get('q') ?? '');
  if (!appId) return Response.json({ error: 'Enter a Steam app ID (numbers only)' }, { status: 400 });
  const game = await fetchSteam(appId);
  if (!game) return Response.json({ error: 'Game not found' }, { status: 404 });
  return Response.json(game);
};
