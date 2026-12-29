import { MAX_ROUTE, SLOTS, activityOf, canStepOn, isLandLandmark, routeQuality, routeScale, routeStarts } from '../src/sim/activities';
import { BUILDINGS, THEME_NAMES, type BuildingKind, type DecorTheme, type Rotation } from '../src/sim/buildings';
import { Bot, buildIslandStarter } from '../src/sim/harness';
import { islandLayout } from '../src/sim/islands';
import { NODES } from '../src/sim/research';
import { MEDALS, applyPrebuilt, scenarioDef, type MedalTier } from '../src/sim/scenario';
import { Sim, type NightReport } from '../src/sim/sim';
import { isUpgrade } from '../src/sim/upgrades';
import { VENUES } from '../src/sim/needs';
import { WELCOME_LEVELS, World, type Tile } from '../src/sim/world';
import { H, W, draw, empty, plan } from './hotel';

/**
 * A player who tries (Pass 22). The plain Bot builds rooms and venues; this one also reads the
 * mission's goals: it runs trips with guides, decorates in themes, welcomes guests with drinks and
 * flowers, repairs early and draws the hotel. If it can win a medal, so can a person.
 */

/** Decoration by topic, best first. */
const KITS = new Map<DecorTheme, BuildingKind[]>();
for (const b of Object.values(BUILDINGS)) if (b.decor?.theme && !b.decor.sand) KITS.set(b.decor.theme, [...(KITS.get(b.decor.theme) ?? []), b.kind].sort((x, y) => BUILDINGS[y].decor!.appeal - BUILDINGS[x].decor!.appeal));

export class Keen extends Bot {
  private hotel: number | null = null;
  private steps = plan();
  private drawn = 0;
  private tried = new Set<string>();

  constructor(
    sim: Sim,
    private wants: Set<string>,
    reserve = 1000,
  ) {
    super(sim, reserve);
    sim.welcome = { drinks: true, leis: true };
  }

  /** Walk inland from the dock until the hotel fits beside the path. */
  openHotel(): void {
    const w = this.w;
    const d = w.dock;
    for (let py = d.y - 1; py > d.y - 30 && !this.hotel; py--) {
      w.placePath(d.x, py);
      if (py > d.y - 6) continue;
      for (let y = py - H; y <= py && !this.hotel; y++) for (let x = d.x - W - 3; x <= d.x + 4 && !this.hotel; x++) this.hotel = w.placeMainFree({ x, y, w: W, h: H, a: 0 }).building?.id ?? null;
    }
    if (this.hotel) {
      this.sim.editInterior(this.hotel, empty());
      // A path from the pier's to the front door, below the hotel.
      const at = w.building(this.hotel)!;
      const door = Math.round(at.x + W / 2);
      const y = Math.ceil(at.y + H);
      const step = Math.sign(door - d.x) || 1;
      for (let py = d.y - 1; py >= y && !w.hasPath(at); py--) w.placePath(d.x, py);
      for (let x = d.x; x !== door + step && !w.hasPath(at); x += step) w.placePath(x, y);
      if (!w.hasPath(at)) throw new Error('No way into the hotel');
    }
    this.growHotel();
  }

  private growHotel(): void {
    if (!this.hotel) return;
    while (this.drawn < this.steps.length && this.w.money > this.reserve) {
      const at = this.w.building(this.hotel)!;
      // If the next step is too dear, a bedroom from a little further on will do.
      const i = [0, 1, 2, 3].find((k) => {
        const step = this.steps[this.drawn + k];
        return step && (!k || (step.use === 'bedroom' && step.f < at.interior!.floors.length)) && this.sim.editInterior(this.hotel!, draw(at.interior!, step, (t) => this.sim.hasTopic(t))).ok;
      });
      if (i === undefined) return;
      this.steps.splice(this.drawn, 0, ...this.steps.splice(this.drawn + i, 1));
      this.drawn++;
    }
  }

