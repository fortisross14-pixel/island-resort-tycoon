/**
 * Which version this is, and moving to a newer one (Pass 12).
 *
 * Every publish gets the next number by itself (vite.config.ts), written into the game, into the
 * page's `<meta name="build">` and into `version.json`, which no cache may keep (public/sw.js).
 */
declare const __BUILD__: { n: number; date: string };

export interface Build {
  /** Goes up with every publish; 0 when it isn't a published copy. */
  n: number;
  /** When it was made, as an ISO date. */
  date: string;
}
export const BUILD: Build = typeof __BUILD__ === 'undefined' ? { n: 0, date: '' } : __BUILD__;

export function buildName(b: Build): string {
  const day = b.date ? new Date(b.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  return `${b.n ? `Version ${b.n}` : 'Test version'}${day ? ` · ${day}` : ''}`;
}

export type UpdateResult =
  | { state: 'newest' }
  | { state: 'offline' }
  /** Announced, but the page itself is still the old one: refreshing now would change nothing. */
  | { state: 'arriving'; build: Build }
  | { state: 'unsaved' }
  | { state: 'refreshing'; build: Build };

export interface UpdateDeps {
  fetch(url: string, init: RequestInit): Promise<Response>;
  /** The page's own address. */
  page: string;
  now(): number;
  /** Save the game; true once it is safely stored. */
  save(): Promise<boolean>;
  reload(): void;
}

const WAIT = 10_000;

/** Look for a newer version and, if there is one, save and refresh to it. */
export async function update(mine: Build, d: UpdateDeps): Promise<UpdateResult> {
  const get = async (url: string, cache: RequestCache) => {
    const res = await d.fetch(url, { cache, signal: AbortSignal.timeout(WAIT) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  };
  const page = d.page.split(/[?#]/)[0];
  let build: Build;
  let html: string;
  try {
    // The time in the address makes it one of a kind, so no offline copy can answer for the site.
    build = (await (await get(`${new URL('version.json', page).href}?t=${d.now()}`, 'no-store')).json()) as Build;
    if (typeof build?.n !== 'number') throw new Error('not a version file');
    if (build.n <= mine.n) return { state: 'newest' };
    html = await (await get(`${page}?t=${d.now()}`, 'no-store')).text();
  } catch {
    return { state: 'offline' };
  }
  const there = Number(/<meta name="build" content="(\d+)"/.exec(html)?.[1] ?? 0);
  if (there <= mine.n) return { state: 'arriving', build };
  // Replace the browser's own copy as well, so the refresh can't bring the old page back.
  await get(d.page.split('#')[0], 'reload').catch(() => undefined);
  if (!(await d.save())) return { state: 'unsaved' };
  d.reload();
  return { state: 'refreshing', build };
}

export function updateText(r: UpdateResult): string {
  switch (r.state) {
    case 'newest': return 'You have the newest version.';
    case 'offline': return 'Couldn’t reach the site. Check your internet and try again.';
    case 'arriving': return `Version ${r.build.n} is on its way. Try again in a few minutes.`;
    case 'unsaved': return 'A newer version is out, but your game couldn’t be saved, so nothing was refreshed.';
    case 'refreshing': return `Game saved. Opening version ${r.build.n}…`;
  }
}
