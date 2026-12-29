import { SLOTS, SLOT_NAMES, activityOf, activityPrice, landmarksOn, routeScale, tripMinutes, type Slot } from '../sim/activities';
import { BUILDINGS, ELEVATOR_ABOVE, ELEVATOR_COST, RATING_NAMES, THEME_NAMES, ratingOf } from '../sim/buildings';
import { NEEDS, NEED_LABELS, PRICE_STEPS, buyChance, priceOf, roomRateOf, type PriceStep } from '../sim/needs';
import { GUEST_TYPES, type Guest, type Sim, AUTO_ASSIGN_GUESTS, AUTO_MAINTENANCE_ROOMS } from '../sim/sim';
import { berthsAt } from '../sim/boats';
import { WELCOME_LEVELS, conditionOf, floorCostOf, floorsOf, type Building } from '../sim/world';
import { monthYear } from '../sim/calendar';
import { MAX_MODULES, MODULES, hasModule, modulesFor, type ModuleKind } from '../sim/modules';
import { NODES } from '../sim/research';
import { LIKES } from '../sim/ratings';
import { topicNote } from './hud';
import { starText } from '../sim/spots';
import { verdictOf } from '../sim/match';
import type { GuestType } from '../sim/sim';
import { TRAITS } from '../sim/regulars';
import { askLine } from './regularView';
import { VERDICTS, className, classStars, fitHtml, notesHtml, pickFit } from './fitView';

type Subject = { kind: 'guest'; id: number } | { kind: 'building'; id: number } | null;

const REFRESH_MS = 200;

function mood(s: number): string {
  return s >= 75 ? 'Delighted' : s >= 55 ? 'Happy' : s >= 35 ? 'Meh' : 'Unhappy';
}

function bar(value: number, label: string): string {
  const v = Math.max(0, Math.min(100, value));
  const tone = v < 25 ? 'bad' : v < 55 ? 'warn' : 'ok';
  return `<div class="meter"><span>${label}</span><b class="track"><i class="${tone}" style="width:${v.toFixed(0)}%"></i></b><em>${v.toFixed(0)}</em></div>`;
}

const coin = '<span class="coin-icon"></span>';

/**
 * A panel that slides over the map with live details of the guest or building you
 * tapped (GDD: "business panels slide over it rather than replacing it").
 */
export class InfoPanel {
  private el: HTMLElement;
  private body: HTMLElement;
  private title: HTMLElement;
  /** What the panel is about. */
  subject: Subject = null;
  private last = 0;

