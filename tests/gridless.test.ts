import { describe, expect, it } from 'vitest';
import { corners, inRect, overlaps, rasterRect, toLocal, toMap } from '../src/sim/geometry';
import { PathGraph } from '../src/sim/pathGraph';
import { islandLayout } from '../src/sim/islands';
import { Sim } from '../src/sim/sim';
import { tidyStroke } from '../src/sim/strokes';
import { World } from '../src/sim/world';

const island = (money = 100_000) => new World(24, money);

/** A curved path from the dock into the island. */
function curve(w: World): void {
  const d = w.dock;
  const pts = [];
  for (let i = 0; i <= 40; i++) pts.push({ x: d.x + 0.5 + 4 * Math.sin((i / 40) * Math.PI), y: d.y + 0.5 - (i / 40) * 14 });
  const r = w.drawPath(pts);
  expect(r.ok).toBe(true);
}

describe('geometry', () => {
  it('turns between a rectangle’s frame and the map and back', () => {
    const r = { x: 3, y: 4, w: 2, h: 1, a: 0.7 };
    const p = toMap(r, 0.4, -0.3);
    const l = toLocal(r, p.x, p.y);
    expect(l.x).toBeCloseTo(0.4);
    expect(l.y).toBeCloseTo(-0.3);
    for (const c of corners(r)) expect(inRect(r, c.x, c.y, 1e-6)).toBe(true);
  });

  it('lets walls touch but not overlap, at any angle', () => {
    const a = { x: 5, y: 5, w: 2, h: 2, a: 0 };
    expect(overlaps(a, { ...a, x: 7 })).toBe(false);
    expect(overlaps(a, { ...a, x: 6.8 })).toBe(true);
    // Turned 45° its corner reaches out by √2.
    expect(overlaps(a, { ...a, x: 7.3, a: Math.PI / 4 })).toBe(true);
    expect(overlaps(a, { ...a, x: 7.5, a: Math.PI / 4 })).toBe(false);
  });

  it('always covers at least one tile', () => {
    expect(rasterRect({ x: 4, y: 4, w: 1, h: 1, a: Math.PI / 4 })).toHaveLength(1);
    expect(rasterRect({ x: 4, y: 4, w: 2, h: 2, a: 0 })).toHaveLength(4);
  });
});

describe('strokes', () => {
  it('straightens a shaky straight line and keeps a real curve', () => {
    const shaky = Array.from({ length: 30 }, (_, i) => ({ x: i * 0.3, y: Math.sin(i * 2) * 0.1 }));
    expect(tidyStroke(shaky)).toHaveLength(2);
    const bend = Array.from({ length: 30 }, (_, i) => ({ x: i * 0.3, y: Math.sin((i / 29) * Math.PI) * 3 }));
    const t = tidyStroke(bend);
    expect(t.length).toBeGreaterThan(10);
    expect(Math.max(...t.map((p) => p.y))).toBeGreaterThan(2.7);
  });
});

