import type { BuildingKind } from './buildings';
import type { Mark } from './designs';

/**
 * The Main Building (Pass 8, rebuilt in Pass 10): one big building you lay out yourself.
 *
 *  - Draw the outer walls on the map; push any side out or in later.
 *  - Inside, draw walls along the grid lines. Every closed-off area is a room: give it a use
 *    (bedroom, restaurant, buffet, restrooms, front desk, bar, gym …) and furnish it.
 *  - Up to five floors, joined by the stairs. Rooms need a door guests can reach.
 *
 * Rooms aren't stored: a floor keeps its walls, its doors and a use for every cell, and the
 * rooms are whatever the walls close off. So a wall drawn through a bedroom makes two bedrooms,
 * and taking a wall out joins two rooms. Each room becomes a hidden "wing" the simulation
 * already knows how to run (see World.setInterior). This module holds the pure rules.
 */

// ---------- furniture ----------

export type ItemKind =
  | 'bed' | 'bath' | 'wardrobe' | 'desk' | 'sofa' | 'tv' | 'minibar' | 'jacuzzi'
  | 'table' | 'food' | 'drink' | 'dessert' | 'kitchen' | 'barCounter' | 'piano'
  | 'stall' | 'sink' | 'counter' | 'machine' | 'massage' | 'shelf' | 'plant';

export interface ItemDef {
  name: string;
  cost: number;
  hint: string;
  /** Research topic it needs. */
  topic?: string;
}

export const ITEMS: Record<ItemKind, ItemDef> = {
  bed: { name: 'Bed', cost: 250, hint: 'Every bedroom needs one' },
  bath: { name: 'Bathroom', cost: 400, hint: 'A private bathroom: comfort +2', topic: 'ensuite' },
  wardrobe: { name: 'Wardrobe', cost: 120, hint: 'Comfort +1' },
  desk: { name: 'Desk', cost: 120, hint: 'Comfort +1' },
  sofa: { name: 'Sofa', cost: 250, hint: 'Comfort +1; seats 3 in a lounge', topic: 'roomComforts' },
  tv: { name: 'TV', cost: 250, hint: 'Comfort +1', topic: 'roomComforts' },
  minibar: { name: 'Minibar', cost: 300, hint: 'Comfort +1', topic: 'minibars' },
  jacuzzi: { name: 'Jacuzzi', cost: 1200, hint: 'Comfort +2', topic: 'jacuzzis' },
  table: { name: 'Table', cost: 250, hint: 'Seats four' },
  food: { name: 'Food Station', cost: 450, hint: 'A buffet needs at least one' },
  drink: { name: 'Drinks Station', cost: 350, hint: 'More kinds, a better buffet' },
  dessert: { name: 'Dessert Station', cost: 350, hint: 'More kinds, a better buffet' },
  kitchen: { name: 'Kitchen', cost: 1500, hint: 'Cooks for up to six tables' },
  barCounter: { name: 'Bar Counter', cost: 800, hint: 'Serves four at the counter' },
  piano: { name: 'Piano', cost: 1500, hint: 'Live music: a better room', topic: 'roomComforts' },
  stall: { name: 'Stall', cost: 200, hint: 'One guest at a time' },
  sink: { name: 'Sink', cost: 100, hint: 'Better restrooms' },
  counter: { name: 'Reception', cost: 1200, hint: 'Checks guests in for you' },
  machine: { name: 'Gym Machine', cost: 700, hint: 'Two guests at a time' },
  massage: { name: 'Massage Table', cost: 1300, hint: 'One guest at a time' },
  shelf: { name: 'Shelf', cost: 500, hint: 'Serves two shoppers' },
  plant: { name: 'Plant', cost: 60, hint: 'Makes any room nicer' },
};

export interface Item {
  kind: ItemKind;
  x: number;
  y: number;
  /** Quarter turns: 0 has its back to the back wall. */
  rot: 0 | 1 | 2 | 3;
}

// ---------- what a room is for ----------

export type Use =
  | 'hall' | 'bedroom' | 'buffet' | 'italian' | 'seafood' | 'asian' | 'fine'
  | 'bar' | 'restroom' | 'reception' | 'lounge' | 'gym' | 'spa' | 'shop';

export interface UseDef {
  /** One letter per cell in a saved plan. */
  ch: string;
  name: string;
  color: string;
  /** Smallest area, in tiles. */
  min: number;
  needs: ItemKind[];
  /** Furniture that improves it, beyond what it needs (a plant always may). */
  extras: ItemKind[];
  /** What it runs as; bedrooms pick theirs by class. */
  kind?: BuildingKind;
  topic?: string;
  /** Ground floor only. */
  ground?: boolean;
  /** Guests may walk through it to other rooms. */
  open?: boolean;
  noisy?: boolean;
  hint: string;
}

const DINING = { needs: ['kitchen', 'table'] as ItemKind[], extras: ['piano'] as ItemKind[], min: 8, open: true, noisy: true };

