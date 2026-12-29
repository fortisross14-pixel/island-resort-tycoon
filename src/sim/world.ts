import { resample } from './strokes';
import { MAX_ROUTE, TRAIL_TILE_COST, activityOf, canStepOn, routeScale, routeStarts, type Landmark, type Route } from './activities';
import {
  HOTEL_KINDS,
  MAIN_MAX_H,
  MAIN_MAX_W,
  MAIN_MIN,
  REFUND,
  SHELL_TILE,
  editCost,
  emptyInterior,
  mainValue,
  normaliseInterior,
  resizeInterior,
  roomsOf,
  validInterior,
  type Interior,
  type Side as WallSide,
} from './mainBuilding';
import { toMap, inRect, nearestOnRect, nearestOnSegment, overlaps, rasterRect, rectDistance, segmentDistance, touchedTiles, type Pt, type Rect } from './geometry';
import {
  DESIGN_IDS,
  LODGES,
  MAX_DESIGNS,
  NAME_MAX,
  builtFrom,
  designCost,
  designProblem,
  lodgeOf,
  outdatedRooms,
  sameLayout,
  startingDesigns,
  type Built,
  type DesignDraft,
  type RoomDesign,
} from './designs';
import type { PriceStep } from './needs';
import { MAX_MODULES, MODULES, SIDES, moduleRect, type Module, type ModuleKind, type Side } from './modules';
import {
  zoneOf,
  BUILDINGS,
  DEMOLISH_REFUND,
  ELEVATOR_COST,
  FLOOR_COST_SHARE,
  ROOMS_PER_FLOOR,
  floorCost,
  PATH_COST,
  START_MONEY,
  footprint,
  type BuildingKind,
  type Rotation,
} from './buildings';

/**
 * The resort's map state, with every construction rule from the GDD's "The map"
 * section. This module is pure (no DOM, no Three.js) so it can be unit tested and
 * later driven by the playtest harness.
 *
 * Invariants kept by every mutating call:
 *  - every path tile is connected to the dock through other path tiles;
 *  - removing a path never takes the last one from a building (but one can be built without:
 *    guests use it once a path reaches it, see hasPath);
 *  - paths and buildings sit only on land you own.
 *
 * Gridless building (Pass 9): the tiles are now only an index (terrain, ownership, "what's
 * around here"). A path is a chain of nodes, at most one per tile, each sitting anywhere inside
 * its tile and linked to some of the eight around it. A building can stand at any point and
 * angle. Anything placed by tile (old saves, missions' own resorts, the playtest bot) is just a
 * node or a building that happens to sit in the middle.
 *
 * Land (Pass 1): the grid is divided into plots. You start with some and buy the
 * rest; prices rise with each purchase (GDD: base × 1.35 per plot owned).
 */

/** A square of sea you can buy and raise into land. */
export interface Plot {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  owned: boolean;
  /** False for plots that can never be bought (the harbour in front of the dock). */
  buyable: boolean;
}

export interface Layout {
  /** Island id (Pass 4); absent on the prototype's square maps. */
  id?: string;
  name?: string;
  size: number;
  dock: Tile;
  plots: Plot[];
  /** One terrain code per tile, row by row (see islands.ts); absent = all grass. */
  terrain?: string;
  /** One digit (0–3) per tile; absent = flat. */
  heights?: string;
  /** Plot letter per tile ('.' = none); absent = the plots' rectangles. */
  plotMap?: string;
  /** Landmarks for hikes and boat tours (Pass 4 step 3). */
  landmarks?: Landmark[];
  /** Pass 6: tiles per character of the island's text map (bigger islands); default 1. */
  upscale?: number;
  /** Where the dock was on the text map (to move a mission's prebuilt resort with it). */
  sketchDock?: Tile;
}

/** Terrain codes (see islands.ts). */
export const DEEP = 126; // '~'
const GROUND = new Set(['s', 'g', 'j', 'k'].map((c) => c.charCodeAt(0)));
const GRASS = 'g'.charCodeAt(0);
const JUNGLE = 'j'.charCodeAt(0);
const ROCK = 'k'.charCodeAt(0);
/** Clearing a jungle tile to build on it (or with the bulldozer). */
export const JUNGLE_CLEAR_COST = 150;
/** Breaking up rock with the bulldozer. */
export const ROCK_CLEAR_COST = 400;
/** Moving a building costs this share of what was spent on it (at least MIN_MOVE_COST). */
export const MOVE_SHARE = 0.1;
export const MIN_MOVE_COST = 100;
/** Height of one terrain level in tiles (used by the renderer too). */
export const LEVEL_HEIGHT = 0.45;
const PLOT_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Side of a land plot in tiles. */
export const PLOT_SIZE = 7;
export const PLOT_BASE_PRICE = 5000;
export const PLOT_PRICE_GROWTH = 1.35;

/** A fully owned square island: the original prototype map, still used by tests. */
export function squareLayout(size: number): Layout {
  return {
    size,
    dock: { x: Math.floor(size / 2), y: size - 1 },
    plots: [{ id: 0, x: 0, y: 0, w: size, h: size, owned: true, buyable: false }],
  };
}

/**
 * The game map: a 4×4 grid of 7×7 plots. The middle 2×2 (14×14 tiles) is yours to
 * start; the ring around it is for sale, except the harbour plot in front of the dock.
 */
export function gameLayout(): Layout {
  const n = 4;
  const plots: Plot[] = [];
  const dock = { x: 13, y: 20 };
  for (let py = 0; py < n; py++)
    for (let px = 0; px < n; px++) {
      const start = px >= 1 && px <= 2 && py >= 1 && py <= 2;
      const x = px * PLOT_SIZE;
      const y = py * PLOT_SIZE;
      const harbour = dock.x >= x && dock.x < x + PLOT_SIZE && y === dock.y + 1;
      plots.push({ id: py * n + px, x, y, w: PLOT_SIZE, h: PLOT_SIZE, owned: start, buyable: !start && !harbour });
    }
  return { size: n * PLOT_SIZE, dock, plots };
}

export interface Building {
  id: number;
  kind: BuildingKind;
  /** Top-left tile of the footprint. */
  x: number;
  y: number;
  rot: Rotation;
  builtDay: number;
  /** Pass 9: the exact centre and angle of a freely placed building (then `rot` is 0). */
  free?: { x: number; y: number; a: number };
  /** Pass 9: extra pieces bolted on (see modules.ts). */
  modules?: Module[];
  /** Room buildings can be stacked (Pass 1); 1 when absent. */
  floors?: number;
  elevator?: boolean;
  /** Wear (Pass 4): 100 = like new. Absent means 100. */
  condition?: number;
  /** Upgrade level (the Welcome Center, Pass 5); 1 when absent. */
  level?: number;
  /** Pass 8, Main Building: the walls you drew (rot is always 0) and the floor plan. */
  size?: { w: number; h: number };
  interior?: Interior;
  /** Pass 8, a wing inside a Main Building: its parent, and how many rooms, seats or stalls. */
  parentId?: number;
  units?: number;
  /** Pass 10, a room in a Main Building: how good it is (1–5), and its floor and first cell. */
  quality?: number;
  room?: { f: number; c: number };
  /** Pass 13: the room design it was built from (bedroom wings too). */
  design?: Built;
  /** The ground it stands on, when a design update turned it into a building of another size. */
  plot?: { w: number; h: number };
}

/**
 * Welcome Center levels: how many parties can be welcomed each month (the ferry brings no
 * more than that), and what the upgrade to that level costs.
 */
export const WELCOME_LEVELS: Array<{ parties: number; cost: number; name: string }> = [
  // Pass 8: stays are 5–30 nights, so a room sees two or three parties a month.
  { parties: 4, cost: 0, name: 'Hut' },
  { parties: 8, cost: 800, name: 'Kiosk' },
  { parties: 14, cost: 2500, name: 'Lodge' },
  { parties: 22, cost: 8000, name: 'Pavilion' },
  { parties: 32, cost: 16000, name: 'Grand Terminal' },
];

export function conditionOf(b: Building): number {
  return b.condition ?? 100;
}

/** Repairs cost this share of what was spent on the building, for a full 0 → 100 fix. */
export const REPAIR_SHARE = 0.4;

export function floorsOf(b: Building): number {
  return b.floors ?? 1;
}

/** One more floor on a room building. */
export function floorCostOf(b: Building): number {
  return b.design ? Math.round(b.design.cost * FLOOR_COST_SHARE) : floorCost(b.kind);
}

/** Everything spent on a building: its price, extra floors and an elevator. */
export function investedIn(b: Building): number {
  if (b.kind === 'mainBuilding' && b.size && b.interior) return mainValue(b.size.w, b.size.h, b.interior) + (b.modules ?? []).reduce((sum, m) => sum + MODULES[m.kind].cost, 0);
  if (b.parentId !== undefined) return 0;
  const extras = (b.modules ?? []).reduce((sum, m) => sum + MODULES[m.kind].cost, 0);
  return (b.design?.cost ?? BUILDINGS[b.kind].cost) + (floorsOf(b) - 1) * floorCostOf(b) + (b.elevator ? ELEVATOR_COST : 0) + extras;
}

export interface Tile {
  x: number;
  y: number;
}

export type Result = { ok: true } | { ok: false; reason: string };

export interface WorldSnapshot {
  /** 2: prototype maps (flat, rectangular plots); 3: islands with terrain (Pass 4). */
  version: 2 | 3;
  layout: Layout;
  size: number;
  money: number;
  day: number;
  nextId: number;
  paths: number[];
  buildings: Building[];
  /** Trails and boat routes, one per activity hub (Pass 4 step 3). */
  routes?: Route[];
  /** Tiles tagged as beach area (Pass 5). */
  beach?: number[];
  /** Pass 9: per path tile, its node's offset from the tile's middle (hundredths) and its links. */
  nodes?: { dx: number[]; dy: number[]; links: number[] };
  /** Pass 13: the room designs. */
  designs?: RoomDesign[];
}

/** Pass 9: a stroke of the path tool, worked out but not yet built. */
export interface PathPlan {
  /** Nodes to add, in order, and the point each sits at. */
  add: Array<Tile & { px: number; py: number }>;
  links: Array<[Tile, Tile]>;
  /** Every point along the way, reused nodes included, for the preview. */
  line: Pt[];
  cost: number;
  /** Why it stops short of where the stroke went, if it does. */
  stopped: string | null;
}

const OK: Result = { ok: true };
const fail = (reason: string): Result => ({ ok: false, reason });

const NEIGHBOURS: ReadonlyArray<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** The eight ways a path node can link; a direction's opposite is its index ^ 1. */
export const LINK_DIRS: ReadonlyArray<[number, number]> = [...NEIGHBOURS, [1, 1], [-1, -1], [1, -1], [-1, 1]];

/** Half the width of a footpath, in tiles. */
export const PATH_HALF = 0.36;
/** A building needs a path at most this far from its walls; a short walkway joins them. */
export const ACCESS_REACH = 1.6;
/** Levelling a tile of sloping ground under a new building. */
export const LEVEL_COST = 60;
/** A path stroke starts from a node at most this far away. */
const PATH_SNAP = 1.3;