  override nightly(r: NightReport): void {
    const w = this.w;
    // Empty beds and people left on the pier: a bigger Welcome Center pays for itself first.
    const next = WELCOME_LEVELS[this.sim.welcomeCenter?.level ?? 1];
    if (next && this.sim.welcomeCapacity < Math.min(this.beds * 1.8, this.sim.demand + 2) && w.money > next.cost + 300) w.upgrade(this.sim.welcomeCenter!.id);
    this.growHotel();
    if (this.wants.has('activities') && this.beds >= 6) this.trips();
    // First what the mission wants built (saving up for it), then beds, then the looks.
    const c = this.sim.campaign;
    const owed = c && MEDALS.flatMap((t) => c.def.medals[t]).find((g) => g.metric === 'building' && !c.goalMet(g) && this.sim.isUnlocked(g.building!) && !BUILDINGS[g.building!].component);
    const keep = this.reserve;
    if (owed && this.beds >= 4) while (!c!.goalMet(owed) && this.affordable(owed.building!) && this.place(owed.building!));
    const saving = owed && !c!.goalMet(owed) && this.beds >= 12;
    if (saving) this.reserve += BUILDINGS[owed.building!].cost;
    super.nightly(r);
    if (!saving) this.growAhead();
    this.comfort();
    if (!saving && (this.hotel ? !this.drawing : this.beds >= 8 || this.sim.day > 8)) this.look();
    if (w.money > this.reserve * 3 && !this.drawing) this.sim.maintenance = 'high';
    for (const b of [...w.buildings]) if ((b.condition ?? 100) < 80 && w.money - w.repairCost(b.id) >= this.reserve) w.repair(b.id);
    if (!this.sim.greeter && w.money > this.reserve * 3) this.crew('morning', 'greet');
    this.reserve = keep;
  }

  /**
   * Beds before guests: a boat only comes if there's room for it, so spare money goes into rooms,
   * what their guests ask for, and a Welcome Center that greets a second and third boat.
   */
  private growAhead(): void {
    const { sim, w } = this;
    const level = sim.welcomeCenter?.level ?? 1;
    // About two parties a month for each bed: the ferry's, and one boat for each berth.
    const goal = Math.ceil((9 + sim.berths * 8) / 2) + 2;
    for (let i = 0; i < 2 && this.beds < goal && w.money > this.reserve + 3500; i++) if (!this.addRooms()) this.buyLand();
    const next = WELCOME_LEVELS[level];
    if (next && this.beds >= goal - 2 && w.money > next.cost + this.reserve * 2) w.upgrade(sim.welcomeCenter!.id);
    const venues = w.buildings.filter((b) => VENUES[b.kind]).length;
    if (!this.hotel && venues < 3 + this.beds / 3 && w.money > this.reserve * 5) this.addVenue();
  }

  /** Balconies on every room building, and a price its guests call great value. */
  private comfort(): void {
    if (!this.wants.has('lodging') && !this.wants.has('rating')) return;
    const w = this.w;
    // Old and basic rooms make way for better ones, one a month.
    const homes = w.buildings.filter((b) => this.sim.isRoom(b) && b.parentId === undefined);
    const old = homes.find((b) => b.kind === 'basicRooms' && this.sim.guests.filter((g) => g.roomId === b.id).length < 2);
    const asked = MEDALS.flatMap((t) => this.sim.campaign?.def.medals[t] ?? []).some((g) => g.building === 'basicRooms');
    if (old && !asked && homes.length >= 5 && w.money > this.reserve + BUILDINGS.standardRooms.cost) w.removeBuilding(old.id);
    this.sim.setRoomRate(2, 1);
    this.sim.setRoomRate(3, 0);
    for (const b of w.buildings) if (w.money > this.reserve * 2 && this.sim.isRoom(b) && b.parentId === undefined && w.canAddModule(b.id, 'balconies').ok) w.addModule(b.id, 'balconies');
  }

  /** Couples and families are most of the guests: comfortable rooms, not basic ones. */
  protected override addRooms(): boolean {
    // Ordinary rooms pay for the hotel's first years, where the mission allows them.
    if (this.hotel && (this.sim.campaign?.def.twist === 'oneRoof' || this.w.buildings.filter((b) => b.kind !== 'mainBuilding' && b.parentId === undefined && this.sim.isRoom(b)).length >= 4)) return false;
    if (this.sim.isUnlocked('standardRooms') && (this.wants.has('lodging') || this.wants.has('rating'))) {
      const spare = this.w.buildings.filter((b) => this.sim.isRoom(b)).length < 3;
      if (this.affordable('standardRooms') ? this.place('standardRooms') : !spare) return true;
    }
    return super.addRooms();
  }

  /** Never boxed in: a new street wherever there's room beside it, plants in the way or not. */
  override place(kind: BuildingKind): boolean {
    for (let i = 0; i < 3; i++) if (this.tryPlace(kind)) return true; else if (!this.street()) return false;
    return false;
  }

