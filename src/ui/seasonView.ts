import { MORE_XP, SEASON_MONTHS, goalProgress, isRating, monthsLeft, nextMedal, seasonMonths, type SeasonGoal } from '../sim/season';
import { boatDef } from '../sim/boats';
import { MEDAL_NAMES } from '../sim/scenario';
import type { Sim } from '../sim/sim';
import { costHtml, wishText } from './boatView';

/** Seasons (Pass 19): choosing a goal, how it's going, and the review at the end. */

const coin = '<span class="coin-icon"></span>';
const starRow = (n: number) => `<span class="sn-stars" role="img" aria-label="${n} of 2 stars">${[1, 2].map((i) => `<i class="${n >= i ? 'on' : ''}">★</i>`).join('')}</span>`;
const left = (n: number) => `${n} month${n === 1 ? '' : 's'} left`;

/** "3 of 5", towards the goal or, once that's done, its second star. */
export function progressText(sim: Sim): string {
  const s = sim.season;
  if (!s.goal) return '';
  const to = s.stars ? s.goal.more : s.goal.target;
  const at = s.stars === 2 ? Math.max(to, goalProgress(s, sim)) : Math.min(to, goalProgress(s, sim));
  return isRating(s.goal) ? `★${at.toFixed(1)} of ★${to.toFixed(1)}` : `${at} of ${to}`;
}
function share(sim: Sim): number {
  const s = sim.season;
  if (!s.goal) return 0;
  if (s.stars === 2) return 1;
  const to = s.stars ? s.goal.more : s.goal.target;
  const from = isRating(s.goal) ? Math.min(s.goal.target - 0.2, to - 0.1) : 0;
  return Math.max(0, Math.min(1, (goalProgress(s, sim) - from) / (to - from)));
}
/** What to do, naming what a boat's guests ask for. */
export function askText(g: SeasonGoal): string {
  const w = boatDef(g.boat)?.wish;
  return w ? `Book it, then give its guests a room: ${wishText(w)}` : g.ask;
}

/** The chip in the top bar. */
export function seasonChip(sim: Sim): string {
  const s = sim.season;
  if (!s.goal || s.start > sim.day) return '';
  return `<span aria-hidden="true">${s.goal.icon}</span><span class="nm">${s.goal.name}</span><b>${s.stars === 2 ? '★★' : progressText(sim)}</b><i style="width:${Math.round(share(sim) * 100)}%"></i>`;
}

/** For the Goals panel. */
export function seasonPanel(sim: Sim): string {
  const s = sim.season;
  if (!s.goal) return '<section class="sn-panel"><h4>This season</h4><p class="muted">You choose a goal at the end of the month.</p></section>';
  const done = s.stars === 2;
  return `<section class="sn-panel"><h4>${seasonMonths(s.start)} · ${left(monthsLeft(s, sim.day))}</h4>
    <p class="sn-name">${s.goal.icon} <b>${s.goal.name}</b> ${starRow(s.stars)}</p>
    <p class="sn-ask">${done ? 'Both stars won. Well done!' : s.stars ? `For the second star: ${lower(s.goal.moreAsk)}` : askText(s.goal)}</p>
    ${done ? '' : `<div class="sn-bar"><i style="width:${Math.round(share(sim) * 100)}%"></i></div><p class="sn-at">${progressText(sim)}</p>`}
  </section>`;
}

/** One line in the monthly report. */
export function seasonLine(sim: Sim): string {
  const s = sim.season;
  if (!s.goal || s.start > sim.day) return s.goal ? `<p class="sn-line">${s.goal.icon} <b>${s.goal.name}</b> starts now</p>` : '';
  const months = monthsLeft(s, sim.day) - 1;
  return `<p class="sn-line">${s.goal.icon} <b>${s.goal.name}</b>: ${s.stars === 2 ? '★★' : `${s.stars ? '★ ' : ''}${progressText(sim)}`} · ${left(months)}</p>`;
}

const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);

export interface SeasonHandlers {
  sim(): Sim;
  /** A goal was chosen: the season begins. */
  onChoose(id: string): void;
  /** Enough for today: home, with everything saved. */
  onStop(): void;
}

/** The review of the last season, and the three goals to choose from for the next. */
export class SeasonView {
  private el: HTMLElement;
  private chosen: string | null = null;