export class World {
  size: number;
  layout: Layout;
  money: number;
  day = 1;
  private nextId = 1;
  /** Path flag per tile, indexed y * size + x. */
  private paths: Uint8Array;
  /** Pass 9: each node's offset from its tile's middle, and a bit per LINK_DIRS it joins. */
  private nodeDx: Float32Array;
  private nodeDy: Float32Array;
  private links: Uint8Array;
  /** Building id per tile, 0 = none. */
  private occ: Int32Array;
  /** Land flag per tile (inside an owned plot). */
  private land: Uint8Array;
  /** Terrain code per tile (char code). Jungle turns to grass where you build. */
  private terrain!: Uint8Array;
  private heights!: Uint8Array;
  /** Plot id per tile, -1 for none. */
  private plotIdx!: Int16Array;
  /** Plot ids that share an edge with each plot. */
  private plotNeighbours = new Map<number, Set<number>>();
  private buildingsById = new Map<number, Building>();
  /** Activity routes by hub id. */
  private routesByHub = new Map<number, Route>();
  /** Beach-area flag per tile (Pass 5). */
  private beach = new Uint8Array(0);
  /** Room designs (Pass 13); empty until ensureDesigns, as in older saves and tests. */
  designs: RoomDesign[] = [];
  /** Extra rule from outside the map, e.g. research unlocks (set by the Sim). */
  gate: ((kind: BuildingKind) => Result) | null = null;
  /** The same for a design's furniture: one from another resort may hold things you can't have here. */
  furnitureGate: ((d: RoomDesign) => Result) | null = null;
  private listeners = new Set<() => void>();
  private moneyListeners = new Set<() => void>();

  /** `new World(10)` is a fully owned 10×10 island; pass a layout for the plotted game map. */
  constructor(size: number | Layout = 10, money = START_MONEY) {
    const layout = typeof size === 'number' ? squareLayout(size) : size;
    this.layout = structuredClone(layout);
    this.size = layout.size;
    this.money = money;
    this.paths = new Uint8Array(0);
    this.nodeDx = new Float32Array(0);
    this.nodeDy = new Float32Array(0);
    this.links = new Uint8Array(0);
    this.occ = new Int32Array(0);
    this.land = new Uint8Array(0);
    this.applyLayout(this.layout);
    const dock = this.dock;
    this.setNode(dock.x, dock.y);
  }

