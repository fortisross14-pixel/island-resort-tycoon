import type { IslandEvent } from '../sim/islandEvents';

/** An island event (Pass 9): the clock stops, you read two lines and pick what to do. */
export class EventCard {
  private el: HTMLElement;
  private event: IslandEvent | null = null;

  constructor(
    root: HTMLElement,
    private money: () => number,
    private onPick: (i: number) => void,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'report-backdrop event-backdrop';
    this.el.hidden = true;
    this.el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-pick]');
      if (b && !b.disabled) this.onPick(Number(b.dataset.pick));
    });
    root.appendChild(this.el);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  show(e: IslandEvent): void {
    this.event = e;
    const have = this.money();
    this.el.innerHTML = `<section class="report event" role="dialog" aria-modal="true" aria-label="${e.title}">
      <div class="event-icon" aria-hidden="true">${e.icon}</div>
      <h2>${e.title}</h2>
      <p>${e.text}</p>
      <div class="choices">${e.choices
        .map((c, i) => {
          const odds = c.lose ? ` · ${Math.round((c.odds ?? 1) * 100)}% chance` : '';
          const poor = !!c.cost && have < c.cost;
          return `<button class="choice" data-pick="${i}" ${poor ? 'disabled' : ''}><b>${c.label}</b>${c.cost ? `<span class="cost"><i class="coin-icon"></i>${c.cost.toLocaleString('en-US')}</span>` : ''}<small>${c.hint}${odds}${poor ? ' · not enough coins' : ''}</small></button>`;
        })
        .join('')}</div>
    </section>`;
    this.el.hidden = false;
    this.el.querySelector<HTMLButtonElement>('[data-pick]:not(:disabled)')?.focus({ preventScroll: true });
  }

  /** Number keys pick a choice. */
  pick(i: number): boolean {
    if (!this.open || !this.event?.choices[i]) return false;
    this.onPick(i);
    return true;
  }

  hide(): void {
    this.el.hidden = true;
    this.event = null;
  }
}
