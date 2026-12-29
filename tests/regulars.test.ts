import { describe, expect, it } from 'vitest';
import { Bot, buildIslandStarter } from '../src/sim/harness';
import { islandLayout } from '../src/sim/islands';
import { Profile } from '../src/sim/profile';
import { FRIENDS, INVITE_XP, REGULARS_MAX, TIP, TRAIT_IDS, WRITER_REVIEWS, meetRegular, type Regular, type TraitId } from '../src/sim/regulars';
import { Sim, type Guest } from '../src/sim/sim';
import { World } from '../src/sim/world';

/** Guests you know by name (Pass 21). */

function resort(regulars: Regular[] = []): Sim {
  const w = World.onIsland(islandLayout('coconutKey'), 60000);
  w.placeWelcomeCenter();
  const sim = new Sim(w);
  sim.hosting = true;
  sim.pauseAtNight = true;
  sim.regulars = regulars;
  buildIslandStarter(w, new Bot(sim));
  return sim;
}
const rosa = (trait: TraitId, type: Regular['type'] = 'couple'): Regular => ({ id: 7, name: 'Rosa', type, trait, visits: 1, pleased: 0 });
const toNight = (sim: Sim) => {
  for (let i = 0; i < 4e5 && !sim.night; i++) sim.step();
};
/** Plays until the first queued guest who passes. */
const waitFor = (sim: Sim, ok: (g: Guest) => boolean): Guest => {
  for (let i = 0; i < 4e5; i++) {
    if (sim.night) sim.startDay();
    sim.step();
    const g = sim.queue.find(ok);
    if (g) return g;
  }
  throw new Error('nobody came');
};
const goodbye = (sim: Sim, g: Guest) => (sim as unknown as { checkOut(g: Guest, r: object): void }).checkOut(g, sim.world.building(g.roomId!)!);
const roomOf = (sim: Sim) => sim.world.buildings.find((b) => sim.isRoom(b))!;

describe('becoming a regular', () => {
  it('a delighted guest you placed well does, one a season', () => {
    const sim = resort();
    const met: string[] = [];
    sim.on((e) => e.type === 'newRegular' && met.push(e.regular.name));
    for (let i = 0; i < 2; i++) {
      const g = waitFor(sim, () => true);
      sim.checkIn(g.id, roomOf(sim).id);
      Object.assign(g, { byHand: true, satisfaction: 95 });
      goodbye(sim, g);
      if (sim.day > 3) break;
    }
    expect(met).toHaveLength(1);
    expect(sim.regulars[0]).toMatchObject({ visits: 1, pleased: 0 });
  });

  it('not when the desk placed them, or they weren’t delighted', () => {
    for (const change of [{ byHand: false, satisfaction: 95 }, { byHand: true, satisfaction: 70 }]) {
      const sim = resort();
      const g = waitFor(sim, () => true);
      sim.checkIn(g.id, roomOf(sim).id);
      Object.assign(g, change);
      goodbye(sim, g);
      expect(sim.regulars).toHaveLength(0);
    }
  });

  it('names and traits don’t repeat until they must', () => {
    const known: Regular[] = [];
    let n = 0;
    while (known.length < REGULARS_MAX) known.push(meetRegular(known, 'family', () => (n = (n * 7 + 0.37) % 1)));
    expect(new Set(known.map((r) => r.name)).size).toBe(REGULARS_MAX);
    expect(new Set(known.slice(0, TRAIT_IDS.length).map((r) => r.trait)).size).toBe(TRAIT_IDS.length);
    expect(new Set(known.map((r) => r.id)).size).toBe(REGULARS_MAX);
  });
});