export const USES: Record<Use, UseDef> = {
  hall: { ch: '.', name: 'Hallway', color: '#efe3cb', min: 0, needs: [], extras: ['sofa', 'piano'], open: true, hint: 'Leads guests to the rooms' },
  bedroom: { ch: 'b', name: 'Bedroom', color: '#ffe2bd', min: 3, needs: ['bed'], extras: ['bath', 'wardrobe', 'desk', 'sofa', 'tv', 'minibar', 'jacuzzi'], hint: 'Bigger and better furnished rooms earn more' },
  reception: { ch: 'd', name: 'Front Desk', color: '#cfeee6', min: 3, needs: ['counter'], extras: ['sofa', 'piano'], kind: 'lobbyDesk', ground: true, open: true, hint: 'Checks guests in for you' },
  buffet: { ch: 'u', name: 'Buffet', color: '#ffe9a8', min: 3, needs: ['food', 'table'], extras: ['drink', 'dessert', 'piano'], kind: 'buffetHall', open: true, noisy: true, hint: 'Stations and tables; more kinds, a better meal' },
  restroom: { ch: 'w', name: 'Restrooms', color: '#d3e2ff', min: 2, needs: ['stall'], extras: ['sink'], kind: 'restrooms', hint: 'Free, and guests are glad of it' },
  lounge: { ch: 'l', name: 'Lounge', color: '#e2d6f5', min: 4, needs: ['sofa'], extras: ['piano', 'tv', 'table'], kind: 'hotelLounge', topic: 'roomComforts', open: true, hint: 'Free comfort out of the rain' },
  bar: { ch: 'r', name: 'Bar', color: '#ffd0b8', min: 4, needs: ['barCounter'], extras: ['table', 'sofa', 'piano'], kind: 'lobbyBar', topic: 'lobbyBar', open: true, noisy: true, hint: 'Drinks and fun in any weather' },
  italian: { ch: 'i', name: 'Italian Restaurant', color: '#ffd9c9', kind: 'italianRestaurant', topic: 'restaurants', hint: 'Premium meals', ...DINING },
  seafood: { ch: 's', name: 'Seafood Restaurant', color: '#c5e8f5', kind: 'seafoodRestaurant', topic: 'restaurants', hint: 'Premium meals', ...DINING },
  asian: { ch: 'a', name: 'Asian Restaurant', color: '#ffd1d9', kind: 'asianRestaurant', topic: 'restaurants', hint: 'Premium meals', ...DINING },
  fine: { ch: 'f', name: 'Fine Dining', color: '#e9d8b4', kind: 'fineDining', topic: 'fineDining', hint: 'Luxury meals', ...DINING },
  gym: { ch: 'g', name: 'Gym', color: '#d5ecc4', min: 4, needs: ['machine'], extras: ['tv'], kind: 'gym', topic: 'gym', hint: 'Comfort and a little fun' },
  spa: { ch: 'p', name: 'Spa', color: '#cdeee0', min: 4, needs: ['massage'], extras: ['jacuzzi', 'sofa'], kind: 'spa', topic: 'spa', hint: 'Premium comfort and rest' },
  shop: { ch: 'h', name: 'Gift Shop', color: '#f9d4ec', min: 3, needs: ['shelf'], extras: ['sofa'], kind: 'giftShop', topic: 'giftShop', hint: 'Souvenirs on the way out' },
};
export const USE_LIST = Object.keys(USES) as Use[];
const BY_CH: Record<string, Use> = Object.fromEntries(USE_LIST.map((u) => [USES[u].ch, u]));

/** Bedroom classes, 1 to 4: the wing each runs as, and what it takes. */
export const CLASSES = [
  { kind: 'hotelRooms' as BuildingKind, name: 'Simple', area: 3, comfort: 0, suits: 'Backpackers' },
  { kind: 'hotelComfort' as BuildingKind, name: 'Comfort', area: 4, comfort: 3, suits: 'Couples, families, party groups' },
  { kind: 'hotelSuperior' as BuildingKind, name: 'Superior', area: 6, comfort: 7, suits: 'Wellness and business guests' },
  { kind: 'hotelSuite' as BuildingKind, name: 'Suite', area: 9, comfort: 10, suits: 'VIPs' },
];
export const HOTEL_KINDS: BuildingKind[] = CLASSES.map((c) => c.kind);
const COMFORT: Partial<Record<ItemKind, number>> = { bath: 2, jacuzzi: 2, wardrobe: 1, desk: 1, sofa: 1, tv: 1, minibar: 1, plant: 1 };

/** Where a bedroom's comfort comes from, point by point. One of each piece counts. */
export function comfortOf(r: { items: Array<{ kind: ItemKind }>; windows: number | boolean; noisy: boolean; passage: boolean }): Array<{ text: string; points: number }> {
  const parts = (Object.keys(COMFORT) as ItemKind[]).filter((k) => r.items.some((i) => i.kind === k)).map((k) => ({ text: ITEMS[k].name, points: COMFORT[k]! }));
  if (r.windows) parts.push({ text: 'Daylight', points: 1 });
  if (r.noisy) parts.push({ text: 'Noisy next door', points: -1 });
  if (r.passage) parts.push({ text: 'Guests walk through', points: -2 });
  return parts;
}

/** A bedroom's class, 1 to 4, from its size, its comfort and whether it has a bathroom. */
export function classOf(area: number, comfort: number, bath: boolean): number {
  let cls = 1;
  CLASSES.forEach((k, i) => {
    if (i > 0 && bath && area >= k.area && comfort >= k.comfort) cls = i + 1;
  });
  return cls;
}

// ---------- the plan ----------

export interface Floor {
  /** Inside walls, by edge id (see edgeV and edgeH). Outer walls are always there. */
  walls: number[];
  /** Walls with a door in them. */
  doors: number[];
  /** One letter a cell, row by row. */
  use: string;
  items: Item[];
  /** Bedrooms built from a room design (designs.ts); none when absent. */
  marks?: Mark[];
}

export interface Interior {
  v: 2;
  floors: Floor[];
  /** Column of the front door on the front wall; the middle when absent. */
  door?: number;
  /** Cell of the stairs on every floor; the back-left corner when absent. */
  stairs?: number;
}

export const MAIN_MIN = 4;
export const MAIN_MAX_W = 18;
export const MAIN_MAX_H = 14;
export const MAIN_MAX_FLOORS = 5;

export const SHELL_TILE = 110;
export const FLOOR_TILE = 80;
export const WALL_COST = 15;
export const DOOR_COST = 30;
/** Taking things out gives back this share. */
export const REFUND = 0.5;

/** The wall on the left of cell (x, y); x from 0 to w. */
export const edgeV = (w: number, x: number, y: number) => y * (w + 1) + x;
/** The wall at the back of cell (x, y); y from 0 to h. */
export const edgeH = (w: number, h: number, x: number, y: number) => (w + 1) * h + y * w + x;

export interface EdgeInfo {
  vertical: boolean;
  x: number;
  y: number;
  /** The cells either side; null outside the building. */
  a: number | null;
  b: number | null;
}

export function edgeInfo(w: number, h: number, e: number): EdgeInfo {
  const nv = (w + 1) * h;
  if (e < nv) {
    const x = e % (w + 1);
    const y = Math.floor(e / (w + 1));
    return { vertical: true, x, y, a: x > 0 ? y * w + x - 1 : null, b: x < w ? y * w + x : null };
  }
  const x = (e - nv) % w;
  const y = Math.floor((e - nv) / w);
  return { vertical: false, x, y, a: y > 0 ? (y - 1) * w + x : null, b: y < h ? y * w + x : null };
}

const edgeCount = (w: number, h: number) => (w + 1) * h + w * (h + 1);
/** The four edges of a cell: back, right, front, left (rot 0 has its back to the first). */
export const cellEdges = (w: number, h: number, x: number, y: number) => [edgeH(w, h, x, y), edgeV(w, x + 1, y), edgeH(w, h, x, y + 1), edgeV(w, x, y)];

export const doorColumn = (int: Interior, w: number) => Math.max(0, Math.min(w - 1, int.door ?? Math.floor(w / 2)));
export const stairsCell = (int: Interior) => int.stairs ?? 0;

