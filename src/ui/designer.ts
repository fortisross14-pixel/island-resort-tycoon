import { DESIGN_MAX, DESIGN_MIN, NAME_MAX, designClass, designComfort, designCost, designDoor, designInterior, furnishDesign, nextClass, resizeDesign, roomCost, sameLayout, type DesignDraft, type RoomDesign } from '../sim/designs';
import { CLASSES, ITEMS, allowed, facing, type Item, type ItemKind, type Room } from '../sim/mainBuilding';
import { DEFAULT_PRICE, PRICE_STEPS, roomRateOf, type PriceStep } from '../sim/needs';
import { NODES } from '../sim/research';
import { InteriorScene } from '../render/interiorScene';
import { classStars, className } from './fitView';
import { ITEM_ICON } from './interior';
import { LOOK_BUTTONS, Twist, onLook, ownStrokes } from './lookButtons';

type Done = { ok: true; message: string; id?: number } | { ok: false; reason: string };

export interface DesignerHandlers {
  save(draft: DesignDraft): Done;
  remove(id: number): Done;
  /** Pay to bring everything built from it up to date. */
  update(id: number): Done;
  onClose(): void;
}

export interface DesignerView {
  designs: RoomDesign[];
  money: number;
  can(kind: ItemKind): boolean;
  /** Rooms standing from a design, and what updating the older ones costs. */
  uses(id: number): { rooms: number; older: number; cost: number; stuck: number };
  /** Why a room of this class can't be a building of its own yet, or null. */
  lock(cls: number): string | null;
}

