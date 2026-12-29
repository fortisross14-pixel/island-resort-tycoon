import { KEYS, store } from '../store';

/**
 * The guide: five short lessons that follow what the player actually does. Each step is one
 * instruction and one line on why it matters, and the control it needs pulses, one tap at a time.
 * The first lesson runs with a first game; each lesson offers the next, and all of them can be
 * started from the menu in any resort. Skipping is always one tap.
 */
export interface CoachState {
  paths: number;
  rooms: number;
  /** Main Buildings standing (0 or 1). */
  hotel: number;
  food: number;
  fun: number;
  decor: number;
  /** Counted since the page opened. */
  arrivals: number;
  checkIns: number;
  /** The month is over and its report is up. */
  night: boolean;
  nights: number;
  /** Topics researched. */
  topics: number;
  /** All room prices, to notice a change. */
  prices: string;
  /** Saves of room designs, new ones included. */
  designs: number;
  /** Rooms that still have an older version of their design. */
  older: number;
  /** Hearts won since the page opened, and special boats booked. */
  hearts: number;
  boats: number;
  /** What is on screen. */
  tab: string;
  view: string;
  ratings: boolean;
  wants: boolean;
  goals: boolean;
  roomPanel: boolean;
  designer: boolean;
  /** Changes not saved yet in the room designer. */
  edited: boolean;
  /** A full-screen editor is open, so the guide floats above it. */
  editor: boolean;
  /** This resort has research to do, and goals to reach. */
  hasResearch: boolean;
  hasGoals: boolean;
}

export interface Step {
  text: string;
  why: string;
  /** Controls on the way there, first to last: the last one on screen pulses. */
  target?: string[];
  /** Ticked off by playing; `from` is how things stood when the lesson began. */
  done?: (s: CoachState, from: CoachState) => boolean;
  /** Can be passed with "Got it": things to read, or that may cost too much right now. */
  next?: boolean;
  /** Left out when it makes no sense in this resort. */
  when?: (s: CoachState) => boolean;
}

export type LessonId = 'first' | 'happy' | 'business' | 'seasons' | 'design';
export interface Lesson {
  id: LessonId;
  name: string;
  about: string;
  steps: Step[];
}

const dock = (tab: string) => `[data-dock="${tab}"]`;
const cat = (id: string) => `.cats [data-cat="${id}"]`;
const card = (name: string) => `.card[aria-label="${name}"]`;
const view = (id: string) => `[data-bview="${id}"]`;

const PATH: Step = {
  text: 'Draw a footpath from the dock',
  why: 'Guests only go where a path leads. Drag on the map to draw it.',
  target: [dock('build'), cat('paths'), card('Footpath')],
  done: (s, from) => s.paths - from.paths >= 3 || (from.rooms > 0 && s.rooms > 0),
};
const MONTH: Step[] = [
  {
    text: 'Press play and wait for the ferry',
    why: 'It brings new guests early each month. Until you press play, the clock stands still.',
    target: ['[data-play]'],
    done: (s, from) => s.arrivals > from.arrivals,
  },
  {
    text: 'Open Guests and drag a party onto a room',
    why: 'Or tap Check in. The number says how well the room suits them: higher means better reviews.',
    target: [dock('guests')],
    done: (s, from) => s.checkIns > from.checkIns,
  },
  {
    text: 'Let the month play out',
    why: 'Then comes the report. Choose a boat there: it brings more guests next month.',
    done: (s, from) => s.nights > from.nights && !s.night,
  },
];
const FIRST: Step[] = [
  PATH,
  { text: 'Put a Basic room beside the path', why: 'If a red sign shows, the path doesn’t reach it yet.', target: [dock('build'), cat('rooms'), card('Basic')], done: (s) => s.rooms >= 1 },
  { text: 'Add a Snack Bar', why: 'Guests get hungry, and hungry guests leave bad reviews.', target: [dock('build'), cat('food'), card('Snack Bar')], done: (s) => s.food >= 1 },
  ...MONTH,
];
/** Missions about the Main Building start with the hotel instead of a Basic room. */
const FIRST_HOTEL: Step[] = [
  PATH,
  { text: 'Draw your Main Building beside the path', why: 'It holds bedrooms, restaurants and more under one roof.', target: [dock('build'), cat('rooms'), card('Main Building')], done: (s) => s.hotel >= 1 },
  { text: 'Put a bedroom inside', why: 'In Rooms, pick one of your designs and tap where it goes. Tap the building to go back in.', target: ['.int:not(.des) [data-tab="rooms"]'], done: (s) => s.rooms >= 1 },
  { text: 'Now somewhere to eat', why: 'Draw a Buffet inside, or build a Snack Bar outside. Hungry guests leave bad reviews.', done: (s) => s.food >= 1 },
  ...MONTH,
];

