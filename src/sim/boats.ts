import type { BuildingKind } from './buildings';
import type { Wish } from './match';
import type { GuestType } from './sim';

/**
 * Hearts and boats (Pass 18): the crowd no longer grows with the calendar. The regular ferry keeps
 * its size, and every month you choose one of three special boats to come as well. Hearts pay for
 * them: one for each party you placed well yourself and who went home happy.
 */

/** Most hearts you can keep of one kind of guest, so they're there to be spent. */
export const HEARTS_MAX = 20;
/** How well a party must fit its room (0–100), and how happy it must leave, to give a heart. */
export const HEART_MATCH = 70;
export const HEART_MOOD = 65;
/** The regular ferry carries what it used to in this month, for good. */
export const FERRY_MONTH = 1;
/** Hearts for keeping a boat's promise, on top of the coins. */
export const THANKS = 2;
/** Schedule minutes when a special boat docks: far enough into the month to get ready for it. */
export const BOAT_AT = 14 * 60;
/** People who booked wait this much longer for their room. */
export const BOAT_PATIENCE = 2;

export type Hearts = Partial<Record<GuestType, number>>;

/** What a boat asks of you: `need` of its parties in rooms like this. */
export type BoatWish = { kind: 'near'; wish: Wish; need: number } | { kind: 'together'; need: number } | { kind: 'great'; need: number };

export interface BoatDef {
  id: string;
  name: string;
  icon: string;
  guests: Array<[GuestType, number]>;
  cost: Hearts;
  wish?: BoatWish;
  /** Coins for keeping the promise. */
  coins?: number;
  minStars?: number;
  needs?: BuildingKind;
}

/** The free one comes first; the others are offered as the resort gets known. */
export const BOATS: BoatDef[] = [
  { id: 'backpackers', name: 'Backpacker boat', icon: '🎒', guests: [['backpacker', 4]], cost: {} },
  { id: 'hoppers', name: 'Island hoppers', icon: '⛵', guests: [['backpacker', 3], ['couple', 3]], cost: { backpacker: 3 }, wish: { kind: 'near', wish: 'snacks', need: 4 }, coins: 100 },
  { id: 'honeymoon', name: 'Honeymoon cruise', icon: '💞', guests: [['couple', 6]], cost: { couple: 3 }, wish: { kind: 'near', wish: 'quiet', need: 5 }, coins: 150 },
  { id: 'families', name: 'Family ferry', icon: '👨‍👩‍👧', guests: [['family', 7]], cost: { family: 4 }, wish: { kind: 'near', wish: 'pool', need: 5 }, coins: 200, minStars: 2 },
  { id: 'wedding', name: 'Wedding party', icon: '💒', guests: [['couple', 8]], cost: { couple: 8 }, wish: { kind: 'together', need: 6 }, coins: 400, minStars: 2.5 },
  { id: 'cruise', name: 'Party cruise', icon: '🎉', guests: [['party', 7]], cost: { party: 4 }, wish: { kind: 'near', wish: 'bar', need: 5 }, coins: 250, minStars: 3 },
  { id: 'reunion', name: 'Family reunion', icon: '🎂', guests: [['family', 8], ['couple', 2]], cost: { family: 8 }, wish: { kind: 'together', need: 8 }, coins: 450, minStars: 3 },
  { id: 'retreat', name: 'Wellness retreat', icon: '🧘', guests: [['wellness', 7]], cost: { wellness: 4 }, wish: { kind: 'near', wish: 'spa', need: 5 }, coins: 300, minStars: 3 },
  { id: 'carnival', name: 'Carnival', icon: '🎭', guests: [['party', 6], ['couple', 6]], cost: { party: 5, couple: 5 }, wish: { kind: 'great', need: 9 }, coins: 500, minStars: 3.2 },
  { id: 'conference', name: 'Conference', icon: '💼', guests: [['business', 9]], cost: { business: 5 }, wish: { kind: 'near', wish: 'conference', need: 6 }, coins: 500, needs: 'conferenceHall' },
  { id: 'yacht', name: 'Private yacht', icon: '🛥️', guests: [['vip', 5]], cost: { vip: 4 }, wish: { kind: 'near', wish: 'quiet', need: 4 }, coins: 600, minStars: 4 },
];