/** The front door's cell (ground floor) and the stairs' (every floor) stay clear. */
export function reservedCell(int: Interior, w: number, h: number, floor: number, i: number): 'door' | 'stairs' | null {
  if (i === stairsCell(int)) return 'stairs';
  if (floor === 0 && i === (h - 1) * w + doorColumn(int, w)) return 'door';
  return null;
}

export const emptyFloor = (w: number, h: number): Floor => ({ walls: [], doors: [], use: '.'.repeat(w * h), items: [] });
export const emptyInterior = (w = 0, h = 0): Interior => ({ v: 2, floors: [emptyFloor(w, h)] });
export const cloneInterior = (int: Interior): Interior => structuredClone(int);

// ---------- rooms ----------

export interface Room {
  floor: number;
  /** Its cells, smallest first; the first is its name tag. */
  cells: number[];
  use: Use;
  area: number;
  items: Item[];
  /** Tiles of outside wall: daylight. */
  windows: number;
  reached: boolean;
  /** Guests pass through it to reach another room. */
  passage: boolean;
  /** Shares a wall with a noisy room. */
  noisy: boolean;
  works: boolean;
  /** The first thing missing, when it doesn't work. */
  why: string | null;
  /** Bedrooms: comfort points and class 1–4. */
  comfort: number;
  cls: number;
  /** Venues: seats or guests at a time, and quality 1–5. */
  units: number;
  quality: number;
  kind: BuildingKind | null;
  /** The design it was built from, if any. */
  design?: Mark;
}

interface Areas {
  of: Int16Array;
  cells: number[][];
}

function areas(fl: Floor, w: number, h: number): Areas {
  const wall = new Set(fl.walls);
  const of = new Int16Array(w * h).fill(-1);
  const cells: number[][] = [];
  for (let s = 0; s < w * h; s++) {
    if (of[s] >= 0) continue;
    const id = cells.length;
    const list = [s];
    of[s] = id;
    for (let k = 0; k < list.length; k++) {
      const x = list[k] % w;
      const y = Math.floor(list[k] / w);
      const go = (ok: boolean, i: number, e: number) => {
        if (ok && of[i] < 0 && !wall.has(e)) {
          of[i] = id;
          list.push(i);
        }
      };
      go(y > 0, list[k] - w, edgeH(w, h, x, y));
      go(x < w - 1, list[k] + 1, edgeV(w, x + 1, y));
      go(y < h - 1, list[k] + w, edgeH(w, h, x, y + 1));
      go(x > 0, list[k] - 1, edgeV(w, x, y));
    }
    cells.push(list.sort((a, b) => a - b));
  }
  return { of, cells };
}

function majority(use: string, cells: number[]): Use {
  const n: Record<string, number> = {};
  for (const i of cells) n[use[i]] = (n[use[i]] ?? 0) + 1;
  return BY_CH[Object.keys(n).sort((a, b) => n[b] - n[a])[0]] ?? 'hall';
}

/** Which areas can be reached from a start, and which private rooms people must pass through. */
function reach(fl: Floor, w: number, h: number, a: Areas, start: number, uses: Use[]): { reached: Set<number>; passage: Set<number> } {
  const next = new Map<number, Set<number>>();
  for (const e of fl.doors) {
    const i = edgeInfo(w, h, e);
    if (i.a === null || i.b === null) continue;
    const p = a.of[i.a];
    const q = a.of[i.b];
    if (p === q) continue;
    (next.get(p) ?? next.set(p, new Set()).get(p)!).add(q);
    (next.get(q) ?? next.set(q, new Set()).get(q)!).add(p);
  }
  const reached = new Set<number>([start]);
  const passage = new Set<number>();
  const grow = (from: number[]) => {
    const list = [...from];
    while (list.length) {
      const r = list.pop()!;
      if (r !== start && !USES[uses[r]].open && !passage.has(r)) continue;
      for (const n of next.get(r) ?? [])
        if (!reached.has(n)) {
          reached.add(n);
          list.push(n);
        }
    }
  };
  grow([start]);
  // Then through private rooms, one at a time, for anything still cut off.
  for (;;) {
    const via = [...reached].find((r) => !passage.has(r) && !USES[uses[r]].open && r !== start && [...(next.get(r) ?? [])].some((n) => !reached.has(n)));
    if (via === undefined) return { reached, passage };
    passage.add(via);
    grow([via]);
  }
}

/** Every room on every floor, with what it is, whether it works and how good it is. */
export function roomsOf(int: Interior, w: number, h: number): Room[] {
  const out: Room[] = [];
  let stairsOk = true;
  int.floors.forEach((fl, floor) => {
    const a = areas(fl, w, h);
    const uses = a.cells.map((c) => majority(fl.use, c));
    const stairs = stairsCell(int);
    const door = (h - 1) * w + doorColumn(int, w);
    const r = reach(fl, w, h, a, a.of[floor === 0 ? door : stairs], uses);
    if (floor === 0) stairsOk = r.reached.has(a.of[stairs]);
    const noisyBy = new Set<number>();
    for (const e of fl.walls) {
      const i = edgeInfo(w, h, e);
      if (i.a === null || i.b === null) continue;
      if (USES[uses[a.of[i.a]]].noisy) noisyBy.add(a.of[i.b]);
      if (USES[uses[a.of[i.b]]].noisy) noisyBy.add(a.of[i.a]);
    }
    a.cells.forEach((cells, id) => {
      const inside = new Set(cells);
      const items = fl.items.filter((it) => inside.has(it.y * w + it.x));
      let windows = 0;
      for (const i of cells) {
        const x = i % w;
        const y = Math.floor(i / w);
        windows += (x === 0 ? 1 : 0) + (x === w - 1 ? 1 : 0) + (y === 0 ? 1 : 0) + (y === h - 1 ? 1 : 0);
      }
      const reached = r.reached.has(id) && (floor === 0 || stairsOk);
      const room = judge({ floor, cells, use: uses[id], area: cells.length, items, windows, reached, passage: r.passage.has(id), noisy: noisyBy.has(id) }, inside.has(stairs) || (floor === 0 && inside.has(door)), floor > 0 && !stairsOk);
      const mark = room.use === 'bedroom' ? fl.marks?.find((m) => m.c === cells[0]) : undefined;
      out.push(mark ? { ...room, design: mark } : room);
    });
  });
  return out;
}

