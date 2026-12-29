import { BUILDINGS, footprint, type BuildingKind, type Rotation } from './buildings';
import { VENUES } from './needs';
import { boatDef, boatParties, type BoatDef } from './boats';
import { WISH_BUILDING, goalProgress } from './season';
import { NODES } from './research';
import { Sim, type NightReport } from './sim';
import { WELCOME_LEVELS, World, type Tile } from './world';
import { islandLayout } from './islands';
import type { Role, Worker } from './staff';
import { applyPrebuilt, scenarioDef } from './scenario';

/**
 * Headless playtest harness (Pass 2). Runs the real simulation for many days with a
 * scripted player and logs the economy, so balance changes can be checked against the
 * GDD targets instead of by feel.
 */

export interface DayLog {
  day: number;
  money: number;
  profit: number;
  roomIncome: number;
  spending: number;
  costs: number;
  arrived: number;
  housed: number;
  turnedAway: number;
  rating: number;
  /** The four resort ratings and the overall (Pass 4). */
  cats: Record<string, number>;
  research: number;
  rooms: number;
  buildings: number;
  plots: number;
  avgSatisfaction: number;
  reviewStars: number;
  medal: string | null;
}

export type Strategy = 'starter' | 'bot';

export interface RunOptions {
  strategy: Strategy;
  days: number;
  seed?: number;
  /** Legacy runs on the prototype map: a mission to attach (default none). */
  scenario?: string | null;
  /** Play a mission on its own island, with its money, prebuilt resort and research (Pass 4). */
  mission?: string;
  /** Weather, spots, events and upgrades, as in the real game (Pass 9). */
  living?: boolean;
  /** Hearts, boats and neighbours, as in the real game (Pass 18). The bot places guests itself and books boats. */
  hosting?: boolean;
}

/** A mission's opening: a spine north from the dock, a walk along the shore, two Basic Rooms and a Snack Bar. */
export function buildIslandStarter(w: World, bot: Bot): void {
  const d = w.dock;
  for (let y = d.y - 1; y >= d.y - 7; y--) if (!w.placePath(d.x, y).ok) break;
  // A walk along the shore from the pier, so there is room to build beside it.
  let end = d.x;
  for (let i = 1; i <= 6; i++) {
    if (!w.placePath(d.x + i, d.y - 1).ok) break;
    end = d.x + i;
  }
  // ...and down to the water at its far end, where a beach usually is.
  for (let y = d.y; end !== d.x && w.isLand(end, y + 1); y++) if (!w.placePath(end, y).ok) break;
  bot.place('basicRooms');
  bot.place('basicRooms');
  bot.place('snackBar');
}

/** The GDD's day-1 layout: a spine from the dock, 4 Basic Rooms, a Buffet and a Snack Bar. */
export function buildStarter(w: World): void {
  const d = w.dock;
  for (let y = d.y - 1; y >= d.y - 10; y--) w.placePath(d.x, y);
  const top = d.y - 10;
  w.placeBuilding('basicRooms', d.x + 1, top, 0);
  w.placeBuilding('basicRooms', d.x - 2, top, 0);
  w.placeBuilding('basicRooms', d.x + 1, top + 2, 0);
  w.placeBuilding('basicRooms', d.x - 2, top + 2, 0);
  w.placeBuilding('buffet', d.x + 1, top + 5, 0);
  w.placeBuilding('snackBar', d.x - 1, top + 6, 0);
}

/**
 * A simple player: each night it adds rooms when they fill up, adds venues for the
 * guests it has, researches whatever is available, adds floors and buys land when
 * it runs out of space. It keeps a cash reserve so it never goes broke on purpose.
 */
export class Bot {
  constructor(
    protected sim: Sim,
    protected reserve = 1500,
  ) {}

  protected get w(): World {
    return this.sim.world;
  }