  constructor(
    root: HTMLElement,
    private sim: Sim,
    private actions: {
      addFloor(id: number): void;
      addElevator(id: number): void;
      repair(id: number): void;
      drawRoute(id: number): void;
      move(id: number): void;
      welcome(opt: 'drinks' | 'leis'): void;
      upgrade(id: number): void;
      addModule(id: number, kind: ModuleKind): void;
      removeModule(id: number, kind: ModuleKind): void;
      togglePlan(id: number, slot: Slot): void;
      designPrice(design: number, step: PriceStep): void;
      editDesign(design: number): void;
      updateRooms(id: number): void;
      updateDesign(design: number): void;
    },
  ) {
    this.el = document.createElement('aside');
    this.el.className = 'panel';
    this.el.innerHTML = `<header><b data-title></b><button class="x" aria-label="Close">✕</button></header><div data-body></div>`;
    this.title = this.el.querySelector('[data-title]')!;
    this.body = this.el.querySelector('[data-body]')!;
    this.el.querySelector('.x')!.addEventListener('click', () => this.close());
    // Price buttons are re-rendered, so listen on the panel.
    this.el.addEventListener('click', (e) => {
      if (this.subject?.kind !== 'building') return;
      const t = e.target as HTMLElement;
      const fit = t.closest<HTMLElement>('[data-fit]');
      if (fit) pickFit(fit.dataset.fit as GuestType);
      const price = t.closest<HTMLButtonElement>('[data-price]');
      if (price) this.sim.setPrice(this.subject.id, Number(price.dataset.price) as PriceStep);
      const rate = t.closest<HTMLButtonElement>('[data-rate]');
      if (rate?.dataset.design) this.actions.designPrice(Number(rate.dataset.design), Number(rate.dataset.rate) as PriceStep);
      else if (rate) this.sim.setRoomRate(Number(rate.dataset.tier), Number(rate.dataset.rate) as PriceStep);
      const edit = t.closest<HTMLElement>('[data-editdesign]');
      if (edit) return this.actions.editDesign(Number(edit.dataset.editdesign));
      if (t.closest('[data-newer]')) this.actions.updateRooms(this.subject.id);
      const all = t.closest<HTMLElement>('[data-newerall]');
      if (all) this.actions.updateDesign(Number(all.dataset.newerall));
      if (t.closest('[data-floor]')) this.actions.addFloor(this.subject.id);
      if (t.closest('[data-elevator]')) this.actions.addElevator(this.subject.id);
      if (t.closest('[data-repair]')) this.actions.repair(this.subject.id);
      if (t.closest('[data-route]')) this.actions.drawRoute(this.subject.id);
      if (t.closest('[data-move]')) return this.actions.move(this.subject.id);
      const wopt = t.closest<HTMLElement>('[data-welcome]');
      if (wopt) this.actions.welcome(wopt.dataset.welcome as 'drinks' | 'leis');
      if (t.closest('[data-upgrade]')) this.actions.upgrade(this.subject.id);
      const off = t.closest<HTMLElement>('[data-unmod]');
      const mod = t.closest<HTMLElement>('[data-mod]');
      if (off) this.actions.removeModule(this.subject.id, off.dataset.unmod as ModuleKind);
      else if (mod) this.actions.addModule(this.subject.id, mod.dataset.mod as ModuleKind);
      const auto = t.closest<HTMLInputElement>('[data-auto]');
      if (auto) {
        const on = auto.checked;
        const ok = auto.dataset.auto === 'assign' ? this.sim.setAutoAssign(on) : this.sim.setAutoMaintenance(on);
        if (!ok) auto.checked = false;
      }
      const slot = t.closest<HTMLElement>('[data-hubslot]');
      if (slot) this.actions.togglePlan(this.subject.id, slot.dataset.hubslot as Slot);
      const ap = t.closest<HTMLButtonElement>('[data-aprice]');
      if (ap) this.sim.setActivityPrice(this.subject.id, Number(ap.dataset.aprice) as PriceStep);
      this.render();
    });
    root.appendChild(this.el);
  }

  get open(): boolean {
    return this.subject !== null;
  }

  showGuest(id: number): void {
    this.subject = { kind: 'guest', id };
    this.render();
  }

  showBuilding(id: number): void {
    this.subject = { kind: 'building', id };
    this.render();
  }

  close(): void {
    this.subject = null;
    this.el.classList.remove('show');
  }

  /** Call every frame; it redraws a few times a second. */
  update(now: number): void {
    if (!this.subject || now - this.last < REFRESH_MS) return;
    this.render();
  }

  private render(): void {
    this.last = performance.now();
    const s = this.subject;
    if (!s) return;
    const html =
      s.kind === 'guest' ? this.guestHtml(this.sim.guest(s.id)) : this.buildingHtml(this.sim.world.buildings.find((b) => b.id === s.id));
    if (html === null) return this.close();
    if (this.body.innerHTML !== html) this.body.innerHTML = html;
    this.el.classList.add('show');
  }

  private guestHtml(g: Guest | undefined): string | null {
    if (!g || g.state === 'gone') return null;
    const who = this.sim.regularOf(g);
    this.title.textContent = who ? `★ ${who.name}` : GUEST_TYPES[g.type].name;
    const room = g.roomId !== null ? this.sim.world.buildings.find((b) => b.id === g.roomId) : undefined;
    const roomLine = room
      ? `${this.sim.world.nameOf(room)} · ${VERDICTS[verdictOf(g.roomScore)].icon} ${VERDICTS[verdictOf(g.roomScore)].name} ${g.roomScore}`
      : g.leaving
        ? 'Heading home'
        : 'Waiting for a room';
    const stay = g.leaving ? 'Leaving on the next ferry' : `${g.nightsLeft} night${g.nightsLeft === 1 ? '' : 's'} left`;
    return `
      <p class="thought">“${g.thought}”</p>
      ${who ? `<p class="rg-line"><b>${askLine(this.sim, g)}</b><small>Gives ${TRAITS[who.trait].gift}</small></p>` : ''}
      ${bar(g.satisfaction, `${mood(g.satisfaction)}`)}
      <div class="meters">${NEEDS.map((n) => bar(g.needs[n], NEED_LABELS[n])).join('')}</div>
      <dl>
        <dt>Wallet</dt><dd>${coin}${g.wallet} left today</dd>
        <dt>Spent</dt><dd>${coin}${g.spentToday} today</dd>
        <dt>Loves</dt><dd>${(LIKES[g.type] ?? []).map((t) => THEME_NAMES[t]).join(' and ')} decor</dd>
        <dt>Room</dt><dd>${roomLine}</dd>
        <dt>Stay</dt><dd>${stay}</dd>
      </dl>
      ${room ? `<h4 class="sub">How this room suits them now</h4>${notesHtml(this.sim.match(g, room).notes)}` : ''}`;
  }