  constructor(
    root: HTMLElement,
    private h: SeasonHandlers,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'report-backdrop';
    this.el.hidden = true;
    root.appendChild(this.el);
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-go]')) return this.confirm();
      if (t.closest('[data-stop]')) return this.h.onStop();
      const g = t.closest<HTMLElement>('[data-goal]');
      if (g) this.pick(g.dataset.goal!);
    });
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  private pick(id: string): void {
    this.chosen = id;
    for (const b of this.el.querySelectorAll<HTMLElement>('[data-goal]')) {
      const on = b.dataset.goal === id;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
    this.showGo();
  }

  private showGo(): void {
    const b = this.el.querySelector<HTMLButtonElement>('[data-go]')!;
    const g = this.h.sim().seasonOffers.find((x) => x.id === this.chosen);
    b.disabled = !g;
    b.innerHTML = g ? `Go for it ▸<small>${g.name}</small>` : 'Choose a goal';
  }

  /** Does nothing until a goal is chosen. */
  confirm(): void {
    if (!this.chosen) return;
    this.hide();
    this.h.onChoose(this.chosen);
  }

  show(): void {
    const sim = this.h.sim();
    const s = sim.season;
    this.chosen = null;
    const next = sim.night ? sim.day + 1 : sim.day;
    const review = sim.seasonOver && s.goal;
    const intro = `<header><small>${s.past.length || review ? 'A new season' : 'Your first season'}</small><h1>${seasonMonths(next)}: what’s your goal?</h1><p>Choose one for these ${SEASON_MONTHS} months. Missing it costs nothing.</p></header>`;
    this.el.innerHTML = `<section class="report season" role="dialog" aria-label="${review ? 'Season review' : 'Choose a season goal'}">
      ${review ? `${this.reviewHtml(sim)}<h3 class="sn-next">Next: ${seasonMonths(next)}. What’s your goal?</h3>` : intro}
      <div class="bts">${sim.seasonOffers.map((g) => this.card(g, sim)).join('')}</div>
      <div class="go-on">${review ? '<button class="later" data-stop>Stop here for today<small>everything is saved</small></button>' : ''}<button class="start" data-go></button></div>
    </section>`;
    this.showGo();
    this.el.hidden = false;
    this.el.querySelector('.report')!.scrollTop = 0;
  }

  hide(): void {
    this.el.hidden = true;
  }

  private card(g: SeasonGoal, sim: Sim): string {
    const b = boatDef(g.boat);
    const tag = g.again ? 'Try again' : g.helps ? `Helps with ${MEDAL_NAMES[g.helps]}` : '';
    return `<button class="bt" data-goal="${g.id}" aria-pressed="false">
      <span class="bt-icon" aria-hidden="true">${g.icon}</span><b>${g.name}</b>
      ${tag ? `<span class="sn-tag">${tag}</span>` : ''}
      <span class="bt-who">${askText(g)}</span>
      ${b ? costHtml(b, sim) : ''}
      <span class="bt-wish"><b>★ +${g.xp} XP</b><small>★★ ${lower(g.moreAsk)}: +${MORE_XP} XP</small></span>
    </button>`;
  }

  private reviewHtml(sim: Sim): string {
    const s = sim.season;
    const g = s.goal!;
    const t = s.tally;
    const hearts = Object.values(t.hearts).reduce((a, b) => a + b, 0);
    const xp = s.stars ? g.xp + (s.stars === 2 ? MORE_XP : 0) : 0;
    const title = ['Not this time', 'Goal reached!', 'Goal reached, and more!'][s.stars];
    const medal = nextMedal(sim);
    const c = sim.campaign;
    const goal = medal && c ? c.def.medals[medal].find((x) => !c.goalMet(x)) : undefined;
    const seasons = [...s.past, { icon: g.icon, name: g.name, stars: s.stars }].slice(-10);
    const tile = (n: string, what: string) => `<div><b>${n}</b><span>${what}</span></div>`;
    return `<header><small>${seasonMonths(s.start)}</small>
        <div class="sn-badge"><span aria-hidden="true">${g.icon}</span>${starRow(s.stars)}</div>
        <h1>${title}</h1>
        <p>${g.name}: ${isRating(g) ? `★${goalProgress(s, sim).toFixed(1)}, you wanted ★${g.target.toFixed(1)}` : `${goalProgress(s, sim)} of ${g.target}`}${xp ? ` · <b class="sn-xp">+${xp} XP</b>` : ''}</p>
      </header>
      <div class="sn-tiles">${tile(String(t.hosted), 'parties hosted')}${tile(`♥ ${hearts}`, 'hearts won')}${tile(`★ ${t.ratingFrom.toFixed(1)} → ${sim.rating.toFixed(1)}`, 'rating')}${tile(`${coin}${Math.round(t.profit).toLocaleString('en-US')}`, 'profit')}</div>
      ${goal && c ? `<p class="sn-line">Next medal, ${MEDAL_NAMES[medal!]}: ${goal.label}</p>` : ''}
      ${seasons.length > 1 ? `<p class="sn-past"><span>Your seasons</span>${seasons.map((p) => `<span title="${p.name}: ${p.stars} of 2 stars">${p.icon}${p.stars ? '★'.repeat(p.stars) : '–'}</span>`).join('')}</p>` : ''}`;
  }
}
