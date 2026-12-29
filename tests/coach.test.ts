import { describe, expect, it } from 'vitest';
import { LESSONS, nextStep, type CoachState } from '../src/ui/coach';

const start: CoachState = {
  paths: 4, rooms: 0, hotel: 0, food: 0, fun: 0, decor: 0, arrivals: 0, checkIns: 0, night: false, nights: 0, topics: 0, prices: '', designs: 4, older: 0, hearts: 0, boats: 0,
  tab: 'none', view: 'plan', ratings: false, wants: false, goals: false, roomPanel: false, designer: false, edited: false, editor: false, hasResearch: true, hasGoals: true,
};
const steps = (id: string) => LESSONS.find((l) => l.id === id)!.steps;

describe('the guide', () => {
  it('ticks the first lesson off as you play, and waits for the report to close', () => {
    const l = steps('first');
    const at = (s: Partial<CoachState>, i = 0) => nextStep(l, i, { ...start, ...s }, start);
    expect(at({})).toBe(0);
    expect(at({ paths: 7 })).toBe(1);
    expect(at({ paths: 7, rooms: 1 })).toBe(2);
    expect(at({ rooms: 1, food: 1 }, 1)).toBe(3);
    expect(at({ arrivals: 1 }, 3)).toBe(4);
    expect(at({ checkIns: 1 }, 4)).toBe(5);
    expect(at({ nights: 1, night: true }, 5)).toBe(5);
    expect(at({ nights: 1 }, 5)).toBe(l.length);
  });

  it('leaves out what a resort does not have', () => {
    const l = steps('business');
    const sandbox = { ...start, hasResearch: false, hasGoals: false };
    const research = l.findIndex((x) => x.text === 'Open Research');
    expect(nextStep(l, research, sandbox, sandbox)).toBe(l.length);
    expect(nextStep(steps('happy'), 0, start, start)).toBe(2);
  });

  it('can always go on: every step ends by playing or with Got it, and says why', () => {
    for (const l of LESSONS)
      for (const s of l.steps) {
        expect(!!s.done || !!s.next, s.text).toBe(true);
        expect(s.text.length, s.text).toBeLessThanOrEqual(45);
        expect(s.why.length, s.why).toBeLessThanOrEqual(100);
      }
  });

  it('does not count what was there before the lesson', () => {
    const had = { ...start, decor: 9, fun: 2, rooms: 3 };
    const l = steps('happy');
    const at = l.findIndex((x) => x.text.startsWith('Place two decorations'));
    expect(nextStep(l, at, had, had)).toBe(at);
    expect(nextStep(l, at, { ...had, decor: 11 }, had)).toBe(at + 1);
  });

  it('the seasons lesson follows hearts and boats', () => {
    const l = steps('seasons');
    const at = (s: Partial<CoachState>, i = 0) => nextStep(l, i, { ...start, ...s }, start);
    expect(at({})).toBe(0);
    expect(at({ goals: true })).toBe(1);
    expect(at({ hearts: 1 }, 1)).toBe(2);
    expect(at({ boats: 1 }, 2)).toBe(3);
    // The sandbox lends every upgrade, so there's nothing to bring.
    expect(nextStep(l, l.length - 1, { ...start, hasResearch: false }, start)).toBe(l.length);
  });
});
