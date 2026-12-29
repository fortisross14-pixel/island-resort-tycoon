import { describe, expect, it } from 'vitest';
import { BOATS, FERRY_MONTH, HEARTS_MAX, berthsAt, boatDef, boatManifest, boatParties, drawOffers, freshHarbour, getOn } from '../src/sim/boats';
import { buildStarter, runPlaytest } from '../src/sim/harness';
import { GUEST_TYPES, Sim, type Guest, type GuestType } from '../src/sim/sim';
import { World } from '../src/sim/world';

function resort(): Sim {
  const w = World.newGame();
  w.money = 50000;
  buildStarter(w);
  const sim = new Sim(w);
  sim.hosting = true;
  sim.pauseAtNight = true;
  return sim;
}
/** Run to the end of the month; `host` finds everyone a room by hand. */
function month(sim: Sim, host = true): void {
  for (let i = 0; !sim.night && i < 1e6; i++) {
    sim.step();
    if (host && i % 10 === 0)
      for (const g of sim.queue) {
        const o = sim.bestRoom(g);
        if (o) sim.checkIn(g.id, o.room.id);
      }
  }
}
function waiting(sim: Sim, type: GuestType, boat?: string): Guest {
  (sim as unknown as { spawnGuest(t: GuestType, b?: string): void }).spawnGuest(type, boat);
  const g = sim.guests[sim.guests.length - 1];
  Object.assign(g, { state: 'queued', wishes: [], budget: 99, nightsLeft: 9 });
  return g;
}
const roomsOf = (sim: Sim) => sim.world.buildings.filter((b) => sim.isRoom(b));

describe('the ferry', () => {
  it('no longer grows by itself, but a good rating still helps', () => {
    const sim = resort();
    const first = sim.demand;
    sim.world.day = 30;
    expect(sim.demand).toBe(first);
    sim.hosting = false;
    expect(sim.demand).toBeGreaterThan(first * 2);
  });

  it('an old save keeps the ferry it has, and starts with no hearts', () => {
    const old = resort();
    old.hosting = false;
    old.world.day = 20;
    const before = old.demand;
    const snap = old.snapshot();
    expect(snap.harbour).toBeUndefined();
    const now = new Sim(old.world);
    now.hosting = true;
    now.restore(snap);
    expect(now.demand).toBe(before);
    expect(now.harbour.hearts).toEqual({});
    now.world.day = 40;
    expect(now.demand).toBe(before);
    expect(freshHarbour(1, 1).ferryMonth).toBe(FERRY_MONTH);
  });

  it('sails again after a month that ended with it in the harbour', () => {
    const sim = resort();
    month(sim);
    Object.assign(sim.ferry, { phase: 'docked', t: 1, toUnload: 0, dockedAt: 22 * 60 + 50 });
    sim.startDay();
    month(sim);
    expect(sim.today.arrived).toBeGreaterThan(2);
  });

  it('an untouched resort earns less than half of what it used to', () => {
    const gain = (hosting: boolean) => {
      const { log } = runPlaytest({ strategy: 'starter', days: 36, seed: 1, living: true, hosting });
      return log[35].money - log[5].money;
    };
    expect(gain(true)).toBeLessThan(gain(false) * 0.45);
  }, 40000);
});

describe('hearts', () => {
  it('come from great rooms you gave yourself, when the party leaves happy', () => {
    const run = (auto: boolean, mood: number) => {
      const sim = resort();
      const g = waiting(sim, 'backpacker');
      expect(sim.checkIn(g.id, roomsOf(sim)[0].id, auto).ok).toBe(true);
      g.roomScore = 90;
      g.satisfaction = mood;
      (sim as unknown as { checkOut(g: Guest, r: unknown): void }).checkOut(g, roomsOf(sim)[0]);
      return sim.harbour.hearts.backpacker ?? 0;
    };
    expect(run(false, 90)).toBe(1);
    expect(run(false, 30)).toBe(0);
    expect(run(true, 90)).toBe(0);
  });

  it('never pile up past the most you can keep, and survive a save', () => {
    const sim = resort();
    sim.harbour.hearts.couple = HEARTS_MAX;
    (sim as unknown as { addHearts(t: GuestType, n: number): void }).addHearts('couple', 5);
    expect(sim.harbour.hearts.couple).toBe(HEARTS_MAX);
    const copy = new Sim(sim.world);
    copy.hosting = true;
    copy.restore(JSON.parse(JSON.stringify(sim.snapshot())));
    expect(copy.harbour).toEqual(sim.harbour);
  });
});

