import {
  CLASSES,
  comfortOf,
  DOOR_COST,
  FLOOR_TILE,
  ITEMS,
  MAIN_MAX_FLOORS,
  SHELL_TILE,
  USES,
  USE_LIST,
  WALL_COST,
  addFloor,
  addItem,
  allowed,
  doorColumn,
  drawRoom,
  edgeH,
  edgeInfo,
  edgeV,
  editCost,
  facing,
  furnish,
  itemAt,
  itemProblem,
  moveStairs,
  removeItem,
  removeTopFloor,
  roomAt,
  roomsOf,
  setUse,
  setWalls,
  stairsCell,
  summarise,
  toggleDoor,
  wallRun,
  type Interior,
  type Item,
  type ItemKind,
  type Room,
  type Side,
  type Use,
} from '../sim/mainBuilding';
import { outdatedRooms, stampDesign, designClass, roomCost, type RoomDesign, type Turn } from '../sim/designs';
import type { GuestType } from '../sim/sim';
import { pickFit } from './fitView';
import { NODES } from '../sim/research';
import { PRICE_STEPS, type PriceStep } from '../sim/needs';
import { InteriorScene } from '../render/interiorScene';
import { LOOK_BUTTONS, Twist, onLook, ownStrokes } from './lookButtons';

type Done = { ok: true; cost: number } | { ok: false; reason: string };

export interface InteriorHandlers {
  /** Save a new plan; `exact` undoes an edit for exactly what it cost. */
  onEdit(next: Interior, exact?: number): Done;
  onResize(side: Side, by: 1 | -1): Done;
  onPrice(wingId: number, step: PriceStep): void;
  /** The price of a night: a design's, or a class's for rooms without one. */
  onRate(cls: number, design: number | undefined, step: PriceStep): void;
  /** Bring rooms up to their designs. */
  onUpdateRooms(): void;
  onDesigner(): void;
  onClose(): void;
}

/** What the simulation says about a room that is part of the resort. */
export interface WingInfo {
  id: number;
  floor: number;
  cell: number;
  /** Prices to choose from; empty when it's free. */
  prices: number[];
  price: PriceStep;
  line: string;
}

export interface InteriorView {
  id: number;
  w: number;
  h: number;
  interior: Interior;
  money: number;
  roomsInUse: number;
  has(topic: string): boolean;
  wings: WingInfo[];
  /** Who a class of bedroom suits, and why. */
  fit(cls: number, design?: number): string;
  designs: RoomDesign[];
  /** Rooms behind their design, and what updating them costs; null when there are none. */
  updates: { done: number; stuck: number; cost: number } | null;
  rate(cls: number, design?: number): { step: PriceStep; prices: number[] };
}

type Tool = { t: 'look' } | { t: 'wall' } | { t: 'unwall' } | { t: 'door' } | { t: 'stairs' } | { t: 'room'; use: Use } | { t: 'design'; id: number } | { t: 'item'; kind: ItemKind } | { t: 'take' };
type Tab = 'walls' | 'rooms' | 'items' | 'size';

const USE_ICON: Record<Use, string> = {
  hall: '🚪', bedroom: '🛏️', reception: '🛎️', buffet: '🍲', restroom: '🚻', lounge: '🛋️', bar: '🍹', italian: '🍝', seafood: '🦞', asian: '🍜', fine: '🍷', gym: '🏋️', spa: '💆', shop: '🎁',
};
export const ITEM_ICON: Record<ItemKind, string> = {
  bed: '🛏️', bath: '🛁', wardrobe: '🚪', desk: '🪑', sofa: '🛋️', tv: '📺', minibar: '🧊', jacuzzi: '♨️', table: '🍽️', food: '🍲', drink: '🥤', dessert: '🍰', kitchen: '👨‍🍳', barCounter: '🍸', piano: '🎹', stall: '🚽', sink: '🚰', counter: '🛎️', machine: '🏋️', massage: '💆', shelf: '🛍️', plant: '🪴',
};
const TABS: Array<[Tab, string]> = [['walls', 'Walls'], ['rooms', 'Rooms'], ['items', 'Furniture'], ['size', 'Building']];
const coins = (n: number) => Math.abs(n).toLocaleString('en-US');

/**
 * The Main Building's editor (Pass 10), full screen: draw walls, drag out rooms, choose what
 * each is for and furnish it. Every change is paid for at once and can be undone for exactly
 * what it cost. On a laptop the tools sit on the left and the picked room on the right; on a
 * phone both sit under the floor plan.
 */
export class InteriorEditor {
  private el: HTMLElement;
  private view: InteriorView | null = null;
  private scene: InteriorScene | null = null;
  private rooms: Room[] = [];
  private floor = 0;
  private tab: Tab = 'rooms';
  private tool: Tool = { t: 'look' };
  /** How fancy "Furnish for me" makes bedrooms: 1 Simple … 4 Suite. */
  private level = 2;
  /** The tool was picked by the editor, not the player. */
  private preset = false;
  /** Turned by hand (R); null faces the nearest wall. */
  private rot: 0 | 1 | 2 | 3 | null = null;
  private pickedCell: number | null = null;
  private fill = true;
  private undoStack: Array<{ int: Interior; cost: number }> = [];
  /** Placed with a finger, waiting for Build. */
  private wait: { from: { x: number; y: number }; to: { x: number; y: number }; dragged: boolean } | null = null;
  private down: { x: number; y: number; cx: number; cy: number; moved: boolean; pan: boolean; orbit?: boolean } | null = null;
  private touches = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private lastFocus: Element | null = null;