  private buildingHtml(b: Building | undefined): string | null {
    if (!b) return null;
    this.title.textContent = this.sim.world.nameOf(b);
    return this.pathHtml(b) + this.bodyHtml(b);
  }

  /** Built, but guests can't get there yet (Pass 13). */
  private pathHtml(b: Building): string {
    if (this.sim.world.hasPath(b)) return '';
    return `<p class="nopath"><b>No path yet.</b> ${BUILDINGS[b.kind].passive ? 'Lay a footpath to the beach' : 'Lay a footpath to it'} and guests can use it.</p>`;
  }

  private bodyHtml(b: Building): string {
    const def = this.sim.venueDef(b);
    const kind = BUILDINGS[b.kind];
    const extra = this.spotHtml(b);
    if (kind.decor) return this.conditionHtml(b) + this.decorHtml(b);
    if (activityOf(b.kind)) return this.conditionHtml(b) + this.hubHtml(b);
    if (!def) return (kind.family === 'rooms' ? this.roomFitHtml(b) + this.conditionHtml(b) + extra + this.roomHtml(b) : this.conditionHtml(b) + extra + this.serviceHtml(b)) + this.modulesHtml(b);
    const v = this.sim.venue(b.id);
    const free = def.basePrice === 0;
    const prices = PRICE_STEPS.map(
      (p, i) =>
        `<button data-price="${i}" class="${i === v.price ? 'on' : ''}"><span>${p.label}</span><b>${priceOf(b.kind, i as PriceStep)}</b></button>`,
    ).join('');
    const pct = (t: 'backpacker' | 'couple') => `${Math.round(buyChance(t, v.price) * 100)}%`;
    const pricing = free
      ? '<p class="estimate">Free to use: it pays off in happier guests and better reviews.</p>'
      : `<div class="prices" role="group" aria-label="Price per person">${prices}</div>
      <p class="estimate">Buy chance at this price: Backpackers <b>${pct('backpacker')}</b> · Couples <b>${pct('couple')}</b></p>`;
    return `${this.conditionHtml(b)}${extra}
      ${pricing}
      <dl>
        <dt>This month</dt><dd>${free ? `${v.visitsToday} visits` : `${v.visitsToday} sold · ${coin}${v.revenueToday}`}</dd>
        <dt>Lost</dt><dd>${v.lostToday} walked away</dd>
        <dt>Now</dt><dd>${v.serving} of ${def.capacity} served · ${v.line.length} in line</dd>
        <dt>Fills</dt><dd>${NEED_LABELS[def.need]} +${def.gain}</dd>
        <dt>Rates</dt><dd>${RATING_NAMES[ratingOf(b.kind)]}</dd>
        ${b.kind === 'pool' ? `<dt>Lifeguard</dt><dd>${this.sim.guardAt(b.id)?.name ?? '<span class="warn">Nobody on duty (Business, People)</span>'}</dd>` : ''}
      </dl>${this.modulesHtml(b)}`;
  }

  /** How good the spot is, and why (Pass 9). */
  private spotHtml(b: Building): string {
    if (!this.sim.living || b.parentId !== undefined || BUILDINGS[b.kind].decor || b.kind === 'welcomeCenter') return '';
    const s = this.sim.spot(b);
    const notes = s.notes.map((n) => `<span class="${n.ok ? 'ok' : 'no'}">${n.ok ? '+' : '−'} ${n.text}</span>`).join('');
    return `<div class="spot" title="Views, quiet, scenery and good neighbours earn a spot up to three stars"><small>Spot</small><b class="spot-stars" aria-label="${s.stars} of 3 stars">${starText(s)}</b>${notes || '<span>An ordinary spot</span>'}</div>`;
  }

