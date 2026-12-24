import type { BuildingKind } from './buildings';
import { MONTHS_PER_YEAR } from './calendar';

/**
 * Weather (Pass 9): each month has one spell of rain, storm or heat, or none. It is worked out
 * from the resort's seed, so the forecast is always right and saves need to keep nothing.
 */
export type Sky = 'sun' | 'cloud' | 'rain' | 'storm' | 'heat';

export const SKY_NAMES: Record<Sky, string> = { sun: 'Sunny', cloud: 'Cloudy', rain: 'Rain', storm: 'Storm', heat: 'Heatwave' };
/** One short line each: what it means for the resort. */
export const SKY_TIPS: Record<Sky, string> = {
  sun: 'Everyone is out and about',
  cloud: 'A mild, quiet month',
  rain: 'Guests head indoors: spa, shops, cinema, restaurants',
  storm: 'Guests shelter indoors, and buildings take damage',
  heat: 'Pools, bars and the beach fill up',
};

export interface Spell {
  sky: Sky;
  /** Schedule minutes it starts and ends. */
  from: number;
  to: number;
}

function dice(seed: number, month: number, salt: number): number {
  let h = Math.imul(seed ^ (month * 374761393 + salt * 668265263), 1274126177);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** The weather of a month. The first two are always fine; June to November is the wet season. */
export function spellOf(seed: number, month: number, stormy = false): Spell {
  if (month <= 2) return { sky: 'sun', from: 0, to: 0 };
  const m = (month - 1) % MONTHS_PER_YEAR;
  const wet = m >= 5 && m <= 10;
  const peak = m === 8 || m === 9;
  const odds: Array<[Sky, number]> = [
    ['storm', stormy ? 0.36 : peak ? 0.24 : wet ? 0.1 : 0],
    ['rain', wet ? 0.26 : 0.14],
    ['heat', wet ? 0.18 : 0.14],
    ['cloud', 0.14],
  ];
  let r = dice(seed, month, 1);
  for (const [sky, p] of odds) {
    if (r < p) {
      if (sky === 'cloud') return { sky, from: 0, to: 24 * 60 };
      const from = Math.round(9 * 60 + dice(seed, month, 2) * 4 * 60);
      const long = sky === 'heat' ? 9 : 4 + dice(seed, month, 3) * 4;
      return { sky, from, to: Math.round(from + long * 60) };
    }
    r -= p;
  }
  return { sky: 'sun', from: 0, to: 0 };
}

/** The sky at a time of the month. Clouds gather before rain and storms. */
export function skyAt(spell: Spell, minutes: number): Sky {
  if (minutes >= spell.from && minutes < spell.to) return spell.sky;
  if ((spell.sky === 'rain' || spell.sky === 'storm') && minutes >= spell.from - 60 && minutes < spell.to + 40) return 'cloud';
  return 'sun';
}

const OUTSIDE = new Set<BuildingKind>(['pool', 'beachBar', 'beachFoodPost', 'beachClub', 'marina', 'diveShop']);

/** How much more or less guests want a place in this weather. */
export function skyPull(sky: Sky, kind: BuildingKind | 'beach' | 'stroll', sheltered = false): number {
  const outside = kind === 'beach' || kind === 'stroll' || OUTSIDE.has(kind);
  if (sky === 'rain') return outside ? (sheltered ? 0.7 : 0.35) : 1.3;
  if (sky === 'storm') return outside ? (sheltered ? 0.4 : 0.12) : 1.3;
  if (sky === 'heat') return kind === 'stroll' ? 0.6 : outside ? 1.5 : kind === 'gym' ? 0.6 : 1;
  return 1;
}