  /** Size the grids for a layout and decode its terrain, heights and plots. */
  private applyLayout(layout: Layout): void {
    this.layout = layout;
    this.size = layout.size;
    const cells = this.size * this.size;
    if (this.paths.length !== cells) {
      this.paths = new Uint8Array(cells);
      this.nodeDx = new Float32Array(cells);
      this.nodeDy = new Float32Array(cells);
      this.links = new Uint8Array(cells);
      this.occ = new Int32Array(cells);
      this.land = new Uint8Array(cells);
    }
    this.terrain = new Uint8Array(cells).fill(GRASS);
    if (this.beach.length !== cells) this.beach = new Uint8Array(cells);
    this.heights = new Uint8Array(cells);
    this.plotIdx = new Int16Array(cells).fill(-1);
    if (layout.terrain) for (let i = 0; i < cells; i++) this.terrain[i] = layout.terrain.charCodeAt(i);
    if (layout.heights) for (let i = 0; i < cells; i++) this.heights[i] = layout.heights.charCodeAt(i) - 48;
    if (layout.plotMap)
      for (let i = 0; i < cells; i++) {
        const c = layout.plotMap[i];
        if (c !== '.') this.plotIdx[i] = PLOT_LETTERS.indexOf(c);
      }
    else
      for (const p of layout.plots)
        for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) this.plotIdx[this.idx(x, y)] = p.id;
    this.plotNeighbours.clear();
    for (const p of layout.plots) this.plotNeighbours.set(p.id, new Set());
    for (let y = 0; y < this.size; y++)
      for (let x = 0; x < this.size; x++) {
        const a = this.plotIdx[this.idx(x, y)];
        if (a < 0) continue;
        for (const [dx, dy] of [
          [1, 0],
          [0, 1],
        ]) {
          if (!this.inBounds(x + dx, y + dy)) continue;
          const b = this.plotIdx[this.idx(x + dx, y + dy)];
          if (b >= 0 && b !== a) {
            this.plotNeighbours.get(a)?.add(b);
            this.plotNeighbours.get(b)?.add(a);
          }
        }
      }
    this.rebuildLand();
  }

  /** A new game on the prototype's plotted square map (the playtest harness and tests use it). */
  static newGame(money = START_MONEY): World {
    return new World(gameLayout(), money);
  }

  /** A new game on an authored island (Pass 4). */
  static onIsland(layout: Layout, money = START_MONEY): World {
    return new World(layout, money);
  }

  /** The dock's landing tile, on the edge nearest the camera. It is always a path. */
  get dock(): Tile {
    return { ...this.layout.dock };
  }

  get plots(): Plot[] {
    return this.layout.plots;
  }

  private rebuildLand(): void {
    const owned = new Set(this.layout.plots.filter((p) => p.owned).map((p) => p.id));
    for (let i = 0; i < this.land.length; i++) this.land[i] = owned.has(this.plotIdx[i]) && GROUND.has(this.terrain[i]) ? 1 : 0;
  }

  private list: Building[] | null = null;

  /** Every building, in the order they were built. Don't change the array. */
  get buildings(): Building[] {
    return (this.list ??= [...this.buildingsById.values()]);
  }

  private putBuilding(b: Building): void {
    this.buildingsById.set(b.id, b);
    this.list = null;
  }

  private dropBuilding(id: number): void {
    this.buildingsById.delete(id);
    this.list = null;
  }

  /** Mark the tiles buildings and their modules stand on. */
  private syncOcc(): void {
    this.occ.fill(0);
    const solid = this.buildings.filter((b) => b.parentId === undefined);
    for (const b of solid)
      for (const r of this.rectsOf(b).slice(1))
        for (const t of rasterRect(r)) if (this.inBounds(t.x, t.y)) this.occ[this.idx(t.x, t.y)] = b.id;
    // The buildings themselves last: they win a tile they share with a neighbour's terrace.
    for (const b of solid) for (const t of this.tilesOf(b)) if (this.inBounds(t.x, t.y)) this.occ[this.idx(t.x, t.y)] = b.id;
  }

  /** Buildings on jungle clear it, and level the ground they stand on. */
  private settle(b: Building): void {
    const level = b.free ? this.heightAt(Math.floor(b.free.x), Math.floor(b.free.y)) : null;
    for (const t of this.rectsOf(b).flatMap((r, i) => (i === 0 ? this.tilesOf(b) : rasterRect(r)))) {
      if (!this.inBounds(t.x, t.y)) continue;
      const i = this.idx(t.x, t.y);
      if (this.terrain[i] === JUNGLE) this.terrain[i] = GRASS;
      if (level !== null && !this.paths[i]) this.heights[i] = level;
    }
    this.syncOcc();
  }

  building(id: number): Building | undefined {
    return this.buildingsById.get(id);
  }

  // ---------- queries ----------

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.size && y < this.size;
  }

  /** Owned land you can build on. */
  isLand(x: number, y: number): boolean {
    return this.inBounds(x, y) && this.land[this.idx(x, y)] === 1;
  }

  /** Terrain code at a tile ('~' outside the map). */
  terrainAt(x: number, y: number): string {
    return this.inBounds(x, y) ? String.fromCharCode(this.terrain[this.idx(x, y)]) : '~';
  }

  /** Terrain level 0–3 (0 for water and outside the map). */
  heightAt(x: number, y: number): number {
    return this.inBounds(x, y) ? this.heights[this.idx(x, y)] : 0;
  }

  /** Any land, owned or not (sand, grass, jungle, rock). */
  isGround(x: number, y: number): boolean {
    return this.inBounds(x, y) && GROUND.has(this.terrain[this.idx(x, y)]);
  }

  isWater(x: number, y: number): boolean {
    return !this.isGround(x, y);
  }

  /** Water for the shore rule. On the prototype's square maps, land you don't own is still sea. */
  private isShore(x: number, y: number): boolean {
    return this.isWater(x, y) || (!this.layout.terrain && !this.isLand(x, y));
  }

  /** Plot id at a tile, or -1. */
  plotIdAt(x: number, y: number): number {
    return this.inBounds(x, y) ? this.plotIdx[this.idx(x, y)] : -1;
  }

  /** Do two neighbouring path nodes join up? */
  linked(ax: number, ay: number, bx: number, by: number): boolean {
    if (!this.isPath(ax, ay)) return false;
    const d = LINK_DIRS.findIndex(([dx, dy]) => dx === bx - ax && dy === by - ay);
    return d >= 0 && (this.links[this.idx(ax, ay)] & (1 << d)) !== 0;
  }

  /** The nodes a path node joins, as bits over LINK_DIRS. */
  linkBits(x: number, y: number): number {
    return this.isPath(x, y) ? this.links[this.idx(x, y)] : 0;
  }

  /** Where a tile's path node sits on the map. */
  nodePos(t: Tile): Pt {
    if (!this.inBounds(t.x, t.y)) return { x: t.x + 0.5, y: t.y + 0.5 };
    const i = this.idx(t.x, t.y);
    return { x: t.x + 0.5 + this.nodeDx[i], y: t.y + 0.5 + this.nodeDy[i] };
  }

  private setNode(x: number, y: number, px = x + 0.5, py = y + 0.5): void {
    const i = this.idx(x, y);
    this.paths[i] = 1;
    this.nodeDx[i] = Math.round(Math.max(-0.49, Math.min(0.49, px - x - 0.5)) * 100) / 100;
    this.nodeDy[i] = Math.round(Math.max(-0.49, Math.min(0.49, py - y - 0.5)) * 100) / 100;
    this.links[i] = 0;
  }

  private clearNode(x: number, y: number): void {
    const i = this.idx(x, y);
    LINK_DIRS.forEach(([dx, dy], d) => {
      if (this.links[i] & (1 << d)) this.links[this.idx(x + dx, y + dy)] &= ~(1 << (d ^ 1));
    });
    this.paths[i] = 0;
    this.links[i] = 0;
    this.nodeDx[i] = 0;
    this.nodeDy[i] = 0;
  }

  /** Join two neighbouring nodes, if it's no steeper than one level. */
  private link(a: Tile, b: Tile): boolean {
    const d = LINK_DIRS.findIndex(([dx, dy]) => dx === b.x - a.x && dy === b.y - a.y);
    if (d < 0 || !this.isPath(a.x, a.y) || !this.isPath(b.x, b.y)) return false;
    if (Math.abs(this.heightAt(a.x, a.y) - this.heightAt(b.x, b.y)) > 1) return false;
    this.links[this.idx(a.x, a.y)] |= 1 << d;
    this.links[this.idx(b.x, b.y)] |= 1 << (d ^ 1);
    return true;
  }

  /** Join a node to the ones beside it, the way paths laid tile by tile do. */
  private linkSides(x: number, y: number): void {
    for (const [dx, dy] of NEIGHBOURS) if (this.isPath(x + dx, y + dy)) this.link({ x, y }, { x: x + dx, y: y + dy });
  }

  isPath(x: number, y: number): boolean {
    return this.inBounds(x, y) && this.paths[this.idx(x, y)] === 1;
  }

  buildingAt(x: number, y: number): Building | undefined {
    if (!this.inBounds(x, y)) return undefined;
    const id = this.occ[this.idx(x, y)];
    return id ? this.buildingsById.get(id) : undefined;
  }

  isFree(x: number, y: number): boolean {
    return this.isLand(x, y) && !this.isPath(x, y) && !this.buildingAt(x, y);
  }

  // ---------- land plots ----------

  plotAt(x: number, y: number): Plot | undefined {
    const id = this.plotIdAt(x, y);
    return id < 0 ? undefined : this.layout.plots.find((p) => p.id === id);
  }

  /** Land tiles in a plot (prices scale with it). */
  plotTiles(id: number): Tile[] {
    const out: Tile[] = [];
    for (let y = 0; y < this.size; y++)
      for (let x = 0; x < this.size; x++) if (this.plotIdx[this.idx(x, y)] === id && this.isGround(x, y)) out.push({ x, y });
    return out;
  }

  /** Plots bought so far (not counting the ones you started with). */
  get plotsBought(): number {
    return this.layout.plots.filter((p) => p.owned && p.buyable).length;
  }

  /** Price of the next standard (7×7) plot: rises with each one you own. */
  get plotPrice(): number {
    return Math.round((PLOT_BASE_PRICE * PLOT_PRICE_GROWTH ** this.plotsBought) / 50) * 50;
  }

  /** Price of a given plot: the standard price scaled by its land area. */
  priceOf(id: number): number {
    const tiles = this.plotTiles(id).length;
    // On an upscaled island a plot has k² times the tiles: price it by the land it was drawn as.
    const k = this.layout.upscale ?? 1;
    const base = PLOT_BASE_PRICE * PLOT_PRICE_GROWTH ** this.plotsBought * (tiles / (k * k) / (PLOT_SIZE * PLOT_SIZE));
    return Math.max(500, Math.round(base / 50) * 50);
  }

  /** The cheapest plot you could buy next, or null when none is next to your land. */
  get nextPlotPrice(): number | null {
    const prices = this.layout.plots.filter((p) => !p.owned && p.buyable && this.touchesOwned(p.id)).map((p) => this.priceOf(p.id));
    return prices.length ? Math.min(...prices) : null;
  }

  private touchesOwned(id: number): boolean {
    const n = this.plotNeighbours.get(id);
    return !!n && this.layout.plots.some((q) => q.owned && n.has(q.id));
  }

  canBuyPlot(id: number): Result {
    const p = this.layout.plots.find((q) => q.id === id);
    if (!p) return fail('No plot there');
    if (p.owned) return fail('You already own this land');
    if (!p.buyable) return fail('The harbour stays open water');
    if (!this.touchesOwned(p.id)) return fail('Buy land next to your island first');
    if (this.money < this.priceOf(p.id)) return fail('Not enough coins');
    return OK;
  }

  buyPlot(id: number): Result & { plot?: Plot } {
    const check = this.canBuyPlot(id);
    if (!check.ok) return check;
    const p = this.layout.plots.find((q) => q.id === id)!;
    this.money -= this.priceOf(p.id);
    p.owned = true;
    this.rebuildLand();
    this.emit();
    return { ok: true, plot: p };
  }

  pathTiles(): Tile[] {
    const out: Tile[] = [];
    for (let y = 0; y < this.size; y++)
      for (let x = 0; x < this.size; x++) if (this.isPath(x, y)) out.push({ x, y });
    return out;
  }

  /** A building's width and depth on the map (a Main Building's drawn walls; a wing's parent's). */
  sizeOf(b: Building): { w: number; h: number } {
    if (b.parentId !== undefined) {
      const p = this.buildingsById.get(b.parentId);
      if (p) return this.sizeOf(p);
    }
    if (b.plot) return b.rot % 2 ? { w: b.plot.h, h: b.plot.w } : { ...b.plot };
    return b.size ? { ...b.size } : footprint(b.kind, b.rot);
  }

  /** The tiles a building stands on (a wing shares its Main Building's). */
  tilesOf(b: Building): Tile[] {
    const p = b.parentId !== undefined ? this.buildingsById.get(b.parentId) : undefined;
    const at = p ?? b;
    if (at.free) return rasterRect(this.rectOf(at));
    const { w, h } = this.sizeOf(at);
    const out: Tile[] = [];
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) out.push({ x: at.x + dx, y: at.y + dy });
    return out;
  }

  /** Where a building stands: its centre, size and angle (a wing's is its Main Building's). */
  rectOf(b: Building): Rect {
    const p = b.parentId !== undefined ? this.buildingsById.get(b.parentId) : undefined;
    const at = p ?? b;
    if (at.free) return { ...at.free, ...(at.size ?? at.plot ?? { w: BUILDINGS[at.kind].w, h: BUILDINGS[at.kind].h }) };
    const s = this.sizeOf(at);
    const centre = { x: at.x + s.w / 2, y: at.y + s.h / 2 };
    if (at.size) return { ...centre, ...at.size, a: 0 };
    return { ...centre, ...(at.plot ?? { w: BUILDINGS[at.kind].w, h: BUILDINGS[at.kind].h }), a: -at.rot * (Math.PI / 2) };
  }

  /** The building and the modules that stand beside it. */
  rectsOf(b: Building): Rect[] {
    const base = this.rectOf(b);
    const out = [base];
    for (const m of b.modules ?? []) {
      const r = moduleRect(base, m);
      if (r) out.push(r);
    }
    return out;
  }

  /** The building standing at an exact point (modules count), or none. */
  buildingAtPoint(px: number, py: number, margin = 0): Building | undefined {
    let best: Building | undefined;
    for (const b of this.buildings)
      if (b.parentId === undefined && this.rectsOf(b).some((r) => inRect(r, px, py, margin))) {
        // Small things win over the big building they lean on.
        if (!best || BUILDINGS[b.kind].decor) best = b;
      }
    return best;
  }

  /** Path nodes guests can reach a building from. */
  accessOf(b: Building): Tile[] {
    const p = b.parentId !== undefined ? this.buildingsById.get(b.parentId) : undefined;
    const at = p ?? b;
    return at.free ? this.nodesNear(this.rectOf(at), this.heightAt(Math.floor(at.free.x), Math.floor(at.free.y))) : this.accessTiles(this.tilesOf(at));
  }

  /**
   * Can guests walk to it? Decoration needs no path, and beach services only need the beach to
   * have one. A wing goes by its Main Building.
   */
  hasPath(b: Building): boolean {
    const def = BUILDINGS[b.kind];
    if (def.family === 'decor') return true;
    if (def.passive) return this.beachReached();
    return this.accessOf(b).length > 0;
  }

  /** Path nodes within walkway reach of a rectangle, and at most one level from it. */
  private nodesNear(r: Rect, level: number, reach = ACCESS_REACH): Tile[] {
    const span = Math.ceil(Math.hypot(r.w, r.h) / 2 + reach);
    const out: Array<Tile & { d: number }> = [];
    for (let y = Math.floor(r.y) - span; y <= r.y + span; y++)
      for (let x = Math.floor(r.x) - span; x <= r.x + span; x++) {
        if (!this.isPath(x, y) || Math.abs(this.heightAt(x, y) - level) > 1) continue;
        const n = this.nodePos({ x, y });
        const d = rectDistance(r, n.x, n.y);
        if (d <= reach) out.push({ x, y, d });
      }
    // A long wall can reach many nodes; the closest few are its doors.
    return out.sort((a, b) => a.d - b.d).slice(0, 8).map(({ x, y }) => ({ x, y }));
  }

  /** Where guests step in when they come from a path node: at the nearest wall. */
  doorPoint(b: Building, from: Tile): Pt {
    const n = this.nodePos(from);
    const r = this.rectOf(b);
    return nearestOnRect({ ...r, w: r.w + 0.1, h: r.h + 0.1 }, n.x, n.y);
  }

  /** The wings of a Main Building. */
  wingsOf(id: number): Building[] {
    return this.buildings.filter((b) => b.parentId === id);
  }

  // ---------- the Main Building (Pass 8) ----------

  /** Walls drawn from one corner tile to the other. */
  canPlaceMain(x0: number, y0: number, x1: number, y1: number): Result & { cost?: number } {
    const x = Math.min(x0, x1);
    const y = Math.min(y0, y1);
    const w = Math.abs(x1 - x0) + 1;
    const h = Math.abs(y1 - y0) + 1;
    if (this.buildings.some((b) => b.kind === 'mainBuilding')) return fail('One Main Building per resort');
    if (w < MAIN_MIN || h < MAIN_MIN) return fail(`At least ${MAIN_MIN}×${MAIN_MIN} tiles`);
    if (Math.max(w, h) > MAIN_MAX_W || Math.min(w, h) > MAIN_MAX_H) return fail(`At most ${MAIN_MAX_W}×${MAIN_MAX_H} tiles`);
    const tiles: Tile[] = [];
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) tiles.push({ x: x + dx, y: y + dy });
    const level = this.heightAt(x, y);
    for (const t of tiles) {
      if (!this.inBounds(t.x, t.y) || !this.isGround(t.x, t.y)) return fail('That’s water');
      if (!this.isLand(t.x, t.y)) return fail('Buy this land first');
      if (this.isPath(t.x, t.y)) return fail('Blocked by a path');
      if (this.buildingAt(t.x, t.y)) return fail('Blocked by a building');
      if (this.isBeach(t.x, t.y)) return fail('Not on the beach area');
      if (this.terrainAt(t.x, t.y) === 'k') return fail('Clear the rocks first');
      if (this.heightAt(t.x, t.y) !== level) return fail('Needs flat ground');
    }
    const cost = w * h * SHELL_TILE;
    if (this.money < cost) return fail('Not enough coins');
    return { ok: true, cost };
  }

  placeMain(x0: number, y0: number, x1: number, y1: number): Result & { building?: Building } {
    const check = this.canPlaceMain(x0, y0, x1, y1);
    if (!check.ok) return check;
    const x = Math.min(x0, x1);
    const y = Math.min(y0, y1);
    const w = Math.abs(x1 - x0) + 1;
    const h = Math.abs(y1 - y0) + 1;
    const b: Building = { id: this.nextId++, kind: 'mainBuilding', x, y, rot: 0, builtDay: this.day, size: { w, h }, interior: emptyInterior(w, h), floors: 1 };
    this.money -= check.cost!;
    this.putBuilding(b);
    this.settle(b);
    this.emit();
    return { ok: true, building: b };
  }

  /** The wings a floor plan asks for: bedrooms by class, and one for every other working room. */
  private wantedWings(b: Building): Array<{ kind: BuildingKind; units: number; design?: Built; quality?: number; room?: { f: number; c: number }; cells?: number[] }> {
    const rooms = roomsOf(b.interior!, b.size!.w, b.size!.h).filter((r) => r.works && r.kind);
    // Rooms of one class run together, but each design apart: it has its own price.
    const beds = HOTEL_KINDS.flatMap((kind) => {
      const all = rooms.filter((r) => r.kind === kind);
      return [undefined, ...this.designs.map((d) => d.id)].map((id) => {
        const of = all.filter((r) => (this.design(r.design?.d) ? r.design!.d : undefined) === id);
        const comfort = Math.floor(of.reduce((n, r) => n + r.comfort, 0) / Math.max(1, of.length));
        return { kind, units: of.length, ...(id !== undefined ? { design: { id, v: 0, cost: 0, comfort } } : {}) };
      });
    });
    return [
      ...beds.filter((x) => x.units > 0),
      ...rooms.filter((r) => r.use !== 'bedroom').map((r) => ({ kind: r.kind!, units: r.units, quality: r.quality, room: { f: r.floor, c: r.cells[0] }, cells: r.cells })),
    ];
  }

  /** Bring a Main Building's wings in line with its floor plan, keeping the ones that carry on. */
  private syncWings(b: Building): void {
    const left = this.wingsOf(b.id);
    const make: Array<ReturnType<World['wantedWings']>[number]> = [];
    for (const want of this.wantedWings(b)) {
      // The same room as before: same kind, and its name-tag cell is still inside.
      const k = left.findIndex((x) => x.kind === want.kind && x.design?.id === want.design?.id && (!want.cells || !x.room || (x.room.f === want.room!.f && want.cells.includes(x.room.c))));
      if (k < 0) {
        make.push(want);
        continue;
      }
      const [wing] = left.splice(k, 1);
      wing.units = want.units;
      if (want.design) wing.design = want.design;
      if (want.room) {
        wing.quality = want.quality;
        wing.room = want.room;
      }
    }
    for (const x of left) this.dropBuilding(x.id);
    for (const { kind, units, quality, room, design } of make)
      this.putBuilding({ id: this.nextId++, kind, x: b.x, y: b.y, rot: 0, builtDay: this.day, parentId: b.id, units, condition: b.condition, ...(room ? { quality, room } : {}), ...(design ? { design } : {}) });
  }

  /**
   * Change a Main Building's floor plan: pay for what's added, get half back for what's taken
   * out (or `exact` coins: undoing an edit), then bring its wings in line.
   */
  setInterior(id: number, next: Interior, exact?: number): Result & { cost?: number } {
    const b = this.buildingsById.get(id);
    if (!b || b.kind !== 'mainBuilding' || !b.size || !b.interior) return fail('No Main Building there');
    const { w, h } = b.size;
    const valid = validInterior(w, h, next);
    if (!valid.ok) return valid;
    const cost = exact ?? editCost(w, h, b.interior, next);
    if (cost > 0 && this.money < cost) return fail('Not enough coins');
    this.money -= cost;
    b.interior = structuredClone(next);
    b.floors = next.floors.length;
    this.syncWings(b);
    this.emit();
    return { ok: true, cost };
  }

  /** Push a Main Building's wall out by a tile, or pull it in. */
  resizeMain(id: number, side: WallSide, by: 1 | -1): Result & { cost?: number } {
    const b = this.buildingsById.get(id);
    if (!b || b.kind !== 'mainBuilding' || !b.size || !b.interior) return fail('No Main Building there');
    const r = resizeInterior(b.interior, b.size.w, b.size.h, side, by);
    if (!r.ok) return r;
    const was = this.rectOf(b);
    const shift = by / 2;
    const c = toMap(was, side === 'left' ? -shift : side === 'right' ? shift : 0, side === 'back' ? -shift : side === 'front' ? shift : 0);
    const rect: Rect = { ...c, w: r.w, h: r.h, a: was.a };
    const level = this.heightAt(Math.floor(was.x), Math.floor(was.y));
    if (by > 0) {
      const ground = this.groundFor(rect, level, b);
      if (!ground.ok) return ground;
      if (rasterRect(rect).some((t) => this.isBeach(t.x, t.y))) return fail('Not on the beach area');
    } else if (this.hasPath(b) && !this.nodesNear(rect, level).length) return fail('Must be near a path');
    const d = mainValue(r.w, r.h, r.int) - mainValue(b.size.w, b.size.h, b.interior);
    const cost = d > 0 ? d : Math.round(d * REFUND);
    if (cost > 0 && this.money < cost) return fail('Not enough coins');
    this.money -= cost;
    // Rooms keep their wings: move the name tags along with the cells.
    for (const x of this.wingsOf(id)) if (x.room) x.room = { f: x.room.f, c: (Math.floor(x.room.c / b.size.w) + r.dy) * r.w + (x.room.c % b.size.w) + r.dx };
    b.size = { w: r.w, h: r.h };
    b.interior = r.int;
    Object.assign(b, this.anchor(rect), { free: { x: rect.x, y: rect.y, a: rect.a } });
    this.syncWings(b);
    this.settle(b);
    this.emit();
    return { ok: true, cost };
  }

  /** Tiles covered by a footprint placed at (x, y). */
  footprintTiles(kind: BuildingKind, x: number, y: number, rot: Rotation): Tile[] {
    const { w, h } = footprint(kind, rot);
    const out: Tile[] = [];
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) out.push({ x: x + dx, y: y + dy });
    return out;
  }

  /**
   * Path tiles orthogonally adjacent to a footprint and at most one level away from it.
   * Guests enter from these (M2).
   */
  accessTiles(tiles: Tile[]): Tile[] {
    const inside = new Set(tiles.map((t) => this.idx(t.x, t.y)));
    const seen = new Set<number>();
    const out: Tile[] = [];
    for (const t of tiles)
      for (const [dx, dy] of NEIGHBOURS) {
        const nx = t.x + dx;
        const ny = t.y + dy;
        if (!this.isPath(nx, ny)) continue;
        if (Math.abs(this.heightAt(nx, ny) - this.heightAt(t.x, t.y)) > 1) continue;
        const i = this.idx(nx, ny);
        if (inside.has(i) || seen.has(i)) continue;
        seen.add(i);
        out.push({ x: nx, y: ny });
      }
    return out;
  }

  // ---------- buildings ----------

  canPlaceBuilding(kind: BuildingKind, x: number, y: number, rot: Rotation, moving?: Building): Result {
    const gate = moving ? null : this.gate?.(kind);
    if (gate && !gate.ok) return gate;
    const tiles = moving?.plot ? this.tilesOf({ ...moving, x, y, rot, free: undefined }) : this.footprintTiles(kind, x, y, rot);
    const level = this.heightAt(x, y);
    for (const t of tiles) {
      if (!this.inBounds(t.x, t.y)) return fail('Outside the island');
      if (!this.isGround(t.x, t.y)) return fail('That’s water');
      if (!this.isLand(t.x, t.y)) return fail('Buy this land first');
      if (this.terrain[this.idx(t.x, t.y)] === ROCK) return fail('Too rocky to build');
      if (this.heightAt(t.x, t.y) !== level) return fail('Needs flat ground');
      if (this.isPath(t.x, t.y)) return fail('Blocked by a path');
      const other = this.buildingAt(t.x, t.y);
      if (other && other !== moving) return fail('Blocked by a building');
    }
    const def = BUILDINGS[kind];
    // The beach area (Pass 5): beach buildings on it, inland ones off it.
    const zone = zoneOf(kind);
    if (zone === 'beach' && !tiles.every((t) => this.isBeach(t.x, t.y))) return fail('Goes on the beach area');
    if (zone === 'inland' && tiles.some((t) => this.isBeach(t.x, t.y))) return fail('Not on the beach area');
    // It may stand without a path for now, but guests may be using one that's moved.
    if (moving && this.losesPath(moving, this.accessTiles(tiles))) return fail('Must touch a path');
    if (def.decor?.sand && !tiles.every((t) => this.terrainAt(t.x, t.y) === 's' || !this.layout.terrain)) return fail('Goes on the sand');
    if (BUILDINGS[kind].coast && !tiles.some((t) => NEIGHBOURS.some(([dx, dy]) => this.isShore(t.x + dx, t.y + dy))))
      return fail('Must be on the shore');
    const cost = moving ? this.moveCost(moving.id) + this.buildCost(kind, x, y, rot) - BUILDINGS[kind].cost : this.buildCost(kind, x, y, rot);
    if (this.money < cost) return fail('Not enough coins');
    return OK;
  }

  private losesPath(b: Building, now: Tile[]): boolean {
    const def = BUILDINGS[b.kind];
    return def.family !== 'decor' && !def.passive && !now.length && this.hasPath(b);
  }

  // ---------- gridless building (Pass 9) ----------

  /** Is the ground under a rectangle fit to build on? `ignore` is the building being moved. */
  private groundFor(r: Rect, level: number, ignore?: Building): Result {
    for (const t of touchedTiles(r)) {
      if (!this.inBounds(t.x, t.y)) return fail('Outside the island');
      if (!this.isGround(t.x, t.y)) return fail('That’s water');
      if (!this.isLand(t.x, t.y)) return fail('Buy this land first');
      if (this.terrain[this.idx(t.x, t.y)] === ROCK) return fail('Too rocky to build');
      if (Math.abs(this.heightAt(t.x, t.y) - level) > 1) return fail('Too steep here');
    }
    if (this.landmarks.some((l) => inRect(r, l.x + 0.5, l.y + 0.5))) return fail('That’s a landmark: it stays');
    if (this.pathWithin(r, PATH_HALF - 0.08)) return fail('Blocked by a path');
    for (const b of this.buildings)
      if (b !== ignore && b.parentId === undefined && this.rectsOf(b).some((q) => overlaps(q, r))) return fail('Blocked by a building');
    return OK;
  }

  /** Does any footpath come closer to a rectangle than `gap`? */
  private pathWithin(r: Rect, gap: number): boolean {
    const span = Math.ceil(Math.hypot(r.w, r.h) / 2 + gap) + 1;
    for (let y = Math.floor(r.y) - span; y <= r.y + span; y++)
      for (let x = Math.floor(r.x) - span; x <= r.x + span; x++) {
        if (!this.isPath(x, y)) continue;
        const a = this.nodePos({ x, y });
        if (rectDistance(r, a.x, a.y) < gap) return true;
        const bits = this.links[this.idx(x, y)];
        for (let d = 0; d < 8; d += 2) {
          if (!(bits & (1 << d))) continue;
          const b = this.nodePos({ x: x + LINK_DIRS[d][0], y: y + LINK_DIRS[d][1] });
          if (segmentDistance(r, a.x, a.y, b.x, b.y) < gap) return true;
        }
      }
    return false;
  }

  /** The rectangle a building would cover with its centre at (cx, cy), modules left out. */
  freeRect(kind: BuildingKind, cx: number, cy: number, a: number, size?: { w: number; h: number }): Rect {
    return { x: cx, y: cy, w: size?.w ?? BUILDINGS[kind].w, h: size?.h ?? BUILDINGS[kind].h, a };
  }

  /** Clearing jungle and levelling slopes under a rectangle. */
  groundworkCost(r: Rect): number {
    const level = this.heightAt(Math.floor(r.x), Math.floor(r.y));
    let cost = 0;
    for (const t of rasterRect(r)) {
      if (this.terrainAt(t.x, t.y) === 'j') cost += JUNGLE_CLEAR_COST;
      if (this.heightAt(t.x, t.y) !== level) cost += LEVEL_COST;
    }
    return cost;
  }

  /** What putting a building here costs (moving it, if it's one you already have). */
  freeCost(kind: BuildingKind, cx: number, cy: number, a: number, moving?: Building, design?: number): number {
    const work = this.groundworkCost(this.freeRect(kind, cx, cy, a, moving?.plot));
    const d = this.design(design);
    return work + (moving ? this.moveCost(moving.id) : d ? designCost(d) : BUILDINGS[kind].cost);
  }

  /** Can a building stand with its centre at any point and at any angle? */
  canPlaceFree(kind: BuildingKind, cx: number, cy: number, a: number, moving?: Building, design?: number): Result {
    const drawn = this.design(design);
    if (drawn) kind = lodgeOf(drawn);
    const gate = moving ? null : drawn ? this.designGate(drawn) : this.gate?.(kind);
    if (gate && !gate.ok) return gate;
    const def = BUILDINGS[kind];
    const r = this.freeRect(kind, cx, cy, a, moving?.plot);
    const level = this.heightAt(Math.floor(cx), Math.floor(cy));
    const ground = this.groundFor(r, level, moving);
    if (!ground.ok) return ground;
    for (const m of moving?.modules ?? []) {
      const q = moduleRect(r, m);
      const ok = q ? this.groundFor(q, level, moving) : OK;
      if (!ok.ok) return ok;
    }
    const tiles = rasterRect(r);
    const zone = zoneOf(kind);
    if (zone === 'beach' && !tiles.every((t) => this.isBeach(t.x, t.y))) return fail('Goes on the beach area');
    if (zone === 'inland' && tiles.some((t) => this.isBeach(t.x, t.y))) return fail('Not on the beach area');
    if (moving && this.losesPath(moving, this.nodesNear(r, level))) return fail('Must be near a path');
    if (def.decor?.sand && !tiles.every((t) => this.terrainAt(t.x, t.y) === 's' || !this.layout.terrain)) return fail('Goes on the sand');
    if (def.coast && !tiles.some((t) => NEIGHBOURS.some(([dx, dy]) => this.isShore(t.x + dx, t.y + dy)))) return fail('Must be on the shore');
    if (this.money < this.freeCost(kind, cx, cy, a, moving, design)) return fail('Not enough coins');
    return OK;
  }

  private anchor(r: Rect): Tile {
    return { x: Math.max(0, Math.round(r.x - r.w / 2)), y: Math.max(0, Math.round(r.y - r.h / 2)) };
  }

  placeFree(kind: BuildingKind, cx: number, cy: number, a: number, design?: number): Result & { building?: Building } {
    const check = this.canPlaceFree(kind, cx, cy, a, undefined, design);
    if (!check.ok) return check;
    this.money -= this.freeCost(kind, cx, cy, a, undefined, design);
    const d = this.design(design);
    if (d) kind = lodgeOf(d);
    const at = this.anchor(this.freeRect(kind, cx, cy, a));
    const b: Building = { id: this.nextId++, kind, ...at, rot: 0, builtDay: this.day, free: { x: cx, y: cy, a }, ...(d ? { design: builtFrom(d) } : {}) };
    this.putBuilding(b);
    this.settle(b);
    this.emit();
    return { ok: true, building: b };
  }

  canMoveFree(id: number, cx: number, cy: number, a: number): Result {
    const b = this.buildingsById.get(id);
    if (!b) return fail('No building there');
    if (BUILDINGS[b.kind].fixed) return fail('This one stays where it is');
    if (BUILDINGS[b.kind].drawn || BUILDINGS[b.kind].component) return fail('Too big to move: bulldoze and redraw it');
    return this.canPlaceFree(b.kind, cx, cy, a, b);
  }

  moveFree(id: number, cx: number, cy: number, a: number): Result {
    const check = this.canMoveFree(id, cx, cy, a);
    if (!check.ok) return check;
    const b = this.buildingsById.get(id)!;
    this.money -= this.freeCost(b.kind, cx, cy, a, b);
    Object.assign(b, this.anchor(this.freeRect(b.kind, cx, cy, a, b.plot)), { rot: 0, free: { x: cx, y: cy, a } });
    this.settle(b);
    this.routesByHub.delete(id);
    this.emit();
    return OK;
  }

  /** A Main Building's walls as a rectangle at any point and angle (whole tiles in size). */
  canPlaceMainFree(r: Rect): Result & { cost?: number } {
    if (this.buildings.some((b) => b.kind === 'mainBuilding')) return fail('One Main Building per resort');
    if (r.w < MAIN_MIN || r.h < MAIN_MIN) return fail(`At least ${MAIN_MIN}×${MAIN_MIN} tiles`);
    if (Math.max(r.w, r.h) > MAIN_MAX_W || Math.min(r.w, r.h) > MAIN_MAX_H) return fail(`At most ${MAIN_MAX_W}×${MAIN_MAX_H} tiles`);
    const level = this.heightAt(Math.floor(r.x), Math.floor(r.y));
    const ground = this.groundFor(r, level);
    if (!ground.ok) return ground;
    if (rasterRect(r).some((t) => this.isBeach(t.x, t.y))) return fail('Not on the beach area');
    const cost = r.w * r.h * SHELL_TILE + this.groundworkCost(r);
    if (this.money < cost) return fail('Not enough coins');
    return { ok: true, cost };
  }

  placeMainFree(r: Rect): Result & { building?: Building } {
    const check = this.canPlaceMainFree(r);
    if (!check.ok) return check;
    this.money -= check.cost!;
    const b: Building = {
      id: this.nextId++,
      kind: 'mainBuilding',
      ...this.anchor(r),
      rot: 0,
      builtDay: this.day,
      free: { x: r.x, y: r.y, a: r.a },
      size: { w: r.w, h: r.h },
      interior: emptyInterior(r.w, r.h),
      floors: 1,
    };
    this.putBuilding(b);
    this.settle(b);
    this.emit();
    return { ok: true, building: b };
  }

  /** The nearest point on the footpaths, with the way the path runs there. */
  nearestPath(px: number, py: number, reach: number): (Pt & { d: number; angle: number; tile: Tile }) | null {
    let best: (Pt & { d: number; angle: number; tile: Tile }) | null = null;
    const span = Math.ceil(reach) + 1;
    for (let y = Math.floor(py) - span; y <= py + span; y++)
      for (let x = Math.floor(px) - span; x <= px + span; x++) {
        if (!this.isPath(x, y)) continue;
        const a = this.nodePos({ x, y });
        const bits = this.links[this.idx(x, y)];
        const try_ = (p: Pt, angle: number, tile: Tile) => {
          const d = Math.hypot(p.x - px, p.y - py);
          if (d <= reach && (!best || d < best.d - 1e-9)) best = { x: p.x, y: p.y, d, angle, tile };
        };
        if (!bits) try_(a, 0, { x, y });
        for (let d = 0; d < 8; d++) {
          if (!(bits & (1 << d))) continue;
          const to = { x: x + LINK_DIRS[d][0], y: y + LINK_DIRS[d][1] };
          const b = this.nodePos(to);
          const p = nearestOnSegment(a.x, a.y, b.x, b.y, px, py);
          try_(p, Math.atan2(b.y - a.y, b.x - a.x), p.t < 0.5 ? { x, y } : to);
        }
      }
    return best;
  }

  /** The path node nearest to a point. */
  nearestNode(px: number, py: number, reach: number): Tile | null {
    let best: Tile | null = null;
    let bd = reach;
    const span = Math.ceil(reach) + 1;
    for (let y = Math.floor(py) - span; y <= py + span; y++)
      for (let x = Math.floor(px) - span; x <= px + span; x++) {
        if (!this.isPath(x, y)) continue;
        const n = this.nodePos({ x, y });
        const d = Math.hypot(n.x - px, n.y - py);
        if (d <= bd) {
          bd = d;
          best = { x, y };
        }
      }
    return best;
  }

  /** Why a path can't run through a point, or null if it can. */
  private pathBlock(from: Pt, x: number, y: number, to: Pt): string | null {
    if (!this.inBounds(x, y)) return 'Outside the island';
    if (!this.isGround(x, y)) return 'That’s water';
    if (!this.isLand(x, y)) return 'Buy this land first';
    if (this.terrain[this.idx(x, y)] === ROCK) return 'Too rocky for a path';
    for (const b of this.buildings) {
      if (b.parentId !== undefined || Math.abs(b.x - x) > 14 || Math.abs(b.y - y) > 14) continue;
      if (this.rectsOf(b).some((r) => segmentDistance(r, from.x, from.y, to.x, to.y) < PATH_HALF - 0.08)) return 'Blocked by a building';
    }
    return null;
  }

  /**
   * Work out the path a stroke would lay: it starts from the footpath nearest to where the
   * stroke began, follows it with a node per tile, joins any path it meets, and stops at the
   * first thing in the way.
   */
  planPath(stroke: Pt[]): PathPlan {
    const plan: PathPlan = { add: [], links: [], line: [], cost: 0, stopped: null };
    if (!stroke.length) return plan;
    const start = this.nearestNode(stroke[0].x, stroke[0].y, PATH_SNAP);
    if (!start) return { ...plan, stopped: 'Paths must lead back to the dock' };
    const origin = this.nodePos(start);
    // Fine samples along the stroke, gathered per tile.
    const runs: Array<{ x: number; y: number; pts: Pt[] }> = [{ ...start, pts: [origin] }];
    let from = origin;
    for (const p of stroke) {
      const n = Math.max(1, Math.ceil(Math.hypot(p.x - from.x, p.y - from.y) / 0.08));
      for (let i = 1; i <= n; i++) {
        const q = { x: from.x + ((p.x - from.x) * i) / n, y: from.y + ((p.y - from.y) * i) / n };
        const last = runs[runs.length - 1];
        const tx = Math.floor(q.x);
        const ty = Math.floor(q.y);
        if (last.x === tx && last.y === ty) last.pts.push(q);
        else runs.push({ x: tx, y: ty, pts: [q] });
      }
      from = p;
    }
    // Clipping a tile's corner needs no node of its own.
    for (let i = runs.length - 2; i > 0; i--) {
      const a = runs[i - 1];
      const b = runs[i + 1];
      if (runs[i].pts.length < 5 && Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= 1) runs.splice(i, 1);
    }
    const planned = new Map<number, Pt>();
    const heightOk = (a: Tile, b: Tile) => Math.abs(this.heightAt(a.x, a.y) - this.heightAt(b.x, b.y)) <= 1;
    let prev: Tile = start;
    let prevPos = origin;
    plan.line.push(origin);
    for (const run of runs.slice(1)) {
      if (run.x === prev.x && run.y === prev.y) continue;
      const tile = { x: run.x, y: run.y };
      const known = this.inBounds(run.x, run.y) ? (planned.get(this.idx(run.x, run.y)) ?? (this.isPath(run.x, run.y) ? this.nodePos(tile) : null)) : null;
      const last = run === runs[runs.length - 1];
      const at = known ?? run.pts[last ? run.pts.length - 1 : Math.floor(run.pts.length / 2)];
      const joined = known && this.linked(prev.x, prev.y, tile.x, tile.y);
      const block = joined ? null : (this.pathBlock(prevPos, run.x, run.y, at) ?? (heightOk(prev, tile) ? null : 'Too steep: climb one level at a time'));
      if (block) {
        plan.stopped = block;
        break;
      }
      if (!known) {
        if (this.money < plan.cost + PATH_COST) {
          plan.stopped = 'Not enough coins';
          break;
        }
        plan.add.push({ ...tile, px: at.x, py: at.y });
        plan.cost += PATH_COST;
        planned.set(this.idx(run.x, run.y), at);
      }
      if (!joined) plan.links.push([prev, tile]);
      plan.line.push(at);
      prev = tile;
      prevPos = at;
    }
    // Ending right beside another path joins it, so loops close.
    if (plan.add.length && planned.has(this.idx(prev.x, prev.y))) {
      let best: Tile | null = null;
      let bd = 1.05;
      for (const [dx, dy] of LINK_DIRS) {
        const t = { x: prev.x + dx, y: prev.y + dy };
        if (!this.isPath(t.x, t.y) || !heightOk(prev, t)) continue;
        const n = this.nodePos(t);
        const d = Math.hypot(n.x - prevPos.x, n.y - prevPos.y);
        if (d < bd && !this.pathBlock(prevPos, t.x, t.y, n)) {
          bd = d;
          best = t;
        }
      }
      if (best && !plan.links.some(([a, b]) => [a, b].some((t) => t.x === best!.x && t.y === best!.y))) {
        plan.links.push([prev, best]);
        plan.line.push(this.nodePos(best));
      }
    }
    return plan;
  }

  /** Room for a path at a point: 0 = none, 1 = plenty, in between = a tight squeeze beside a building. */
  private pathRoom(p: Pt): number {
    const x = Math.floor(p.x);
    const y = Math.floor(p.y);
    if (!this.inBounds(x, y) || !this.isGround(x, y) || !this.isLand(x, y) || this.terrain[this.idx(x, y)] === ROCK) return 0;
    let near = Infinity;
    for (const b of this.buildings) {
      if (b.parentId !== undefined || Math.abs(b.x - x) > 14 || Math.abs(b.y - y) > 14) continue;
      for (const r of this.rectsOf(b)) near = Math.min(near, segmentDistance(r, p.x, p.y, p.x, p.y));
    }
    return near < PATH_HALF - 0.02 ? 0 : near < 0.6 ? 0.25 : 1;
  }

  /**
   * Bend a stroke around whatever is in its way (buildings, rock, water, land you don't own),
   * as long as it comes out on the other side. Strokes that end inside something stay as drawn.
   */
  bendAround(stroke: Pt[]): Pt[] {
    if (stroke.length < 2) return stroke;
    const line = resample(stroke, 0.25);
    const out: Pt[] = [line[0]];
    let bent = false;
    for (let i = 1; i < line.length; i++) {
      if (this.pathRoom(line[i]) > 0) {
        out.push(line[i]);
        continue;
      }
      let e = i;
      while (e < line.length && this.pathRoom(line[e]) === 0) e++;
      const round = e < line.length ? this.wayRound(out[out.length - 1], line[e]) : null;
      if (!round) return bent ? [...out, ...line.slice(i)] : stroke;
      out.push(...round);
      bent = true;
      i = e;
    }
    if (!bent) return stroke;
    let smooth = resample(out, 0.3);
    for (let k = 0; k < 2; k++)
      smooth = smooth.map((p, i) => {
        if (i === 0 || i === smooth.length - 1) return p;
        const q = { x: (smooth[i - 1].x + 2 * p.x + smooth[i + 1].x) / 4, y: (smooth[i - 1].y + 2 * p.y + smooth[i + 1].y) / 4 };
        return this.pathRoom(q) > 0 ? q : p;
      });
    return smooth;
  }

  /** The shortest way from a to b with room for a path, on a half-tile lattice; null if there is none nearby. */
  private wayRound(a: Pt, b: Pt): Pt[] | null {
    const STEP = 0.5;
    const REACH = 24;
    const W = REACH * 2 + 1;
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (Math.hypot(a.x - b.x, a.y - b.y) > REACH * STEP) return null;
    const at = (i: number): Pt => ({ x: mid.x + ((i % W) - REACH) * STEP, y: mid.y + (Math.floor(i / W) - REACH) * STEP });
    const cell = (p: Pt) => (Math.round((p.y - mid.y) / STEP) + REACH) * W + Math.round((p.x - mid.x) / STEP) + REACH;
    const start = cell(a);
    const goal = cell(b);
    const cost = new Float64Array(W * W).fill(Infinity);
    const from = new Int32Array(W * W).fill(-1);
    const done = new Uint8Array(W * W);
    const open = [start];
    cost[start] = 0;
    const guess = (i: number) => Math.hypot(at(i).x - b.x, at(i).y - b.y);
    while (open.length) {
      let k = 0;
      for (let j = 1; j < open.length; j++) if (cost[open[j]] + guess(open[j]) < cost[open[k]] + guess(open[k])) k = j;
      const cur = open.splice(k, 1)[0];
      if (done[cur]) continue;
      done[cur] = 1;
      if (cur === goal) break;
      const cx = cur % W;
      const cy = Math.floor(cur / W);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= W || ny >= W) continue;
          const n = ny * W + nx;
          if (done[n]) continue;
          const room = n === goal ? 1 : this.pathRoom(at(n));
          if (!room) continue;
          const c = cost[cur] + (Math.hypot(dx, dy) * STEP) / room;
          if (c >= cost[n]) continue;
          cost[n] = c;
          from[n] = cur;
          open.push(n);
        }
    }
    if (from[goal] < 0) return null;
    const way: Pt[] = [b];
    for (let i = from[goal]; i >= 0 && i !== start; i = from[i]) way.push(at(i));
    return way.reverse();
  }

  /** Lay the path a stroke describes (see planPath). */
  drawPath(stroke: Pt[]): Result & { plan?: PathPlan } {
    const plan = this.planPath(stroke);
    if (!plan.add.length && !plan.links.length) return fail(plan.stopped ?? 'Already a path');
    for (const n of plan.add) this.setNode(n.x, n.y, n.px, n.py);
    for (const [a, b] of plan.links) this.link(a, b);
    // Two paths crossing between nodes meet there.
    for (const [a, b] of plan.links) {
      if (a.x === b.x || a.y === b.y) continue;
      const c = { x: a.x, y: b.y };
      const d = { x: b.x, y: a.y };
      if (this.linked(c.x, c.y, d.x, d.y)) {
        this.link(a, c);
        this.link(b, d);
      }
    }
    this.money -= plan.cost;
    this.emit();
    return { ok: true, plan };
  }

  // ---------- modules (Pass 9) ----------

  canAddModule(id: number, kind: ModuleKind): Result & { side?: Side } {
    const b = this.buildingsById.get(id);
    if (!b) return fail('No building there');
    const def = MODULES[kind];
    if (!def.fits(b.kind)) return fail('Doesn’t fit this building');
    const have = b.modules ?? [];
    if (have.some((m) => m.kind === kind)) return fail('It already has one');
    if (have.length >= MAX_MODULES) return fail(`${MAX_MODULES} modules is the limit`);
    if (def.place === 'roof' && have.some((m) => MODULES[m.kind].place === 'roof')) return fail('The roof is taken');
    if (this.money < def.cost) return fail('Not enough coins');
    if (def.place !== 'ground') return OK;
    const base = this.rectOf(b);
    const level = this.heightAt(Math.floor(base.x), Math.floor(base.y));
    let why = 'No free side';
    for (const side of SIDES) {
      if (have.some((m) => m.side === side)) continue;
      const ok = this.groundFor(moduleRect(base, { kind, side })!, level, b);
      if (ok.ok) return { ok: true, side };
      why = `No room beside it: ${ok.reason.toLowerCase()}`;
    }
    return fail(why);
  }

  addModule(id: number, kind: ModuleKind): Result {
    const check = this.canAddModule(id, kind);
    if (!check.ok) return check;
    const b = this.buildingsById.get(id)!;
    this.money -= MODULES[kind].cost;
    b.modules = [...(b.modules ?? []), check.side ? { kind, side: check.side } : { kind }];
    this.settle(b);
    this.emit();
    return OK;
  }

  /** Take a module off again, for part of its price. */
  removeModule(id: number, kind: ModuleKind): Result {
    const b = this.buildingsById.get(id);
    if (!b?.modules?.some((m) => m.kind === kind)) return fail('Nothing to take off');
    b.modules = b.modules.filter((m) => m.kind !== kind);
    if (!b.modules.length) delete b.modules;
    this.money += Math.floor(MODULES[kind].cost * DEMOLISH_REFUND);
    this.syncOcc();
    this.emit();
    return OK;
  }

  /** The Welcome Center goes next to the pier at the start of every resort (free, fixed). */
  placeWelcomeCenter(): Building | null {
    if (this.buildings.some((b) => b.kind === 'welcomeCenter')) return null;
    const d = this.dock;
    let best: { x: number; y: number; rot: Rotation; dist: number } | null = null;
    for (let y = d.y - 3; y <= d.y; y++)
      for (let x = d.x - 3; x <= d.x + 3; x++)
        for (const rot of [0, 1] as Rotation[])
          // Beside the pier, never on the way inland from it.
          if (
            this.footprintTiles('welcomeCenter', x, y, rot).every((t) => t.x !== d.x) &&
            this.accessTiles(this.footprintTiles('welcomeCenter', x, y, rot)).length &&
            this.canPlaceBuilding('welcomeCenter', x, y, rot).ok
          ) {
            const dist = Math.abs(x - d.x) + Math.abs(y - d.y);
            if (!best || dist < best.dist) best = { x, y, rot, dist };
          }
    return best ? (this.placeBuilding('welcomeCenter', best.x, best.y, best.rot).building ?? null) : null;
  }

  /** Upgrade the Welcome Center to its next level. */
  canUpgrade(id: number): Result {
    const b = this.buildingsById.get(id);
    if (!b || b.kind !== 'welcomeCenter') return fail('Nothing to upgrade');
    const next = WELCOME_LEVELS[b.level ?? 1];
    if (!next) return fail('Fully upgraded');
    if (this.money < next.cost) return fail('Not enough coins');
    return OK;
  }

  upgrade(id: number): Result {
    const check = this.canUpgrade(id);
    if (!check.ok) return check;
    const b = this.buildingsById.get(id)!;
    this.money -= WELCOME_LEVELS[b.level ?? 1].cost;
    b.level = (b.level ?? 1) + 1;
    b.condition = 100;
    this.emit();
    return OK;
  }

  // ---------- moving and bulldozing (Pass 5) ----------

  moveCost(id: number): number {
    const b = this.buildingsById.get(id);
    return b ? Math.max(MIN_MOVE_COST, Math.round((investedIn(b) * MOVE_SHARE) / 10) * 10) : 0;
  }

  canMoveBuilding(id: number, x: number, y: number, rot: Rotation): Result {
    const b = this.buildingsById.get(id);
    if (!b) return fail('No building there');
    if (BUILDINGS[b.kind].fixed) return fail('This one stays where it is');
    if (BUILDINGS[b.kind].drawn || BUILDINGS[b.kind].component) return fail('Too big to move: bulldoze and redraw it');
    return this.canPlaceBuilding(b.kind, x, y, rot, b);
  }

  /** Pick a building up and put it down elsewhere, keeping its floors and wear. Its route is dropped. */
  moveBuilding(id: number, x: number, y: number, rot: Rotation): Result {
    const check = this.canMoveBuilding(id, x, y, rot);
    if (!check.ok) return check;
    const b = this.buildingsById.get(id)!;
    this.money -= this.moveCost(id) + this.buildCost(b.kind, x, y, rot) - BUILDINGS[b.kind].cost;
    b.x = x;
    b.y = y;
    b.rot = rot;
    delete b.free;
    this.settle(b);
    this.routesByHub.delete(id);
    this.emit();
    return OK;
  }

  /** Bulldozing nature: jungle and rock become grass on land you own (landmarks stay). */
  clearCost(x: number, y: number): number {
    const t = this.terrainAt(x, y);
    return t === 'j' ? JUNGLE_CLEAR_COST : t === 'k' ? ROCK_CLEAR_COST : 0;
  }

  canClear(x: number, y: number): Result {
    if (!this.isLand(x, y)) return fail('Buy this land first');
    const t = this.terrainAt(x, y);
    if (t !== 'j' && t !== 'k') return fail('Nothing to clear');
    if (this.landmarks.some((l) => l.x === x && l.y === y)) return fail('That’s a landmark: it stays');
    if (this.money < this.clearCost(x, y)) return fail('Not enough coins');
    return OK;
  }

  clearNature(x: number, y: number): Result {
    const check = this.canClear(x, y);
    if (!check.ok) return check;
    this.money -= this.clearCost(x, y);
    this.terrain[this.idx(x, y)] = GRASS;
    this.emit();
    return OK;
  }

  /** A building's price plus clearing any jungle under it. */
  buildCost(kind: BuildingKind, x: number, y: number, rot: Rotation): number {
    const jungle = this.footprintTiles(kind, x, y, rot).filter((t) => this.terrainAt(t.x, t.y) === 'j').length;
    return BUILDINGS[kind].cost + jungle * JUNGLE_CLEAR_COST;
  }

  placeBuilding(kind: BuildingKind, x: number, y: number, rot: Rotation): Result & { building?: Building } {
    const check = this.canPlaceBuilding(kind, x, y, rot);
    if (!check.ok) return check;
    const b: Building = { id: this.nextId++, kind, x, y, rot, builtDay: this.day };
    this.money -= this.buildCost(kind, x, y, rot);
    this.putBuilding(b);
    this.settle(b);
    this.emit();
    return { ok: true, building: b };
  }

  removeBuilding(id: number): Result {
    const b = this.buildingsById.get(id);
    if (!b) return fail('No building there');
    if (b.parentId !== undefined) return fail('Change it in the floor plan');
    for (const wing of this.wingsOf(id)) this.dropBuilding(wing.id);
    this.dropBuilding(id);
    this.syncOcc();
    this.routesByHub.delete(id);
    this.money += Math.floor(investedIn(b) * DEMOLISH_REFUND);
    this.emit();
    return OK;
  }

  // ---------- beach area (Pass 5) ----------

  isBeach(x: number, y: number): boolean {
    return this.inBounds(x, y) && this.beach[this.idx(x, y)] === 1;
  }

  beachTiles(): Tile[] {
    const out: Tile[] = [];
    for (let y = 0; y < this.size; y++) for (let x = 0; x < this.size; x++) if (this.beach[this.idx(x, y)]) out.push({ x, y });
    return out;
  }

  /** Owned sand (or any land on prototype maps), free of buildings and paths. */
  canTagBeach(x: number, y: number): Result {
    if (!this.isLand(x, y)) return fail('Buy this land first');
    if (this.layout.terrain && this.terrainAt(x, y) !== 's') return fail('A beach needs sand');
    if (this.isPath(x, y)) return fail('That’s a path');
    const b = this.buildingAt(x, y);
    if (b && zoneOf(b.kind) === 'inland') return fail('A building stands there');
    return OK;
  }

  /** Tag or untag a tile as beach area (free). */
  setBeach(x: number, y: number, on: boolean): Result {
    if (on) {
      const check = this.canTagBeach(x, y);
      if (!check.ok) return check;
    } else {
      const b = this.buildingAt(x, y);
      if (b && zoneOf(b.kind) === 'beach') return fail(`${BUILDINGS[b.kind].name} needs the beach`);
    }
    this.beach[this.idx(x, y)] = on ? 1 : 0;
    this.emit();
    return OK;
  }

  /** Path tiles that touch the beach area: where guests step onto the sand. */
  beachEntrances(): Tile[] {
    const out: Tile[] = [];
    for (const t of this.pathTiles()) if (NEIGHBOURS.some(([dx, dy]) => this.isBeach(t.x + dx, t.y + dy))) out.push(t);
    return out;
  }

  beachReached(): boolean {
    return this.beachEntrances().length > 0;
  }

  // ---------- activity routes (Pass 4 step 3) ----------

  get landmarks(): Landmark[] {
    return this.layout.landmarks ?? [];
  }

  routeOf(hubId: number): Route | null {
    return this.routesByHub.get(hubId) ?? null;
  }

  get routes(): Route[] {
    return [...this.routesByHub.values()];
  }

  /** Check a whole route: starts beside the hub, each step next to the last, every tile usable. */
  checkRoute(hubId: number, tiles: Tile[]): Result {
    const b = this.buildingsById.get(hubId);
    const def = b && activityOf(b.kind);
    if (!b || !def?.route) return fail('That building has no route');
    if (tiles.length < 3) return fail('Make the route a little longer');
    const most = MAX_ROUTE * routeScale(this);
    if (tiles.length > most) return fail(`Routes are at most ${most} tiles`);
    const starts = routeStarts(this, hubId);
    if (!starts.some((t) => t.x === tiles[0].x && t.y === tiles[0].y)) return fail(def.route === 'trail' ? 'Start the trail next to the hut' : 'Start the route on the water next to it');
    const seen = new Set<string>();
    for (let i = 0; i < tiles.length; i++) {
      const t = tiles[i];
      const prev = i ? tiles[i - 1] : null;
      if (prev && Math.abs(prev.x - t.x) + Math.abs(prev.y - t.y) !== 1) return fail('Each step must be next to the last');
      const ok = canStepOn(this, def, t, prev);
      if (!ok.ok) return ok;
      seen.add(`${t.x},${t.y}`);
    }
    const cost = this.routeCost(hubId, tiles);
    if (this.money < cost) return fail('Not enough coins');
    return OK;
  }

  /** Trails cost a little per tile (clearing and signs); water routes are free. */
  routeCost(hubId: number, tiles: Tile[]): number {
    const b = this.buildingsById.get(hubId);
    return b && activityOf(b.kind)?.route === 'trail' ? tiles.length * TRAIL_TILE_COST : 0;
  }

  setRoute(hubId: number, tiles: Tile[]): Result {
    const check = this.checkRoute(hubId, tiles);
    if (!check.ok) return check;
    const def = activityOf(this.buildingsById.get(hubId)!.kind)!;
    this.money -= this.routeCost(hubId, tiles);
    this.routesByHub.set(hubId, { hubId, kind: def.route!, tiles: tiles.map((t) => ({ x: t.x, y: t.y })) });
    this.emit();
    return OK;
  }

  // ---------- condition (Pass 4) ----------

  repairCost(id: number): number {
    const b = this.buildingsById.get(id);
    if (!b) return 0;
    return Math.round((investedIn(b) * REPAIR_SHARE * (100 - conditionOf(b))) / 100 / 10) * 10;
  }

  repair(id: number): Result {
    const b = this.buildingsById.get(id);
    if (!b) return fail('No building there');
    if (conditionOf(b) >= 99) return fail('It’s in good shape');
    const cost = this.repairCost(id);
    if (this.money < cost) return fail('Not enough coins');
    this.money -= cost;
    b.condition = 100;
    for (const wing of this.wingsOf(id)) wing.condition = 100;
    this.emit();
    return OK;
  }

  // ---------- room designs (Pass 13) ----------

  design(id: number | undefined): RoomDesign | undefined {
    return id === undefined ? undefined : this.designs.find((d) => d.id === id);
  }

  /** What to call a building: rooms go by their design. */
  nameOf(b: Building): string {
    const d = this.design(b.design?.id);
    return d ? `${d.name} ${/rooms?$|suites?$/i.test(d.name) ? '' : 'rooms'}`.trim() : BUILDINGS[b.kind].name;
  }

  /**
   * Give a resort its starting designs, and tie room buildings from before there were any to the
   * one for their class. `prices` are the old prices per class.
   */
  ensureDesigns(prices: Record<number, PriceStep> = {}): void {
    if (!this.designs.length) this.designs = startingDesigns(prices);
    for (const b of this.buildings) {
      const cls = LODGES.indexOf(b.kind) + 1;
      if (!cls || b.design) continue;
      const d = startingDesigns()[cls - 1];
      // A design you've changed since is newer than these rooms.
      const yours = this.design(d.id);
      b.design = { ...builtFrom(d), cost: BUILDINGS[b.kind].cost, v: yours && sameLayout(yours, d) ? yours.v : 0 };
    }
    this.emit();
  }

  /** Why a design can't go up here: its class, or what's in it. */
  designGate(d: RoomDesign): Result {
    const kind = this.gate?.(lodgeOf(d));
    return kind && !kind.ok ? kind : (this.furnitureGate?.(d) ?? OK);
  }

  /** Your designs from the resort before, for a new one (Pass 20). Their rooms stayed behind. */
  carryDesigns(from: readonly RoomDesign[]): void {
    if (!from.length) return;
    // Ids 1 to 4 stand for the four classes; the rest get fresh ones, as ids are never reused.
    this.designs = structuredClone(from.slice(0, MAX_DESIGNS)).map((d) => ({ ...d, v: 1, id: d.id < DESIGN_IDS ? d.id : this.nextId++ + DESIGN_IDS }));
  }

  /** Save a design: a new one, or a change that rooms already built don't get by themselves. */
  saveDesign(draft: DesignDraft): Result & { design?: RoomDesign; changed?: boolean } {
    // Names are shown inside the menus' own markup.
    const name = draft.name.replace(/[<>&"]/g, '').trim().slice(0, NAME_MAX);
    const why = designProblem({ ...draft, name });
    if (why) return fail(why);
    if (this.designs.some((d) => d.id !== draft.id && d.name.toLowerCase() === name.toLowerCase())) return fail('Another design has that name');
    const old = this.design(draft.id);
    if (!old && this.designs.length >= MAX_DESIGNS) return fail(`${MAX_DESIGNS} designs is the limit: delete one first`);
    const { w, h, price } = draft;
    const items = structuredClone(draft.items);
    const changed = !old || !sameLayout(old, draft);
    // Ids are never reused: rooms of a deleted design must not become another's.
    const id = old?.id ?? this.nextId++ + DESIGN_IDS;
    const next: RoomDesign = { id, name, w, h, items, price, v: old ? old.v + (changed ? 1 : 0) : 1 };
    if (old) this.designs[this.designs.indexOf(old)] = next;
    else this.designs.push(next);
    this.emit();
    return { ok: true, design: next, changed };
  }

  /** How many rooms stand that were built from a design. */
  designUses(id: number): number {
    return this.buildings.filter((b) => b.design?.id === id).reduce((n, b) => n + (b.units ?? ROOMS_PER_FLOOR * floorsOf(b)), 0);
  }

  deleteDesign(id: number): Result {
    if (!this.design(id)) return fail('No such design');
    if (this.designs.length === 1) return fail('Keep at least one design');
    if (this.designUses(id)) return fail('Rooms of this design are still standing');
    this.designs = this.designs.filter((d) => d.id !== id);
    this.emit();
    return OK;
  }

  setDesignPrice(id: number, price: PriceStep): void {
    const d = this.design(id);
    if (d) d.price = price;
  }

  /** Rooms here that are a version behind their design. */
  outdated(b: Building): number {
    if (b.kind === 'mainBuilding') return b.size && b.interior ? outdatedRooms(b.interior, b.size.w, b.size.h, this.designs).length : 0;
    const d = b.parentId === undefined ? this.design(b.design?.id) : undefined;
    return d && b.design!.v < d.v ? ROOMS_PER_FLOOR * floorsOf(b) : 0;
  }

  /** Bringing a room building up to date: the difference in price, half of it back if it's cheaper now. */
  updateCost(b: Building): number {
    const d = this.design(b.design?.id);
    if (!d || !b.design) return 0;
    const diff = (designCost(d) - b.design.cost) * (1 + (floorsOf(b) - 1) * FLOOR_COST_SHARE);
    return Math.round(diff > 0 ? diff : diff * REFUND);
  }

  /** Refit a room building to its design as it is now. It keeps its floors, its plot and its guests. */
  updateLodge(id: number): Result & { cost?: number } {
    const b = this.buildingsById.get(id);
    const d = this.design(b?.design?.id);
    if (!b || !d || !this.outdated(b)) return fail('Already up to date');
    const kind = lodgeOf(d);
    const gate = kind === b.kind ? null : this.designGate(d);
    if (gate && !gate.ok) return gate;
    const cost = this.updateCost(b);
    if (cost > 0 && this.money < cost) return fail('Not enough coins');
    this.money -= cost;
    if (kind !== b.kind) {
      const { w, h } = b.plot ?? BUILDINGS[b.kind];
      b.kind = kind;
      if (w === BUILDINGS[kind].w && h === BUILDINGS[kind].h) delete b.plot;
      else b.plot = { w, h };
    }
    b.design = builtFrom(d);
    this.emit();
    return { ok: true, cost };
  }

  // ---------- floors (Pass 1) ----------

  /** Add a floor to a room building, up to `maxFloors` (set by research). */
  canAddFloor(id: number, maxFloors: number): Result {
    const b = this.buildingsById.get(id);
    if (!b) return fail('No building there');
    if (BUILDINGS[b.kind].family !== 'rooms') return fail('Only rooms can be stacked');
    if (BUILDINGS[b.kind].component) return fail('Add rooms upstairs in the floor plan');
    if (floorsOf(b) >= maxFloors) return fail(`${maxFloors} floors is the limit for now`);
    if (this.money < floorCostOf(b)) return fail('Not enough coins');
    return OK;
  }

  addFloor(id: number, maxFloors: number): Result {
    const check = this.canAddFloor(id, maxFloors);
    if (!check.ok) return check;
    const b = this.buildingsById.get(id)!;
    this.money -= floorCostOf(b);
    b.floors = floorsOf(b) + 1;
    this.emit();
    return OK;
  }

  addElevator(id: number): Result {
    const b = this.buildingsById.get(id);
    if (!b) return fail('No building there');
    if (BUILDINGS[b.kind].family !== 'rooms' || BUILDINGS[b.kind].component) return fail('Only rooms get elevators');
    if (b.elevator) return fail('It already has one');
    if (this.money < ELEVATOR_COST) return fail('Not enough coins');
    this.money -= ELEVATOR_COST;
    b.elevator = true;
    this.emit();
    return OK;
  }

  // ---------- paths ----------

  canPlacePath(x: number, y: number): Result {
    if (!this.inBounds(x, y)) return fail('Outside the island');
    if (!this.isGround(x, y)) return fail('That’s water');
    if (!this.isLand(x, y)) return fail('Buy this land first');
    if (this.terrain[this.idx(x, y)] === ROCK) return fail('Too rocky for a path');
    if (this.isPath(x, y)) return fail('Already a path');
    if (this.buildingAt(x, y)) return fail('Blocked by a building');
    const h = this.heightAt(x, y);
    const near = NEIGHBOURS.filter(([dx, dy]) => this.isPath(x + dx, y + dy));
    if (!near.length) return fail('Paths must lead back to the dock');
    if (!near.some(([dx, dy]) => Math.abs(this.heightAt(x + dx, y + dy) - h) <= 1)) return fail('Too steep: climb one level at a time');
    if (this.money < PATH_COST) return fail('Not enough coins');
    return OK;
  }

  placePath(x: number, y: number): Result {
    const check = this.canPlacePath(x, y);
    if (!check.ok) return check;
    this.setNode(x, y);
    this.linkSides(x, y);
    this.money -= PATH_COST;
    this.emit();
    return OK;
  }

  canRemovePath(x: number, y: number): Result {
    if (!this.isPath(x, y)) return fail('No path there');
    const dock = this.dock;
    if (x === dock.x && y === dock.y) return fail('The dock path stays');
    const i = this.idx(x, y);
    const had = this.buildings.filter((b) => BUILDINGS[b.kind].family !== 'decor' && this.accessOf(b).length > 0);
    this.paths[i] = 0;
    try {
      const reach = this.reachableFromDock();
      for (const t of this.pathTiles())
        if (!reach.has(this.idx(t.x, t.y))) return fail('That would cut paths off from the dock');
      for (const b of had)
        if (this.accessOf(b).length === 0)
          return fail(`${this.nameOf(b)} would lose its path`);
      return OK;
    } finally {
      this.paths[i] = 1;
    }
  }

  removePath(x: number, y: number): Result {
    const check = this.canRemovePath(x, y);
    if (!check.ok) return check;
    this.clearNode(x, y);
    this.money += Math.floor(PATH_COST * DEMOLISH_REFUND);
    this.emit();
    return OK;
  }

  /** Bulldoze whatever is on a tile: a building, then a path, then jungle or rock. */
  demolishAt(x: number, y: number): Result {
    const b = this.buildingAt(x, y);
    if (b) return BUILDINGS[b.kind].fixed ? fail('This one stays where it is') : this.removeBuilding(b.id);
    if (this.isPath(x, y)) return this.removePath(x, y);
    if (this.terrainAt(x, y) === 'j' || this.terrainAt(x, y) === 'k') return this.clearNature(x, y);
    return fail('Nothing to bulldoze');
  }

  /** Path tile indices reachable from the dock. */
  reachableFromDock(): Set<number> {
    const seen = new Set<number>();
    const dock = this.dock;
    if (!this.isPath(dock.x, dock.y)) return seen;
    const queue: Tile[] = [dock];
    seen.add(this.idx(dock.x, dock.y));
    while (queue.length) {
      const t = queue.pop()!;
      const bits = this.links[this.idx(t.x, t.y)];
      for (let d = 0; d < 8; d++) {
        if (!(bits & (1 << d))) continue;
        const nx = t.x + LINK_DIRS[d][0];
        const ny = t.y + LINK_DIRS[d][1];
        if (!this.isPath(nx, ny)) continue;
        const i = this.idx(nx, ny);
        if (seen.has(i)) continue;
        seen.add(i);
        queue.push({ x: nx, y: ny });
      }
    }
    return seen;
  }

  // ---------- persistence ----------

  snapshot(): WorldSnapshot {
    const paths: number[] = [];
    this.paths.forEach((v, i) => v && paths.push(i));
    // Plain tile-by-tile networks need no extra data: their links follow from the tiles.
    const plain = paths.every((i) => !this.nodeDx[i] && !this.nodeDy[i] && this.links[i] === this.sideBits(i));
    let heights = '';
    if (this.layout.heights) for (const h of this.heights) heights += h;
    let terrain = '';
    if (this.layout.terrain) for (let i = 0; i < this.terrain.length; i++) terrain += String.fromCharCode(this.terrain[i]);
    return {
      version: 3,
      layout: { ...structuredClone(this.layout), ...(this.layout.terrain ? { terrain } : {}), ...(this.layout.heights ? { heights } : {}) },
      size: this.size,
      money: this.money,
      day: this.day,
      nextId: this.nextId,
      paths,
      buildings: this.buildings.map((b) => structuredClone(b)),
      routes: this.routes.map((r) => ({ ...r, tiles: r.tiles.map((t) => ({ ...t })) })),
      beach: [...this.beach].flatMap((v, i) => (v ? [i] : [])),
      ...(this.designs.length ? { designs: structuredClone(this.designs) } : {}),
      ...(plain
        ? {}
        : {
            nodes: {
              dx: paths.map((i) => Math.round(this.nodeDx[i] * 100)),
              dy: paths.map((i) => Math.round(this.nodeDy[i] * 100)),
              links: paths.map((i) => this.links[i]),
            },
          }),
    };
  }

  /** The links a node has when paths are laid tile by tile. */
  private sideBits(i: number): number {
    const x = i % this.size;
    const y = (i - x) / this.size;
    let bits = 0;
    NEIGHBOURS.forEach(([dx, dy], d) => {
      if (this.isPath(x + dx, y + dy) && Math.abs(this.heightAt(x + dx, y + dy) - this.heightAt(x, y)) <= 1) bits |= 1 << d;
    });
    return bits;
  }

  /** Replace this world's state with a snapshot (used by undo and load). */
  restore(s: WorldSnapshot): void {
    if (s.version !== 2 && s.version !== 3) throw new Error('Incompatible save');
    if (s.layout.size !== s.size) throw new Error('Incompatible save');
    // A different island (a new game) resizes the grids; the same one just reloads terrain.
    this.applyLayout(structuredClone(s.layout));
    this.money = s.money;
    this.day = s.day;
    this.nextId = s.nextId;
    this.designs = structuredClone(s.designs ?? []);
    this.paths.fill(0);
    this.occ.fill(0);
    this.buildingsById.clear();
    this.list = null;
    this.nodeDx.fill(0);
    this.nodeDy.fill(0);
    this.links.fill(0);
    for (const i of s.paths) this.paths[i] = 1;
    s.paths.forEach((i, k) => {
      if (s.nodes) {
        this.nodeDx[i] = s.nodes.dx[k] / 100;
        this.nodeDy[i] = s.nodes.dy[k] / 100;
      }
      this.links[i] = s.nodes ? s.nodes.links[k] : this.sideBits(i);
    });
    for (const b of s.buildings) {
      const c = structuredClone(b);
      this.putBuilding(c);
    }
    // Plans from before Pass 10 become walls and rooms; their wings carry on.
    for (const c of this.buildings) {
      if (c.kind !== 'mainBuilding' || !c.size || c.interior?.v === 2) continue;
      c.interior = normaliseInterior(c.interior, c.size.w, c.size.h);
      c.floors = c.interior.floors.length;
      this.syncWings(c);
    }
    // Wings have no tiles of their own: only their Main Building marks the map.
    this.syncOcc();
    this.routesByHub.clear();
    for (const r of s.routes ?? []) this.routesByHub.set(r.hubId, { ...r, tiles: r.tiles.map((t) => ({ ...t })) });
    this.beach.fill(0);
    for (const i of s.beach ?? []) this.beach[i] = 1;
    this.emit();
  }

  static fromSnapshot(s: WorldSnapshot): World {
    if (s.version !== 2 && s.version !== 3) throw new Error('Incompatible save');
    const w = new World(s.layout, s.money);
    w.restore(s);
    return w;
  }

  /**
   * Income or running costs. Unlike construction, this doesn't change the map, so it
   * only notifies money listeners (guests don't need to re-route on every sale).
   */
  earn(amount: number): void {
    this.money += amount;
    for (const fn of this.moneyListeners) fn();
  }

  onMoney(fn: () => void): () => void {
    this.moneyListeners.add(fn);
    return () => this.moneyListeners.delete(fn);
  }

  // ---------- change events ----------

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  private idx(x: number, y: number): number {
    return y * this.size + x;
  }
}

/** Tiles on a 4-connected line from a to b (L-shaped: x first, then y), excluding a. */
export function manhattanSteps(a: Tile, b: Tile): Tile[] {
  const out: Tile[] = [];
  let { x, y } = a;
  while (x !== b.x) {
    x += Math.sign(b.x - x);
    out.push({ x, y });
  }
  while (y !== b.y) {
    y += Math.sign(b.y - y);
    out.push({ x, y });
  }
  return out;
}
