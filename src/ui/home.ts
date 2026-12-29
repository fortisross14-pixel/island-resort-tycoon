import { ISLANDS, islandDef, islandMap, type IslandDef } from '../sim/islands';
import { FIRST_XP, REPEAT_XP, type Profile } from '../sim/profile';
import { NODES, type Branch } from '../sim/research';
import { UPGRADES, UPGRADE_SLOTS, upgradeNode } from '../sim/upgrades';
import { isStarter } from '../sim/designs';
import { pickHtml, placesText } from './upgradeView';
import { albumHtml } from './regularView';
import { tabsHtml, treeHtml } from './researchTree';
import { ARCHIPELAGOS, archipelagoOf, pointsToOpen } from '../sim/archipelago';
import { BUILDINGS } from '../sim/buildings';
import { MEDALS, MEDAL_NAMES, SCENARIOS, TWISTS } from '../sim/scenario';
import { duration } from '../sim/calendar';
import type { NewGameChoice } from './goals';
import { INSTALL_STEPS, installWay, onInstallChange, promptInstall } from './install';

type HomeView = 'islands' | 'research' | 'regulars';

const MEDAL_ICON = { bronze: '🥉', silver: '🥈', gold: '🥇' } as const;

/** Where each island sits on the archipelago map (percent of the map). */
const PLACES: Record<string, { x: number; y: number; w: number }> = {
  coconutKey: { x: 16, y: 66, w: 22 },
  twinPalms: { x: 45, y: 40, w: 28 },
  farSands: { x: 77, y: 66, w: 32 },
  oldHarbour: { x: 82, y: 24, w: 24 },
  hanaleiBay: { x: 28, y: 44, w: 38 },
  maunaAhi: { x: 71, y: 54, w: 46 },
};
const LEVELS = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' } as const;

/** The map's layers from the sea up: which ground each covers, and its colour. */
const LAYERS: Array<{ over: string; rgb: [number, number, number] }> = [
  { over: '-*osgjk', rgb: [120, 222, 218] },
  { over: 'sgjk', rgb: [244, 224, 176] },
  { over: 'gjk', rgb: [133, 196, 84] },
  { over: 'j', rgb: [62, 134, 58] },
  { over: 'k', rgb: [158, 152, 138] },
];


/** A little top-down picture of an island, drawn from its terrain map. */
function minimap(def: IslandDef): string {
  const map = islandMap(def.id);
  const n = map.size;
  const size = 320;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(size, size);
  // Each layer is a softened mask cut at its halfway line, so coasts come out as curves.
  const at = (f: Float32Array, x: number, y: number) => f[Math.max(0, Math.min(n - 1, y)) * n + Math.max(0, Math.min(n - 1, x))];
  for (const { over, rgb } of LAYERS) {
    let f = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) f[y * n + x] = over.includes(map.terrain[y][x]) ? 1 : 0;
    for (let k = 0; k < 2; k++) {
      const g = new Float32Array(n * n);
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          let v = 0;
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) v += at(f, x + i, y + j) * (2 - Math.abs(i)) * (2 - Math.abs(j));
          g[y * n + x] = v / 16;
        }
      f = g;
    }
    for (let py = 0; py < size; py++)
      for (let px = 0; px < size; px++) {
        const x = (px / size) * n - 0.5;
        const y = (py / size) * n - 0.5;
        const x0 = Math.floor(x);
        const y0 = Math.floor(y);
        const u = x - x0;
        const v = y - y0;
        const m = (at(f, x0, y0) * (1 - u) + at(f, x0 + 1, y0) * u) * (1 - v) + (at(f, x0, y0 + 1) * (1 - u) + at(f, x0 + 1, y0 + 1) * u) * v;
        const a = Math.max(0, Math.min(1, (m - 0.42) * 8));
        if (!a) continue;
        const o = (py * size + px) * 4;
        // Land is a touch darker towards its lower right edge, like the light in the game.
        const lit = 1 + (0.5 - (px + py) / (2 * size)) * 0.12;
        const was = img.data[o + 3] / 255;
        for (let k = 0; k < 3; k++) img.data[o + k] = was ? img.data[o + k] * (1 - a) + rgb[k] * lit * a : rgb[k] * lit;
        img.data[o + 3] = Math.max(was, a) * 255;
      }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}

export interface HomeHandlers {
  onPlay(choice: NewGameChoice): void;
  onContinue(): void;
  onBuy(nodeId: string): void;
  /** The check-in challenge, which leaves the resort alone. */
  onChallenge(): void;
}

