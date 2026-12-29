import { INVITE_XP, REGULARS_MAX, TRAITS, type Regular } from '../sim/regulars';
import { GUEST_TYPES, type Guest, type Sim } from '../sim/sim';
import type { Building } from '../sim/world';
import { GUEST_ICONS } from './boatView';

/** Regulars (Pass 21): the guests you know by name, wherever they turn up. */

const kind = (r: Regular) => GUEST_TYPES[r.type].name;
/** "Rosa" when they're a regular, else the kind of guest. */
export const nameOfGuest = (sim: Sim, g: Guest): string => sim.regularOf(g)?.name ?? GUEST_TYPES[g.type].name;
const visits = (r: Regular) => `${r.visits} visit${r.visits === 1 ? '' : 's'}${r.pleased ? ` · ♥ ${r.pleased}` : ''}`;

const about = (r: Regular) => `<b class="rg-name">${GUEST_ICONS[r.type]} ${r.name}</b><small class="rg-who">${TRAITS[r.trait].icon} ${TRAITS[r.trait].name} · ${kind(r)}</small>
  <span class="rg-ask"><b>Asks for</b> ${TRAITS[r.trait].ask}</span><span class="rg-gift"><b>Gives</b> ${TRAITS[r.trait].gift}</span>`;

/** Inviting one, in the monthly report. Whoever wrote comes first, and for nothing. */
export function inviteHtml(sim: Sim, chosen: number | null): string {
  const all = sim.regulars;
  if (!all.length) return '<h3>Regulars</h3><p class="bt-hint">Give a guest a great room yourself. If they leave delighted, they can become a regular you can invite.</p>';
  const letter = sim.letter;
  const xp = sim.research.points;
  const order = [...all].sort((a, b) => Number(b.id === letter?.id) - Number(a.id === letter?.id) || a.id - b.id);
  const cards = order
    .map((r) => {
      const here = sim.regularHere(r.id);
      const cost = sim.inviteCost(r.id);
      const on = chosen === r.id;
      const price = here ? 'Here already' : cost ? `${cost} XP <small>you have ${xp}</small>` : '✉️ Free: they wrote to you';
      return `<button class="rg ${on ? 'on' : ''}" data-regular="${r.id}" aria-pressed="${on}" ${here || cost > xp ? 'disabled' : ''}>${about(r)}<span class="bt-cost ${!here && !cost ? 'free' : ''} ${cost > xp ? 'short' : ''}">${price}</span></button>`;
    })
    .join('');
  return `<h3>Invite a regular${letter ? `: ${letter.name} would love to come` : ''}</h3><div class="rgs">${cards}</div>`;
}

/** How a regular's wish is going, for the Guests tab and their panel. */
export function askLine(sim: Sim, g: Guest, room?: Building | null): string {
  const r = sim.regularOf(g);
  if (!r) return '';
  const t = TRAITS[r.trait];
  const ok = g.roomId !== null || g.leaving ? !!g.asked : room ? sim.suits(g, room) : null;
  return `${t.icon} ${ok === null ? 'Asks for' : ok ? '✓ Has' : '✗ Asks for'} ${t.ask}`;
}

/** Regulars on their way or staying, for the strip at the top of the Guests tab. */
export function regularsWay(sim: Sim): string {
  const coming = sim.regulars.filter((r) => sim.regularHere(r.id) && !sim.guests.some((g) => g.regular === r.id));
  const here = sim.guests.filter((g) => g.regular && !g.leaving && g.state !== 'gone' && sim.regularOf(g));
  return [
    ...coming.map((r) => `<span class="way-boat">${TRAITS[r.trait].icon} <b>${r.name}</b> comes on the first ferry</span>`),
    ...here.map((g) => `<span class="way-boat ${g.asked ? 'done' : ''}"><b>${nameOfGuest(sim, g)}</b> ${askLine(sim, g)}</span>`),
  ].join('');
}

/** The album on the home screen. */
export function albumHtml(regulars: Regular[]): string {
  const note = `<p class="muted research-note">Guests you know by name. They come to any resort: invite one in the monthly report, for ${INVITE_XP} XP or for free when they write to you.</p>`;
  if (!regulars.length) return `${note}<div class="rg-none"><span aria-hidden="true">💌</span><b>No regulars yet</b><p>Give a guest a great room yourself. If they leave delighted, they can become a regular: one new face a season.</p></div>`;
  return `${note}<div class="rgs album">${regulars.map((r) => `<article class="rg">${about(r)}<small>${visits(r)}</small></article>`).join('')}</div><p class="muted research-note">${regulars.length} of ${REGULARS_MAX}</p>`;
}
