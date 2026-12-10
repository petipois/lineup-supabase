export type SteamGame = {
  steam_app_id: number;
  game_name: string;
  header_image: string;
  short_description: string;
  release_date: string;
  developers: string;
};

/** Accepts a store URL (…/app/123456/…) or a bare app ID. */
export function parseAppId(input: string): number | null {
  const m = input.match(/app\/(\d+)/) ?? input.trim().match(/^(\d+)$/);
  return m ? Number(m[1]) : null;
}

/** Server side only: Steam's store API does not allow browser requests. */
export async function fetchSteam(appId: number): Promise<SteamGame | null> {
  const res = await fetch(`https://store.steampowered.com/api/appdetails?appids=${appId}&l=english`);
  if (!res.ok) return null;
  const json = await res.json();
  const entry = json?.[appId];
  if (!entry?.success) return null;
  const g = entry.data;
  return {
    steam_app_id: appId,
    game_name: g.name,
    header_image: g.header_image,
    short_description: g.short_description ?? '',
    release_date: g.release_date?.date ?? '',
    developers: (g.developers ?? []).join(', '),
  };
}