export const boatDef = (id: string | null | undefined): BoatDef | undefined => BOATS.find((b) => b.id === id);
export const boatParties = (b: BoatDef): number => b.guests.reduce((n, [, k]) => n + k, 0);
/** Everyone aboard, in the order they come ashore: the kinds take turns. */
export function boatManifest(b: BoatDef): GuestType[] {
  const left = b.guests.map(([type, n]) => ({ type, n }));
  const out: GuestType[] = [];
  while (left.some((x) => x.n > 0)) for (const x of left) if (x.n-- > 0) out.push(x.type);
  return out;
}
/** Special boats a month, by Welcome Center level: a bigger one can greet more than one. */
export const berthsAt = (level: number): number => Math.max(1, level - 2);
export const canPay = (cost: Hearts, have: Hearts): boolean => Object.entries(cost).every(([t, n]) => (have[t as GuestType] ?? 0) >= n);

/** The special boat of this month, and how its promise is going. */
export interface BoatTrip {
  id: string;
  landed: boolean;
  /** Parties in rooms like they asked for. */
  kept: number;
  /** The thank-you has been paid. */
  paid: boolean;
}

export interface Harbour {
  /** The regular ferry carries as many as it did in this month. */
  ferryMonth: number;
  hearts: Hearts;
  /** This month's boats. */
  trips: BoatTrip[];
  /** Next month's, once chosen. */
  booked: string[];
  /** The ones to choose from, and the month they were drawn for. */
  offers: string[];
  offersFor: number;
  dice: number;
  /** Regulars (Pass 21): the one coming this month, and the one invited for the next. */
  guest?: number;
  invited?: number;
  /** Who wrote to ask for a room, and the season they wrote in. */
  letter?: number;
  letterOn?: number;
  /** The season you last met someone new. */
  metOn?: number;
  /** Gifts from regulars: friends on their way, and a boat for no hearts. */
  friends?: GuestType[];
  pass?: boolean;
}

/** A resort from before the boats keeps the ferry it has: nobody loses guests to an update. */
export function freshHarbour(month: number, seed: number): Harbour {
  return { ferryMonth: Math.max(FERRY_MONTH, month), hearts: {}, trips: [], booked: [], offers: [], offersFor: 0, dice: seed };
}

/** Word of the resort has reached this boat's guests. */
export const boatKnown = (b: BoatDef, stars: number, has: (k: BuildingKind) => boolean): boolean => stars >= (b.minStars ?? 0) && (!b.needs || has(b.needs));

/**
 * The free boat and two others. One of the two can be paid for if any can, so there's a choice to
 * make; the other may be something to save up for.
 */
export function drawOffers(h: Harbour, stars: number, has: (k: BuildingKind) => boolean, roll: () => number, wanted?: string, extra = false): string[] {
  const known = BOATS.filter((b) => Object.keys(b.cost).length && boatKnown(b, stars, has));
  const fresh = known.filter((b) => !h.offers.includes(b.id));
  const take = (from: BoatDef[]) => from[Math.floor(roll() * from.length)];
  const first = take(known.filter((b) => canPay(b.cost, h.hearts))) ?? take(fresh.length ? fresh : known);
  const rest = (list: BoatDef[]) => list.filter((b) => b !== first);
  const second = take(rest(fresh)) ?? take(rest(known));
  // Travel Brochures: a fourth boat to choose from (Pass 20).
  const fourth = (list: BoatDef[]) => take(rest(list).filter((b) => b !== second));
  const ids = [BOATS[0], first, second, extra ? (fourth(fresh) ?? fourth(known)) : undefined].filter(Boolean).map((b) => b!.id);
  // The boat your season is about always asks to come (Pass 19).
  if (wanted && !ids.includes(wanted)) ids.splice(Math.min(2, ids.length), 1, wanted);
  return ids;
}

// ---------- neighbours ----------

export type Mood = 'easy' | 'calm' | 'lively' | 'private';
export const MOOD_OF: Record<GuestType, Mood> = { backpacker: 'easy', couple: 'calm', wellness: 'calm', business: 'calm', family: 'lively', party: 'lively', vip: 'private' };
export const MOOD_WORDS: Record<Mood, string> = { easy: 'Easygoing', calm: 'Calm', lively: 'Lively', private: 'Private' };

export const NEIGHBOUR_SAME = 8;
export const NEIGHBOUR_ALIKE = 4;
export const NEIGHBOUR_CLASH = -12;

/** How two parties next door to each other get on: the same either way round. */
export function getOn(a: GuestType, b: GuestType): number {
  const [x, y] = [MOOD_OF[a], MOOD_OF[b]];
  if (x === 'private' || y === 'private') return NEIGHBOUR_CLASH;
  if (a === b) return NEIGHBOUR_SAME;
  if (x === 'easy' || y === 'easy') return 0;
  return x === y ? NEIGHBOUR_ALIKE : NEIGHBOUR_CLASH;
}