describe('special boats', () => {
  it('every boat can be told apart, paid for and pleased', () => {
    expect(new Set(BOATS.map((b) => b.id)).size).toBe(BOATS.length);
    for (const b of BOATS) {
      expect(boatManifest(b)).toHaveLength(boatParties(b));
      if (b.wish) expect(b.wish.need).toBeLessThanOrEqual(boatParties(b));
      for (const [t, n] of Object.entries(b.cost)) {
        expect(n).toBeLessThanOrEqual(HEARTS_MAX);
        // You can only win those hearts if they come by themselves too.
        expect(GUEST_TYPES[t as GuestType].minStars).toBeLessThanOrEqual(b.minStars ?? 0 + (b.needs ? 9 : 0));
      }
    }
  });

  it('offers the free one, one you can pay for if there is any, and no doubles', () => {
    const h = freshHarbour(1, 1);
    h.hearts = { family: 9 };
    for (let i = 0; i < 60; i++) {
      h.offers = drawOffers(h, 5, () => true, () => ((i * 37) % 60) / 60);
      expect(h.offers[0]).toBe('backpackers');
      expect(new Set(h.offers).size).toBe(3);
      expect(h.offers.some((id) => boatDef(id)!.cost.family)).toBe(true);
    }
    expect(drawOffers(h, 2.5, () => false, () => 0.99)).not.toContain('yacht');
  });

  it('a booked boat costs its hearts, comes next month with everyone aboard, and only then', () => {
    const sim = resort();
    sim.harbour.hearts = { couple: 9, backpacker: 9 };
    month(sim);
    const boat = sim.boatOffers[1];
    const type = Object.keys(boat.cost)[0] as GuestType;
    const had = sim.harbour.hearts[type]!;
    expect(sim.bookBoat(boat.id).ok).toBe(true);
    expect(sim.harbour.hearts[type]).toBe(had - boat.cost[type]!);
    expect(sim.bookBoat('backpackers').ok).toBe(false); // one berth
    sim.startDay();
    let came = 0;
    sim.on((e) => e.type === 'ferryDocked' && e.boat && (came = e.guests));
    for (let i = 0; i < 50; i++) sim.step();
    expect(sim.onTheWay.find((r) => r.boat)?.types).toHaveLength(boatParties(boat));
    month(sim);
    expect(came).toBe(boatParties(boat));
    expect(sim.night!.boats![0].landed).toBe(true);
    sim.startDay();
    expect(sim.harbour.trips).toEqual([]);
  });

  it('a boat you can’t pay for stays away', () => {
    const sim = resort();
    month(sim);
    sim.harbour.hearts = {};
    expect(sim.bookBoat(sim.boatOffers[1].id)).toMatchObject({ ok: false, reason: 'Not enough hearts' });
    expect(sim.harbour.booked).toEqual([]);
  });

  it('bigger Welcome Centers greet more of them', () => {
    expect([1, 2, 3, 4, 5].map(berthsAt)).toEqual([1, 1, 1, 2, 3]);
  });

  it('keeping a promise pays once, in coins and hearts', () => {
    const sim = resort();
    sim.harbour.trips = [{ id: 'wedding', landed: true, kept: 0, paid: false }];
    const paid: number[] = [];
    sim.on((e) => e.type === 'promiseKept' && paid.push(e.coins));
    const rooms = roomsOf(sim);
    const money = sim.world.money;
    // Two to a building: each pair is next door to each other.
    for (let i = 0; i < 8; i++) {
      const g = waiting(sim, 'couple', 'wedding');
      expect(sim.checkIn(g.id, rooms[Math.floor(i / 2)].id).ok).toBe(true);
      expect(sim.harbour.trips[0].paid).toBe(i >= 5);
    }
    expect(paid).toEqual([boatDef('wedding')!.coins]);
    expect(sim.world.money).toBe(money + boatDef('wedding')!.coins!);
    expect(sim.harbour.hearts.couple).toBe(2);
  });
});

describe('neighbours', () => {
  it('feel the same whichever way round', () => {
    const types = Object.keys(GUEST_TYPES) as GuestType[];
    for (const a of types) for (const b of types) expect(getOn(a, b)).toBe(getOn(b, a));
  });

  it('change how well a room suits, by exactly what the preview says', () => {
    const sim = resort();
    const room = roomsOf(sim)[0];
    const fam = waiting(sim, 'family');
    const alone = sim.match(fam, room).score;
    const first = waiting(sim, 'family');
    sim.checkIn(first.id, room.id);
    const { score, notes } = sim.match(fam, room);
    expect(notes.some((n) => n.text === 'Another family next door')).toBe(true);
    expect(score).toBe(Math.min(100, alone + 8));
    const couple = waiting(sim, 'couple');
    expect(sim.match(couple, room).notes.some((n) => n.text === 'Clash with the family next door' && n.points < 0)).toBe(true);
    const before = first.satisfaction;
    expect(sim.checkIn(couple.id, room.id)).toMatchObject({ ok: true });
    expect(first.satisfaction).toBeLessThan(before);
    // Nobody is their own neighbour.
    expect(sim.neighboursOf(room, couple.id)).not.toContain(couple);
  });
});
