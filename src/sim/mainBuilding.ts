/**
 * The Main Building (Pass 8): a big, customisable building for larger islands. You draw its
 * outer walls on the map (a rectangle), then lay out each floor on a grid:
 *
 *  - Ground floor: a reception desk (it works as a Front Desk), restrooms, and a buffet made
 *    of tables, food, drinks and dessert stations.
 *  - Upper floors: hotel rooms, two tiles each.
 *
 * Every function becomes a hidden "wing" (a component building the simulation already knows:
 * a room building, a front desk, a venue), so guests book its rooms and eat at its buffet like
 * anywhere else. This module holds the pure rules: cells, costs and what a layout adds up to.
 */

export type Cell = '' | 'desk' | 'wc' | 'table' | 'food' | 'drink' | 'dessert' | 'room';

export interface Interior {
  /** floors[f][y * w + x]; floor 0 is the ground floor. */
  floors: Cell[][];
}

export const MAIN_MIN = 3;
export const MAIN_MAX_W = 8;
export const MAIN_MAX_H = 6;
export const MAIN_MAX_FLOORS = 4;
/** Islands at least this many tiles across have room for a Main Building. */
export const MAIN_ISLAND_SIZE = 60;

/** Cost of the walls: per tile of the footprint, and per tile for each floor above. */
export const SHELL_TILE = 150;
export const FLOOR_TILE = 100;
/** Each cell's fit-out. */
export const CELL_COST: Record<Exclude<Cell, ''>, number> = { desk: 600, wc: 250, table: 150, food: 400, drink: 300, dessert: 300, room: 400 };
/** Taking things out gives back this share. */
export const REFUND = 0.5;

export interface CellDef {
  name: string;
  icon: string;
  /** Which floors it may go on. */
  ground: boolean;
  upper: boolean;
  hint: string;
}

export const CELLS: Record<Exclude<Cell, ''>, CellDef> = {
  desk: { name: 'Reception', icon: '🛎️', ground: true, upper: false, hint: 'Two tiles make a reception desk: it checks guests in for you' },
  wc: { name: 'Restrooms', icon: '🚻', ground: true, upper: false, hint: 'Free to use; each tile serves two guests at a time' },
  table: { name: 'Table', icon: '🍽️', ground: true, upper: false, hint: 'Buffet seating: four guests a table' },
  food: { name: 'Food station', icon: '🍲', ground: true, upper: false, hint: 'The buffet needs at least one' },
  drink: { name: 'Drinks station', icon: '🥤', ground: true, upper: false, hint: 'More variety: a better buffet' },
  dessert: { name: 'Dessert station', icon: '🍰', ground: true, upper: false, hint: 'More variety: a better buffet' },
  room: { name: 'Hotel room', icon: '🛏️', ground: false, upper: true, hint: 'Two tiles make a room' },
};

/** The door (front middle of the ground floor) and the stairs (back corner, every floor). */
export function isReserved(w: number, h: number, floor: number, i: number): 'door' | 'stairs' | null {
  if (i === 0) return 'stairs';
  if (floor === 0 && i === (h - 1) * w + Math.floor(w / 2)) return 'door';
  return null;
}

export function emptyInterior(w: number, h: number): Interior {
  return { floors: [Array.from({ length: w * h }, () => '' as Cell)] };
}

export interface MainSummary {
  rooms: number;
  /** Floors in use (the building's height): 1 + the highest floor with a room. */
  floors: number;
  reception: boolean;
  wc: number;
  tables: number;
  food: number;
  drink: number;
  dessert: number;
  /** The buffet works with at least one table and one food station. */
  buffet: boolean;
  seats: number;
  /** 0–2: drinks and desserts on top of food. */
  variety: number;
}

export function summarise(int: Interior): MainSummary {
  const count = (f: number | null, c: Cell) => int.floors.reduce((s, fl, i) => s + (f === null || f === i ? fl.filter((x) => x === c).length : 0), 0);
  let top = 0;
  int.floors.forEach((fl, i) => {
    if (i > 0 && fl.some((c) => c === 'room')) top = i;
  });
  const roomCells = int.floors.slice(1).reduce((s, fl) => s + Math.floor(fl.filter((c) => c === 'room').length / 2), 0);
  const tables = count(0, 'table');
  const food = count(0, 'food');
  const drink = count(0, 'drink');
  const dessert = count(0, 'dessert');
  const buffet = tables > 0 && food > 0;
  return {
    rooms: roomCells,
    floors: top + 1,
    reception: count(0, 'desk') >= 2,
    wc: count(0, 'wc'),
    tables,
    food,
    drink,
    dessert,
    buffet,
    seats: buffet ? tables * 4 : 0,
    variety: (drink > 0 ? 1 : 0) + (dessert > 0 ? 1 : 0),
  };
}

/** What the walls and the fit-out are worth (what you've spent on them). */
export function mainValue(w: number, h: number, int: Interior): number {
  const s = summarise(int);
  let v = w * h * SHELL_TILE + (s.floors - 1) * w * h * FLOOR_TILE;
  for (const fl of int.floors) for (const c of fl) if (c) v += CELL_COST[c];
  return v;
}

/** Check a layout: the right cells on the right floors, the door and stairs left clear. */
export function validInterior(w: number, h: number, int: Interior): { ok: true } | { ok: false; reason: string } {
  if (int.floors.length < 1 || int.floors.length > MAIN_MAX_FLOORS) return { ok: false, reason: `Up to ${MAIN_MAX_FLOORS} floors` };
  for (let f = 0; f < int.floors.length; f++) {
    const fl = int.floors[f];
    if (fl.length !== w * h) return { ok: false, reason: 'That plan doesn’t fit the walls' };
    for (let i = 0; i < fl.length; i++) {
      const c = fl[i];
      if (!c) continue;
      if (isReserved(w, h, f, i)) return { ok: false, reason: 'Keep the door and the stairs clear' };
      const d = CELLS[c];
      if (!d) return { ok: false, reason: 'Unknown fit-out' };
      if (f === 0 && !d.ground) return { ok: false, reason: `${d.name}s go upstairs` };
      if (f > 0 && !d.upper) return { ok: false, reason: `The ${d.name.toLowerCase()} goes on the ground floor` };
    }
  }
  return { ok: true };
}

/** A copy of the plan with some cells set (floors are added as needed). */
export function paint(int: Interior, w: number, h: number, floor: number, cells: number[], c: Cell): Interior {
  const out: Interior = { floors: int.floors.map((f) => [...f]) };
  while (out.floors.length <= floor) out.floors.push(Array.from({ length: w * h }, () => '' as Cell));
  for (const i of cells) if (!isReserved(w, h, floor, i)) out.floors[floor][i] = c;
  // Drop empty floors from the top.
  while (out.floors.length > 1 && out.floors[out.floors.length - 1].every((x) => !x)) out.floors.pop();
  return out;
}

/** Cost of going from one plan to another: positive to pay, negative for a (half) refund. */
export function editCost(w: number, h: number, from: Interior, to: Interior): number {
  const d = mainValue(w, h, to) - mainValue(w, h, from);
  return d >= 0 ? d : Math.round(d * REFUND);
}
