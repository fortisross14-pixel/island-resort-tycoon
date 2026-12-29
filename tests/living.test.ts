import { describe, expect, it } from 'vitest';
import { World } from '../src/sim/world';
import { Sim, TICK } from '../src/sim/sim';
import { islandLayout } from '../src/sim/islands';
import { spellOf, skyAt, skyPull } from '../src/sim/weather';
import { ISLAND_EVENTS } from '../src/sim/islandEvents';
import { COMBOS, spotOf } from '../src/sim/spots';
import { MODULES } from '../src/sim/modules';
import { NODES } from '../src/sim/research';
import { BUILDINGS } from '../src/sim/buildings';

/** A resort on a real island: a drawn path inland, rooms, food and a pool beside it. */
function resort(money = 200000) {
  const w = World.onIsland(islandLayout('twinPalms'), money);
  const sim = new Sim(w);
  sim.living = true;
  sim.autoCheckIn = true;
  const d = { x: w.dock.x + 0.5, y: w.dock.y + 0.5 };
  expect(w.drawPath([d, { x: d.x, y: d.y - 18 }]).ok).toBe(true);
  const put = (kind: Parameters<World['placeFree']>[0], dx: number, dy: number, a: number) => {
    const r = w.placeFree(kind, d.x + dx, d.y + dy, a);
    expect(r, `${kind}: ${r.ok ? '' : r.reason}`).toMatchObject({ ok: true });
    return r.building!;
  };
  const rooms = [put('basicRooms', 1.6, -8, -Math.PI / 2), put('basicRooms', 1.6, -11, -Math.PI / 2), put('basicRooms', -1.6, -11, Math.PI / 2)];
  const snack = put('snackBar', 1.1, -5.5, -Math.PI / 2);
  const pool = put('pool', -2.4, -6.5, Math.PI / 2);
  return { w, sim, d, put, rooms, snack, pool };
}
const months = (sim: Sim, n: number) => {
  for (let i = 0; i < (n * 200) / TICK; i++) sim.step();
};

describe('weather', () => {
  it('is the same every time for a resort, fine at first, and only storms in the wet season', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 40; seed++)
      for (let m = 1; m <= 36; m++) {
        const s = spellOf(seed, m);
        expect(spellOf(seed, m)).toEqual(s);
        seen.add(s.sky);
        if (m <= 2) expect(s.sky).toBe('sun');
        const month = (m - 1) % 12;
        if (s.sky === 'storm') expect(month >= 5 && month <= 10).toBe(true);
        if (s.sky === 'rain') {
          expect(skyAt(s, s.from)).toBe('rain');
          expect(skyAt(s, s.from - 30)).toBe('cloud');
          expect(skyAt(s, s.to + 60)).toBe('sun');
        }
      }
    expect([...seen].sort()).toEqual(['cloud', 'heat', 'rain', 'storm', 'sun']);
  });

  it('sends guests indoors in the rain and to the pool in the heat', () => {
    expect(skyPull('rain', 'pool')).toBeLessThan(1);
    expect(skyPull('rain', 'spa')).toBeGreaterThan(1);
    expect(skyPull('heat', 'pool')).toBeGreaterThan(1);
    expect(skyPull('storm', 'beach')).toBeLessThan(skyPull('rain', 'beach'));
  });

  it('storms wear buildings down unless there are shutters', () => {
    for (const shutters of [false, true]) {
      const { w, sim } = resort();
      sim.progression = true;
      if (shutters) sim.research.done.add('stormShutters');
      let seed = 1;
      while (spellOf(seed, 9).sky !== 'storm') seed++;
      sim.startLife(seed);
      w.day = 9;
      let hit = 0;
      sim.on((e) => e.type === 'stormDamage' && (hit = e.buildings));
      months(sim, 1.01);
      expect(hit > 0).toBe(!shutters);
    }
  });
});

describe('good spots', () => {
  it('rewards views and quiet, and minds noise', () => {
    const { w, sim, d, rooms } = resort();
    const by = spotOf(w, sim.appeal, 'basicRooms', { x: d.x + 2, y: d.y - 2, w: 2, h: 2, a: 0 });
    expect(by.notes.map((n) => n.text)).toContain('Sea view');
    // The pool isn't noisy; a stage beside the snack bar is.
    expect(sim.spot(rooms[0]).notes.map((n) => n.text)).not.toContain('Private garden');
    expect(w.addModule(rooms[0].id, 'garden').ok).toBe(true);
    expect(sim.spot(rooms[0]).notes.map((n) => n.text)).toContain('Private garden');
  });

  it('finds combos between neighbours and pays for them', () => {
    const { w, sim, snack, pool, d } = resort();
    expect(sim.spot(pool).notes).toContainEqual({ ok: true, text: 'Swim and a bite' });
    expect(sim.spot(snack).stars).toBeGreaterThan(0);
    const far = spotOf(w, sim.appeal, 'snackBar', { x: d.x, y: d.y - 25, w: 1, h: 1, a: 0 });
    expect(far.notes.map((n) => n.text)).not.toContain('Swim and a bite');
  });

  it('only pairs buildings that exist', () => {
    for (const c of COMBOS) for (const k of [c.a, c.b]) expect(BUILDINGS[k], c.name).toBeDefined();
  });

  it('a starred room earns more, but never more than the guest can pay', () => {
    const { sim, rooms } = resort();
    const b = rooms[0];
    const stars = sim.spot(b).stars;
    expect(sim.nightRate(b)).toBe(Math.round(sim.roomRate(b) * (1 + stars * 0.1)));
    sim.living = false;
    expect(sim.nightRate(b)).toBe(sim.roomRate(b));
  });
});

