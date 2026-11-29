import {
  BUFFET_TILE,
  MAIN_MAX_FLOORS,
  PIECES,
  addPiece,
  paintBuffet,
  pieceAt,
  pieceCells,
  pieceSize,
  placeProblem,
  removePiece,
  summarise,
  type Interior,
  type Piece,
  type PieceKind,
} from '../sim/mainBuilding';
import { PRICE_STEPS, type PriceStep } from '../sim/needs';
import { InteriorScene } from '../render/interiorScene';

export interface InteriorHandlers {
  /** Save a new plan; returns what it cost (negative: money back) or why not. */
  onEdit(next: Interior): { ok: true; cost: number } | { ok: false; reason: string };
  onBuffetPrice(step: PriceStep): void;
  onClose(): void;
}

export interface InteriorView {
  id: number;
  w: number;
  h: number;
  interior: Interior;
  roomsInUse: number;
  buffetPrice: PriceStep | null;
  buffetPrices: number[];
}

type Tool = PieceKind | 'buffet' | 'unbuffet' | 'remove';

const GROUND_TOOLS: Tool[] = ['buffet', 'food', 'drink', 'dessert', 'table', 'room', 'service', 'wc', 'unbuffet', 'remove'];
const UPPER_TOOLS: Tool[] = ['room', 'wc', 'remove'];
const TOOL_LABEL: Record<Tool, { icon: string; name: string; cost: string }> = {
  buffet: { icon: '🟫', name: 'Buffet floor', cost: `${BUFFET_TILE} a tile` },
  unbuffet: { icon: '🧹', name: 'Take up floor', cost: '½ back' },
  remove: { icon: '🗑️', name: 'Remove', cost: '½ back' },
  ...(Object.fromEntries(Object.entries(PIECES).map(([k, d]) => [k, { icon: d.icon, name: d.name, cost: String(d.cost) }])) as Record<PieceKind, { icon: string; name: string; cost: string }>),
};

/**
 * The Main Building's floor editor (Pass 8): a 3D view of one floor with low cut-away walls.
 * Lay buffet floor by dragging, then put stations and tables on it; place Hotel Rooms, Guest
 * Services and Restrooms as whole modules (rotate them with the button or R). Each change is
 * paid for at once; taking things out gives half back.
 */
export class InteriorEditor {
  private el: HTMLElement;
  private view: InteriorView | null = null;
  private scene: InteriorScene | null = null;
  private floor = 0;
  private tool: Tool = 'buffet';
  private rot: 0 | 1 = 0;
  private stroke: Set<number> | null = null;
  private msg = '';
  private msgBad = false;

