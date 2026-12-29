import { neighbourGuide } from './boatView';
import { PLURAL, TYPES, fitsOf, tipsFor } from '../sim/fit';
import { MATCH_BASE, NEARBY_TILES, ROOM_CLASSES, WISHES, WISH_MET, WISH_UNMET, type MatchNote, type Verdict, type Wish } from '../sim/match';
import { GUEST_TYPES, type GuestType, type Sim } from '../sim/sim';
import type { Building } from '../sim/world';

/** Words and shapes for a match, so colour is never the only signal (Pass 11). */
export const VERDICTS: Record<Verdict, { icon: string; name: string }> = {
  great: { icon: '♥', name: 'Great fit' },
  ok: { icon: '●', name: 'OK' },
  poor: { icon: '✗', name: 'Poor fit' },
};

/** Room class as diamonds: stars are for spots and ratings. */
export const classStars = (tier: number) => `<span class="cstars" aria-label="${tier} of 4">${'◆'.repeat(tier)}<i>${'◆'.repeat(4 - tier)}</i></span>`;
export const className = (tier: number) => (tier === 4 ? 'Suite' : `${ROOM_CLASSES[tier]} room`);

/** Short names, for chips. */
const SHORT: Partial<Record<GuestType, string>> = { wellness: 'Wellness', party: 'Parties', business: 'Business' };
/** What each wish is called in a list. */
const WISH_WORDS: Record<Wish, string> = { snacks: 'Snack Bar', buffet: 'Buffet', quiet: 'quiet', shortWalk: 'near the dock', pool: 'Pool', bar: 'Beach Bar', kidsClub: 'Kids’ Club', spa: 'Spa', gym: 'Gym', nightclub: 'Nightclub', conference: 'Conference Hall', fineDining: 'Fine Dining' };

const signed = (n: number) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);

/** The sum behind a score: what they like and what they don't, with its points. */
export function notesHtml(notes: MatchNote[]): string {
  const sorted = [...notes].sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  return `<div class="why">${sorted.map((n) => `<span class="${n.ok ? 'ok' : 'no'}">${n.text} <b>${signed(n.points)}</b></span>`).join('')}</div>`;
}

const list = (types: GuestType[]) => types.map((t, i) => (i ? PLURAL[t].replace(/^(?!VIP)./, (c) => c.toLowerCase()) : PLURAL[t])).join(', ');

/** The kind of guest whose reasons are showing; null picks the one the room is meant for. */
let picked: GuestType | null = null;
export function pickFit(t: GuestType): void {
  picked = t;
}

/** Who a room suits: a headline, every kind of guest at a glance, the picked one's reasons, and what would help. */
export function fitHtml(sim: Sim, room: Building): string {
  const fits = fitsOf(sim, room);
  const great = fits.filter((f) => f.verdict === 'great').map((f) => f.type);
  const show = fits.find((f) => f.type === picked) ?? fits[0];
  const tier = sim.roomTier(room);
  const chips = TYPES.map((t) => fits.find((f) => f.type === t)!)
    .map((f) => `<button data-fit="${f.type}" class="${f.verdict} ${f === show ? 'on' : ''}" aria-pressed="${f === show}" title="${VERDICTS[f.verdict].name} · ${f.score}">${VERDICTS[f.verdict].icon} ${SHORT[f.type] ?? PLURAL[f.type]}</button>`)
    .join('');
  const names = (ws: Wish[]) => ws.map((w) => WISHES[w].label.replace(' nearby', '')).join(', ');
  const wishes = [
    show.met.length ? `<span class="ok">${names(show.met)} <b>+${WISH_MET}</b></span>` : '',
    show.missing.length ? `<span class="no">No ${names(show.missing).replace(/^(Quiet|Short)/, (c) => c.toLowerCase())} <b>−${Math.abs(WISH_UNMET)}</b></span>` : '',
  ].join('');
  const def = GUEST_TYPES[show.type];
  const expect = def.tier > tier ? `<p class="fit-line">They expect a ${className(def.tier)} or better.</p>` : def.tier < tier ? `<p class="fit-line">They'd love it, but pay ${def.budget[0]}–${def.budget[1]} a night at most.</p>` : '';
  const tips = tipsFor(sim, room);
  return `<section class="fits">
    <h4>${great.length ? `Best for ${list(great.slice(0, 3))}` : 'Nobody loves it yet'}</h4>
    <div class="fit-chips" role="group" aria-label="How well each kind of guest fits">${chips}</div>
    <div class="fit-why"><b>${PLURAL[show.type]}: ${VERDICTS[show.verdict].name} · about ${show.score}</b>
      ${expect}${notesHtml(show.notes)}
      <p class="fit-line">If they ask for it:</p><div class="why">${wishes}</div></div>
    ${tips.length ? `<h4>Make it better</h4><ul class="tips">${tips.map((t) => `<li>${t.text}${t.points ? ` <b>+${t.points}</b>` : ''}${t.who ? `<small>${list(t.who)}</small>` : ''}</li>`).join('')}</ul>` : ''}
  </section>`;
}

/** What each kind of guest looks for: opened from the Guests tab. */
export function guideHtml(sim: Sim): string {
  const rows = TYPES.map((t) => {
    const d = GUEST_TYPES[t];
    return `<tr><th>${PLURAL[t]}</th><td>${ROOM_CLASSES[d.tier]}${classStars(d.tier)}</td><td class="n">${d.budget[0]}–${d.budget[1]}</td><td>${d.wishPool.map((w) => WISH_WORDS[w]).join(', ').replace(/^./, (c) => c.toUpperCase())}</td></tr>`;
  }).join('');
  return `<b>What guests want</b>
    <p>A match starts at ${MATCH_BASE}: right class +10, each wish near the room +${WISH_MET}, each one missing −${Math.abs(WISH_UNMET)}. It's how happy they start their stay. Near means within ${NEARBY_TILES} steps of path.</p>
    ${neighbourGuide(sim)}
    <table class="guide"><thead><tr><th></th><th>Room</th><th>A night</th><th>May ask for</th></tr></thead><tbody>${rows}</tbody></table>`;
}
