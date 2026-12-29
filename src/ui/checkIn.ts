import { CheckInScene, type Tone } from '../render/checkInScene';
import { CheckIn, COMING, FEATURES, GIVE_UP, KINDS, MOODS, ROOMS, TIERS, type CEvent, type CGuest, type CParty, type Placing } from '../sim/checkin';
import { KEYS, store } from '../store';
import { ownStrokes } from './lookButtons';
import type { Sound } from './sfx';

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const clock = (s: number) => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;
const diamonds = (n: number) => `<i class="ci-dia" aria-hidden="true">${'◆'.repeat(n)}</i>`;

interface Record5 {
  best: number;
  plays: number;
}
function loadRecord(): Record5 {
  try {
    const r = JSON.parse(store.get(KEYS.checkin) ?? '') as Record5;
    return { best: Number(r.best) || 0, plays: Number(r.plays) || 0 };
  } catch {
    return { best: 0, plays: 0 };
  }
}

/** A card's words about a kind of guest. */
const wants = (g: CGuest) => `${diamonds(KINDS[g].tier)} ${TIERS[KINDS[g].tier]}<br>${FEATURES[KINDS[g].wish].icon} ${FEATURES[KINDS[g].wish].name}`;

/**
 * The check-in challenge (Pass 17): five minutes of nothing but placing guests. Drag a card onto a
 * room and let go, or tap the card, then a room, then "Check in"; with a mouse one click on the
 * room does it. It never touches the player's resort.
 */
export class CheckInChallenge {
  private el: HTMLElement;
  private scene: CheckInScene | null = null;
  private game: CheckIn | null = null;
  private mode: 'intro' | 'play' | 'paused' | 'over' = 'intro';
  private picked: number | null = null;
  /** The room under your finger, or tapped and waiting for a yes. */
  private over: number | null = null;
  private drag: { id: number; pointer: number; x: number; y: number; moved: boolean; was: number | null } | null = null;
  private last = 0;
  private shown = 0;
  private cardKey = '';
  private comingKey = '';
  private toastTimer = 0;
  private lastFocus: Element | null = null;