  constructor(root: HTMLElement, private h: InteriorHandlers) {
    this.el = document.createElement('div');
    this.el.className = 'report-backdrop interior-backdrop';
    this.el.hidden = true;
    this.el.innerHTML = `<section class="report interior" role="dialog" aria-label="Main Building floor editor">
      <header class="int-head"><div><small data-size></small><h2>Main Building</h2></div><button class="x" data-close aria-label="Close">✕</button></header>
      <ul class="int-sum" data-sum></ul>
      <div class="bprices" data-prices></div>
      <nav class="int-floors" role="tablist" data-floors></nav>
      <div class="int-tools" data-tools></div>
      <div class="int-stage"><canvas data-canvas></canvas><button class="int-rotate" data-rot title="Rotate (R)" aria-label="Rotate the piece">⟳</button></div>
      <p class="int-msg" data-msg></p>
    </section>`;
    root.appendChild(this.el);
    const canvas = this.el.querySelector<HTMLCanvasElement>('[data-canvas]')!;
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.el || t.closest('[data-close]')) return this.close();
      const f = t.closest<HTMLElement>('[data-floor]');
      if (f) {
        this.floor = Number(f.dataset.floor);
        const tools = this.floor === 0 ? GROUND_TOOLS : UPPER_TOOLS;
        if (!tools.includes(this.tool)) this.tool = 'room';
        return this.refresh();
      }
      const tb = t.closest<HTMLElement>('[data-tool]');
      if (tb) {
        this.tool = tb.dataset.tool as Tool;
        this.say(TOOL_LABEL[this.tool] && PIECES[this.tool as PieceKind] ? PIECES[this.tool as PieceKind].hint : this.tool === 'buffet' ? 'Drag over the floor to lay buffet tiles; stations and tables go on them' : '');
        return this.refresh();
      }
      if (t.closest('[data-rot]')) {
        this.rot = this.rot ? 0 : 1;
        return;
      }
      const price = t.closest<HTMLElement>('[data-bprice]');
      if (price && this.view) {
        this.view.buffetPrice = Number(price.dataset.bprice) as PriceStep;
        this.h.onBuffetPrice(this.view.buffetPrice);
        this.refresh();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (this.el.hidden) return;
      if (e.key.toLowerCase() === 'r') {
        this.rot = this.rot ? 0 : 1;
        e.stopPropagation();
      }
    }, true);
    canvas.addEventListener('pointerdown', (e) => {
      const c = this.scene?.cellAt(e.clientX, e.clientY);
      if (!c || !this.view) return;
      canvas.setPointerCapture(e.pointerId);
      const i = c.y * this.view.w + c.x;
      if (this.tool === 'buffet' || this.tool === 'unbuffet') {
        this.stroke = new Set([i]);
        this.ghostStroke();
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.view || !this.scene) return;
      const c = this.scene.cellAt(e.clientX, e.clientY);
      if (this.stroke) {
        if (c) this.stroke.add(c.y * this.view.w + c.x);
        return this.ghostStroke();
      }
      this.hover(c);
    });
    canvas.addEventListener('pointerleave', () => !this.stroke && this.scene?.setGhost(null, true));
    canvas.addEventListener('pointerup', (e) => {
      if (!this.view || !this.scene) return;
      const c = this.scene.cellAt(e.clientX, e.clientY);
      if (this.stroke) {
        const cells = [...this.stroke];
        this.stroke = null;
        this.commit(paintBuffet(this.view.interior, this.view.w, this.view.h, cells, this.tool === 'buffet'));
        return;
      }
      if (!c) return;
      if (this.tool === 'remove') {
        const p = pieceAt(this.view.interior, this.view.w, this.floor, c.y * this.view.w + c.x);
        if (!p) return this.say('Tap a piece to take it out', true);
        return this.commit(removePiece(this.view.interior, p));
      }
      const p = this.anchored(c);
      if (!p) return;
      const why = placeProblem(this.view.w, this.view.h, this.view.interior, p);
      if (why) return this.say(why, true);
      this.commit(addPiece(this.view.interior, p));
    });
    new ResizeObserver(() => this.scene?.resize()).observe(canvas);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(v: InteriorView): void {
    const fresh = this.view?.id !== v.id;
    this.view = v;
    if (fresh) {
      this.floor = 0;
      this.tool = 'buffet';
      this.msg = '';
    }
    this.el.hidden = false;
    if (!this.scene) this.scene = new InteriorScene(this.el.querySelector<HTMLCanvasElement>('[data-canvas]')!);
    this.refresh();
    requestAnimationFrame(() => this.scene?.resize());
  }

  update(v: InteriorView): void {
    this.view = v;
    if (!this.el.hidden) this.refresh();
  }

  close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.view = null;
    this.h.onClose();
  }

  /** The piece the current tool would place with its middle under a cell. */
  private anchored(c: { x: number; y: number }): Piece | null {
    if (this.tool === 'buffet' || this.tool === 'unbuffet' || this.tool === 'remove') return null;
    const rot = PIECES[this.tool].module ? this.rot : 0;
    const s = pieceSize({ kind: this.tool, rot });
    return { kind: this.tool, floor: this.floor, rot, x: c.x - Math.floor((s.w - 1) / 2), y: c.y - Math.floor((s.h - 1) / 2) };
  }

  private hover(c: { x: number; y: number } | null): void {
    if (!this.view || !this.scene) return;
    if (!c) return this.scene.setGhost(null, true);
    if (this.tool === 'remove') {
      const p = pieceAt(this.view.interior, this.view.w, this.floor, c.y * this.view.w + c.x);
      return this.scene.setGhost(null, false, p ? pieceCells(p, this.view.w) : [c.y * this.view.w + c.x]);
    }
    if (this.tool === 'buffet' || this.tool === 'unbuffet') return this.scene.setGhost(null, this.floor === 0, [c.y * this.view.w + c.x]);
    const p = this.anchored(c)!;
    this.scene.setGhost(p, !placeProblem(this.view.w, this.view.h, this.view.interior, p));
  }

  private ghostStroke(): void {
    if (this.stroke) this.scene?.setGhost(null, this.tool === 'buffet', [...this.stroke]);
  }

  private commit(next: Interior): void {
    const r = this.h.onEdit(next);
    if (!r.ok) return this.say(r.reason, true);
    if (this.view) this.view.interior = next;
    this.say(r.cost > 0 ? `−${r.cost.toLocaleString('en-US')} coins` : r.cost < 0 ? `+${(-r.cost).toLocaleString('en-US')} coins back` : '');
    this.refresh();
  }

  private say(text: string, bad = false): void {
    this.msg = text;
    this.msgBad = bad;
    const m = this.el.querySelector<HTMLElement>('[data-msg]');
    if (m) {
      m.textContent = text || (this.floor === 0 ? 'Lay buffet floor, then add stations and tables · place rooms and services as modules' : 'Hotel rooms and restrooms go upstairs');
      m.classList.toggle('bad', bad);
    }
  }

  private refresh(): void {
    const v = this.view;
    if (!v) return;
    const s = summarise(v.interior);
    const q = (sel: string) => this.el.querySelector<HTMLElement>(sel)!;
    q('[data-size]').textContent = `${v.w} × ${v.h} tiles · ${s.floors} floor${s.floors === 1 ? '' : 's'}`;
    const stars = s.buffet ? '★'.repeat(Math.max(1, Math.round(s.quality))) : '';
    q('[data-sum]').innerHTML = [
      `<li class="${s.rooms ? 'ok' : ''}">🛏️ <b>${s.rooms}</b> hotel room${s.rooms === 1 ? '' : 's'}${v.roomsInUse ? ` · ${v.roomsInUse} in use` : ''}<small>3 × 2 each</small></li>`,
      `<li class="${s.buffet ? 'ok' : ''}">🍽️ Buffet ${s.buffet ? `<b>${s.seats}</b> seats · ${stars}` : ''}<small>${s.buffet ? `${s.food} food · ${s.drink} drinks · ${s.dessert} desserts` : 'needs buffet floor, a table and a food station'}</small></li>`,
      `<li class="${s.reception ? 'ok' : ''}">🛎️ Guest Services: ${s.reception ? '<b>open</b><small>checks guests in for you</small>' : '<small>none yet</small>'}</li>`,
      `<li class="${s.wc ? 'ok' : ''}">🚻 Restrooms: ${s.wc ? `<b>${s.wc * 4}</b> at a time` : '<small>none yet</small>'}</li>`,
    ].join('');
    q('[data-prices]').innerHTML =
      s.buffet && v.buffetPrice !== null
        ? `<span>Buffet price</span>${PRICE_STEPS.map((p, i) => `<button data-bprice="${i}" class="${i === v.buffetPrice ? 'on' : ''}">${p.label}<b>${v.buffetPrices[i]}</b></button>`).join('')}`
        : '';
    const floors = Math.min(MAIN_MAX_FLOORS, s.floors + 1);
    q('[data-floors]').innerHTML = Array.from({ length: floors }, (_, f) => `<button data-floor="${f}" class="${f === this.floor ? 'on' : ''}">${f === 0 ? 'Ground' : `Floor ${f + 1}`}</button>`).join('');
    q('[data-tools]').innerHTML = (this.floor === 0 ? GROUND_TOOLS : UPPER_TOOLS)
      .map((t) => `<button data-tool="${t}" class="tool-chip ${this.tool === t ? 'on' : ''}"><span>${TOOL_LABEL[t].icon}</span><b>${TOOL_LABEL[t].name}</b><small>${TOOL_LABEL[t].cost}</small></button>`)
      .join('');
    q('[data-rot]').hidden = !(this.tool in PIECES && PIECES[this.tool as PieceKind].module);
    this.say(this.msg, this.msgBad);
    this.scene?.show(v.w, v.h, this.floor, v.interior);
  }
}

