import { RATING_CATEGORIES, RATING_NAMES } from '../sim/buildings';
import { duration, monthName, monthYear } from '../sim/calendar';
import type { Review } from '../sim/reviews';
import { boatDef } from '../sim/boats';
import { tripLines } from './boatView';
import { GUEST_TYPES, type GuestType, type NightLine, type NightReport } from '../sim/sim';

export interface ReportHandlers {
  /** The next month begins, with these special boats booked (Pass 18). */
  onStartDay(boats: string[], regular: number | null): void;
  /** The regulars to invite, as cards, and what to call one (Pass 21). */
  regulars(chosen: number | null): string;
  regularName(id: number): string;
  /** The boats to choose from, as cards; and how many may come. */
  boats(chosen: string[]): string;
  berths(): number;
  offers(): string[];
  /** How the season's goal is going, one line. */
  goal(): string;
  /** Tapped a review: show where it happened. */
  onReview(review: Review): void;
  /** Answer the investor's rescue offer. */
  onOffer(accept: boolean): void;
}

export function starsText(n: number): string {
  const full = Math.round(n);
  return '★'.repeat(full) + '☆'.repeat(5 - full);
}

const coin = '<span class="coin-icon"></span>';

function money(n: number): string {
  const sign = n < 0 ? '−' : '+';
  return `${sign}${Math.abs(n).toLocaleString('en-US')}`;
}

function line(l: NightLine): string {
  return `<li><span>${l.name}<small>${l.detail}</small></span><b class="${l.amount < 0 ? 'neg' : ''}">${money(l.amount)}</b></li>`;
}

/**
 * The night report (GDD): "A one-screen summary: revenue by building, the best and
 * worst moments, new reviews, and the change in star rating. Then you build, research
 * and set prices before the next ferry."
 */
export class NightReportView {
  private el: HTMLElement;
  private pill: HTMLButtonElement;
  private report: NightReport | null = null;
  /** The boats picked for next month; the free one until you say otherwise. */
  private chosen: string[] = [];
  private guest: number | null = null;
  /** Next month's weather, one short line (Pass 9). */
  forecast = '';