  /** Bolt-on modules (Pass 9): what's on, what fits, and what it needs. */
  private modulesHtml(b: Building): string {
    const defs = b.parentId === undefined ? modulesFor(b.kind) : [];
    if (!defs.length) return '';
    const rows = defs
      .map((m) => {
        const k = m.kind;
        if (hasModule(b, k)) return `<div class="mod on"><b>${m.name}</b><small>${m.blurb}</small><button data-unmod="${k}" aria-label="Take off ${m.name}" title="Take off (half back)">✕</button></div>`;
        const topic = m.topic && !this.sim.upgraded(m.topic) ? NODES.find((n) => n.id === m.topic)!.name : null;
        if (topic) return `<div class="mod locked"><b>${m.name}</b><small>🔒 Research ${topic}</small></div>`;
        const can = this.sim.world.canAddModule(b.id, k);
        return `<button class="mod" data-mod="${k}" ${can.ok ? '' : 'aria-disabled="true"'}><b>${m.name}</b><small>${can.ok ? m.blurb : can.reason}</small><span>${coin}${MODULES[k].cost.toLocaleString('en-US')}</span></button>`;
      })
      .join('');
    return `<h4 class="sub">Bolt-ons ${b.modules?.length ?? 0} of ${MAX_MODULES}</h4><div class="mods">${rows}</div>`;
  }

  /** Wear and the repair button (Pass 4). */
  private conditionHtml(b: Building): string {
    const c = conditionOf(b);
    const cost = this.sim.world.repairCost(b.id);
    const note = c < 50 ? '<p class="estimate warn">Run-down: guests notice, and it spoils the view nearby.</p>' : '';
    const repair = c < 99 && cost > 0 ? `<button data-repair class="${c < 50 ? 'urgent' : ''}">Repair <span>${coin}${cost.toLocaleString('en-US')}</span></button>` : '';
    const move = BUILDINGS[b.kind].fixed ? '' : `<button data-move title="Move it somewhere else">Move <span>${coin}${this.sim.world.moveCost(b.id).toLocaleString('en-US')}</span></button>`;
    return `<div class="condition">${bar(c, 'Condition')}<div class="cond-actions">${repair}${move}</div></div>${note}`;
  }

  private decorHtml(b: Building): string {
    const d = BUILDINGS[b.kind].decor!;
    const here = Math.round(this.sim.appeal.at(b.x, b.y));
    const area = this.sim.appeal.themeAt(b.x, b.y);
    return `<p class="estimate">${BUILDINGS[b.kind].blurb}</p>
      <dl>
        <dt>Appeal</dt><dd>+${d.appeal} · reaches ${d.radius} tiles</dd>
        <dt>Topic</dt><dd>${d.theme ? THEME_NAMES[d.theme] : 'Goes with all'}</dd>
        <dt>Themed area</dt><dd>${area ? `✓ ${THEME_NAMES[area]}` : 'Not yet: 3 of one topic close together'}</dd>
        <dt>View here</dt><dd>${here} / 100</dd>
        <dt>Placed</dt><dd>${monthYear(b.builtDay)}</dd>
      </dl>
      <p class="estimate">${topicNote(d.theme ?? 'basics')}</p>`;
  }

  /** Activity hubs (Pass 4 step 3): route, quality, price and the three slots. */
  private hubHtml(b: Building): string {
    const def = activityOf(b.kind)!;
    const route = this.sim.world.routeOf(b.id);
    const step = this.sim.activityPrice(b.id);
    const prices = PRICE_STEPS.map(
      (p, i) => `<button data-aprice="${i}" class="${i === step ? 'on' : ''}"><span>${p.label}</span><b>${activityPrice(def, i)}</b></button>`,
    ).join('');
    const seen = route ? landmarksOn(route, this.sim.world.landmarks) : [];
    const routeInfo = def.route
      ? route
        ? `<dt>Route</dt><dd>${route.tiles.length} tiles · ${tripMinutes(def, route, routeScale(this.sim.world))} min</dd>
           <dt>Sights</dt><dd>${seen.length ? seen.map((l) => l.name).join(', ') : 'None yet: pass closer to a landmark'}</dd>`
        : `<dt>Route</dt><dd class="warn">Not drawn yet</dd>`
      : `<dt>Class</dt><dd>${tripMinutes(def, null)} min · better with a view and decor nearby</dd>`;
    const slots = SLOTS.map((s) => {
      const on = this.sim.isPlanned(b.id, s);
      const trip = this.sim.trips.find((t) => t.hubId === b.id && t.slot === s);
      return `<button class="slot ${on ? 'on' : ''}" data-hubslot="${s}" aria-pressed="${on}">${SLOT_NAMES[s]}${trip ? ` · ${trip.people}` : ''}</button>`;
    }).join('');
    return `<p class="estimate">${def.name} · up to ${def.capacity} people</p>
      <div class="meters">${bar(this.sim.sessionQuality(b.id), 'Quality')}</div>
      <dl>${routeInfo}</dl>
      ${def.route ? `<div class="floor-actions"><button data-route>${route ? 'Redraw route' : 'Draw route'}</button></div>` : ''}
      <h4 class="sub">Price per person</h4>
      <div class="prices" role="group" aria-label="Price per person">${prices}</div>
      <h4 class="sub">Runs every day</h4>
      <div class="hub-slots">${slots}</div>`;
  }

