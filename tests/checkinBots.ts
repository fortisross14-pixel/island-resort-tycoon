import { CheckIn, KINDS, ROOMS, type CParty, type Tally } from '../src/sim/checkin';

/** Simple players for the check-in challenge: does thinking pay? Each places at most one party every `think` seconds. */
type Pick = (g: CheckIn) => { party: CParty; room: number } | null;

function play(pick: Pick) {
  return (seed: number, think = 3): Tally => {
    const g = new CheckIn(seed);
    let next = think;
    while (!g.over) {
      g.step(0.25);
      if (g.time < next || !g.pier.length) continue;
      const m = pick(g);
      if (m) g.place(m.party.id, m.room);
      next = g.time + (m ? think : 0.5);
    }
    return g.tally;
  };
}

const free = (g: CheckIn) => ROOMS.filter((r) => !g.rooms[r.id]);
function best(g: CheckIn, parties: CParty[], value: (p: CParty, room: number) => number) {
  let top: { party: CParty; room: number; v: number } | null = null;
  for (const party of parties) for (const r of free(g)) {
    const v = value(party, r.id);
    if (!top || v > top.v) top = { party, room: r.id, v };
  }
  return top;
}
/** Hearts from the room alone, without the neighbours. */
const roomOnly = (g: CheckIn, p: CParty, room: number) => g.look(p.type, room)!.notes.filter((n) => n.room === undefined).reduce((s, n) => s + n.hearts, 0);

let dice = 1;
export const bots = {
  /** First in line, any free room. */
  random: play((g) => {
    const f = free(g);
    dice = (dice * 48271) % 2147483647;
    return f.length ? { party: g.pier[0], room: f[dice % f.length].id } : null;
  }),
  /** First in line, best room, never looks next door. */
  roomOnly: play((g) => best(g, g.pier.slice(0, 1), (p, r) => roomOnly(g, p, r))),
  /** First in line, best placement right now. */
  greedy: play((g) => best(g, g.pier.slice(0, 1), (p, r) => g.look(p.type, r)!.total)),
  /** Looks at everyone waiting and coming: keeps rooms for those who need them, and waits for a better moment. */
  planner: play((g) => {
    const soon = [...g.pier, ...g.coming];
    const m = best(g, g.pier, (p, r) => {
      const room = ROOMS[r];
      const now = g.look(p.type, r)!.total;
      // What someone else soon would lose if this room were gone.
      const wasted = Math.max(0, ...soon.filter((x) => x !== p).map((x) => roomOnly(g, x, r) - roomOnly(g, p, r))) * 0.5;
      const spare = (room.tier - KINDS[p.type].tier) * 0.7;
      const lonely = KINDS[p.type].mood === 'private' ? 2 : 0;
      return now - wasted - Math.max(0, spare) + (p.patience < 8 ? 3 : 0) + lonely;
    });
    return m && (m.v >= 2 || g.pier.length >= 4 || m.party.patience < 7) ? m : null;
  }),
};
