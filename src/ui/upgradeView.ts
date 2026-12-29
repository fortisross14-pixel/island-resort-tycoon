import { UPGRADES, UPGRADE_SLOTS, upgradeNode } from '../sim/upgrades';
import type { Sim } from '../sim/sim';

/** Upgrades (Pass 20): three to bring to each resort. The same cards on the mission sheet and in Business. */

const of = (id: string) => UPGRADES.find((u) => u.id === id)!;

function card(id: string, attr: string, on: boolean): string {
  const n = upgradeNode(id);
  return `<button class="up ${on ? 'on' : ''}" ${attr}="${id}" aria-pressed="${on}"><span class="up-icon" aria-hidden="true">${of(id).icon}</span><b>${n.name}</b><small>${n.blurb}</small><em>${of(id).tip}</em></button>`;
}

export const placesText = (n: number): string => (n === UPGRADE_SLOTS ? 'All three chosen' : `${n} of ${UPGRADE_SLOTS} chosen`);

/** Choosing what to bring, before a mission starts. */
export function pickHtml(mine: string[], picks: string[], all: number): string {
  const more = all - mine.length;
  return `<h3>Bring up to three upgrades <span data-places>${placesText(picks.length)}</span></h3>
    <div class="ups">${mine.map((id) => card(id, 'data-pick', picks.includes(id))).join('')}</div>
    ${more ? `<p class="up-none">${more} more to research</p>` : ''}`;
}

/** What this resort has, and what could still come; over the research trees. */
export function broughtHtml(sim: Sim, picked: string | null, open: boolean): string {
  if (!sim.brought) return sim.living ? '<p class="up-note">This resort started before upgrades had to be chosen: every one you research works here.</p>' : '';
  const free = UPGRADE_SLOTS - sim.brought.length;
  const chips = sim.brought.map((id) => `<span class="up-chip" title="${upgradeNode(id).blurb}">${of(id).icon} <b>${upgradeNode(id).name}</b></span>`).join('');
  const can = sim.canBring;
  const pick = picked && can.includes(picked) ? picked : null;
  return `<div class="up-here"><b>Upgrades here</b>${chips}${free ? (can.length ? `<button class="up-chip free" data-places-open aria-expanded="${open}">＋ ${free} free place${free > 1 ? 's' : ''} ${open ? '▾' : '▸'}</button>` : `<span class="up-chip free">${free} free place${free > 1 ? 's' : ''}</span>`) : ''}</div>
    ${can.length && open ? `<div class="ups">${can.map((id) => card(id, 'data-up', id === pick)).join('')}</div><p class="up-go"><button data-bring ${pick ? '' : 'disabled'}>${pick ? `Bring ${upgradeNode(pick).name} here` : 'Choose one to bring'}</button><small>You can’t swap it later</small></p>` : ''}`;
}
