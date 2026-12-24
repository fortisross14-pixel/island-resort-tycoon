import { BUILDINGS, type BuildingKind } from './buildings';
import { WISHES, WISH_MET, WISH_UNMET, sumNotes, verdictOf, wishMet, type MatchNote, type Verdict, type Wish } from './match';
import { hasModule } from './modules';
import { GUEST_TYPES, type GuestType, type Sim } from './sim';
import { conditionOf, type Building } from './world';

/**
 * Who a room suits, and why (Pass 11). The same sums as a real check-in, done for a typical
 * party of each kind, so what the game tells you is exactly what it scores.
 */

export const TYPES = Object.keys(GUEST_TYPES) as GuestType[];
export const PLURAL: Record<GuestType, string> = {
  backpacker: 'Backpackers', couple: 'Couples', family: 'Families', wellness: 'Wellness seekers', party: 'Party groups', vip: 'VIPs', business: 'Business guests',
};

export interface TypeFit {
  type: GuestType;
  /** Expected match for a typical party of this kind. */
  score: number;
  verdict: Verdict;
  /** What counts for all of them: class, price, the room's own comforts. */
  notes: MatchNote[];
  /** Things this kind may ask for, near the room or not. */
  met: Wish[];
  missing: Wish[];
}

const middle = ([a, b]: [number, number]) => (a + b) / 2;

export function typeFit(sim: Sim, room: Building, type: GuestType): TypeFit {
  const d = GUEST_TYPES[type];
  const { notes } = sim.match({ tier: d.tier, wishes: [], budget: middle(d.budget) }, room);
  const met = d.wishPool.filter((w) => wishMet(sim.paths, sim.world, room, w));
  const missing = d.wishPool.filter((w) => !met.includes(w));
  // Parties ask for one or two things from their kind's list: count the average.
  const wishes = (middle(d.wishCount) * (met.length * WISH_MET + missing.length * WISH_UNMET)) / d.wishPool.length;
  const score = Math.round(sumNotes([...notes, { ok: true, text: '', points: wishes }]));
  return { type, score, verdict: verdictOf(score), notes, met, missing };
}

/** Every kind of guest, best fit first. */
export function fitsOf(sim: Sim, room: Building): TypeFit[] {
  // Between equals, the guests this class is meant for come first: they pay the most for it.
  const tier = sim.roomTier(room);
  const off = (t: GuestType) => Math.abs(GUEST_TYPES[t].tier - tier);
  return TYPES.map((t) => typeFit(sim, room, t)).sort((a, b) => off(a.type) - off(b.type) || b.score - a.score);
}

export interface Tip {
  text: string;
  /** Points it would add to the match, when it can be counted. */
  points?: number;
  who?: GuestType[];
}

/** The few things that would most improve this room for the guests it's meant for. */
export function tipsFor(sim: Sim, room: Building, most = 3): Tip[] {
  const tier = sim.roomTier(room);
  const target = TYPES.filter((t) => GUEST_TYPES[t].tier === tier);
  const outside = room.parentId === undefined;
  const tips: Array<Tip & { weight: number }> = [];
  const add = (text: string, points: number | undefined, who?: GuestType[]) => tips.push({ text, points, who, weight: (points ?? 12) * (who ? 0.5 + who.length / 2 : 1) });
  if (sim.needsElevator(room)) add('Add an elevator', 15);
  if (conditionOf(room) < 70) add('Repair it: worn rooms get bad reviews', undefined);
  const rate = sim.roomRate(room);
  const dear = target.filter((t) => middle(GUEST_TYPES[t].budget) < rate);
  if (dear.length) add('Lower the price', 15, dear);
  const lacking = new Map<Wish, GuestType[]>();
  for (const t of target)
    for (const w of GUEST_TYPES[t].wishPool) if (w !== 'shortWalk' && !wishMet(sim.paths, sim.world, room, w)) lacking.set(w, [...(lacking.get(w) ?? []), t]);
  for (const [w, who] of lacking) {
    const text = w === 'quiet' ? (sim.world.canAddModule(room.id, 'garden').ok && outside ? 'Add a Private garden to keep noise out' : 'Keep it away from noisy buildings') : `Build a ${WISHES[w].label.replace(' nearby', '')} nearby`;
    add(text, WISH_MET - WISH_UNMET, who);
  }
  if (outside && !BUILDINGS[room.kind].component && !hasModule(room, 'balconies') && sim.world.canAddModule(room.id, 'balconies').ok) add('Add Balconies', 8);
  if (!sim.upgraded('betterBeds')) add('Research Better Beds', 5);
  return tips.sort((a, b) => b.weight - a.weight).slice(0, most).map(({ text, points, who }) => ({ text, points, who }));
}

/** The kinds a class of room is meant for, before anything is built around it. */
export function meantFor(kind: BuildingKind): GuestType[] {
  return TYPES.filter((t) => GUEST_TYPES[t].tier === BUILDINGS[kind].quality);
}
