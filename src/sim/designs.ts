import type { BuildingKind } from './buildings';
import {
  CLASSES,
  DOOR_COST,
  ITEMS,
  WALL_COST,
  USES,
  cellEdges,
  classOf,
  cloneInterior,
  comfortOf,
  doorCells,
  drawRoom,
  edgeInfo,
  facing,
  reservedCell,
  roomAt,
  roomsOf,
  type Interior,
  type Item,
  type ItemKind,
  type Room,
} from './mainBuilding';
import { DEFAULT_PRICE, type PriceStep } from './needs';

/**
 * Room designs (Pass 13): you lay out a room once, give it a name and a price, and build it as
 * often as you like, in a building of its own or inside the Main Building. Changing a design
 * leaves the rooms already built as they are, one version behind, until you pay to update them.
 */

export type Turn = 0 | 1 | 2 | 3;

export interface RoomDesign {
  id: number;
  name: string;
  /** Tiles across and deep. The door is in the middle of the front. */
  w: number;
  h: number;
  items: Item[];
  /** Price step for a night, for every room of this design. */
  price: PriceStep;
  /** Goes up whenever the layout changes. */
  v: number;
}

/** What the player edits; a new one has no id yet. */
export type DesignDraft = Omit<RoomDesign, 'id' | 'v'> & { id?: number };

/** What a building remembers of the design it was built from. */
export interface Built {
  id: number;
  v: number;
  /** What its first floor cost, so an update charges (or gives back) the difference. */
  cost: number;
  comfort: number;
}

export const DESIGN_MIN = 2;
export const DESIGN_MAX = 5;
export const MAX_DESIGNS = 12;
export const NAME_MAX = 18;
/** New designs count up from here, past the four every resort starts with. */
export const DESIGN_IDS = 10;

/** A floor of a room building holds this many rooms (as in buildings.ts). */
const PER_FLOOR = 2;
/** Walls and roof, per tile of room. */
const TILE = 95;

/** The building a design goes up as, by its class (1 to 4). */
export const LODGES: BuildingKind[] = ['basicRooms', 'standardRooms', 'gardenBungalows', 'suites'];

export const designDoor = (w: number) => Math.floor(w / 2);

/** A design as a one-room floor plan, so the Main Building's furniture rules and pictures work on it. */
export function designInterior(d: Pick<RoomDesign, 'w' | 'h' | 'items'>): Interior {
  return { v: 2, stairs: -1, door: designDoor(d.w), floors: [{ walls: [], doors: [], use: USES.bedroom.ch.repeat(d.w * d.h), items: d.items.map((i) => ({ ...i })) }] };
}

export function designComfort(d: Pick<RoomDesign, 'items'>): number {
  // Daylight and neighbours depend on where it's built.
  return comfortOf({ items: d.items, windows: 0, noisy: false, passage: false }).reduce((n, p) => n + p.points, 0);
}

/** Class 1 to 4. */
export function designClass(d: Pick<RoomDesign, 'w' | 'h' | 'items'>): number {
  return classOf(d.w * d.h, designComfort(d), d.items.some((i) => i.kind === 'bath'));
}

export const lodgeOf = (d: Pick<RoomDesign, 'w' | 'h' | 'items'>): BuildingKind => LODGES[designClass(d) - 1];

/** A building with two of these rooms, before any extra floors. */
export function designCost(d: Pick<RoomDesign, 'w' | 'h' | 'items'>): number {
  return PER_FLOOR * (d.w * d.h * TILE + d.items.reduce((n, i) => n + ITEMS[i.kind].cost, 0));
}

/** About what one room costs inside the Main Building: furniture, a door and a wall (more if it stands in the open). */
export function roomCost(d: Pick<RoomDesign, 'w' | 'h' | 'items'>): number {
  return d.items.reduce((n, i) => n + ITEMS[i.kind].cost, 0) + DOOR_COST + d.w * WALL_COST;
}

/** What a building keeps of the design it goes up from. */
export const builtFrom = (d: RoomDesign): Built => ({ id: d.id, v: d.v, cost: designCost(d), comfort: designComfort(d) });