function judge(r: Pick<Room, 'floor' | 'cells' | 'use' | 'area' | 'items' | 'windows' | 'reached' | 'passage' | 'noisy'>, entry: boolean, cutOff: boolean): Room {
  const d = USES[r.use];
  const n = (k: ItemKind) => r.items.filter((i) => i.kind === k).length;
  const missing = d.needs.find((k) => !n(k));
  const why =
    r.use === 'hall' ? null
    : r.area < d.min ? `Needs ${d.min} tiles`
    : d.ground && r.floor > 0 ? 'Ground floor only'
    : !d.open && entry ? 'Move the stairs or the front door out of it'
    : missing ? `Needs a ${ITEMS[missing].name}`
    : cutOff ? 'Guests can’t reach the stairs downstairs'
    : !r.reached ? 'Guests can’t reach it: add a door'
    : null;
  const room: Room = { ...r, why, works: r.use !== 'hall' && !why, comfort: 0, cls: 0, units: 0, quality: 0, kind: d.kind ?? null };
  if (r.use === 'bedroom') {
    room.comfort = Math.max(0, comfortOf(r).reduce((c, p) => c + p.points, 0));
    const cls = classOf(r.area, room.comfort, !!n('bath'));
    room.cls = cls;
    room.quality = cls;
    room.units = 1;
    room.kind = CLASSES[cls - 1].kind;
    return room;
  }
  if (!room.works) return room;
  const kitchens = n('kitchen');
  const stations = n('food') + n('drink') + n('dessert');
  const kinds = (n('food') ? 1 : 0) + (n('drink') ? 1 : 0) + (n('dessert') ? 1 : 0);
  switch (r.use) {
    case 'buffet': room.units = n('table') * 4; break;
    case 'italian': case 'seafood': case 'asian': case 'fine': room.units = Math.min(n('table'), kitchens * 6) * 4; break;
    case 'bar': room.units = n('barCounter') * 4 + n('table') * 4; break;
    case 'restroom': room.units = n('stall'); break;
    case 'lounge': room.units = n('sofa') * 3; break;
    case 'gym': room.units = n('machine') * 2; break;
    case 'spa': room.units = n('massage'); break;
    case 'shop': room.units = n('shelf') * 2; break;
    default: room.units = 1;
  }
  // Quality: variety first, then daylight and space to move about in.
  const extras = [...d.extras, 'plant' as ItemKind].filter((k) => n(k)).length;
  const space = r.items.length <= r.area * 0.6 ? 0.5 : 0;
  const base = r.use === 'buffet' ? kinds + Math.min(1.5, (stations - 1) * 0.3) + (n('piano') ? 0.5 : 0) : 1.5 + extras * 0.9;
  room.quality = Math.round(Math.max(1, Math.min(5, base + (r.windows ? 0.5 : 0) + space)) * 10) / 10;
  return room;
}

export interface MainSummary {
  floors: number;
  /** Working bedrooms, in all and by class (index 0 is Simple). */
  rooms: number;
  classes: number[];
  reception: boolean;
  buffet: boolean;
  /** Working venues of any kind (not the front desk or restrooms). */
  venues: number;
  /** Rooms given a use that don't work yet. */
  broken: number;
}

export function summarise(int: Interior, w: number, h: number, rooms = roomsOf(int, w, h)): MainSummary {
  const ok = rooms.filter((r) => r.works);
  const beds = ok.filter((r) => r.use === 'bedroom');
  return {
    floors: int.floors.length,
    rooms: beds.length,
    classes: [1, 2, 3, 4].map((c) => beds.filter((r) => r.cls === c).length),
    reception: ok.some((r) => r.use === 'reception'),
    buffet: ok.some((r) => r.use === 'buffet'),
    venues: ok.filter((r) => !['bedroom', 'reception', 'restroom'].includes(r.use)).length,
    broken: rooms.filter((r) => r.use !== 'hall' && !r.works).length,
  };
}

/** The room a cell belongs to. */
export function roomAt(rooms: Room[], floor: number, i: number): Room | undefined {
  return rooms.find((r) => r.floor === floor && r.cells.includes(i));
}

// ---------- editing (each returns a new plan) ----------

/** After walls change: every area takes the use most of its cells had, and unfit furniture goes. */
function settle(int: Interior, w: number, h: number, f: number): Interior {
  const fl = int.floors[f];
  const walls = new Set(fl.walls);
  fl.doors = fl.doors.filter((e) => walls.has(e));
  const a = areas(fl, w, h);
  const use = [...fl.use];
  const uses = a.cells.map((c) => majority(fl.use, c));
  a.cells.forEach((cells, id) => cells.forEach((i) => (use[i] = USES[uses[id]].ch)));
  fl.use = use.join('');
  fl.items = fl.items.filter((it) => allowed(uses[a.of[it.y * w + it.x]], it.kind) && !reservedCell(int, w, h, f, it.y * w + it.x));
  return int;
}

export function allowed(use: Use, item: ItemKind): boolean {
  return item === 'plant' || USES[use].needs.includes(item) || USES[use].extras.includes(item);
}

const inner = (w: number, h: number, e: number) => {
  const i = edgeInfo(w, h, e);
  return i.a !== null && i.b !== null;
};

/** The wall pieces between two grid corners, straight along the longer way. */
export function wallRun(w: number, h: number, x0: number, y0: number, x1: number, y1: number): number[] {
  const out: number[] = [];
  if (Math.abs(x1 - x0) >= Math.abs(y1 - y0)) for (let x = Math.min(x0, x1); x < Math.max(x0, x1); x++) out.push(edgeH(w, h, x, y0));
  else for (let y = Math.min(y0, y1); y < Math.max(y0, y1); y++) out.push(edgeV(w, x0, y));
  return out.filter((e) => inner(w, h, e));
}

export function setWalls(int: Interior, w: number, h: number, f: number, edges: number[], on: boolean): Interior {
  const out = cloneInterior(int);
  const fl = out.floors[f];
  const set = new Set(fl.walls);
  for (const e of edges) if (inner(w, h, e)) on ? set.add(e) : set.delete(e);
  fl.walls = [...set].sort((a, b) => a - b);
  return addDoors(settle(out, w, h, f), w, h, f);
}

/** Put a door in a wall, or brick it up again. On the front wall it moves the front door. */
export function toggleDoor(int: Interior, w: number, h: number, f: number, e: number): { ok: true; int: Interior } | { ok: false; reason: string } {
  const i = edgeInfo(w, h, e);
  const out = cloneInterior(int);
  const fl = out.floors[f];
  const blocked = (c: number | null) => c !== null && fl.items.some((it) => it.y * w + it.x === c);
  if (!inner(w, h, e)) {
    if (f !== 0 || i.vertical || i.y !== h) return { ok: false, reason: 'The front door goes on the front wall' };
    if (blocked(i.a)) return { ok: false, reason: 'Furniture is in the way' };
    if (i.a === stairsCell(int)) return { ok: false, reason: 'The stairs are in the way' };
    out.door = i.x;
    return { ok: true, int: out };
  }
  if (!fl.walls.includes(e)) return { ok: false, reason: 'A door needs a wall' };
  if (fl.doors.includes(e)) fl.doors = fl.doors.filter((d) => d !== e);
  else if (blocked(i.a) || blocked(i.b)) return { ok: false, reason: 'Furniture is in the way' };
  else fl.doors.push(e);
  return { ok: true, int: out };
}