type Tab = 'designs' | 'items' | 'size';
const TABS: Array<[Tab, string]> = [['designs', 'Designs'], ['items', 'Furniture'], ['size', 'Size']];
const KINDS = (Object.keys(ITEMS) as ItemKind[]).filter((k) => allowed('bedroom', k));
const coins = (n: number) => Math.abs(n).toLocaleString('en-US');
const tidy = (s: string) => s.replace(/[<>&"]/g, '');

/**
 * The room designer (Pass 13), full screen like the Main Building's editor: set the size, put
 * furniture in and watch the class change, name it and price it. Nothing is paid here: you pay
 * when you build a room, or update the ones that stand.
 */
export class RoomDesigner {
  private el: HTMLElement;
  private view: DesignerView | null = null;
  private scene: InteriorScene | null = null;
  private draft!: DesignDraft;
  private tab: Tab = 'items';
  private tool: ItemKind | null = null;
  /** The piece picked in the room. */
  private pick: number | null = null;
  private undoStack: DesignDraft[] = [];
  /** `look`: started on nothing, so it turns the room. `dx`, `dy`: from the finger to the middle of the piece. */
  private drag: { from: number; moved: boolean; x: number; y: number; look: boolean; dx: number; dy: number } | null = null;
  private touches = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private twist = new Twist();
  /** Waiting for "Save" or "Don't save" before going on. */
  private then: (() => void) | null = null;
  private lastFocus: Element | null = null;

  constructor(root: HTMLElement, private h: DesignerHandlers) {
    this.el = document.createElement('div');
    this.el.className = 'int des has-card';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Room designer');
    this.el.innerHTML = `
      <header class="int-head">
        <h2>Room designer</h2>
        <p class="int-sum" data-sum></p>
        <button data-undo title="Undo (Ctrl+Z)">↶ Undo</button>
        <button class="int-done" data-save>Save</button>
        <button data-close aria-label="Close the room designer">✕<span> Close</span></button>
      </header>
      <aside class="int-side">
        <nav class="int-tabs three" role="tablist" data-tabs></nav>
        <div class="int-tools" data-tools></div>
      </aside>
      <div class="int-stage">
        <canvas data-canvas></canvas>
        ${LOOK_BUTTONS}
        <div class="des-piece" data-piece hidden></div>
        <p class="int-msg" data-msg role="status"></p>
        <div class="des-ask" data-ask hidden><b>Save your changes first?</b><button data-asksave>Save</button><button data-askdrop>Don’t save</button><button data-askback>Go back</button></div>
      </div>
      <section class="int-card" data-card></section>`;
    root.appendChild(this.el);
    this.el.addEventListener('click', (e) => this.onClick(e.target as HTMLElement));
    this.el.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (!t.matches('[data-name]')) return;
      this.draft.name = tidy(t.value);
      this.head();
    });
    window.addEventListener('keydown', (e) => this.onKey(e), true);
    const canvas = this.q<HTMLCanvasElement>('[data-canvas]');
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touches.size === 2) {
        // Two fingers look around.
        const [a, b] = [...this.touches.values()];
        this.drag = null;
        this.pinch = Math.hypot(a.x - b.x, a.y - b.y);
        this.twist.start(Math.atan2(b.y - a.y, b.x - a.x));
        return this.scene?.setGhost(null);
      }
      // A piece can be picked up by any part of it you see, not just its tile.
      // While adding one, the tile counts: a tall piece mustn't block the free tile behind it.
      const c = this.tool ? this.cellAt(e) : null;
      const i = e.button !== 0 ? -1 : this.tool ? this.draft.items.findIndex((k) => k.x === c?.x && k.y === c?.y) : this.scene!.itemUnder(e.clientX, e.clientY);
      const p = this.scene!.pointAt(e.clientX, e.clientY);
      const it = this.draft.items[i];
      this.drag = { from: i, moved: false, x: e.clientX, y: e.clientY, look: i < 0 && (!this.tool || e.button !== 0), dx: it && p ? it.x + 0.5 - p.x : 0, dy: it && p ? it.y + 0.5 - p.y : 0 };
    });
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    ownStrokes(canvas);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.scene?.zoomBy(e.deltaY < 0 ? 1.12 : 0.9);
    }, { passive: false });
    canvas.addEventListener('pointercancel', (e) => {
      this.touches.delete(e.pointerId);
      this.drag = null;
      this.scene?.setGhost(null);
    });
    canvas.addEventListener('pointerleave', () => !this.drag && this.scene?.setGhost(null));
    new ResizeObserver(() => this.scene?.resize()).observe(canvas);
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.el.querySelector<T>(sel)!;
  }

  /** Something changed since the last save. */
  get edited(): boolean {
    return this.undoStack.length > 0;
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(v: DesignerView, id?: number): void {
    this.view = v;
    this.lastFocus = document.activeElement;
    this.el.hidden = false;
    if (!this.scene) {
      this.scene = new InteriorScene(this.q<HTMLCanvasElement>('[data-canvas]'), 1.05);
      this.scene.onDraw = () => this.placePiece();
    }
    this.tab = id === undefined ? 'designs' : 'items';
    this.load(v.designs.find((d) => d.id === id) ?? v.designs[0]);
    this.q('[data-close]').focus({ preventScroll: true });
    requestAnimationFrame(() => this.scene?.resize());
  }

  private close(): void {
    this.el.hidden = true;
    (this.lastFocus as HTMLElement | null)?.focus?.({ preventScroll: true });
    this.h.onClose();
  }

  private load(d: DesignDraft): void {
    this.draft = structuredClone(d);
    this.undoStack = [];
    this.pick = null;
    this.tool = null;
    this.then = null;
    this.scene?.resetView();
    this.say('');
    this.render();
  }

  private saved(): RoomDesign | undefined {
    return this.view!.designs.find((d) => d.id === this.draft.id);
  }

  private get dirty(): boolean {
    const s = this.saved();
    return !s || s.name !== this.draft.name || s.price !== this.draft.price || !sameLayout(s, this.draft);
  }

  /** Go on, but offer to keep the changes first. */
  private leave(go: () => void): void {
    if (!this.dirty) return go();
    this.then = go;
    this.render();
  }

  // ---------- input ----------

  private onKey(e: KeyboardEvent): void {
    if (this.el.hidden) return;
    const typing = e.target instanceof HTMLInputElement;
    const k = e.key.toLowerCase();
    const mine = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (k === 'escape') {
      mine();
      if (this.then) {
        this.then = null;
        return this.render();
      }
      if (this.tool || this.pick !== null) {
        this.tool = this.pick = null;
        return this.render();
      }
      return this.leave(() => this.close());
    }
    if (typing) {
      if (k === 'enter') (e.target as HTMLInputElement).blur();
      return void e.stopPropagation();
    }
    if (k === 'z' && (e.ctrlKey || e.metaKey)) this.undo();
    else if (k === 'r') this.turn();
    else if (k === 'delete' || k === 'backspace') this.takeOut();
    else return void (['tab', 'enter', ' '].includes(k) || e.stopPropagation());
    mine();
  }

  private onClick(t: HTMLElement): void {
    const b = t.closest<HTMLElement>('button');
    if (!b) return;
    if (onLook(t, this.scene)) return;
    const d = b.dataset;
    if ('close' in d) return this.leave(() => this.close());
    if ('undo' in d) return this.undo();
    if ('save' in d) return void this.save();
    if ('asksave' in d) {
      const go = this.then;
      if (this.save()) go?.();
      return;
    }
    if ('askdrop' in d) {
      const go = this.then;
      this.then = null;
      return go?.();
    }
    if ('askback' in d) {
      this.then = null;
      return this.render();
    }
    if (d.tab) {
      this.tab = d.tab as Tab;
      this.tool = null;
      return this.render();
    }
    if (d.open) {
      const next = this.view!.designs.find((x) => x.id === Number(d.open))!;
      return next.id === this.draft.id ? undefined : this.leave(() => this.load(next));
    }
    if ('fresh' in d) return this.leave(() => {
      this.load({ name: this.freeName('New room'), w: 3, h: 2, items: [], price: DEFAULT_PRICE });
      this.tab = 'items';
      this.render();
    });
    if ('copy' in d) return this.leave(() => {
      const { name, w, h, items, price } = this.draft;
      this.load({ name: this.freeName(name), w, h, items, price });
    });
    if ('drop' in d) return this.done(this.h.remove(this.draft.id!), () => this.load(this.view!.designs[0]));
    if ('update' in d) return this.done(this.h.update(this.draft.id!));
    if (d.lock) return this.say(`Research ${d.lock} first: Business, then Research`, true);
    if (d.item) {
      this.tool = this.tool === d.item ? null : (d.item as ItemKind);
      this.pick = null;
      return this.render();
    }
    if (d.fill) {
      const cls = Number(d.fill);
      const next = furnishDesign(this.draft, cls, (k) => this.view!.can(k));
      if (next.items.length === this.draft.items.length) return this.say(this.short(cls) ?? 'It has all that already', true);
      this.change(next);
      return this.say(designClass(next) < cls ? (this.short(cls) ?? '') : '', true);
    }
    if (d.wide || d.deep) return this.change(resizeDesign(this.draft, this.draft.w + Number(d.wide ?? 0), this.draft.h + Number(d.deep ?? 0)));
    if (d.price) return this.change({ ...this.draft, price: Number(d.price) as PriceStep });
    if ('turn' in d) return this.turn();
    if ('take' in d) return this.takeOut();
  }

  /** What stops this room from reaching a class. */
  private short(cls: number): string | null {
    const c = CLASSES[cls - 1];
    const { w, h, items } = this.draft;
    if (w * h < c.area) return `${cls === 4 ? 'A Suite' : `A ${c.name} room`} needs ${c.area} tiles: make it bigger`;
    if (cls > 1 && !items.some((i) => i.kind === 'bath') && !this.view!.can('bath')) return 'A Bathroom needs research first';
    return designComfort(this.draft) < c.comfort ? 'The rest needs research, or more space' : null;
  }

  private freeName(base: string): string {
    const stem = base.replace(/ \d+$/, '').slice(0, NAME_MAX - 3) || 'Room';
    const taken = new Set(this.view!.designs.map((d) => d.name.toLowerCase()));
    if (!taken.has(stem.toLowerCase())) return stem;
    for (let n = 2; ; n++) if (!taken.has(`${stem} ${n}`.toLowerCase())) return `${stem} ${n}`;
  }

  private cellAt(e: PointerEvent): { x: number; y: number } | null {
    const p = this.scene?.pointAt(e.clientX, e.clientY);
    if (!p) return null;
    const d = this.drag?.moved ? this.drag : null;
    const [x, y] = [Math.floor(p.x + (d?.dx ?? 0)), Math.floor(p.y + (d?.dy ?? 0))];
    return x >= 0 && y >= 0 && x < this.draft.w && y < this.draft.h ? { x, y } : null;
  }

  /** Why a piece can't stand on a tile, or null. `skip` is the piece being moved. */
  private problem(x: number, y: number, skip = -1): string | null {
    if (y === this.draft.h - 1 && x === designDoor(this.draft.w)) return 'Keep the door clear';
    return this.draft.items.some((i, k) => k !== skip && i.x === x && i.y === y) ? 'Something is already there' : null;
  }

  private placed(kind: ItemKind, x: number, y: number): Item {
    return { kind, x, y, rot: facing(designInterior(this.draft), this.draft.w, this.draft.h, 0, x, y) };
  }

  private onMove(e: PointerEvent): void {
    const was = this.touches.get(e.pointerId);
    if (was) this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (was && this.touches.size === 2) {
      const [a, b] = [...this.touches.values()];
      const s = Math.hypot(a.x - b.x, a.y - b.y);
      this.scene?.panBy((e.clientX - was.x) / 2, (e.clientY - was.y) / 2);
      if (this.pinch) this.scene?.zoomBy(s / this.pinch);
      this.pinch = s;
      return this.scene?.orbit(this.twist.by(Math.atan2(b.y - a.y, b.x - a.x)), 0);
    }
    const d = this.drag;
    if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > (e.pointerType === 'mouse' ? 8 : 14)) d.moved = true;
    if (d?.look) {
      if (d.moved && was) this.scene?.orbit((was.x - e.clientX) * 0.008, (e.clientY - was.y) * 0.006);
      return;
    }
    const c = this.cellAt(e);
    const kind = d?.moved && d.from >= 0 ? this.draft.items[d.from].kind : this.tool;
    if (!c || !kind) return this.scene?.setGhost(null);
    this.scene?.setGhost({ ok: !this.problem(c.x, c.y, d?.moved ? d.from : -1), item: this.placed(kind, c.x, c.y) });
  }

  private onUp(e: PointerEvent): void {
    this.touches.delete(e.pointerId);
    const d = this.drag;
    const c = this.cellAt(e);
    this.drag = null;
    this.scene?.setGhost(null);
    if (!d || (d.look && d.moved)) return;
    if (d.from >= 0 && !d.moved) {
      this.pick = this.pick === d.from ? null : d.from;
      this.tool = null;
      return this.render();
    }
    if (!c) return;
    if (d.moved && d.from >= 0) {
      const why = this.problem(c.x, c.y, d.from);
      if (why) return this.say(why, true);
      const it = this.draft.items[d.from];
      if (it.x === c.x && it.y === c.y) return;
      const items = this.draft.items.map((k, i) => (i === d.from ? this.placed(it.kind, c.x, c.y) : k));
      return this.change({ ...this.draft, items }, d.from);
    }
    const here = this.draft.items.findIndex((i) => i.x === c.x && i.y === c.y);
    if (here >= 0) {
      this.pick = this.pick === here ? null : here;
      this.tool = null;
      return this.render();
    }
    if (!this.tool) {
      this.pick = null;
      return this.render();
    }
    const why = this.problem(c.x, c.y);
    if (why) return this.say(why, true);
    const kind = this.tool;
    this.tool = null;
    this.change({ ...this.draft, items: [...this.draft.items, this.placed(kind, c.x, c.y)] }, this.draft.items.length);
  }

  // ---------- changes ----------

  private change(next: DesignDraft, pick: number | null = null): void {
    this.undoStack.push(structuredClone(this.draft));
    this.draft = next;
    this.pick = pick;
    this.say('');
    this.render();
  }

  private undo(): void {
    const u = this.undoStack.pop();
    if (!u) return this.say('Nothing to undo');
    this.draft = u;
    this.pick = null;
    this.render();
  }

  private turn(): void {
    if (this.pick === null) return;
    const p = this.pick;
    const items = this.draft.items.map((i, k) => (k === p ? { ...i, rot: ((i.rot + 1) % 4) as Item['rot'] } : i));
    this.change({ ...this.draft, items }, p);
  }

  private takeOut(): void {
    if (this.pick === null) return;
    const p = this.pick;
    this.change({ ...this.draft, items: this.draft.items.filter((_, k) => k !== p) });
  }

  private save(): boolean {
    const r = this.h.save(this.draft);
    if (r.ok) this.load(this.view!.designs.find((d) => d.id === r.id)!);
    else {
      this.then = null;
      this.render();
    }
    this.say(r.ok ? r.message : r.reason, !r.ok);
    return r.ok;
  }

  private done(r: Done, then?: () => void): void {
    if (r.ok) then?.();
    this.render();
    this.say(r.ok ? r.message : r.reason, !r.ok);
  }

  // ---------- drawing ----------

  private say(text: string, bad = false): void {
    const m = this.q('[data-msg]');
    m.textContent = text || (this.tool ? `Tap a tile for the ${ITEMS[this.tool].name}` : this.pick !== null ? '' : 'Tap a piece, then a tile · drag to look around');
    m.classList.toggle('bad', bad && !!text);
  }

  private head(): void {
    const d = this.draft;
    const cls = designClass(d);
    this.q('[data-sum]').innerHTML = `<b>${tidy(d.name) || 'No name'}</b> · ${className(cls)} ${classStars(cls)}`;
    this.q<HTMLButtonElement>('[data-undo]').disabled = !this.undoStack.length;
    this.q<HTMLButtonElement>('[data-save]').disabled = !this.dirty;
  }

  private render(): void {
    const v = this.view;
    if (!v) return;
    const d = this.draft;
    this.head();
    this.q('[data-ask]').hidden = !this.then;
    this.q('[data-tabs]').innerHTML = TABS.map(([id, name]) => `<button role="tab" data-tab="${id}" aria-selected="${this.tab === id}" class="${this.tab === id ? 'on' : ''}">${name}</button>`).join('');
    const tools = this.q('[data-tools]');
    const { scrollLeft, scrollTop } = tools;
    tools.innerHTML = this.toolsHtml(v);
    Object.assign(tools, { scrollLeft, scrollTop });
    this.q('[data-card]').innerHTML = this.cardHtml(v);
    if (!this.q('[data-msg]').classList.contains('bad')) this.say('');
    const piece = this.q('[data-piece]');
    const it = this.pick === null ? undefined : d.items[this.pick];
    piece.hidden = !it;
    if (it) piece.innerHTML = `<b>${ITEMS[it.kind].name}</b><button data-turn>⟳ Turn</button><button data-take>🗑️ Take out</button>`;
    // The scene draws a floor plan with one room in it.
    const cells = Array.from({ length: d.w * d.h }, (_, i) => i);
    const room = { floor: 0, cells, use: 'bedroom', area: cells.length } as unknown as Room;
    const picked = it ? ({ ...room, cells: [it.y * d.w + it.x] } as Room) : null;
    this.scene?.show(d.w, d.h, 0, designInterior(d), [room], picked);
  }

  /** The picked piece's buttons float just above it. */
  private placePiece(): void {
    const it = this.pick === null ? undefined : this.draft.items[this.pick];
    if (!it || !this.scene) return;
    const p = this.scene.screenOf(it.x + 0.5, it.y + 0.5, 0.7);
    const el = this.q('[data-piece]');
    const half = el.offsetWidth / 2 + 8;
    const max = this.q('.int-stage').clientWidth;
    el.style.transform = `translate(${Math.round(Math.max(half, Math.min(max - half, p.x)))}px, ${Math.round(Math.max(62, p.y - 18))}px) translate(-50%, -100%)`;
  }

  private toolsHtml(v: DesignerView): string {
    const d = this.draft;
    const chip = (attr: string, icon: string, name: string, sub: string, on: boolean, extra = '') =>
      `<button ${attr} class="tool-chip ${on ? 'on' : ''} ${extra}" aria-pressed="${on}"><span>${icon}</span><b>${name}</b><small>${sub}</small></button>`;
    if (this.tab === 'designs')
      return (
        v.designs
          .map((x) => {
            const older = v.uses(x.id).older;
            return chip(`data-open="${x.id}"`, '🛏️', x.name, `${'◆'.repeat(designClass(x))}${older ? ` · ↑ ${older} older` : ''}`, x.id === d.id);
          })
          .join('') + chip('data-fresh', '➕', 'New design', 'Start empty', d.id === undefined) + '<p class="int-sub">They come with you to every new resort.</p>'
      );
    if (this.tab === 'items')
      return (
        `<div class="int-level" role="group" aria-label="Furnish for me">${CLASSES.map((c, i) => `<button data-fill="${i + 1}">${c.name}</button>`).join('')}<small>Furnish it for me, up to this class</small></div>` +
        KINDS.map((k) => {
          const i = ITEMS[k];
          const lock = v.can(k) ? null : (NODES.find((n) => n.id === i.topic)?.name ?? i.topic);
          return chip(lock ? `data-lock="${lock}"` : `data-item="${k}"`, ITEM_ICON[k], i.name, lock ? `🔒 ${lock}` : coins(i.cost), this.tool === k, lock ? 'locked' : '');
        }).join('')
      );
    const push = (name: string, attr: string, n: number) =>
      `<div class="int-push"><b>${name} ${n}</b><button data-${attr}="-1" ${n <= DESIGN_MIN ? 'disabled' : ''} aria-label="${name} smaller">−</button><button data-${attr}="1" ${n >= DESIGN_MAX ? 'disabled' : ''} aria-label="${name} bigger">+</button></div>`;
    return `<div class="int-size"><h4>Size <b>${d.w} × ${d.h}</b></h4>${push('Width', 'wide', d.w)}${push('Depth', 'deep', d.h)}<small>${CLASSES.slice(1).map((c) => `${c.name} from ${c.area} tiles`).join(' · ')}</small></div>`;
  }

  private cardHtml(v: DesignerView): string {
    const d = this.draft;
    const cls = designClass(d);
    const next = nextClass(d);
    const saved = this.saved();
    const use = saved ? v.uses(saved.id) : null;
    const lock = v.lock(cls);
    const cost = designCost(d);
    const prices = PRICE_STEPS.map((p, i) => `<button data-price="${i}" class="${i === d.price ? 'on' : ''}" aria-pressed="${i === d.price}"><span>${p.label}</span><b>${roomRateOf(cls, i as PriceStep)}</b></button>`).join('');
    return `<label class="des-name">Name <input data-name maxlength="${NAME_MAX}" value="${tidy(d.name)}" autocomplete="off" /></label>
      <p class="des-class"><b>${className(cls)}</b> ${classStars(cls)}<small>${d.w * d.h} tiles · comfort ${designComfort(d)}</small></p>
      ${d.items.some((i) => i.kind === 'bed') ? '' : '<p class="int-warn">⚠ Every room needs a bed</p>'}
      ${next ? `<p class="int-next">${next.name} needs ${next.needs.join(', ')}</p>` : '<p class="int-next">The best class there is</p>'}
      <p class="int-sub">Suits: ${CLASSES[cls - 1].suits.toLowerCase().replace('vips', 'VIPs')}</p>
      <h4 class="int-group">Price a night</h4>
      <div class="bprices" role="group" aria-label="Price a night">${prices}</div>
      <dl class="des-cost"><dt>Building with 2 rooms</dt><dd>${coins(cost)}</dd><dt>One room in the Main Building</dt><dd>from ${coins(roomCost(d))}</dd></dl>
      ${lock ? `<p class="int-sub">🔒 As a building of its own: ${lock.toLowerCase().replace(/^research (.*) first$/, (_, x) => `research ${x} first`)}</p>` : ''}
      ${use?.older || use?.stuck ? `<div class="newer-box"><p><b>↑ ${use.older + use.stuck} room${use.older + use.stuck === 1 ? '' : 's'}</b> still ha${use.older + use.stuck === 1 ? 's' : 've'} the older version.</p>${use.older ? `<button data-update class="urgent">Update ${use.older === 1 ? 'it' : 'them'} · ${use.cost < 0 ? `${coins(use.cost)} coins back` : `${coins(use.cost)} coins`}</button>` : ''}${use.stuck ? `<p>${use.stuck} in the Main Building ha${use.stuck === 1 ? 's' : 've'} no space for the new size.</p>` : ''}</div>` : use?.rooms ? `<p class="int-sub">${use.rooms} rooms built, all up to date</p>` : ''}
      ${saved ? `<div class="int-acts"><button data-copy>Copy as a new design</button>${use?.rooms || v.designs.length < 2 ? '' : '<button data-drop>Delete this design</button>'}</div>` : ''}`;
  }

  /** New numbers after a save, an update or a sale. */
  refresh(v: DesignerView): void {
    this.view = v;
  }
}