/** Match points for furnishing beyond what the class asks. */
export function extraPoints(cls: number, comfort: number): number {
  return Math.max(0, Math.min(10, 2 * (comfort - CLASSES[cls - 1].comfort)));
}

/** What the next class still needs, in words; empty at the top. */
export function nextClass(d: Pick<RoomDesign, 'w' | 'h' | 'items'>): { name: string; needs: string[] } | null {
  const next = CLASSES[designClass(d)];
  if (!next) return null;
  const comfort = designComfort(d);
  return {
    name: next.name,
    needs: [
      d.w * d.h < next.area ? `${next.area} tiles` : '',
      d.items.some((i) => i.kind === 'bath') ? '' : 'a Bathroom',
      comfort < next.comfort ? `${next.comfort - comfort} more comfort` : '',
    ].filter(Boolean),
  };
}

/** Same room, whatever its name and price. */
export function sameLayout(a: Pick<RoomDesign, 'w' | 'h' | 'items'>, b: Pick<RoomDesign, 'w' | 'h' | 'items'>): boolean {
  const key = (d: typeof a) => `${d.w}x${d.h}|${d.items.map((i) => `${i.kind},${i.x},${i.y},${i.rot}`).sort().join(';')}`;
  return key(a) === key(b);
}

/** Why a design can't be saved, or null. */
export function designProblem(d: DesignDraft): string | null {
  if (!d.name.trim()) return 'Give it a name';
  if ([d.w, d.h].some((n) => !Number.isInteger(n) || n < DESIGN_MIN || n > DESIGN_MAX)) return `Between ${DESIGN_MIN} and ${DESIGN_MAX} tiles a side`;
  if (!d.items.some((i) => i.kind === 'bed')) return 'Every room needs a bed';
  const taken = new Set([(d.h - 1) * d.w + designDoor(d.w)]);
  for (const i of d.items) {
    const c = i.y * d.w + i.x;
    if (i.x < 0 || i.y < 0 || i.x >= d.w || i.y >= d.h) return 'Something is outside the walls';
    if (taken.has(c)) return 'Keep the door clear';
    taken.add(c);
  }
  return null;
}

/** Change a design's size; furniture that no longer fits moves to a free tile, or goes. */
export function resizeDesign<T extends Pick<RoomDesign, 'w' | 'h' | 'items'>>(d: T, w: number, h: number): T {
  const door = (h - 1) * w + designDoor(w);
  const taken = new Set<number>([door]);
  const items: Item[] = [];
  const loose: Item[] = [];
  for (const i of d.items) {
    const c = i.y * w + i.x;
    if (i.x >= w || i.y >= h || taken.has(c)) loose.push(i);
    else {
      taken.add(c);
      items.push({ ...i });
    }
  }
  for (const i of loose) {
    const c = Array.from({ length: w * h }, (_, k) => k).find((k) => !taken.has(k));
    if (c === undefined) break;
    taken.add(c);
    items.push({ ...i, x: c % w, y: Math.floor(c / w) });
  }
  const out = { ...d, w, h, items };
  const plan = designInterior(out);
  for (const i of items) if (!d.items.some((o) => o.x === i.x && o.y === i.y && o.kind === i.kind)) i.rot = facing(plan, w, h, 0, i.x, i.y);
  return out;
}

/** Along the walls first, clear of the door. */
function spots(w: number, h: number): number[] {
  const mid = (c: number) => (c % w > 0 && c % w < w - 1 && c >= w && c < (h - 1) * w ? 1 : 0);
  return Array.from({ length: w * h }, (_, c) => c).filter((c) => c !== (h - 1) * w + designDoor(w)).sort((a, b) => mid(a) - mid(b) || a - b);
}

