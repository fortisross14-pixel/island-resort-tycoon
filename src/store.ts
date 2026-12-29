/**
 * Where the game keeps things (Pass 9): the browser's database first, which has room to spare.
 *
 * Everything is read into memory once, before the game starts, so the rest of the code can stay
 * simple: `get` answers at once and `set` writes in the background. localStorage is only used
 *  - for saves from before Pass 9, which move over and are deleted once the database has them;
 *  - as the last copy when the page closes before the database confirms (`closing`);
 *  - as a stand-in when the database can't be used at all (private mode, blocked).
 * Only this game's own keys are ever touched.
 */
export const KEYS = {
  save: 'irt.save.v1',
  /** The save as it was at the start of the current month. */
  backup: 'irt.save.backup',
  settings: 'irt.settings.v1',
  profile: 'irt.profile.v1',
  coach: 'irt.coach.done',
  /** Best score in the check-in challenge. */
  checkin: 'irt.checkin.v1',
} as const;
export type Key = (typeof KEYS)[keyof typeof KEYS];

export interface Row {
  k: string;
  v: string;
  /** When it was written, to tell which copy is newest. */
  at: number;
}
export interface Db {
  all(): Promise<Row[]>;
  /** Resolves only once the row is safely stored. */
  put(row: Row): Promise<void>;
}
type Local = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const DB_NAME = 'island-resort-tycoon';
const TAIL = '.tail';

export class Store {
  private mem = new Map<string, Row>();
  /** Rows the database hasn't confirmed yet. */
  private dirty = new Map<string, Row>();
  private writing = false;
  /** Rows whose last write failed everywhere. */
  private failed = new Set<string>();
  private last = 0;
  private db: Db | null = null;
  /** Set by the game: nothing could be stored, anywhere. */
  onFail: (() => void) | null = null;

  constructor(private local: Local | null) {}

  /** Read everything in. Never throws: a broken database falls back to localStorage. */
  async open(connect: () => Promise<Db>): Promise<void> {
    let rows: Row[] = [];
    try {
      const db = await connect();
      rows = await db.all();
      this.db = db;
    } catch {
      this.db = null;
    }
    const stored = new Map(rows.map((r) => [r.k, r]));
    for (const k of Object.values(KEYS)) {
      const row = stored.get(k);
      const tail = this.readTail(k);
      const old = this.read(k);
      let best = row && typeof row.v === 'string' ? row : undefined;
      if (tail && (!best || tail.at > best.at)) best = tail;
      if (!best && old !== null) best = { k, v: old, at: 1 };
      if (!best) continue;
      this.mem.set(k, best);
      this.last = Math.max(this.last, best.at);
      if (best !== row) this.dirty.set(k, best);
      else this.tidy(best);
    }
    void this.flush();
  }

  get(k: Key): string | null {
    return this.mem.get(k)?.v ?? null;
  }

  set(k: Key, v: string): void {
    this.last = Math.max(Date.now(), this.last + 1);
    const row = { k, v, at: this.last };
    this.mem.set(k, row);
    this.dirty.set(k, row);
    void this.flush();
  }

  /** The page is closing: what the database hasn't confirmed also goes to localStorage. */
  closing(): boolean {
    let ok = true;
    for (const row of this.dirty.values()) ok = this.writeTail(row) && ok;
    return ok;
  }

  /** True once everything set so far is safely stored; a stuck database gets `wait` ms, then the last copy. */
  async safe(wait = 5000): Promise<boolean> {
    const end = Date.now() + wait;
    while (this.writing && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
    return (!this.writing || this.closing()) && this.failed.size === 0;
  }

  /** Resolves when nothing is waiting to be written (for tests). */
  async settled(): Promise<void> {
    while (this.writing) await new Promise((r) => setTimeout(r, 1));
  }

  private async flush(): Promise<void> {
    if (this.writing) return;
    this.writing = true;
    while (this.dirty.size) {
      const row = this.dirty.values().next().value!;
      let ok = false;
      if (this.db) {
        try {
          await this.db.put(row);
          ok = true;
          this.tidy(row);
        } catch {
          /* fall through to localStorage */
        }
      }
      if (ok || this.writeTail(row)) this.failed.delete(row.k);
      else {
        this.failed.add(row.k);
        this.onFail?.();
      }
      // A newer value may have come in while this one was being written.
      if (this.dirty.get(row.k) === row) this.dirty.delete(row.k);
    }
    this.writing = false;
  }

  /** The database has this row: older copies in localStorage can go. */
  private tidy(row: Row): void {
    try {
      this.local?.removeItem(row.k);
      const tail = this.readTail(row.k);
      if (tail && tail.at <= row.at) this.local?.removeItem(row.k + TAIL);
    } catch {
      /* harmless leftovers */
    }
  }

  private read(k: string): string | null {
    try {
      return this.local?.getItem(k) ?? null;
    } catch {
      return null;
    }
  }

  private readTail(k: string): Row | undefined {
    try {
      const t = JSON.parse(this.read(k + TAIL) ?? 'null') as Row | null;
      return t && typeof t.v === 'string' && typeof t.at === 'number' ? { k, v: t.v, at: t.at } : undefined;
    } catch {
      return undefined;
    }
  }

  private writeTail(row: Row): boolean {
    if (!this.local) return false;
    try {
      this.local.setItem(row.k + TAIL, JSON.stringify({ v: row.v, at: row.at }));
      return true;
    } catch {
      return false;
    }
  }
}

/** The real database. Gives up after a few seconds, so a stuck browser can't block the game. */
function connect(): Promise<Db> {
  return new Promise((resolve, reject) => {
    const give = setTimeout(() => reject(new Error('timeout')), 4000);
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv', { keyPath: 'k' });
    req.onerror = () => {
      clearTimeout(give);
      reject(req.error);
    };
    req.onsuccess = () => {
      clearTimeout(give);
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve({
        all: () =>
          new Promise((ok, no) => {
            const r = db.transaction('kv').objectStore('kv').getAll();
            r.onsuccess = () => ok(r.result as Row[]);
            r.onerror = () => no(r.error);
          }),
        put: (row) =>
          new Promise((ok, no) => {
            const t = db.transaction('kv', 'readwrite');
            t.objectStore('kv').put(row);
            t.oncomplete = () => ok();
            t.onerror = t.onabort = () => no(t.error);
          }),
      });
    };
  });
}

function localOrNull(): Local | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** The one store the game uses. Call `openStore` before anything reads it. */
export const store = new Store(typeof window === 'undefined' ? null : localOrNull());
export const openStore = () => store.open(connect);