/** Give every cut-off room (and the stairs) one door to somewhere guests can already be. */
function addDoors(int: Interior, w: number, h: number, f: number, force = false): Interior {
  const fl = int.floors[f];
  const a = areas(fl, w, h);
  const uses = a.cells.map((c) => majority(fl.use, c));
  const taken = new Set(fl.items.map((it) => it.y * w + it.x));
  const start = a.of[f === 0 ? (h - 1) * w + doorColumn(int, w) : stairsCell(int)];
  for (let guard = 0; guard < a.cells.length; guard++) {
    const { reached } = reach(fl, w, h, a, start, uses);
    let best: { e: number; score: number } | null = null;
    for (const e of fl.walls) {
      const i = edgeInfo(w, h, e);
      if (i.a === null || i.b === null) continue;
      const p = a.of[i.a];
      const q = a.of[i.b];
      if (reached.has(p) === reached.has(q)) continue;
      const from = reached.has(p) ? p : q;
      const to = from === p ? q : p;
      const wanted = uses[to] !== 'hall' || a.of[stairsCell(int)] === to || force;
      const clear = !taken.has(i.a) && !taken.has(i.b);
      if (!clear && !force) continue;
      const score = (wanted ? 8 : 0) + (from === start || USES[uses[from]].open ? 20 : 0) + (uses[from] === 'hall' ? 4 : 0) + (clear ? 40 : 0) - Math.abs(i.x - w / 2) * 0.01;
      if (!best || score > best.score) best = { e, score };
    }
    if (!best) break;
    // Nothing but empty hallway is cut off: leave it be.
    const cut = a.cells.some((_, id) => !reached.has(id) && (uses[id] !== 'hall' || a.of[stairsCell(int)] === id));
    if (!cut && !force) break;
    fl.doors.push(best.e);
  }
  return int;
}

/**
 * A private room drawn over the stairs or the front door: move them to the nearest free tile of
 * hallway, so the way up and the way in never end up in someone's bedroom.
 */
function makeWay(int: Interior, w: number, h: number, f: number, inside: (x: number, y: number) => boolean): void {
  const hall = (k: number, x: number, y: number) =>
    int.floors[k].use[y * w + x] === USES.hall.ch && !int.floors[k].items.some((it) => it.x === x && it.y === y) && !(k === f && inside(x, y));
  const near = (x0: number, y0: number, ok: (x: number, y: number) => boolean, rows: number[]) => {
    let best: { x: number; y: number; d: number } | null = null;
    for (const y of rows)
      for (let x = 0; x < w; x++) {
        const d = Math.abs(x - x0) + Math.abs(y - y0);
        if ((!best || d < best.d) && ok(x, y)) best = { x, y, d };
      }
    return best as { x: number; y: number } | null;
  };
  const door = doorColumn(int, w);
  const st = stairsCell(int);
  if (f === 0 && inside(door, h - 1)) {
    const to = near(door, h - 1, (x, y) => hall(0, x, y) && y * w + x !== st, [h - 1]);
    if (to) int.door = to.x;
  }
  if (inside(st % w, Math.floor(st / w))) {
    const way = (h - 1) * w + doorColumn(int, w);
    const to = near(st % w, Math.floor(st / w), (x, y) => y * w + x !== way && int.floors.every((_, k) => hall(k, x, y)), [...Array(h).keys()]);
    if (to) int.stairs = to.y * w + to.x;
  }
}

/** Wall off a rectangle of cells and give it a use, clearing what was inside. */
export function drawRoom(int: Interior, w: number, h: number, f: number, x0: number, y0: number, x1: number, y1: number, use: Use): Interior {
  const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)];
  const [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
  const out = cloneInterior(int);
  if (use !== 'hall' && !USES[use].open) {
    const was = stairsCell(out);
    makeWay(out, w, h, f, (x, y) => x >= ax && x <= bx && y >= ay && y <= by);
    if (stairsCell(out) !== was) out.floors.forEach((_, k) => k !== f && addDoors(out, w, h, k));
  }
  const fl = out.floors[f];
  const walls = new Set(fl.walls);
  for (let y = ay; y <= by; y++) for (let x = ax + 1; x <= bx; x++) walls.delete(edgeV(w, x, y));
  for (let y = ay + 1; y <= by; y++) for (let x = ax; x <= bx; x++) walls.delete(edgeH(w, h, x, y));
  for (let y = ay; y <= by; y++) for (const x of [ax, bx + 1]) if (inner(w, h, edgeV(w, x, y))) walls.add(edgeV(w, x, y));
  for (let x = ax; x <= bx; x++) for (const y of [ay, by + 1]) if (inner(w, h, edgeH(w, h, x, y))) walls.add(edgeH(w, h, x, y));
  fl.walls = [...walls].sort((a, b) => a - b);
  const cells = [...fl.use];
  for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) cells[y * w + x] = USES[use].ch;
  fl.use = cells.join('');
  const done = addDoors(settle(out, w, h, f), w, h, f);
  return use === 'hall' || USES[use].open ? done : ownDoors(done, w, h, f, (x, y) => x >= ax && x <= bx && y >= ay && y <= by);
}

/**
 * A room drawn against another's door would turn it into a way through both. Give the older
 * room a door onto the hallway instead, shifting a piece of furniture if one stands there.
 */