  constructor(
    root: HTMLElement,
    private sfx: Sound,
    private onClose: () => void,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'ci';
    this.el.hidden = true;
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Check-in challenge');
    this.el.innerHTML = `<canvas data-canvas></canvas>
      <div class="ci-rooms" data-rooms></div>
      <div class="ci-top">
        <div class="ci-score"><small>Hearts</small><b data-hearts>0</b></div>
        <div class="ci-time" data-time aria-label="Time left">5:00</div>
        <button data-pause aria-label="Pause"><span aria-hidden="true">❚❚</span> Pause</button>
      </div>
      <div class="ci-toast" data-toast role="status" hidden></div>
      <div class="ci-chip" data-chip hidden></div>
      <div class="ci-tray"><div class="ci-pier" data-pier role="group" aria-label="Waiting guests"></div><div class="ci-coming"><small>Next boats</small><div data-coming></div></div></div>
      <div class="ci-ghost" data-ghost hidden></div>
      <div class="ci-cover" data-cover></div>`;
    root.appendChild(this.el);
    this.q('[data-rooms]').innerHTML = ROOMS.map(
      (r) => `<button data-room="${r.id}" class="ci-room"><span class="ci-who" data-who></span><span class="ci-what">${diamonds(r.tier)} <b>${TIERS[r.tier]}</b><em>${r.has.map((f) => `${FEATURES[f].icon} ${FEATURES[f].name}`).join(' ')}</em></span><u data-stay></u><strong data-mood></strong></button>`,
    ).join('');
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('pointerdown', (e) => this.onDown(e));
    this.el.addEventListener('pointermove', (e) => this.onMove(e));
    this.el.addEventListener('pointerup', (e) => this.onUp(e));
    this.el.addEventListener('pointercancel', () => this.dropDrag());
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    ownStrokes(this.q<HTMLCanvasElement>('[data-canvas]'));
    ownStrokes(this.q('[data-rooms]'));
    ownStrokes(this.q('[data-pier]'));
    window.addEventListener('keydown', (e) => this.onKey(e), true);
    document.addEventListener('visibilitychange', () => document.hidden && this.pause());
    new ResizeObserver(() => this.layout()).observe(this.el);
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.el.querySelector<T>(sel)!;
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(): void {
    this.lastFocus = document.activeElement;
    this.el.hidden = false;
    this.scene ??= new CheckInScene(this.q<HTMLCanvasElement>('[data-canvas]'));
    this.game = null;
    this.mode = 'intro';
    this.reset();
    this.cover();
    this.layout();
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  private close(): void {
    this.el.hidden = true;
    this.game = null;
    (this.lastFocus as HTMLElement | null)?.focus?.({ preventScroll: true });
    this.onClose();
  }

  private start(seed = Math.floor(Math.random() * 1e9) + 1): void {
    this.game = new CheckIn(seed);
    this.game.onEvent = (e) => this.onEvent(e);
    this.mode = 'play';
    this.reset();
    this.cover();
  }

  private reset(): void {
    this.scene?.clear();
    this.picked = this.over = null;
    this.shown = 0;
    this.cardKey = this.comingKey = '-';
    this.dropDrag();
    this.q('[data-hearts]').textContent = '0';
    this.q('[data-time]').textContent = '5:00';
    this.q('[data-toast]').hidden = true;
    this.q('[data-pier]').innerHTML = this.q('[data-coming]').innerHTML = '';
    this.refreshRooms();
    this.preview();
  }

  private pause(): void {
    if (!this.open || this.mode !== 'play') return;
    this.mode = 'paused';
    this.dropDrag();
    this.cover();
  }

  // ---------- each frame ----------

  private frame(now: number): void {
    if (!this.open) return;
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const g = this.game;
    const s = this.scene!;
    s.still = document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (g && this.mode === 'play') {
      g.step(dt);
      this.refresh(g, dt);
    }
    s.draw(this.mode === 'paused' ? 0 : dt);
    requestAnimationFrame((t) => this.frame(t));
  }

  private refresh(g: CheckIn, dt: number): void {
    const time = this.q('[data-time]');
    time.textContent = clock(g.left);
    time.classList.toggle('late', g.left <= 20);
    // The total counts up to where it's going.
    const goal = g.tally.hearts;
    if (this.shown !== goal) {
      const step = Math.max(0.2, Math.abs(goal - this.shown) * 7 * dt);
      this.shown = this.scene!.still || Math.abs(goal - this.shown) <= step ? goal : this.shown + Math.sign(goal - this.shown) * step;
      this.q('[data-hearts]').textContent = signed(Math.round(this.shown)).replace('+', '');
    }
    const key = g.pier.map((p) => p.id).join();
    if (key !== this.cardKey) {
      this.cardKey = key;
      this.renderPier(g);
    }
    for (const p of g.pier) {
      const bar = this.el.querySelector<HTMLElement>(`[data-party="${p.id}"] .ci-wait i`);
      if (!bar) continue;
      const f = p.patience / KINDS[p.type].patience;
      bar.style.transform = `scaleX(${f.toFixed(3)})`;
      bar.closest('.ci-card')!.classList.toggle('late', f < 0.3);
    }
    const next = g.coming.map((p) => p.id).join();
    if (next !== this.comingKey) {
      this.comingKey = next;
      this.q('[data-coming]').innerHTML = g.coming.map((p) => `<span class="ci-next"><i aria-hidden="true">${KINDS[p.type].icon}</i>${KINDS[p.type].name}</span>`).join('') || '<span class="ci-next">Last boat has been</span>';
    }
    g.rooms.forEach((r, i) => {
      if (r) this.q(`[data-room="${i}"] [data-stay]`).style.transform = `scaleX(${Math.max(0, r.left / r.party.stay).toFixed(3)})`;
    });
  }

  private renderPier(g: CheckIn): void {
    const box = this.q('[data-pier]');
    const had = new Set([...box.querySelectorAll<HTMLElement>('[data-party]')].map((e) => Number(e.dataset.party)));
    for (const e of [...box.children] as HTMLElement[]) if (!g.pier.some((p) => p.id === Number(e.dataset.party))) e.remove();
    g.pier.forEach((p, i) => {
      if (!had.has(p.id)) {
        const k = KINDS[p.type];
        const b = document.createElement('button');
        b.className = `ci-card ${k.mood}`;
        b.dataset.party = String(p.id);
        b.innerHTML = `<span class="ci-icon" aria-hidden="true">${k.icon}</span><b>${k.name}</b><em>${MOODS[k.mood].name}</em><small>${wants(p.type)}</small><span class="ci-wait"><i></i></span>`;
        box.appendChild(b);
      }
      box.children[i].setAttribute('aria-keyshortcuts', String(i + 1));
    });
    if (this.picked !== null && !g.pier.some((p) => p.id === this.picked)) this.pick(null);
    else this.marks();
  }

  private refreshRooms(): void {
    ROOMS.forEach((r) => {
      const s = this.game?.rooms[r.id] ?? null;
      const el = this.q(`[data-room="${r.id}"]`);
      el.classList.toggle('taken', !!s);
      el.className = `ci-room ${s ? `taken ${KINDS[s.party.type].mood}` : ''}`;
      this.q(`[data-room="${r.id}"] [data-who]`).innerHTML = s ? `<i aria-hidden="true">${KINDS[s.party.type].icon}</i> ${KINDS[s.party.type].name}` : '';
      el.setAttribute('aria-label', `${TIERS[r.tier]} room, ${r.has.map((f) => FEATURES[f].name).join(', ')}, ${s ? KINDS[s.party.type].name : 'free'}`);
    });
  }

  private layout(): void {
    if (!this.open || !this.scene) return;
    const tray = this.q('.ci-tray').getBoundingClientRect();
    this.scene.resize(this.q('.ci-top').getBoundingClientRect().bottom, this.el.clientHeight - tray.top);
    for (const r of ROOMS) {
      const p = this.scene.screenOf(r.id, 0);
      this.q(`[data-room="${r.id}"]`).style.translate = `${Math.round(p.x)}px ${Math.round(p.y)}px`;
    }
    this.preview();
  }

  // ---------- what happens ----------

  private onEvent(e: CEvent): void {
    const s = this.scene!;
    switch (e.type) {
      case 'meet': {
        const k = KINDS[e.guest];
        return this.toast(`${k.icon} <b>New: ${k.plural}</b> · ${MOODS[k.mood].name}: ${MOODS[k.mood].text}`, 5200);
      }
      case 'arrived':
        return this.sfx.play('tap');
      case 'gaveUp':
        this.sfx.match(-1, false);
        return this.toast(`${KINDS[e.party.type].icon} <b>${KINDS[e.party.type].name} gave up waiting</b> ${signed(GIVE_UP)} ♥`, 2600, true);
      case 'left':
        s.moveOut(e.room);
        this.refreshRooms();
        return this.preview();
      case 'placed': {
        const p = e.placing;
        s.moveIn(e.room, e.party.type, e.party.id, p.total > 0);
        for (const n of p.notes) if (n.room !== undefined) s.react(n.room, n.hearts > 0);
        this.sfx.match(p.total, p.perfect, e.run);
        this.refreshRooms();
        return this.pop(e.room, p, e.run);
      }
      case 'over':
        this.mode = 'over';
        this.dropDrag();
        this.sfx.play('fanfare');
        return this.cover();
    }
  }

  /** The hearts fly up from the room; a poor match gives its main reason. */
  private pop(room: number, p: Placing, run: number): void {
    const at = this.scene!.screenOf(room, 2.6);
    const worst = [...p.notes].sort((a, b) => a.hearts - b.hearts)[0];
    const d = document.createElement('div');
    d.className = `ci-pop ${p.perfect ? 'perfect' : p.total > 0 ? 'good' : 'poor'}`;
    d.style.translate = `${Math.round(at.x)}px ${Math.round(at.y)}px`;
    const say = p.perfect ? (run > 1 ? `Perfect! ${run} in a row` : 'Perfect!') : p.total <= 0 ? worst.text : '';
    const sparks = p.perfect && !this.scene!.still ? Array.from({ length: Math.min(16, 8 + run) }, (_, i, ) => `<i style="--a:${(i * 360) / Math.min(16, 8 + run)}deg"></i>`).join('') : '';
    d.innerHTML = `<b>${signed(p.total)} ♥</b>${say ? `<span>${say}</span>` : ''}${sparks}`;
    this.el.appendChild(d);
    window.setTimeout(() => d.remove(), p.total > 0 ? 1100 : 1700);
  }

  private toast(html: string, ms: number, bad = false): void {
    const t = this.q('[data-toast]');
    t.innerHTML = html;
    t.classList.toggle('bad', bad);
    t.hidden = false;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (t.hidden = true), ms);
  }

  // ---------- choosing ----------

  private party(id: number | null): CParty | undefined {
    return this.game?.pier.find((p) => p.id === id);
  }

  private pick(id: number | null): void {
    this.picked = id;
    this.over = null;
    this.marks();
    this.preview();
  }

  private marks(): void {
    for (const c of this.el.querySelectorAll<HTMLElement>('[data-party]')) {
      const on = Number(c.dataset.party) === this.picked;
      c.classList.toggle('on', on);
      c.setAttribute('aria-pressed', String(on));
    }
    this.el.classList.toggle('choosing', this.picked !== null);
  }

  private aim(room: number | null): void {
    if (room === this.over) return;
    this.over = room;
    this.preview();
  }

  /** What letting go here would do: the total, why, and each neighbour's face. */
  private preview(): void {
    const chip = this.q('[data-chip]');
    const p = this.party(this.picked);
    const room = this.over;
    const look = p && room !== null ? this.game!.look(p.type, room) : null;
    const tones: Tone[] = ROOMS.map(() => 'none');
    for (const m of this.el.querySelectorAll('[data-mood]')) m.textContent = '';
    chip.hidden = !p || room === null;
    if (p && room !== null) {
      if (look) tones[room] = 'on';
      for (const n of look?.notes ?? [])
        if (n.room !== undefined) {
          tones[n.room] = n.hearts > 0 ? 'good' : 'bad';
          this.q(`[data-room="${n.room}"] [data-mood]`).textContent = `${n.hearts > 0 ? '😊' : '😠'} ${signed(n.hearts)}`;
        }
      const mine = (look?.notes ?? []).filter((n) => n.room === undefined);
      const near = (look?.notes ?? []).filter((n) => n.room !== undefined);
      chip.className = `ci-chip ${!look ? 'bad' : look.perfect ? 'perfect' : look.total > 0 ? 'good' : 'bad'}`;
      chip.innerHTML = look
        ? `<b class="ci-total">${signed(look.total)} ♥</b><ul>${[...mine, ...near].map((n) => `<li class="${n.hearts > 0 ? 'ok' : 'no'}">${signed(n.hearts)} ${n.text}</li>`).join('')}</ul>${this.drag ? '' : '<button data-yes>✓ Check in</button>'}`
        : '<b class="ci-total">Taken</b>';
      const s = this.scene!.screenOf(room, 0);
      const w = this.el.clientWidth;
      // Beside the room, wherever it hides least: above all not the room itself or its neighbours.
      const [cw, ch] = [chip.offsetWidth, chip.offsetHeight];
      const gap = Math.max(46, w * 0.058);
      const low = this.q('.ci-tray').getBoundingClientRect().top - 8;
      const keep = ROOMS.map((r) => ({ ...this.scene!.screenOf(r.id, 0), weight: r.id === room ? 2 : ROOMS[room].next.includes(r.id) ? 1 : 0.5 }));
      let best = { x: 0, y: 0, cost: Infinity };
      for (const dx of [gap, -gap - cw, -cw / 2, gap * 2.6, -gap * 2.6 - cw, 1e4, -1e4])
        for (const dy of [-ch / 2 - 30, -ch - gap * 1.3, 46, -ch + 20, -20, 1e4]) {
          const x = Math.max(8, Math.min(w - cw - 8, s.x + dx));
          const y = Math.max(66, Math.min(low - ch, s.y + dy));
          const hides = keep.reduce((sum, k) => {
            const ox = Math.min(x + cw, k.x + gap * 0.95) - Math.max(x, k.x - gap * 0.95);
            const oy = Math.min(y + ch, k.y + 34) - Math.max(y, k.y - gap * 1.4);
            return sum + (ox > 0 && oy > 0 ? ox * oy * k.weight : 0);
          }, 0);
          const cost = hides + Math.hypot(x + cw / 2 - s.x, y + ch / 2 - s.y) * 3;
          if (cost < best.cost) best = { x, y, cost };
        }
      chip.style.translate = `${Math.round(best.x)}px ${Math.round(best.y)}px`;
    }
    this.scene?.tones(tones);
  }

  private place(room: number): void {
    const id = this.picked;
    if (id === null || !this.game) return;
    if (this.game.rooms[room]) {
      this.sfx.play('error');
      return this.aim(null);
    }
    this.game.place(id, room);
    this.pick(null);
  }

  // ---------- input ----------

  private roomFrom(e: PointerEvent | MouseEvent): number | null {
    const r = this.q('[data-canvas]').getBoundingClientRect();
    return this.scene!.roomAt(e.clientX - r.left, e.clientY - r.top);
  }

  private onDown(e: PointerEvent): void {
    if (this.mode !== 'play' || e.button !== 0 || this.drag) return;
    const card = (e.target as HTMLElement).closest<HTMLElement>('[data-party]');
    if (!card) return;
    e.preventDefault();
    this.el.setPointerCapture(e.pointerId);
    const id = Number(card.dataset.party);
    this.drag = { id, pointer: e.pointerId, x: e.clientX, y: e.clientY, moved: false, was: this.picked };
    if (this.picked !== id) this.pick(id);
  }

  private onMove(e: PointerEvent): void {
    if (this.mode !== 'play') return;
    const d = this.drag;
    if (!d) {
      // A mouse shows the match as it passes over.
      if (e.pointerType === 'mouse' && this.picked !== null && !(e.target as HTMLElement).closest('[data-chip], .ci-tray')) this.aim(this.roomFrom(e));
      return;
    }
    if (e.pointerId !== d.pointer) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10) return;
    const ghost = this.q('[data-ghost]');
    if (!d.moved) {
      d.moved = true;
      const p = this.party(d.id);
      ghost.innerHTML = p ? KINDS[p.type].icon : '';
      this.el.classList.add('dragging');
    }
    ghost.hidden = false;
    ghost.style.translate = `${e.clientX}px ${e.clientY - (e.pointerType === 'mouse' ? 0 : 34)}px`;
    this.aim(e.clientY > this.q('.ci-tray').getBoundingClientRect().top ? null : this.roomFrom(e));
  }

