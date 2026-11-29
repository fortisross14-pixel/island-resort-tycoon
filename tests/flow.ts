import { FERRY_ARRIVES, arrivalsForDay, type Sim } from '../src/sim/sim';

/**
 * Test helpers for the guest flow (Pass 8). The game brings a month's arrivals on several
 * ferry runs and guests stay 5–30 nights; tests about the queue, check-in or bedtime want the
 * older, simpler shapes back.
 */

/** This month's arrivals all come on the 08:00 ferry. */
export function oneFerry(sim: Sim, parties = Math.min(arrivalsForDay(sim.world.day, sim.rating), sim.welcomeCapacity)): void {
  sim.ferry.runMonth = sim.world.day;
  sim.ferry.runs = [{ at: FERRY_ARRIVES, parties }];
}

/** Guests stay to the end of the month (and beyond), so they're in bed at 21:00. */
export function longStays(sim: Sim): void {
  sim.on((e) => {
    if (e.type !== 'checkedIn') return;
    const g = sim.guest(e.guestId);
    if (g) g.nightsLeft = 90;
  });
}