  /** The nearest spot to the pier: short walks, and everything close together. */
  protected override tryPlace(kind: BuildingKind): boolean {
    const w = this.w;
    const spots: Array<{ x: number; y: number; r: Rotation; v: number }> = [];
    for (const r of [0, 1] as Rotation[])
      for (let y = 0; y < w.size; y++) for (let x = 0; x < w.size; x++) if (w.isGround(x, y)) spots.push({ x, y, r, v: Math.hypot(x - w.dock.x, y - w.dock.y) });
    spots.sort((a, b) => a.v - b.v);
    const at = spots.find((s) => w.canPlaceBuilding(kind, s.x, s.y, s.r).ok && this.reached(kind, s.x, s.y, s.r));
    return !!at && w.placeBuilding(kind, at.x, at.y, at.r).ok;
  }

  street(): boolean {
    const w = this.w;
    if (w.money < 400) return false;
    const open = (x: number, y: number) => {
      const b = w.buildingAt(x, y);
      return w.isFree(x, y) || (!!b && !!BUILDINGS[b.kind].decor);
    };
    let best: { tiles: Tile[]; v: number } | null = null;
    for (const t of w.pathTiles())
      for (const [dx, dy] of [[0, -1], [1, 0], [-1, 0], [0, 1]]) {
        const tiles: Tile[] = [];
        let room = 0;
        for (let i = 1; i <= 9 && open(t.x + dx * i, t.y + dy * i); i++) {
          const c = { x: t.x + dx * i, y: t.y + dy * i };
          tiles.push(c);
          for (const s of [-3, -2, -1, 1, 2, 3]) if (open(c.x + dy * s, c.y + dx * s)) room++;
        }
        const v = room - Math.hypot(t.x - w.dock.x, t.y - w.dock.y) * 0.4;
        if (tiles.length >= 5 && room >= tiles.length * 3 && (!best || v > best.v)) best = { tiles, v };
      }
    if (!best) return false;
    for (const t of best.tiles) {
      const plant = w.buildingAt(t.x, t.y);
      if (plant) w.removeBuilding(plant.id);
      if (!w.placePath(t.x, t.y).ok) break;
    }
    return true;
  }

  /** A hub as near the sights as the paths go. */
  private placeHub(kind: BuildingKind): boolean {
    const w = this.w;
    const route = activityOf(kind)!.route;
    if (!route) return this.place(kind);
    const sights = w.landmarks.filter((l) => isLandLandmark(l.kind) === (route === 'trail'));
    let best: { x: number; y: number; r: Rotation; v: number } | null = null;
    for (const r of [0, 1, 2, 3] as Rotation[])
      for (let y = 0; y < w.size; y++)
        for (let x = 0; x < w.size; x++) {
          const v = Math.min(...sights.map((l) => Math.hypot(l.x - x, l.y - y)));
          if ((!best || v < best.v) && w.canPlaceBuilding(kind, x, y, r).ok && w.accessTiles(w.footprintTiles(kind, x, y, r)).length) best = { x, y, r, v };
        }
    return best ? w.placeBuilding(kind, best.x, best.y, best.r).ok : this.place(kind);
  }

  protected override buyLand(): void {
    if (!this.hotel) super.buyLand();
  }

  /** The hotel comes first: only ordinary rooms are built beside it while it's still being drawn. */
  protected override affordable(kind: BuildingKind): boolean {
    return (!this.drawing || BUILDINGS[kind].family === 'rooms') && super.affordable(kind);
  }

  private get drawing(): boolean {
    return !!this.hotel && this.drawn < this.steps.length;
  }

  private get beds(): number {
    return this.w.buildings.reduce((n, b) => n + (this.sim.isRoom(b) ? this.sim.capacity(b) : 0), 0);
  }

  /** Hire someone for a shift. */
  private crew(slot: (typeof SLOTS)[number], task: string): void {
    const g = this.hireBest('operations');
    if (g) this.sim.assignShift(g.id, slot, task);
  }

