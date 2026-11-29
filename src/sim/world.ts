import { MAX_ROUTE, TRAIL_TILE_COST, activityOf, canStepOn, routeStarts, type Landmark, type Route } from './activities';
import { MAIN_ISLAND_SIZE, MAIN_MAX_H, MAIN_MAX_W, MAIN_MIN, SHELL_TILE, editCost, emptyInterior, mainValue, normaliseInterior, summarise, validInterior, type Interior } from './mainBuilding';
import {
  zoneOf,
  BUILDINGS,
  DEMOLISH_REFUND,
  ELEVATOR_COST,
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
 *  - every building touches at least one path tile (and so reaches the dock);
 *  - paths and buildings sit only on land you own.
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

/** Everything spent on a building: its price, extra floors and an elevator. */
export function investedIn(b: Building): number {
  if (b.kind === 'mainBuilding' && b.size && b.interior) return mainValue(b.size.w, b.size.h, b.interior);
  if (BUILDINGS[b.kind].component) return 0;
  return BUILDINGS[b.kind].cost + (floorsOf(b) - 1) * floorCost(b.kind) + (b.elevator ? ELEVATOR_COST : 0);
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
}

const OK: Result = { ok: true };
const fail = (reason: string): Result => ({ ok: false, reason });

const NEIGHBOURS: ReadonlyArray<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export class World {
  size: number;
  layout: Layout;
  money: number;
  day = 1;
  private nextId = 1;
  /** Path flag per tile, indexed y * size + x. */
  private paths: Uint8Array;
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
  /** Extra rule from outside the map, e.g. research unlocks (set by the Sim). */
  gate: ((kind: BuildingKind) => Result) | null = null;
  private listeners = new Set<() => void>();
  private moneyListeners = new Set<() => void>();

  /** `new World(10)` is a fully owned 10×10 island; pass a layout for the plotted game map. */
  constructor(size: number | Layout = 10, money = START_MONEY) {
    const layout = typeof size === 'number' ? squareLayout(size) : size;
    this.layout = structuredClone(layout);
    this.size = layout.size;
    this.money = money;
    this.paths = new Uint8Array(0);
    this.occ = new Int32Array(0);
    this.land = new Uint8Array(0);
    this.applyLayout(this.layout);
    const dock = this.dock;
    this.paths[this.idx(dock.x, dock.y)] = 1;
  }

  /** Size the grids for a layout and decode its terrain, heights and plots. */
  private applyLayout(layout: Layout): void {
    this.layout = layout;
    this.size = layout.size;
    const cells = this.size * this.size;
    if (this.paths.length !== cells) {
      this.paths = new Uint8Array(cells);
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

  get buildings(): Building[] {
    return [...this.buildingsById.values()];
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

  /** Two neighbouring path tiles connect if they're at most one level apart (stairs). */
  linked(ax: number, ay: number, bx: number, by: number): boolean {
    return this.isPath(ax, ay) && this.isPath(bx, by) && Math.abs(this.heightAt(ax, ay) - this.heightAt(bx, by)) <= 1;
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
    return b.size ? { ...b.size } : footprint(b.kind, b.rot);
  }

  /** The tiles a building stands on (a wing shares its Main Building's). */
  tilesOf(b: Building): Tile[] {
    const p = b.parentId !== undefined ? this.buildingsById.get(b.parentId) : undefined;
    const at = p ?? b;
    const { w, h } = this.sizeOf(at);
    const out: Tile[] = [];
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) out.push({ x: at.x + dx, y: at.y + dy });
    return out;
  }

  /** The wings of a Main Building. */
  wingsOf(id: number): Building[] {
    return this.buildings.filter((b) => b.parentId === id);
  }

  // ---------- the Main Building (Pass 8) ----------

  /** Room for a Main Building on this island (the bigger ones). */
  get mainBuildingAllowed(): boolean {
    return this.size >= MAIN_ISLAND_SIZE || !this.layout.terrain;
  }

  /** Walls drawn from one corner tile to the other. */
  canPlaceMain(x0: number, y0: number, x1: number, y1: number): Result & { cost?: number } {
    const x = Math.min(x0, x1);
    const y = Math.min(y0, y1);
    const w = Math.abs(x1 - x0) + 1;
    const h = Math.abs(y1 - y0) + 1;
    if (!this.mainBuildingAllowed) return fail('Only on the bigger islands');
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
    if (this.accessTiles(tiles).length === 0) return fail('Must touch a path');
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
    const b: Building = { id: this.nextId++, kind: 'mainBuilding', x, y, rot: 0, builtDay: this.day, size: { w, h }, interior: emptyInterior(), floors: 1 };
    this.money -= check.cost!;
    this.buildingsById.set(b.id, b);
    for (const t of this.tilesOf(b)) {
      const i = this.idx(t.x, t.y);
      this.occ[i] = b.id;
      if (this.terrain[i] === JUNGLE) this.terrain[i] = GRASS;
    }
    this.emit();
    return { ok: true, building: b };
  }

  /**
   * Change a Main Building's floor plan: pay for what's added (or get half back for what's
   * taken out), then bring its wings in line. `keep(kind, units)` can refuse to shrink a wing
   * (the Sim won't take away rooms guests are staying in).
   */
  setInterior(id: number, next: Interior, keep?: (wing: Building, units: number) => string | null): Result & { cost?: number } {
    const b = this.buildingsById.get(id);
    if (!b || b.kind !== 'mainBuilding' || !b.size || !b.interior) return fail('No Main Building there');
    const { w, h } = b.size;
    const valid = validInterior(w, h, next);
    if (!valid.ok) return valid;
    const cost = editCost(w, h, b.interior, next);
    if (cost > 0 && this.money < cost) return fail('Not enough coins');
    const s = summarise(next);
    const want: Array<[BuildingKind, number]> = [
      ['hotelRooms', s.rooms],
      ['lobbyDesk', s.reception ? 1 : 0],
      ['buffetHall', s.seats],
      ['restrooms', s.wc * 2],
    ];
    const wings = this.wingsOf(id);
    if (keep)
      for (const [kind, units] of want) {
        const wing = wings.find((x) => x.kind === kind);
        const why = wing ? keep(wing, units) : null;
        if (why) return fail(why);
      }
    this.money -= cost;
    b.interior = structuredClone(next);
    b.floors = s.floors;
    for (const [kind, units] of want) {
      const wing = wings.find((x) => x.kind === kind);
      if (units > 0 && !wing)
        this.buildingsById.set(this.nextId, { id: this.nextId++, kind, x: b.x, y: b.y, rot: 0, builtDay: this.day, parentId: id, units, condition: b.condition });
      else if (units > 0 && wing) wing.units = units;
      else if (wing) this.buildingsById.delete(wing.id);
    }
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
    const tiles = this.footprintTiles(kind, x, y, rot);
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
    // Decor and beach services don't need a path of their own; beach ones need the beach to have one.
    if (def.family !== 'decor' && !def.passive && this.accessTiles(tiles).length === 0) return fail('Must touch a path');
    if (zone === 'beach' && def.passive && !this.beachReached()) return fail('Lay a path to the beach first');
    if (def.decor?.sand && !tiles.every((t) => this.terrainAt(t.x, t.y) === 's' || !this.layout.terrain)) return fail('Goes on the sand');
    if (BUILDINGS[kind].coast && !tiles.some((t) => NEIGHBOURS.some(([dx, dy]) => this.isShore(t.x + dx, t.y + dy))))
      return fail('Must be on the shore');
    const cost = moving ? this.moveCost(moving.id) + this.buildCost(kind, x, y, rot) - BUILDINGS[kind].cost : this.buildCost(kind, x, y, rot);
    if (this.money < cost) return fail('Not enough coins');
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
    for (const t of this.tilesOf(b)) this.occ[this.idx(t.x, t.y)] = 0;
    b.x = x;
    b.y = y;
    b.rot = rot;
    for (const t of this.footprintTiles(b.kind, x, y, rot)) {
      const i = this.idx(t.x, t.y);
      this.occ[i] = b.id;
      if (this.terrain[i] === JUNGLE) this.terrain[i] = GRASS;
    }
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
    this.buildingsById.set(b.id, b);
    for (const t of this.footprintTiles(kind, x, y, rot)) {
      const i = this.idx(t.x, t.y);
      this.occ[i] = b.id;
      if (this.terrain[i] === JUNGLE) this.terrain[i] = GRASS;
    }
    this.emit();
    return { ok: true, building: b };
  }

  removeBuilding(id: number): Result {
    const b = this.buildingsById.get(id);
    if (!b) return fail('No building there');
    if (b.parentId !== undefined) return fail('Change it in the floor plan');
    for (const t of this.tilesOf(b)) this.occ[this.idx(t.x, t.y)] = 0;
    for (const wing of this.wingsOf(id)) this.buildingsById.delete(wing.id);
    this.buildingsById.delete(id);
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
    if (tiles.length > MAX_ROUTE) return fail(`Routes are at most ${MAX_ROUTE} tiles`);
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

  // ---------- floors (Pass 1) ----------

  /** Add a floor to a room building, up to `maxFloors` (set by research). */
  canAddFloor(id: number, maxFloors: number): Result {
    const b = this.buildingsById.get(id);
    if (!b) return fail('No building there');
    if (BUILDINGS[b.kind].family !== 'rooms') return fail('Only rooms can be stacked');
    if (BUILDINGS[b.kind].component) return fail('Add rooms upstairs in the floor plan');
    if (floorsOf(b) >= maxFloors) return fail(`${maxFloors} floors is the limit for now`);
    if (this.money < floorCost(b.kind)) return fail('Not enough coins');
    return OK;
  }

  addFloor(id: number, maxFloors: number): Result {
    const check = this.canAddFloor(id, maxFloors);
    if (!check.ok) return check;
    const b = this.buildingsById.get(id)!;
    this.money -= floorCost(b.kind);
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
    this.paths[this.idx(x, y)] = 1;
    this.money -= PATH_COST;
    this.emit();
    return OK;
  }

  canRemovePath(x: number, y: number): Result {
    if (!this.isPath(x, y)) return fail('No path there');
    const dock = this.dock;
    if (x === dock.x && y === dock.y) return fail('The dock path stays');
    const i = this.idx(x, y);
    this.paths[i] = 0;
    try {
      const reach = this.reachableFromDock();
      for (const t of this.pathTiles())
        if (!reach.has(this.idx(t.x, t.y))) return fail('That would cut paths off from the dock');
      for (const b of this.buildingsById.values())
        if (BUILDINGS[b.kind].family !== 'decor' && this.accessTiles(this.tilesOf(b)).length === 0)
          return fail(`${BUILDINGS[b.kind].name} would lose its path`);
      return OK;
    } finally {
      this.paths[i] = 1;
    }
  }

  removePath(x: number, y: number): Result {
    const check = this.canRemovePath(x, y);
    if (!check.ok) return check;
    this.paths[this.idx(x, y)] = 0;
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
      const t = queue.shift()!;
      for (const [dx, dy] of NEIGHBOURS) {
        const nx = t.x + dx;
        const ny = t.y + dy;
        if (!this.linked(t.x, t.y, nx, ny)) continue;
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
    let terrain = '';
    if (this.layout.terrain) for (let i = 0; i < this.terrain.length; i++) terrain += String.fromCharCode(this.terrain[i]);
    return {
      version: 3,
      layout: { ...structuredClone(this.layout), ...(this.layout.terrain ? { terrain } : {}) },
      size: this.size,
      money: this.money,
      day: this.day,
      nextId: this.nextId,
      paths,
      buildings: this.buildings.map((b) => structuredClone(b)),
      routes: this.routes.map((r) => ({ ...r, tiles: r.tiles.map((t) => ({ ...t })) })),
      beach: [...this.beach].flatMap((v, i) => (v ? [i] : [])),
    };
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
    this.paths.fill(0);
    this.occ.fill(0);
    this.buildingsById.clear();
    for (const i of s.paths) this.paths[i] = 1;
    for (const b of s.buildings) {
      const c = structuredClone(b);
      // A plan from before the 3D floor editor starts empty (its walls stay).
      if (c.kind === 'mainBuilding') c.interior = normaliseInterior(c.interior);
      this.buildingsById.set(c.id, c);
    }
    // Wings have no tiles of their own: only their Main Building marks the map.
    for (const b of this.buildingsById.values()) if (b.parentId === undefined) for (const t of this.tilesOf(b)) this.occ[this.idx(t.x, t.y)] = b.id;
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
