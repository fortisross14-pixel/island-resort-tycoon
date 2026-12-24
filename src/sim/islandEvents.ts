import type { Sim } from './sim';

/** Island events (Pass 9): now and then something happens, and you pick what to do about it. */
export interface Outcome {
  /** What happened, in one short line. */
  say: string;
  coins?: number;
  /** Extra parties on this month's ferries. */
  parties?: number;
  /** Mood of everyone staying. */
  mood?: number;
  /** Fun meter of everyone staying. */
  fun?: number;
  research?: number;
  /** For the rest of the month: supplies cost this many times as much. */
  supplies?: number;
  noBeach?: boolean;
}

export interface Choice {
  label: string;
  /** What it does, in a few words. */
  hint: string;
  cost?: number;
  /** Chance of `win`; 1 when there's no gamble. */
  odds?: number;
  win: Outcome;
  lose?: Outcome;
}

export interface IslandEvent {
  id: string;
  icon: string;
  title: string;
  text: string;
  when?: (sim: Sim) => boolean;
  choices: Choice[];
}

const has = (kind: string) => (s: Sim) => s.world.buildings.some((b) => b.kind === kind);
const staying = (s: Sim) => s.guests.filter((g) => g.roomId !== null).length;

export const ISLAND_EVENTS: IslandEvent[] = [
  {
    id: 'cruise',
    icon: '🛳️',
    title: 'Cruise ship on the horizon',
    text: 'The captain is looking for a stop. Have you got rooms free?',
    choices: [
      { label: 'Wave them in', hint: '3 more parties', cost: 400, win: { say: 'Three parties from the cruise are on the next ferry', parties: 3 } },
      { label: 'Not today', hint: 'No change', win: { say: 'The ship sails on' } },
    ],
  },
  {
    id: 'film',
    icon: '🎬',
    title: 'A film crew wants your beach',
    text: 'They pay well, but nobody else gets on the sand this month.',
    when: (s) => s.world.beachTiles().length > 0,
    choices: [
      { label: 'Roll cameras', hint: '+2,200 coins, beach closed', win: { say: 'Lights, camera, coins', coins: 2200, noBeach: true } },
      { label: 'The beach is for guests', hint: 'Guests are pleased', win: { say: 'Guests heard about it and love you for it', mood: 5 } },
    ],
  },
  {
    id: 'powerCut',
    icon: '💡',
    title: 'Power cut!',
    text: 'The whole island is dark.',
    when: (s) => staying(s) >= 3,
    choices: [
      { label: 'Rent a generator', hint: 'Safe', cost: 700, win: { say: 'The lights are back on' } },
      { label: 'Candles and a guitar', hint: '6 in 10: a magic night', odds: 0.6, win: { say: 'The best night of the season', mood: 9, fun: 20 }, lose: { say: 'Cold showers. Nobody sang', mood: -8 } },
    ],
  },
  {
    id: 'turtles',
    icon: '🐢',
    title: 'Turtles are nesting',
    text: 'Right on your beach. They need peace for a month.',
    when: (s) => s.world.beachTiles().length > 0,
    choices: [
      { label: 'Rope it off', hint: 'Beach closed, 6 research', win: { say: 'Biologists thank you with their notes', research: 6, noBeach: true, mood: 3 } },
      { label: 'Keep the beach open', hint: 'Some guests mind', win: { say: 'The turtles moved on, and some guests noticed', mood: -4 } },
    ],
  },
  {
    id: 'festival',
    icon: '🎉',
    title: 'Village festival',
    text: 'The village asks if the resort wants to join in.',
    when: (s) => staying(s) >= 3,
    choices: [
      { label: 'Sponsor the band', hint: 'Fun for everyone', cost: 600, win: { say: 'Everyone danced until late', mood: 7, fun: 35 } },
      { label: 'Send best wishes', hint: 'No change', win: { say: 'You can hear the drums from the pier' } },
    ],
  },
  {
    id: 'strike',
    icon: '📦',
    title: 'Supply boat strike',
    text: 'No deliveries this month.',
    when: (s) => s.world.buildings.some((b) => ['snackBar', 'buffet', 'beachBar'].includes(b.kind)),
    choices: [
      { label: 'Buy from the fishermen', hint: 'Fresh and popular', cost: 650, win: { say: 'The catch of the day was a hit', mood: 4 } },
      { label: 'Pay the black market', hint: 'Supplies cost double', win: { say: 'It’s expensive, but the kitchens are open', supplies: 2 } },
    ],
  },
  {
    id: 'celebrity',
    icon: '🕶️',
    title: 'A famous singer is in town',
    text: 'One photo at your resort could go around the world.',
    when: (s) => s.rating >= 3,
    choices: [
      { label: 'Throw a party for them', hint: '7 in 10: 5 more parties', cost: 900, odds: 0.7, win: { say: 'The photo went viral: bookings are flooding in', parties: 5, mood: 4 }, lose: { say: 'They slept through it' } },
      { label: 'Leave them in peace', hint: '1 more party', win: { say: 'They told a friend about the quiet', parties: 1 } },
    ],
  },
  {
    id: 'treasure',
    icon: '🗺️',
    title: 'An old map in a bottle',
    text: 'It washed up by the pier. X marks the spot, somewhere in the jungle.',
    choices: [
      { label: 'Start digging', hint: '4 in 10: treasure', cost: 250, odds: 0.4, win: { say: 'A chest of old silver!', coins: 2400 }, lose: { say: 'A very deep hole' } },
      { label: 'Make it a game for guests', hint: 'Fun for everyone', win: { say: 'Guests spent days looking for it', fun: 25, mood: 3 } },
    ],
  },
  {
    id: 'inspector',
    icon: '📋',
    title: 'Surprise inspection',
    text: 'The tourism board is here with a clipboard.',
    choices: [
      { label: 'Fix things overnight', hint: 'A sure pass', cost: 500, win: { say: 'Passed with praise', research: 4 } },
      { label: 'Show them around as it is', hint: '5 in 10: a prize or a fine', odds: 0.5, win: { say: 'They loved it: a tourism grant', coins: 1200 }, lose: { say: 'A fine for loose railings', coins: -700 } },
    ],
  },
  {
    id: 'scientists',
    icon: '🔬',
    title: 'Marine biologists need a base',
    text: 'They would stay for free and share what they learn.',
    when: has('researchOffice'),
    choices: [
      { label: 'Host them', hint: '10 research', cost: 500, win: { say: 'Your office is full of new ideas', research: 10 } },
      { label: 'Charge them rent', hint: '+900 coins', win: { say: 'They paid, a bit grumpily', coins: 900 } },
    ],
  },
];

export function eventById(id: string): IslandEvent | undefined {
  return ISLAND_EVENTS.find((e) => e.id === id);
}