describe('free paths', () => {
  it('follow a curve, and guests can walk them back to the dock', () => {
    const w = island();
    curve(w);
    const nodes = w.pathTiles();
    expect(nodes.length).toBeGreaterThan(12);
    expect(w.reachableFromDock().size).toBe(nodes.length);
    expect(nodes.some((t) => Math.abs(w.nodePos(t).x - t.x - 0.5) > 0.1)).toBe(true);
    const g = new PathGraph(w);
    const far = nodes.reduce((a, b) => (b.y < a.y ? b : a));
    const route = g.route('dock', [w.dock], far)!;
    expect(route[route.length - 1]).toEqual(w.dock);
    let prev = far;
    for (const t of route) {
      expect(w.linked(prev.x, prev.y, t.x, t.y)).toBe(true);
      prev = t;
    }
    // A curve is longer than the crow flies, and not by much.
    const d = g.distance('dock', [w.dock], far);
    expect(d).toBeGreaterThan(14);
    expect(d).toBeLessThan(20);
  });

  it('must start from a path, and stop at the first thing in the way', () => {
    const w = island();
    expect(w.drawPath([{ x: 3, y: 3 }, { x: 6, y: 3 }])).toEqual({ ok: false, reason: 'Paths must lead back to the dock' });
    const d = w.dock;
    curve(w);
    const spot = w.pathTiles().reduce((a, b) => (b.y < a.y ? b : a));
    const n = w.nodePos(spot);
    const b = w.placeFree('basicRooms', n.x - 2, n.y - 0.5, 0);
    expect(b.ok).toBe(true);
    const plan = w.planPath([n, { x: n.x - 6, y: n.y - 0.5 }]);
    expect(plan.stopped).toBe('Blocked by a building');
    const off = w.planPath([{ x: d.x + 0.5, y: d.y + 0.5 }, { x: d.x + 0.5, y: d.y + 6 }]);
    expect(off.stopped).toBe('Outside the island');
  });

  it('joins a path it crosses', () => {
    const w = island();
    const d = { x: w.dock.x + 0.5, y: w.dock.y + 0.5 };
    w.drawPath([d, { x: d.x, y: d.y - 12 }]);
    w.drawPath([{ x: d.x, y: d.y - 4 }, { x: d.x + 5, y: d.y - 9 }]);
    // Back across the first path from the branch.
    const r = w.drawPath([{ x: d.x + 5, y: d.y - 9 }, { x: d.x - 6, y: d.y - 9.4 }]);
    expect(r.ok).toBe(true);
    const g = new PathGraph(w);
    const west = w.nearestNode(d.x - 6, d.y - 9.4, 1)!;
    // Straight down the first path, not back round the branch.
    expect(g.distance('dock', [w.dock], west)).toBeLessThan(18);
  });

  it('charges for new ground only', () => {
    const w = island();
    curve(w);
    const n = w.pathTiles().length;
    const before = w.money;
    const again = w.planPath(w.pathTiles().sort((a, b) => b.y - a.y).map((t) => w.nodePos(t)));
    expect(again.add).toHaveLength(0);
    expect(w.money).toBe(before);
    expect(w.pathTiles()).toHaveLength(n);
  });
});

describe('free buildings', () => {
  it('stand at any angle near a path, and not on it or on each other', () => {
    const w = island();
    curve(w);
    const p = w.nearestPath(w.dock.x + 4.5, w.dock.y - 6.5, 3)!;
    const far = w.canPlaceFree('basicRooms', p.x + 5, p.y, 0.4);
    expect(far).toEqual({ ok: false, reason: 'Must be near a path' });
    expect(w.canPlaceFree('basicRooms', p.x, p.y, 0.4)).toEqual({ ok: false, reason: 'Blocked by a path' });
    const a = w.placeFree('basicRooms', p.x + 1.7, p.y, 0.4);
    expect(a.ok).toBe(true);
    expect(w.canPlaceFree('snackBar', p.x + 1.9, p.y + 0.3, 0)).toEqual({ ok: false, reason: 'Blocked by a building' });
    expect(w.buildingAtPoint(p.x + 1.7, p.y)?.id).toBe(a.building!.id);
    expect(w.accessOf(a.building!).length).toBeGreaterThan(0);
  });

  it('survive a save, along with the paths', () => {
    const w = island();
    curve(w);
    const p = w.nearestPath(w.dock.x + 4.5, w.dock.y - 6.5, 3)!;
    w.placeFree('basicRooms', p.x + 1.7, p.y, 0.4);
    const back = World.fromSnapshot(JSON.parse(JSON.stringify(w.snapshot())));
    expect(back.snapshot()).toEqual(w.snapshot());
    for (const t of w.pathTiles()) {
      expect(back.nodePos(t)).toEqual(w.nodePos(t));
      expect(back.linkBits(t.x, t.y)).toBe(w.linkBits(t.x, t.y));
    }
  });

  it('keep the path they need', () => {
    const w = island();
    const d = { x: w.dock.x + 0.5, y: w.dock.y + 0.5 };
    w.drawPath([d, { x: d.x, y: d.y - 3 }]);
    w.placeFree('snackBar', d.x, d.y - 5, 0);
    expect(w.canRemovePath(w.dock.x, w.dock.y - 3)).toEqual({ ok: false, reason: 'Snack Bar would lose its path' });
  });

  it('can be moved, and take their modules along', () => {
    const w = island();
    curve(w);
    const p = w.nearestPath(w.dock.x + 4.5, w.dock.y - 6.5, 3)!;
    const b = w.placeFree('snackBar', p.x + 1.6, p.y, 0).building!;
    expect(w.addModule(b.id, 'terrace').ok).toBe(true);
    expect(w.addModule(b.id, 'terrace')).toEqual({ ok: false, reason: 'It already has one' });
    expect(w.canAddModule(b.id, 'waterSlide')).toEqual({ ok: false, reason: 'Doesn’t fit this building' });
    const r = w.rectsOf(b)[1];
    expect(w.buildingAtPoint(r.x, r.y)?.id).toBe(b.id);
    expect(w.canPlaceFree('flowerBed', r.x, r.y, 0)).toEqual({ ok: false, reason: 'Blocked by a building' });
    expect(w.moveFree(b.id, p.x + 1.8, p.y - 1, 0.3).ok).toBe(true);
    expect(w.canPlaceFree('flowerBed', r.x + 0.6, r.y + 2.2, 0).ok).toBe(true);
    const before = w.money;
    expect(w.removeModule(b.id, 'terrace').ok).toBe(true);
    expect(w.money).toBeGreaterThan(before);
  });

  it('take guests in and send them home over curved paths', () => {
    const w = island();
    curve(w);
    const p = w.nearestPath(w.dock.x + 4.5, w.dock.y - 6.5, 3)!;
    w.placeFree('basicRooms', p.x + 1.8, p.y, 0.4);
    w.placeFree('snackBar', p.x - 1.8, p.y, -0.3);
    const sim = new Sim(w);
    sim.autoCheckIn = true;
    let served = 0;
    for (let i = 0; i < 20 * 60 * 6; i++) {
      sim.step();
      if (sim.night) sim.startDay();
      served = Math.max(served, ...Object.values(sim.venues).map((v) => v.visitsToday));
      for (const g of sim.guests) expect(Number.isFinite(g.x) && Number.isFinite(g.z)).toBe(true);
    }
    expect(sim.reviews.length).toBeGreaterThan(0);
    expect(served).toBeGreaterThan(0);
  });
});