function ownDoors(int: Interior, w: number, h: number, f: number, inside: (x: number, y: number) => boolean): Interior {
  const fl = int.floors[f];
  const a = areas(fl, w, h);
  const use = (i: number) => fl.use[i];
  const isIn = (i: number) => inside(i % w, Math.floor(i / w));
  const itemOn = (i: number) => fl.items.find((it) => it.y * w + it.x === i);
  for (const e of [...fl.doors]) {
    const i = edgeInfo(w, h, e);
    if (i.a === null || i.b === null || isIn(i.a) === isIn(i.b)) continue;
    const old = isIn(i.a) ? i.b : i.a;
    if (use(old) === USES.hall.ch) continue;
    const room = a.of[old];
    // Another way in already? Then this door only has to go.
    const outside = (x: number) => {
      const k = edgeInfo(w, h, x);
      if (k.a === null || k.b === null || (a.of[k.a] === room) === (a.of[k.b] === room)) return null;
      const [own, hall] = a.of[k.a] === room ? [k.a, k.b] : [k.b, k.a];
      return use(hall) === USES.hall.ch && !itemOn(hall) ? own : null;
    };
    if (fl.doors.some((x) => outside(x) !== null)) {
      fl.doors = fl.doors.filter((x) => x !== e);
      continue;
    }
    const ways = fl.walls.map((x) => ({ x, own: outside(x) })).filter((k): k is { x: number; own: number } => k.own !== null);
    const way = ways.find((k) => !itemOn(k.own)) ?? ways[0];
    if (!way) continue;
    const block = itemOn(way.own);
    if (block) {
      const doorway = new Set(fl.doors.filter((x) => x !== e).flatMap((x) => [edgeInfo(w, h, x).a, edgeInfo(w, h, x).b]));
      const free = a.cells[room].find((c) => !itemOn(c) && !doorway.has(c) && !reservedCell(int, w, h, f, c));
      if (free === undefined) continue;
      block.x = free % w;
      block.y = Math.floor(free / w);
      block.rot = facing(int, w, h, f, block.x, block.y);
    }
    fl.doors = [...fl.doors.filter((x) => x !== e), way.x];
  }
  return int;
}

/** Give the closed-off area around a cell a use. */
export function setUse(int: Interior, w: number, h: number, f: number, cell: number, use: Use): Interior {
  const out = cloneInterior(int);
  const fl = out.floors[f];
  const a = areas(fl, w, h);
  const cells = [...fl.use];
  for (const i of a.cells[a.of[cell]]) cells[i] = USES[use].ch;
  fl.use = cells.join('');
  return addDoors(settle(out, w, h, f), w, h, f);
}

export function doorCells(fl: Floor, w: number, h: number): Set<number> {
  return new Set(fl.doors.flatMap((e) => { const i = edgeInfo(w, h, e); return [i.a, i.b].filter((c): c is number => c !== null); }));
}

/** Why a piece of furniture can't stand there, or null if it can. */
export function itemProblem(int: Interior, w: number, h: number, f: number, it: Item): string | null {
  const fl = int.floors[f];
  if (!fl || it.x < 0 || it.y < 0 || it.x >= w || it.y >= h) return 'Outside the walls';
  const i = it.y * w + it.x;
  const res = reservedCell(int, w, h, f, i);
  if (res) return res === 'stairs' ? 'Keep the stairs clear' : 'Keep the front door clear';
  if (fl.items.some((q) => q.x === it.x && q.y === it.y)) return 'Something is already there';
  if (doorCells(fl, w, h).has(i)) return 'Keep the doorway clear';
  const use = BY_CH[fl.use[i]] ?? 'hall';
  if (!allowed(use, it.kind)) return use === 'hall' ? 'Choose what this room is for first' : `Not in a ${USES[use].name}`;
  return null;
}

export function addItem(int: Interior, f: number, it: Item): Interior {
  const out = cloneInterior(int);
  out.floors[f].items.push({ ...it });
  return out;
}

export const itemAt = (int: Interior, f: number, x: number, y: number) => int.floors[f]?.items.find((it) => it.x === x && it.y === y);

export function removeItem(int: Interior, f: number, x: number, y: number): Interior {
  const out = cloneInterior(int);
  out.floors[f].items = out.floors[f].items.filter((it) => it.x !== x || it.y !== y);
  return out;
}

/** The way a piece faces at a cell: its back to a wall if there is one. */
export function facing(int: Interior, w: number, h: number, f: number, x: number, y: number): 0 | 1 | 2 | 3 {
  const fl = int.floors[f];
  const k = cellEdges(w, h, x, y).findIndex((e) => !inner(w, h, e) || (fl.walls.includes(e) && !fl.doors.includes(e)));
  // Turning clockwise from above: back, right, front, left.
  return (k < 0 ? 0 : k) as 0 | 1 | 2 | 3;
}

/**
 * Fill a room with sensible furniture, up to what research allows; what's there stays. Bedrooms
 * stop at the class asked for (1 Simple … 4 Suite): most guests can't afford a Suite.
 */
export function furnish(int: Interior, w: number, h: number, f: number, cell: number, has: (topic: string) => boolean, upTo = 4): Interior {
  const out = cloneInterior(int);
  const fl = out.floors[f];
  const a = areas(fl, w, h);
  const cells = a.cells[a.of[cell]];
  const use = majority(fl.use, cells);
  const d = USES[use];
  if (use === 'hall') return out;
  const clear = doorCells(fl, w, h);
  const free = cells.filter((i) => !clear.has(i) && !reservedCell(out, w, h, f, i) && !itemAt(out, f, i % w, Math.floor(i / w)));
  const wall = (i: number) => cellEdges(w, h, i % w, Math.floor(i / w)).filter((e) => !inner(w, h, e) || (fl.walls.includes(e) && !fl.doors.includes(e))).length;
  const count = (k: ItemKind) => fl.items.filter((it) => it.kind === k && cells.includes(it.y * w + it.x)).length;
  const ok = (k: ItemKind) => !ITEMS[k].topic || has(ITEMS[k].topic!);
  let room = Math.max(1, Math.floor(cells.length * (use === 'bedroom' ? 0.75 : 0.6))) - fl.items.filter((it) => cells.includes(it.y * w + it.x)).length;
  const put = (k: ItemKind, atWall = true, spread = false): boolean => {
    if (room <= 0 || !free.length || !ok(k)) return false;
    const gap = (i: number) => fl.items.filter((it) => Math.abs(it.x - (i % w)) + Math.abs(it.y - Math.floor(i / w)) === 1).length;
    const pick = [...free].sort((p, q) => (atWall ? wall(q) - wall(p) : 0) || (spread ? gap(p) - gap(q) : 0) || p - q)[0];
    free.splice(free.indexOf(pick), 1);
    const x = pick % w;
    const y = Math.floor(pick / w);
    fl.items.push({ kind: k, x, y, rot: facing(out, w, h, f, x, y) });
    room--;
    return true;
  };
  for (const k of d.needs) if (!count(k)) put(k, k !== 'table');
  if (use === 'bedroom') {
    const enough = () => upTo < 4 && (roomAt(roomsOf(out, w, h), f, cell)?.comfort ?? 0) >= CLASSES[upTo - 1].comfort;
    // A Simple room has no bathroom: a bed, a wardrobe and a plant.
    const list: ItemKind[] = upTo === 1 ? ['wardrobe', 'plant'] : ['bath', 'wardrobe', 'desk', 'sofa', 'tv', 'minibar', 'jacuzzi', 'plant'];
    for (const k of list) if (!count(k) && (upTo === 1 || !enough())) put(k);
  }
  else {
    for (const k of d.extras) if (k !== 'piano' && k !== 'table' && !count(k)) put(k);
    if (cells.length >= 8 && !count('plant')) put('plant');
    if (cells.length >= 14 && !count('piano') && d.extras.includes('piano')) put('piano');
    // Then as many of the main thing as fit: tables, stalls, machines …
    const main: ItemKind = d.needs.includes('table') || use === 'bar' ? 'table' : d.needs[0];
    if (use !== 'reception')
      while (room > 0) {
        if (d.needs.includes('kitchen') && count('table') >= count('kitchen') * 6) {
          if (room < 3 || !put('kitchen')) break;
        } else if (!put(main, main !== 'table', main === 'table')) break;
      }
  }
  return out;
}

