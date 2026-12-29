import { describe, expect, it } from 'vitest';
import { Bot, runPlaytest } from '../src/sim/harness';
import { islandLayout } from '../src/sim/islands';
import { addFloor, doorColumn, drawRoom, emptyInterior, furnish, moveStairs, summarise, type Interior, type Use } from '../src/sim/mainBuilding';
import { SCENARIOS, type MedalTier } from '../src/sim/scenario';
import { Sim } from '../src/sim/sim';
import { World } from '../src/sim/world';

/** The missions of Pass 10: their twists, and that a sensible player can win them. */

const W = 14;
const H = 10;

type Step = { f: number; r: [number, number, number, number]; use: Use; cls?: number };

/** The order a player would build in: desk, bedrooms, buffet, more bedrooms, a restaurant, then up. */
function plan(): Step[] {
  const d = doorColumn(emptyInterior(W, H), W);
  const bed = (f: number, x: number, y0: number, y1: number): Step => ({ f, r: [x, y0, x + 2, y1], use: 'bedroom' });
  const out: Step[] = [
    { f: 0, r: [Math.max(6, d - 1), 6, d + 1, 7], use: 'reception' },
    bed(0, 0, 0, 2),
    bed(0, 3, 0, 2),
    bed(0, 6, 0, 2),
    bed(0, 9, 0, 2),
    { f: 0, r: [1, 6, 4, 9], use: 'buffet' },
    { f: 1, r: [0, 0, 2, 3], use: 'bedroom' },
    bed(1, 3, 0, 3),
    { f: 0, r: [10, 6, 13, 9], use: 'italian' },
  ];
  for (let f = 1; f < 5; f++) {
    for (const x of [0, 3, 6, 9]) if (f > 1 || x > 3) out.push(bed(f, x, 0, 3));
    for (const x of [1, 4, 7, 10]) out.push(bed(f, x, 6, 9));
    if (f === 2) out.push({ f: 0, r: [12, 0, 13, 3], use: 'bar' });
  }
  // Every third bedroom is a grander one, for the guests who can pay.
  out.filter((s) => s.use === 'bedroom').forEach((s, i) => i % 3 === 2 && (s.cls = 3));
  return out;
}

/** Draw and furnish one step of the plan on top of what stands. */
function draw(int: Interior, { f, r, use, cls = 2 }: Step, has: (t: string) => boolean): Interior {
  let p = int;
  while (p.floors.length <= f) p = addFloor(p, W, H, false);
  return furnish(drawRoom(p, W, H, f, ...r, use), W, H, f, r[1] * W + r[0], has, cls);
}

/** Stairs at the side of the hallway, out of the way. */
function empty(): Interior {
  const p = emptyInterior(W, H);
  const stairs = moveStairs(p, W, H, 5 * W);
  return stairs.ok ? stairs.int : p;
}

