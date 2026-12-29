import { BOATS, HEART_MATCH, boatKnown, type BoatDef, type Hearts } from './boats';
import { BUILDINGS, RATING_NAMES, RATING_CATEGORIES, type BuildingKind, type RatingCategory } from './buildings';
import { monthName } from './calendar';
import type { Wish } from './match';
import { VENUES } from './needs';
import { Rng } from './rng';
import { MEDALS, type MedalTier } from './scenario';
import { type Guest, type GuestType, type Sim } from './sim';

/**
 * Seasons (Pass 19): three months with one goal you choose yourself, a review at the end and a good
 * moment to stop. The three goals on offer pull different ways: please a boat, look after people, or
 * improve the resort. Missing one costs nothing, and it can be tried again.
 */
export const SEASON_MONTHS = 3;
/** Experience for the second star, on top of the goal's own. */
export const MORE_XP = 5;

export type GoalKind = 'boat' | 'hearts' | 'heartsOf' | 'great' | 'street' | 'patient' | 'open' | 'rating' | 'category' | 'regular';

export interface SeasonGoal {
  /** The same goal has the same id, so a missed one can come back. */
  id: string;
  kind: GoalKind;
  icon: string;
  name: string;
  /** What to do, in one short line. */
  ask: string;
  target: number;
  /** The second star, for whoever gets there early. */
  more: number;
  moreAsk: string;
  xp: number;
  boat?: string;
  guest?: GuestType;
  building?: BuildingKind;
  category?: RatingCategory;
  /** The mission's next medal asks for this too. */
  helps?: MedalTier;
  /** Missed last season. */
  again?: boolean;
}

/** What happened so far, for the goal and the review. */
export interface SeasonTally {
  hosted: number;
  great: number;
  hearts: Hearts;
  /** Boats whose promise was kept. */
  kept: string[];
  /** Months in which nobody gave up waiting. */
  patient: number;
  /** Most guests of one kind next door to each other at one time. */
  street: Partial<Record<GuestType, number>>;
  sold: Partial<Record<BuildingKind, number>>;
  profit: number;
  ratingFrom: number;
  /** Regulars who had what they asked for (Pass 21). */
  regulars?: number;
}

export interface PastSeason {
  number: number;
  start: number;
  icon: string;
  name: string;
  stars: 0 | 1 | 2;
}

export interface Season {
  number: number;
  /** Its first month. */
  start: number;
  goal: SeasonGoal | null;
  stars: 0 | 1 | 2;
  tally: SeasonTally;
  past: PastSeason[];
  /** The goals to choose from for the next one, and the month they were drawn in. */
  offers: SeasonGoal[];
  offersOn: number;
  dice: number;
}

export function freshTally(rating: number): SeasonTally {
  return { hosted: 0, great: 0, hearts: {}, kept: [], patient: 0, street: {}, sold: {}, profit: 0, ratingFrom: rating };
}
export function freshSeason(month: number, seed: number, rating = 2.5): Season {
  return { number: 1, start: month, goal: null, stars: 0, tally: freshTally(rating), past: [], offers: [], offersOn: 0, dice: seed };
}

/** The first months of a new player: something that happens by playing. */
export const FIRST_GOAL: SeasonGoal = heartsGoal(5);

export const lastMonth = (s: Season): number => s.start + SEASON_MONTHS - 1;
/** "January to March". */
export const seasonMonths = (start: number): string => `${monthName(start)} to ${monthName(start + SEASON_MONTHS - 1)}`;
export const monthsLeft = (s: Season, month: number): number => Math.max(0, lastMonth(s) - month + 1);

const sum = (h: Hearts): number => Object.values(h).reduce((a, b) => a + b, 0);
const lower = (s: string) => s.replace(/^(?!VIP)./, (c) => c.toLowerCase());
const PLURALS: Record<GuestType, string> = { backpacker: 'backpackers', couple: 'couples', family: 'families', wellness: 'wellness seekers', party: 'party groups', vip: 'VIPs', business: 'business guests' };