/** Add furniture until it has a class's comfort, as far as there's space and research; what's there stays. */
export function furnishDesign<T extends Pick<RoomDesign, 'w' | 'h' | 'items'>>(d: T, upTo: number, has: (kind: ItemKind) => boolean): T {
  const out = { ...d, items: d.items.map((i) => ({ ...i })) };
  const plan = designInterior(d);
  // One tile to walk on besides the door.
  const free = spots(d.w, d.h).filter((c) => !d.items.some((i) => i.y * d.w + i.x === c));
  const list: ItemKind[] = upTo === 1 ? ['bed', 'wardrobe', 'plant'] : ['bed', 'bath', 'wardrobe', 'desk', 'sofa', 'tv', 'minibar', 'jacuzzi', 'plant'];
  for (const kind of list) {
    if (free.length <= 1) break;
    if (out.items.some((i) => i.kind === kind) || !has(kind)) continue;
    if (upTo > 1 && kind !== 'bed' && kind !== 'bath' && designComfort(out) >= CLASSES[upTo - 1].comfort) break;
    const c = free.shift()!;
    const [x, y] = [c % d.w, Math.floor(c / d.w)];
    out.items.push({ kind, x, y, rot: facing(plan, d.w, d.h, 0, x, y) });
  }
  return out;
}

const START: Array<{ name: string; w: number; h: number; items: ItemKind[] }> = [
  { name: 'Basic', w: 2, h: 2, items: ['bed', 'wardrobe'] },
  { name: 'Comfort', w: 3, h: 2, items: ['bed', 'bath', 'wardrobe', 'desk'] },
  { name: 'Luxury', w: 3, h: 3, items: ['bed', 'bath', 'wardrobe', 'desk', 'sofa', 'tv', 'minibar'] },
  { name: 'Suite', w: 4, h: 3, items: ['bed', 'bath', 'wardrobe', 'desk', 'sofa', 'tv', 'minibar', 'jacuzzi', 'plant'] },
];

/** The designs every resort starts with, one for each class (ids 1 to 4). */
export function startingDesigns(prices: Record<number, PriceStep> = {}): RoomDesign[] {
  return START.map((s, k) => {
    const d: RoomDesign = { id: k + 1, name: s.name, w: s.w, h: s.h, items: [], price: prices[k + 1] ?? DEFAULT_PRICE, v: 1 };
    const at = spots(s.w, s.h);
    const plan = designInterior(d);
    d.items = s.items.map((kind, i) => {
      const [x, y] = [at[i] % s.w, Math.floor(at[i] / s.w)];
      return { kind, x, y, rot: facing(plan, s.w, s.h, 0, x, y) };
    });
    return d;
  });
}

/** One of the four every resort starts with, unchanged. */
export const isStarter = (d: Pick<RoomDesign, 'w' | 'h' | 'items'>): boolean => startingDesigns().some((s) => sameLayout(s, d));

// ---------- inside the Main Building ----------

/** A room of the Main Building that was built from a design. */
export interface Mark {
  /** The room's first cell. */
  c: number;
  d: number;
  v: number;
  /** Quarter turns from the way it was drawn. */
  r: Turn;
}

/** A point of a w × h room after r quarter turns clockwise. */
function turned(x: number, y: number, w: number, h: number, r: Turn): [number, number] {
  return r === 0 ? [x, y] : r === 1 ? [h - 1 - y, x] : r === 2 ? [w - 1 - x, h - 1 - y] : [y, w - 1 - x];
}
const turnedSize = (d: RoomDesign, r: Turn): [number, number] => (r % 2 ? [d.h, d.w] : [d.w, d.h]);

const placedItems = (d: RoomDesign, x0: number, y0: number, r: Turn): Item[] =>
  d.items.map((i) => {
    const [x, y] = turned(i.x, i.y, d.w, d.h, r);
    return { kind: i.kind, x: x0 + x, y: y0 + y, rot: ((i.rot + r) % 4) as Turn };
  });

type Stamp = { ok: true; int: Interior; cells: number[]; r: Turn } | { ok: false; reason: string; cells: number[] };

