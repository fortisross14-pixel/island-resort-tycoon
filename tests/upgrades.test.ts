import { describe, expect, it } from 'vitest';
import { drawOffers, freshHarbour } from '../src/sim/boats';
import { BUILDINGS, BUILDING_KINDS } from '../src/sim/buildings';
import { designProblem, furnishDesign, resizeDesign, sameLayout, startingDesigns } from '../src/sim/designs';
import { buildStarter } from '../src/sim/harness';
import { islandLayout } from '../src/sim/islands';
import { Profile } from '../src/sim/profile';
import { NODES } from '../src/sim/research';
import { LOYAL_PARTIES, Sim, type GuestType } from '../src/sim/sim';
import { UPGRADES, UPGRADE_SLOTS, isUpgrade, suggestPicks, tidyPicks } from '../src/sim/upgrades';
import { World } from '../src/sim/world';

function resort(brought: string[] | null = []): Sim {
  const w = World.newGame();
  w.money = 50000;
  buildStarter(w);
  const sim = new Sim(w);
  sim.living = sim.hosting = sim.progression = true;
  for (const u of UPGRADES) sim.research.done.add(u.id);
  sim.brought = brought;
  return sim;
}

describe('upgrades', () => {
  it('are research topics that unlock nothing to build', () => {
    for (const u of UPGRADES) expect(NODES.find((n) => n.id === u.id)?.unlocks, u.id).toEqual([]);
    // What fills the Main Building, and the small savings, work everywhere.
    for (const id of ['ensuite', 'rooftops', 'tallBuildings', 'lobbyBar', 'solarPower', 'suppliers', 'stormShutters']) expect(isUpgrade(id), id).toBe(false);
  });

  it('only work where you brought them; other research works everywhere', () => {
    const sim = resort(['golfCarts']);
    sim.research.done.add('stormShutters');
    expect(sim.upgraded('golfCarts')).toBe(true);
    expect(sim.upgraded('ecoResort')).toBe(false);
    expect(sim.upgraded('stormShutters')).toBe(true);
  });

  it('all work in a resort from before you had to choose', () => {
    const sim = resort(null);
    for (const u of UPGRADES) expect(sim.upgraded(u.id)).toBe(true);
    expect(sim.canBring).toEqual([]);
    expect(sim.snapshot().upgrades).toBeUndefined();
  });

  it('fill empty places later, three at most, and never swap', () => {
    const sim = resort(['golfCarts']);
    expect(sim.bring('golfCarts').ok).toBe(false);
    sim.research.done.delete('stylists');
    expect(sim.bring('stylists').ok).toBe(false);
    expect(sim.bring('gardeners').ok).toBe(true);
    expect(sim.bring('loyalty').ok).toBe(true);
    expect(sim.canBring).toEqual([]);
    expect(sim.bring('ecoResort').ok).toBe(false);
    const copy = new Sim(sim.world);
    copy.restore(JSON.parse(JSON.stringify(sim.snapshot())));
    expect(copy.brought).toEqual(['golfCarts', 'gardeners', 'loyalty']);
  });

  it('are suggested from last time, or all of them while there are three or fewer', () => {
    const all = UPGRADES.map((u) => u.id);
    expect(suggestPicks([], (id) => all.indexOf(id) < 3)).toEqual(all.slice(0, 3));
    expect(suggestPicks(['loyalty', 'ecoResort'], () => true)).toEqual(['loyalty', 'ecoResort']);
    expect(tidyPicks(['loyalty', 'loyalty', 'pool', ...all], () => true)).toHaveLength(UPGRADE_SLOTS);
    const p = new Profile();
    expect(p.suggested()).toEqual([]);
    p.research.done.add('golfCarts');
    p.brought = ['golfCarts'];
    expect(new Profile(JSON.parse(JSON.stringify(p.data()))).suggested()).toEqual(['golfCarts']);
  });
});

describe('what they do', () => {
  it('Soundproof Rooms: clashing neighbours no longer count, friends still do', () => {
    const [plain, quiet] = [resort(), resort(['betterBeds'])];
    expect(plain.getOn('couple', 'party')).toBeLessThan(0);
    expect(quiet.getOn('couple', 'party')).toBe(0);
    expect(quiet.getOn('vip', 'vip')).toBe(0);
    expect(quiet.getOn('couple', 'couple')).toBe(plain.getOn('couple', 'couple'));
  });

  it('Golf Carts: nowhere is a long walk from the dock', () => {
    const far = (sim: Sim) => sim.wishMet({ ...sim.world.buildings.find((b) => sim.isRoom(b))!, x: 1, y: 1 }, 'shortWalk');
    expect(far(resort())).toBe(false);
    expect(far(resort(['golfCarts']))).toBe(true);
  });

  it('Travel Brochures: a fourth boat, never a double', () => {
    const h = freshHarbour(1, 5);
    for (let i = 0; i < 60; i++) {
      h.offers = drawOffers(h, 5, () => true, () => ((i * 37) % 60) / 60, i % 2 ? 'wedding' : undefined, true);
      expect(new Set(h.offers).size).toBe(4);
      if (i % 2) expect(h.offers).toContain('wedding');
    }
    expect(resort(['brochures']).boatOffers).toHaveLength(4);
    expect(resort().boatOffers).toHaveLength(3);
  });

  it('Loyalty Card: the kind you have most hearts with sends more, until you spend them', () => {
    const [plain, sim] = [resort(), resort(['loyalty'])];
    expect(sim.demand).toBe(plain.demand);
    sim.harbour.hearts = { couple: 3, family: 5 };
    expect(sim.favourite).toBe('family');
    expect(sim.demand).toBe(plain.demand + LOYAL_PARTIES);
    expect(sim.expected('family')).toBeGreaterThan(plain.expected('family') + 1.9);
    for (let i = 0; !sim.ferry.runs && i < 1e5; i++) sim.step();
    expect(sim.ferry.runs!.flatMap((r) => r.types ?? []).filter((t: GuestType) => t === 'family').length).toBeGreaterThanOrEqual(LOYAL_PARTIES);
    sim.harbour.hearts.family = 1;
    expect(sim.favourite).toBe('couple');
  });
});