/**
 * The home screen (Pass 4 step 4): the archipelago with its missions laid out as a roadmap,
 * the player's experience, and the research that applies to every resort.
 */
export class HomeScreen {
  private el: HTMLElement;
  /** The mission sheet lives beside the home screen: its blur would trap a fixed overlay. */
  private sheet: HTMLElement;
  private view: HomeView = 'islands';
  private island = ISLANDS[0].id;
  private canContinue = false;
  private maps = new Map<string, string>();
  /** The mission (or 'sandbox') whose details are open, or null. */
  private detail: string | null = null;
  /** The upgrades chosen for it. */
  private picks: string[] = [];
  /** Install steps open (browsers without a prompt). */
  private howToInstall = false;

  constructor(
    root: HTMLElement,
    private profile: Profile,
    private h: HomeHandlers,
    private current: () => { name: string; when: string } | null,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'home';
    this.el.hidden = true;
    root.appendChild(this.el);
    this.sheet = document.createElement('div');
    this.sheet.className = 'home-sheet';
    root.appendChild(this.sheet);
    onInstallChange(() => this.refresh());
    const onClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-install]')) {
        if (installWay() === 'prompt') void promptInstall().then(() => this.render());
        else {
          this.howToInstall = true;
          this.render();
        }
        return;
      }
      // Close a detail sheet: its ✕, or a tap on the backdrop around it.
      if (t.closest('[data-close-sheet]') || t.classList.contains('m-backdrop')) {
        this.detail = null;
        this.howToInstall = false;
        return this.render();
      }
      const card = t.closest<HTMLElement>('[data-mission]');
      if (card) {
        this.detail = card.dataset.mission!;
        this.picks = this.profile.suggested();
        return this.render();
      }
      const up = t.closest<HTMLElement>('[data-pick]');
      if (up) return this.togglePick(up);
      const v = t.closest<HTMLElement>('[data-view]');
      if (v) {
        this.view = v.dataset.view as HomeView;
        return this.render();
      }
      const isl = t.closest<HTMLElement>('[data-island]');
      if (isl) {
        this.island = isl.dataset.island!;
        this.detail = null;
        return this.render();
      }
      const play = t.closest<HTMLElement>('[data-play-mission]');
      if (play) {
        const guide = this.sheet.querySelector<HTMLInputElement>('[data-tutorial]');
        this.detail = null;
        this.hide();
        return this.h.onPlay({ scenario: play.dataset.playMission!, tutorial: !!guide?.checked, bring: this.picks });
      }
      if (t.closest('[data-challenge]')) return this.h.onChallenge();
      if (t.closest('[data-sandbox]')) {
        this.detail = 'sandbox';
        this.picks = this.profile.suggested(true);
        return this.render();
      }
      if (t.closest('[data-play-sandbox]')) {
        this.detail = null;
        this.hide();
        return this.h.onPlay({ sandbox: true, bring: this.picks });
      }
      if (t.closest('[data-continue]')) {
        this.hide();
        return this.h.onContinue();
      }
      const at = t.closest<HTMLElement>('[data-arch]');
      if (at) {
        this.island = ARCHIPELAGOS.find((a) => a.id === at.dataset.arch)!.islands[0].island;
        return this.render();
      }
      const tab = t.closest<HTMLElement>('[data-branch]');
      if (tab) {
        this.branch = tab.dataset.branch as Branch;
        return this.render();
      }
      const buy = t.closest<HTMLElement>('[data-node]');
      if (buy) {
        const at = this.el.querySelector('.rt-scroll')?.scrollLeft ?? 0;
        this.h.onBuy(buy.dataset.node!);
        this.render();
        this.el.querySelector('.rt-scroll')?.scrollTo(at, 0);
        return;
      }
    };
    this.el.addEventListener('click', onClick);
    this.sheet.addEventListener('click', onClick);
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  /** Same shape as the old New Game dialog: `canContinue` offers a way back to the resort. */
  show(canContinue: boolean, guide = false, view: HomeView = 'islands'): void {
    this.canContinue = canContinue;
    this.view = view;
    this.guide = guide;
    this.render();
    this.el.hidden = false;
  }

  private guide = false;

  /** Esc: back to the resort, if there is one. */
  cancel(): boolean {
    if (!this.el.hidden && (this.detail || this.howToInstall)) {
      this.detail = null;
      this.howToInstall = false;
      this.render();
      return true;
    }
    if (this.el.hidden || !this.canContinue) return false;
    this.hide();
    this.h.onContinue();
    return true;
  }

  hide(): void {
    this.el.hidden = true;
    this.sheet.innerHTML = '';
  }

  refresh(): void {
    if (!this.el.hidden) this.render();
  }

  private render(): void {
    const p = this.profile;
    const cur = this.canContinue ? this.current() : null;
    const head = `<header class="home-head">
        <div><small>Island Resort Tycoon</small><h1>The Archipelago</h1></div>
        <div class="head-right">${installWay() === 'installed' ? '' : '<button class="install" data-install aria-label="Install the game" title="Install the game">⤓<span> Install</span></button>'}<div class="xp" title="Experience: spend it on research, or to invite regulars">⭐ <b>${p.xp}</b> XP</div></div>
      </header>
      <nav class="home-tabs" role="tablist">
        <button role="tab" data-view="islands" class="${this.view === 'islands' ? 'on' : ''}">Islands</button>
        <button role="tab" data-view="research" class="${this.view === 'research' ? 'on' : ''}">Research</button>
        <button role="tab" data-view="regulars" class="${this.view === 'regulars' ? 'on' : ''}">Regulars${p.regulars.length ? ` · ${p.regulars.length}` : ''}</button>
      </nav>
      ${cur ? `<button class="continue" data-continue>▸ Continue <b>${cur.name}</b> <span>${cur.when}</span></button>` : ''}`;
    this.el.innerHTML = `<div class="home-inner">${head}${this.view === 'islands' ? this.islandsHtml() : this.view === 'research' ? this.researchHtml() : albumHtml(this.profile.regulars)}</div>`;
    this.sheet.innerHTML = this.sheetHtml();
  }

  private islandsHtml(): string {
    const p = this.profile;
    const arch = archipelagoOf(this.island) ?? ARCHIPELAGOS[0];
    const archOpen = p.archipelagoOpen(arch.id);
    const points = p.points(arch.id);
    const maxPoints = SCENARIOS.filter((m) => arch.islands.some((i) => i.island === m.island)).length * 3;
    const isles = ISLANDS.filter((d) => arch.islands.some((i) => i.island === d.id)).map((d) => {
      const at = PLACES[d.id] ?? { x: 50, y: 50, w: 28 };
      if (!this.maps.has(d.id)) this.maps.set(d.id, minimap(d));
      const missions = SCENARIOS.filter((s) => s.island === d.id);
      const medals = missions.map((m) => p.best(m.id)).filter(Boolean).length;
      const open = p.islandOpen(d.id);
      const tag = open ? `${medals}/${missions.length} 🏅` : pointsToOpen(d.id) ? `🔒 ${pointsToOpen(d.id)} pts` : '🔒';
      return `<button class="isle ${this.island === d.id ? 'on' : ''} ${open ? '' : 'locked'}" data-island="${d.id}" style="left:${at.x}%;top:${at.y}%;width:${at.w}%">
        <img src="${this.maps.get(d.id)}" alt="" />
        <span><b>${d.name}</b> ${tag}</span>
      </button>`;
    }).join('');
    const tabs = `<nav class="arch-tabs" role="tablist">${ARCHIPELAGOS.map((a) => `<button role="tab" data-arch="${a.id}" class="${a.id === arch.id ? 'on' : ''}" aria-selected="${a.id === arch.id}">${p.archipelagoOpen(a.id) ? '' : '🔒 '}${a.name}</button>`).join('')}</nav>`;
    const up = p.nextUp();
    const upHtml = up && !this.canContinue ? `<button class="next-up" data-mission="${up.mission.id}"><span>${MEDAL_ICON[up.tier]}</span><div><small>Next up · ${islandDef(up.mission.island).name}</small><b>${up.mission.name}</b></div><i class="chev" aria-hidden="true">›</i></button>` : '';
    const gate = arch.opensAt && !archOpen ? `<p class="arch-lock">🔒 Opens at ${arch.opensAt.points} points in ${ARCHIPELAGOS.find((a) => a.id === arch.opensAt!.archipelago)!.name} (you have ${p.points(arch.opensAt.archipelago)})</p>` : '';
    const archHead = `<div class="arch-head"><div><b class="an">${arch.name}</b><small>${arch.theme}</small></div><div class="points" title="Bronze 1, silver 2, gold 3: your best medal on each mission">🏅 <span class="n">${points}</span> / ${maxPoints} points</div></div>`;
    const def = islandDef(this.island);
    const missions = SCENARIOS.filter((s) => s.island === def.id)
      .map((m) => {
        const st = p.missionState(m);
        const best = p.best(m.id);
        return `<button class="mission ${st.open ? '' : 'locked'}" data-mission="${m.id}">
          <span class="m-top"><b>${m.name}</b><span class="medals">${this.medalRow(m.id)}</span></span>
          <span class="m-sub"><em class="lvl ${m.level}">${LEVELS[m.level]}</em>${m.twist ? `<span title="${TWISTS[m.twist].text}">${TWISTS[m.twist].icon}</span>` : ''}${
            st.open ? `<span>${best ? `Best: ${MEDAL_NAMES[best]}` : duration(m.days)}</span>` : '<span class="lock">🔒 Locked</span>'
          }<i class="chev" aria-hidden="true">›</i></span>
        </button>`;
      })
      .join('');
    const sandbox = p.sandboxOpen
      ? `<button class="mission sandbox" data-sandbox><span class="m-top"><b>Sandbox</b></span><span class="m-sub"><span>Every building, 50,000 coins, no goals</span><i class="chev" aria-hidden="true">›</i></span></button>`
      : `<div class="mission sandbox locked"><span class="m-top"><b>Sandbox</b></span><span class="m-sub"><span class="lock">🔒 A medal on both beginner missions</span></span></div>`;
    const islandLock = p.islandOpen(def.id) || !archOpen ? '' : `<p class="lock-note">🔒 Opens at ${pointsToOpen(def.id)} points in ${arch.name} (you have ${points})</p>`;
    const challenge = '<button class="next-up ci-open" data-challenge><span>🛎️</span><div><small>Five minutes · no coins</small><b>Check-in challenge</b></div><i class="chev" aria-hidden="true">›</i></button>';
    return `${upHtml}${challenge}${tabs}${archHead}${gate}<div class="sea-map ${arch.id}">${isles}</div>
      <section class="island-card">
        <h2>${def.name} <small>${def.scale} island</small></h2>${islandLock}
        <p class="muted">${def.blurb}</p>
        <div class="missions">${missions}${def.id === 'coconutKey' ? sandbox : ''}</div>
      </section>`;
  }

  /** Take an upgrade or leave it; the sheet stays as it is around it. */
  private togglePick(b: HTMLElement): void {
    const id = b.dataset.pick!;
    const on = !this.picks.includes(id);
    const places = this.sheet.querySelector<HTMLElement>('[data-places]')!;
    if (on && this.picks.length >= UPGRADE_SLOTS) {
      places.textContent = 'Three at most: leave one first';
      places.classList.remove('full');
      void places.offsetWidth;
      places.classList.add('full');
      return;
    }
    this.picks = on ? [...this.picks, id] : this.picks.filter((x) => x !== id);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    places.classList.remove('full');
    places.textContent = placesText(this.picks.length);
    this.sheet.querySelector('[data-with]')!.textContent = this.withText();
  }

  private withText(): string {
    const names = this.picks.map((id) => upgradeNode(id).name);
    return names.length ? `with ${names.join(', ').replace(/, ([^,]*)$/, ' and $1')}` : 'without upgrades';
  }

  /** The right side of the sheet: what comes along. */
  private bringHtml(sandbox: boolean): string {
    const mine = UPGRADES.map((u) => u.id).filter((id) => sandbox || this.profile.research.done.has(id));
    const none = '<p class="up-none">Some research topics are upgrades: you’ll bring up to three to each resort.</p>';
    const own = this.profile.designs.filter((d) => !isStarter(d)).length;
    return `<div class="m-bring ${mine.length ? '' : 'none'}">${mine.length ? pickHtml(mine, this.picks, UPGRADES.length) : none}${own ? `<p class="up-none">🛏️ Your room designs come along too</p>` : ''}</div>`;
  }

  private goHtml(attr: string): string {
    const any = this.detail === 'sandbox' || UPGRADES.some((u) => this.profile.research.done.has(u.id));
    return `<button class="go" ${attr}>Play${any ? `<small data-with>${this.withText()}</small>` : ''}</button>`;
  }

  private medalRow(id: string): string {
    const p = this.profile;
    return MEDALS.map((t) => `<span class="m ${p.hasMedal(id, t) ? 'won' : ''}" title="${MEDAL_NAMES[t]}">${MEDAL_ICON[t]}</span>`).join('');
  }

  /** The mission's full card (or the install steps), over the home screen. */
  private sheetHtml(): string {
    if (this.howToInstall) {
      const way = installWay();
      const steps = INSTALL_STEPS[way === 'ios' ? 'ios' : 'manual'];
      return `<div class="m-backdrop"><section class="m-sheet" role="dialog" aria-label="Install the game">
        <button class="x" data-close-sheet aria-label="Close">✕</button>
        <h2>Install the game</h2>
        <p class="muted">Play from your home screen, full screen and offline.</p>
        <ol class="steps">${steps.map((x) => `<li>${x}</li>`).join('')}</ol>
      </section></div>`;
    }
    if (this.detail === 'sandbox')
      return `<div class="m-backdrop"><section class="m-sheet wide" role="dialog" aria-label="Sandbox">
        <button class="x" data-close-sheet aria-label="Close">✕</button>
        <h2>Sandbox</h2>
        <div class="m-cols one"><div class="m-about"><p>Every building, 50,000 coins and no medals. A good place to try any upgrade before you research it.</p></div>${this.bringHtml(true)}</div>
        <div class="m-go">${this.goHtml('data-play-sandbox')}</div>
      </section></div>`;
    const m = this.detail ? SCENARIOS.find((x) => x.id === this.detail) : undefined;
    if (!m) return '';
    const p = this.profile;
    const st = p.missionState(m);
    const extras = [
      m.kit?.length ? `Includes ${m.kit.map((k) => BUILDINGS[k].name).join(', ')}` : '',
      m.needsResearch?.length ? `Needs ${m.needsResearch.map((id) => NODES.find((n) => n.id === id)?.name ?? id).join(', ')}` : '',
      m.prebuilt ? 'Starts with an old resort' : '',
      m.twist ? `${TWISTS[m.twist].icon} ${TWISTS[m.twist].name}: ${TWISTS[m.twist].text}` : '',
      m.kitTopics?.length ? `Lends you ${m.kitTopics.map((id) => NODES.find((n) => n.id === id)!.name).join(', ')}` : '',
    ].filter(Boolean);
    const gift = m.gift ? NODES.find((n) => n.id === m.gift) : undefined;
    const goals = MEDALS.map((t) => {
      const won = p.hasMedal(m.id, t);
      const xp = won ? `${REPEAT_XP[t]} XP again` : `${FIRST_XP[t]} XP`;
      return `<li class="${won ? 'won' : ''}"><span class="mi">${MEDAL_ICON[t]}</span><span>${m.medals[t].map((g) => g.label).join('<br>')}</span><small>${won ? '✓ ' : ''}${xp}</small></li>`;
    }).join('');
    return `<div class="m-backdrop"><section class="m-sheet wide" role="dialog" aria-label="${m.name}">
      <button class="x" data-close-sheet aria-label="Close">✕</button>
      <h2>${m.name}</h2>
      <p class="m-meta"><em class="lvl ${m.level}">${LEVELS[m.level]}</em><span>${islandDef(m.island).name}</span><span>${duration(m.days)}</span><span>${m.startMoney.toLocaleString('en-US')} coins</span></p>
      <div class="m-cols"><div class="m-about"><p>${m.blurb}</p>
      ${extras.length ? `<p class="chips">${extras.map((x) => `<span>${x}</span>`).join('')}</p>` : ''}
      <ul class="goals">${goals}</ul>
      ${gift ? `<p class="gift">🎁 First medal: <b>${gift.name}</b> research ${p.best(m.id) ? '✓' : 'for free'}</p>` : ''}</div>${st.open ? this.bringHtml(false) : ''}</div>
      ${
        st.open
          ? `<div class="m-go"><label class="guide"><input type="checkbox" data-tutorial ${this.guide ? 'checked' : ''} /> Show me how to play</label>
             ${this.goHtml(`data-play-mission="${m.id}"`)}</div>`
          : `<p class="lock">🔒 ${st.reason}</p>`
      }
    </section></div>`;
  }

  private branch: Branch = 'rooms';

  private researchHtml(): string {
    const nodes = this.profile.nodes;
    return `<p class="muted research-note">Counts for every resort. Topics marked Upgrade are different: you bring three. Medals earn the most XP.</p>${tabsHtml(nodes, this.branch)}${treeHtml(nodes, this.branch)}`;
  }
}