export const LESSONS: Lesson[] = [
  { id: 'first', name: 'First guests', about: 'Paths, rooms, food and your first ferry', steps: FIRST },
  {
    id: 'happy',
    name: 'Happy guests',
    about: 'Room fit, prices, neighbours, trips and ratings',
    steps: [
      { text: 'Tap one of your room buildings', why: 'Its panel says who it suits, and what would make it better.', done: (s) => s.roomPanel, when: (s) => s.rooms > 0 },
      { text: 'Choose its price a night', why: 'A higher price earns more, but guests like good value.', target: ['.panel .prices'], done: (s, from) => s.prices !== from.prices, next: true, when: (s) => s.rooms > 0 },
      { text: 'See what guests want', why: 'Each kind of guest has a budget, a room class and wishes of its own.', target: [dock('guests'), '[data-guide]'], done: (s) => s.wants },
      { text: 'Think about the neighbours', why: 'Calm and lively guests clash next door. Put the same kind together: the map shows how they’d feel.', next: true },
      { text: 'Tap the star to see your ratings', why: 'Reviews set them, and a good rating brings more guests.', target: ['[data-ratings]'], done: (s) => s.ratings },
      { text: 'Place two decorations near a room', why: 'A prettier spot suits guests better, and you can charge more there.', target: [dock('build'), cat('decor'), card('Palm Tree')], done: (s, from) => s.decor - from.decor >= 2 },
      { text: 'Give them something to do', why: 'Tap ⓘ on a card to read about it. Save up if it costs too much now.', target: [dock('build'), cat('fun')], done: (s, from) => s.fun > from.fun, next: true },
      { text: 'Offer a trip when you can', why: 'Like yoga or a jungle hike. Plan it in Business, with a guide. Guests rate the trip they took.', target: [dock('plan'), view('plan')], next: true },
    ],
  },
  {
    id: 'business',
    name: 'Run the business',
    about: 'Money, staff, research and goals',
    steps: [
      { text: 'Open Business, then Finances', why: 'It shows what earns money and what costs it.', target: [dock('plan'), view('finances')], done: (s) => s.tab === 'plan' && s.view === 'finances' },
      { text: 'Look at your staff in People', why: 'Maintenance cleans and repairs, operations run activities, security are lifeguards.', target: [dock('plan'), view('people')], done: (s) => s.tab === 'plan' && s.view === 'people' },
      { text: 'Hire only when you need to', why: 'Wages are paid every month. More rooms need more maintenance.', next: true },
      { text: 'Open Research', why: 'Topics unlock new buildings and better rooms.', target: [dock('plan'), view('research')], done: (s) => s.tab === 'plan' && s.view === 'research', when: (s) => s.hasResearch },
      { text: 'Spend XP on a topic', why: 'Medals pay the most XP. Not enough yet? Come back later.', done: (s, from) => s.topics > from.topics, next: true, when: (s) => s.hasResearch },
      { text: 'Check your goals', why: 'You pick one for each season of three months. Medals open new islands.', target: [dock('goals')], done: (s) => s.goals, when: (s) => s.hasGoals },
    ],
  },
  {
    id: 'seasons',
    name: 'Seasons and regulars',
    about: 'Hearts, boats, season goals and guests you know by name',
    steps: [
      { text: 'Look at your season goal', why: 'A season is three months. You choose its goal, and reaching it earns XP for research.', target: [dock('goals')], done: (s) => s.goals, when: (s) => s.hasGoals },
      { text: 'Earn a heart: check a party in yourself', why: 'Give them a great room. If they leave happy, you get a heart. Auto earns none.', target: [dock('guests')], done: (s, from) => s.hearts > from.hearts, next: true },
      { text: 'Book a boat in the monthly report', why: 'Hearts pay for the best ones. Most ask for something, and thank you with coins and hearts.', target: ['[data-play]'], done: (s, from) => s.boats > from.boats, next: true },
      { text: 'Look for the ✓ while you drag a guest', why: 'It marks the rooms that give a boat’s guests, or a regular, what they asked for.', next: true },
      { text: 'Make a regular', why: 'Once a season, a guest you delight becomes one. Each asks for one thing and gives one back.', next: true },
      { text: 'Invite your regulars to any resort', why: 'It costs 10 XP, or nothing when they write to you. Meet them all on the home screen.', next: true },
      { text: 'Bring three upgrades to a new resort', why: 'Pick them on the mission’s card to suit its goals. That’s how most golds are won.', next: true, when: (s) => s.hasResearch },
    ],
  },
  {
    id: 'design',
    name: 'Design your rooms',
    about: 'The room designer, and updating what you built',
    steps: [
      { text: 'Open the Room designer', why: 'Design a room once, then build it as often as you like.', target: [dock('build'), cat('rooms'), card('Room designer')], done: (s) => s.designer },
      { text: 'Add a piece of furniture', why: 'Pick one and tap a free tile. Space, a bathroom and comfort raise the class.', target: [dock('build'), cat('rooms'), card('Room designer'), '.des [data-tab="items"]'], done: (s, from) => s.edited || s.designs > from.designs },
      { text: 'Save your design', why: 'Set its name and price here too. Designing is free: you pay when you build.', target: [dock('build'), cat('rooms'), card('Room designer'), '.des [data-save]'], done: (s, from) => s.designs > from.designs },
      { text: 'Close the designer', why: 'They’re the first cards in Rooms, and in the Main Building. They come to new resorts too.', target: ['.des [data-close]'], done: (s) => !s.designer },
      { text: 'Tap a building with an orange arrow', why: 'It has the older version. Update it for the difference in price, or leave it.', done: (s) => s.older === 0, next: true, when: (s) => s.older > 0 },
      { text: 'Build a room from one of your designs', why: 'Want a second version? “Copy as a new design” keeps the first one.', target: [dock('build'), cat('rooms')], done: (s, from) => s.rooms > from.rooms, next: true },
    ],
  },
];