describe('Chef School and Gardeners', () => {
  it('meals sell for more, and nothing else does', () => {
    const price = (sim: Sim, kind: string) => {
      const b = sim.world.buildings.find((x) => x.kind === kind)!;
      return (sim as unknown as { partyPrice(g: object, b: object, v: object): number }).partyPrice({ size: 2 }, b, { price: 2 });
    };
    expect(price(resort(['chefSchool']), 'snackBar')).toBeGreaterThan(price(resort(), 'snackBar'));
  });

  it('decoration stays like new', () => {
    const plant = (kit: string[]) => {
      const sim = resort(kit);
      const w = sim.world;
      w.gate = null;
      let b;
      for (const kind of BUILDING_KINDS.filter((k) => BUILDINGS[k].family === 'decor'))
        for (let x = 1; x < w.size - 1 && !b; x++) for (let y = 1; y < w.size - 1 && !b; y++) b = w.placeBuilding(kind, x, y, 0).building;
      for (let i = 0; i < 6; i++) (sim as unknown as { wearBuildings(): void }).wearBuildings();
      return w.building(b!.id)!.condition ?? 100;
    };
    expect(plant([])).toBeLessThan(100);
    expect(plant(['gardeners'])).toBe(100);
  });
});

describe('room designs that travel', () => {
  const big = () => ({ ...furnishDesign(resizeDesign({ ...startingDesigns()[0], id: undefined }, 4, 4), 4, () => true), name: 'Palace' });

  it('come to a new resort with their prices, as if new', () => {
    const w = World.newGame();
    w.ensureDesigns();
    const made = w.saveDesign(big()).design!;
    w.saveDesign({ ...resizeDesign(w.design(1)!, 3, 2) });
    w.setDesignPrice(made.id, 4);
    w.deleteDesign(4);
    const p = new Profile();
    p.designs = w.designs;
    const next = World.newGame();
    next.carryDesigns(new Profile(JSON.parse(JSON.stringify(p.data()))).designs);
    next.ensureDesigns();
    expect(next.designs.map((d) => d.name)).toEqual(w.designs.map((d) => d.name));
    expect(next.designs.every((d) => d.v === 1 && !designProblem(d))).toBe(true);
    expect(next.designs.find((d) => d.name === 'Palace')!.price).toBe(4);
    // A design made here gets an id of its own.
    const more = next.saveDesign({ ...big(), name: 'Another' }).design!;
    expect(new Set(next.designs.map((d) => d.id)).size).toBe(next.designs.length);
    expect(next.design(more.id)!.name).toBe('Another');
  });

  it('twelve of them get twelve ids', () => {
    const w = World.newGame();
    w.carryDesigns(Array.from({ length: 12 }, (_, i) => ({ ...startingDesigns()[0], id: 20 + i, name: `R${i}` })));
    expect(new Set(w.designs.map((d) => d.id)).size).toBe(12);
    const again = World.newGame();
    again.carryDesigns(w.designs);
    expect(new Set(again.designs.map((d) => d.id)).size).toBe(12);
  });

  it('leave an old resort’s rooms as they were, one version behind a design you changed', () => {
    const w = World.newGame();
    w.money = 50000;
    buildStarter(w);
    w.carryDesigns(startingDesigns().map((d) => (d.id === 1 ? { ...resizeDesign(d, 3, 2), v: 7 } : d)));
    w.ensureDesigns();
    const basic = w.buildings.find((b) => b.kind === 'basicRooms')!;
    expect(sameLayout(w.design(1)!, startingDesigns()[0])).toBe(false);
    expect(w.outdated(basic)).toBeGreaterThan(0);
  });

  it('wait for the research their furniture needs', () => {
    const w = World.onIsland(islandLayout('coconutKey'), 50000);
    w.placeWelcomeCenter();
    const sim = new Sim(w);
    sim.progression = true;
    // A small room with a jacuzzi, from the sandbox.
    const d = startingDesigns()[0];
    const spa = { ...d, id: 30, name: 'Splash', items: [d.items[0], { ...d.items[1], kind: 'jacuzzi' as const }] };
    w.carryDesigns([d, spa]);
    const splash = w.designs[1];
    expect(w.designGate(w.designs[0])).toEqual({ ok: true });
    expect(w.designGate(splash)).toEqual({ ok: false, reason: 'Research Jacuzzis first' });
    sim.research.done.add('jacuzzis');
    expect(w.designGate(splash)).toEqual({ ok: true });
  });
});