  /** Pass 8: automation for bigger resorts, unlocked as the resort grows. */
  private automationHtml(): string {
    const sim = this.sim;
    const row = (key: 'assign' | 'maintenance', label: string, on: boolean, unlocked: boolean, need: string, what: string) =>
      `<label class="check ${unlocked ? '' : 'locked'}"><input type="checkbox" data-auto="${key}" ${on ? 'checked' : ''} ${unlocked ? '' : 'disabled'} /> ${label} <small>${unlocked ? what : `🔒 ${need}`}</small></label>`;
    return `<h4 class="auto-head">Automation</h4>
      ${row('assign', 'Auto-assign guests', sim.autoCheckIn, sim.autoAssignUnlocked, `at ${AUTO_ASSIGN_GUESTS} guests on the island (best so far ${sim.peakGuests})`, 'each arrival gets their best free room (−10 match)')}
      ${row('maintenance', 'Auto-hire maintenance', sim.autoMaintenance, sim.autoMaintenanceUnlocked, `with more than ${AUTO_MAINTENANCE_ROOMS} rooms (you have ${sim.totalRooms})`, 'hires a skilled worker when the team is short')}`;
  }

  private serviceHtml(b: Building): string {
    if (b.kind === 'welcomeCenter') {
      const w = this.sim.welcome;
      const greeter = this.sim.greeter;
      const opt = (k: 'drinks' | 'leis', label: string, cost: number) =>
        `<label class="check"><input type="checkbox" data-welcome="${k}" ${w[k] ? 'checked' : ''} /> ${label} <small>${coin}${cost} a guest</small></label>`;
      const lvl = b.level ?? 1;
      const cur = WELCOME_LEVELS[lvl - 1];
      const next = WELCOME_LEVELS[lvl];
      const demand = this.sim.demand;
      const short = demand > cur.parties;
      return `<dl><dt>Level</dt><dd>${cur.name} (${lvl} of ${WELCOME_LEVELS.length})</dd>
          <dt>Welcomes</dt><dd>${cur.parties} part${cur.parties === 1 ? 'y' : 'ies'} a month</dd>
          <dt>Special boats</dt><dd>${berthsAt(lvl)} a month</dd>
          <dt>Want to come</dt><dd class="${short ? 'warn' : ''}">${demand} this month${short ? ': the rest stay home' : ''}</dd></dl>
        ${next ? `<div class="floor-actions"><button data-upgrade class="${short ? 'urgent' : ''}">Upgrade to ${next.name} · ${berthsAt(lvl + 1) > berthsAt(lvl) ? `${berthsAt(lvl + 1)} special boats` : `${next.parties} a month`} <span>${coin}${next.cost.toLocaleString('en-US')}</span></button></div>` : '<p class="estimate">Fully upgraded.</p>'}
        <p class="estimate">Every party is welcomed here when they get their room.</p>
        ${opt('drinks', 'Free welcome drinks', 3)}${opt('leis', 'Flower necklaces', 2)}
        <dl><dt>Greeting team</dt><dd>${greeter ? `${greeter.name} (mornings)` : '<span class="warn">Nobody: put an Operations person on the morning greeting shift (Business, People)</span>'}</dd></dl>
        ${this.automationHtml()}`;
    }
    if (b.kind === 'lifeguardTower' || b.kind === 'pool') {
      const guard = this.sim.guardAt(b.id);
      return `<p class="estimate">${BUILDINGS[b.kind].blurb}</p><dl><dt>Lifeguard</dt><dd>${guard ? guard.name : '<span class="warn">Nobody on duty (Business, People, Security)</span>'}</dd>${b.kind === 'lifeguardTower' ? `<dt>Beach</dt><dd>${Math.round(this.sim.beachQuality())} / 100</dd>` : ''}</dl>`;
    }
    return `<p class="estimate">${BUILDINGS[b.kind].blurb}</p><dl><dt>Built</dt><dd>${monthYear(b.builtDay)}</dd></dl>`;
  }

