/**
 * The Main Building (Pass 8): a big, customisable building for larger islands. You draw its
 * walls on the map (up to 10×10 tiles), then furnish each floor in a 3D editor:
 *
 *  - Modules: a Hotel Room (3×2), Guest Services (3×2, the reception) and Restrooms (2×2).
 *  - The buffet: lay buffet floor, as many tiles as you like, then put furniture on it: food,
 *    drinks and dessert stations (the more stations, and the more kinds, the better the buffet)
 *    and tables with four chairs.
 *  - Upper floors take hotel rooms and restrooms.
 *
 * Every function becomes a hidden "wing" (a component building the simulation already knows:
 * rooms, a front desk, venues), so guests book its rooms and eat at its buffet like anywhere
 * else. This module holds the pure rules: pieces, footprints, costs and what a plan adds up to.
 */

export type ModuleKind = 'room' | 'service' | 'wc';
export type FurnitureKind = 'food' | 'drink' | 'dessert' | 'table';
export type PieceKind = ModuleKind | FurnitureKind;

export interface Piece {
  kind: PieceKind;
  floor: number;
  /** Top-left cell, and a quarter turn (modules only). */
  x: number;
  y: number;
  rot: 0 | 1;
}

export interface Interior {
  /** Buffet floor cells on the ground floor (y * w + x). */
  buffet: number[];
  pieces: Piece[];
}

export const MAIN_MIN = 4;
export const MAIN_MAX_W = 10;
export const MAIN_MAX_H = 10;
export const MAIN_MAX_FLOORS = 4;
/** Islands at least this many tiles across have room for a Main Building. */
export const MAIN_ISLAND_SIZE = 60;

/** Cost of the walls: per tile of the footprint, and per tile for each floor above. */
export const SHELL_TILE = 150;
export const FLOOR_TILE = 100;
export const BUFFET_TILE = 60;
/** Taking things out gives back this share. */
export const REFUND = 0.5;

export interface PieceDef {
  name: string;
  icon: string;
  w: number;
  h: number;
  cost: number;
  /** Modules stand on plain floor; furniture on the buffet floor. */
  module: boolean;
  /** Allowed upstairs. */
  upper: boolean;
  hint: string;
}

export const PIECES: Record<PieceKind, PieceDef> = {
  room: { name: 'Hotel Room', icon: '🛏️', w: 3, h: 2, cost: 700, module: true, upper: true, hint: 'A simple room for one party (Budget, the Basic Rooms rate)' },
  service: { name: 'Guest Services', icon: '🛎️', w: 3, h: 2, cost: 1800, module: true, upper: false, hint: 'The reception: checks guests in for you' },
  wc: { name: 'Restrooms', icon: '🚻', w: 2, h: 2, cost: 600, module: true, upper: true, hint: 'Free to use; four guests at a time' },
  food: { name: 'Food Station', icon: '🍲', w: 1, h: 1, cost: 450, module: false, upper: false, hint: 'The buffet needs at least one' },
  drink: { name: 'Drinks Station', icon: '🥤', w: 1, h: 1, cost: 350, module: false, upper: false, hint: 'More stations, a better buffet' },
  dessert: { name: 'Dessert Station', icon: '🍰', w: 1, h: 1, cost: 350, module: false, upper: false, hint: 'More stations, a better buffet' },
  table: { name: 'Table', icon: '🍽️', w: 1, h: 1, cost: 250, module: false, upper: false, hint: 'Four chairs: four seats at the buffet' },
};

export function pieceSize(p: { kind: PieceKind; rot: 0 | 1 }): { w: number; h: number } {
  const d = PIECES[p.kind];
  return p.rot ? { w: d.h, h: d.w } : { w: d.w, h: d.h };
}

export function pieceCells(p: Piece, w: number): number[] {
  const s = pieceSize(p);
  const out: number[] = [];
  for (let dy = 0; dy < s.h; dy++) for (let dx = 0; dx < s.w; dx++) out.push((p.y + dy) * w + p.x + dx);
  return out;
}

/** The door (front middle of the ground floor) and the stairs (back-left corner, every floor). */
export function reservedCell(w: number, h: number, floor: number, i: number): 'door' | 'stairs' | null {
  if (i === 0) return 'stairs';
  if (floor === 0 && i === (h - 1) * w + Math.floor(w / 2)) return 'door';
  return null;
}

export function emptyInterior(): Interior {
  return { buffet: [], pieces: [] };
}

/** An old or broken plan (from before the 3D editor) starts empty. */
export function normaliseInterior(int: unknown): Interior {
  const i = int as Partial<Interior> | null;
  return i && Array.isArray(i.buffet) && Array.isArray(i.pieces) ? { buffet: [...i.buffet], pieces: i.pieces.map((p) => ({ ...p })) } : emptyInterior();
}

export interface MainSummary {
  rooms: number;
  /** Floors in use (the building's height): 1 + the highest floor with anything on it. */
  floors: number;
  reception: boolean;
  /** Restroom modules. */
  wc: number;
  tables: number;
  food: number;
  drink: number;
  dessert: number;
  buffetTiles: number;
  /** The buffet works with a table and a food station. */
  buffet: boolean;
  seats: number;
  /** Station count and kinds: 0 (nothing) to 5 (all three kinds and six or more stations). */
  quality: number;
}