/** Add a floor: empty, or a copy of the one below (the front desk stays downstairs). */
export function addFloor(int: Interior, w: number, h: number, copy: boolean): Interior {
  const out = cloneInterior(int);
  const below = out.floors[out.floors.length - 1];
  if (!copy) out.floors.push(emptyFloor(w, h));
  else {
    const fl = structuredClone(below);
    fl.use = fl.use.replaceAll(USES.reception.ch, '.');
    out.floors.push(fl);
    addDoors(settle(out, w, h, out.floors.length - 1), w, h, out.floors.length - 1);
  }
  return out;
}

export function removeTopFloor(int: Interior): Interior {
  const out = cloneInterior(int);
  if (out.floors.length > 1) out.floors.pop();
  return out;
}

/** Move the stairs, on every floor at once. */
export function moveStairs(int: Interior, w: number, h: number, cell: number): { ok: true; int: Interior } | { ok: false; reason: string } {
  if (cell === (h - 1) * w + doorColumn(int, w)) return { ok: false, reason: 'Keep the front door clear' };
  if (int.floors.some((fl) => fl.items.some((it) => it.y * w + it.x === cell))) return { ok: false, reason: 'Furniture is in the way on one of the floors' };
  const out = cloneInterior(int);
  out.stairs = cell;
  out.floors.forEach((_, f) => addDoors(out, w, h, f));
  return { ok: true, int: out };
}

export type Side = 'back' | 'front' | 'left' | 'right';

/** Push a side out by a tile (by = 1), or pull it in (by = −1) if that strip is empty. */
export function resizeInterior(int: Interior, w: number, h: number, side: Side, by: 1 | -1): { ok: true; int: Interior; w: number; h: number; dx: number; dy: number } | { ok: false; reason: string } {
  const nw = w + (side === 'left' || side === 'right' ? by : 0);
  const nh = h + (side === 'back' || side === 'front' ? by : 0);
  if (Math.min(nw, nh) < MAIN_MIN) return { ok: false, reason: `At least ${MAIN_MIN}×${MAIN_MIN} tiles` };
  if (Math.max(nw, nh) > MAIN_MAX_W || Math.min(nw, nh) > MAIN_MAX_H) return { ok: false, reason: `At most ${MAIN_MAX_W}×${MAIN_MAX_H} tiles` };
  const dx = side === 'left' ? by : 0;
  const dy = side === 'back' ? by : 0;
  const keep = (x: number, y: number) => x + dx >= 0 && y + dy >= 0 && x + dx < nw && y + dy < nh;
  const old = cloneInterior(int);
  const out: Interior = { v: 2, floors: [] };
  const s = stairsCell(old);
  if (!keep(s % w, Math.floor(s / w))) return { ok: false, reason: 'Move the stairs first' };
  out.stairs = (Math.floor(s / w) + dy) * nw + (s % w) + dx;
  out.door = Math.max(0, Math.min(nw - 1, doorColumn(old, w) + dx));
  for (const fl of old.floors) {
    if (by < 0 && fl.items.some((it) => !keep(it.x, it.y))) return { ok: false, reason: 'Clear the furniture along that side first' };
    const use = Array(nw * nh).fill('.');
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (keep(x, y)) use[(y + dy) * nw + x + dx] = fl.use[y * w + x];
    const map = (e: number) => {
      const i = edgeInfo(w, h, e);
      const n = i.vertical ? edgeV(nw, i.x + dx, i.y + dy) : edgeH(nw, nh, i.x + dx, i.y + dy);
      const fits = i.vertical ? i.y + dy >= 0 && i.y + dy < nh && i.x + dx > 0 && i.x + dx < nw : i.x + dx >= 0 && i.x + dx < nw && i.y + dy > 0 && i.y + dy < nh;
      return fits ? n : -1;
    };
    // The old outer wall becomes an inside wall only where a room stood against it.
    const walls = new Set(fl.walls.map(map).filter((e) => e >= 0));
    if (by > 0)
      for (let k = 0; k < (dx || side === 'right' ? h : w); k++) {
        const [cx, cy] = side === 'left' ? [0, k] : side === 'right' ? [w - 1, k] : side === 'back' ? [k, 0] : [k, h - 1];
        if (fl.use[cy * w + cx] === '.') continue;
        walls.add(side === 'left' ? edgeV(nw, 1, k) : side === 'right' ? edgeV(nw, w, k) : side === 'back' ? edgeH(nw, nh, k, 1) : edgeH(nw, nh, k, h));
      }
    out.floors.push({ walls: [...walls].sort((p, q) => p - q), doors: fl.doors.map(map).filter((e) => e >= 0), use: use.join(''), items: fl.items.map((it) => ({ ...it, x: it.x + dx, y: it.y + dy })), ...(fl.marks ? { marks: fl.marks.filter((m) => keep(m.c % w, Math.floor(m.c / w))).map((m) => ({ ...m, c: (Math.floor(m.c / w) + dy) * nw + (m.c % w) + dx })) } : {}) });
  }
  out.floors.forEach((_, f) => addDoors(settle(out, nw, nh, f), nw, nh, f));
  const door = (nh - 1) * nw + out.door;
  if (out.stairs === door || itemAt(out, 0, out.door, nh - 1)) {
    const free = Array.from({ length: nw }, (_, x) => x).find((x) => !itemAt(out, 0, x, nh - 1) && (nh - 1) * nw + x !== out.stairs);
    if (free === undefined) return { ok: false, reason: 'Leave room for the front door' };
    out.door = free;
  }
  return { ok: true, int: out, w: nw, h: nh, dx, dy };
}

// ---------- money and checks ----------