/** How far the goal is, in the goal's own measure. */
export function goalProgress(s: Season, sim: Sim): number {
  const g = s.goal;
  const t = s.tally;
  if (!g) return 0;
  switch (g.kind) {
    case 'boat': {
      const mine = t.kept.includes(g.boat!) ? 1 : 0;
      return mine && t.kept.length > 1 ? 2 : mine;
    }
    case 'hearts':
      return sum(t.hearts);
    case 'heartsOf':
      return t.hearts[g.guest!] ?? 0;
    case 'great':
      return t.great;
    case 'street':
      return t.street[g.guest!] ?? 0;
    case 'patient':
      return t.patient;
    case 'regular':
      return t.regulars ?? 0;
    case 'open':
      return t.sold[g.building!] ?? 0;
    case 'rating':
      return round1(sim.rating);
    case 'category':
      return round1(sim.categoryRating(g.category!));
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10;
export const isRating = (g: SeasonGoal) => g.kind === 'rating' || g.kind === 'category';

/** The biggest group of a kind who are all next door to one another, starting from one of them. */
export function groupAround(sim: Sim, g: Guest): number {
  const seen = new Set<number>([g.id]);
  const todo = [g];
  while (todo.length) {
    const at = sim.world.building(todo.pop()!.roomId ?? -1);
    if (!at) continue;
    for (const o of sim.neighboursOf(at)) if (o.type === g.type && !seen.has(o.id)) seen.add(o.id) && todo.push(o);
  }
  return seen.size;
}

// ---------- the goals on offer ----------

function heartsGoal(n: number): SeasonGoal {
  return { id: 'hearts', kind: 'hearts', icon: '❤️', name: 'Win hearts', ask: `Win ${n} hearts from guests you place well yourself`, target: n, more: Math.ceil(n * 1.6), moreAsk: `Win ${Math.ceil(n * 1.6)} hearts`, xp: 10 };
}

/** What has to stand for a boat's wish to be possible. */
export const WISH_BUILDING: Partial<Record<Wish, BuildingKind>> = { snacks: 'snackBar', pool: 'pool', bar: 'beachBar', spa: 'spa', conference: 'conferenceHall' };
/** Of the parties of a kind who come, about how many can leave you a heart. */
const HEART_SHARE = 0.6;

function boatGoals(sim: Sim, beds: number): SeasonGoal[] {
  const h = sim.harbour.hearts;
  const canHave = (b: BoatDef): boolean => {
    const w = b.wish;
    const need = w?.kind === 'near' ? WISH_BUILDING[w.wish] : undefined;
    if (need && !sim.world.buildings.some((x) => x.kind === need) && !sim.isUnlocked(need)) return false;
    // The hearts still missing must be able to come in two months, so the boat fits in the third.
    const inReach = Object.entries(b.cost).every(([t, c]) => c - (h[t as GuestType] ?? 0) <= sim.expected(t as GuestType) * 2 * HEART_SHARE);
    return inReach && (w?.need ?? 0) <= beds + 6;
  };
  return BOATS.filter((b) => b.wish && boatKnown(b, sim.rating, (k) => sim.world.buildings.some((x) => x.kind === k)) && canHave(b)).map((b) => {
    const cost = sum(b.cost);
    return {
      id: `boat:${b.id}`,
      kind: 'boat',
      icon: b.icon,
      name: `Host the ${b.name}`,
      ask: `Book it and give its guests what they ask for`,
      target: 1,
      more: 2,
      moreAsk: 'Please another boat too',
      xp: cost >= 8 ? 20 : cost >= 4 ? 15 : 10,
      boat: b.id,
    };
  });
}

function peopleGoals(sim: Sim, beds: number): SeasonGoal[] {
  // A little better than your last three months, so it stays a goal.
  const t = sim.season.tally;
  const out: SeasonGoal[] = [heartsGoal(Math.max(5, Math.min(40, Math.round(sum(t.hearts) * 1.1 + 1))))];
  const great = Math.max(6, Math.min(50, Math.round(t.great * 1.1 + 1)));
  out.push({ id: 'great', kind: 'great', icon: '🔑', name: 'The perfect room', ask: `Give ${great} parties a great room yourself`, target: great, more: Math.round(great * 1.5), moreAsk: `Give ${Math.round(great * 1.5)} parties a great room`, xp: 10 });
  if (beds >= 4 && t.patient < 2) out.push({ id: 'patient', kind: 'patient', icon: '⏱️', name: 'No one left waiting', ask: 'Two months in which nobody gives up waiting', target: 2, more: 3, moreAsk: 'All three months', xp: 10 });
  if (sim.regulars.length) out.push({ id: 'regular', kind: 'regular', icon: '💌', name: 'An old friend', ask: 'Invite a regular, and give them what they ask for', target: 1, more: 2, moreAsk: 'Please a second one', xp: 15 });
  for (const type of ['backpacker', 'couple', 'family', 'party', 'wellness', 'business'] as GuestType[]) {
    const many = PLURALS[type];
    const month = sim.expected(type);
    const n = Math.min(10, Math.max(Math.floor(month * SEASON_MONTHS * 0.5), Math.round((t.hearts[type] ?? 0) * 1.1)));
    // Backpackers come anyway: no goal in that.
    if (n >= 3 && type !== 'backpacker') out.push({ id: `heartsOf:${type}`, kind: 'heartsOf', icon: '💛', name: `Friends of the ${many}`, ask: `Win ${n} hearts from ${many}`, target: n, more: n + 3, moreAsk: `Win ${n + 3} of them`, xp: 10, guest: type });
    const row = Math.min(7, Math.floor(month * 0.9));
    if (row >= 3 && beds > row)
      out.push({ id: `street:${type}`, kind: 'street', icon: '🏘️', name: `A corner for ${many}`, ask: `Have ${row} ${many} next door to each other`, target: row, more: row + 2, moreAsk: `Make it ${row + 2}`, xp: 15, guest: type });
  }
  return out;
}

function resortGoals(sim: Sim): SeasonGoal[] {
  const out: SeasonGoal[] = [];
  const medal = nextMedal(sim);
  const wanted = medal ? (sim.campaign?.def.medals[medal] ?? []) : [];
  const standing = new Set(sim.world.buildings.map((b) => b.kind));
  for (const k of Object.keys(VENUES) as BuildingKind[]) {
    const v = VENUES[k]!;
    if (!v.basePrice || v.only || BUILDINGS[k].component || standing.has(k) || !sim.isUnlocked(k)) continue;
    if (BUILDINGS[k].cost > sim.world.money + 1500) continue;
    const helps = wanted.some((g) => g.metric === 'building' && g.building === k);
    const sell = v.basePrice >= 40 ? 8 : 12;
    out.push({ id: `open:${k}`, kind: 'open', icon: '🏗️', name: `Open a ${BUILDINGS[k].name}`, ask: `Build one and serve ${sell} parties there`, target: sell, more: sell * 2, moreAsk: `Serve ${sell * 2} parties`, xp: 10, building: k, ...(helps ? { helps: medal! } : {}) });
  }
  if (sim.rating <= 4.4) {
    const to = round1(sim.rating + 0.2);
    out.push({ id: 'rating', kind: 'rating', icon: '⭐', name: 'Better known', ask: `Raise your rating to ★${to.toFixed(1)}`, target: to, more: round1(to + 0.1), moreAsk: `Reach ★${(to + 0.1).toFixed(1)}`, xp: 15, ...(wanted.some((g) => g.metric === 'rating') ? { helps: medal! } : {}) });
  }
  for (const c of RATING_CATEGORIES) {
    const now = sim.categoryRating(c);
    const helps = wanted.some((g) => g.metric === c && g.target > now);
    if (now > 4.3) continue;
    const to = round1(now + 0.2);
    out.push({ id: `category:${c}`, kind: 'category', icon: '📈', name: `Better ${lower(RATING_NAMES[c])}`, ask: `Raise ${RATING_NAMES[c]} to ★${to.toFixed(1)}`, target: to, more: round1(to + 0.2), moreAsk: `Reach ★${(to + 0.2).toFixed(1)}`, xp: 15, category: c, ...(helps ? { helps: medal! } : {}) });
  }
  return out;
}

/** The mission's next medal still to be won. */
export function nextMedal(sim: Sim): MedalTier | null {
  const c = sim.campaign;
  if (!c || c.state.finished) return null;
  return MEDALS.find((t) => c.state.medals[t] === undefined && !c.missed(t)) ?? null;
}

/** One goal of each sort. A missed one is offered again; the one just reached is not. */
export function drawGoals(sim: Sim, s: Season): SeasonGoal[] {
  const rng = new Rng(s.dice);
  const beds = sim.world.buildings.reduce((n, b) => n + (sim.isRoom(b) ? sim.capacity(b) : 0), 0);
  const last = s.goal;
  const pick = (list: SeasonGoal[], prefer: (g: SeasonGoal) => boolean = () => false): SeasonGoal | undefined => {
    const missed = last && !s.stars ? list.find((g) => g.id === last.id) : undefined;
    if (missed) return { ...missed, again: true };
    const fresh = list.filter((g) => g.id !== last?.id);
    const best = fresh.filter(prefer);
    const from = best.length ? best : fresh;
    return from[Math.floor(rng.next() * from.length)];
  };
  // Something bigger to look forward to, half the time: a boat you must save up for.
  const save = rng.next() < 0.5;
  const out = [
    pick(boatGoals(sim, beds), (g) => save && g.xp > 10),
    pick(peopleGoals(sim, beds)),
    pick(resortGoals(sim), (g) => !!g.helps),
  ].filter((g): g is SeasonGoal => !!g);
  // Nothing to please or improve: people always need looking after.
  for (const g of peopleGoals(sim, beds)) if (out.length < 3 && g.id !== last?.id && !out.some((o) => o.id === g.id)) out.push(g);
  s.dice = rng.state;
  return out;
}

export const GREAT = HEART_MATCH;
