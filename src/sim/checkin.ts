import { Rng } from './rng';

/**
 * The check-in challenge (Pass 17): placing guests, on its own. Ten fixed rooms, five minutes, no
 * coins. What makes it a puzzle: who lives next door matters, you see who comes next, and rooms
 * are few. Whatever a placement shows before you let go is exactly what it adds to your hearts.
 *
 * Pure rules, no drawing. The board, the guests' tastes and the pace are all in the tables here.
 */
export type CGuest = 'backpacker' | 'couple' | 'family' | 'party' | 'wellness' | 'vip';
export type Mood = 'easy' | 'calm' | 'lively' | 'private';
export type Feature = 'sea' | 'pool' | 'bar';

export interface GuestKind {
  name: string;
  /** Said of more than one of them. */
  plural: string;
  icon: string;
  mood: Mood;
  /** The room class they expect (1 Simple, 2 Comfort, 3 Superior). */
  tier: 1 | 2 | 3;
  wish: Feature;
  /** Seconds before they give up on the pier. */
  patience: number;
  /** From this second on they may turn up. */
  from: number;
  weight: number;
}

export const KINDS: Record<CGuest, GuestKind> = {
  backpacker: { name: 'Backpacker', plural: 'Backpackers', icon: '🎒', mood: 'easy', tier: 1, wish: 'bar', patience: 34, from: 0, weight: 1 },
  couple: { name: 'Couple', plural: 'Couples', icon: '💑', mood: 'calm', tier: 2, wish: 'sea', patience: 32, from: 0, weight: 1.2 },
  family: { name: 'Family', plural: 'Families', icon: '👨‍👩‍👧', mood: 'lively', tier: 2, wish: 'pool', patience: 30, from: 40, weight: 1.2 },
  party: { name: 'Party group', plural: 'Party groups', icon: '🎉', mood: 'lively', tier: 1, wish: 'bar', patience: 28, from: 95, weight: 1.1 },
  wellness: { name: 'Wellness guest', plural: 'Wellness guests', icon: '🧘', mood: 'calm', tier: 2, wish: 'pool', patience: 28, from: 145, weight: 1 },
  vip: { name: 'VIP', plural: 'VIPs', icon: '🕶️', mood: 'private', tier: 3, wish: 'sea', patience: 26, from: 200, weight: 0.8 },
};
export const CGUESTS = Object.keys(KINDS) as CGuest[];

export const MOODS: Record<Mood, { name: string; text: string }> = {
  easy: { name: 'Easygoing', text: 'gets on with everyone' },
  calm: { name: 'Calm', text: 'likes calm neighbours' },
  lively: { name: 'Lively', text: 'likes lively neighbours' },
  private: { name: 'Private', text: 'wants empty rooms next door' },
};
export const FEATURES: Record<Feature, { name: string; icon: string }> = {
  sea: { name: 'Sea view', icon: '🌊' },
  pool: { name: 'Pool', icon: '🏊' },
  bar: { name: 'Bar', icon: '🍹' },
};
export const TIERS = ['', 'Simple', 'Comfort', 'Superior'];

export interface CRoom {
  id: number;
  tier: 1 | 2 | 3;
  has: Feature[];
  /** Place on the board as you look at it: across, and towards you. */
  u: number;
  v: number;
  next: number[];
}

const PLAN: Array<[tier: 1 | 2 | 3, has: Feature[], u: number, v: number]> = [
  [2, ['sea'], -9.5, -5],
  [1, ['pool'], -3.4, -6.6],
  [2, ['pool'], 2.8, -6.6],
  [3, ['sea'], 9, -5],
  [2, ['pool'], -11.6, 1.2],
  [1, ['pool', 'bar'], 1.4, 0.6],
  [2, ['sea', 'bar'], 12, 1.2],
  [1, ['pool'], -6.6, 6.8],
  [3, ['sea'], 0.4, 7.8],
  [1, ['bar'], 7.2, 6.8],
];
/** Which rooms are next door to each other. */
export const LINKS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [0, 4], [4, 7], [7, 8], [8, 9], [9, 6], [6, 3], [5, 2], [5, 8], [5, 9],
];
export const ROOMS: CRoom[] = PLAN.map(([tier, has, u, v], id) => ({
  id,
  tier,
  has,
  u,
  v,
  next: LINKS.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : [])),
}));
export const POOL_AT = { u: -4.6, v: 0.4 };
export const BAR_AT = { u: 6.6, v: 1.4 };