  /** Give everyone waiting their best free room by hand. */
  greet(): void {
    const goal = this.sim.season.stars === 2 ? null : this.sim.season.goal;
    for (const g of this.sim.queue) {
      // With the season's goal in mind, a room that helps it is worth more.
      const together = boatDef(g.boat)?.wish?.kind === 'together';
      const corner = goal?.kind === 'street' && goal.guest === g.type;
      if (!g.regular && (!goal || (!g.boat && !corner))) {
        const best = this.sim.bestRoom(g);
        if (best) this.sim.checkIn(g.id, best.room.id);
        continue;
      }
      let top: { id: number; v: number } | null = null;
      for (const room of this.w.buildings) {
        if (!this.sim.isRoom(room) || !this.sim.hasVacancy(room)) continue;
        const near = corner || together ? this.sim.neighboursOf(room).filter((o) => (corner ? o.type === g.type : o.boat === g.boat)).length : 0;
        const v = this.sim.match(g, room).score + (this.sim.pleases(g, room) || this.sim.suits(g, room) ? 40 : 0) + near * 8;
        if (!top || v > top.v) top = { id: room.id, v };
      }
      if (top) this.sim.checkIn(g.id, top.id);
    }
  }

  /** What a boat's guests want nearby gets built before they come. */
  private prepare(kind: BuildingKind | undefined): void {
    if (!kind || this.w.buildings.some((b) => b.kind === kind) || !this.affordable(kind)) return;
    this.place(kind);
  }

  /** Seasons it has played, for the logs: which goal, how many stars, and how far it got. */
  goals: string[] = [];

  /** Take a goal when there's none, or the season is over: each sort in turn. */
  chooseGoal(): void {
    const sim = this.sim;
    if (sim.season.goal && !sim.seasonOver) return;
    const offers = sim.seasonOffers;
    const g = offers[(sim.season.number + this.goals.length) % Math.max(1, offers.length)];
    if (sim.season.goal) this.goals.push(`${sim.season.goal.id} ${sim.season.stars} ${goalProgress(sim.season, sim)}/${sim.season.goal.target}`);
    if (g) sim.chooseGoal(g.id);
  }

  /** A regular who wrote, or one there's spare experience for. */
  inviteRegular(): void {
    const sim = this.sim;
    const r = sim.letter ?? sim.regulars.find((x) => !sim.regularHere(x.id));
    if (r) sim.invite(r.id);
  }

  /** Book the season's boat if it can, or else the biggest it has hearts and beds for. */
  bookBoats(beds: number): number {
    let coming = 0;
    const s = this.sim.season;
    const goal = s.stars ? undefined : boatDef(s.goal?.boat);
    if (goal && this.sim.bookBoat(goal.id).ok) coming += boatParties(goal);
    // Saving up: nothing else that costs the same hearts.
    const saving = (b: BoatDef) => !!goal && Object.keys(b.cost).some((t) => t in goal.cost);
    const wanted = (b: BoatDef) => (s.goal?.guest && b.guests.some(([t]) => t === s.goal!.guest) ? 20 : 0);
    for (const b of [...this.sim.boatOffers].sort((x, y) => boatParties(y) + wanted(y) - boatParties(x) - wanted(x)))
      if (!saving(b) && boatParties(b) + coming <= Math.max(4, beds * 0.8) && this.sim.bookBoat(b.id).ok) coming += boatParties(b);
    return coming;
  }