  constructor(
    root: HTMLElement,
    private h: ReportHandlers,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'report-backdrop';
    this.el.hidden = true;
    root.appendChild(this.el);
    this.pill = document.createElement('button');
    this.pill.className = 'report-pill';
    this.pill.hidden = true;
    this.pill.textContent = 'Back to the monthly report';
    this.pill.addEventListener('click', () => this.restore());
    root.appendChild(this.pill);
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-start]')) return this.confirm();
      const boat = t.closest<HTMLElement>('[data-boat]');
      if (boat) return this.pickBoat(boat.dataset.boat!);
      const reg = t.closest<HTMLElement>('[data-regular]');
      if (reg) return this.pickRegular(Number(reg.dataset.regular));
      if (t.closest('[data-accept]')) return this.h.onOffer(true);
      if (t.closest('[data-decline]')) return this.h.onOffer(false);
      const rv = t.closest<HTMLElement>('[data-review]');
      if (rv && this.report) {
        const review = this.report.reviews.find((r) => r.id === Number(rv.dataset.review));
        if (review && review.buildingId !== null) {
          this.minimise();
          this.h.onReview(review);
        }
      }
    });
  }

  get open(): boolean {
    return this.report !== null;
  }

  /** Start the next month with the boats chosen (the button, or Enter). */
  confirm(): void {
    this.h.onStartDay(this.chosen, this.guest);
  }

  /** Tap to choose, tap again to leave it. With one berth, another choice takes its place. */
  private pickBoat(id: string): void {
    if (this.chosen.includes(id)) this.chosen = this.chosen.filter((x) => x !== id);
    else this.chosen = [...this.chosen, id].slice(-this.h.berths());
    this.showBoats();
    this.el.querySelector<HTMLElement>(`[data-boat="${id}"]`)?.focus({ preventScroll: true });
  }

  /** One regular a month; tap again to leave them. */
  private pickRegular(id: number): void {
    this.guest = this.guest === id ? null : id;
    const row = this.el.querySelector<HTMLElement>('.rgs');
    const at = row?.scrollLeft ?? 0;
    this.showBoats();
    const now = this.el.querySelector<HTMLElement>('.rgs');
    if (now) now.scrollLeft = at;
    this.el.querySelector<HTMLElement>(`[data-regular="${id}"]`)?.focus({ preventScroll: true });
  }

  private showBoats(): void {
    if (!this.report) return;
    this.el.querySelector('[data-regulars]')!.innerHTML = this.h.regulars(this.guest);
    this.el.querySelector('[data-boats]')!.innerHTML = this.h.boats(this.chosen);
    const names = [...this.chosen.map((id) => boatDef(id)).filter(Boolean).map((b) => `the ${b!.name}`), ...(this.guest ? [this.h.regularName(this.guest)] : [])].join(' and ');
    this.el.querySelector('[data-start]')!.innerHTML = `Start ${monthName(this.report.day + 1)} ▸<small>${names ? `with ${names}` : 'without a special boat'}</small>`;
  }

  show(r: NightReport): void {
    this.report = r;
    this.chosen = this.h.offers().slice(0, 1);
    this.guest = null;
    const delta = r.ratingAfter - r.ratingBefore;
    const trend = Math.abs(delta) < 0.05 ? 'steady' : delta > 0 ? `up ${delta.toFixed(1)}` : `down ${Math.abs(delta).toFixed(1)}`;
    const s = r.stats;
    const reviews = r.reviews.length
      ? r.reviews
          .map(
            (rv) =>
              `<li${rv.buildingId !== null ? ` data-review="${rv.id}" class="link" title="Show on the map"` : ''}><span class="stars">${starsText(rv.stars)}</span><span>“${rv.text}”</span><small>${rv.by ? `${rv.by}, your regular` : (GUEST_TYPES[rv.guestType as GuestType]?.name ?? rv.guestType)}</small></li>`,
          )
          .join('')
      : '<li class="muted">No one checked out this month.</li>';
    this.el.innerHTML = `
      <section class="report" role="dialog" aria-label="Night report">
        <header>
          <small>${monthYear(r.day)}</small>
          <h2 class="${r.profit < 0 ? 'neg' : ''}">${coin}${money(r.profit)}</h2>
          <p>${r.profit >= 0 ? 'Profit this month' : 'Loss this month'}</p>
        </header>
        ${this.h.goal()}
        <div class="boats" data-boats></div>
        <div class="boats" data-regulars></div>
        <div class="cols">
          <div>
            <h3>Income</h3>
            <ul class="lines">${r.income.map(line).join('') || '<li class="muted">Nothing yet</li>'}</ul>
            <h3>Costs</h3>
            <ul class="lines">${r.costs.map(line).join('') || '<li class="muted">None</li>'}</ul>
          </div>
          <div>
            <h3>Rating</h3>
            <p class="rating-line"><span class="stars">${starsText(r.ratingAfter)}</span> <b>${r.ratingAfter.toFixed(1)}</b> <small>${trend}</small></p>
            ${r.ratings ? `<div class="cat-ratings">${RATING_CATEGORIES.map((c) => {
              const d = r.ratings![c] - (r.ratingsBefore?.[c] ?? r.ratings![c]);
              const t = Math.abs(d) < 0.05 ? '' : d > 0 ? `▲ ${d.toFixed(1)}` : `▼ ${(-d).toFixed(1)}`;
              return `<span>${RATING_NAMES[c]}</span><b>${r.ratings![c].toFixed(1)}</b><small>${t}</small>`;
            }).join('')}</div>` : ''}
            <h3>Guests</h3>
            <p>${s.arrived} arrived · ${s.housed} checked in · ${s.turnedAway} gave up · ${r.checkingOut} checking out</p>
            <p>Ferry next month: about <b>${r.nextArrivals}</b> parties${this.forecast ? ` · <b>${this.forecast}</b>` : ''}</p>
            <p>Research: <b>+${r.researchPoints}</b> XP</p>
            ${tripLines(r.boats)}
            ${r.best ? `<p class="moment good">▲ ${r.best}</p>` : ''}
            ${r.worst ? `<p class="moment bad">▼ ${r.worst}</p>` : ''}
          </div>
        </div>
        ${
          r.offer
            ? `<div class="offer"><b>An investor calls.</b> After three months in the red, they offer <b>${coin}${r.offer.cash.toLocaleString('en-US')}</b> now for <b>${Math.round(r.offer.share * 100)}%</b> of your income for ${duration(r.offer.days)}.
              <div><button data-accept>Accept</button><button data-decline>No thanks</button></div></div>`
            : ''
        }
        ${
          r.objectives
            ? `<h3>This month’s goals</h3><ul class="lines">${r.objectives.map((o) => `<li><span>${o.done ? '✓' : '✗'} ${o.label}</span></li>`).join('')}</ul>`
            : ''
        }
        <h3>Reviews</h3>
        <ul class="reviews">${reviews}</ul>
        <div class="go-on"><button class="start" data-start></button></div>
      </section>`;
    this.showBoats();
    this.el.hidden = false;
    this.el.querySelector('.report')!.scrollTop = 0;
    this.pill.hidden = true;
  }

  hide(): void {
    this.report = null;
    this.el.hidden = true;
    this.pill.hidden = true;
  }

  private minimise(): void {
    this.el.hidden = true;
    this.pill.hidden = false;
  }

  private restore(): void {
    if (!this.report) return;
    this.el.hidden = false;
    this.pill.hidden = true;
  }
}
