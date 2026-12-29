import { describe, expect, it } from 'vitest';
import { CheckIn, KINDS, LENGTH, LINKS, PIER, ROOMS, arrivals, neighbours, type CGuest } from '../src/sim/checkin';
import { bots } from './checkinBots';

const SEEDS = Array.from({ length: 30 }, (_, i) => i * 7919 + 1);
const mean = (f: (seed: number) => number) => SEEDS.reduce((s, x) => s + f(x), 0) / SEEDS.length;
/** A game with parties of your choice waiting. */
function waiting(...types: CGuest[]): CheckIn {
  const g = new CheckIn(1);
  g.pier = types.map((type, i) => ({ id: 900 + i, type, at: 0, stay: 50, patience: 30 }));
  return g;
}

describe('check-in challenge', () => {
  it('scores exactly what the preview shows, and counts the neighbours', () => {
    const g = waiting('family', 'family', 'couple');
    g.place(900, 2);
    const before = g.tally.hearts;
    const look = g.look('family', 1)!;
    expect(look.notes.find((n) => n.room === 2)?.hearts).toBe(3);
    g.place(901, 1);
    expect(g.tally.hearts).toBe(before + look.total);
    expect(g.look('couple', 0)!.notes.find((n) => n.room === 1)?.hearts).toBe(-3);
    expect(g.look('couple', 1)).toBeNull();
    expect(g.place(902, 1)).toBeNull();
  });

  it('gives a VIP what they want only with empty rooms next door', () => {
    const g = waiting('backpacker');
    expect(g.look('vip', 3)!.perfect).toBe(true);
    g.place(900, 2);
    expect(g.look('vip', 3)!.perfect).toBe(false);
    expect(g.look('vip', 3)!.total).toBeLessThan(g.look('vip', 8)!.total);
  });

  it('neighbours feel the same whichever way round', () => {
    const types = Object.keys(KINDS) as CGuest[];
    for (const a of types) for (const b of types) expect(neighbours(a, b).hearts).toBe(neighbours(b, a).hearts);
  });

  it('has a perfect room for every kind of guest, and neighbours who know about each other', () => {
    const g = new CheckIn(1);
    for (const t of Object.keys(KINDS) as CGuest[]) expect(ROOMS.some((r) => g.look(t, r.id)!.perfect), t).toBe(true);
    for (const [a, b] of LINKS) {
      expect(ROOMS[a].next).toContain(b);
      expect(ROOMS[b].next).toContain(a);
    }
  });

  it('brings the same boats for the same seed, a few at a time, and ends on time', () => {
    expect(arrivals(5)).toEqual(arrivals(5));
    expect(new Set(arrivals(5).map((p) => p.type)).size).toBe(6);
    const g = new CheckIn(5);
    let over = 0;
    g.onEvent = (e) => e.type === 'over' && over++;
    for (let i = 0; i < (LENGTH + 5) * 10; i++) {
      g.step(0.1);
      expect(g.pier.length).toBeLessThanOrEqual(PIER);
    }
    expect(over).toBe(1);
    // Nobody placed anyone: they all gave up.
    expect(g.tally.gaveUp).toBeGreaterThan(5);
    expect(g.tally.hearts).toBeLessThan(0);
  });

  it('rewards thinking: neighbours beat rooms alone, and planning beats grabbing', () => {
    const [random, room, greedy, planner] = [bots.random, bots.roomOnly, bots.greedy, bots.planner].map((b) => mean((s) => b(s, 4).hearts));
    expect(room).toBeGreaterThan(random * 1.3);
    expect(greedy).toBeGreaterThan(room * 1.15);
    expect(planner).toBeGreaterThan(greedy * 1.25);
  });
});