export function summarise(int: Interior): MainSummary {
  const n = (k: PieceKind) => int.pieces.filter((p) => p.kind === k).length;
  const top = int.pieces.reduce((m, p) => Math.max(m, p.floor), 0);
  const food = n('food');
  const drink = n('drink');
  const dessert = n('dessert');
  const tables = n('table');
  const buffet = tables > 0 && food > 0;
  const kinds = (food > 0 ? 1 : 0) + (drink > 0 ? 1 : 0) + (dessert > 0 ? 1 : 0);
  const stations = food + drink + dessert;
  return {
    rooms: n('room'),
    floors: top + 1,
    reception: n('service') > 0,
    wc: n('wc'),
    tables,
    food,
    drink,
    dessert,
    buffetTiles: int.buffet.length,
    buffet,
    seats: buffet ? tables * 4 : 0,
    // Variety counts most (up to 3); every station past the first adds 0.4, up to 2 more.
    quality: buffet ? Math.round((kinds + Math.min(2, (stations - 1) * 0.4)) * 10) / 10 : 0,
  };
}

/** What the walls and the fit-out are worth (what you've spent on them). */
export function mainValue(w: number, h: number, int: Interior): number {
  const s = summarise(int);
  let v = w * h * SHELL_TILE + (s.floors - 1) * w * h * FLOOR_TILE + int.buffet.length * BUFFET_TILE;
  for (const p of int.pieces) v += PIECES[p.kind].cost;
  return v;
}

/** Why a piece can't go there, or null if it can. */
export function placeProblem(w: number, h: number, int: Interior, p: Piece, ignore?: Piece): string | null {
  const d = PIECES[p.kind];
  const s = pieceSize(p);
  if (p.floor < 0 || p.floor >= MAIN_MAX_FLOORS) return `Up to ${MAIN_MAX_FLOORS} floors`;
  if (p.floor > 0 && !d.upper) return `${d.name}s go on the ground floor`;
  if (p.x < 0 || p.y < 0 || p.x + s.w > w || p.y + s.h > h) return 'Doesn’t fit inside the walls';
  // A floor above needs something under it to stand on... the floor below must be in use.
  if (p.floor > 1 && !int.pieces.some((q) => q.floor === p.floor - 1)) return 'Furnish the floor below first';
  const cells = pieceCells(p, w);
  if (cells.some((i) => reservedCell(w, h, p.floor, i))) return 'Keep the door and the stairs clear';
  const buffet = new Set(int.buffet);
  for (const q of int.pieces) {
    if (q === ignore || q.floor !== p.floor) continue;
    const taken = new Set(pieceCells(q, w));
    if (cells.some((i) => taken.has(i))) return 'Something is already there';
  }
  if (d.module && p.floor === 0 && cells.some((i) => buffet.has(i))) return 'Not on the buffet floor';
  if (!d.module && !cells.every((i) => buffet.has(i))) return 'Furniture goes on the buffet floor';
  return null;
}

export function addPiece(int: Interior, p: Piece): Interior {
  return { buffet: [...int.buffet], pieces: [...int.pieces.map((q) => ({ ...q })), { ...p }] };
}

/** The piece covering a cell on a floor, if any. */
export function pieceAt(int: Interior, w: number, floor: number, i: number): Piece | undefined {
  return int.pieces.find((p) => p.floor === floor && pieceCells(p, w).includes(i));
}

export function removePiece(int: Interior, target: Piece): Interior {
  return { buffet: [...int.buffet], pieces: int.pieces.filter((q) => q !== target).map((q) => ({ ...q })) };
}

/** Lay (or take up) buffet floor; cells under modules or the door are skipped. */
export function paintBuffet(int: Interior, w: number, h: number, cells: number[], on: boolean): Interior {
  const set = new Set(int.buffet);
  const modules = new Set(int.pieces.filter((p) => p.floor === 0 && PIECES[p.kind].module).flatMap((p) => pieceCells(p, w)));
  const furniture = new Set(int.pieces.filter((p) => p.floor === 0 && !PIECES[p.kind].module).flatMap((p) => pieceCells(p, w)));
  for (const i of cells) {
    if (i < 0 || i >= w * h || reservedCell(w, h, 0, i)) continue;
    if (on && !modules.has(i)) set.add(i);
    // Taking up floor under furniture: the furniture has to go first.
    if (!on && !furniture.has(i)) set.delete(i);
  }
  return { buffet: [...set].sort((a, b) => a - b), pieces: int.pieces.map((q) => ({ ...q })) };
}

/** Check a whole plan (used before saving it). */
export function validInterior(w: number, h: number, int: Interior): { ok: true } | { ok: false; reason: string } {
  for (const i of int.buffet) if (i < 0 || i >= w * h || reservedCell(w, h, 0, i)) return { ok: false, reason: 'Keep the door and the stairs clear' };
  const rest: Interior = { buffet: int.buffet, pieces: [] };
  for (const p of [...int.pieces].sort((a, b) => a.floor - b.floor)) {
    const why = placeProblem(w, h, rest, p);
    if (why) return { ok: false, reason: why };
    rest.pieces.push(p);
  }
  return { ok: true };
}

/** Cost of going from one plan to another: positive to pay, negative for a (half) refund. */
export function editCost(w: number, h: number, from: Interior, to: Interior): number {
  const d = mainValue(w, h, to) - mainValue(w, h, from);
  return d >= 0 ? d : Math.round(d * REFUND);
}