function stampAt(int: Interior, w: number, h: number, f: number, x0: number, y0: number, d: RoomDesign, r: Turn): Stamp {
  const [rw, rh] = turnedSize(d, r);
  const cells: number[] = [];
  for (let y = y0; y < y0 + rh; y++) for (let x = x0; x < x0 + rw; x++) cells.push(y * w + x);
  const bad = (reason: string): Stamp => ({ ok: false, reason, cells });
  if (x0 < 0 || y0 < 0 || x0 + rw > w || y0 + rh > h) return bad('Too big to fit here');
  const inside = new Set(cells);
  const was = int.floors[f];
  if (cells.some((c) => was.use[c] !== USES.hall.ch) || was.items.some((i) => inside.has(i.y * w + i.x))) return bad('Something is already there');
  const before = roomsOf(int, w, h).filter((x) => x.works).length;
  const out = drawRoom(int, w, h, f, x0, y0, x0 + rw - 1, y0 + rh - 1, 'bedroom');
  const fl = out.floors[f];
  if (cells.some((c) => reservedCell(out, w, h, f, c))) return bad('Move the stairs or the front door first');
  // Its own door, where the design has it.
  const [dx, dy] = turned(designDoor(d.w), d.h - 1, d.w, d.h, r);
  const edge = cellEdges(w, h, x0 + dx, y0 + dy)[(2 + r) % 4];
  const e = edgeInfo(w, h, edge);
  const own = (y0 + dy) * w + x0 + dx;
  const way = e.a === own ? e.b : e.a;
  if (way === null || fl.use[way] !== USES.hall.ch || fl.items.some((i) => i.y * w + i.x === way)) return bad('Its door needs a hallway: turn it or move it');
  fl.doors = fl.doors.filter((x) => {
    const k = edgeInfo(w, h, x);
    return !(k.a !== null && k.b !== null && inside.has(k.a) !== inside.has(k.b));
  });
  fl.doors.push(edge);
  fl.items.push(...placedItems(d, x0, y0, r));
  fl.marks = [...(fl.marks ?? []).filter((m) => !inside.has(m.c)), { c: cells[0], d: d.id, v: d.v, r }];
  const rooms = roomsOf(out, w, h);
  const room = roomAt(rooms, f, cells[0]);
  if (!room?.works) return bad(room?.why ?? 'It doesn’t fit here');
  if (rooms.filter((x) => x.works).length <= before) return bad('It would cut off another room');
  return { ok: true, int: out, cells, r };
}

/** Build a design with its middle at a cell; without a turn, whichever way its door meets a hallway. */
export function stampDesign(int: Interior, w: number, h: number, f: number, cx: number, cy: number, d: RoomDesign, turn: Turn | null = null): Stamp {
  let first: Stamp | null = null;
  for (const r of turn === null ? ([0, 1, 2, 3] as Turn[]) : [turn]) {
    const [rw, rh] = turnedSize(d, r);
    const at = (c: number, size: number, max: number) => Math.max(0, Math.min(max - size, c - Math.floor((size - 1) / 2)));
    const s = stampAt(int, w, h, f, at(cx, rw, w), at(cy, rh, h), d, r);
    if (s.ok) return s;
    first ??= s;
  }
  return first!;
}

/** Turn a room back into hallway, with the walls only it needed. */
function clearRoom(int: Interior, w: number, h: number, room: Room): Interior {
  const out = cloneInterior(int);
  const fl = out.floors[room.floor];
  const inside = new Set(room.cells);
  fl.use = [...fl.use].map((c, i) => (inside.has(i) ? USES.hall.ch : c)).join('');
  fl.items = fl.items.filter((i) => !inside.has(i.y * w + i.x));
  fl.walls = fl.walls.filter((e) => {
    const i = edgeInfo(w, h, e);
    if (i.a === null || i.b === null || (!inside.has(i.a) && !inside.has(i.b))) return true;
    return fl.use[i.a] !== USES.hall.ch || fl.use[i.b] !== USES.hall.ch;
  });
  fl.doors = fl.doors.filter((e) => fl.walls.includes(e));
  fl.marks = (fl.marks ?? []).filter((m) => !inside.has(m.c));
  return out;
}