/** The next step still to do, from `i` on; `steps.length` when the lesson is over. */
export function nextStep(steps: Step[], i: number, s: CoachState, from: CoachState): number {
  while (i < steps.length && ((steps[i].when && !steps[i].when!(s)) || steps[i].done?.(s, from))) i++;
  return i;
}

export interface CoachHost {
  state(): CoachState;
  /** This mission is about the Main Building. */
  hotel(): boolean;
  /** A lesson begins (the clock stops) or ends. */
  onStart(): void;
  onEnd(skipped: boolean): void;
}

export class Coach {
  private el: HTMLElement;
  private list: HTMLElement;
  private lesson: Lesson | null = null;
  private steps: Step[] = [];
  private step = 0;
  private from!: CoachState;
  /** The lesson just finished, while its card offers the next one. */
  private offer: Lesson | null = null;
  private timer = 0;
  private pulsing: Element | null = null;

  constructor(
    private root: HTMLElement,
    private host: CoachHost,
  ) {
    this.el = document.createElement('div');
    this.el.className = 'coach glass';
    this.el.hidden = true;
    this.el.setAttribute('role', 'status');
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-skip]')) return this.finish(true);
      if (t.closest('[data-next]')) return this.go(this.step + 1);
      const l = t.closest<HTMLElement>('[data-lesson]');
      if (l) return this.start(l.dataset.lesson as LessonId);
      if (t.closest('[data-later]')) this.hide();
    });
    root.appendChild(this.el);
    this.list = document.createElement('div');
    this.list.className = 'm-backdrop';
    this.list.hidden = true;
    this.list.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const l = t.closest<HTMLElement>('[data-lesson]');
      if (l) return this.start(l.dataset.lesson as LessonId);
      if (t === this.list || t.closest('[data-close-sheet]')) this.closeList();
    });
    root.appendChild(this.list);
    // Panels and popovers move down to make room for it on small screens.
    new ResizeObserver(() => root.style.setProperty('--coach-h', `${this.el.offsetHeight}px`)).observe(this.el);
  }

  private static get marks(): string[] {
    return (store.get(KEYS.coach) ?? '').split(',').filter(Boolean);
  }

  /** Met the guide before, finished or skipped. */
  static get seen(): boolean {
    return Coach.marks.length > 0;
  }

  private static mark(m: string): void {
    if (!Coach.marks.includes(m)) store.set(KEYS.coach, [...Coach.marks, m].join(','));
  }

  get active(): boolean {
    return this.lesson !== null;
  }

  start(id: LessonId = 'first'): void {
    this.closeList();
    this.offer = null;
    this.lesson = LESSONS.find((l) => l.id === id)!;
    this.steps = id === 'first' && this.host.hotel() ? FIRST_HOTEL : this.lesson.steps;
    this.host.onStart();
    this.from = this.host.state();
    this.step = 0;
    clearInterval(this.timer);
    // Opening a menu tells nobody, so look a few times a second while a lesson runs.
    this.timer = window.setInterval(() => this.update(), 250);
    this.go(0);
  }

  /** Re-check the current step against the game; passes over any already done. */
  update(): void {
    if (!this.lesson) return;
    const s = this.host.state();
    this.el.classList.toggle('over', s.editor);
    const at = nextStep(this.steps, this.step, s, this.from);
    if (at !== this.step) return this.go(at);
    this.point();
  }

  private go(i: number): void {
    this.step = nextStep(this.steps, i, this.host.state(), this.from);
    if (this.step >= this.steps.length) return this.finish(false);
    this.render();
    this.point();
  }

  /** End the lesson: skipped, or done and offering the next. */
  finish(skipped = true): void {
    if (this.offer) this.hide();
    if (!this.lesson) return;
    const done = this.lesson;
    this.lesson = null;
    clearInterval(this.timer);
    Coach.mark(skipped ? 'skip' : done.id);
    this.offer = skipped ? null : done;
    this.point();
    this.render();
    this.host.onEnd(skipped);
  }

  private hide(): void {
    this.offer = null;
    this.render();
  }

  /** All lessons, from the menu. */
  openList(): void {
    const done = Coach.marks;
    const items = LESSONS.map(
      (l) => `<button class="lesson" data-lesson="${l.id}"><b>${l.name}</b><small>${l.about}</small><span>${done.includes(l.id) ? '✓ Done' : 'Start ›'}</span></button>`,
    ).join('');
    this.list.innerHTML = `<section class="m-sheet" role="dialog" aria-label="Guide"><button class="x" data-close-sheet aria-label="Close">✕</button>
      <h2>Guide</h2><p class="muted">Short lessons in your own resort. The clock stops when one starts.</p>${items}</section>`;
    this.list.hidden = false;
    this.list.querySelector<HTMLElement>('[data-lesson]')!.focus();
  }

  /** True if the list was open. */
  closeList(): boolean {
    const was = !this.list.hidden;
    this.list.hidden = true;
    return was;
  }

  /** Pulse the furthest control on the way that is on screen, unless it is already chosen. */
  private point(): void {
    let at: Element | null = null;
    for (const sel of (this.lesson && this.steps[this.step]?.target) || []) {
      const el = this.root.querySelector<HTMLElement>(sel);
      if (el?.offsetParent) at = el;
    }
    if (at?.matches('.on, .active')) at = null;
    // Placed with a finger: the Build button is what's left to tap.
    const yes = this.root.querySelector<HTMLButtonElement>('[data-confirm]');
    const way = (this.lesson && this.steps[this.step]?.target) || [];
    if (this.root.classList.contains('placing') && way.includes(dock('build'))) {
      const holding = way.some((sel) => sel.startsWith('.card') && this.root.querySelector(sel)?.classList.contains('active'));
      if (yes?.offsetParent && !yes.disabled) at = yes;
      // Still holding the last thing: Build brings the cards back.
      else if (!holding) at = this.root.querySelector(dock('build'));
    }
    if (at === this.pulsing && (!at || at.classList.contains('coach-target'))) return;
    this.pulsing?.classList.remove('coach-target');
    this.pulsing = at;
    if (!at) return;
    at.classList.add('coach-target');
    if (at.matches('.card, .prices')) at.scrollIntoView({ block: 'nearest', inline: 'center' });
  }

  private render(): void {
    this.root.classList.toggle('coaching', !!(this.lesson || this.offer));
    if (!this.lesson && !this.offer) {
      this.el.hidden = true;
      return;
    }
    this.el.hidden = false;
    if (this.lesson) {
      const st = this.steps[this.step];
      this.el.innerHTML = `<span class="coach-n">${this.step + 1}/${this.steps.length}</span><span class="coach-t">${st.text}<small>${st.why}</small></span>
        <span class="coach-b">${st.next ? '<button class="go" data-next>Got it</button>' : ''}<button data-skip>Skip</button></span>`;
    } else {
      const next = LESSONS[LESSONS.indexOf(this.offer!) + 1];
      this.el.classList.remove('over');
      this.el.innerHTML = `<span class="coach-n">✓</span><span class="coach-t">${this.offer!.name}: done!<small>${next ? `Next: ${next.name}. ${next.about}.` : 'That’s the whole guide. Enjoy your islands!'}</small></span>
        <span class="coach-b">${next ? `<button class="go" data-lesson="${next.id}">Go on</button><button data-later>Later</button>` : '<button class="go" data-later>Close</button>'}</span>`;
    }
    this.el.classList.remove('bump');
    void this.el.offsetWidth;
    this.el.classList.add('bump');
  }
}
