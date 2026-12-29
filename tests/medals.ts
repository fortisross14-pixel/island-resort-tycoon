import { expect, it } from 'vitest';
import { MEDALS, type MedalTier } from '../src/sim/scenario';
import { playMission } from './keen';

/**
 * Every medal can be won (Pass 22). A mission is played by the keen player, on up to four different
 * runs of luck, until each medal asked for has been won once.
 */
export function winnable(id: string, all: boolean, tiers: MedalTier[]): void {
  it(`${id}: ${tiers.join(' and ')}, ${all ? 'coming back with research and three upgrades' : 'the first time'}`, () => {
    const left = new Set(tiers);
    const seen: string[] = [];
    for (let seed = 1; seed <= 4 && left.size; seed++) {
      const r = playMission(id, seed, all);
      const best = Math.max(-1, ...MEDALS.map((t, i) => (r.medals[t] ? i : -1)));
      // A better medal is worth at least as much as the ones below it.
      for (const t of tiers) if (MEDALS.indexOf(t) <= best) left.delete(t);
      seen.push(tiers.map((t) => `${t}: ${r.goals[t]}`).join(' | '));
    }
    expect([...left], seen.join('\n')).toEqual([]);
  }, 60000);
}