  nightly(r: NightReport): void {
    const sim = this.sim;
    // Research: cheapest available topic first, but packs and furniture it never builds with last.
    const idle = (n: { branch: string; blurb: string; unlocks: BuildingKind[] }) =>
      n.branch === 'decor' || n.blurb.startsWith('Main Building') || n.unlocks.some((k) => BUILDINGS[k].decor) ? 1000 : 0;
    for (const { node, status } of [...sim.researchNodes].sort((a, b) => a.node.cost + idle(a.node) - b.node.cost - idle(b.node)))
      if (status.state === 'available') sim.researchTopic(node.id);
    if (sim.offer) sim.acceptOffer();
    if (sim.hosting) {
      this.chooseGoal();
      this.inviteRegular();
      const open = sim.season.goal?.building;
      this.prepare(open);
      const w = boatDef(sim.season.goal?.boat)?.wish;
      if (w?.kind === 'near') this.prepare(WISH_BUILDING[w.wish]);
      // Better decoration: more of it, near the buildings.
      if (sim.season.goal?.category === 'decor' || sim.season.goal?.kind === 'rating') for (let i = 0; i < 6 && this.w.money > this.reserve * 1.5; i++) this.addDecor(i);
    }

    const rooms = this.w.buildings.filter((b) => sim.isRoom(b));
    const capacity = rooms.reduce((s, b) => s + sim.capacity(b), 0);
    // Pass 8: stays are 5–30 nights, so each room takes two or three parties a month.
    const demand = Math.ceil((r.nextArrivals + (sim.hosting ? this.bookBoats(capacity) : 0)) / 2.5);
    const housed = sim.guests.filter((g) => g.roomId !== null && !g.leaving).length;
    const freeTomorrow = capacity - housed + r.checkingOut;

    // 0. Whatever the mission's medals ask to be built comes first.
    for (const tier of ['bronze', 'silver', 'gold'] as const)
      for (const g of sim.campaign?.def.medals[tier] ?? [])
        if (g.metric === 'building' && g.building) {
          const have = this.w.buildings.filter((b) => b.kind === g.building).length;
          if (have < g.target && this.affordable(g.building)) this.place(g.building);
        }
    // 0b. A bigger Welcome Center when more people want to come than it can greet (Pass 5).
    const wc = this.w.buildings.find((b) => b.kind === 'welcomeCenter');
    if (wc && sim.demand > sim.welcomeCapacity) {
      const next = WELCOME_LEVELS[wc.level ?? 1];
      if (next && this.w.money - next.cost >= this.reserve / 2) this.w.upgrade(wc.id);
    }
    // 1. Rooms, if tomorrow's ferry won't fit.
    let guard = 0;
    while (freeTomorrow + guard * 2 < demand && guard < 4) {
      if (!this.addRooms()) break;
      guard++;
    }
    // 2. Venues to match the guests: one food place per ~6 rooms, then fun.
    const venues = this.w.buildings.filter((b) => VENUES[b.kind]);
    const wantVenues = Math.ceil(capacity / 5);
    if (venues.length < wantVenues) this.addVenue();
    // 3. Front Desk and a Research Office once.
    for (const k of ['frontDesk', 'researchOffice'] as BuildingKind[])
      if (!this.w.buildings.some((b) => b.kind === k)) this.place(k);
    // 3b. Staff (Pass 5): enough maintenance for the buildings, a lifeguard for each pool.
    if (sim.maintenanceCoverage < 1 && this.w.money > this.reserve * 3) this.hireBest('maintenance');
    for (const pool of this.w.buildings.filter((b) => b.kind === 'pool'))
      if (!sim.guardAt(pool.id) && this.w.money > this.reserve * 3) {
        const g = this.hireBest('security');
        if (g) sim.assignPost(g.id, pool.id);
      }
    // 4. Decor: fill gaps beside buildings along the paths, a couple of items a month.
    const decorCount = this.w.buildings.filter((b) => BUILDINGS[b.kind].family === 'decor').length;
    const others = this.w.buildings.length - decorCount;
    for (let i = 0; i < 2 && decorCount + i < others * 1.5 && this.w.money > this.reserve * 4; i++) this.addDecor(decorCount + i);
    // 5. Repairs: anything below 65% condition, while the cash reserve allows.
    for (const b of this.w.buildings)
      if ((b.condition ?? 100) < 65 && this.w.money - this.w.repairCost(b.id) >= this.reserve * 2) this.w.repair(b.id);
    // 6. Out of space: buy land.
    if (this.w.money > this.w.plotPrice + this.reserve * 3 && this.spaceLeft() < 12) this.buyLand();
  }