/** Plays a mission by growing that hotel room by room; the usual bot runs everything else. */
function playHotel(id: string, seed = 1) {
  const def = SCENARIOS.find((s) => s.id === id)!;
  const w = World.onIsland(islandLayout(def.island), def.startMoney);
  w.placeWelcomeCenter();
  const sim = new Sim(w);
  sim.living = true;
  sim.hosting = true;
  sim.startLife(seed);
  sim.progression = true;
  sim.pauseAtNight = true;
  sim.startScenario(id);
  for (const t of ['standardRooms', 'pool', 'giftShop']) sim.research.done.add(t);
  const d = w.dock;
  const medals: Partial<Record<MedalTier, number>> = {};
  sim.campaign!.on((e) => e.type === 'medal' && (medals[e.tier] = sim.day));
  const has = (t: string) => sim.hasTopic(t);
  let main: number | undefined;
  // Walk inland from the dock until the hotel fits beside the path.
  for (let py = d.y - 1; py > d.y - 30 && !main; py--) {
    w.placePath(d.x, py);
    if (py > d.y - 6) continue;
    for (let y = py - H; y <= py && !main; y++)
      for (let x = d.x - W - 3; x <= d.x + 4 && !main; x++) main = w.placeMainFree({ x, y, w: W, h: H, a: 0 }).building?.id;
  }
  if (!main) return { medals, rooms: 0, note: 'no room for the hotel on the first plot' };
  const steps = plan();
  sim.editInterior(main, empty());
  let n = 0;
  const grow = () => {
    while (n < steps.length) {
      const r = sim.editInterior(main!, draw(w.buildings.find((b) => b.id === main)!.interior!, steps[n], has));
      if (!r.ok || w.money < 1500) {
        if (r.ok) n++;
        return;
      }
      n++;
    }
  };
  grow();
  const bot = new Bot(sim, 4000);
  for (let t = 0; sim.day <= def.days && t < 3e6; t++) {
    if (sim.event) sim.answerEvent(0);
    if (sim.night) {
      bot.nightly(sim.night);
      grow();
      sim.startDay();
    } else {
      sim.step();
      if (t % 20 === 0) bot.greet();
    }
    if (sim.campaign!.state.finished) break;
  }
  return { medals, n, rooms: sim.campaign!.metric('mainRooms'), venues: sim.campaign!.metric('mainVenues'), lodging: sim.categoryRating('lodging'), rating: sim.rating, money: w.money, day: sim.day };
}

describe('the hotel anyone could draw', () => {
  it('has a front desk, a buffet, a restaurant and more bedrooms on every floor', () => {
    const s = summarise(plan().reduce((p, step) => draw(p, step, () => true), empty()), W, H);
    expect(s).toMatchObject({ floors: 5, reception: true, buffet: true, broken: 0, rooms: 36, venues: 3 });
  });
});

describe('Main Building missions can be won', () => {
  for (const id of ['grandHotel', 'oneRoof'])
    it(id, () => {
      const r = playHotel(id);
      expect(r.medals.bronze).toBeLessThan(20);
      expect(r.medals.silver).toBeDefined();
    }, 60000);
});

describe('twists', () => {
  const mission = (id: string) => {
    const def = SCENARIOS.find((s) => s.id === id)!;
    const sim = new Sim(World.onIsland(islandLayout(def.island), 100000));
    sim.living = true;
    sim.startLife(7);
    sim.progression = true;
    sim.startScenario(id);
    return sim;
  };

  it('storm season brings far more storms', () => {
    const storms = (sim: Sim) => Array.from({ length: 60 }, (_, i) => sim.weather(i + 1)).filter((x) => x.sky === 'storm').length;
    expect(storms(mission('stormWatch'))).toBeGreaterThan(storms(mission('aloha')) * 2);
  });

  it('festival months fill the ferry', () => {
    const sim = mission('festival');
    expect([5, 6, 7, 12].map((m) => sim.festival(m))).toEqual([false, true, false, true]);
    expect(mission('aloha').festival(6)).toBe(false);
  });

  it('under one roof, bedrooms only go in the Main Building', () => {
    const sim = mission('oneRoof');
    expect(sim.buildGate('basicRooms').ok).toBe(false);
    expect(sim.buildGate('mainBuilding').ok).toBe(true);
    expect(sim.buildGate('snackBar').ok).toBe(true);
    // The mission lends what the hotel needs.
    expect(sim.hasTopic('ensuite')).toBe(true);
    expect(sim.hasTopic('jacuzzis')).toBe(false);
  });
});

describe('Hawaii with the simple bot', () => {
  for (const id of ['aloha', 'festival', 'stormWatch'])
    it(`${id} is playable`, () => {
      const def = SCENARIOS.find((s) => s.id === id)!;
      const { log } = runPlaytest({ strategy: 'bot', days: def.days, seed: 1, mission: id, hosting: true });
      const last = log[log.length - 1];
      expect(log.length).toBeGreaterThan(20);
      expect(last.rating).toBeGreaterThan(2.5);
    }, 60000);
});
