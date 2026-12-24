import { BUILDINGS, type BuildingKind } from './buildings';
import type { Rect } from './geometry';
import type { AppealMap } from './ratings';
import type { Building, World } from './world';

/**
 * Good spots (Pass 9). Now that buildings go anywhere, where they go matters: views, quiet,
 * scenery and good neighbours earn a spot up to three stars, shown while you place a building.
 *
 * A star is worth 10% on a room's price (from guests who can afford it) and a better match;
 * at a venue, happier guests and more of them.
 */
export interface SpotNote {
  ok: boolean;
  text: string;
}
export interface Spot {
  stars: 0 | 1 | 2 | 3;
  notes: SpotNote[];
}

export interface Combo {
  name: string;
  a: BuildingKind;
  b: BuildingKind;
}

/** Pairs that bring out the best in each other when they stand close together. */
export const COMBOS: Combo[] = [
  { name: 'Poolside drinks', a: 'pool', b: 'beachBar' },
  { name: 'Swim and a bite', a: 'pool', b: 'snackBar' },
  { name: 'Family fun', a: 'pool', b: 'kidsClub' },
  { name: 'Movie snacks', a: 'movieTheater', b: 'snackBar' },
  { name: 'Mind and body', a: 'spa', b: 'gym' },
  { name: 'Inner peace', a: 'spa', b: 'yogaDeck' },
  { name: 'Evening out', a: 'boutique', b: 'fineDining' },
  { name: 'Party strip', a: 'nightclub', b: 'beachBar' },
  { name: 'First souvenirs', a: 'giftShop', b: 'welcomeCenter' },
  { name: 'Power lunch', a: 'conferenceHall', b: 'fineDining' },
  { name: 'Food street', a: 'italianRestaurant', b: 'asianRestaurant' },
  { name: 'Catch of the day', a: 'seafoodRestaurant', b: 'marina' },
  { name: 'Sea and tales', a: 'diveShop', b: 'beachBar' },
];
/** Tiles between two buildings (centre to centre, less their halves) for a combo. */
const COMBO_REACH = 5;
const NOISE_REACH = 3;
const VIEW_REACH = 5;

const gap = (a: Rect, b: Rect) => Math.max(0, Math.hypot(a.x - b.x, a.y - b.y) - (Math.min(a.w, a.h) + Math.min(b.w, b.h)) / 2);

function seaNear(w: World, r: Rect): boolean {
  for (let k = 0; k < 16; k++) {
    const t = (k / 16) * Math.PI * 2;
    for (let d = 1; d <= VIEW_REACH + Math.min(r.w, r.h) / 2; d++) if (!w.isGround(Math.floor(r.x + Math.cos(t) * d), Math.floor(r.y + Math.sin(t) * d))) return true;
  }
  return false;
}

/** Judge a spot for a building of this kind. `self`: a building already there, left out of its own neighbours. */
export function spotOf(w: World, appeal: AppealMap, kind: BuildingKind, r: Rect, self?: Building): Spot {
  const def = BUILDINGS[kind];
  const notes: SpotNote[] = [];
  if (def.decor || def.component) return { stars: 0, notes };
  const good = (text: string) => notes.push({ ok: true, text });
  const bad = (text: string) => notes.push({ ok: false, text });
  const tx = Math.floor(r.x);
  const ty = Math.floor(r.y);
  const others = w.buildings.filter((b) => b !== self && b.id !== self?.id && b.parentId === undefined).map((b) => ({ b, d: gap(r, w.rectOf(b)) }));
  const noisy = (b: Building) => !!BUILDINGS[b.kind].noisy || !!b.modules?.some((m) => m.kind === 'stage');
  const sea = seaNear(w, r);
  const pretty = appeal.at(tx, ty) >= 58;
  if (def.family === 'rooms') {
    if (sea) good('Sea view');
    if (w.heightAt(tx, ty) >= 1) good('Hilltop view');
    if (pretty) good('Lovely scenery');
    if (self?.modules?.some((m) => m.kind === 'garden')) good('Private garden');
    if (others.some((o) => o.d <= NOISE_REACH && noisy(o.b)) && !self?.modules?.some((m) => m.kind === 'garden')) bad('Noisy neighbour');
    else if (others.length > 2) good('Peace and quiet');
  } else {
    for (const c of COMBOS) {
      const mate = c.a === kind ? c.b : c.b === kind ? c.a : null;
      if (mate && others.some((o) => o.b.kind === mate && o.d <= COMBO_REACH)) good(c.name);
    }
    if (def.family === 'food' && sea) good('Sea view');
    if (pretty) good('Lovely scenery');
    if (others.filter((o) => BUILDINGS[o.b.kind].family === 'rooms' && o.d <= 9).length >= 3) good('Rooms close by');
    if (others.some((o) => o.b.kind === kind && o.d <= 6) && def.family !== 'services') bad(`Another ${def.name} next door`);
  }
  const n = notes.reduce((s, x) => s + (x.ok ? 1 : -1), 0);
  return { stars: Math.max(0, Math.min(3, n)) as Spot['stars'], notes };
}

export const starText = (s: Spot) => '★'.repeat(s.stars) + '☆'.repeat(3 - s.stars);