  protected affordable(kind: BuildingKind): boolean {
    return this.sim.isUnlocked(kind) && this.w.money - BUILDINGS[kind].cost >= this.reserve;
  }

  protected addRooms(): boolean {
    // Best room the bot can afford for the guests coming (higher tiers when rated well).
    const order: BuildingKind[] =
      this.sim.rating >= 3.2 ? ['gardenBungalows', 'standardRooms', 'basicRooms'] : ['standardRooms', 'basicRooms'];
    for (const k of order) if (this.affordable(k) && this.place(k)) return true;
    // No space or money for a new building: stack a floor.
    const rooms = this.w.buildings.filter((b) => this.sim.isRoom(b)).sort((a, b) => (a.floors ?? 1) - (b.floors ?? 1));
    for (const b of rooms) {
      if (this.w.money - BUILDINGS[b.kind].cost * 0.6 < this.reserve) break;
      if (this.w.addFloor(b.id, Math.min(3, this.sim.maxFloors)).ok) return true;
    }
    return false;
  }

  protected addVenue(): void {
    const have = new Set(this.w.buildings.map((b) => b.kind));
    const wishlist: BuildingKind[] = [
      'snackBar',
      'buffet',
      'beachBar',
      'giftShop',
      'pool',
      'italianRestaurant',
      'spa',
      'gym',
      'kidsClub',
      'boutique',
      'seafoodRestaurant',
      'snackBar',
      'buffet',
    ];
    // Something new first; repeat the basics only once everything else is there.
    for (const k of wishlist) if (!have.has(k) && this.affordable(k) && this.place(k)) return;
    const count = (k: BuildingKind) => this.w.buildings.filter((b) => b.kind === k).length;
    const basic = count('snackBar') <= count('buffet') ? 'snackBar' : 'buffet';
    if (this.affordable(basic)) this.place(basic);
  }

  protected buyLand(): void {
    for (const p of this.w.plots) if (this.w.buyPlot(p.id).ok) return;
  }

  /** Free land tiles next to a path. */
  private spaceLeft(): number {
    let n = 0;
    for (let y = 0; y < this.w.size; y++)
      for (let x = 0; x < this.w.size; x++)
        if (this.w.isFree(x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => this.w.isPath(x + dx, y + dy))) n++;
    return n;
  }

  /** Hire the middle candidate (skill 2) of a fresh set. */
  protected hireBest(role: Role): Worker | null {
    const offer = this.sim.offerStaff(role);
    const i = Math.max(0, offer.findIndex((c) => c.skill === 2));
    const r = this.sim.hire(role, i);
    return r.ok ? r.worker : null;
  }

  /** A Hawaiian-themed mix, on a free tile next to both a path and a building. */
  private addDecor(n: number): boolean {
    const kinds: BuildingKind[] = ['flowerBed', 'tikiTorch', 'palmTree', 'flowerBed', 'tikiTotem', 'lampPost'];
    const kind = kinds[n % kinds.length];
    const w = this.w;
    const near = (x: number, y: number, f: (x: number, y: number) => boolean) =>
      [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => f(x + dx, y + dy));
    for (let y = 0; y < w.size; y++)
      for (let x = 0; x < w.size; x++)
        if (w.isFree(x, y) && near(x, y, (a, b) => w.isPath(a, b)) && near(x, y, (a, b) => !!w.buildingAt(a, b)) && w.canPlaceBuilding(kind, x, y, 0).ok)
          return w.placeBuilding(kind, x, y, 0).ok;
    return false;
  }

  /** Place a building at the first spot that works, extending paths if needed. */
  place(kind: BuildingKind): boolean {
    if (this.tryPlace(kind)) return true;
    // Grow the network: extend a straight path from a path end into free land.
    for (let i = 0; i < 3; i++) {
      if (!this.extendPaths()) break;
      if (this.tryPlace(kind)) return true;
    }
    return false;
  }

