import { BUILDINGS, type BuildingKind } from './buildings';
import type { Rect } from './geometry';
import { toMap } from './geometry';

/**
 * Modules: extra pieces you bolt onto a building you already have. Some go on the roof or the
 * front, others stand against a side wall and need the ground there to be free.
 */

export type ModuleKind =
  | 'balconies'
  | 'garden'
  | 'roofPool'
  | 'solar'
  | 'terrace'
  | 'stage'
  | 'cocktailBar'
  | 'waterSlide'
  | 'swimBar'
  | 'cabanas'
  | 'neonSign';

export type Side = 'right' | 'left' | 'back';
export const SIDES: Side[] = ['right', 'left', 'back'];

export interface Module {
  kind: ModuleKind;
  /** The wall it stands against (ground modules only). */
  side?: Side;
}

export interface ModuleDef {
  kind: ModuleKind;
  name: string;
  /** One short line: what it does. */
  blurb: string;
  cost: number;
  /** Added to the building's monthly upkeep. */
  upkeep: number;
  /** 'ground' modules need free land beside the building, this many tiles deep. */
  place: 'ground' | 'roof' | 'front';
  depth: number;
  fits: (kind: BuildingKind) => boolean;
  /** Research topic that unlocks it; none = always available. */
  topic?: string;
}

const family = (k: BuildingKind) => BUILDINGS[k].family;
const plain = (k: BuildingKind) => !BUILDINGS[k].component && !BUILDINGS[k].decor && !BUILDINGS[k].passive;
const isRoom = (k: BuildingKind) => family(k) === 'rooms' && plain(k) && k !== 'mainBuilding';
const isFood = (k: BuildingKind) => family(k) === 'food' && plain(k);
const ROOFED = new Set<BuildingKind>(['pool', 'marina', 'helipad', 'yogaDeck', 'excursionPier', 'kayakRental', 'waterVillas']);

export const MODULES: Record<ModuleKind, ModuleDef> = {
  balconies: { kind: 'balconies', name: 'Balconies', blurb: 'Guests like their room more', cost: 700, upkeep: 4, place: 'front', depth: 0, fits: isRoom },
  garden: { kind: 'garden', name: 'Private garden', blurb: 'A better spot, and it keeps noise out', cost: 500, upkeep: 6, place: 'ground', depth: 1, fits: isRoom },
  roofPool: { kind: 'roofPool', name: 'Rooftop pool', blurb: 'Guests have fun without leaving', cost: 3200, upkeep: 25, place: 'roof', depth: 0, fits: isRoom, topic: 'rooftops' },
  solar: {
    kind: 'solar',
    name: 'Solar panels',
    blurb: 'Upkeep down by a third',
    cost: 1200,
    upkeep: 0,
    place: 'roof',
    depth: 0,
    fits: (k) => plain(k) && !ROOFED.has(k) && k !== 'welcomeCenter',
    topic: 'solarPower',
  },
  terrace: { kind: 'terrace', name: 'Terrace', blurb: '6 more seats outside', cost: 900, upkeep: 8, place: 'ground', depth: 1.4, fits: isFood },
  stage: { kind: 'stage', name: 'Live music', blurb: 'Meals are fun too, but noisy', cost: 1400, upkeep: 20, place: 'ground', depth: 1.4, fits: isFood },
  cocktailBar: { kind: 'cocktailBar', name: 'Cocktail corner', blurb: 'Earns 20% more from each meal', cost: 1600, upkeep: 14, place: 'ground', depth: 1, fits: isFood },
  waterSlide: { kind: 'waterSlide', name: 'Water slide', blurb: 'Far more fun', cost: 2600, upkeep: 18, place: 'ground', depth: 1.6, fits: (k) => k === 'pool' },
  swimBar: { kind: 'swimBar', name: 'Swim-up bar', blurb: 'Swimmers buy drinks: the pool earns', cost: 1800, upkeep: 16, place: 'ground', depth: 1, fits: (k) => k === 'pool' },
  cabanas: { kind: 'cabanas', name: 'Cabanas', blurb: '6 more guests at once', cost: 1100, upkeep: 8, place: 'ground', depth: 1.4, fits: (k) => k === 'pool' || k === 'spa' || k === 'beachClub' },
  neonSign: {
    kind: 'neonSign',
    name: 'Neon sign',
    blurb: 'Pulls in more guests',
    cost: 800,
    upkeep: 6,
    place: 'front',
    depth: 0,
    fits: (k) => plain(k) && (family(k) === 'food' || ['giftShop', 'boutique', 'nightclub', 'movieTheater', 'gym', 'kidsClub'].includes(k)),
  },
};
export const MODULE_KINDS = Object.keys(MODULES) as ModuleKind[];

/** The most modules one building can carry. */
export const MAX_MODULES = 4;

/** Which modules a building could ever carry. */
export function modulesFor(kind: BuildingKind): ModuleDef[] {
  return MODULE_KINDS.map((k) => MODULES[k]).filter((m) => m.fits(kind));
}

/** The ground a module covers when it stands against a side of `base`; null for roofs and fronts. */
export function moduleRect(base: Rect, m: Module): Rect | null {
  const d = MODULES[m.kind].depth;
  if (!d || !m.side) return null;
  if (m.side === 'back') return { ...toMap(base, 0, -(base.h + d) / 2), w: Math.min(base.w, 4), h: d, a: base.a };
  const x = ((base.w + d) / 2) * (m.side === 'right' ? 1 : -1);
  return { ...toMap(base, x, 0), w: d, h: Math.min(base.h, 4), a: base.a };
}

export function hasModule(b: { modules?: Module[] }, kind: ModuleKind): boolean {
  return !!b.modules?.some((m) => m.kind === kind);
}
