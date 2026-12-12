/* Steam helpers. Safe to import in the browser (no server-only code), except fetchSteam,
   which must run on the server: Steam's store API does not allow browser requests. */

/** Steam details an organiser's question can be filled from. */
export const STEAM_FIELDS = {
  game_name: 'Game title',
  description: 'Short description',
  about: 'About the game',
  genres: 'Genres',
  features: 'Features (single-player, co-op…)',
  platforms: 'Platforms',
  release_date: 'Release date',
  developers: 'Developer',
  publishers: 'Publisher',
  price: 'Price',
  website: 'Website',
  store_url: 'Steam store page',
  trailer: 'Trailer',
  screenshot: 'Screenshot',
} as const;

export type SteamField = keyof typeof STEAM_FIELDS;
export const isSteamField = (v: unknown): v is SteamField => typeof v === 'string' && v in STEAM_FIELDS;

/** Guess which Steam detail answers a question, from its wording. Organisers can override it. */
const GUESSES: [RegExp, SteamField][] = [
  [/game('s)? (title|name)|(title|name) of (your|the) game|^(title|name)\??$/i, 'game_name'],
  [/trailer|video/i, 'trailer'],
  [/screenshot|image/i, 'screenshot'],
  [/steam (store |page|link|url)|store (page|link)/i, 'store_url'],
  [/website|site\b|homepage/i, 'website'],
  [/publisher/i, 'publishers'],
  [/developer|studio|team name/i, 'developers'],
  [/release|launch date|launch/i, 'release_date'],
  [/platform|windows|mac|linux|os\b/i, 'platforms'],
  [/genre/i, 'genres'],
  [/feature|multiplayer|co-?op|single.?player/i, 'features'],
  [/price|cost/i, 'price'],
  [/about|tell us|describe|description|pitch|summary|what is (your|the) game/i, 'description'],
];
export function guessSteamField(label: string): SteamField | null {
  for (const [re, field] of GUESSES) if (re.test(label)) return field;
  return null;
}

export type SteamGame = {
  steam_app_id: number;
  game_name: string;
  header_image: string;
  short_description: string;
  release_date: string;
  developers: string;
  /** Answers for questions linked to Steam, keyed by SteamField. Empty where Steam has nothing. */
  details: Record<SteamField, string>;
};

/** Developers enter the numeric Steam app ID only. */
export function parseAppId(input: string): number | null {
  const m = String(input ?? '').trim().match(/^(\d{1,10})$/);
  return m ? Number(m[1]) : null;
}

const stripHtml = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** Server side only. */
export async function fetchSteam(appId: number): Promise<SteamGame | null> {
  const res = await fetch(`https://store.steampowered.com/api/appdetails?appids=${appId}&l=english&cc=gb`);
  if (!res.ok) return null;
  const json = await res.json().catch(() => null);
  const entry = json?.[appId];
  if (!entry?.success) return null;
  const g = entry.data;

  const join = (xs: unknown) => (Array.isArray(xs) ? xs.filter(Boolean).join(', ') : '');
  const platforms = Object.entries(g.platforms ?? {})
    .filter(([, on]) => on)
    .map(([p]) => ({ windows: 'Windows', mac: 'macOS', linux: 'Linux' })[p] ?? p);
  const movie = g.movies?.[0];
  const trailer = movie?.mp4?.max ?? movie?.webm?.max ?? movie?.hls_h264 ?? movie?.dash_h264 ?? '';
  const price = g.is_free ? 'Free' : (g.price_overview?.final_formatted ?? '');

  const details: Record<SteamField, string> = {
    game_name: g.name ?? '',
    description: stripHtml(g.short_description ?? ''),
    about: stripHtml(g.about_the_game ?? '').slice(0, 2000),
    genres: join((g.genres ?? []).map((x: { description: string }) => x.description)),
    features: join((g.categories ?? []).map((x: { description: string }) => x.description)),
    platforms: platforms.join(', '),
    release_date: g.release_date?.date ?? (g.release_date?.coming_soon ? 'Coming soon' : ''),
    developers: join(g.developers),
    publishers: join(g.publishers),
    price,
    website: g.website ?? '',
    store_url: `https://store.steampowered.com/app/${appId}`,
    trailer,
    screenshot: g.screenshots?.[0]?.path_full ?? '',
  };

  return {
    steam_app_id: appId,
    game_name: g.name,
    header_image: g.header_image,
    short_description: details.description,
    release_date: details.release_date,
    developers: details.developers,
    details,
  };
}

export type SteamMedia = {
  /** First Steam trailer. `src` may be an HLS stream, which not every browser plays: fall back to the store link. */
  trailer: { src: string; type: string; poster: string } | null;
  screenshots: { thumb: string; full: string }[];
  /** Steam's official genres, first three. Steam's API has no player tags. */
  genres: string[];
};

/** Server side only. Media for the organiser's review popup. */
export async function fetchSteamMedia(appId: number): Promise<SteamMedia | null> {
  const res = await fetch(`https://store.steampowered.com/api/appdetails?appids=${appId}&l=english&cc=gb`);
  if (!res.ok) return null;
  const json = await res.json().catch(() => null);
  const entry = json?.[appId];
  if (!entry?.success) return null;
  const g = entry.data ?? {};

  const movie = g.movies?.[0];
  let trailer: SteamMedia['trailer'] = null;
  if (movie) {
    const options: [string | undefined, string][] = [
      [movie.mp4?.max ?? movie.mp4?.['480'], 'video/mp4'],
      [movie.webm?.max ?? movie.webm?.['480'], 'video/webm'],
      [movie.hls_h264, 'application/vnd.apple.mpegurl'],
    ];
    const found = options.find(([src]) => typeof src === 'string' && src.startsWith('https://'));
    if (found) trailer = { src: found[0]!, type: found[1], poster: movie.thumbnail ?? '' };
  }

  const screenshots = (Array.isArray(g.screenshots) ? g.screenshots : [])
    .filter((s: { path_thumbnail?: string; path_full?: string }) => s?.path_thumbnail && s?.path_full)
    .slice(0, 6)
    .map((s: { path_thumbnail: string; path_full: string }) => ({ thumb: s.path_thumbnail, full: s.path_full }));

  const genres = (Array.isArray(g.genres) ? g.genres : [])
    .map((x: { description?: string }) => x?.description ?? '')
    .filter(Boolean)
    .slice(0, 3);

  return { trailer, screenshots, genres };
}