  protected tryPlace(kind: BuildingKind): boolean {
    for (const rot of [0, 1] as Rotation[]) {
      const { w, h } = footprint(kind, rot);
      for (let y = 0; y <= this.w.size - h; y++)
        for (let x = 0; x <= this.w.size - w; x++)
          if (this.w.canPlaceBuilding(kind, x, y, rot).ok && this.reached(kind, x, y, rot)) return this.w.placeBuilding(kind, x, y, rot).ok;
    }
    return false;
  }

  /** Beside a path, for whatever guests walk to. */
  protected reached(kind: BuildingKind, x: number, y: number, rot: Rotation): boolean {
    const def = BUILDINGS[kind];
    if (def.passive) return this.w.beachReached();
    return def.family === 'decor' || this.w.accessTiles(this.w.footprintTiles(kind, x, y, rot)).length > 0;
  }

  /** Lay a few path tiles: a rib every 4 rows off existing paths, into owned land. */
  private extendPaths(): boolean {
    const w = this.w;
    let laid = 0;
    const tiles = w.pathTiles();
    for (const t of tiles) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, -1]] as Array<[number, number]>) {
        if ((dx !== 0 && t.y % 4 !== 0) || laid > 12) continue;
        let cur: Tile = { x: t.x + dx, y: t.y + dy };
        while (w.isLand(cur.x, cur.y) && w.isFree(cur.x, cur.y) && w.money > 100 && laid < 12) {
          if (!w.placePath(cur.x, cur.y).ok) break;
          laid++;
          cur = { x: cur.x + dx, y: cur.y + dy };
        }
      }
      if (laid) return true;
    }
    return laid > 0;
  }
}

export interface Analysis {
  /** Net coins a day each building kind earned on average (income minus supplies and upkeep), and its payback in days. */
  payback: Array<{ kind: BuildingKind; perDay: number; days: number; count: number }>;
  /** What reviews talked about most. */
  complaints: Array<[string, number]>;
  praise: Array<[string, number]>;
  reviews: number;
  avgStars: number;
}

/** Run a game for `days` and return one log line per day. */
export function playtest(opts: RunOptions): DayLog[] {
  return runPlaytest(opts).log;
}