describe('paths bend around what is in the way', () => {
  it('a stroke straight through the Welcome Center goes round it', () => {
    for (const id of ['coconutKey', 'twinPalms', 'farSands', 'oldHarbour']) {
      const w = World.onIsland(islandLayout(id), 50000);
      const c = w.placeWelcomeCenter()!;
      const dock = { x: w.dock.x + 0.5, y: w.dock.y + 0.5 };
      const at = w.rectOf(c);
      // Out the other side of the building, as far again.
      const L = Math.hypot(at.x - dock.x, at.y - dock.y);
      const u = { x: (at.x - dock.x) / L, y: (at.y - dock.y) / L };
      let far = L + 3;
      const end = () => ({ x: dock.x + u.x * far, y: dock.y + u.y * far });
      while (far < L + 9 && !w.isLand(Math.floor(end().x), Math.floor(end().y))) far += 0.5;
      if (!w.isLand(Math.floor(end().x), Math.floor(end().y))) continue; // the sea is behind it
      expect(w.planPath([dock, end()]).stopped, id).toBe('Blocked by a building');
      const r = w.drawPath(w.bendAround([dock, end()]));
      expect(r.ok && r.plan!.stopped, id).toBeNull();
      const last = r.plan!.line[r.plan!.line.length - 1];
      expect(Math.hypot(last.x - end().x, last.y - end().y)).toBeLessThan(1.2);
    }
  });

  it('leaves clear strokes alone, and strokes that end inside a building', () => {
    const w = World.onIsland(islandLayout('twinPalms'), 50000);
    const c = w.placeWelcomeCenter()!;
    const dock = { x: w.dock.x + 0.5, y: w.dock.y + 0.5 };
    const clear = [dock, { x: dock.x, y: dock.y - 6 }];
    expect(w.bendAround(clear)).toBe(clear);
    const into = [dock, { x: w.rectOf(c).x, y: w.rectOf(c).y }];
    expect(w.bendAround(into)).toBe(into);
  });
});
