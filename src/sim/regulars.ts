import type { GuestType } from './sim';

/**
 * Regulars (Pass 21): guests you hosted so well that you know them by name. They belong to the
 * player, not to one resort, so you can invite them anywhere. Each asks for one thing, always the
 * same, and gives something back that changes what you can do next.
 */

export type TraitId = 'writer' | 'friends' | 'spender' | 'captain' | 'foodie';

export interface Regular {
  id: number;
  name: string;
  type: GuestType;
  trait: TraitId;
  /** Stays so far, the first one included, and how many of them went as they asked. */
  visits: number;
  pleased: number;
}

export interface TraitDef {
  id: TraitId;
  icon: string;
  name: string;
  /** "Rosa asks for …" */
  ask: string;
  /** What you get if they have it and leave happy: "Gives …". */
  gift: string;
}

/** Most regulars you can know. */
export const REGULARS_MAX = 12;
/** Experience to invite one who didn't write to you first. */
export const INVITE_XP = 10;
/** How happy a guest you placed yourself must leave to become one (0–100). */
export const REGULAR_MOOD = 80;
export const WRITER_REVIEWS = 5;
export const FRIENDS = 3;
export const TIP = 400;
export const FOODIE_HEARTS = 3;

export const TRAITS: Record<TraitId, TraitDef> = {
  writer: { id: 'writer', icon: '✍️', name: 'Travel writer', ask: 'nobody next door who clashes', gift: `a review that counts ${WRITER_REVIEWS} times, good or bad` },
  friends: { id: 'friends', icon: '👋', name: 'Social butterfly', ask: 'their own kind next door', gift: `${FRIENDS} more of their kind next month` },
  spender: { id: 'spender', icon: '💎', name: 'Big spender', ask: 'a room one class nicer than usual', gift: `a tip of ${TIP} coins` },
  captain: { id: 'captain', icon: '⚓', name: 'Sea captain', ask: 'a room in a nice spot', gift: 'a special boat for no hearts' },
  foodie: { id: 'foodie', icon: '🍽️', name: 'Food lover', ask: 'a Buffet close by', gift: `${FOODIE_HEARTS} hearts of their kind` },
};
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];

const NAMES = [
  'Rosa', 'Kofi', 'Mei', 'Tomás', 'Ingrid', 'Ravi', 'Amara', 'Luca', 'Yuki', 'Nadia', 'Oskar', 'Leila', 'Bruno', 'Aroha', 'Pavel', 'Zuri', 'Hugo', 'Sana', 'Mateo', 'Freya', 'Idris', 'Clara', 'Jun', 'Vera',
];
const FAMILIES = ['The Morenos', 'The Okafors', 'The Lindgrens', 'The Tanakas', 'The Kapoors', 'The Rossis', 'The Novaks', 'The Haddads', 'The Silvas', 'The Murphys', 'The Kealohas', 'The Dubois'];

/** Someone new for the album: a name nobody has yet, and a trait you know least of. */
export function meetRegular(known: Regular[], type: GuestType, roll: () => number): Regular {
  const pick = <T>(list: T[]): T => list[Math.floor(roll() * list.length)];
  const count = (t: TraitId) => known.filter((r) => r.trait === t).length;
  const least = Math.min(...TRAIT_IDS.map(count));
  const pool = type === 'family' ? FAMILIES : NAMES;
  return {
    id: known.reduce((n, r) => Math.max(n, r.id), 0) + 1,
    name: pick(pool.filter((n) => !known.some((r) => r.name === n))),
    type,
    trait: pick(TRAIT_IDS.filter((t) => count(t) === least)),
    visits: 1,
    pleased: 0,
  };
}