export const LENGTH = 300;
export const PIER = 4;
export const COMING = 3;
/** Hearts lost when a party gives up. */
export const GIVE_UP = -4;

export interface CParty {
  id: number;
  type: CGuest;
  /** When their boat is due, in seconds. */
  at: number;
  /** How long they'd stay, in seconds. */
  stay: number;
  /** Seconds of patience left, once on the pier. */
  patience: number;
}
export interface Stay {
  party: CParty;
  left: number;
}

export interface CNote {
  text: string;
  hearts: number;
  /** The neighbour this is about. */
  room?: number;
}
export interface Placing {
  total: number;
  notes: CNote[];
  /** Everything they could wish for, and nobody unhappy. */
  perfect: boolean;
}

/** How two parties next door feel about it, both together. */
export function neighbours(a: CGuest, b: CGuest): CNote {
  const [x, y] = [KINDS[a], KINDS[b]];
  if (x.mood === 'private' || y.mood === 'private') return { text: a === b ? 'No privacy' : `${(x.mood === 'private' ? x : y).name} wants privacy`, hearts: -3 };
  if (a === b) return { text: `${x.plural} together`, hearts: 3 };
  if (x.mood === 'easy' || y.mood === 'easy') return { text: 'Get on fine', hearts: 1 };
  if (x.mood === y.mood) return { text: `Both ${MOODS[x.mood].name.toLowerCase()}`, hearts: 2 };
  return { text: `Clash with ${y.plural.replace(/^(?!VIP)./, (c) => c.toLowerCase())}`, hearts: -3 };
}

export type CEvent =
  | { type: 'arrived'; party: CParty }
  | { type: 'meet'; guest: CGuest }
  | { type: 'placed'; party: CParty; room: number; placing: Placing; run: number }
  | { type: 'gaveUp'; party: CParty }
  | { type: 'left'; party: CParty; room: number }
  | { type: 'over' };

export interface Tally {
  hearts: number;
  placed: number;
  perfect: number;
  /** Hearts from neighbours: gained, and lost. */
  friends: number;
  clashes: number;
  gaveUp: number;
  bestRun: number;
}

export class CheckIn {
  time = 0;
  over = false;
  pier: CParty[] = [];
  readonly rooms: Array<Stay | null> = ROOMS.map(() => null);
  tally: Tally = { hearts: 0, placed: 0, perfect: 0, friends: 0, clashes: 0, gaveUp: 0, bestRun: 0 };
  /** Perfect placements in a row. It changes the sound, never the score. */
  run = 0;
  private plan: CParty[];
  private met = new Set<CGuest>();
  onEvent: (e: CEvent) => void = () => {};

  constructor(readonly seed: number) {
    this.plan = arrivals(seed);
  }

  get left(): number {
    return Math.max(0, LENGTH - this.time);
  }

  /** Who's on the next boats. */
  get coming(): CParty[] {
    return this.plan.slice(0, COMING);
  }

