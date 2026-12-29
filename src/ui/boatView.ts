import { HEARTS_MAX, MOOD_OF, MOOD_WORDS, THANKS, boatDef, boatParties, type BoatDef, type BoatTrip, type BoatWish } from '../sim/boats';
import { PLURAL, TYPES } from '../sim/fit';
import type { Wish } from '../sim/match';
import { regularsWay } from './regularView';
import { LOYAL_PARTIES, GUEST_TYPES, type GuestType, type Sim } from '../sim/sim';

/** The words and cards for hearts and special boats (Pass 18). */

export const GUEST_ICONS: Record<GuestType, string> = { backpacker: '🎒', couple: '💑', family: '👨‍👩‍👧', wellness: '🧘', party: '🎉', vip: '🎩', business: '💼' };
const NEAR: Partial<Record<Wish, string>> = { snacks: 'near a Snack Bar', quiet: 'in a quiet spot', pool: 'near a Pool', bar: 'near a Beach Bar', spa: 'near a Spa', conference: 'near the Conference Hall' };
const coin = '<span class="coin-icon"></span>';

const where = (w: BoatWish) => (w.kind === 'near' ? NEAR[w.wish]! : w.kind === 'together' ? 'next door to each other' : 'in a room that’s a great fit');
const count = (t: GuestType, n: number) => `${n} ${(n === 1 ? GUEST_TYPES[t].name : PLURAL[t]).replace(/^(?!VIP)./, (c) => c.toLowerCase())}`;
export const wishText = (w: BoatWish) => `${w.need} ${where(w)}`;

export const costHtml = (b: BoatDef, sim: Sim) => {
  const cost = Object.entries(b.cost) as Array<[GuestType, number]>;
  if (!cost.length) return '<span class="bt-cost free">Free</span>';
  if (sim.harbour.pass) return '<span class="bt-cost free">⚓ No hearts this time</span>';
  return cost
    .map(([t, n]) => {
      const have = sim.harbour.hearts[t] ?? 0;
      return `<span class="bt-cost ${have < n ? 'short' : ''}">${n} ♥ ${GUEST_TYPES[t].name.replace(' seeker', '').replace(' group', '')} <small>you have ${have}</small></span>`;
    })
    .join('');
};

/** The three boats to choose from, for the monthly report. */
export function boatCards(sim: Sim, chosen: string[]): string {
  const goal = sim.season.stars === 2 ? undefined : sim.season.goal?.boat;
  const berths = sim.berths;
  const cards = sim.boatOffers
    .map((b) => {
      const on = chosen.includes(b.id);
      const ok = sim.canAfford(b);
      return `<button class="bt ${on ? 'on' : ''}" data-boat="${b.id}" aria-pressed="${on}" ${ok ? '' : 'disabled'}>
        <span class="bt-icon" aria-hidden="true">${b.icon}</span><b>${b.name}</b>
        ${b.id === goal ? '<span class="sn-tag">Your goal</span>' : ''}
        <span class="bt-who">${b.guests.map(([t, n]) => count(t, n)).join(' and ')}</span>
        ${costHtml(b, sim)}
        ${b.wish ? `<span class="bt-wish"><b>They ask:</b> ${wishText(b.wish)}<small>${coin}${b.coins} and ${THANKS} ♥ if you do</small></span>` : '<span class="bt-wish">No special wishes</span>'}
      </button>`;
    })
    .join('');
  const rooms = sim.world.buildings.reduce((n, b) => n + (sim.isRoom(b) ? sim.capacity(b) : 0), 0);
  return `<h3>${berths > 1 ? `Choose up to ${berths} boats` : 'Choose a boat'} for next month</h3>
    <p class="bt-hint">It comes mid-month, on top of the ferry. You have ${rooms} room${rooms === 1 ? '' : 's'}.</p>
    <div class="bts">${cards}</div>
    <p class="bt-hint">♥ Place guests in a great room yourself. Each party that leaves happy gives you a heart.</p>`;
}

/** How this month's boats went. */
export function tripLines(trips: BoatTrip[] | undefined): string {
  return (trips ?? [])
    .map((t) => {
      const b = boatDef(t.id);
      if (!b?.wish) return '';
      return `<p class="moment ${t.paid ? 'good' : 'bad'}">${b.icon} ${b.name}: ${Math.min(t.kept, b.wish.need)} of ${wishText(b.wish)} ${t.paid ? '✓' : '✗'}</p>`;
    })
    .join('');
}

/** What's on its way and the hearts you have, for the top of the Guests tab. */
export function wayHtml(sim: Sim): string {
  const runs = sim.onTheWay;
  const aboard = sim.ferry.aboard ?? [];
  const next = [...(sim.ferry.phase === 'away' || sim.ferry.boat ? [] : aboard), ...runs.filter((r) => !r.boat).flatMap((r) => r.types)].slice(0, 3);
  const boats = sim.harbour.trips
    .map((t) => {
      const b = boatDef(t.id);
      if (!b) return '';
      if (!t.landed) return `<span class="way-boat">${b.icon} <b>${b.name}</b> mid-month: ${boatParties(b)} parties</span>`;
      if (!b.wish) return '';
      return `<span class="way-boat ${t.paid ? 'done' : ''}">${b.icon} <b>${t.paid ? '✓' : `${t.kept} of`}</b> ${wishText(b.wish)}</span>`;
    })
    .join('');
  const hearts = TYPES.filter((t) => sim.harbour.hearts[t]).map((t) => `<span class="heart" title="${GUEST_TYPES[t].name} hearts (most you can keep: ${HEARTS_MAX})">${GUEST_ICONS[t]} ${sim.harbour.hearts[t]}</span>`);
  const loyal = sim.favourite ? `<span class="way-boat">💌 <b>Loyalty Card:</b> ${LOYAL_PARTIES} more ${PLURAL[sim.favourite].replace(/^(?!VIP)./, (c) => c.toLowerCase())} each month</span>` : '';
  return `<span class="way-next"><b>Next:</b> ${next.length ? next.map((t) => `${GUEST_ICONS[t]} ${GUEST_TYPES[t].name}`).join(' · ') : 'no more this month'}</span>${regularsWay(sim)}${boats}${loyal}<span class="way-hearts"><b>♥</b> ${hearts.length ? hearts.join('') : 'none yet'}</span>`;
}

/** Who gets on with whom, for "What guests want". */
export function neighbourGuide(sim: Sim): string {
  if (sim.upgraded('betterBeds')) return '<p><b>Neighbours:</b> with your Soundproof Rooms, nobody minds who is next door. The same kind side by side is still best.</p>';
  const of = (m: string) => TYPES.filter((t) => MOOD_OF[t] === m).map((t) => PLURAL[t].replace(/^(?!VIP)./, (c) => c.toLowerCase())).join(', ');
  return `<p><b>Neighbours:</b> ${MOOD_WORDS.calm} (${of('calm')}) and ${MOOD_WORDS.lively.toLowerCase()} guests (${of('lively')}) clash. The same kind side by side is best. ${of('private')} want nobody next door. ${of('easy').replace(/^./, (c) => c.toUpperCase())} get on with everyone.</p>`;
}