  private onUp(e: PointerEvent): void {
    const d = this.drag;
    if (this.mode !== 'play') return;
    if (!d) return this.tapMap(e);
    if (e.pointerId !== d.pointer) return;
    const room = this.over;
    this.dropDrag();
    // A tap on the card you'd already picked puts it back.
    if (!d.moved) {
      if (d.was === d.id) this.pick(null);
      return;
    }
    if (room !== null) this.place(room);
    if (this.picked !== null) this.pick(null);
  }

  private dropDrag(): void {
    this.drag = null;
    this.q('[data-ghost]').hidden = true;
    this.el.classList.remove('dragging');
  }

  /** With a card picked: a finger shows the match first and waits for a yes, a mouse has seen it already. */
  private tapMap(e: PointerEvent): void {
    if (this.picked === null || (e.target as HTMLElement).closest('.ci-tray, .ci-top, [data-chip], [data-cover]')) return;
    const room = this.roomFrom(e);
    if (room === null) return this.pick(null);
    if (e.pointerType === 'mouse' || room === this.over) this.place(room);
    else this.aim(room);
  }

  private onClick(e: MouseEvent): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!t) return;
    const d = t.dataset;
    if ('yes' in d && this.over !== null) return this.place(this.over);
    if ('pause' in d) return this.pause();
    if ('start' in d) return this.start();
    if ('same' in d) return this.start(this.game!.seed);
    if ('quit' in d) return this.close();
    if ('resume' in d) {
      this.mode = 'play';
      return this.cover();
    }
    // From the keyboard (a finger or mouse has been dealt with by now).
    if (e.detail || this.mode !== 'play') return;
    if (d.party) return this.pick(this.picked === Number(d.party) ? null : Number(d.party));
    if (d.room && this.picked !== null) {
      const room = Number(d.room);
      return room === this.over ? this.place(room) : this.aim(room);
    }
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.open) return;
    // The resort behind mustn't hear any of this.
    e.stopPropagation();
    if (e.key === 'Escape') {
      if (this.mode === 'play' && this.picked !== null) return this.pick(null);
      if (this.mode === 'play') return this.pause();
      return this.close();
    }
    const n = Number(e.key);
    if (this.mode === 'play' && n >= 1 && n <= 4 && this.game?.pier[n - 1]) this.pick(this.game.pier[n - 1].id);
  }

  // ---------- before, between and after ----------

  private cover(): void {
    const c = this.q('[data-cover]');
    c.hidden = this.mode === 'play';
    if (c.hidden) return;
    const rec = loadRecord();
    if (this.mode === 'intro')
      c.innerHTML = `<section class="ci-box"><h2>Check-in challenge</h2>
        <p>Five minutes. Give every guest the right room and win hearts.</p>
        <ul class="ci-rules">
          <li><span>◆</span><div><b>Match the room</b>Each card says what they want.</div></li>
          <li><span>😊</span><div><b>Mind the neighbours</b>Paths join neighbours. Calm and lively guests clash.</div></li>
          <li><span>⛴️</span><div><b>Look ahead</b>See who’s on the next ${COMING} boats, and keep them a good room.</div></li>
        </ul>
        <p class="ci-how">Drag a guest onto a room, or tap the guest and then the room.</p>
        ${rec.best ? `<p class="ci-best">Your best: <b>${rec.best} ♥</b></p>` : ''}
        <div class="ci-acts"><button data-start class="go">Start</button><button data-quit>Back</button></div></section>`;
    else if (this.mode === 'paused')
      c.innerHTML = `<section class="ci-box"><h2>Paused</h2><div class="ci-acts"><button data-resume class="go">Carry on</button><button data-start>Start again</button><button data-quit>Leave</button></div></section>`;
    else {
      const t = this.game!.tally;
      const top = rec.plays > 0 && t.hearts > rec.best;
      store.set(KEYS.checkin, JSON.stringify({ best: Math.max(rec.best, t.hearts), plays: rec.plays + 1 } satisfies Record5));
      const row = (n: string | number, text: string) => `<li><b>${n}</b><span>${text}</span></li>`;
      c.innerHTML = `<section class="ci-box"><h2>${top ? 'Your best yet!' : 'Time’s up!'}</h2>
        <p class="ci-final">${t.hearts} ♥</p>
        ${!top && rec.best ? `<p class="ci-best">Your best: <b>${Math.max(rec.best, t.hearts)} ♥</b></p>` : ''}
        <ul class="ci-tally">${row(t.placed, 'guests placed')}${row(t.perfect, 'perfect matches')}${row(t.bestRun, 'perfect in a row')}${row(`+${t.friends}`, 'from good neighbours')}${row(t.clashes ? `−${t.clashes}` : 0, 'from clashes')}${row(t.gaveUp, 'gave up waiting')}</ul>
        <div class="ci-acts"><button data-start class="go">Play again</button><button data-same>Same guests again</button><button data-quit>Back</button></div></section>`;
    }
    c.querySelector<HTMLElement>('.go')?.focus({ preventScroll: true });
  }
}