export function runPlaytest(opts: RunOptions): { log: DayLog[]; analysis: Analysis } {
  const mission = opts.mission ? scenarioDef(opts.mission) : undefined;
  if (opts.mission && !mission) throw new Error(`Unknown mission ${opts.mission}`);
  const scenario = mission ? mission.id : (opts.scenario ?? null);
  const w = mission ? World.onIsland(islandLayout(mission.island), mission.startMoney) : World.newGame();
  if (mission?.prebuilt) applyPrebuilt(w, mission.prebuilt);
  if (mission) w.placeWelcomeCenter();
  const sim = new Sim(w);
  (sim as unknown as { rng: { state: number } }).rng.state = opts.seed ?? 1;
  sim.progression = true;
  // The player researched what the mission needs before starting it.
  for (const id of mission?.needsResearch ?? []) sim.research.done.add(id);
  if (opts.living) {
    sim.living = true;
    sim.startLife((opts.seed ?? 1) * 7919);
  }
  sim.hosting = !!opts.hosting;
  sim.startScenario(scenario);
  sim.pauseAtNight = true;
  // The bot always places guests in their best room; an untouched resort leaves that to the desk.
  sim.autoCheckIn = !opts.hosting || opts.strategy === 'starter';
  const bot = opts.strategy === 'bot' ? new Bot(sim) : null;
  if (mission) buildIslandStarter(w, bot ?? new Bot(sim));
  else buildStarter(w);
  const log: DayLog[] = [];
  // Per building: days alive and net earnings.
  const earned = new Map<number, { kind: BuildingKind; net: number; days: number }>();
  const complaints = new Map<string, number>();
  const praise = new Map<string, number>();
  let stars = 0;
  let reviews = 0;
  sim.on((e) => {
    if (e.type !== 'review') return;
    reviews++;
    stars += e.review.stars;
  });
  const roomIncome = new Map<number, number>();
  sim.on((e) => {
    if (e.type === 'night') for (const l of e.report.income) if (l.buildingId !== null) roomIncome.set(l.buildingId, l.amount);
  });
  // Read memories of guests as they write reviews (just before checkout).
  sim.on((e) => {
    if (e.type !== 'night') return;
    for (const g of sim.guests) {
      if (!(g.roomId !== null && g.nightsLeft <= 0) && !g.leaving) continue;
      for (const m of g.memories) {
        const key = m.text.replace(/the [A-Z][\w’' ]+?(?= was| is| felt| kept|!|$)/, 'the X');
        const map = m.weight < 0 ? complaints : praise;
        map.set(key, (map.get(key) ?? 0) + 1);
      }
    }
  });
  for (let day = 1; day <= opts.days; day++) {
    for (let i = 0; !sim.night && i < 400000; i++) {
      sim.step();
      if (!sim.autoCheckIn && i % 20 === 0) bot?.greet();
    }
    const r = sim.night!;
    const housedNow = sim.guests.filter((g) => g.roomId !== null);
    log.push({
      day: r.day,
      money: Math.round(w.money),
      profit: r.profit,
      roomIncome: r.stats.roomIncome,
      spending: r.stats.spending,
      costs: r.stats.upkeep + r.stats.supplies,
      arrived: r.stats.arrived,
      housed: r.stats.housed,
      turnedAway: r.stats.turnedAway,
      rating: Math.round(sim.rating * 100) / 100,
      cats: Object.fromEntries(Object.entries(sim.ratings).map(([k, v]) => [k, Math.round(v * 100) / 100])),
      research: sim.research.points,
      rooms: w.buildings.filter((b) => sim.isRoom(b)).reduce((s, b) => s + sim.capacity(b), 0),
      buildings: w.buildings.length,
      plots: w.plotsBought,
      avgSatisfaction: Math.round(housedNow.reduce((s, g) => s + g.satisfaction, 0) / Math.max(1, housedNow.length)),
      reviewStars: r.reviews.length ? Math.round((r.reviews.reduce((s, x) => s + x.stars, 0) / r.reviews.length) * 10) / 10 : 0,
      medal: sim.campaign?.bestMedal ?? null,
    });
    for (const b of w.buildings) {
      const e = earned.get(b.id) ?? { kind: b.kind, net: 0, days: 0 };
      const v = sim.venues[b.id];
      const income = v ? v.revenueToday * 0.7 : (roomIncome.get(b.id) ?? 0);
      e.net += income - BUILDINGS[b.kind].upkeep * (b.floors ?? 1);
      e.days++;
      earned.set(b.id, e);
    }
    roomIncome.clear();
    bot?.nightly(r);
    sim.startDay();
  }
  const byKind = new Map<BuildingKind, { net: number; days: number; count: number }>();
  for (const e of earned.values()) {
    const k = byKind.get(e.kind) ?? { net: 0, days: 0, count: 0 };
    k.net += e.net;
    k.days += e.days;
    k.count++;
    byKind.set(e.kind, k);
  }
  const payback = [...byKind.entries()].map(([kind, k]) => {
    const perDay = Math.round(k.net / Math.max(1, k.days));
    return { kind, perDay, days: perDay > 0 ? Math.round(BUILDINGS[kind].cost / perDay) : Infinity, count: k.count };
  });
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  return {
    log,
    analysis: { payback, complaints: top(complaints), praise: top(praise), reviews, avgStars: Math.round((stars / Math.max(1, reviews)) * 100) / 100 },
  };
}

export const ALL_TOPICS = NODES.length;
