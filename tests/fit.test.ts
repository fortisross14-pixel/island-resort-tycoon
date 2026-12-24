import { describe, expect, it } from 'vitest';
import { TYPES, fitsOf, tipsFor, typeFit } from '../src/sim/fit';
import { MATCH_BASE } from '../src/sim/match';
import { ROOM_BASE_RATE } from '../src/sim/needs';
import { GUEST_TYPES, Sim } from '../src/sim/sim';
import { World } from '../src/sim/world';

/** Two kinds of rooms by one path, far from everything but each other. */
function resort() {
  const w = new World();
  w.money = 200000;
  const d = w.dock;
  for (let y = d.y - 1; y >= 0; y--) w.placePath(d.x, y);
  const basic = w.placeBuilding('basicRooms', d.x + 1, d.y - 3, 0).building!;
  const standard = w.placeBuilding('standardRooms', d.x + 1, d.y - 6, 0).building!;
  return { w, d, basic, standard, sim: new Sim(w) };
}

describe('why a room fits', () => {
  it('every score is the sum of the points it shows', () => {
    const { w, sim, basic, standard } = resort();
    w.addModule(standard.id, 'balconies');
    for (let i = 0; i < 4; i++) w.addFloor(basic.id, 6);
    for (const room of [basic, standard])
      for (const t of TYPES) {
        const g = GUEST_TYPES[t];
        const m = sim.match({ tier: g.tier, wishes: g.wishPool, budget: g.budget[0] }, room);
        const sum = m.notes.reduce((n, x) => n + x.points, MATCH_BASE);
        expect(m.score).toBe(Math.max(0, Math.min(100, sum)));
        for (const n of m.notes) expect(n.ok).toBe(n.points > 0);
      }
    expect(sim.match({ tier: 2, wishes: [] }, standard).notes.map((n) => n.text)).toContain('Balconies');
  });

  it('puts the guests a room is meant for first, and says why others are let down', () => {
    const { sim, basic, standard } = resort();
    expect(fitsOf(sim, basic)[0].type).toBe('backpacker');
    expect(GUEST_TYPES[fitsOf(sim, standard)[0].type].tier).toBe(2);
    const vip = typeFit(sim, basic, 'vip');
    expect(vip.verdict).toBe('poor');
    expect(vip.notes).toContainEqual({ ok: false, text: 'Hoped for a nicer room', points: -36 });
  });

  it('its tips raise the fit by following them', () => {
    const { w, d, sim, standard } = resort();
    const pool = (s: Sim) => tipsFor(s, standard, 9).find((t) => t.text === 'Build a Pool nearby');
    expect(pool(sim)?.who).toEqual(['couple', 'family']);
    expect(pool(sim)?.points).toBe(25);
    const before = typeFit(sim, standard, 'couple').score;
    // Wherever it fits beside the path, next to these rooms.
    const spots = [-3, -4, -5].flatMap((x) => [-6, -7, -5].map((y) => [d.x + x, d.y + y]));
    expect(spots.some(([x, y]) => w.placeBuilding('pool', x, y, 0).ok)).toBe(true);
    const after = new Sim(w);
    expect(pool(after)).toBeUndefined();
    expect(typeFit(after, standard, 'couple').score).toBeGreaterThan(before);
  });

  it('warns when the price is too high for the guests it is meant for', () => {
    const { sim, standard } = resort();
    expect(tipsFor(sim, standard, 9).some((t) => t.text === 'Lower the price')).toBe(false);
    sim.setRoomRate(2, 4);
    expect(sim.roomRate(standard)).toBeGreaterThan(ROOM_BASE_RATE[2]);
    expect(tipsFor(sim, standard, 9).find((t) => t.text === 'Lower the price')?.who).toContain('family');
  });
});
