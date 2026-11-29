import { CELLS, CELL_COST, MAIN_MAX_FLOORS, isReserved, summarise, type Cell, type Interior } from '../sim/mainBuilding';
import { PRICE_STEPS, type PriceStep } from '../sim/needs';

export interface InteriorHandlers {
  /** Paint cells on a floor; returns what happened (a cost to show, or why not). */
  onPaint(floor: number, cells: number[], cell: Cell): { ok: true; cost: number } | { ok: false; reason: string };
  onBuffetPrice(step: PriceStep): void;
  onClose(): void;
}

export interface InteriorView {
  id: number;
  w: number;
  h: number;
  interior: Interior;
  money: number;
  /** Rooms with guests in them right now. */
  roomsInUse: number;
  buffetPrice: PriceStep | null;
  buffetPrices: number[];
}

const GROUND: Array<Exclude<Cell, ''>> = ['desk', 'wc', 'table', 'food', 'drink', 'dessert'];
const UPPER: Array<Exclude<Cell, ''>> = ['room'];

/**
 * The Main Building's floor plan (Pass 8): floor tabs, a palette for that floor and a top-down
 * grid of the building (the front, with the door, at the bottom). Tap a fit-out, then tap or
 * drag over tiles; the eraser clears them. Each stroke is paid for when you lift your finger.
 */
export class InteriorEditor {
  private el: HTMLElement;
  private view: InteriorView | null = null;
  private floor = 0;
  private tool: Cell = 'room';
  private stroke: Set<number> | null = null;
  private msg = '';
  /** The sheet animates in when it opens, not on every repaint. */
  private settled = false;