describe('modules at work', () => {
  it('change seats, fun, prices and upkeep', () => {
    const { w, sim, snack, pool, rooms } = resort();
    sim.progression = true;
    const before = { seats: sim.venueDef(snack)!.capacity, fun: sim.venueDef(pool)!.gain, up: sim.upkeepOf(rooms[0]) };
    expect(w.addModule(snack.id, 'terrace').ok).toBe(true);
    expect(sim.venueDef(snack)!.capacity).toBe(before.seats + 6);
    expect(w.addModule(pool.id, 'waterSlide').ok).toBe(true);
    expect(sim.venueDef(pool)!.gain).toBe(before.fun + 25);
    expect(w.addModule(rooms[0].id, 'balconies').ok).toBe(true);
    expect(sim.upkeepOf(rooms[0])).toBe(before.up + MODULES.balconies.upkeep);
    expect(w.addModule(rooms[0].id, 'solar').ok).toBe(true);
    expect(sim.upkeepOf(rooms[0])).toBeLessThan(before.up + MODULES.balconies.upkeep);
  });

  it('a swim-up bar makes the free pool earn', () => {
    const { w, sim, pool } = resort();
    expect(w.addModule(pool.id, 'swimBar').ok).toBe(true);
    let earned = 0;
    sim.on((e) => e.type === 'purchase' && e.buildingId === pool.id && (earned += e.amount));
    months(sim, 1.5);
    expect(earned).toBeGreaterThan(0);
  });
});

describe('island events', () => {
  it('come up now and then, and every answer works', () => {
    const { sim, w } = resort();
    sim.startLife(7);
    const seen: string[] = [];
    let n = 0;
    sim.on((e) => {
      if (e.type !== 'islandEvent') return;
      seen.push(e.event.id);
      expect(sim.event?.id).toBe(e.event.id);
      const r = sim.answerEvent(n++ % e.event.choices.length);
      expect(r.ok).toBe(true);
      expect(sim.event).toBeNull();
    });
    months(sim, 14);
    expect(seen.length).toBeGreaterThanOrEqual(3);
    expect(new Set(seen).size).toBe(seen.length);
    expect(Number.isFinite(w.money)).toBe(true);
  });

  it('always leave a free way out, last in the list', () => {
    for (const e of ISLAND_EVENTS) {
      expect(e.choices.length).toBeGreaterThanOrEqual(2);
      expect(e.choices[e.choices.length - 1].cost, e.id).toBeUndefined();
    }
  });

  it('survive a save in the middle', () => {
    const { sim, w } = resort();
    sim.startLife(7);
    let guard = 0;
    while (!sim.event && guard++ < 14 * 4000) sim.step();
    expect(sim.event).not.toBeNull();
    const copy = new Sim(World.fromSnapshot(JSON.parse(JSON.stringify(w.snapshot()))));
    copy.living = true;
    copy.restore(JSON.parse(JSON.stringify(sim.snapshot())));
    expect(copy.event?.id).toBe(sim.event!.id);
    expect(copy.weather(9)).toEqual(sim.weather(9));
  });
});

describe('research upgrades', () => {
  it('grow from topics that exist, and never in a circle', () => {
    for (const n of NODES)
      for (const id of n.needs ?? []) {
        const need = NODES.find((x) => x.id === id);
        expect(need, `${n.id} needs ${id}`).toBeDefined();
        const above = new Set<string>();
        const climb = (at: string) => {
          if (above.has(at)) return;
          above.add(at);
          for (const up of NODES.find((x) => x.id === at)!.needs ?? []) climb(up);
        };
        climb(id);
        expect(above.has(n.id), n.id).toBe(false);
      }
    for (const m of Object.values(MODULES)) if (m.topic) expect(NODES.some((n) => n.id === m.topic), m.kind).toBe(true);
  });

  it('take effect once researched', () => {
    const { sim } = resort();
    sim.progression = true;
    expect(sim.upgraded('brochures')).toBe(false);
    sim.research.done.add('brochures');
    expect(sim.upgraded('brochures')).toBe(true);
    sim.research.points = 500;
    expect(sim.researchTopic('rooftops')).toMatchObject({ ok: false });
  });
});
