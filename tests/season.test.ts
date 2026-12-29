import { describe, expect, it } from 'vitest';
import { boatDef } from '../src/sim/boats';
import { buildStarter } from '../src/sim/harness';
import { islandLayout } from '../src/sim/islands';
import { MORE_XP, SEASON_MONTHS, drawGoals, goalProgress, monthsLeft, type SeasonGoal } from '../src/sim/season';
import { Sim, type Guest, type GuestType } from '../src/sim/sim';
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
function month(sim: Sim): void {
  for (let i = 0; !sim.night && i < 1e6; i++) sim.step();
}
function give(sim: Sim, goal: Partial<SeasonGoal>): void {
  sim.season.goal = null;
  sim.season.offers = [{ id: 'x', kind: 'hearts', icon: '♥', name: 'Test', ask: '', target: 2, more: 4, moreAsk: '', xp: 10, ...goal }];
  sim.season.offersOn = sim.day;
  expect(sim.chooseGoal(sim.season.offers[0].id).ok).toBe(true);
}
function waiting(sim: Sim, type: GuestType): Guest {
  (sim as unknown as { spawnGuest(t: GuestType): void }).spawnGuest(type);
  const g = sim.guests[sim.guests.length - 1];
  return Object.assign(g, { state: 'queued' as const, wishes: [], budget: 99, nightsLeft: 9 });
}
const hearts = (sim: Sim, n: number) => (sim as unknown as { addHearts(t: GuestType, n: number): void }).addHearts('couple', n);

describe('a season', () => {
  it('lasts three months, then waits for the next goal', () => {
    const sim = resort();
    sim.firstSeason();
    for (let m = 1; m <= SEASON_MONTHS; m++) {
      expect(monthsLeft(sim.season, sim.day)).toBe(SEASON_MONTHS - m + 1);
      month(sim);
      expect(sim.seasonOver).toBe(m === SEASON_MONTHS);
      if (m < SEASON_MONTHS) sim.startDay();
    }
    const next = sim.seasonOffers[0];
    expect(sim.chooseGoal(next.id).ok).toBe(true);
    expect(sim.season).toMatchObject({ number: 2, start: SEASON_MONTHS + 1, stars: 0 });
    expect(sim.season.goal!.id).toBe(next.id);
    expect(sim.season.past).toHaveLength(1);
    expect(sim.seasonOver).toBe(false);
  });

  it('can’t change its goal halfway', () => {
    const sim = resort();
    sim.firstSeason();
    month(sim);
    expect(sim.chooseGoal(sim.seasonOffers[0].id).ok).toBe(false);
  });

  it('pays each star once', () => {
    const sim = resort();
    const won: Array<[number, number]> = [];
    sim.on((e) => e.type === 'seasonGoal' && won.push([e.stars, e.xp]));
    give(sim, { target: 2, more: 4 });
    hearts(sim, 1);
    expect(won).toEqual([]);
    hearts(sim, 1);
    hearts(sim, 1);
    expect(won).toEqual([[1, 10]]);
    hearts(sim, 5);
    hearts(sim, 5);
    expect(won).toEqual([[1, 10], [2, MORE_XP]]);
  });

  it('counts nothing from the season before', () => {
    const sim = resort();
    give(sim, { target: 5 });
    hearts(sim, 4);
    sim.world.day = SEASON_MONTHS;
    month(sim);
    give(sim, { target: 5 });
    expect(goalProgress(sim.season, sim)).toBe(0);
  });

  it('survives a save, and older saves are asked for a goal at the end of the month', () => {
    const sim = resort();
    give(sim, { target: 5 });
    hearts(sim, 2);
    const snap = JSON.parse(JSON.stringify(sim.snapshot()));
    const copy = new Sim(sim.world);
    copy.hosting = true;
    copy.restore(snap);
    expect(copy.season).toEqual(sim.season);
    delete snap.season;
    copy.restore(snap);
    expect(copy.season.goal).toBeNull();
    expect(copy.seasonOver).toBe(false);
    copy.pauseAtNight = true;
    month(copy);
    expect(copy.seasonOffers.length).toBe(3);
    expect(copy.chooseGoal(copy.seasonOffers[1].id).ok).toBe(true);
    expect(copy.season.start).toBe(copy.day + 1);
  });

  it('ends by itself when nobody chooses, and the resort goes on', () => {
    const sim = resort();
    sim.firstSeason();
    sim.pauseAtNight = false;
    for (let i = 0; sim.day < 5 && i < 1e6; i++) sim.step();
    expect(sim.season.goal).toBeNull();
    expect(sim.season.past).toHaveLength(1);
  });
});