  step(dt: number): void {
    if (this.over) return;
    this.time += dt;
    this.rooms.forEach((s, i) => {
      if (!s || (s.left -= dt) > 0) return;
      this.rooms[i] = null;
      this.onEvent({ type: 'left', party: s.party, room: i });
    });
    for (const p of [...this.pier]) {
      if ((p.patience -= dt) > 0) continue;
      this.pier = this.pier.filter((x) => x !== p);
      this.tally.hearts += GIVE_UP;
      this.tally.gaveUp++;
      this.run = 0;
      this.onEvent({ type: 'gaveUp', party: p });
    }
    while (this.plan.length && this.plan[0].at <= this.time && this.pier.length < PIER) {
      const p = this.plan.shift()!;
      this.pier.push(p);
      if (!this.met.has(p.type)) {
        this.met.add(p.type);
        this.onEvent({ type: 'meet', guest: p.type });
      }
      this.onEvent({ type: 'arrived', party: p });
    }
    if (this.time >= LENGTH) {
      this.over = true;
      this.onEvent({ type: 'over' });
    }
  }

  /** What putting a party in a room would add, or null if it's taken. */
  look(type: CGuest, room: number): Placing | null {
    if (this.rooms[room]) return null;
    const k = KINDS[type];
    const r = ROOMS[room];
    const notes: CNote[] = [];
    if (r.tier >= k.tier) notes.push({ text: r.tier > k.tier ? `${TIERS[r.tier]} room: a treat` : `${TIERS[r.tier]} room`, hearts: 2 });
    else notes.push({ text: `Wants a ${TIERS[k.tier]} room`, hearts: -2 * (k.tier - r.tier) });
    if (r.has.includes(k.wish)) notes.push({ text: FEATURES[k.wish].name, hearts: 2 });
    else notes.push({ text: `No ${FEATURES[k.wish].name.toLowerCase()}`, hearts: -1 });
    const about = r.next.filter((n) => this.rooms[n]);
    for (const n of about) notes.push({ ...neighbours(type, this.rooms[n]!.party.type), room: n });
    if (k.mood === 'private' && !about.length) notes.push({ text: 'All to themselves', hearts: 4 });
    const total = notes.reduce((s, n) => s + n.hearts, 0);
    return { total, notes, perfect: total >= 4 && notes.every((n) => n.hearts > 0) };
  }

  place(id: number, room: number): Placing | null {
    const party = this.pier.find((p) => p.id === id);
    const placing = party && !this.over ? this.look(party.type, room) : null;
    if (!party || !placing) return null;
    this.pier = this.pier.filter((p) => p !== party);
    this.rooms[room] = { party, left: party.stay };
    const t = this.tally;
    t.hearts += placing.total;
    t.placed++;
    if (placing.perfect) t.perfect++;
    for (const n of placing.notes) if (n.room !== undefined) n.hearts > 0 ? (t.friends += n.hearts) : (t.clashes -= n.hearts);
    this.run = placing.perfect ? this.run + 1 : 0;
    t.bestRun = Math.max(t.bestRun, this.run);
    this.onEvent({ type: 'placed', party, room, placing, run: this.run });
    return placing;
  }
}

/** The boats of a game: slow at first, then busier, with a new kind of guest every so often. */
export function arrivals(seed: number): CParty[] {
  const rng = new Rng(seed);
  const out: CParty[] = [];
  const met = new Set<CGuest>();
  let last: CGuest | null = null;
  for (let at = 1; at < LENGTH - 6; ) {
    const open = CGUESTS.filter((g) => KINDS[g].from <= at);
    const fresh = open.find((g) => !met.has(g));
    let type = fresh ?? open[0];
    if (!fresh) {
      // The same kind twice running is half as likely.
      const w = open.map((g) => KINDS[g].weight * (g === last ? 0.5 : 1));
      let r = rng.next() * w.reduce((a, b) => a + b, 0);
      type = open.find((_, i) => (r -= w[i]) <= 0) ?? open[open.length - 1];
    }
    met.add(type);
    last = type;
    out.push({ id: out.length + 1, type, at, stay: rng.range(42, 62), patience: KINDS[type].patience });
    // From a party every 8 seconds down to one every 6; the first three come quickly.
    at += out.length < 3 ? 2.5 : (7.8 - (2 * at) / LENGTH) * rng.range(0.8, 1.2);
  }
  return out;
}