/** What the walls and the fit-out are worth (what you've spent on them). */
export function mainValue(w: number, h: number, int: Interior): number {
  let v = w * h * SHELL_TILE + (int.floors.length - 1) * w * h * FLOOR_TILE;
  for (const fl of int.floors) {
    v += fl.walls.length * WALL_COST + fl.doors.length * DOOR_COST;
    for (const it of fl.items) v += ITEMS[it.kind].cost;
  }
  return v;
}

/** Cost of going from one plan to another: what's added at full price, less half of what goes. */
export function editCost(w: number, h: number, from: Interior, to: Interior): number {
  const parts = (int: Interior) => {
    const n = new Map<string, number>();
    const add = (k: string, by = 1) => n.set(k, (n.get(k) ?? 0) + by);
    int.floors.forEach((fl) => {
      add('wall', fl.walls.length);
      add('door', fl.doors.length);
      for (const it of fl.items) add(it.kind);
    });
    add('floor', int.floors.length);
    return n;
  };
  const price = (k: string) => (k === 'wall' ? WALL_COST : k === 'door' ? DOOR_COST : k === 'floor' ? w * h * FLOOR_TILE : ITEMS[k as ItemKind].cost);
  const a = parts(from);
  const b = parts(to);
  let cost = 0;
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const d = (b.get(k) ?? 0) - (a.get(k) ?? 0);
    cost += d * price(k) * (d > 0 ? 1 : REFUND);
  }
  return Math.round(cost);
}

/** Check a whole plan (used before saving it). */
export function validInterior(w: number, h: number, int: Interior): { ok: true } | { ok: false; reason: string } {
  const bad = (reason: string) => ({ ok: false as const, reason });
  if (!int.floors.length || int.floors.length > MAIN_MAX_FLOORS) return bad(`Up to ${MAIN_MAX_FLOORS} floors`);
  for (const [f, fl] of int.floors.entries()) {
    if (fl.use.length !== w * h || [...fl.use].some((c) => !BY_CH[c])) return bad('That plan doesn’t fit these walls');
    if (fl.walls.some((e) => e < 0 || e >= edgeCount(w, h) || !inner(w, h, e)) || fl.doors.some((e) => !fl.walls.includes(e))) return bad('That plan doesn’t fit these walls');
    const seen = new Set<number>();
    for (const it of fl.items) {
      const i = it.y * w + it.x;
      if (it.x < 0 || it.y < 0 || it.x >= w || it.y >= h || !ITEMS[it.kind]) return bad('Outside the walls');
      if (seen.has(i)) return bad('Something is already there');
      if (reservedCell(int, w, h, f, i)) return bad('Keep the door and the stairs clear');
      seen.add(i);
    }
  }
  return { ok: true };
}

/** Research a plan uses that another didn't (so old rooms stay legal). */
export function topicsAdded(from: Interior, to: Interior): string[] {
  const tally = (int: Interior) => {
    const n = new Map<string, number>();
    for (const fl of int.floors) {
      for (const it of fl.items) if (ITEMS[it.kind].topic) n.set(ITEMS[it.kind].topic!, (n.get(ITEMS[it.kind].topic!) ?? 0) + 1);
      for (const c of new Set(fl.use)) if (USES[BY_CH[c]].topic) n.set('use:' + USES[BY_CH[c]].topic, (n.get('use:' + USES[BY_CH[c]].topic) ?? 0) + 1);
    }
    return n;
  };
  const a = tally(from);
  return [...new Set([...tally(to)].filter(([k, n]) => n > (a.get(k) ?? 0)).map(([k]) => k.replace('use:', '')))];
}

// ---------- plans from before Pass 10 ----------

interface OldPiece { kind: 'room' | 'service' | 'wc' | 'food' | 'drink' | 'dessert' | 'table'; floor: number; x: number; y: number; rot: 0 | 1 }

/** Bring any saved plan up to date: old ready-made rooms become walls, a use and furniture. */
export function normaliseInterior(raw: unknown, w: number, h: number): Interior {
  const i = raw as (Partial<Interior> & { buffet?: number[]; pieces?: OldPiece[] }) | null | undefined;
  if (i && i.v === 2 && Array.isArray(i.floors)) return cloneInterior(i as Interior);
  let out = emptyInterior(w, h);
  if (!i || !Array.isArray(i.buffet) || !Array.isArray(i.pieces)) return out;
  const top = i.pieces.reduce((m, p) => Math.max(m, p.floor), 0);
  while (out.floors.length <= top) out.floors.push(emptyFloor(w, h));
  // The buffet floor: walled wherever it meets something else.
  const g = out.floors[0];
  const buffet = new Set(i.buffet);
  const use = [...g.use];
  for (const c of buffet) use[c] = USES.buffet.ch;
  g.use = use.join('');
  for (let e = 0; e < edgeCount(w, h); e++) {
    const n = edgeInfo(w, h, e);
    if (n.a !== null && n.b !== null && buffet.has(n.a) !== buffet.has(n.b)) g.walls.push(e);
  }
  const modules = { room: { w: 3, h: 2, use: 'bedroom' }, service: { w: 3, h: 2, use: 'reception' }, wc: { w: 2, h: 2, use: 'restroom' } } as const;
  for (const p of i.pieces) {
    const m = modules[p.kind as keyof typeof modules];
    if (!m) {
      out.floors[0].items.push({ kind: p.kind as ItemKind, x: p.x, y: p.y, rot: 0 });
      continue;
    }
    const [pw, ph] = p.rot ? [m.h, m.w] : [m.w, m.h];
    out = drawRoom(out, w, h, p.floor, p.x, p.y, p.x + pw - 1, p.y + ph - 1, m.use);
  }
  out.floors.forEach((fl, f) => {
    addDoors(out, w, h, f, true);
    // Old rooms had their fittings built in: one of each thing they need, clear of the doors.
    for (const r of roomsOf(out, w, h).filter((x) => x.floor === f && x.use !== 'hall' && x.use !== 'buffet')) {
      const clear = doorCells(fl, w, h);
      const spots = r.cells.filter((c) => !reservedCell(out, w, h, f, c)).sort((a, b) => (clear.has(a) ? 1 : 0) - (clear.has(b) ? 1 : 0));
      const list: ItemKind[] = r.use === 'bedroom' ? ['bed', 'wardrobe', 'desk'] : r.use === 'restroom' ? ['stall', 'stall'] : ['counter'];
      list.forEach((kind, k) => {
        if (spots[k] === undefined || (k > 0 && clear.has(spots[k]))) return;
        const x = spots[k] % w;
        const y = Math.floor(spots[k] / w);
        fl.items.push({ kind, x, y, rot: facing(out, w, h, f, x, y) });
      });
    }
  });
  return out;
}