describe('the goals on offer', () => {
  it('are three different ones, and stay the same until you choose', () => {
    const sim = resort();
    const first = sim.seasonOffers;
    expect(new Set(first.map((g) => g.id)).size).toBe(3);
    expect(sim.seasonOffers).toBe(first);
    for (let dice = 1; dice < 80; dice++) {
      sim.season.dice = dice * 7919;
      const g = drawGoals(sim, sim.season);
      expect(g.length).toBe(3);
      expect(new Set(g.map((x) => x.id)).size).toBe(3);
      for (const x of g) {
        expect(x.more, x.id).toBeGreaterThan(x.target);
        if (x.kind === 'rating' || x.kind === 'category') expect(x.more).toBeLessThanOrEqual(5);
      }
    }
  });

  it('bring a missed one back, but not one you reached', () => {
    const sim = resort();
    give(sim, { ...drawGoals(sim, sim.season).find((g) => g.kind !== 'boat')! });
    const id = sim.season.goal!.id;
    sim.season.stars = 0;
    expect(drawGoals(sim, sim.season).find((g) => g.id === id)).toMatchObject({ again: true });
    sim.season.stars = 1;
    for (let i = 1; i < 40; i++) {
      sim.season.dice = i * 31;
      expect(drawGoals(sim, sim.season).some((g) => g.id === id)).toBe(false);
    }
  });

  it('never ask for a building you can’t have', () => {
    const w = World.onIsland(islandLayout('coconutKey'), 9000);
    w.placeWelcomeCenter();
    const sim = new Sim(w);
    sim.hosting = true;
    sim.progression = true;
    sim.startScenario('openForBusiness');
    for (let i = 1; i < 60; i++) {
      sim.season.dice = i * 101;
      for (const g of drawGoals(sim, sim.season)) if (g.building) expect(sim.isUnlocked(g.building), g.building).toBe(true);
    }
    // The season's goal takes the place of the small monthly ones.
    expect(sim.campaign!.state.objectives).toEqual([]);
  });

  it('put the goal’s own boat among the three', () => {
    const sim = resort();
    month(sim);
    give(sim, { id: 'boat:wedding', kind: 'boat', boat: 'wedding', target: 1, more: 2 });
    expect(sim.boatOffers.map((b) => b.id)).toContain('wedding');
    sim.startDay();
    month(sim);
    expect(sim.boatOffers.map((b) => b.id)).toContain('wedding');
    expect(sim.boatOffers).toHaveLength(3);
    sim.season.tally.kept.push('wedding');
    expect(goalProgress(sim.season, sim)).toBe(1);
    sim.season.tally.kept.push('hoppers');
    expect(goalProgress(sim.season, sim)).toBe(2);
    expect(boatDef('wedding')).toBeDefined();
  });

  it('a corner counts guests of a kind next door to one another', () => {
    const sim = resort();
    give(sim, { kind: 'street', guest: 'family', target: 2, more: 3 });
    const rooms = sim.world.buildings.filter((b) => sim.isRoom(b));
    sim.checkIn(waiting(sim, 'family').id, rooms[0].id);
    expect(goalProgress(sim.season, sim)).toBe(1);
    sim.checkIn(waiting(sim, 'family').id, rooms[0].id);
    expect(goalProgress(sim.season, sim)).toBe(2);
    expect(sim.season.stars).toBe(1);
  });
});