/** Rebuild one room to its design as it is now, or null when there's no space for it. */
function restamp(int: Interior, w: number, h: number, room: Room, d: RoomDesign): Interior | null {
  const mark = room.design!;
  const xs = room.cells.map((c) => c % w);
  const ys = room.cells.map((c) => Math.floor(c / w));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const [rw, rh] = turnedSize(d, mark.r);
  if (rw === x1 - x0 + 1 && rh === y1 - y0 + 1 && room.area === rw * rh) {
    // Same walls: only the furniture changes, clear of wherever the door is now.
    const out = cloneInterior(int);
    const fl = out.floors[room.floor];
    const inside = new Set(room.cells);
    fl.items = fl.items.filter((i) => !inside.has(i.y * w + i.x));
    const shut = doorCells(fl, w, h);
    const want = placedItems(d, x0, y0, mark.r);
    const free = new Set(room.cells.filter((c) => !shut.has(c)));
    const moved: Item[] = [];
    for (const i of want) if (free.delete(i.y * w + i.x)) fl.items.push(i);
      else moved.push(i);
    for (const i of moved) {
      const [c] = free;
      if (c === undefined) return null;
      free.delete(c);
      fl.items.push({ ...i, x: c % w, y: Math.floor(c / w), rot: facing(out, w, h, room.floor, c % w, Math.floor(c / w)) });
    }
    fl.marks = fl.marks!.map((m) => (m.c === mark.c ? { ...m, v: d.v } : m));
    return out;
  }
  const bare = clearRoom(int, w, h, room);
  for (const r of [mark.r, ...([0, 1, 2, 3] as Turn[]).filter((k) => k !== mark.r)]) {
    const [tw, th] = turnedSize(d, r);
    for (const y of [y0, y1 - th + 1]) for (const x of [x0, x1 - tw + 1]) {
      const s = stampAt(bare, w, h, room.floor, x, y, d, r);
      if (s.ok) return s.int;
    }
  }
  return null;
}

/** Rooms built from an older version of their design. */
export function outdatedRooms(int: Interior, w: number, h: number, designs: RoomDesign[]): Room[] {
  if (!int.floors.some((fl) => fl.marks?.length)) return [];
  return roomsOf(int, w, h).filter((r) => r.design && (designs.find((d) => d.id === r.design!.d)?.v ?? 0) > r.design.v);
}

/** Bring every room up to its design; `stuck` ones have no space for the new size. */
export function updateRooms(int: Interior, w: number, h: number, designs: RoomDesign[]): { int: Interior; done: number; stuck: number } {
  let out = int;
  let done = 0;
  let stuck = 0;
  for (const old of outdatedRooms(int, w, h, designs)) {
    // Cells shift as rooms change, so look the room up afresh.
    const room = roomAt(roomsOf(out, w, h), old.floor, old.cells[0]);
    const next = room?.design && restamp(out, w, h, room, designs.find((d) => d.id === room.design!.d)!);
    if (!next) stuck++;
    else {
      out = next;
      done++;
    }
  }
  return { int: out, done, stuck };
}

/** Changing a room by hand makes it your own: it no longer follows its design. */
export function tidyMarks(prev: Interior, next: Interior, w: number, h: number): Interior {
  if (!next.floors.some((fl) => fl.marks?.length)) return next;
  const look = (r?: Room) => (r ? `${r.cells.join()}|${r.items.map((i) => `${i.kind}${i.x},${i.y}`).sort().join()}` : '');
  const was = roomsOf(prev, w, h);
  const now = roomsOf(next, w, h);
  const out = cloneInterior(next);
  out.floors.forEach((fl, f) => {
    if (!fl.marks) return;
    fl.marks = fl.marks.filter((m) => {
      const room = roomAt(now, f, m.c);
      if (room?.use !== 'bedroom' || room.cells[0] !== m.c) return false;
      const old = prev.floors[f]?.marks?.find((o) => o.c === m.c && o.d === m.d && o.v === m.v);
      return !old || look(roomAt(was, f, m.c)) === look(room);
    });
    if (!fl.marks.length) delete fl.marks;
  });
  return out;
}