describe('inviting', () => {
  it('the one who wrote comes for nothing, others cost experience, one a month', () => {
    const sim = resort([rosa('foodie'), { ...rosa('writer'), id: 8, name: 'Kofi' }]);
    toNight(sim);
    const wrote = sim.letter!;
    const other = sim.regulars.find((r) => r !== wrote)!;
    sim.research.points = INVITE_XP - 1;
    expect(sim.invite(other.id).ok).toBe(false);
    sim.research.points = INVITE_XP;
    expect(sim.invite(wrote.id).ok).toBe(true);
    expect(sim.research.points).toBe(INVITE_XP);
    expect(sim.invite(other.id).ok).toBe(false);
    sim.startDay();
    toNight(sim);
    expect(sim.letter).toBeUndefined();
    expect(sim.invite(other.id).ok).toBe(true);
    expect(sim.research.points).toBe(0);
  });

  it('they come off the first ferry, through a save too', () => {
    const sim = resort([rosa('foodie')]);
    toNight(sim);
    sim.invite(7);
    const saved = JSON.parse(JSON.stringify(sim.snapshot()));
    const again = new Sim(World.fromSnapshot(sim.world.snapshot()));
    again.hosting = true;
    again.pauseAtNight = true;
    again.regulars = sim.regulars;
    again.restore(saved);
    again.startDay();
    const g = waitFor(again, (x) => !!x.regular);
    expect(again.day).toBe(2);
    expect(again.regularOf(g)?.name).toBe('Rosa');
    expect(g.type).toBe('couple');
    expect(again.regularHere(7)).toBe(true);
  });
});

/** Rosa comes, is placed, and goes home. */
function visit(trait: TraitId, asked: boolean, mood = 90) {
  const sim = resort([rosa(trait)]);
  toNight(sim);
  sim.invite(7);
  sim.startDay();
  const g = waitFor(sim, (x) => !!x.regular);
  sim.checkIn(g.id, roomOf(sim).id);
  Object.assign(g, { asked, satisfaction: mood });
  const before = { money: sim.world.money, hearts: sim.harbour.hearts.couple ?? 0, reviews: sim.reviews.length };
  goodbye(sim, g);
  return { sim, before };
}

describe('what they give', () => {
  it('a tip, hearts, a free boat, or friends', () => {
    const tip = visit('spender', true);
    expect(tip.sim.world.money - tip.before.money).toBe(TIP);
    const food = visit('foodie', true);
    expect(food.sim.harbour.hearts.couple ?? 0).toBeGreaterThanOrEqual(food.before.hearts + 3);
    const { sim } = visit('captain', true);
    sim.harbour.hearts = {};
    toNight(sim);
    const dear = sim.boatOffers.find((b) => Object.keys(b.cost).length)!;
    expect(sim.bookBoat(dear.id).ok).toBe(true);
    expect(sim.harbour.pass).toBeFalsy();
    const pals = visit('friends', true).sim;
    toNight(pals);
    pals.startDay();
    pals.step();
    const types = pals.onTheWay[0]?.types ?? pals.ferry.aboard ?? [];
    expect(types.slice(0, FRIENDS)).toEqual(Array(FRIENDS).fill('couple'));
  });

  it('nothing if they didn’t get what they asked for, or left unhappy', () => {
    for (const { sim, before } of [visit('spender', false), visit('spender', true, 40)]) {
      expect(sim.world.money).toBe(before.money);
      expect(sim.regulars[0]).toMatchObject({ visits: 2, pleased: 0 });
    }
  });

  it('a travel writer’s review counts five times, but shows once', () => {
    const { sim, before } = visit('writer', true);
    expect(sim.reviews.length - before.reviews).toBe(WRITER_REVIEWS);
    toNight(sim);
    expect(sim.night!.reviews.filter((r) => r.by === 'Rosa')).toHaveLength(1);
  });
});

it('they belong to the player: kept with the profile, and old profiles have none', () => {
  const p = new Profile();
  p.regulars.push(rosa('captain'));
  expect(new Profile(JSON.parse(JSON.stringify(p.data()))).regulars).toEqual([rosa('captain')]);
  const { regulars: _, ...old } = p.data();
  expect(new Profile(old).regulars).toEqual([]);
});