  /** One hub at a time, each with a route past the sights and a guide all day. */
  trips(): void {
    // Boats earn most; yoga pleases most.
    const hubs: BuildingKind[] = this.wants.has('activityRevenue') ? ['excursionPier', 'yogaDeck', 'trailHut', 'kayakRental'] : ['yogaDeck', 'trailHut', 'excursionPier', 'kayakRental'];
    for (const kind of hubs) {
      if (this.w.buildings.some((b) => b.kind === kind) || this.tried.has(kind) || !this.affordable(kind)) continue;
      this.tried.add(kind);
      if (!this.placeHub(kind)) continue;
      const hub = this.w.buildings.find((b) => b.kind === kind)!;
      if (activityOf(kind)!.route && !this.route(hub.id)) continue;
      const guide = this.hireBest('operations');
      // Selling the sea: a guest who came for it pays a little more.
      if (this.wants.has('activityRevenue')) this.sim.setActivityPrice(hub.id, 3);
      for (const slot of SLOTS) {
        this.sim.setPlanned(hub.id, slot, true);
        if (guide) this.sim.assignShift(guide.id, slot, `hub:${hub.id}`);
      }
      return;
    }
  }

  /** The best trip it can find: every way out from the hub is judged as the game will judge it. */
  private route(hubId: number): boolean {
    const w = this.w;
    const def = activityOf(w.building(hubId)!.kind)!;
    let best: Tile[] = [];
    let bestQ = 0;
    // First the best way out, then the best way on from there.
    for (let leg = 0; leg < 3; leg++) {
      const from = best;
      const used = new Set(from.map((t) => `${t.x},${t.y}`));
      const starts = from.length ? [from[from.length - 1]] : routeStarts(w, hubId);
      const prev = new Map<string, Tile | null>(starts.map((t) => [`${t.x},${t.y}`, null]));
      const queue: Array<{ t: Tile; n: number }> = starts.map((t) => ({ t, n: from.length || 1 }));
      const most = MAX_ROUTE * routeScale(w);
      for (let i = 0; i < queue.length; i++) {
        const { t, n } = queue[i];
        if (n >= 8 && (i % 7 === 0 || w.landmarks.some((l) => Math.abs(l.x - t.x) <= 1 && Math.abs(l.y - t.y) <= 1))) {
          const tail: Tile[] = [];
          for (let c: Tile | null = t; c; c = prev.get(`${c.x},${c.y}`) ?? null) tail.unshift(c);
          const tiles = [...from, ...tail.slice(from.length ? 1 : 0)];
          const q = routeQuality(w, { hubId, kind: def.route!, tiles }, def, w.landmarks);
          if (q > bestQ) [best, bestQ] = [tiles, q];
        }
        if (n >= most) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const to = { x: t.x + dx, y: t.y + dy };
          const k = `${to.x},${to.y}`;
          if (prev.has(k) || used.has(k) || !canStepOn(w, def, to, t).ok) continue;
          prev.set(k, t);
          queue.push({ t: to, n: n + 1 });
        }
      }
      if (best === from) break;
    }
    return best.length > 0 && w.setRoute(hubId, best).ok;
  }

  /** Themed corners first, if the mission counts them; then whatever is plainest, by the rooms and paths. */
  private look(): void {
    const topics = Math.max(0, ...[...this.wants].filter((k) => k.startsWith('topics:')).map((k) => Number(k.slice(7))));
    const theme = [...this.wants].find((k) => k.startsWith('theme:'))?.slice(6) as DecorTheme | undefined;
    const has = (t: DecorTheme) => this.sim.appeal.topics().includes(t);
    const order = (Object.keys(THEME_NAMES) as DecorTheme[]).filter((t) => KITS.has(t));
    if (theme && !has(theme)) this.corner(theme);
    for (const t of order) if (this.sim.appeal.topics().length < topics && !has(t)) this.corner(t);
    const most = this.wants.has('decor') ? 14 : 4;
    const main: DecorTheme = theme ?? 'garden';
    for (let i = 0; i < most && this.w.money > this.reserve * (this.wants.has('decor') ? 1.5 : 3); i++) if (!this.plant(main, i) && !this.plant('hawaiian', i)) return;
  }

  private kit(t: DecorTheme): BuildingKind[] {
    return (KITS.get(t) ?? []).filter((k) => this.sim.isUnlocked(k));
  }

  /** Three items of a topic close together, away from the others. */
  private corner(t: DecorTheme): void {
    const kit = this.kit(t);
    const w = this.w;
    if (!kit.length || w.money < this.reserve + 1500) return;
    for (let y = 2; y < w.size - 2; y++)
      for (let x = 2; x < w.size - 2; x++) {
        if (w.buildings.some((b) => BUILDINGS[b.kind].decor && Math.max(Math.abs(b.x - x), Math.abs(b.y - y)) < 7)) continue;
        const spots = [[0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [0, 2]].map(([a, b]) => ({ x: x + a, y: y + b })).filter((s, i) => w.canPlaceBuilding(kit[i % kit.length], s.x, s.y, 0).ok);
        if (spots.length < 4) continue;
        spots.slice(0, 4).forEach((s, i) => w.placeBuilding(kit[i % kit.length], s.x, s.y, 0));
        return;
      }
  }

  /** The best piece it can pay for, where guests look and it's plainest. */
  private plant(t: DecorTheme, turn: number): boolean {
    const w = this.w;
    const kit = this.kit(t).filter((k) => BUILDINGS[k].cost < (w.money - this.reserve) / 3);
    if (!kit.length) return false;
    const kind = kit[turn % Math.min(3, kit.length)];
    let best: { x: number; y: number; v: number } | null = null;
    // Where guests live and walk, not along an empty street.
    const homes = w.buildings.filter((b) => !BUILDINGS[b.kind].decor);
    const looked = [...w.pathTiles().filter((p) => homes.some((b) => Math.abs(b.x - p.x) <= 3 && Math.abs(b.y - p.y) <= 3)), ...w.buildings.filter((b) => this.sim.isRoom(b)).map((b) => ({ x: b.x, y: b.y }))];
    for (const p of looked) {
      const now = this.sim.appeal.at(p.x, p.y);
      if (now > 88 || (best && now >= best.v)) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
        const x = p.x + dx;
        const y = p.y + dy;
        if (!w.canPlaceBuilding(kind, x, y, 0).ok) continue;
        if (w.buildings.filter((b) => BUILDINGS[b.kind].decor && Math.abs(b.x - x) <= 1 && Math.abs(b.y - y) <= 1).length >= 3) continue;
        best = { x, y, v: now };
        break;
      }
    }
    return !!best && w.placeBuilding(kind, best.x, best.y, 0).ok;
  }
}