  constructor(root: HTMLElement, private h: InteriorHandlers) {
    this.el = document.createElement('div');
    this.el.className = 'int';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Main Building editor');
    this.el.innerHTML = `
      <header class="int-head">
        <h2>Main Building</h2>
        <p class="int-sum" data-sum></p>
        <button class="int-undo" data-undo title="Undo (Ctrl+Z)">↶ Undo</button>
        <button class="int-done" data-close>Done</button>
      </header>
      <aside class="int-side">
        <nav class="int-tabs" role="tablist" data-tabs></nav>
        <div class="int-tools" data-tools></div>
      </aside>
      <div class="int-stage">
        <canvas data-canvas></canvas>
        <div class="int-labels" data-labels aria-hidden="true"></div>
        <nav class="int-floors" data-floors></nav>
        ${LOOK_BUTTONS}
        <div class="int-yes" data-yes hidden><button data-turnit>⟳ Turn</button><button data-no>✕ Cancel</button><button class="go" data-build></button></div>
        <p class="int-msg" data-msg role="status"></p>
      </div>
      <section class="int-card" data-card></section>`;
    root.appendChild(this.el);
    this.el.addEventListener('click', (e) => this.onClick(e.target as HTMLElement));
    this.el.addEventListener('change', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.matches('[data-fill]')) this.fill = t.checked;
    });
    window.addEventListener('keydown', (e) => this.onKey(e), true);
    const canvas = this.q<HTMLCanvasElement>('[data-canvas]');
    canvas.addEventListener('pointerdown', (e) => this.onDown(e, canvas));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('pointercancel', (e) => {
      this.touches.delete(e.pointerId);
      this.down = null;
      this.scene?.setGhost(null);
    });
    canvas.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && !this.down && this.scene?.setGhost(null));
    ownStrokes(canvas);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.scene?.zoomBy(e.deltaY < 0 ? 1.12 : 0.9);
    }, { passive: false });
    new ResizeObserver(() => this.scene?.resize()).observe(canvas);
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.el.querySelector<T>(sel)!;
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(v: InteriorView): void {
    if (this.view?.id !== v.id) this.undoStack = [];
    const empty = v.interior.floors.every((f) => !f.walls.length && !f.items.length);
    this.floor = 0;
    this.pickedCell = null;
    this.tab = 'rooms';
    this.tool = empty ? { t: 'room', use: 'reception' } : { t: 'look' };
    this.preset = empty;
    this.lastFocus = document.activeElement;
    this.el.hidden = false;
    if (!this.scene) {
      this.scene = new InteriorScene(this.q<HTMLCanvasElement>('[data-canvas]'));
      this.scene.onDraw = () => this.placeLabels();
    }
    this.scene.resetView();
    this.update(v);
    this.say('');
    this.q('[data-close]').focus({ preventScroll: true });
    requestAnimationFrame(() => this.scene?.resize());
  }

  update(v: InteriorView): void {
    this.view = v;
    if (this.floor >= v.interior.floors.length) this.floor = v.interior.floors.length - 1;
    this.rooms = roomsOf(v.interior, v.w, v.h);
    if (!this.el.hidden) this.render();
  }

  close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.undoStack = [];
    (this.lastFocus as HTMLElement | null)?.focus?.({ preventScroll: true });
    this.h.onClose();
  }

  // ---------- input ----------

  private onKey(e: KeyboardEvent): void {
    if (this.el.hidden) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      if (this.tool.t !== 'look') this.setTool({ t: 'look' });
      else if (this.pickedCell !== null) this.pick(null);
      else this.close();
    } else if (k === 'r') this.turn();
    else if (k === 'z' && (e.ctrlKey || e.metaKey)) this.undo();
    else if (k === '+' || k === '=') this.scene?.zoomBy(1.2);
    else if (k === '-') this.scene?.zoomBy(0.83);
    // Everything else stays with the editor, but Tab, Enter and Space work its buttons.
    else return void (['tab', 'enter', ' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k) || e.stopPropagation());
    e.preventDefault();
    e.stopPropagation();
  }

  private onClick(t: HTMLElement): void {
    if (t.closest('[data-build]') && this.wait) {
      const w = this.wait;
      return this.apply(w.from, w.to, w.dragged);
    }
    if (t.closest('[data-turnit]')) {
      this.turn();
      return this.showWait();
    }
    if (onLook(t, this.scene)) return;
    // Anything else you tap, Cancel too, drops what was waiting; the plan itself moves it.
    if (this.wait && !t.closest('canvas')) {
      this.wait = null;
      this.showWait();
      this.say('');
    }
    if (t.closest('[data-no]')) return;
    const b = t.closest<HTMLElement>('button');
    const v = this.view;
    if (!b || !v) return;
    const d = b.dataset;
    if ('close' in d) return this.close();
    if (d.fit) {
      pickFit(d.fit as GuestType);
      this.q('[data-card]').innerHTML = this.cardHtml();
      return;
    }
    if ('undo' in d) return this.undo();
    if (d.floor) {
      this.floor = Number(d.floor);
      this.pickedCell = null;
      return this.render();
    }
    if ('addfloor' in d) return this.commit(addFloor(v.interior, v.w, v.h, d.addfloor === 'copy'), () => (this.floor = v.interior.floors.length));
    if ('dropfloor' in d) return this.commit(removeTopFloor(v.interior));
    if (d.tab) {
      this.tab = d.tab as Tab;
      this.tool = { t: 'look' };
      return this.render();
    }
    if (d.lock) return this.say(`Research ${d.lock} first: Business, then Research`, true);
    if (d.level) {
      this.level = Number(d.level);
      return this.render();
    }
    if (d.design) return this.setTool({ t: 'design', id: Number(d.design) });
    if ('designer' in d) return this.h.onDesigner();
    if ('updaterooms' in d) return this.h.onUpdateRooms();
    if (d.use) return this.setTool({ t: 'room', use: d.use as Use });
    if (d.item) return this.setTool({ t: 'item', kind: d.item as ItemKind });
    if (d.tool) return this.setTool({ t: d.tool } as Tool);
    if (d.side) return this.resize(d.side as Side, Number(d.by) as 1 | -1);
    if (d.price) {
      this.h.onPrice(Number(d.wing), Number(d.price) as PriceStep);
      const w = v.wings.find((x) => x.id === Number(d.wing));
      if (w) w.price = Number(d.price) as PriceStep;
      return this.render();
    }
    const room = this.picked();
    if ('unpick' in d) return this.pick(null);
    if (!room) return;
    if (d.rate) {
      this.h.onRate(room.cls, this.designOf(room)?.id, Number(d.rate) as PriceStep);
      return this.render();
    }
    if ('furnish' in d) return this.commit(furnish(v.interior, v.w, v.h, room.floor, room.cells[0], (x) => v.has(x), room.works ? Math.min(4, Math.max(this.level, room.cls + 1)) : this.level), undefined, 'Nothing more fits here, or it needs research');
    if ('moreitems' in d) {
      this.tab = 'items';
      return this.render();
    }
    if ('clear' in d) return this.commit(setUse(v.interior, v.w, v.h, room.floor, room.cells[0], 'hall'));
  }

  private setTool(t: Tool): void {
    const same = JSON.stringify(t) === JSON.stringify(this.tool);
    // Tapping your own pick again drops it, but not one the editor made for you.
    this.tool = same && !this.preset ? { t: 'look' } : t;
    this.preset = false;
    this.rot = null;
    this.say('');
    this.render();
  }

  private turn(): void {
    this.rot = (((this.rot ?? -1) + 1) % 4) as 0 | 1 | 2 | 3;
    this.render();
  }

  private pick(cell: number | null): void {
    this.pickedCell = cell;
    this.render();
  }

  private designOf(r: Room): RoomDesign | undefined {
    return r.design && this.view!.designs.find((d) => d.id === r.design!.d);
  }

  private picked(): Room | null {
    return this.pickedCell === null ? null : (roomAt(this.rooms, this.floor, this.pickedCell) ?? null);
  }

  /** What a finger points at, in tiles. Seen at an angle, walls and furniture stand in front of the floor behind them. */
  private spot(e: PointerEvent): { x: number; y: number } | null {
    const s = this.scene;
    if (!s) return null;
    const t = this.tool.t;
    if (t === 'take' || (t === 'look' && !this.down?.moved)) {
      const it = this.view!.interior.floors[this.floor].items[s.itemUnder(e.clientX, e.clientY)];
      if (it) return { x: it.x + 0.5, y: it.y + 0.5 };
    }
    return s.pointAt(e.clientX, e.clientY, t === 'door' || t === 'unwall' ? 0.21 : 0);
  }

  private onDown(e: PointerEvent, canvas: HTMLCanvasElement): void {
    const p = this.spot(e);
    if (!p) return;
    canvas.setPointerCapture(e.pointerId);
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.touches.size === 2) {
      // Two fingers look around: forget the stroke the first one began.
      this.down = null;
      this.pinch = this.spread();
      this.twist.start(this.slant());
      return this.showWait();
    }
    this.down = { ...p, cx: e.clientX, cy: e.clientY, moved: false, pan: e.button !== 0 || this.tool.t === 'look', orbit: e.button === 2 };
    if (!this.down.pan) this.preview(p);
  }

  /** Show again what waits for Build, with its price. */
  private showWait(): void {
    const yes = this.q('[data-yes]');
    const w = this.wait;
    const v = this.view!;
    yes.hidden = !w;
    this.scene?.setGhost(null);
    if (!w) return;
    this.down = { ...w.from, cx: 0, cy: 0, moved: w.dragged, pan: false };
    this.preview(w.to);
    this.down = null;
    const c = this.cellOf(w.to);
    let next: Interior | null = null;
    let why = '';
    if (this.tool.t === 'design') {
      const r = c && this.stamp(c);
      if (r?.ok) next = r.int;
      else why = r ? r.reason : 'Tap a tile inside';
    } else {
      const p = this.roomPlan(w.from, w.to, w.dragged);
      if (p && 'next' in p) {
        next = editCost(v.w, v.h, v.interior, p.full) > v.money ? p.next : p.full;
      } else why = p?.reason ?? 'Tap a tile inside';
    }
    const cost = next ? editCost(v.w, v.h, v.interior, next) : 0;
    if (cost > v.money) why = 'Not enough coins';
    if (why) this.say(why, true);
    else if (this.tool.t === 'design') this.say('Tap another spot to move it');
    this.q('[data-turnit]').hidden = this.tool.t !== 'design';
    const b = this.q<HTMLButtonElement>('[data-build]');
    b.disabled = !!why || !next;
    b.textContent = `✓ Build${next && !why ? ` · ${coins(cost)}` : ''}`;
  }

  private twist = new Twist();

  private slant(): number {
    const [a, b] = [...this.touches.values()];
    return Math.atan2(b.y - a.y, b.x - a.x);
  }

  private spread(): number {
    const [a, b] = [...this.touches.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private onMove(e: PointerEvent): void {
    const was = this.touches.get(e.pointerId);
    if (was) this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.touches.size === 2 && was) {
      const s = this.spread();
      this.scene?.panBy((e.clientX - was.x) / 2, (e.clientY - was.y) / 2);
      if (this.pinch) this.scene?.zoomBy(s / this.pinch);
      this.pinch = s;
      const a = this.slant();
      this.scene?.orbit(this.twist.by(a), 0);
      return;
    }
    const d = this.down;
    if (d && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) > (e.pointerType === 'mouse' ? 8 : 14)) d.moved = true;
    if (d?.pan) {
      if (d.moved && was && d.orbit) this.scene?.orbit((was.x - e.clientX) * 0.008, (e.clientY - was.y) * 0.006);
      else if (d.moved && was) this.scene?.panBy(e.clientX - was.x, e.clientY - was.y);
      return;
    }
    const p = this.spot(e);
    if (p) this.preview(p);
  }

  private onUp(e: PointerEvent): void {
    this.touches.delete(e.pointerId);
    const d = this.down;
    this.down = null;
    if (!d) return;
    this.scene?.setGhost(null);
    const p = this.spot(e);
    if (!p || (d.pan && d.moved) || e.button !== 0) return this.showWait();
    if (e.pointerType !== 'mouse' && (this.tool.t === 'design' || this.tool.t === 'room')) {
      this.wait = { from: d, to: p, dragged: d.moved };
      return this.showWait();
    }
    this.apply(d, p, d.moved);
  }

  /** The wall nearest a spot, inside or outer. */
  private edgeNear(p: { x: number; y: number }): number | null {
    const { w, h } = this.view!;
    const x = Math.max(0, Math.min(w - 1, Math.floor(p.x)));
    const y = Math.max(0, Math.min(h - 1, Math.floor(p.y)));
    if (p.x < -1 || p.y < -1 || p.x > w + 1 || p.y > h + 1) return null;
    const near: Array<[number, number]> = [[p.x - x, edgeV(w, x, y)], [x + 1 - p.x, edgeV(w, x + 1, y)], [p.y - y, edgeH(w, h, x, y)], [y + 1 - p.y, edgeH(w, h, x, y + 1)]];
    return near.sort((a, b) => a[0] - b[0])[0][1];
  }

  /** The nearest edge that is a wall now (for doors and taking walls out), a little further away if need be. */
  private wallNear(p: { x: number; y: number }): number | null {
    const v = this.view!;
    const fl = v.interior.floors[this.floor];
    let best: number | null = null;
    let near = 0.7;
    for (const e of [...fl.walls, ...Array.from({ length: this.floor === 0 ? v.w : 0 }, (_, x) => edgeH(v.w, v.h, x, v.h))]) {
      const i = edgeInfo(v.w, v.h, e);
      const dist = i.vertical ? Math.hypot(p.x - i.x, Math.max(0, i.y - p.y, p.y - i.y - 1)) : Math.hypot(p.y - i.y, Math.max(0, i.x - p.x, p.x - i.x - 1));
      if (dist < near) [near, best] = [dist, e];
    }
    return best;
  }

  private corner(p: { x: number; y: number }): [number, number] {
    const { w, h } = this.view!;
    return [Math.max(0, Math.min(w, Math.round(p.x))), Math.max(0, Math.min(h, Math.round(p.y)))];
  }

  private cellOf(p: { x: number; y: number }, clamp = false): { x: number; y: number } | null {
    const { w, h } = this.view!;
    let [x, y] = [Math.floor(p.x), Math.floor(p.y)];
    if (clamp) [x, y] = [Math.max(0, Math.min(w - 1, x)), Math.max(0, Math.min(h - 1, y))];
    return x >= 0 && y >= 0 && x < w && y < h ? { x, y } : null;
  }

  private run(from: { x: number; y: number }, to: { x: number; y: number }): number[] {
    const { w, h } = this.view!;
    return wallRun(w, h, ...this.corner(from), ...this.corner(to));
  }

  private preview(p: { x: number; y: number }): void {
    const v = this.view!;
    const s = this.scene!;
    const c = this.cellOf(p);
    const d = this.down;
    switch (this.tool.t) {
      case 'wall':
      case 'unwall': {
        const on = this.tool.t === 'wall';
        const run = d?.moved ? this.run(d, p) : [];
        const one = on ? this.edgeNear(p) : this.wallNear(p);
        if (run.length && on) this.say(`${run.length} tiles · ${run.length * WALL_COST} coins`);
        return s.setGhost({ ok: on, edges: run.length ? run : one !== null ? [one] : [] });
      }
      case 'door': {
        const e = this.wallNear(p);
        return s.setGhost(e === null ? null : { ok: toggleDoor(v.interior, v.w, v.h, this.floor, e).ok, edges: [e] });
      }
      case 'stairs':
        return s.setGhost(c && { ok: moveStairs(v.interior, v.w, v.h, c.y * v.w + c.x).ok, cells: [c.y * v.w + c.x] });
      case 'room': {
        const a = d ? this.cellOf(d, true)! : c;
        const b = this.cellOf(p, !!d);
        if (!a || !b) return s.setGhost(null);
        if (!d?.moved) {
          const r = roomAt(this.rooms, this.floor, b.y * v.w + b.x);
          return s.setGhost({ ok: true, cells: r && this.closed(r) ? r.cells : [b.y * v.w + b.x] });
        }
        const cells: number[] = [];
        for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) cells.push(y * v.w + x);
        const ok = cells.length >= USES[this.tool.use].min;
        this.say(`${Math.abs(a.x - b.x) + 1} × ${Math.abs(a.y - b.y) + 1}${ok ? '' : `: needs ${USES[this.tool.use].min} tiles`}`, !ok);
        return s.setGhost({ ok, cells });
      }
      case 'design': {
        const r = c && this.stamp(c);
        if (!r) return s.setGhost(null);
        this.say(r.ok ? '' : r.reason, !r.ok);
        return s.setGhost({ ok: r.ok, cells: r.cells });
      }
      case 'item': {
        if (!c) return s.setGhost(null);
        const it = this.itemHere(this.tool.kind, c);
        return s.setGhost({ ok: !itemProblem(v.interior, v.w, v.h, this.floor, it), item: it });
      }
      case 'take':
        return s.setGhost(c && { ok: false, cells: itemAt(v.interior, this.floor, c.x, c.y) ? [c.y * v.w + c.x] : [] });
    }
  }

  /** The picked design's room around a tile, turned so its door opens on a hallway. */
  private stamp(c: { x: number; y: number }) {
    const v = this.view!;
    const d = this.tool.t === 'design' ? v.designs.find((k) => k.id === (this.tool as { id: number }).id) : undefined;
    return d ? stampDesign(v.interior, v.w, v.h, this.floor, c.x, c.y, d, this.rot as Turn | null) : null;
  }

  private itemHere(kind: ItemKind, c: { x: number; y: number }): Item {
    const v = this.view!;
    return { kind, ...c, rot: this.rot ?? facing(v.interior, v.w, v.h, this.floor, c.x, c.y) };
  }

  /** Walled off from the way in and the stairs, so it can become a private room. */
  private closed(r: Room): boolean {
    const { w, h, interior } = this.view!;
    const wayIn = r.floor === 0 ? (h - 1) * w + doorColumn(interior, w) : -1;
    return r.use !== 'hall' || !(r.cells.includes(stairsCell(interior)) || r.cells.includes(wayIn));
  }

  /** What a drag or a tap with a kind of room would do. */
  private roomPlan(from: { x: number; y: number }, to: { x: number; y: number }, dragged: boolean): { next: Interior; full: Interior; cell: number } | { reason: string } | null {
    if (this.tool.t !== 'room') return null;
    const v = this.view!;
    const f = this.floor;
    const c = this.cellOf(to);
    const use = this.tool.use;
    const a = this.cellOf(from, true)!;
    const b = this.cellOf(to, true)!;
    let next: Interior;
    if (dragged && (a.x !== b.x || a.y !== b.y)) {
      const n = (Math.abs(a.x - b.x) + 1) * (Math.abs(a.y - b.y) + 1);
      if (n < USES[use].min) return { reason: `A ${USES[use].name} needs ${USES[use].min} tiles` };
      next = drawRoom(v.interior, v.w, v.h, f, a.x, a.y, b.x, b.y, use);
    } else {
      if (!c) return null;
      const r = roomAt(this.rooms, f, c.y * v.w + c.x);
      if (!r || (use !== 'hall' && !this.closed(r))) return { reason: 'Drag a box to build it, or wall off an area and tap it' };
      next = setUse(v.interior, v.w, v.h, f, c.y * v.w + c.x, use);
    }
    const cell = b.y * v.w + b.x;
    return { next, cell, full: this.fill ? furnish(next, v.w, v.h, f, cell, (x) => v.has(x), this.level) : next };
  }

  private apply(from: { x: number; y: number }, to: { x: number; y: number }, dragged: boolean): void {
    const v = this.view!;
    const c = this.cellOf(to);
    const f = this.floor;
    switch (this.tool.t) {
      case 'look':
        return this.pick(c ? c.y * v.w + c.x : null);
      case 'wall':
      case 'unwall': {
        const on = this.tool.t === 'wall';
        let run = dragged ? this.run(from, to) : [];
        if (!run.length) run = [on ? this.edgeNear(to) : this.wallNear(to)].filter((e): e is number => e !== null);
        const next = setWalls(v.interior, v.w, v.h, f, run, on);
        const full = on && this.fill ? this.finish(next) : next;
        if (full !== next) {
          const r = this.h.onEdit(full);
          if (r.ok) return this.settled(full, r);
        }
        return this.commit(next, undefined, on ? 'There’s a wall there already' : 'Tap or drag along an inside wall');
      }
      case 'door': {
        const e = this.wallNear(to);
        const r = e === null ? { ok: false as const, reason: 'Tap a wall' } : toggleDoor(v.interior, v.w, v.h, f, e);
        return r.ok ? this.commit(r.int) : this.say(r.reason, true);
      }
      case 'stairs': {
        const r = c ? moveStairs(v.interior, v.w, v.h, c.y * v.w + c.x) : { ok: false as const, reason: 'Tap a tile inside' };
        return r.ok ? this.commit(r.int) : this.say(r.reason, true);
      }
      case 'room': {
        const plan = this.roomPlan(from, to, dragged);
        if (!plan) return;
        if ('reason' in plan) return this.say(plan.reason, true);
        const { next, full, cell } = plan;
        const done = () => (this.pickedCell = cell);
        // Short of coins for the furniture? The walls alone will do for now.
        const r = this.h.onEdit(full);
        if (r.ok || r.reason !== 'Not enough coins' || full === next) return this.settled(full, r, done);
        return this.commit(next, done);
      }
      case 'design': {
        const r = c && this.stamp(c);
        if (!r) return;
        if (!r.ok) return this.say(r.reason, true);
        return this.commit(r.int, () => (this.pickedCell = r.cells[0]));
      }
      case 'item': {
        if (!c) return;
        const it = this.itemHere(this.tool.kind, c);
        const why = itemProblem(v.interior, v.w, v.h, f, it);
        if (why) return this.say(why, true);
        return this.commit(addItem(v.interior, f, it), () => (this.pickedCell = c.y * v.w + c.x));
      }
      case 'take':
        if (!c || !itemAt(v.interior, f, c.x, c.y)) return this.say('Tap a piece of furniture', true);
        return this.commit(removeItem(v.interior, f, c.x, c.y));
    }
  }

  /** A wall through a working room leaves parts of it short: furnish them too. */
  private finish(next: Interior): Interior {
    const v = this.view!;
    let out = next;
    for (const r of roomsOf(next, v.w, v.h)) {
      if (r.floor !== this.floor || r.use === 'hall' || r.area < USES[r.use].min) continue;
      const was = roomAt(this.rooms, r.floor, r.cells[0]);
      if (was?.works && was.area !== r.area) out = furnish(out, v.w, v.h, r.floor, r.cells[0], (x) => v.has(x), this.level);
    }
    return out;
  }

  // ---------- changes ----------

  private commit(next: Interior, then?: () => void, same = ''): void {
    if (JSON.stringify(next) === JSON.stringify(this.view!.interior)) return this.say(same, !!same);
    this.settled(next, this.h.onEdit(next), then);
  }

  private settled(next: Interior, r: Done, then?: () => void): void {
    if (!r.ok) return this.say(r.reason, true);
    this.wait = null;
    this.showWait();
    this.undoStack.push({ int: this.view!.interior, cost: r.cost });
    then?.();
    this.say(r.cost > 0 ? `−${coins(r.cost)} coins` : r.cost < 0 ? `+${coins(r.cost)} coins back` : '');
    this.update({ ...this.view!, interior: next });
  }

  private undo(): void {
    const u = this.undoStack.pop();
    if (!u) return this.say('Nothing to undo');
    const r = this.h.onEdit(u.int, -u.cost);
    if (!r.ok) {
      this.undoStack.push(u);
      return this.say(r.reason, true);
    }
    this.say('Undone');
    this.update({ ...this.view!, interior: u.int });
  }

  private resize(side: Side, by: 1 | -1): void {
    const r = this.h.onResize(side, by);
    if (!r.ok) return this.say(r.reason, true);
    // Older plans no longer fit these walls.
    this.undoStack = [];
    this.pickedCell = null;
    this.say(r.cost > 0 ? `−${coins(r.cost)} coins` : `+${coins(r.cost)} coins back`);
  }

  // ---------- drawing ----------

  private say(text: string, bad = false): void {
    const m = this.q('[data-msg]');
    m.textContent = text || this.hint();
    m.classList.toggle('bad', bad);
  }

  private hint(): string {
    const keys = this.el.closest('.touch') ? '' : ' · R turns it';
    switch (this.tool.t) {
      case 'look': return this.picked() ? '' : 'Tap a room to see it, or pick a tool';
      case 'wall': return 'Drag along the grid to draw a wall';
      case 'unwall': return 'Drag along a wall to take it out';
      case 'door': return 'Tap a wall to add a door, or a door to close it';
      case 'stairs': return 'Tap where the stairs should go';
      case 'room': return this.tool.use === 'hall' ? 'Tap a room to turn it back into hallway' : `Drag a box for the ${USES[this.tool.use].name}, or tap a walled-off area`;
      case 'design': return `Tap where the room should go${keys}`;
      case 'item': return `Tap a tile for the ${ITEMS[this.tool.kind].name}${keys}`;
      case 'take': return 'Tap furniture to take it out';
    }
  }

  private render(): void {
    const v = this.view;
    if (!v) return;
    const s = summarise(v.interior, v.w, v.h, this.rooms);
    this.q('[data-sum]').innerHTML = `<b>${s.rooms}</b> bedroom${s.rooms === 1 ? '' : 's'}${v.roomsInUse ? ` (${v.roomsInUse} in use)` : ''} · <b>${s.venues}</b> venue${s.venues === 1 ? '' : 's'}${s.reception ? ' · front desk' : ''}${s.broken ? ` · <em>${s.broken} not ready</em>` : ''}`;
    this.q<HTMLButtonElement>('[data-undo]').disabled = !this.undoStack.length;
    const n = v.interior.floors.length;
    this.q('[data-floors]').innerHTML = v.interior.floors.map((_, f) => `<button data-floor="${f}" class="${f === this.floor ? 'on' : ''}" aria-pressed="${f === this.floor}">${f === 0 ? 'Ground' : f + 1}</button>`).reverse().join('');
    this.q('[data-tabs]').innerHTML = TABS.map(([id, name]) => `<button role="tab" data-tab="${id}" aria-selected="${this.tab === id}" class="${this.tab === id ? 'on' : ''}">${name}</button>`).join('');
    this.q('[data-tools]').innerHTML = this.toolsHtml(n);
    this.q('[data-card]').innerHTML = this.cardHtml();
    this.el.classList.toggle('has-card', !!this.picked());
    if (!this.q('[data-msg]').classList.contains('bad') || this.tool.t === 'look') this.say(this.q('[data-msg]').textContent?.includes('coins') ? this.q('[data-msg]').textContent! : '');
    this.labels();
    this.scene?.show(v.w, v.h, this.floor, v.interior, this.rooms, this.picked());
  }

  private chip(attr: string, icon: string, name: string, sub: string, on: boolean, topic?: string): string {
    const lock = topic && !this.view!.has(topic) ? (NODES.find((n) => n.id === topic)?.name ?? topic) : null;
    return `<button ${lock ? `data-lock="${lock}"` : attr} class="tool-chip ${on ? 'on' : ''} ${lock ? 'locked' : ''}" aria-pressed="${on}"><span>${icon}</span><b>${name}</b><small>${lock ? `🔒 ${lock}` : sub}</small></button>`;
  }

  private toolsHtml(n: number): string {
    const v = this.view!;
    const t = this.tool;
    if (this.tab === 'walls')
      return [
        this.chip('data-tool="wall"', '🧱', 'Wall', `${WALL_COST} a tile`, t.t === 'wall'),
        this.chip('data-tool="unwall"', '🔨', 'Take out wall', '½ back', t.t === 'unwall'),
        this.chip('data-tool="door"', '🚪', 'Door', `${DOOR_COST}`, t.t === 'door'),
        this.chip('data-tool="stairs"', '🪜', 'Move stairs', 'All floors', t.t === 'stairs'),
      ].join('');
    if (this.tab === 'rooms')
      return `${v.updates ? `<button class="int-update" data-updaterooms><b>↑ Update ${v.updates.done + v.updates.stuck} room${v.updates.done + v.updates.stuck === 1 ? '' : 's'}</b><small>${v.updates.done ? (v.updates.cost < 0 ? `+${coins(v.updates.cost)} coins back` : `${coins(v.updates.cost)} coins`) : 'No space for the new size'}</small></button>` : ''}<h4 class="int-group">Your designs</h4>` +
        v.designs.map((d) => this.chip(`data-design="${d.id}"`, '🛏️', d.name, `${d.w} × ${d.h} ${'◆'.repeat(designClass(d))} · from ${coins(roomCost(d))}`, t.t === 'design' && t.id === d.id)).join('') +
        `<button class="tool-chip" data-designer><span>✏️</span><b>Room designer</b><small>Change or add</small></button><h4 class="int-group">Or draw a room</h4>` +
        `<label class="int-fill"><input type="checkbox" data-fill ${this.fill ? 'checked' : ''}/> Furnish for me</label>` +
        (this.fill && t.t === 'room' && t.use === 'bedroom'
          ? `<div class="int-level" role="group" aria-label="How fancy">${CLASSES.map((c, i) => `<button data-level="${i + 1}" class="${this.level === i + 1 ? 'on' : ''}" aria-pressed="${this.level === i + 1}">${c.name}</button>`).join('')}<small>Suits: ${CLASSES[this.level - 1].suits.toLowerCase().replace('vips', 'VIPs')}</small></div>`
          : '') +
        USE_LIST.filter((u) => !USES[u].ground || this.floor === 0)
          .sort((a, b) => (a === 'hall' ? 1 : 0) - (b === 'hall' ? 1 : 0))
          .map((u) => this.chip(`data-use="${u}"`, USE_ICON[u], USES[u].name, u === 'hall' ? 'Undo a room' : `${USES[u].min}+ tiles`, t.t === 'room' && t.use === u, USES[u].topic))
          .join('');
    if (this.tab === 'items') {
      const use = this.picked()?.use;
      const kinds = (Object.keys(ITEMS) as ItemKind[]).filter((k) => !use || use === 'hall' || allowed(use, k));
      return this.chip('data-tool="take"', '🗑️', 'Take out', '½ back', t.t === 'take') + kinds.map((k) => this.chip(`data-item="${k}"`, ITEM_ICON[k], ITEMS[k].name, coins(ITEMS[k].cost), t.t === 'item' && t.kind === k, ITEMS[k].topic)).join('');
    }
    const side = (id: Side, name: string) => `<div class="int-push"><b>${name}</b><button data-side="${id}" data-by="-1" aria-label="Pull in the ${name.toLowerCase()}">−</button><button data-side="${id}" data-by="1" aria-label="Push out the ${name.toLowerCase()}">+</button></div>`;
    const each = v.w * v.h * FLOOR_TILE;
    return `<div class="int-size"><h4>Size <b>${v.w} × ${v.h}</b></h4>${side('back', 'Back')}${side('front', 'Front')}${side('left', 'Left')}${side('right', 'Right')}<small>${SHELL_TILE + FLOOR_TILE * (n - 1)} coins a tile · half back</small></div>
      <div class="int-size"><h4>Floors <b>${n} of ${MAIN_MAX_FLOORS}</b></h4>
        ${n < MAIN_MAX_FLOORS ? `<button class="wide" data-addfloor="empty">+ Empty floor <small>${coins(each)}</small></button><button class="wide" data-addfloor="copy">+ Copy the top floor <small>${coins(editCost(v.w, v.h, v.interior, addFloor(v.interior, v.w, v.h, true)))}</small></button>` : ''}
        ${n > 1 ? '<button class="wide" data-dropfloor>− Take off the top floor</button>' : ''}</div>`;
  }

  private cardHtml(): string {
    const r = this.picked();
    const v = this.view!;
    if (!r) return '<p class="int-empty">Tap a room to see how good it is.</p>';
    const d = USES[r.use];
    const head = (title: string, sub: string) => `<header><h3>${USE_ICON[r.use]} ${title}</h3><button class="x" data-unpick aria-label="Close">✕</button></header><p class="int-sub">${sub}</p>`;
    if (r.use === 'hall') return head('Hallway', `${r.area} tiles · ${d.hint}`);
    const wing = v.wings.find((x) => x.floor === r.floor && r.cells.includes(x.cell));
    const bed = r.use === 'bedroom';
    const c = CLASSES[r.cls - 1];
    const next = bed ? CLASSES[r.cls] : undefined;
    const todo = next ? [r.area < next.area ? `${next.area} tiles` : '', !r.items.some((i) => i.kind === 'bath') ? 'a Bathroom' : '', r.comfort < next.comfort ? `${next.comfort - r.comfort} more comfort` : ''].filter(Boolean) : [];
    const parts = bed ? comfortOf(r) : [];
    const design = bed ? this.designOf(r) : undefined;
    const rate = bed && r.works ? v.rate(r.cls, design?.id) : null;
    const notes = bed ? (r.windows ? [] : ['🌑 No window']) : r.windows ? ['☀️ Daylight'] : [];
    return `${head(design ? design.name : bed ? `${c.name} Bedroom` : d.name, `${design ? `${c.name} bedroom · ` : ''}${r.area} tiles${bed ? ` · comfort ${r.comfort}` : r.works && r.units > 1 ? ` · ${r.units}${r.use === 'restroom' ? ' stalls' : ' at a time'}` : ''}`)}
      ${r.works ? `<p class="int-stars">${(bed ? '◆' : '★').repeat(Math.round(r.quality))}<i>${(bed ? '◆' : '★').repeat((bed ? 4 : 5) - Math.round(r.quality))}</i></p>` : `<p class="int-warn">⚠ ${r.why}</p>`}
      ${design && design.v > r.design!.v ? '<p class="int-next">↑ The design has changed since: update it from the Rooms tab.</p>' : ''}
      ${rate ? `<div class="bprices" role="group" aria-label="Price a night">${rate.prices.map((p, i) => `<button data-rate="${i}" class="${i === rate.step ? 'on' : ''}" aria-pressed="${i === rate.step}"><span>${PRICE_STEPS[i].label}</span><b>${p}</b></button>`).join('')}</div>` : ''}
      ${next && r.works ? `<p class="int-next">${next.name} needs ${todo.join(', ') || 'a little more'}</p>` : ''}
      ${parts.length ? `<div class="why">${parts.map((p) => `<span class="${p.points > 0 ? 'ok' : 'no'}">${p.text} <b>${p.points > 0 ? '+' : '−'}${Math.abs(p.points)}</b></span>`).join('')}</div>` : ''}
      ${notes.length ? `<p class="int-notes">${notes.map((x) => `<span>${x}</span>`).join('')}</p>` : ''}
      ${wing?.prices.length ? `<div class="bprices">${PRICE_STEPS.map((p, i) => `<button data-price="${i}" data-wing="${wing.id}" class="${i === wing.price ? 'on' : ''}">${p.label}<b>${wing.prices[i]}</b></button>`).join('')}</div>` : ''}
      ${wing?.line ? `<p class="int-sub">${wing.line}</p>` : ''}
      <div class="int-acts"><button data-furnish>${next && r.works ? `Upgrade to ${CLASSES[Math.min(3, Math.max(this.level - 1, r.cls))].name}` : 'Furnish for me'}</button><button data-moreitems>Add furniture</button><button data-clear>Empty room</button></div>
      ${bed && r.works ? v.fit(r.cls, design?.id) : ''}`;
  }

  // ---------- room name tags ----------

  /** Rooms on this floor that are behind their design. */
  private old = new Set<number>();

  private labels(): void {
    this.old = new Set(outdatedRooms(this.view!.interior, this.view!.w, this.view!.h, this.view!.designs).filter((r) => r.floor === this.floor).map((r) => r.cells[0]));
    this.q('[data-labels]').innerHTML = this.rooms
      .filter((r) => r.floor === this.floor && r.use !== 'hall')
      .map((r) => `<span data-l="${r.cells[0]}" class="${r.works ? '' : 'bad'}">${r.works ? `${this.old.has(r.cells[0]) ? '<b>↑</b>' : ''}${USE_ICON[r.use]}<b>${(r.use === 'bedroom' ? '◆' : '★').repeat(Math.round(r.quality))}</b>` : `⚠ <b>${r.why}</b>`}</span>`)
      .join('');
  }

  private placeLabels(): void {
    const v = this.view;
    const s = this.scene;
    if (!v || !s) return;
    for (const el of this.el.querySelectorAll<HTMLElement>('[data-l]')) {
      const r = roomAt(this.rooms, this.floor, Number(el.dataset.l));
      if (!r) continue;
      const xs = r.cells.map((i) => i % v.w);
      // From above it sits on the back wall; from the side it floats over the middle of the room.
      const mid = r.cells[Math.floor(r.cells.length / 2)];
      const p = s.plan ? s.screenOf((Math.min(...xs) + Math.max(...xs) + 1) / 2, Math.floor(r.cells[0] / v.w) + 0.02) : s.screenOf((mid % v.w) + 0.5, Math.floor(mid / v.w) + 0.5, 0.75);
      const wide = (Math.max(...xs) - Math.min(...xs) + 1) * s.tilePx;
      el.style.maxWidth = `${Math.max(34, wide)}px`;
      el.classList.toggle('tiny', wide < 90);
      el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, -50%)`;
    }
  }
}
