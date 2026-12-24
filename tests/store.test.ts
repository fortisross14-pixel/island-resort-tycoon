import { describe, expect, it } from 'vitest';
import { KEYS, Store, type Db, type Row } from '../src/store';

function fakeLocal(init: Record<string, string> = {}, full = false) {
  const m = new Map(Object.entries(init));
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error('QuotaExceededError');
      m.set(k, v);
    },
    removeItem: (k: string) => void m.delete(k),
  };
}
function fakeDb(rows: Row[] = [], opts: { fail?: boolean; hang?: boolean } = {}) {
  const m = new Map(rows.map((r) => [r.k, r]));
  const db: Db = {
    all: async () => [...m.values()],
    put: async (r) => {
      if (opts.hang) return new Promise(() => {});
      if (opts.fail) throw new Error('disk full');
      m.set(r.k, r);
    },
  };
  return { m, connect: async () => db };
}

describe('saves in the browser database', () => {
  it('moves an old save over, and only then deletes the old copy', async () => {
    const local = fakeLocal({ [KEYS.save]: 'old', 'other-game': 'mine' });
    const db = fakeDb();
    const s = new Store(local);
    await s.open(db.connect);
    expect(s.get(KEYS.save)).toBe('old');
    await s.settled();
    expect(db.m.get(KEYS.save)?.v).toBe('old');
    expect(local.m.has(KEYS.save)).toBe(false);
    expect(local.m.get('other-game')).toBe('mine');
  });

  it('keeps the old copy when the database refuses it', async () => {
    const local = fakeLocal({ [KEYS.save]: 'old' }, true);
    const s = new Store(local);
    let failed = false;
    s.onFail = () => (failed = true);
    await s.open(fakeDb([], { fail: true }).connect);
    await s.settled();
    expect(local.m.get(KEYS.save)).toBe('old');
    expect(failed).toBe(true);
  });

  it('survives closing the page before the database has answered', async () => {
    const local = fakeLocal();
    const s = new Store(local);
    await s.open(fakeDb([{ k: KEYS.save, v: 'before', at: 5 }], { hang: true }).connect);
    s.set(KEYS.save, 'last second');
    s.closing();
    const db = fakeDb([{ k: KEYS.save, v: 'before', at: 5 }]);
    const again = new Store(local);
    await again.open(db.connect);
    expect(again.get(KEYS.save)).toBe('last second');
    await again.settled();
    expect(db.m.get(KEYS.save)?.v).toBe('last second');
    expect(local.m.size).toBe(0);
  });

  it('ignores a leftover copy older than the database', async () => {
    const local = fakeLocal({ [`${KEYS.save}.tail`]: JSON.stringify({ v: 'stale', at: 3 }) });
    const s = new Store(local);
    await s.open(fakeDb([{ k: KEYS.save, v: 'new', at: 9 }]).connect);
    expect(s.get(KEYS.save)).toBe('new');
    expect(local.m.size).toBe(0);
  });

  it('still saves without a database, and a full localStorage does not matter with one', async () => {
    const local = fakeLocal();
    const s = new Store(local);
    await s.open(() => Promise.reject(new Error('blocked')));
    s.set(KEYS.save, 'a');
    await s.settled();
    const again = new Store(local);
    await again.open(() => Promise.reject(new Error('blocked')));
    expect(again.get(KEYS.save)).toBe('a');

    const db = fakeDb();
    const full = new Store(fakeLocal({}, true));
    let failed = false;
    full.onFail = () => (failed = true);
    await full.open(db.connect);
    full.set(KEYS.save, 'b');
    full.set(KEYS.save, 'c');
    await full.settled();
    expect(db.m.get(KEYS.save)?.v).toBe('c');
    expect(failed).toBe(false);
  });
});
