import { describe, expect, it } from 'vitest';
import { KEYS, Store, type Db } from '../src/store';
import { buildName, update, updateText, type UpdateDeps } from '../src/update';

const mine = { n: 5, date: '2026-12-28T10:00:00Z' };
function site(o: { version?: number; page?: number; online?: boolean; save?: boolean }) {
  const log: string[] = [];
  const deps: UpdateDeps = {
    page: 'https://example.test/game/?x=1#top',
    now: () => 77,
    fetch: async (url, init) => {
      if (o.online === false) throw new TypeError('Failed to fetch');
      log.push(`${init.cache} ${url}`);
      if (url.includes('version.json')) return new Response(o.version === undefined ? 'nope' : JSON.stringify({ n: o.version, date: mine.date }), { status: o.version === undefined ? 404 : 200 });
      return new Response(`<head><meta name="build" content="${o.page}"></head>`);
    },
    save: async () => (log.push('save'), o.save ?? true),
    reload: () => void log.push('reload'),
  };
  return { log, deps };
}

describe('looking for a newer version', () => {
  it('saves first, then refreshes, past every cache', async () => {
    const s = site({ version: 6, page: 6 });
    expect(await update(mine, s.deps)).toMatchObject({ state: 'refreshing', build: { n: 6 } });
    expect(s.log).toEqual(['no-store https://example.test/game/version.json?t=77', 'no-store https://example.test/game/?t=77', 'reload https://example.test/game/?x=1', 'save', 'reload']);
  });

  it('leaves the game alone when there is nothing to do or it is not safe', async () => {
    const cases = [
      [{ version: 5 }, 'newest'],
      [{ version: 4 }, 'newest'],
      [{ online: false }, 'offline'],
      [{}, 'offline'],
      [{ version: 6, page: 5 }, 'arriving'],
      [{ version: 6, page: 6, save: false }, 'unsaved'],
    ] as const;
    for (const [o, state] of cases) {
      const s = site(o);
      const r = await update(mine, s.deps);
      expect(r.state).toBe(state);
      expect(s.log).not.toContain('reload');
      expect(updateText(r)).toMatch(/\.$/);
    }
  });

  it('names the version with its number and date', () => {
    expect(buildName(mine)).toBe('Version 5 · 28 December 2026');
    expect(buildName({ n: 0, date: '' })).toBe('Test version');
  });
});

describe('knowing a save is safe', () => {
  const db = (put: Db['put']) => async (): Promise<Db> => ({ all: async () => [], put });
  const local = (full: boolean) => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, removeItem: (k: string) => void m.delete(k), setItem: (k: string, v: string) => { if (full) throw new Error('full'); m.set(k, v); } };
  };
  it('says yes when stored, no when nothing took it, and uses the last copy if the database hangs', async () => {
    const run = async (put: Db['put'], full: boolean) => {
      const s = new Store(local(full));
      await s.open(db(put));
      s.set(KEYS.save, 'x');
      return s.safe(30);
    };
    const hang = () => new Promise<void>(() => {});
    const fail = async () => { throw new Error('disk full'); };
    expect(await run(async () => {}, true)).toBe(true);
    expect(await run(fail, false)).toBe(true);
    expect(await run(fail, true)).toBe(false);
    expect(await run(hang, false)).toBe(true);
    expect(await run(hang, true)).toBe(false);
  });
});