  /** What a room is and who it suits, before anything else about it (Pass 11). */
  private roomFitHtml(b: Building): string {
    const tier = this.sim.roomTier(b);
    return `<p class="roomclass"><b>${className(tier)}</b>${classStars(tier)}</p>${this.newerHtml(b)}${fitHtml(this.sim, b)}<h4 class="sub">The building</h4>`;
  }

  /** The design has changed since this was built: what updating costs, or gives back (Pass 13). */
  private newerHtml(b: Building): string {
    const w = this.sim.world;
    const d = w.design(b.design?.id);
    if (!d || !w.outdated(b)) return '';
    const say = (n: number) => (n < 0 ? `${coin}+${(-n).toLocaleString('en-US')} back` : `${coin}${n.toLocaleString('en-US')}`);
    const all = this.sim.designUpdates(d.id);
    const here = w.outdated(b);
    return `<div class="newer-box"><p><b>↑ Your ${d.name} design has changed.</b> These rooms are still the old one.</p>
      <button data-newer class="urgent">Update this building <span>${say(w.updateCost(b))}</span></button>
      ${all.rooms > here ? `<button data-newerall="${d.id}">Update all ${all.rooms} rooms <span>${say(all.cost)}</span></button>` : ''}</div>`;
  }

  private roomHtml(b: Building): string {
    const tier = this.sim.roomTier(b);
    const design = this.sim.world.design(b.design?.id);
    const step = design?.price ?? this.sim.roomRates[tier] ?? 2;
    const rates = PRICE_STEPS.map(
      (p, i) =>
        `<button data-rate="${i}" data-tier="${tier}" ${design ? `data-design="${design.id}"` : ''} class="${i === step ? 'on' : ''}"><span>${p.label}</span><b>${roomRateOf(tier, i as PriceStep)}</b></button>`,
    ).join('');
    const lodgers = this.sim.guests.filter((g) => g.roomId === b.id);
    const rows = lodgers.length
      ? lodgers
          .map((g) => `<li>${GUEST_TYPES[g.type].name} · ${mood(g.satisfaction).toLowerCase()} (${Math.round(g.satisfaction)})</li>`)
          .join('')
      : '<li class="muted">Empty</li>';
    return `
      <h4 class="sub">Price a night</h4>
      <div class="prices" role="group" aria-label="Price a night, every ${design?.name ?? className(tier)}">${rates}</div>
      <p class="estimate">For every ${design ? `${design.name} room` : className(tier)}${this.sim.living ? `, +10% for each spot star: <b>${this.sim.nightRate(b)}</b> here` : ''}. Guests pay up to their budget.</p>
      <dl>
        <dt>Tonight</dt><dd>${coin}${lodgers.filter((g) => !g.leaving).reduce((sum, g) => sum + Math.min(this.sim.nightRate(b), g.budget), 0)} expected</dd>
        <dt>Rooms</dt><dd>${lodgers.length} of ${this.sim.capacity(b)} taken</dd>
        <dt>Floors</dt><dd>${floorsOf(b)} of ${this.sim.maxFloors}${b.elevator ? ' · elevator' : ''}</dd>
        <dt>Built</dt><dd>${monthYear(b.builtDay)}</dd>
      </dl>
      <div class="floor-actions">
        ${design ? `<button data-editdesign="${design.id}">Change the ${design.name} design</button>` : ''}
        ${
          floorsOf(b) < this.sim.maxFloors
            ? `<button data-floor>+ Add floor <span>${coin}${floorCostOf(b).toLocaleString('en-US')}</span></button>`
            : `<small class="muted">${this.sim.maxFloors < 6 ? 'Research Tall Buildings for more floors' : 'As tall as it gets'}</small>`
        }
        ${
          !b.elevator && floorsOf(b) >= ELEVATOR_ABOVE
            ? `<button data-elevator class="${this.sim.needsElevator(b) ? 'urgent' : ''}">Elevator <span>${coin}${ELEVATOR_COST.toLocaleString('en-US')}</span></button>`
            : ''
        }
      </div>
      ${this.sim.needsElevator(b) ? '<p class="estimate warn">Guests hate climbing past 3 floors: add an elevator.</p>' : ''}
      <ul class="lodgers">${rows}</ul>`;
  }
}