export interface Played {
  medals: Partial<Record<MedalTier, number>>;
  /** Where each goal of each medal ended. */
  goals: Record<MedalTier, string>;
  sim: Sim;
}

/** Play a mission to its end. `all`: with everything researched and three upgrades, as when you come back for gold. */
export function playMission(id: string, seed: number, all: boolean): Played {
  const def = scenarioDef(id)!;
  const w = World.onIsland(islandLayout(def.island), def.startMoney);
  if (def.prebuilt) applyPrebuilt(w, def.prebuilt);
  w.placeWelcomeCenter();
  const sim = new Sim(w);
  sim.living = sim.hosting = sim.progression = sim.pauseAtNight = true;
  sim.startLife(seed);
  for (const t of def.needsResearch ?? []) sim.research.done.add(t);
  if (all) for (const n of NODES) if (!isUpgrade(n.id)) sim.research.done.add(n.id);
  sim.startScenario(id);
  const goals = MEDALS.flatMap((t) => def.medals[t]);
  const wants = new Set<string>(goals.map((g) => (g.metric === 'topics' ? `topics:${g.target}` : g.metric === 'theme' ? `theme:${g.theme}` : g.metric)));
  if (wants.has('activityRevenue') || wants.has('rating')) wants.add('activities');
  if (wants.has('rating')) wants.add('decor');
  // Three upgrades that suit the mission.
  if (all) sim.brought = wants.has('decor') ? ['stylists', 'natureReserve', 'loyalty'] : ['loyalty', 'chefSchool', 'golfCarts'];
  const bot = new Keen(sim, wants);
  if (wants.has('mainRooms')) bot.openHotel();
  else {
    // Streets first, so the first buildings can't wall them in.
    for (let i = 0; i < 2; i++) bot.street();
    buildIslandStarter(w, bot);
    // A mission about trips starts with one.
    if (goals.some((g) => g.metric === 'activityRevenue')) bot.trips();
  }
  for (let t = 0; sim.day <= def.days && t < 3e6; t++) {
    if (sim.event) sim.answerEvent(0);
    if (sim.night) {
      bot.nightly(sim.night);
      sim.startDay();
    } else {
      sim.step();
      if (t % 20 === 0) bot.greet();
    }
    if (sim.campaign!.state.finished) break;
  }
  const c = sim.campaign!;
  const ends = Object.fromEntries(MEDALS.map((t) => [t, def.medals[t].map((g) => `${g.building ?? g.metric} ${Math.round(c.progress(g) * 10) / 10}/${g.target}`).join(', ')])) as Record<MedalTier, string>;
  return { medals: { ...c.state.medals }, goals: ends, sim };
}