  constructor(root: HTMLElement, private h: InteriorHandlers) {
    this.el = document.createElement('div');
    this.el.className = 'report-backdrop interior-backdrop';
    this.el.hidden = true;
    root.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.el || t.closest('[data-close]')) return this.close();
      const f = t.closest<HTMLElement>('[data-floor]');
      if (f) {
        this.floor = Number(f.dataset.floor);
        this.tool = this.floor === 0 ? (GROUND.includes(this.tool as never) ? this.tool : 'table') : this.tool === '' ? '' : 'room';
        return this.render();
      }
      const p = t.closest<HTMLElement>('[data-tool]');
      if (p) {
        this.tool = p.dataset.tool as Cell;
        return this.render();
      }
      const price = t.closest<HTMLElement>('[data-bprice]');
      if (price) {
        this.h.onBuffetPrice(Number(price.dataset.bprice) as PriceStep);
        if (this.view) this.view.buffetPrice = Number(price.dataset.bprice) as PriceStep;
        return this.render();
      }
    });
    this.el.addEventListener('pointerdown', (e) => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('[data-cell]');
      if (!c || c.classList.contains('reserved')) return;
      e.preventDefault();
      this.stroke = new Set([Number(c.dataset.cell)]);
      c.classList.add('painting');
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.stroke) return;
      const c = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-cell]');
      if (!c || c.classList.contains('reserved') || !this.el.contains(c)) return;
      this.stroke.add(Number(c.dataset.cell));
      c.classList.add('painting');
    });
    window.addEventListener('pointerup', () => {
      if (!this.stroke) return;
      const cells = [...this.stroke];
      this.stroke = null;
      const r = this.h.onPaint(this.floor, cells, this.tool);
      this.msg = r.ok ? (r.cost > 0 ? `−${r.cost.toLocaleString('en-US')} coins` : r.cost < 0 ? `+${(-r.cost).toLocaleString('en-US')} coins back` : '') : r.reason;
      this.render();
    });
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(v: InteriorView): void {
    const fresh = this.view?.id !== v.id;
    this.view = v;
    if (fresh) {
      this.floor = 0;
      this.tool = 'table';
      this.msg = '';
    }
    this.settled = !this.el.hidden;
    this.render();
    this.el.hidden = false;
    this.settled = true;
  }

  /** New state after an edit (money, layout). */
  update(v: InteriorView): void {
    this.view = v;
    if (!this.el.hidden) this.render();
  }

  close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.view = null;
    this.h.onClose();
  }

  private render(): void {
    const v = this.view;
    if (!v) return;
    const s = summarise(v.interior);
    const floors = Math.min(MAIN_MAX_FLOORS, Math.max(2, v.interior.floors.length + 1));
    const tabs = Array.from({ length: floors }, (_, f) => `<button data-floor="${f}" class="${f === this.floor ? 'on' : ''}">${f === 0 ? 'Ground' : `Floor ${f + 1}`}</button>`).join('');
    const tools = (this.floor === 0 ? GROUND : UPPER)
      .map((c) => `<button data-tool="${c}" class="tool-chip ${this.tool === c ? 'on' : ''}" title="${CELLS[c].hint}"><span>${CELLS[c].icon}</span><b>${CELLS[c].name}</b><small>${CELL_COST[c]}${c === 'room' ? ' a tile' : ''}</small></button>`)
      .join('');
    const eraser = `<button data-tool="" class="tool-chip ${this.tool === '' ? 'on' : ''}" title="Take out (half back)"><span>🧽</span><b>Clear</b><small>½ back</small></button>`;
    const plan = v.interior.floors[this.floor] ?? [];
    let cells = '';
    for (let i = 0; i < v.w * v.h; i++) {
      const res = isReserved(v.w, v.h, this.floor, i);
      const c = plan[i] ?? '';
      const icon = res === 'door' ? '🚪' : res === 'stairs' ? '🪜' : c ? CELLS[c].icon : '';
      cells += `<button data-cell="${i}" class="cell ${res ? 'reserved' : ''} ${c ? `c-${c}` : ''}" aria-label="${res ?? (c ? CELLS[c].name : 'Empty')}">${icon}</button>`;
    }
    const lines = [
      `<li class="${s.rooms ? 'ok' : ''}">🛏️ <b>${s.rooms}</b> hotel room${s.rooms === 1 ? '' : 's'}${v.roomsInUse ? ` · ${v.roomsInUse} in use` : ''}<small>two tiles each, upstairs</small></li>`,
      `<li class="${s.buffet ? 'ok' : ''}">🍽️ Buffet: ${s.buffet ? `<b>${s.seats}</b> seats · variety ${'★'.repeat(s.variety + 1)}` : '<small>needs a table and a food station</small>'}</li>`,
      `<li class="${s.reception ? 'ok' : ''}">🛎️ Reception: ${s.reception ? '<b>open</b><small>checks guests in for you</small>' : '<small>two desk tiles</small>'}</li>`,
      `<li class="${s.wc ? 'ok' : ''}">🚻 Restrooms: ${s.wc ? `<b>${s.wc * 2}</b> at a time` : '<small>none yet</small>'}</li>`,
    ].join('');
    const prices =
      s.buffet && v.buffetPrice !== null
        ? `<div class="bprices"><span>Buffet price</span>${PRICE_STEPS.map((p, i) => `<button data-bprice="${i}" class="${i === v.buffetPrice ? 'on' : ''}">${p.label}<b>${v.buffetPrices[i]}</b></button>`).join('')}</div>`
        : '';
    this.el.innerHTML = `<section class="report interior ${this.settled ? 'settled' : ''}" role="dialog" aria-label="Main Building floor plan">
      <header class="int-head"><div><small>${v.w} × ${v.h} tiles · ${s.floors} floor${s.floors === 1 ? '' : 's'}</small><h2>Main Building</h2></div><button class="x" data-close aria-label="Close">✕</button></header>
      <ul class="int-sum">${lines}</ul>
      ${prices}
      <nav class="int-floors" role="tablist">${tabs}</nav>
      <div class="int-tools">${tools}${eraser}</div>
      <div class="int-grid" style="--cols: ${v.w}; grid-template-columns: repeat(${v.w}, 1fr)">${cells}</div>
      <p class="int-front">▲ back · front with the door ▼</p>
      <p class="int-msg ${this.msg.startsWith('−') || this.msg.startsWith('+') || !this.msg ? '' : 'bad'}">${this.msg || (this.floor === 0 ? 'Tap a fit-out, then tap or drag over tiles.' : 'Each hotel room takes two tiles.')}</p>
    </section>`;
  }
}
