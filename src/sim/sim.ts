import { FOODIE_HEARTS, FRIENDS, INVITE_XP, REGULARS_MAX, REGULAR_MOOD, TIP, WRITER_REVIEWS, meetRegular, type Regular } from './regulars';
import { dateText, dayOfMonth, duration } from './calendar';
import { UPGRADES, UPGRADE_SLOTS, isUpgrade } from './upgrades';
import { extraPoints, isStarter, lodgeOf, startingDesigns, tidyMarks, updateRooms } from './designs';
import { HOTEL_KINDS, ITEMS, editCost, type ItemKind, summarise, topicsAdded, validInterior, type Interior, type Side } from './mainBuilding';
import { BUILDINGS } from './buildings';
import { AUTO_PENALTY, accessOf, matchScore, roomTier, sumNotes, wishMet, type Match, type MatchNote, type Matchable, type Wish } from './match';
import {
  DECAY,
  DEFAULT_PRICE,
  FAR_FACTOR,
  FAR_TILES,
  LINE_PATIENCE,
  NAP_REST,
  SUPPLIES_SHARE,
  roomRateOf,
  NEEDS,
  STROLL_FUN,
  buyChance,
  lowestNeed,
  priceOf,
  type Meters,
  type PriceStep,
  type VenueDef,
  VENUES,
} from './needs';
import { PathGraph, UNREACHABLE } from './pathGraph';
import { NODES, OFFICE_POINTS, Research, nodeFor, type ResearchState } from './research';

/** Experience a Research Office adds each month once research lives on the home screen. */
const OFFICE_XP = 2;
/** Welcome Center extras, per person. */
const WELCOME_DRINK = 3;
const WELCOME_LEI = 2;
import { categoryRating, rating, reviewText, starsFor, type Memory, type Review } from './reviews';
import {
  AppealMap,
  BASE_WEAR,
  MAINTENANCE_COST,
  MAINTENANCE_NAMES,
  MAINTENANCE_WEAR,
  addScore,
  emptyScores,
  overallScore,
  scoreOf,
  wearPenalty,
  type CategoryScores,
  type MaintenanceLevel,
} from './ratings';
import { RATING_CATEGORIES, ratingOf, type RatingCategory } from './buildings';
import { WELCOME_LEVELS, conditionOf } from './world';
import {
  BOAT_AT, BOAT_PATIENCE, HEARTS_MAX, HEART_MATCH, HEART_MOOD, THANKS, berthsAt, boatDef, boatManifest, boatParties, canPay, drawOffers, freshHarbour, getOn,
  type BoatDef, type BoatTrip, type Harbour,
} from './boats';
import { COVERS, GREET, caretaker, candidates, hubTask, postTask, type Candidate, type Role, type Worker } from './staff';
import {
  GATHER_LEAD,
  SIGNUP_LEAD,
  SLOTS,
  SLOT_START,
  activityOf,
  activityPrice,
  interestOf,
  landmarksOn,
  routeQuality,
  tripMinutes,
  type Slot,
  routeScale,
} from './activities';
import { Campaign, type CampaignState, scenarioDef } from './scenario';
import { Rng } from './rng';
import { FIRST_GOAL, MORE_XP, SEASON_MONTHS, drawGoals, freshSeason, freshTally, goalProgress, groupAround, lastMonth, type Season, type SeasonGoal } from './season';
import { eventById, ISLAND_EVENTS, type IslandEvent, type Outcome } from './islandEvents';
import { MODULES, hasModule } from './modules';
import { spotOf, type Spot } from './spots';
import { skyAt, skyPull, spellOf, type Sky, type Spell } from './weather';
import { floorsOf, type Building, type Result, type Tile, type World } from './world';
import { ELEVATOR_ABOVE, MAX_FLOORS_EARLY, MAX_FLOORS_RESEARCHED, ROOMS_PER_FLOOR, type BuildingKind } from './buildings';

/**
 * The living resort: the day clock, the morning ferry, check-in (M3), and guests
 * walking the footpaths to fill their needs and spend money (M4), and the nightly
 * accounts, reviews and star rating (M5). Runs at a fixed tick, separate from drawing (GDD risk mitigation for
 * many guests on phones). Pure TypeScript, so it runs headless in tests.
 *
 * Time units: "sim seconds" drive movement (one real second at 1x speed);
 * "game minutes" drive the schedule. One game hour = 12.5 sim seconds, so the
 * 07:00–23:00 day lasts 200 s, inside the GDD's 3–4 minutes.
 */

export const TICK = 0.05;
export const SECONDS_PER_GAME_HOUR = 12.5;
export const MINUTES_PER_SECOND = 60 / SECONDS_PER_GAME_HOUR;
export const DAY_START = 7 * 60;
export const DAY_END = 23 * 60;
/** Schedule minutes for one of a month's 30 nights. */
const NIGHT_MINUTES = (DAY_END - DAY_START) / 30;
export const FERRY_ARRIVES = 8 * 60;
/** Earliest time the ferry leaves; it also waits until everyone waiting has boarded. */
export const FERRY_LEAVES = 9 * 60 + 30;
/** Pass 8 automation: guests on the island at once to unlock auto-assign, rooms for auto-hire. */
export const AUTO_ASSIGN_GUESTS = 20;
export const AUTO_MAINTENANCE_ROOMS = 10;
/** How long the ferry stays at the pier on each run (schedule minutes, about two days). */
export const FERRY_DWELL = 90;
export const EVENING = 21 * 60;
export const FERRY_TRAVEL_SECONDS = 6;
export const UNLOAD_INTERVAL = 0.45;
export const WALK_SPEED = 1.4; // tiles per sim second
export const ROOMS_PER_BUILDING = 2;
/** Parties on the island at once (a couple is one party of two). */
export const MAX_GUESTS = 150;
/** How long a party waits on the pier for a room before giving up (2 game hours). */
export const PATIENCE_SECONDS = 2 * SECONDS_PER_GAME_HOUR;
/** Places that come alive in the evening. */
const LATE = new Set<BuildingKind>(['beachBar', 'beachClub', 'nightclub', 'fineDining']);
/** Timer value meaning "inside until morning". */
const OVERNIGHT = 1e9;

export type GuestType = 'backpacker' | 'couple' | 'family' | 'wellness' | 'party' | 'vip' | 'business';

export interface GuestTypeDef {
  name: string;
  /** People in the party, [min, max]; they share one room. */
  size: [number, number];
  /** Nights they usually stay (calendar nights); now and then a party stays up to 30. */
  nights: [number, number];
  /** Budget per calendar night in coins (Pass 6: rooms are billed night by night). */
  budget: [number, number];
  /** Coins the whole party will spend on the island in a stay (topped up each month). */
  spend: [number, number];
  /** Room tier their budget expects (1 = Basic Rooms … 4 = Suites). */
  tier: number;
  wishPool: Wish[];
  wishCount: [number, number];
  /** Star rating before they start arriving (GDD "Unlocks" column). */
  minStars: number;
  /** Share of the ferry, before the rating shifts the mix. */
  weight: number;
  /** Venues they seek out, and venues they avoid (GDD "Loves" / "Hates"). */
  likes: BuildingKind[];
  dislikes: BuildingKind[];
  /** Stay out until this time instead of heading in at 21:00. */
  bedtime?: number;
  /** Long walks put them off more than most (families). */
  walkShy?: boolean;
  /** A busy venue spoils it for them (VIPs). */
  hatesCrowds?: boolean;
  /** Only arrives when this building exists (business guests need a Conference Hall). */
  needs?: BuildingKind;
  /** Impatient: waits half as long and minds a slow check-in (business guests). */
  impatient?: boolean;
}

export const GUEST_TYPES: Record<GuestType, GuestTypeDef> = {
  backpacker: {
    name: 'Backpacker',
    size: [1, 1],
    nights: [5, 9],
    budget: [7, 11],
    spend: [80, 140],
    tier: 1,
    wishPool: ['snacks', 'shortWalk', 'bar'],
    wishCount: [1, 1],
    minStars: 0,
    weight: 1,
    likes: ['snackBar', 'beachBar'],
    dislikes: [],
  },
  couple: {
    name: 'Couple',
    size: [2, 2],
    nights: [7, 13],
    budget: [15, 24],
    spend: [240, 380],
    tier: 2,
    wishPool: ['buffet', 'quiet', 'snacks', 'pool'],
    wishCount: [1, 2],
    minStars: 0,
    weight: 0.8,
    likes: ['italianRestaurant', 'seafoodRestaurant', 'asianRestaurant', 'spa'],
    dislikes: ['kidsClub'],
  },
  family: {
    name: 'Family',
    size: [3, 4],
    nights: [8, 14],
    budget: [14, 21],
    spend: [220, 360],
    tier: 2,
    wishPool: ['buffet', 'pool', 'kidsClub', 'shortWalk'],
    wishCount: [1, 2],
    minStars: 2,
    weight: 0.35,
    likes: ['buffet', 'pool', 'kidsClub'],
    dislikes: ['nightclub'],
    walkShy: true,
  },
  wellness: {
    name: 'Wellness seeker',
    size: [1, 1],
    nights: [8, 15],
    budget: [22, 34],
    spend: [330, 510],
    tier: 3,
    wishPool: ['spa', 'gym', 'quiet'],
    wishCount: [1, 2],
    minStars: 3,
    weight: 0.25,
    likes: ['spa', 'gym', 'pool'],
    dislikes: ['snackBar', 'nightclub'],
  },
  party: {
    name: 'Party group',
    size: [3, 3],
    nights: [5, 9],
    budget: [12, 19],
    spend: [280, 440],
    tier: 2,
    wishPool: ['bar', 'nightclub'],
    wishCount: [1, 2],
    minStars: 3,
    weight: 0.25,
    likes: ['beachBar', 'nightclub'],
    dislikes: [],
    bedtime: 22 * 60 + 45,
  },
  vip: {
    name: 'VIP',
    size: [2, 2],
    nights: [8, 16],
    budget: [45, 65],
    spend: [680, 1050],
    tier: 4,
    wishPool: ['quiet', 'spa'],
    wishCount: [1, 2],
    minStars: 4,
    weight: 0.12,
    likes: ['italianRestaurant', 'seafoodRestaurant', 'asianRestaurant', 'spa', 'boutique', 'fineDining', 'marina'],
    dislikes: ['snackBar', 'buffet'],
    hatesCrowds: true,
  },
  business: {
    name: 'Business guest',
    size: [1, 1],
    nights: [5, 8],
    budget: [19, 29],
    spend: [210, 330],
    tier: 3,
    wishPool: ['conference', 'shortWalk', 'gym'],
    wishCount: [1, 2],
    minStars: 3,
    weight: 0.3,
    likes: ['conferenceHall', 'fineDining', 'gym'],
    dislikes: ['kidsClub', 'nightclub'],
    needs: 'conferenceHall',
    impatient: true,
  },
};

export const GUEST_TYPE_KEYS = Object.keys(GUEST_TYPES) as GuestType[];

export interface Point {
  x: number;
  z: number;
  /** The path node this is, if it is one: reaching it moves the guest there. */
  tile?: Tile;
}

export type Purpose = 'room' | 'rest' | 'food' | 'activity';

export type Goal =
  | { kind: 'building'; id: number; purpose: Purpose }
  | { kind: 'dock' }
  | { kind: 'tile'; tile: Tile }
  /** A trip to the beach area (Pass 5): to the path beside it, onto the sand, and back. */
  | { kind: 'beach' }
  | { kind: 'beachSpot' }
  | { kind: 'leaveBeach' };

/**
 * arriving: walking off the boat (to the queue, or to the island once checked in)
 * queued:   standing on the pier waiting for a room
 * waiting:  on the pier waiting for the ferry home
 * inline:   standing in line outside a busy venue
 */
export type GuestState = 'arriving' | 'queued' | 'walking' | 'inline' | 'inside' | 'lounging' | 'waiting' | 'boarding' | 'gone';

/** One party: a backpacker, or a couple sharing a room. */
export interface Guest {
  id: number;
  type: GuestType;
  /** People in the party. */
  size: number;
  budget: number;
  tier: number;
  wishes: Wish[];
  /** Sim seconds of patience left while queued. */
  patience: number;
  /** 0–100; starts at the room match score. */
  satisfaction: number;
  /** Room match score, which sets how comfortable a stay in the room is. */
  roomScore: number;
  needs: Meters;
  /** Coins left to spend today, and spent so far today. */
  wallet: number;
  spentToday: number;
  /** A venue they just declined (too busy), skipped on the next choice. */
  avoid: number | null;
  /** Venues they found too pricey today; they won't go back until tomorrow. */
  declined: number[];
  /** Highlights and complaints for their review. */
  memories: Memory[];
  /** What they think of each rating category so far (Pass 4). */
  scores?: CategoryScores;
  /** A session they signed up for today (Pass 4 step 3). */
  /** Trips they've been on: from the first, that's what they judge the activities by. */
  trips?: number;
  /** They've been on a trip, missed one, tried an activity venue or were bored: they have a say on the activities. */
  judged?: boolean;
  booking?: { hubId: number; slot: Slot; phase: 'signed' | 'going' | 'waiting' | 'out' } | null;
  /** Building id of their room, or null when unhoused. */
  roomId: number | null;
  /** Calendar nights still to stay (Pass 8: stays are 5–30 nights, mostly 8–14). */
  nightsLeft: number;
  /** Checked out between ferries: heads for the pier and the water taxi. */
  departing?: boolean;
  leaving: boolean;
  /** The special boat they came on (Pass 18), and whether they got the room it asked for. */
  boat?: string;
  kept?: boolean;
  /** You found them a great room yourself: they'll give a heart if they leave happy. */
  byHand?: boolean;
  /** One of your regulars (Pass 21), and whether they got what they asked for. */
  regular?: number;
  asked?: boolean;
  state: GuestState;
  /** World position (tile units; tile (x,y) centre = x+0.5, y+0.5). */
  x: number;
  z: number;
  /** Position at the previous tick, for render interpolation. */
  px: number;
  pz: number;
  waypoints: Point[];
  wp: number;
  goal: Goal | null;
  /** Last path tile reached, or null while on the pier. */
  tile: Tile | null;
  insideId: number | null;
  timer: number;
  /** One short line of what they're thinking (shown on tap from M4). */
  thought: string;
  /** Stable per-guest number for visual variety. */
  look: number;
}

export type FerryPhase = 'away' | 'arriving' | 'docked' | 'leaving';

export interface Ferry {
  phase: FerryPhase;
  /** 0 = far out at sea, 1 = at the berth. */
  t: number;
  toUnload: number;
  unloadTimer: number;
  cameToday: boolean;
  /**
   * Pass 8: the month's runs. The month's arrivals come on several trips spread over the
   * month (times in schedule minutes), so new parties keep turning up at the pier.
   */
  runs?: Array<{ at: number; parties: number; types?: GuestType[]; boat?: string; regular?: number }>;
  /** Who is still to come ashore, when that was settled beforehand, and the special boat they're on. */
  aboard?: GuestType[];
  boat?: string;
  /** A regular, who comes ashore first. */
  regular?: number;
  runMonth?: number;
  dockedAt?: number;
}

export interface DayStats {
  arrived: number;
  housed: number;
  turnedAway: number;
  departed: number;
  /** Coins guests spent at venues today. */
  spending: number;
  /** Nightly room charges. */
  roomIncome: number;
  /** Cost of goods sold at venues. */
  supplies: number;
  /** Daily building upkeep. */
  upkeep: number;
  /** Research points earned today (review stars and offices). */
  research: number;
  /** Welcome drinks and flowers handed out today (Pass 5). */
  welcome?: number;
  /** Towel and locker takings today. */
  beach?: number;
  /** Thank-yous from special boats (Pass 18). */
  thanks?: number;
}

/** A session in the day plan: an activity hub in a slot (Pass 4 step 3). */
export interface PlanEntry {
  hubId: number;
  slot: Slot;
}

/** A session that went out today: for the report, and for drawing boats and hikers. */
export interface Trip {
  hubId: number;
  slot: Slot;
  /** Schedule minutes. */
  start: number;
  end: number;
  guestIds: number[];
  people: number;
  quality: number;
  revenue: number;
  /** Signed up but didn't make it to the meeting point. */
  missed: number;
}

export interface NightLine {
  buildingId: number | null;
  name: string;
  amount: number;
  detail: string;
}

/** The one-screen summary at the end of each day (GDD "Night report"). */
export interface NightReport {
  day: number;
  income: NightLine[];
  costs: NightLine[];
  profit: number;
  stats: DayStats;
  checkingOut: number;
  reviews: Review[];
  ratingBefore: number;
  ratingAfter: number;
  /** The four resort ratings now, and a month ago (Pass 4). */
  ratings?: Record<RatingCategory | 'overall', number>;
  ratingsBefore?: Record<RatingCategory | 'overall', number>;
  best: string | null;
  worst: string | null;
  nextArrivals: number;
  /** This month's special boats: how each promise went (Pass 18). */
  boats?: BoatTrip[];
  researchPoints: number;
  /** Today's objectives and whether each was done (scenarios only). */
  objectives?: { label: string; done: boolean }[];
  /** An investor's rescue offer after three days in the red. */
  offer: InvestorOffer | null;
}

/** GDD: "three red days in a row trigger a rescue offer from an investor (cash in exchange for a share of revenue)". */
export interface InvestorOffer {
  cash: number;
  /** Share of each day's income (rooms and venues) paid to the investor. */
  share: number;
  days: number;
}

export interface Investor {
  share: number;
  daysLeft: number;
}

/** Days in the red before the investor calls. */
export const RED_DAYS_FOR_OFFER = 3;

/** Live state of a food venue (M4). */
export interface Venue {
  price: PriceStep;
  serving: number;
  line: number[];
  visitsToday: number;
  revenueToday: number;
  /** Guests who arrived but didn't buy (too pricey, line too long). */
  lostToday: number;
}

/** One month of books for the Finances view (Pass 5). */
export interface MonthBooks {
  month: number;
  rooms: number;
  venues: number;
  activities: number;
  upkeep: number;
  wages: number;
  supplies: number;
  other: number;
}

export interface SimSnapshot {
  version: 9;
  /** Staff, the candidates on offer, and the books (Pass 5). */
  staff: Worker[];
  candidates: Partial<Record<Role, Candidate[]>>;
  nextWorkerId: number;
  books: MonthBooks[];
  welcome?: { drinks: boolean; leis: boolean };
  /** Pass 8: automation switches and the peak crowd that unlocks them. */
  automation?: { assign: boolean; maintenance: boolean; peak: number };
  /** The day plan, prices per hub, and today's sessions (Pass 4 step 3). */
  plan: PlanEntry[];
  activityPrices: Record<number, PriceStep>;
  trips: Trip[];
  slotsDone: Record<Slot, number>;
  /** Monthly maintenance spend (Pass 4). */
  maintenance: MaintenanceLevel;
  campaign: CampaignState | null;
  redDays: number;
  investor: Investor | null;
  offer: InvestorOffer | null;
  research: ResearchState;
  progression: boolean;
  reviews: Review[];
  nextReviewId: number;
  roomRates: Record<number, PriceStep>;
  night: NightReport | null;
  venues: Record<number, Venue>;
  minutes: number;
  rng: number;
  nextGuestId: number;
  ferry: Ferry;
  guests: Guest[];
  today: DayStats;
  /** Weather and island events (Pass 9; older saves start fresh). */
  living?: LivingState;
  /** Hearts and boats (Pass 18). Resorts from before start with none, and keep their ferry. */
  harbour?: Harbour;
  /** The season and its goal (Pass 19). */
  season?: Season;
  /** The upgrades you brought (Pass 20). */
  upgrades?: string[];
}

export interface LivingState {
  seed: number;
  dice: number;
  /** The event waiting for an answer. */
  event: string | null;
  lastEvent: number;
  seen: string[];
  /** What this month's events changed. */
  parties: number;
  supplies: number;
  noBeach: boolean;
}

const freshLiving = (seed: number): LivingState => ({ seed, dice: seed ^ 0x5bd1e995, event: null, lastEvent: 0, seen: [], parties: 0, supplies: 1, noBeach: false });

export type SimEvent =
  | { type: 'ferryArriving' }
  | { type: 'ferryDocked'; guests: number; boat?: string }
  /** A party you placed went home happy (Pass 18). */
  | { type: 'heart'; guestType: GuestType; have: number }
  /** Someone you hosted brilliantly is now a regular. */
  | { type: 'newRegular'; regular: Regular }
  /** A regular went home: `pleased` if they had what they asked for and leave their gift. */
  | { type: 'regularLeft'; regular: Regular; pleased: boolean }
  /** Enough of a boat's parties got what it asked for. */
  | { type: 'promiseKept'; boat: string; coins: number }
  | { type: 'ferryLeft' }
  | { type: 'gaveUp'; guestId: number }
  | { type: 'checkedIn'; guestId: number; roomId: number; score: number; auto: boolean }
  | { type: 'seasonGoal'; goal: SeasonGoal; stars: 1 | 2; xp: number }
  | { type: 'purchase'; guestId: number; buildingId: number; amount: number }
  | { type: 'roomPaid'; guestId: number; buildingId: number; amount: number }
  | { type: 'review'; review: Review }
  | { type: 'night'; report: NightReport }
  | { type: 'researched'; id: string }
  /** The weather turned (Pass 9). */
  | { type: 'sky'; sky: Sky }
  /** A storm battered the buildings this month. */
  | { type: 'stormDamage'; buildings: number }
  /** Something happened and wants an answer: see `sim.event`. */
  | { type: 'islandEvent'; event: IslandEvent }
  | { type: 'newDay'; day: number; yesterday: DayStats };

const emptyStats = (): DayStats => ({
  arrived: 0,
  housed: 0,
  turnedAway: 0,
  departed: 0,
  spending: 0,
  roomIncome: 0,
  supplies: 0,
  upkeep: 0,
  research: 0,
});

/** Parties on a day's ferry: grows with the days and, above all, with the star rating. */
export function arrivalsForDay(day: number, stars = 2.5): number {
  // Word of mouth: the rating scales the crowd far more than the calendar does.
  return Math.max(2, Math.min(32, Math.round((4 + day * 0.5) * (0.4 + 0.3 * stars))));
}

/** Share of couples (richer guests) on the ferry, which rises with the rating. */
export function coupleShare(stars: number): number {
  return Math.max(0.2, Math.min(0.75, 0.45 + (stars - 2.5) * 0.15));
}

export type CheckInResult = { ok: true; score: number } | { ok: false; reason: string };

/** Chef School: what a meal sells for. */
const CHEF_PRICE = 1.25;
/** Loyalty Card: how many more parties your favourites send. */
export const LOYAL_PARTIES = 2;

export class Sim {
  minutes = DAY_START;
  guests: Guest[] = [];
  ferry: Ferry = { phase: 'away', t: 0, toUnload: 0, unloadTimer: 0, cameToday: false };
  today: DayStats = emptyStats();
  /** Food venue state by building id. */
  venues: Record<number, Venue> = {};
  /** Every review so far (the rating uses the latest 50). */
  reviews: Review[] = [];
  /** Nightly rate step per room tier. */
  roomRates: Record<number, PriceStep> = { 1: DEFAULT_PRICE };
  /** Set at 23:00 when `pauseAtNight` is on; the day resumes with startDay(). */
  night: NightReport | null = null;
  /** The game pauses on the night report; headless runs carry straight on. */
  pauseAtNight = false;
  research = new Research();
  /** Research belongs to the player's profile (Pass 4): don't load it from resort saves or earn it from reviews. */
  sharedResearch = false;
  /** The guests you know by name: the player's own, shared by every resort (Pass 21). */
  regulars: Regular[] = [];
  /** Monthly maintenance spend: more slows wear (Pass 4). */
  maintenance: MaintenanceLevel = 'normal';
  /** The day plan: which hub runs in which slot (repeats every day). */
  dayPlan: PlanEntry[] = [];
  /** Price step per activity hub (default: the middle step). */
  activityPrices: Record<number, PriceStep> = {};
  /** Today's sessions (cleared each morning). */
  trips: Trip[] = [];
  /** Per slot today: 1 = sign-ups done, 2 = departed. */
  slotsDone: Record<Slot, number> = { morning: 0, afternoon: 0, evening: 0 };
  /** The people who work here (Pass 5); every resort starts with a handyman. */
  staff: Worker[] = [caretaker()];
  /** Who "Hire new" is offering, per role. */
  candidates: Partial<Record<Role, Candidate[]>> = {};
  private nextWorkerId = 2;
  /** The last 24 months of books. */
  books: MonthBooks[] = [];
  /** Welcome Center extras for every arrival (Pass 5). */
  welcome = { drinks: false, leis: false };
  /** Decoration appeal per tile. */
  readonly appeal: AppealMap;
  /** When on, buildings must be researched before they can be built (off in tests and sandbox). */
  progression = false;
  /** The scenario being played, or null for sandbox and tests. */
  campaign: Campaign | null = null;
  /** Days in a row that ended with a loss. */
  redDays = 0;
  investor: Investor | null = null;
  /** An offer waiting for an answer (also shown on the night report). */
  offer: InvestorOffer | null = null;
  private nextReviewId = 1;
  /** Hearts, boats and neighbours (Pass 18), as in the real game. */
  hosting = false;
  harbour: Harbour = freshHarbour(1, 77);
  season: Season = freshSeason(1, 78);
  /** Front Desk behaviour: place arrivals automatically (scores AUTO_PENALTY lower). */
  autoCheckIn = false;
  /** Pass 8: the most guests (people) on the island at once, and the automation switches. */
  peakGuests = 0;
  autoMaintenance = false;
  readonly paths: PathGraph;
  private rng = new Rng();
  private nextGuestId = 1;
  private stale = false;
  /**
   * Weather, island events, good spots and research upgrades (Pass 9). The game turns it on;
   * tests of the older rules leave it off.
   */
  living = false;
  private life: LivingState = freshLiving(1);
  private spell: { month: number; spell: Spell } | null = null;
  private lastSky: Sky = 'sun';
  private spots = new Map<number, Spot>();
  private listeners = new Set<(e: SimEvent) => void>();

  constructor(readonly world: World) {
    this.paths = new PathGraph(world);
    world.onChange(() => {
      this.stale = true;
      this.spots.clear();
    });
    world.gate = (kind) => this.buildGate(kind);
    world.furnitureGate = (d) => {
      const no = isStarter(d) ? undefined : d.items.find((i) => !this.canFurnish(i.kind));
      return no ? { ok: false, reason: `Research ${NODES.find((n) => n.id === ITEMS[no.kind].topic)?.name ?? ITEMS[no.kind].name} first` } : { ok: true };
    };
    this.appeal = new AppealMap(world);
  }

  // ---------- research (Pass 1) ----------

  /** Whether research allows a building yet. */
  buildGate(kind: BuildingKind): Result {
    if (this.campaign?.def.twist === 'oneRoof' && BUILDINGS[kind].family === 'rooms' && kind !== 'mainBuilding' && !BUILDINGS[kind].component) return { ok: false, reason: 'All bedrooms go in the Main Building here' };
    if (!this.progression || this.research.isUnlocked(kind)) return { ok: true };
    // A mission can hand you a building before you've researched it (Pass 4).
    if (this.campaign?.def.kit?.includes(kind)) return { ok: true };
    const node = nodeFor(kind);
    return { ok: false, reason: node ? `Research ${node.name} first` : 'Not available yet' };
  }

  isUnlocked(kind: BuildingKind): boolean {
    return this.buildGate(kind).ok;
  }

  /** Spend research points on a topic. */
  researchTopic(id: string): Result {
    const r = this.research.research(id, this.rating);
    if (r.ok) {
      this.appealUpgrades();
      this.emit({ type: 'researched', id });
    }
    return r;
  }

  get researchNodes() {
    return NODES.map((node) => ({ node, status: this.research.status(node, this.rating) }));
  }

  /** Research that changes how the island looks to guests. */
  appealUpgrades(): void {
    this.appeal.setUpgrades(this.upgraded('stylists'), this.upgraded('natureReserve'));
  }

  // ---------- the living island (Pass 9) ----------

  /**
   * The upgrades brought to this resort (Pass 20). Null in resorts from before you had to choose:
   * there, all you have researched works.
   */
  brought: string[] | null = null;

  /** You've done the research (everything is, in the sandbox). */
  hasUpgrade = (id: string): boolean => !this.progression || this.research.done.has(id);

  /** An upgrade is in effect here. */
  upgraded(id: string): boolean {
    if (this.brought && isUpgrade(id)) return this.living && this.brought.includes(id);
    return this.living && this.hasUpgrade(id);
  }

  /** Upgrades that could still come: there's a place, and you have them. */
  get canBring(): string[] {
    if (!this.brought || this.brought.length >= UPGRADE_SLOTS) return [];
    return UPGRADES.map((u) => u.id).filter((id) => this.hasUpgrade(id) && !this.brought!.includes(id));
  }

  /** Fill an empty place. There's no swapping: what you brought makes this resort what it is. */
  bring(id: string): Result {
    if (!this.canBring.includes(id)) return { ok: false, reason: 'No place for that here' };
    this.brought!.push(id);
    this.appealUpgrades();
    return { ok: true };
  }

  /** Give this resort its own weather and events. */
  startLife(seed: number): void {
    this.life = freshLiving(seed | 0);
    // Every new resort draws its own boats and goals.
    this.harbour.dice = (seed ^ 0x51ab) | 0;
    this.season.dice = (seed ^ 0x5ea5) | 0;
    this.spell = null;
    this.lastSky = 'sun';
  }

  weather(month = this.day): Spell {
    if (!this.living) return { sky: 'sun', from: 0, to: 0 };
    const stormy = this.campaign?.def.twist === 'storms';
    if (month !== this.day) return spellOf(this.life.seed, month, stormy);
    if (this.spell?.month !== month) this.spell = { month, spell: spellOf(this.life.seed, month, stormy) };
    return this.spell.spell;
  }

  get sky(): Sky {
    return skyAt(this.weather(), this.minutes);
  }

  /** How good a building's spot is, with the reasons. */
  spot(b: Building): Spot {
    let s = this.spots.get(b.id);
    if (!s) this.spots.set(b.id, (s = spotOf(this.world, this.appeal, b.kind, this.world.rectOf(b), b)));
    return s;
  }

  private starsOf(b: Building): number {
    return this.living ? this.spot(b).stars : 0;
  }

  get beachClosed(): boolean {
    return this.life.noBeach;
  }

  get event(): IslandEvent | null {
    return (this.life.event && eventById(this.life.event)) || null;
  }

  /** At the start of a month: this month's effects end, and something new may come up. */
  private stirIsland(): void {
    if (!this.living) return;
    this.spots.clear();
    const l = this.life;
    if (l.event) this.answerEvent((this.event?.choices.length ?? 1) - 1);
    l.parties = 0;
    l.supplies = 1;
    l.noBeach = false;
    // Good resorts learn as they go: a little research every month.
    const r = this.rating;
    if (this.reviews.length >= 5 && r >= 3.5) this.addResearch(r >= 4.5 ? 4 : 2);
    const dice = new Rng(l.dice);
    if (this.day >= 3 && this.day - l.lastEvent >= 2 && dice.next() < 0.55) {
      let pool = ISLAND_EVENTS.filter((e) => !l.seen.includes(e.id) && (!e.when || e.when(this)));
      if (!pool.length) {
        // Everything has come round once: start over, but never the same one twice running.
        const last = l.seen[l.seen.length - 1];
        l.seen = [];
        pool = ISLAND_EVENTS.filter((e) => e.id !== last && (!e.when || e.when(this)));
      }
      const e = dice.pick(pool);
      l.event = e.id;
      l.lastEvent = this.day;
      l.seen.push(e.id);
    }
    l.dice = dice.state;
    if (l.event) this.emit({ type: 'islandEvent', event: this.event! });
  }

  /** Answer the island event with one of its choices. */
  answerEvent(i: number): { ok: true; outcome: Outcome; won: boolean } | { ok: false; reason: string } {
    const c = this.event?.choices[i];
    if (!c) return { ok: false, reason: 'Nothing to answer' };
    if (c.cost && this.world.money < c.cost) return { ok: false, reason: `Needs ${c.cost} coins` };
    const l = this.life;
    const dice = new Rng(l.dice);
    const won = !c.lose || dice.next() < (c.odds ?? 1);
    l.dice = dice.state;
    l.event = null;
    const o = won ? c.win : c.lose!;
    const coins = (o.coins ?? 0) - (c.cost ?? 0);
    if (coins) this.world.earn(coins);
    if (o.supplies) l.supplies = o.supplies;
    if (o.noBeach) l.noBeach = true;
    if (o.research) this.addResearch(o.research);
    if (o.parties) {
      const f = this.ferry;
      if (f.runMonth === this.day && f.runs) f.runs.push({ at: Math.max(this.minutes + 30, f.runs[f.runs.length - 1]?.at ?? 0), parties: o.parties });
      else l.parties += o.parties;
    }
    for (const g of this.guests) {
      if (g.roomId === null || g.leaving) continue;
      g.satisfaction = Math.max(0, Math.min(100, g.satisfaction + (o.mood ?? 0)));
      g.needs.fun = Math.min(100, g.needs.fun + (o.fun ?? 0));
      if (o.mood && Math.abs(o.mood) >= 6) this.remember(g, null, o.mood, o.mood > 0 ? 'that night was unforgettable' : 'that night was a disaster');
    }
    return { ok: true, outcome: o, won };
  }

  /** Storms loosen roofs and railings, unless there are shutters. */
  private stormDamage(): void {
    if (this.weather().sky !== 'storm' || this.upgraded('stormShutters')) return;
    let n = 0;
    for (const b of this.world.buildings) {
      if (b.parentId !== undefined) continue;
      b.condition = Math.max(0, conditionOf(b) - 8);
      n++;
    }
    if (n) this.emit({ type: 'stormDamage', buildings: n });
  }

  private addResearch(points: number): void {
    this.research.points += points;
    this.today.research += points;
  }

  // ---------- geometry of the dock and pier ----------

  /** Where guests step on and off the boat, at the end of the pier. */
  get berth(): Point {
    const d = this.world.dock;
    return { x: d.x + 0.85, z: d.y + 3.7 };
  }

  /** The boat's position for a ferry progress value (0 = out at sea, 1 = docked). */
  ferryPosition(t: number): Point {
    const d = this.world.dock;
    const e = 1 - (1 - t) * (1 - t) * (1 - t); // ease out as it comes in
    return { x: d.x + 1.6, z: d.y + 3.6 + (1 - e) * 18 };
  }

  private pierWalk(towardsBoat: boolean): Point[] {
    const d = this.world.dock;
    const pts = [
      { x: d.x + 0.5, z: d.y + 0.5 },
      { x: d.x + 0.5, z: d.y + 1.2 },
      { x: d.x + 0.5, z: d.y + 3.5 },
      this.berth,
    ];
    return towardsBoat ? pts : pts.reverse();
  }

  /** Where unhoused arrivals stand, near the land end of the pier. */
  private queueSpot(): Point {
    const d = this.world.dock;
    return { x: d.x + 0.5 + this.rng.range(-0.22, 0.22), z: d.y + this.rng.range(1.25, 2.6) };
  }

  private waitingSpot(): Point {
    const d = this.world.dock;
    return { x: d.x + 0.5 + this.rng.range(-0.25, 0.25), z: d.y + this.rng.range(1.3, 3.2) };
  }

  // ---------- queries ----------

  get day(): number {
    return this.world.day;
  }

  /** "Mar 14" for the HUD: each schedule day is a month (Pass 4). */
  get clockText(): string {
    return dateText(this.world.day, this.minutes);
  }

  get onIsland(): number {
    return this.guests.filter((g) => g.state !== 'gone').length;
  }

  /** Parties still needing a room, in arrival order (the cards in the Guests panel). */
  get queue(): Guest[] {
    return this.guests.filter((g) => isUnhoused(g));
  }

  guest(id: number): Guest | undefined {
    return this.guests.find((g) => g.id === id);
  }

  isRoom(b: Building): boolean {
    return BUILDINGS[b.kind].family === 'rooms';
  }

  hasVacancy(b: Building): boolean {
    return this.isRoom(b) && this.occupancy(b.id) < this.capacity(b) && this.world.hasPath(b);
  }

  /** Rooms in a room building: two per floor. */
  capacity(b: Building): number {
    if (HOTEL_KINDS.includes(b.kind)) return b.units ?? 0;
    return this.isRoom(b) ? ROOMS_PER_FLOOR * floorsOf(b) : 0;
  }

  /**
   * A venue's rules: the catalogue's, except in a Main Building, where seats and quality come
   * from how you laid the room out.
   */
  venueDef(b: Building): VenueDef | undefined {
    const def = VENUES[b.kind];
    if (!def) return undefined;
    if (b.parentId !== undefined) {
      const units = b.units ?? 1;
      if (b.kind === 'restrooms') return { ...def, capacity: Math.max(2, units * 2) };
      // Pass 10: seats and quality come from the room you furnished.
      const q = b.quality ?? 1;
      return {
        ...def,
        capacity: units,
        gain: Math.round(def.gain * (0.75 + q * 0.1)),
        service: Math.max(3, def.service * (1.1 - q * 0.06)),
        lineMax: Math.max(def.lineMax, Math.round(units / 3)),
        bonus: { ...def.bonus, comfort: (def.bonus?.comfort ?? 0) + Math.round(q * 2.5) },
      };
    }
    if (!b.modules && !this.living) return def;
    const seats = (hasModule(b, 'terrace') ? 6 : 0) + (hasModule(b, 'cabanas') ? 6 : 0);
    if (!seats && !b.modules) return def;
    const bonus = { ...def.bonus };
    if (hasModule(b, 'stage')) bonus.fun = (bonus.fun ?? 0) + 20;
    return { ...def, capacity: def.capacity + seats, gain: def.gain + (hasModule(b, 'waterSlide') ? 25 : 0), bonus };
  }

  // ---------- the Main Building and automation (Pass 8) ----------

  /** Research a floor plan may use (everything in the sandbox). */
  hasTopic(id: string): boolean {
    return !this.progression || this.research.done.has(id) || !!this.campaign?.def.kitTopics?.includes(id);
  }

  /**
   * Change a Main Building's floor plan. Guests keep a bed as long as there are enough: when
   * their room is rebuilt they move to another, but beds in use can't all be taken away.
   */
  editInterior(id: number, next: Interior, exact?: number): { ok: true; cost: number } | { ok: false; reason: string } {
    const b = this.building(id);
    if (!b?.size || !b.interior) return { ok: false, reason: 'No Main Building there' };
    next = tidyMarks(b.interior, next, b.size.w, b.size.h);
    const locked = topicsAdded(b.interior, next).find((t) => !this.hasTopic(t));
    if (locked && exact === undefined) return { ok: false, reason: `Research ${NODES.find((n) => n.id === locked)?.name ?? locked} first` };
    const valid = validInterior(b.size.w, b.size.h, next);
    if (!valid.ok) return valid;
    if (summarise(next, b.size.w, b.size.h).rooms < this.mainGuests(id).length) return { ok: false, reason: 'Guests are staying in those rooms' };
    return this.rehouse(id, () => this.world.setInterior(id, next, exact));
  }

  /** Bring the Main Building's rooms up to their designs (Pass 13): what it does and what it costs. */
  roomUpdates(id: number, only?: number): { int: Interior; done: number; stuck: number; cost: number } | null {
    const b = this.building(id);
    if (!b?.size || !b.interior || !this.world.outdated(b)) return null;
    const r = updateRooms(b.interior, b.size.w, b.size.h, this.world.designs.filter((d) => only === undefined || d.id === only));
    if (!r.done && !r.stuck) return null;
    return { ...r, cost: editCost(b.size.w, b.size.h, b.interior, r.int) };
  }

  updateMainRooms(id: number, only?: number): { ok: true; cost: number; done: number; stuck: number } | { ok: false; reason: string } {
    const r = this.roomUpdates(id, only);
    if (!r) return { ok: false, reason: 'Already up to date' };
    if (!r.done) return { ok: false, reason: 'No space around those rooms for the new size' };
    const e = this.editInterior(id, r.int);
    return e.ok ? { ok: true, cost: e.cost, done: r.done, stuck: r.stuck } : e;
  }

  /** Everything built from an older version of a design: how many rooms, and what updating them costs (less than 0 is money back). */
  designUpdates(design: number): { rooms: number; stuck: number; cost: number } {
    const w = this.world;
    const lodges = w.buildings.filter((b) => b.design?.id === design && b.parentId === undefined && w.outdated(b));
    const main = w.buildings.find((b) => b.kind === 'mainBuilding');
    const inside = main ? this.roomUpdates(main.id, design) : null;
    return {
      rooms: lodges.reduce((n, b) => n + w.outdated(b), 0) + (inside?.done ?? 0),
      stuck: inside?.stuck ?? 0,
      cost: lodges.reduce((n, b) => n + w.updateCost(b), 0) + (inside?.cost ?? 0),
    };
  }

  /** Update every room of a design at once, or none if there aren't the coins. */
  updateDesign(design: number): { ok: true; cost: number; rooms: number; stuck: number } | { ok: false; reason: string } {
    const w = this.world;
    const plan = this.designUpdates(design);
    if (!plan.rooms) return { ok: false, reason: plan.stuck ? 'No space around those rooms for the new size' : 'Already up to date' };
    if (plan.cost > w.money) return { ok: false, reason: 'Not enough coins' };
    const kind = lodgeOf(w.design(design)!);
    const lodges = w.buildings.filter((b) => b.design?.id === design && b.parentId === undefined && w.outdated(b));
    const gate = lodges.some((b) => b.kind !== kind) ? w.designGate(w.design(design)!) : null;
    if (gate && !gate.ok) return gate;
    // Money back comes first, so it can pay for the rest.
    const main = w.buildings.find((b) => b.kind === 'mainBuilding');
    const jobs: Array<{ cost: number; run: () => Result }> = lodges.map((b) => ({ cost: w.updateCost(b), run: () => w.updateLodge(b.id) }));
    const inside = main && this.roomUpdates(main.id, design);
    if (main && inside?.done) jobs.push({ cost: inside.cost, run: () => this.updateMainRooms(main.id, design) });
    let failed: Result | null = null;
    for (const j of jobs.sort((a, b) => a.cost - b.cost)) {
      const r = j.run();
      if (!r.ok) failed = r;
    }
    if (failed && !failed.ok && jobs.length === 1) return failed;
    return { ok: true, cost: plan.cost, rooms: plan.rooms, stuck: plan.stuck };
  }

  /** Whether a design may have a piece: researched, or part of a kind of room you can already build. */
  canFurnish(kind: ItemKind): boolean {
    const topic = ITEMS[kind].topic;
    return !topic || this.hasTopic(topic) || startingDesigns().some((d) => this.research.isUnlocked(lodgeOf(d)) && d.items.some((i) => i.kind === kind));
  }

  /** Push a side of the Main Building out or in. */
  resizeMain(id: number, side: Side, by: 1 | -1): { ok: true; cost: number } | { ok: false; reason: string } {
    return this.rehouse(id, () => this.world.resizeMain(id, side, by));
  }

  /** Parties staying in the Main Building. */
  private mainGuests(id: number): Guest[] {
    const hotel = new Set(this.world.wingsOf(id).filter((w) => HOTEL_KINDS.includes(w.kind)).map((w) => w.id));
    return this.guests.filter((g) => g.roomId !== null && hotel.has(g.roomId));
  }

  /** Change the building, then move anyone whose class of room shrank to a free one. */
  private rehouse(id: number, change: () => Result & { cost?: number }): { ok: true; cost: number } | { ok: false; reason: string } {
    const guests = this.mainGuests(id);
    const r = change();
    if (!r.ok) return r;
    this.stale = true;
    const wings = this.world.wingsOf(id).filter((w) => HOTEL_KINDS.includes(w.kind));
    const free = new Map(wings.map((w) => [w.id, w.units ?? 0]));
    const move: Guest[] = [];
    for (const g of guests) {
      const n = free.get(g.roomId!) ?? 0;
      if (n > 0) free.set(g.roomId!, n - 1);
      else move.push(g);
    }
    for (const g of move) {
      const to = [...wings].sort((a, b) => BUILDINGS[b.kind].quality - BUILDINGS[a.kind].quality).find((w) => free.get(w.id)! > 0);
      if (!to) break;
      free.set(to.id, free.get(to.id)! - 1);
      const from = g.roomId;
      if (g.insideId === from) g.insideId = to.id;
      if (g.goal?.kind === 'building' && g.goal.id === from) g.goal = { ...g.goal, id: to.id };
      g.roomId = to.id;
    }
    return { ok: true, cost: r.cost ?? 0 };
  }

  /** Rooms across the resort (Hotel Rooms count one each). */
  get totalRooms(): number {
    return this.world.buildings.reduce((n, b) => n + this.capacity(b), 0);
  }

  /** Auto-assign unlocks once 20 guests have been on the island at once. */
  get autoAssignUnlocked(): boolean {
    return !this.progression || this.peakGuests >= AUTO_ASSIGN_GUESTS;
  }

  /** Auto-hire maintenance unlocks with more than 10 rooms. */
  get autoMaintenanceUnlocked(): boolean {
    return !this.progression || this.totalRooms > AUTO_MAINTENANCE_ROOMS;
  }

  setAutoAssign(on: boolean): boolean {
    if (on && !this.autoAssignUnlocked) return false;
    this.autoCheckIn = on;
    if (on) this.autoCheckInAll();
    return true;
  }

  setAutoMaintenance(on: boolean): boolean {
    if (on && !this.autoMaintenanceUnlocked) return false;
    this.autoMaintenance = on;
    return true;
  }

  /** Short of maintenance staff with auto-hire on: take on the most skilled candidate. */
  private autoHire(): void {
    if (!this.autoMaintenance || this.maintenanceCoverage >= 1) return;
    const offer = this.offerStaff('maintenance');
    const best = offer.reduce((bi, c, i) => (c.skill > offer[bi].skill ? i : bi), 0);
    this.hire('maintenance', best);
  }

  /** Monthly upkeep: per floor for most buildings, per tile for a Main Building, per unit for its wings. */
  upkeepOf(b: Building): number {
    const def = BUILDINGS[b.kind];
    const eco = this.upgraded('ecoResort') ? 0.75 : 1;
    if (b.kind === 'mainBuilding' && b.size) return Math.round(b.size.w * b.size.h * floorsOf(b) * 2 * eco);
    if (def.component) return Math.round(def.upkeep * (b.kind === 'lobbyDesk' ? 1 : (b.units ?? 0)) * eco);
    // A restaurant or gym inside costs what its share of a whole one would.
    if (b.parentId !== undefined) return Math.round(((def.upkeep * (b.units ?? 1)) / (VENUES[b.kind]?.capacity ?? 1)) * eco);
    const extras = (b.modules ?? []).reduce((n, m) => n + MODULES[m.kind].upkeep, 0);
    return Math.round((def.upkeep * floorsOf(b) + (b.elevator ? 20 : 0) + extras) * eco * (hasModule(b, 'solar') ? 0.67 : 1));
  }

  /** Floors a room building may have, which research raises. */
  get maxFloors(): number {
    return !this.progression || this.research.done.has('tallBuildings') ? MAX_FLOORS_RESEARCHED : MAX_FLOORS_EARLY;
  }

  /** A tall building without an elevator: guests resent the stairs. */
  needsElevator(b: Building): boolean {
    return floorsOf(b) > ELEVATOR_ABOVE && !b.elevator;
  }

  /** Venue state for a food building (created on first use). */
  venue(id: number): Venue {
    let v = this.venues[id];
    if (!v) {
      v = { price: DEFAULT_PRICE, serving: 0, line: [], visitsToday: 0, revenueToday: 0, lostToday: 0 };
      this.venues[id] = v;
    }
    return v;
  }

  setPrice(id: number, step: PriceStep): void {
    this.venue(id).price = step;
  }

  roomTier(b: Building): number {
    return roomTier(b.kind);
  }

  /** A Front Desk unlocks auto check-in and makes arrivals wait longer (GDD "Reception / Front Desk"). */
  get hasFrontDesk(): boolean {
    return this.world.buildings.some((b) => (b.kind === 'frontDesk' || b.kind === 'lobbyDesk') && this.world.hasPath(b));
  }

  /** Nightly rate per party for a room building. */
  roomRate(b: Building): number {
    const tier = this.roomTier(b);
    const design = this.world.design(b.design?.id);
    if (design) return roomRateOf(tier, design.price);
    return roomRateOf(tier, this.roomRates[tier] ?? DEFAULT_PRICE);
  }

  /** What a night in this very building is worth: a good spot adds to its tier's rate. */
  nightRate(b: Building): number {
    return Math.round(this.roomRate(b) * (1 + this.starsOf(b) * 0.1));
  }

  setRoomRate(tier: number, step: PriceStep): void {
    this.roomRates[tier] = step;
  }

  /** Current star rating, 1–5. */
  get rating(): number {
    return rating(this.reviews);
  }

  /** One of the four resort ratings, 1–5 (Pass 4). */
  categoryRating(cat: RatingCategory): number {
    return categoryRating(this.reviews, cat);
  }

  get ratings(): Record<RatingCategory | 'overall', number> {
    return {
      overall: this.rating,
      lodging: this.categoryRating('lodging'),
      amenities: this.categoryRating('amenities'),
      activities: this.categoryRating('activities'),
      decor: this.categoryRating('decor'),
    };
  }

  /** The ratings from reviews written before a month (for the report's trend). */
  private ratingsAt(month: number): Record<RatingCategory | 'overall', number> {
    const old = this.reviews.filter((rv) => rv.day < month);
    return {
      overall: rating(old),
      lodging: categoryRating(old, 'lodging'),
      amenities: categoryRating(old, 'amenities'),
      activities: categoryRating(old, 'activities'),
      decor: categoryRating(old, 'decor'),
    };
  }

  /** A guest's running category scores (created on first use; old saves have none). */
  private scores(g: Guest): CategoryScores {
    return (g.scores ??= emptyScores());
  }

  /** What a guest standing at their tile thinks of the view. */
  private lookAround(g: Guest): void {
    const t = g.tile;
    if (t) addScore(this.scores(g), 'decor', this.appeal.viewFor(g.type, t.x, t.y));
  }

  /** Does a room have what a guest asks for? With Golf Carts, nowhere is far from the dock. */
  wishMet(room: Building, w: Wish): boolean {
    return (w === 'shortWalk' && this.upgraded('golfCarts')) || wishMet(this.paths, this.world, room, w);
  }

  match(g: Matchable, room: Building): Match {
    const { notes } = matchScore(this.paths, this.world, g, room, this.roomRate(room), (w) => this.wishMet(room, w));
    if (this.needsElevator(room)) notes.push({ ok: false, text: 'So many stairs!', points: -15 });
    const stars = this.starsOf(room);
    if (stars) notes.push({ ok: true, text: stars >= 2 ? 'What a spot!' : 'Nice spot', points: stars * 3 });
    const extra = room.design ? extraPoints(this.roomTier(room), room.design.comfort) : 0;
    if (extra) notes.push({ ok: true, text: 'Well furnished', points: extra });
    if (hasModule(room, 'balconies')) notes.push({ ok: true, text: 'Balconies', points: 8 });
    if (this.hosting && g.type) notes.push(...this.neighbourNotes(g.type, room, g.id));
    return { score: sumNotes(notes), notes };
  }

  occupancy(roomId: number): number {
    let n = 0;
    for (const g of this.guests) if (g.roomId === roomId) n++;
    return n;
  }

  /** True when something is moving, so the renderer must keep drawing. */
  get animating(): boolean {
    return this.ferry.phase === 'arriving' || this.ferry.phase === 'leaving' || this.guests.some((g) => isMoving(g));
  }

  on(fn: (e: SimEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: SimEvent): void {
    for (const fn of this.listeners) fn(e);
  }

  // ---------- the tick ----------

  step(dt = TICK): void {
    for (const g of this.guests) {
      g.px = g.x;
      g.pz = g.z;
    }
    if (this.stale) this.reconcile();
    if (this.night) return;

    const dayBefore = dayOfMonth(this.minutes);
    this.minutes += dt * MINUTES_PER_SECOND;
    if (this.minutes >= DAY_END) {
      this.closeDay();
      if (this.night) return;
    }
    // A calendar night passed: every party in a room pays for it (Pass 6).
    if (dayOfMonth(this.minutes) > dayBefore) this.chargeNight();

    const sky = this.sky;
    if (sky !== this.lastSky) {
      this.lastSky = sky;
      this.emit({ type: 'sky', sky });
    }
    this.stepFerry(dt);
    this.stepActivities();
    for (const g of this.guests) this.stepGuest(g, dt);
    this.campaign?.tick(dt);
    if (this.guests.length > MAX_GUESTS * 2) this.guests = this.guests.filter((g) => g.state !== 'gone');
  }

  /** Room income so far this month, per room building (the report's lines). */
  private monthRooms = new Map<number, NightLine>();

  /**
   * One calendar night (Pass 6): every party in a room pays the nightly rate, capped at its
   * nightly budget. A month has 30 nights; the stay itself is counted in months.
   */
  private chargeNight(): void {
    const t = this.today;
    const people = this.guests.reduce((n, g) => n + (g.state !== 'gone' && g.state !== 'boarding' ? g.size : 0), 0);
    this.peakGuests = Math.max(this.peakGuests, people);
    for (const g of this.guests) {
      const room = g.roomId !== null ? this.building(g.roomId) : undefined;
      if (!room || g.leaving) continue;
      const paid = Math.min(this.nightRate(room), g.budget);
      this.world.earn(paid);
      t.roomIncome += paid;
      const line = this.monthRooms.get(room.id) ?? { buildingId: room.id, name: this.world.nameOf(room), amount: 0, detail: '' };
      line.amount += paid;
      this.monthRooms.set(room.id, line);
      this.emit({ type: 'roomPaid', guestId: g.id, buildingId: room.id, amount: paid });
      g.nightsLeft--;
      // Nobody goes home in the middle of a trip: they stay (and pay) another night.
      if (g.nightsLeft <= 0 && g.booking) g.nightsLeft = 1;
      if (g.nightsLeft <= 0) this.checkOut(g, room);
    }
  }

  /** The stay is over: the review, then off to the pier (the ferry, or a water taxi). */
  private checkOut(g: Guest, room: Building): void {
    this.writeReview(g);
    if (this.hosting && g.byHand && g.satisfaction >= HEART_MOOD) this.emit({ type: 'heart', guestType: g.type, have: this.addHearts(g.type, 1) });
    if (this.hosting) this.sayGoodbye(g);
    g.leaving = true;
    g.departing = true;
    g.roomId = null;
    g.thought = 'Time to go home.';
    if (g.state === 'inside' && g.insideId === room.id) g.timer = Math.min(g.timer, 0.5);
    else if (g.state === 'walking' || g.state === 'lounging' || g.state === 'inline') this.plan(g, { kind: 'dock' });
  }

  /** 23:00: charge the night's rooms and the day's upkeep, collect reviews, write the report. */
  private closeDay(): void {
    const t = this.today;
    const roomLines = new Map<number, NightLine>();

    // Nightclubs are noisy after 22:00 (GDD): nearby rooms sleep badly, except party groups.
    const clubs = this.world.buildings.filter((b) => b.kind === 'nightclub');
    for (const g of this.guests) {
      const room = g.roomId !== null ? this.building(g.roomId) : undefined;
      if (!room || g.leaving) continue;
      if (g.type !== 'party') {
        const club = clubs.find((c) => this.near(room, c, 3));
        if (club) {
          g.satisfaction = Math.max(0, g.satisfaction - 6);
          addScore(this.scores(g), 'lodging', 25);
          this.remember(g, club.id, -10, 'the nightclub kept us up all night');
        }
      }
      // Each night in the room: how well it suits them, minus wear and tear.
      // A bed and a roof count for something even when the room isn't quite their style.
      // Short of maintenance staff, rooms aren't cleaned properly.
      const dirty = (1 - this.maintenanceCoverage) * 20;
      if (dirty > 8) this.remember(g, room.id, -6, 'the room wasn’t very clean');
      addScore(this.scores(g), 'lodging', 25 + g.roomScore * 0.75 - wearPenalty(conditionOf(room)) - dirty);
      if (this.roomRate(room) > g.budget) {
        g.satisfaction = Math.max(0, g.satisfaction - 8);
        addScore(this.scores(g), 'lodging', 30);
        this.remember(g, room.id, -12, 'the room was overpriced');
      }
    }
    // The month's room income, night by night (the last night is charged now).
    this.chargeNight();
    for (const [id, l] of this.monthRooms) roomLines.set(id, l);
    this.monthRooms.clear();
    for (const l of roomLines.values()) {
      const n = this.occupancy(l.buildingId!);
      const b = this.building(l.buildingId!)!;
      l.detail = `${n} of ${this.capacity(b)} rooms`;
    }

    const costs: NightLine[] = [];
    for (const b of this.world.buildings) {
      // Each extra floor adds upkeep at the building's rate.
      const up = this.upkeepOf(b);
      this.world.earn(-up);
      t.upkeep += up;
    }
    if (t.upkeep) costs.push({ buildingId: null, name: 'Upkeep', amount: -t.upkeep, detail: `${this.world.buildings.length} buildings` });
    if (t.welcome) costs.push({ buildingId: this.welcomeCenter?.id ?? null, name: 'Welcome drinks and flowers', amount: -t.welcome, detail: 'for arrivals' });
    this.autoHire();
    const wages = this.staff.reduce((s, w) => s + w.wage, 0);
    if (wages) {
      this.world.earn(-wages);
      costs.push({ buildingId: null, name: 'Wages', amount: -wages, detail: `${this.staff.length} staff` });
    }
    const maint = Math.round(t.upkeep * MAINTENANCE_COST[this.maintenance]);
    if (maint) {
      this.world.earn(-maint);
      t.upkeep += maint;
      costs.push({ buildingId: null, name: 'Maintenance', amount: -maint, detail: `${MAINTENANCE_NAMES[this.maintenance].toLowerCase()} effort` });
    }
    this.wearBuildings();
    this.stormDamage();
    if (t.supplies) costs.push({ buildingId: null, name: 'Supplies', amount: -t.supplies, detail: '30% of food sales' });
    let investorCut = 0;
    if (this.investor) {
      investorCut = Math.round((t.roomIncome + t.spending) * this.investor.share);
      this.world.earn(-investorCut);
      this.investor.daysLeft--;
      costs.push({
        buildingId: null,
        name: 'Investor share',
        amount: -investorCut,
        detail: `${Math.round(this.investor.share * 100)}% of income, ${duration(this.investor.daysLeft)} left`,
      });
      if (this.investor.daysLeft <= 0) this.investor = null;
    }

    const offices = this.world.buildings.filter((b) => b.kind === 'researchOffice' && this.world.hasPath(b)).length;
    // With research on the home screen, an office earns a little experience instead.
    if (offices) this.addResearch(this.sharedResearch ? offices * OFFICE_XP : offices * OFFICE_POINTS);

    // Parties whose stay is over check out in the morning; they write their review tonight.
    let checkingOut = 0;
    // Parties leaving in the first days of next month (they check out on their last night).
    for (const g of this.guests) if (g.roomId !== null && !g.leaving && g.nightsLeft <= 7) checkingOut++;

    const income: NightLine[] = [...roomLines.values()].sort((a, b) => b.amount - a.amount);
    for (const b of this.world.buildings) {
      const v = this.venues[b.id];
      if (!v || !this.venueDef(b)) continue;
      income.push({ buildingId: b.id, name: BUILDINGS[b.kind].name, amount: v.revenueToday, detail: `${v.visitsToday} sold` });
    }

    for (const b of this.world.buildings) {
      const trips = this.trips.filter((t) => t.hubId === b.id && t.people > 0);
      if (!trips.length) continue;
      const people = trips.reduce((s, t) => s + t.people, 0);
      income.push({ buildingId: b.id, name: BUILDINGS[b.kind].name, amount: trips.reduce((s, t) => s + t.revenue, 0), detail: `${trips.length} session${trips.length === 1 ? '' : 's'} · ${people} guests` });
    }

    if (t.thanks) income.push({ buildingId: null, name: 'Thank-yous', amount: t.thanks, detail: 'from boats and regulars' });

    const reviews = this.reviews.filter((rv) => rv.day === this.day && !rv.echo);
    const report: NightReport = {
      day: this.day,
      income,
      costs,
      profit: t.roomIncome + t.spending - t.supplies - t.upkeep - investorCut - wages - (t.welcome ?? 0) + (t.thanks ?? 0),
      stats: { ...t },
      checkingOut,
      reviews,
      ratingBefore: rating(this.reviews.filter((rv) => rv.day < this.day)),
      ratingAfter: this.rating,
      ratings: this.ratings,
      ratingsBefore: this.ratingsAt(this.day),
      best: this.bestMoment(income),
      worst: this.worstMoment(),
      nextArrivals: Math.min(this.crowdFor(this.day + 1), this.welcomeCapacity),
      ...(this.hosting ? { boats: this.harbour.trips.map((t) => ({ ...t })) } : {}),
      researchPoints: t.research,
      offer: null,
    };
    const activityTake = this.trips.reduce((s2, tr) => s2 + tr.revenue, 0);
    this.books.push({
      month: this.day,
      rooms: t.roomIncome,
      venues: t.spending - activityTake,
      activities: activityTake,
      upkeep: t.upkeep,
      wages,
      supplies: t.supplies,
      other: investorCut + (t.welcome ?? 0) - (t.thanks ?? 0),
    });
    if (this.books.length > 24) this.books.shift();
    // Bankruptcy is never instant: after three red days an investor offers a lifeline.
    this.redDays = report.profit < 0 ? this.redDays + 1 : 0;
    if (this.redDays >= RED_DAYS_FOR_OFFER && !this.investor && !this.offer)
      this.offer = { cash: 8000 + 2000 * this.world.plotsBought, share: 0.15, days: 20 };
    report.offer = this.offer;
    this.campaign?.onNight(report);
    if (this.hosting) this.seasonNight(report);
    // Set first, so whoever hears about it (and saves) sees the month as over.
    if (this.pauseAtNight) this.night = report;
    this.emit({ type: 'night', report });
    if (!this.pauseAtNight) this.startDay();
  }

  /** A month of use: everything wears a little, busy places more, good maintenance less. */
  /** Share of buildings (decor aside) the maintenance team keeps up with, 0–1. */
  get maintenanceCoverage(): number {
    const need = this.world.buildings.filter((b) => BUILDINGS[b.kind].family !== 'decor').length;
    if (!need) return 1;
    const covers = this.staff.filter((w) => w.role === 'maintenance').reduce((s2, w) => s2 + (COVERS[w.skill] ?? 6), 0);
    return Math.min(1, covers / need);
  }

  private wearBuildings(): void {
    // Short-handed, the team falls behind: things wear up to 2.5 times as fast.
    const k = MAINTENANCE_WEAR[this.maintenance] * (1 + (1 - this.maintenanceCoverage) * 1.5);
    for (const b of this.world.buildings) {
      const def = BUILDINGS[b.kind];
      if (b.parentId !== undefined) continue; // a wing wears with its Main Building (below)
      let use = 0;
      if (def.family === 'rooms') use = this.capacity(b) ? this.occupancy(b.id) / this.capacity(b) : 0;
      else if (this.venues[b.id]) use = Math.min(1, this.venues[b.id].visitsToday / 40);
      const kept = def.family === 'decor' && this.upgraded('gardeners') ? 0 : 1;
      const wear = (BASE_WEAR[def.family] ?? 1) * (1 + 0.5 * use) * k * kept;
      b.condition = Math.max(0, Math.round((conditionOf(b) - wear) * 10) / 10);
    }
    for (const b of this.world.buildings) {
      const parent = b.parentId !== undefined ? this.building(b.parentId) : undefined;
      if (parent) b.condition = parent.condition;
    }
    this.appealUpgrades();
    this.appeal.invalidate();
  }

  private bestMoment(income: NightLine[]): string | null {
    const top = [...income].sort((a, b) => b.amount - a.amount)[0];
    if (!top || top.amount <= 0) return null;
    return `${top.name} brought in ${top.amount} coins (${top.detail})`;
  }

  private worstMoment(): string | null {
    const t = this.today;
    if (t.turnedAway > 0) return `${t.turnedAway} ${t.turnedAway === 1 ? 'party' : 'parties'} gave up waiting for a room`;
    let worst: { name: string; lost: number } | null = null;
    for (const b of this.world.buildings) {
      const v = this.venues[b.id];
      if (v && v.lostToday > (worst?.lost ?? 0)) worst = { name: BUILDINGS[b.kind].name, lost: v.lostToday };
    }
    if (worst) return `${worst.lost} guests walked away from the ${worst.name}`;
    if (t.roomIncome + t.spending < t.upkeep + t.supplies) return 'Costs were higher than income';
    return null;
  }

  acceptOffer(): boolean {
    const o = this.offer;
    if (!o) return false;
    this.world.earn(o.cash);
    this.investor = { share: o.share, daysLeft: o.days };
    this.offer = null;
    this.redDays = 0;
    return true;
  }

  declineOffer(): void {
    this.offer = null;
    this.redDays = 0;
  }

  /** Close the night report and start the next morning. */
  startDay(): void {
    // Nobody chose a new goal: the old season still ends.
    if (this.season.goal && this.day >= lastMonth(this.season)) this.closeSeason();
    this.night = null;
    const yesterday = this.today;
    this.world.day++;
    this.minutes = DAY_START;
    this.harbour.trips = this.harbour.booked.map((id) => ({ id, landed: false, kept: 0, paid: false }));
    this.harbour.booked = [];
    this.harbour.guest = this.harbour.invited;
    this.harbour.invited = undefined;
    this.ferry.cameToday = false;
    // Still in the harbour from last month: its stay counts from now, or it would never sail again.
    if (this.ferry.phase === 'docked') this.ferry.dockedAt = DAY_START;
    this.today = emptyStats();
    this.trips = [];
    this.slotsDone = { morning: 0, afternoon: 0, evening: 0 };
    this.guests = this.guests.filter((g) => g.state !== 'gone');
    for (const g of this.guests) g.booking = null;
    for (const v of Object.values(this.venues)) {
      v.visitsToday = 0;
      v.revenueToday = 0;
      v.lostToday = 0;
    }
    // Morning: everyone wakes up rested with a fresh day's spending money;
    // guests whose stay is over check out.
    for (const g of this.guests) {
      if (g.roomId !== null) {
        g.needs.rest = 100;
        g.needs.comfort = Math.max(g.needs.comfort, this.roomComfort(g));
        g.needs.hunger = Math.max(0, g.needs.hunger - 25);
        g.wallet = this.dailySpend(g);
        g.spentToday = 0;
        g.declined = [];
      }
      if (g.nightsLeft <= 0 && g.roomId !== null) {
        g.leaving = true;
        g.roomId = null;
        g.thought = 'Time to go home.';
      }
      // The overnight timer ticks down from the moment they go to bed, so test against half of it.
      if (g.state === 'inside' && g.timer > OVERNIGHT / 2) g.timer = this.rng.range(0, 3);
    }
    this.campaign?.onMorning();
    this.emit({ type: 'newDay', day: this.world.day, yesterday });
    this.stirIsland();
  }

  // ---------- activities (Pass 4 step 3) ----------

  isPlanned(hubId: number, slot: Slot): boolean {
    return this.dayPlan.some((p) => p.hubId === hubId && p.slot === slot);
  }

  /** Add or remove a hub's session in a slot. Runs every day until removed. */
  setPlanned(hubId: number, slot: Slot, on: boolean): { ok: true } | { ok: false; reason: string } {
    const b = this.building(hubId);
    const def = b && activityOf(b.kind);
    if (!b || !def) return { ok: false, reason: 'That building runs no activities' };
    if (on && def.route && !this.world.routeOf(hubId)) return { ok: false, reason: 'Draw a route first' };
    this.dayPlan = this.dayPlan.filter((p) => !(p.hubId === hubId && p.slot === slot));
    if (on) this.dayPlan.push({ hubId, slot });
    return { ok: true };
  }

  activityPrice(hubId: number): PriceStep {
    return this.activityPrices[hubId] ?? 2;
  }

  setActivityPrice(hubId: number, step: PriceStep): void {
    this.activityPrices[hubId] = step;
  }

  /** Quality of a hub's session right now (0–100), before each guest's taste. */
  sessionQuality(hubId: number): number {
    const b = this.building(hubId);
    const def = b && activityOf(b.kind);
    if (!b || !def) return 0;
    const q = routeQuality(this.world, this.world.routeOf(hubId), def, this.world.landmarks, this.appeal.at(b.x, b.y));
    const sky = this.sky;
    const wet = b.kind === 'yogaDeck' ? 0 : sky === 'storm' ? 30 : sky === 'rain' ? 12 : 0;
    return Math.max(0, q - wearPenalty(conditionOf(b)) - wet);
  }

  // ---------- welcome center and beach (Pass 5) ----------

  get welcomeCenter(): Building | undefined {
    return this.world.buildings.find((b) => b.kind === 'welcomeCenter');
  }

  /** Parties the Welcome Center can take each month (no limit without one: prototype maps, tests). */
  get welcomeCapacity(): number {
    const wc = this.welcomeCenter;
    return wc ? WELCOME_LEVELS[(wc.level ?? 1) - 1].parties : Infinity;
  }

  /** Parties that would come if the Welcome Center could take them all. */
  get demand(): number {
    return this.crowdFor(this.day);
  }

  /** A festival month (Pass 10): the ferry is packed. */
  festival(month = this.day): boolean {
    return this.campaign?.def.twist === 'festivals' && month % 6 === 0;
  }

  /** Loyalty Card: the kind you have most hearts with, so spending them can change who comes. */
  get favourite(): GuestType | null {
    if (!this.hosting || !this.upgraded('loyalty')) return null;
    const h = this.harbour.hearts;
    return GUEST_TYPE_KEYS.reduce<GuestType | null>((best, t) => ((h[t] ?? 0) > (best ? h[best]! : 0) ? t : best), null);
  }

  private crowdFor(month: number): number {
    const usual = arrivalsForDay(this.hosting ? this.harbour.ferryMonth : month, this.rating) + (this.favourite ? LOYAL_PARTIES : 0);
    return this.festival(month) ? Math.round(usual * 1.8) : usual;
  }

  /** Greeting needs the Welcome Center and someone on the morning greeting shift. */
  get greetingActive(): boolean {
    return !!this.welcomeCenter && !!this.greeter;
  }

  /** Drinks, flowers and a greeting for a party that has just been given a room. */
  private welcomeParty(g: Guest): void {
    if (!this.welcomeCenter) return;
    const sc = this.scores(g);
    let cost = 0;
    if (this.welcome.drinks) {
      cost += WELCOME_DRINK * g.size;
      g.satisfaction = Math.min(100, g.satisfaction + 4);
      addScore(sc, 'amenities', 82);
      this.remember(g, this.welcomeCenter.id, 5, 'a welcome drink on arrival');
    }
    if (this.welcome.leis) {
      cost += WELCOME_LEI * g.size;
      addScore(sc, 'decor', 88);
      this.remember(g, this.welcomeCenter.id, 5, 'flower necklaces at the pier');
    }
    if (this.greetingActive) {
      g.satisfaction = Math.min(100, g.satisfaction + 3);
      addScore(sc, 'amenities', 76);
      this.remember(g, this.welcomeCenter.id, 4, 'such a warm welcome at the pier');
    }
    if (cost) {
      this.world.earn(-cost);
      this.today.welcome = (this.today.welcome ?? 0) + cost;
    }
  }

  /** The beach: how good a few hours on the sand are (0–100). */
  beachQuality(): number {
    const w = this.world;
    const tiles = w.beachTiles();
    if (!tiles.length) return 0;
    const has = (k: string) => w.buildings.some((b) => b.kind === k);
    let q = 45;
    q += this.beachGuarded ? 12 : -12;
    if (has('changingRooms')) q += 8;
    if (has('lockers')) q += 5;
    if (has('towelRental')) q += 6;
    if (has('beachFoodPost') || has('beachClub')) q += 4;
    q += (tiles.reduce((s2, t) => s2 + this.appeal.at(t.x, t.y), 0) / tiles.length) * 0.25;
    const loungers = this.guests.filter((g) => g.state === 'lounging').reduce((n, g) => n + g.size, 0);
    const crowd = loungers / tiles.length;
    if (crowd > 0.6) q -= (crowd - 0.6) * 40;
    return Math.max(0, Math.min(95, q));
  }

  /** A lifeguard on duty at one of the beach's towers. */
  get beachGuarded(): boolean {
    return this.world.buildings.some((b) => b.kind === 'lifeguardTower' && !!this.guardAt(b.id));
  }

  /** On the sand: pay for towels and lockers, rest, have fun, and judge the beach. */
  private enjoyBeach(g: Guest): void {
    const w = this.world;
    const q = this.beachQuality();
    let pay = 0;
    if (w.buildings.some((b) => b.kind === 'towelRental')) pay += 3 * g.size;
    if (w.buildings.some((b) => b.kind === 'lockers')) pay += 2 * g.size;
    pay = Math.min(pay, g.wallet);
    if (pay) {
      g.wallet -= pay;
      this.world.earn(pay);
      this.today.spending += pay;
      this.today.beach = (this.today.beach ?? 0) + pay;
    }
    g.needs.fun = Math.min(100, g.needs.fun + 35);
    g.needs.comfort = Math.min(100, g.needs.comfort + 15);
    addScore(this.scores(g), 'amenities', q, 2);
    if (!this.beachGuarded) this.remember(g, null, -5, 'nobody was watching the swimmers on the beach');
    else if (q >= 70) this.remember(g, null, 7, 'the beach was paradise');
    g.thought = q >= 70 ? 'Paradise.' : q >= 50 ? 'Nice to be on the sand.' : 'Not much of a beach.';
  }

  // ---------- staff (Pass 5) ----------

  /** The operations person guiding a hub's session in a slot, if any. */
  guideFor(hubId: number, slot: Slot): Worker | undefined {
    const task = hubTask(hubId);
    return this.staff.find((w) => w.role === 'operations' && w.shifts?.[slot] === task);
  }

  /** The greeting team: whoever has the morning greeting shift. */
  get greeter(): Worker | undefined {
    return this.staff.find((w) => w.role === 'operations' && w.shifts?.morning === GREET);
  }

  /** The lifeguard at a pool or beach post, if any. */
  guardAt(buildingId: number): Worker | undefined {
    const task = postTask(buildingId);
    return this.staff.find((w) => w.role === 'security' && w.post === task);
  }

  /** Three people to choose from; a new set each time you ask. */
  offerStaff(role: Role): Candidate[] {
    this.candidates[role] = candidates(role, this.rng);
    return this.candidates[role]!;
  }

  hire(role: Role, index: number): { ok: true; worker: Worker } | { ok: false; reason: string } {
    const c = this.candidates[role]?.[index];
    if (!c) return { ok: false, reason: 'Ask for candidates first' };
    const w: Worker = { ...c, id: this.nextWorkerId++, hired: this.day, ...(role === 'operations' ? { shifts: {} } : role === 'security' ? { post: null } : {}) };
    this.staff.push(w);
    this.candidates[role] = this.candidates[role]!.filter((_, i) => i !== index);
    return { ok: true, worker: w };
  }

  fire(id: number): void {
    this.staff = this.staff.filter((w) => w.id !== id);
  }

  /**
   * Give an operations worker a task for a shift (or null to free it). One person per task per
   * shift, and one task per person per shift: whoever had it before is moved off.
   */
  assignShift(workerId: number, slot: Slot, task: string | null): { ok: true } | { ok: false; reason: string } {
    const w = this.staff.find((x) => x.id === workerId);
    if (!w || w.role !== 'operations') return { ok: false, reason: 'Only operations staff work shifts' };
    if (task === GREET && slot !== 'morning') return { ok: false, reason: 'Greeting happens in the morning' };
    if (task) for (const o of this.staff) if (o !== w && o.shifts?.[slot] === task) delete o.shifts[slot];
    w.shifts ??= {};
    if (task) w.shifts[slot] = task;
    else delete w.shifts[slot];
    return { ok: true };
  }

  /** Post a security worker at a pool or beach (or null to stand them down). */
  assignPost(workerId: number, buildingId: number | null): { ok: true } | { ok: false; reason: string } {
    const w = this.staff.find((x) => x.id === workerId);
    if (!w || w.role !== 'security') return { ok: false, reason: 'Only security staff keep watch' };
    const task = buildingId === null ? null : postTask(buildingId);
    if (task) for (const o of this.staff) if (o !== w && o.post === task) o.post = null;
    w.post = task;
    return { ok: true };
  }

  /** Sign-ups some time before each slot (SIGNUP_LEAD), departures at the start. */
  private stepActivities(): void {
    for (const slot of SLOTS) {
      const start = SLOT_START[slot];
      if (this.slotsDone[slot] < 1 && this.minutes >= start - SIGNUP_LEAD[slot]) {
        this.slotsDone[slot] = 1;
        this.signUps(slot);
      }
      if (this.slotsDone[slot] < 2 && this.minutes >= start) {
        this.slotsDone[slot] = 2;
        this.depart(slot);
      }
    }
  }

  /** How long the walk to a building takes, in schedule minutes, with a little to spare. */
  private walkMinutes(g: Guest, b: Building): number {
    return (this.paths.distance(`b${b.id}`, this.access(b), g.tile ?? this.world.dock) / WALK_SPEED) * 1.2 * MINUTES_PER_SECOND;
  }

  /** Trips with a guide are on offer today. */
  private get programme(): boolean {
    return this.dayPlan.some((p) => this.guideFor(p.hubId, p.slot));
  }

  private signUps(slot: Slot): void {
    const entries = this.dayPlan.filter((p) => p.slot === slot);
    for (const e of entries) {
      const b = this.building(e.hubId);
      const def = b && activityOf(b.kind);
      if (!b || !def) continue;
      if (!this.world.hasPath(b)) continue;
      if (!this.guideFor(b.id, slot)) continue; // no guide: nobody can sign up
      const price = activityPrice(def, this.activityPrice(b.id));
      const quality = this.sessionQuality(b.id);
      let people = 0;
      for (const g of this.guests) {
        if (g.roomId === null || g.leaving || g.booking || g.state === 'gone' || g.state === 'arriving' || g.state === 'queued') continue;
        if (people + g.size > def.capacity) continue;
        // Nobody signs up for something they can't walk to in time, or that leaves after they've gone home.
        const wait = SLOT_START[slot] - this.minutes;
        if (this.walkMinutes(g, b) > wait || g.nightsLeft * NIGHT_MINUTES < wait) continue;
        const cost = price * g.size;
        if (cost > g.wallet) continue;
        const bored = 0.35 + 0.65 * ((100 - g.needs.fun) / 100);
        // Word gets round: a better session draws more people.
        const p = interestOf(g.type, def.kind) * (0.6 + 0.4 * bored) * (1 - 0.4 * (cost / g.wallet)) * (0.7 + quality / 200);
        if (this.rng.next() < p) {
          g.booking = { hubId: b.id, slot, phase: 'signed' };
          people += g.size;
        }
      }
    }
  }

  private depart(slot: Slot): void {
    for (const e of this.dayPlan.filter((p) => p.slot === slot)) {
      const b = this.building(e.hubId);
      const def = b && activityOf(b.kind);
      if (!b || !def) continue;
      const booked = this.guests.filter((g) => g.booking?.hubId === b.id && g.booking.slot === slot);
      const group = booked.filter((g) => g.booking!.phase === 'waiting');
      const missed = booked.filter((g) => g.booking!.phase !== 'waiting');
      for (const g of missed) {
        g.booking = null;
        g.judged = true;
        addScore(this.scores(g), 'activities', 35);
        this.remember(g, b.id, -4, `we missed the ${def.name.toLowerCase()}`);
      }
      const guide = this.guideFor(b.id, slot);
      const quality = this.sessionQuality(b.id) + (guide ? (guide.skill - 2) * 6 : 0);
      const minutes = tripMinutes(def, this.world.routeOf(b.id), routeScale(this.world));
      const price = activityPrice(def, this.activityPrice(b.id));
      let revenue = 0;
      for (const g of group) {
        const paid = Math.min(g.wallet, price * g.size);
        g.wallet -= paid;
        g.spentToday += paid;
        revenue += paid;
        g.booking!.phase = 'out';
        g.timer = minutes / MINUTES_PER_SECOND;
        g.thought = `Off on the ${def.name.toLowerCase()}!`;
      }
      if (revenue) {
        this.world.earn(revenue);
        this.today.spending += revenue;
      }
      this.trips.push({
        hubId: b.id,
        slot,
        start: this.minutes,
        end: this.minutes + minutes,
        guestIds: group.map((g) => g.id),
        people: group.reduce((s, g) => s + g.size, 0),
        quality,
        revenue,
        missed: missed.length,
      });
    }
  }

  /** Back from a session: how it went feeds the Activities rating and their fun. */
  private finishTrip(g: Guest, b: Building): void {
    const def = activityOf(b.kind);
    const trip = this.trips.find((t) => t.hubId === b.id && t.guestIds.includes(g.id));
    g.booking = null;
    if (!def || !trip) return;
    const interest = interestOf(g.type, def.kind);
    const score = trip.quality + (interest - 0.5) * 40;
    // A trip is what they came for: it settles what they think, whatever strolls they took before.
    const sc = this.scores(g);
    if (!g.trips) sc.sum.activities = sc.n.activities = 0;
    g.trips = (g.trips ?? 0) + 1;
    g.judged = true;
    addScore(sc, 'activities', score, 3);
    g.needs.fun = Math.min(100, g.needs.fun + 40 + trip.quality * 0.3);
    if (def.kind === 'yoga') g.needs.comfort = Math.min(100, g.needs.comfort + 20);
    g.satisfaction = Math.max(0, Math.min(100, g.satisfaction + (score - 50) / 8));
    const route = this.world.routeOf(b.id);
    const seen = route ? landmarksOn(route, this.world.landmarks) : [];
    const name = def.name.toLowerCase();
    if (score >= 70 && seen.length) this.remember(g, b.id, 9, `the ${name} to the ${seen[0].name.toLowerCase()} was unforgettable`);
    else if (score >= 70) this.remember(g, b.id, 7, `we loved the ${name}`);
    else if (score < 45) this.remember(g, b.id, -5, `the ${name} was a bit dull`);
    g.thought = score >= 70 ? 'What a trip!' : score >= 50 ? 'That was nice.' : 'Meh.';
  }

  /** Start a scenario (or sandbox with null) on the current world. */
  startScenario(id: string | null): void {
    this.campaign?.dispose();
    this.campaign = id ? new Campaign(this, id) : null;
  }

  // ---------- reviews (M5) ----------

  private remember(g: Guest, buildingId: number | null, weight: number, text: string): void {
    if (g.memories.some((m) => m.text === text)) return;
    g.memories.push({ buildingId, weight, text });
    if (g.memories.length > 12) {
      // Keep the most memorable ones.
      g.memories.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
      g.memories.length = 12;
    }
  }

  private writeReview(g: Guest, forceStars?: number): void {
    const sc = this.scores(g);
    // Satisfaction still counts for amenities: it carries how fed and entertained they were.
    const amen = sc.n.amenities ? 0.5 * scoreOf(sc, 'amenities') + 0.5 * g.satisfaction : 0.8 * g.satisfaction;
    sc.sum.amenities = amen;
    sc.n.amenities = 1;
    // A party that never got a room only judges the lodging and the welcome.
    const cats: Partial<Record<RatingCategory, number>> =
      forceStars !== undefined
        ? { lodging: forceStars, amenities: forceStars }
        : (Object.fromEntries(RATING_CATEGORIES.map((c) => [c, starsFor(scoreOf(sc, c))])) as Record<RatingCategory, number>);
    // With trips on offer, only those who joined in (or got bored) rate them; the rest just strolled.
    if (!g.judged && this.programme) delete cats.activities;
    const stars = forceStars ?? starsFor(overallScore(g.type, sc));
    const { text, buildingId } = reviewText(stars, g.memories);
    const who = this.regularOf(g);
    const review: Review = { id: this.nextReviewId++, day: this.day, guestType: g.type, stars, text, buildingId, cats, ...(who ? { by: who.name } : {}) };
    this.reviews.push(review);
    // A travel writer has readers: the same review again, for the rating only.
    if (who?.trait === 'writer') for (let i = 1; i < WRITER_REVIEWS; i++) this.reviews.push({ ...review, id: this.nextReviewId++, echo: true });
    // GDD: "Research Points come from guest reviews (each star = 1 point)".
    if (!this.sharedResearch) this.addResearch(stars);
    if (this.reviews.length > 500) this.reviews.splice(0, this.reviews.length - 500);
    this.emit({ type: 'review', review });
  }

  /**
   * The month's ferry runs (Pass 8): as many parties as want to come, up to what the Welcome
   * Center can greet, on two to eight trips spread from early in the month to the last week.
   */
  private planRuns(): void {
    const f = this.ferry;
    f.runMonth = this.day;
    const total = Math.max(0, Math.min(this.crowdFor(this.day), this.welcomeCapacity)) + this.life.parties;
    this.life.parties = 0;
    const n = Math.max(1, Math.min(8, Math.ceil(total / 2)));
    const first = FERRY_ARRIVES;
    const last = DAY_END - 150;
    f.runs = [];
    for (let i = 0; i < n; i++) {
      const parties = Math.floor(total / n) + (i < total % n ? 1 : 0);
      if (parties > 0) f.runs.push({ at: first + ((last - first) * i) / Math.max(1, n - 1 || 1), parties });
    }
    if (!this.hosting) return;
    // Who's coming is settled now, so you can see them on their way and keep them a room.
    // Your favourites come early, on the first boats.
    let loyal = this.favourite ? LOYAL_PARTIES : 0;
    for (const run of f.runs) run.types = Array.from({ length: run.parties }, () => (loyal-- > 0 ? this.favourite! : this.pickGuestType()));
    // Friends of a social butterfly, and the regular you invited, come on the first ferry.
    const who = this.regulars.find((r) => r.id === this.harbour.guest);
    const extra = [...(who ? [who.type] : []), ...(this.harbour.friends ?? [])];
    this.harbour.friends = undefined;
    this.harbour.guest = undefined;
    if (extra.length) {
      if (!f.runs.length) f.runs.push({ at: first, parties: 0, types: [] });
      const run = f.runs[0];
      run.types!.unshift(...extra);
      run.parties += extra.length;
      if (who) run.regular = who.id;
    }
    this.harbour.trips.forEach((t, i) => {
      const def = boatDef(t.id);
      if (def && !t.landed) f.runs!.push({ at: BOAT_AT + i * 75, parties: boatParties(def), types: boatManifest(def), boat: t.id });
    });
    f.runs.sort((a, b) => a.at - b.at);
  }

  private stepFerry(dt: number): void {
    const f = this.ferry;
    switch (f.phase) {
      case 'away': {
        if (f.runMonth !== this.day || !f.runs) this.planRuns();
        const run = f.runs![0];
        if (run && this.minutes >= run.at && this.minutes < DAY_END - 30) {
          f.runs!.shift();
          f.phase = 'arriving';
          f.cameToday = true;
          f.t = 0;
          const room = MAX_GUESTS - this.onIsland;
          f.toUnload = Math.max(0, Math.min(run.parties, room));
          f.aboard = run.types;
          f.boat = run.boat;
          f.regular = run.regular;
          this.emit({ type: 'ferryArriving' });
        }
        return;
      }
      case 'arriving':
        f.t = Math.min(1, f.t + dt / FERRY_TRAVEL_SECONDS);
        if (f.t >= 1) {
          f.phase = 'docked';
          f.dockedAt = this.minutes;
          f.unloadTimer = 0.3;
          const trip = this.harbour.trips.find((t) => t.id === f.boat);
          if (trip) trip.landed = true;
          this.emit({ type: 'ferryDocked', guests: f.toUnload, ...(f.boat ? { boat: f.boat } : {}) });
        }
        return;
      case 'docked': {
        if (f.toUnload > 0) {
          f.unloadTimer -= dt;
          if (f.unloadTimer <= 0) {
            f.unloadTimer = UNLOAD_INTERVAL;
            f.toUnload--;
            this.spawnGuest(f.aboard?.shift(), f.boat, f.regular);
            f.regular = undefined;
          }
          return;
        }
        // Waiting guests walk aboard; leave once they're on and it's late enough.
        for (const g of this.guests)
          if (g.state === 'waiting') {
            g.state = 'boarding';
            g.waypoints = [{ x: g.x, z: g.z }, this.berth];
            g.wp = 0;
          }
        // It waits a little while (for anyone giving up, or going home), then sails.
        const busy = this.guests.some((g) => g.state === 'boarding');
        if (!busy && this.minutes >= (f.dockedAt ?? 0) + FERRY_DWELL) {
          f.phase = 'leaving';
          this.emit({ type: 'ferryLeft' });
        }
        return;
      }
      case 'leaving':
        f.t = Math.max(0, f.t - dt / FERRY_TRAVEL_SECONDS);
        if (f.t <= 0) f.phase = 'away';
        return;
    }
  }

  private spawnGuest(type = this.pickGuestType(), boat?: string, regular?: number): void {
    const def = GUEST_TYPES[type];
    const [lo, hi] = def.nights;
    const pool = [...def.wishPool];
    const wishes: Wish[] = [];
    for (let n = this.rng.int(...def.wishCount); n > 0 && pool.length; n--)
      wishes.push(pool.splice(Math.floor(this.rng.next() * pool.length), 1)[0]);
    const b = this.berth;
    const d = this.world.dock;
    const g: Guest = {
      id: this.nextGuestId++,
      type,
      size: this.rng.int(...def.size),
      budget: Math.round(this.rng.range(...def.budget)),
      tier: def.tier,
      wishes,
      // A greeting team at the pier keeps people patient a little longer (Pass 5).
      patience: PATIENCE_SECONDS * (this.hasFrontDesk ? 1.5 : 1) * (def.impatient ? 0.5 : 1) * (this.greetingActive ? 1.3 : 1) * (boat || regular ? BOAT_PATIENCE : 1),
      ...(boat ? { boat } : {}),
      ...(regular ? { regular } : {}),
      satisfaction: 50,
      roomScore: 50,
      needs: {
        hunger: this.rng.range(45, 75),
        fun: this.rng.range(50, 80),
        rest: this.rng.range(55, 85),
        comfort: this.rng.range(60, 85),
      },
      wallet: 0,
      spentToday: 0,
      avoid: null,
      declined: [],
      memories: [],
      roomId: null,
      // Most stay a week or two; one party in ten stays much longer (up to 30 nights).
      nightsLeft: this.rng.next() < 0.1 ? Math.min(30, this.rng.int(hi + 3, hi + 16)) : this.rng.int(lo, hi),
      leaving: false,
      state: 'arriving',
      x: b.x,
      z: b.z,
      px: b.x,
      pz: b.z,
      waypoints: [{ x: d.x + 0.5, z: d.y + 3.5 }, this.queueSpot()],
      wp: 0,
      goal: null,
      tile: null,
      insideId: null,
      timer: 0,
      thought: 'Which room is ours?',
      look: Math.floor(this.rng.next() * 1000),
    };
    g.wallet = this.dailySpend(g);
    this.guests.push(g);
    this.today.arrived++;
  }

  /**
   * Who is on the ferry: the rating unlocks richer types (GDD) and shifts the mix
   * from backpackers towards couples.
   */
  private pickGuestType(): GuestType {
    const weights = this.guestMix();
    let r = this.rng.next() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < weights.length; i++) if ((r -= weights[i]) <= 0) return GUEST_TYPE_KEYS[i];
    return 'backpacker';
  }

  /** About how many parties of a kind the ferry brings in a month. */
  expected(type: GuestType): number {
    const weights = this.guestMix();
    const all = weights.reduce((a, b) => a + b, 0);
    const loyal = this.favourite ? LOYAL_PARTIES : 0;
    const others = Math.max(0, Math.min(this.demand, this.welcomeCapacity) - loyal);
    return (others * weights[GUEST_TYPE_KEYS.indexOf(type)]) / (all || 1) + (this.favourite === type ? loyal : 0);
  }

  private guestMix(): number[] {
    const stars = this.rating;
    const share = coupleShare(stars);
    const bias = this.campaign?.def.guestBias ?? {};
    const helipad = this.world.buildings.some((b) => b.kind === 'helipad' && this.world.hasPath(b));
    return GUEST_TYPE_KEYS.map((t) => {
      const d = GUEST_TYPES[t];
      if (stars < d.minStars) return 0;
      if (d.needs && !this.world.buildings.some((b) => b.kind === d.needs && this.world.hasPath(b))) return 0;
      let wgt = t === 'backpacker' ? 1 - share : t === 'couple' ? share : d.weight;
      // A Helipad flies VIPs in (GDD).
      if (t === 'vip' && helipad) wgt *= 3;
      return wgt * (bias[t] ?? 1);
    });
  }

  private dailySpend(g: Guest): number {
    return Math.round(this.rng.range(...GUEST_TYPES[g.type].spend));
  }

  /** How comfortable their room is, from its match score. */
  private roomComfort(g: Guest): number {
    return 40 + g.roomScore * 0.6;
  }

  private stepGuest(g: Guest, dt: number): void {
    this.stepNeeds(g, dt);
    switch (g.state) {
      case 'inline':
        g.timer -= dt;
        if (g.timer <= 0) this.leaveLine(g);
        return;
      case 'arriving':
      case 'walking':
      case 'boarding':
        if (this.walk(g, dt)) this.arrive(g);
        return;
      case 'inside':
        g.timer -= dt;
        if (g.timer <= 0) this.exitBuilding(g);
        return;
      case 'lounging':
        g.timer -= dt;
        if (g.timer <= 0) {
          // Back to the path they came from.
          g.state = 'walking';
          g.goal = { kind: 'leaveBeach' };
          g.waypoints = g.tile ? [this.nodePoint(g.tile)] : [];
          g.wp = 0;
        }
        return;
      case 'queued':
        g.patience -= dt;
        if (g.patience <= 0) this.giveUp(g);
        return;
      case 'waiting':
      case 'gone':
        return;
    }
  }

  /** Meters run down while out on the island; satisfaction follows how they feel. */
  private stepNeeds(g: Guest, dt: number): void {
    if (g.roomId === null || g.leaving) return;
    if (g.state === 'inside' && g.insideId === g.roomId) return;
    if (g.state !== 'walking' && g.state !== 'inline' && g.state !== 'inside') return;
    for (const n of NEEDS) g.needs[n] = Math.max(0, g.needs[n] - DECAY[n] * dt);
    if (g.needs.hunger < 10 && !g.memories.some((m) => m.text === 'we were always hungry')) {
      addScore(this.scores(g), 'amenities', 15);
      this.remember(g, null, -8, 'we were always hungry');
    }
    if (g.needs.fun < 10 && !g.memories.some((m) => m.text === 'there was nothing to do')) {
      g.judged = true;
      addScore(this.scores(g), 'activities', 15);
      this.remember(g, null, -6, 'there was nothing to do');
    }
    const low = g.needs[lowestNeed(g.needs)];
    if (low < 25) g.satisfaction = Math.max(0, g.satisfaction - 0.25 * dt);
    else if (low > 60) g.satisfaction = Math.min(100, g.satisfaction + 0.04 * dt);
  }

  /** Move along waypoints. Returns true on reaching the last one. */
  private walk(g: Guest, dt: number): boolean {
    let budget = WALK_SPEED * dt;
    while (budget > 0 && g.wp < g.waypoints.length) {
      const t = g.waypoints[g.wp];
      const dx = t.x - g.x;
      const dz = t.z - g.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= budget) {
        g.x = t.x;
        g.z = t.z;
        budget -= dist;
        g.wp++;
        // Passing a tile centre on the grid updates the guest's tile.
        const tx = t.x - 0.5;
        const tz = t.z - 0.5;
        if (t.tile) {
          if (this.world.isPath(t.tile.x, t.tile.y)) g.tile = { ...t.tile };
        } else if (Number.isInteger(tx) && Number.isInteger(tz) && this.world.isPath(tx, tz)) g.tile = { x: tx, y: tz };
      } else {
        g.x += (dx / dist) * budget;
        g.z += (dz / dist) * budget;
        budget = 0;
      }
    }
    return g.wp >= g.waypoints.length;
  }

  private arrive(g: Guest): void {
    if (g.state === 'arriving') {
      if (g.roomId === null) {
        g.state = 'queued';
        if (this.autoCheckIn) this.autoAssign(g);
        return;
      }
      g.state = 'walking';
      g.tile = { ...this.world.dock };
      return this.decide(g);
    }
    if (g.state === 'boarding') {
      g.state = 'gone';
      this.today.departed++;
      return;
    }
    const goal = g.goal;
    if (!goal) return this.decide(g);
    if (goal.kind === 'dock' && g.departing && this.ferry.phase !== 'docked') {
      // Between ferries, a water taxi takes them home.
      g.state = 'boarding';
      g.waypoints = [{ x: g.x, z: g.z }, this.berth];
      g.wp = 0;
      return;
    }
    if (goal.kind === 'dock') {
      g.state = 'waiting';
      return;
    }
    if (goal.kind === 'beach') {
      // Step off the path onto a free spot on the sand nearby.
      const at = g.tile;
      const spots = this.world.beachTiles().filter((t) => !this.world.buildingAt(t.x, t.y));
      if (!at || !spots.length) return this.decide(g);
      spots.sort((a, b) => Math.abs(a.x - at.x) + Math.abs(a.y - at.y) - (Math.abs(b.x - at.x) + Math.abs(b.y - at.y)));
      const spot = spots[Math.floor(this.rng.next() * Math.min(spots.length, 8))];
      g.goal = { kind: 'beachSpot' };
      g.waypoints = [{ x: spot.x + this.rng.range(0.25, 0.75), z: spot.y + this.rng.range(0.25, 0.75) }];
      g.wp = 0;
      return;
    }
    if (goal.kind === 'beachSpot') {
      g.state = 'lounging';
      g.timer = this.rng.range(10, 16);
      return this.enjoyBeach(g);
    }
    if (goal.kind === 'leaveBeach') {
      g.state = 'walking';
      return this.decide(g);
    }
    if (goal.kind === 'tile') {
      g.needs.fun = Math.min(100, g.needs.fun + STROLL_FUN);
      // Exploring counts as a (modest) activity, better where the island is pretty.
      if (!g.trips) addScore(this.scores(g), 'activities', 38 + this.appeal.at(goal.tile.x, goal.tile.y) * 0.3);
      this.lookAround(g);
      g.thought = this.rng.pick(['What a lovely island.', 'Look at that water!', 'Nice little stroll.']);
      return this.decide(g);
    }
    const b = this.building(goal.id);
    if (!b) return this.decide(g);
    if (goal.purpose === 'food') return this.arriveAtVenue(g, b);
    if (goal.purpose === 'activity') {
      if (g.booking?.hubId !== b.id || g.booking.phase !== 'going') return this.decide(g);
      // Wait at the meeting point (inside, out of the way) until the session starts.
      g.booking.phase = 'waiting';
      g.state = 'inside';
      g.insideId = b.id;
      g.timer = OVERNIGHT;
      g.thought = 'Waiting for the group to set off.';
      return;
    }
    g.state = 'inside';
    g.insideId = b.id;
    g.timer =
      goal.purpose === 'room' && this.minutes >= (GUEST_TYPES[g.type].bedtime ?? EVENING) ? OVERNIGHT : this.rng.range(8, 14);
    g.thought = g.timer > OVERNIGHT / 2 ? 'Good night!' : 'A little rest.';
  }

  // ---------- venues (M4) ----------

  /** At a food venue: buy if the price suits them, then get served or join the line. */
  private arriveAtVenue(g: Guest, b: Building): void {
    const def = this.venueDef(b);
    if (!def) return this.decide(g);
    const v = this.venue(b.id);
    const price = this.partyPrice(g, b, v);
    const name = BUILDINGS[b.kind].name;
    if (price > 0) {
      if (g.wallet < price) return this.walkAway(g, b, v, `Can’t afford the ${name}.`, 2);
      if (this.rng.next() > buyChance(g.type, v.price)) {
        g.declined.push(b.id);
        return this.walkAway(g, b, v, `The ${name} is too pricey!`, 4);
      }
    }
    if (v.serving < def.capacity) return this.serve(g, b, v);
    if (v.line.length >= def.lineMax) return this.walkAway(g, b, v, `The line at the ${name} is huge!`, 4);
    v.line.push(g.id);
    g.state = 'inline';
    g.insideId = b.id;
    g.timer = LINE_PATIENCE;
    g.thought = `Waiting in line at the ${name}.`;
  }

  /** What a party pays at a venue: per person, or per child at the Kids' Club. */
  private partyPrice(g: Guest, b: Building, v: Venue): number {
    // Chef School: guests gladly pay more for a meal.
    const chef = this.upgraded('chefSchool') && VENUES[b.kind]?.need === 'hunger' ? CHEF_PRICE : 1;
    const each = Math.round(priceOf(b.kind, v.price) * chef);
    const people = this.venueDef(b)?.perChild ? Math.max(1, g.size - 2) : g.size;
    // Bolt-ons: cocktails with the meal, drinks in the pool.
    if (hasModule(b, 'swimBar')) return 6 * people;
    return hasModule(b, 'cocktailBar') ? Math.round(each * 1.2) * people : each * people;
  }

  private walkAway(g: Guest, b: Building, v: Venue, thought: string, penalty: number): void {
    v.lostToday++;
    addScore(this.scores(g), ratingOf(b.kind) === 'activities' ? 'activities' : 'amenities', 30);
    this.remember(g, b.id, -penalty * 2, thought.replace(/[.!]$/, '').replace(/^./, (c) => c.toLowerCase()));
    g.satisfaction = Math.max(0, g.satisfaction - penalty);
    g.thought = thought;
    g.avoid = b.id;
    this.decide(g);
  }

  private serve(g: Guest, b: Building, v: Venue): void {
    const def = this.venueDef(b)!;
    const price = this.partyPrice(g, b, v);
    const crowded = v.serving + 1 > def.capacity / 2 || v.line.length > 0;
    v.serving++;
    v.visitsToday++;
    v.revenueToday += price;
    g.wallet -= price;
    g.spentToday += price;
    this.today.spending += price;
    const supplies = Math.round(price * SUPPLIES_SHARE * (this.upgraded('suppliers') ? 0.75 : 1) * this.life.supplies);
    this.today.supplies += supplies;
    this.world.earn(price - supplies);
    const name = BUILDINGS[b.kind].name;
    const room = g.roomId !== null ? this.building(g.roomId) : undefined;
    if (room && this.roomDistance(room, `b${b.id}`, this.access(b)) > this.farTiles)
      this.remember(g, b.id, -9, `the walk to the ${name} was endless`);
    else if (v.price <= 1) this.remember(g, b.id, 7, `the ${name} was great value`);
    else this.remember(g, b.id, 4, `we loved the ${name}`);
    g.needs[def.need] = Math.min(100, g.needs[def.need] + def.gain);
    for (const [n, add] of Object.entries(def.bonus ?? {})) {
      const k = n as keyof Meters;
      g.needs[k] = Math.min(100, g.needs[k] + (add ?? 0));
    }
    // A bargain pleases; a steep price stings a little even when they pay it.
    let mood = price === 0 || v.price <= 2 ? 3 : -2;
    mood += this.starsOf(b);
    if (def.need === 'hunger' && this.upgraded('chefSchool')) mood += 2;
    const type = GUEST_TYPES[g.type];
    if (type.likes.includes(b.kind)) {
      mood += 3;
      this.remember(g, b.id, 8, `we loved the ${name}`);
    }
    if (type.dislikes.includes(b.kind)) {
      mood -= 4;
      this.remember(g, b.id, -6, `the ${name} wasn’t for us`);
    }
    if (type.hatesCrowds && crowded) {
      mood -= 4;
      this.remember(g, b.id, -8, `the ${name} was far too crowded`);
    }
    // Richer guests notice a budget venue (quality class below their tier).
    if (g.tier - BUILDINGS[b.kind].quality >= 2) {
      mood -= 2;
      this.remember(g, b.id, -3, `the ${name} felt a bit basic`);
    }
    g.satisfaction = Math.max(0, Math.min(100, g.satisfaction + mood));
    const cat = ratingOf(b.kind) === 'activities' ? 'activities' : 'amenities';
    if (cat === 'activities') g.judged = true;
    // Pools need a lifeguard: without one, parents (and everyone else) relax less.
    let unsafe = 0;
    if (b.kind === 'pool' && !this.guardAt(b.id)) {
      unsafe = 18;
      this.remember(g, b.id, -5, 'there was no lifeguard at the pool');
    }
    addScore(this.scores(g), cat, 64 + mood * 6 - wearPenalty(conditionOf(b)) - unsafe);
    this.lookAround(g);
    g.state = 'inside';
    g.insideId = b.id;
    g.timer = def.service * this.rng.range(0.85, 1.15);
    g.avoid = null;
    g.thought =
      price === 0
        ? `Splashing about in the ${name}!`
        : v.price <= 1
          ? `Great prices at the ${name}!`
          : def.need === 'hunger'
            ? `Eating at the ${name}.`
            : `Having fun at the ${name}.`;
    if (price > 0 && this.hosting) this.tallySale(b.kind);
    if (price > 0) this.emit({ type: 'purchase', guestId: g.id, buildingId: b.id, amount: price });
  }

  private leaveLine(g: Guest): void {
    const b = g.insideId !== null ? this.building(g.insideId) : undefined;
    if (b) {
      const v = this.venue(b.id);
      v.line = v.line.filter((id) => id !== g.id);
      g.insideId = null;
      return this.walkAway(g, b, v, 'I waited too long in that line.', 5);
    }
    g.insideId = null;
    g.state = 'walking';
    this.decide(g);
  }

  /** A seat came free: serve the next guest in line. */
  private pullLine(b: Building): void {
    const def = this.venueDef(b);
    if (!def) return;
    const v = this.venue(b.id);
    while (v.serving < def.capacity && v.line.length) {
      const g = this.guest(v.line.shift()!);
      if (g && g.state === 'inline') this.serve(g, b, v);
    }
  }

  private exitBuilding(g: Guest): void {
    const b = g.insideId !== null ? this.building(g.insideId) : undefined;
    if (b && this.venueDef(b)) {
      const v = this.venue(b.id);
      v.serving = Math.max(0, v.serving - 1);
      this.pullLine(b);
    } else if (b && g.booking?.hubId === b.id && g.booking.phase === 'out') {
      this.finishTrip(g, b);
    } else if (b && b.id === g.roomId) {
      g.needs.rest = Math.min(100, g.needs.rest + NAP_REST);
      g.needs.comfort = Math.max(g.needs.comfort, this.roomComfort(g));
      if (hasModule(b, 'roofPool')) g.needs.fun = Math.min(100, g.needs.fun + 30);
    }
    g.insideId = null;
    g.state = 'walking';
    // They reappear at the path tile they went in from (g.tile is unchanged).
    if (g.tile) {
      const n = this.nodePoint(g.tile);
      g.x = n.x;
      g.z = n.z;
    }
    this.decide(g);
  }

  // ---------- check-in (M3) ----------

  /** Put a queued (or still arriving) party into a room. */
  checkIn(guestId: number, roomId: number, auto = false): CheckInResult {
    const g = this.guest(guestId);
    if (!g || !isUnhoused(g)) return { ok: false, reason: 'They already have a room' };
    const room = this.building(roomId);
    if (!room || !this.isRoom(room)) return { ok: false, reason: 'That isn’t a room' };
    if (!this.hasVacancy(room)) return { ok: false, reason: 'No free room there' };
    const route = this.paths.route(`b${room.id}`, accessOf(this.world, room), this.world.dock);
    if (!route) return { ok: false, reason: 'They can’t walk there' };

    const score = Math.max(0, this.match(g, room).score - (auto ? AUTO_PENALTY : 0));
    g.roomId = room.id;
    g.satisfaction = score;
    g.roomScore = score;
    addScore(this.scores(g), 'lodging', score - wearPenalty(conditionOf(room)));
    addScore(this.scores(g), 'decor', this.appeal.viewFor(g.type, room.x, room.y));
    this.welcomeParty(g);
    if (GUEST_TYPES[g.type].impatient && !this.hasFrontDesk) {
      g.satisfaction = Math.max(0, g.satisfaction - 10);
      this.remember(g, null, -8, 'check-in took forever');
    }
    if (score >= 75) this.remember(g, room.id, 8, 'our room was perfect');
    else if (score < 45) this.remember(g, room.id, -8, 'our room wasn’t what we hoped for');
    g.thought = score >= 75 ? 'This is perfect!' : score >= 50 ? 'This will do.' : 'Hmm, not what we hoped for.';
    // Walk from wherever they stand on the pier onto the island.
    const d = this.world.dock;
    g.state = 'arriving';
    g.waypoints = [
      { x: d.x + 0.5, z: Math.min(g.z, d.y + 3.5) },
      { x: d.x + 0.5, z: d.y + 1.2 },
      { x: d.x + 0.5, z: d.y + 0.5 },
    ];
    g.wp = 0;
    this.today.housed++;
    if (!auto && score >= HEART_MATCH) g.byHand = true;
    if (g.regular) g.asked = !auto && this.suits(g, room);
    if (this.hosting) {
      this.settleIn(g, room);
      const t = this.season.tally;
      t.hosted++;
      if (g.byHand) t.great++;
      if (this.season.goal?.guest === g.type) t.street[g.type] = Math.max(t.street[g.type] ?? 0, groupAround(this, g));
      this.checkSeason();
    }
    this.emit({ type: 'checkedIn', guestId: g.id, roomId: room.id, score, auto });
    return { ok: true, score };
  }

  // ---------- hearts, boats and neighbours (Pass 18) ----------

  /** Parties staying next door to a room: in the same building, or in one right beside it. */
  neighboursOf(room: Building, except?: number): Guest[] {
    const next = (o: Building): boolean => {
      if (o.id === room.id) return true;
      if (o.parentId !== room.parentId) return false;
      if (room.parentId === undefined) return this.near(room, o, 2);
      // Inside the Main Building: a door or two along the same floor.
      const w = this.building(room.parentId)?.size?.w ?? 1;
      const [a, b] = [room.room, o.room];
      return !!a && !!b && a.f === b.f && Math.abs((a.c % w) - (b.c % w)) <= 4 && Math.abs(Math.floor(a.c / w) - Math.floor(b.c / w)) <= 2;
    };
    const beside = new Map<number, boolean>();
    return this.guests.filter((g) => {
      if (g.id === except || g.roomId === null || g.leaving) return false;
      if (!beside.has(g.roomId)) {
        const o = this.building(g.roomId);
        beside.set(g.roomId, !!o && next(o));
      }
      return beside.get(g.roomId)!;
    });
  }

  /** How two kinds next door to each other get on here: with Soundproof Rooms, nobody minds. */
  getOn(a: GuestType, b: GuestType): number {
    const p = getOn(a, b);
    return p < 0 && this.upgraded('betterBeds') ? 0 : p;
  }

  /** The best and the worst of the company next door; a crowd of either counts once. */
  private neighbourNotes(type: GuestType, room: Building, self?: number): MatchNote[] {
    const all = this.neighboursOf(room, self).map((g) => ({ g, points: this.getOn(type, g.type) }));
    const notes: MatchNote[] = [];
    const best = all.filter((x) => x.points > 0).sort((a, b) => b.points - a.points)[0];
    const worst = all.filter((x) => x.points < 0).sort((a, b) => a.points - b.points)[0];
    const name = (g: Guest) => GUEST_TYPES[g.type].name.toLowerCase();
    if (best) notes.push({ ok: true, text: best.g.type === type ? `Another ${name(best.g)} next door` : `${GUEST_TYPES[best.g.type].name} next door`, points: best.points });
    if (worst) notes.push({ ok: false, text: type === 'vip' ? 'No privacy next door' : `Clash with the ${name(worst.g)} next door`, points: worst.points });
    return notes;
  }

  /** Would this room give a party from a special boat what the boat asked for? */
  pleases(g: Guest, room: Building, score = this.match(g, room).score): boolean {
    const w = boatDef(g.boat)?.wish;
    if (!w) return false;
    if (w.kind === 'near') return this.wishMet(room, w.wish);
    return w.kind === 'great' ? score >= HEART_MATCH : this.neighboursOf(room, g.id).some((o) => o.boat === g.boat);
  }

  /** Someone moves in: the neighbours notice, and the boat they came on may get its wish. */
  private settleIn(g: Guest, room: Building): void {
    const around = this.neighboursOf(room, g.id);
    for (const o of around) {
      const p = this.getOn(o.type, g.type);
      if (!p) continue;
      o.satisfaction = Math.max(0, Math.min(100, o.satisfaction + (p > 0 ? 3 : -5)));
      if (p < 0) this.remember(o, room.id, -5, 'the neighbours weren’t our kind of people');
    }
    const trip = this.harbour.trips.find((t) => t.id === g.boat);
    const def = boatDef(g.boat);
    if (!trip || !def?.wish) return;
    const w = def.wish;
    if (this.pleases(g, room, g.roomScore)) g.kept = true;
    if (w.kind === 'together') for (const o of around) if (o.boat === g.boat) o.kept = true;
    trip.kept = this.guests.filter((o) => o.boat === g.boat && o.kept).length;
    if (trip.kept >= w.need && !trip.paid) {
      trip.paid = true;
      this.world.earn(def.coins ?? 0);
      this.season.tally.kept.push(def.id);
      this.addHearts(def.guests[0][0], THANKS);
      this.today.thanks = (this.today.thanks ?? 0) + (def.coins ?? 0);
      this.emit({ type: 'promiseKept', boat: def.id, coins: def.coins ?? 0 });
    }
  }

  private addHearts(type: GuestType, n: number): number {
    const t = this.season.tally;
    t.hearts[type] = (t.hearts[type] ?? 0) + n;
    const have = (this.harbour.hearts[type] = Math.min(HEARTS_MAX, (this.harbour.hearts[type] ?? 0) + n));
    this.checkSeason();
    return have;
  }

  // ---------- seasons (Pass 19) ----------

  /** The goal's last month is over: time for the review. */
  get seasonOver(): boolean {
    return !!this.season.goal && this.day >= lastMonth(this.season) && !!this.night;
  }

  /** The goals to choose from. They stay the same until one is chosen. */
  get seasonOffers(): SeasonGoal[] {
    const s = this.season;
    if (s.offersOn !== this.day) {
      s.offers = drawGoals(this, s);
      s.offersOn = this.day;
    }
    return s.offers;
  }

  /** Begin a season with one of the goals on offer; at the end of a month it starts with the next. */
  chooseGoal(id: string): Result {
    const goal = this.seasonOffers.find((g) => g.id === id);
    if (!goal) return { ok: false, reason: 'That goal isn’t on offer' };
    if (this.season.goal && !this.seasonOver) return { ok: false, reason: 'This season isn’t over yet' };
    this.beginSeason(goal, this.night ? this.day + 1 : this.day);
    return { ok: true };
  }

  /** The easy goal a new player starts with, unasked. */
  firstSeason(): void {
    this.beginSeason({ ...FIRST_GOAL }, this.day);
  }

  private beginSeason(goal: SeasonGoal, start: number): void {
    this.closeSeason();
    const s = this.season;
    Object.assign(s, { goal, start, stars: 0, tally: freshTally(this.rating), offers: [], offersOn: 0 });
    // The boat it's about should be there to choose tonight.
    if (!this.harbour.booked.length) this.harbour.offersFor = 0;
  }

  /** Into the record, with the stars it won. */
  private closeSeason(): void {
    const s = this.season;
    if (!s.goal) return;
    s.past.push({ number: s.number, start: s.start, icon: s.goal.icon, name: s.goal.name, stars: s.stars });
    if (s.past.length > 40) s.past.shift();
    s.number++;
    s.goal = null;
  }

  private tallySale(kind: BuildingKind): void {
    const t = this.season.tally;
    t.sold[kind] = (t.sold[kind] ?? 0) + 1;
    if (this.season.goal?.building === kind) this.checkSeason();
  }

  private seasonNight(r: NightReport): void {
    const t = this.season.tally;
    t.profit += r.profit;
    if (r.stats.arrived > 0 && r.stats.turnedAway === 0) t.patient++;
    this.checkSeason();
  }

  /** Reached the goal, or its second star? Told once each. */
  private checkSeason(): void {
    const s = this.season;
    if (!s.goal || s.stars === 2 || this.day < s.start || this.day > lastMonth(s)) return;
    const at = goalProgress(s, this);
    if (s.stars === 0 && at >= s.goal.target) this.starSeason(1, s.goal.xp);
    if (s.stars === 1 && at >= s.goal.more) this.starSeason(2, MORE_XP);
  }

  private starSeason(stars: 1 | 2, xp: number): void {
    this.season.stars = stars;
    if (!this.sharedResearch) this.addResearch(xp);
    this.emit({ type: 'seasonGoal', goal: this.season.goal!, stars, xp });
  }

  /** Special boats you can have come in a month. */
  get berths(): number {
    return berthsAt(this.welcomeCenter?.level ?? 1);
  }

  /** The boat the season is about, until it has been pleased. */
  private get wantedBoat(): string | undefined {
    const s = this.season;
    return s.goal?.boat && !s.tally.kept.includes(s.goal.boat) && this.day < lastMonth(s) ? s.goal.boat : undefined;
  }

  /** The boats on offer for next month. They stay the same until the month is over. */
  get boatOffers(): BoatDef[] {
    const h = this.harbour;
    if (h.offersFor !== this.day + 1) {
      const rng = new Rng(h.dice);
      h.offers = drawOffers(h, this.rating, (k) => this.world.buildings.some((b) => b.kind === k), () => rng.next(), this.wantedBoat, this.upgraded('brochures'));
      h.dice = rng.state;
      h.offersFor = this.day + 1;
    }
    return h.offers.map((id) => boatDef(id)!).filter(Boolean);
  }

  /** Have a boat come next month: its hearts are spent now. */
  bookBoat(id: string): { ok: true } | { ok: false; reason: string } {
    const def = this.boatOffers.find((b) => b.id === id);
    const h = this.harbour;
    if (!def) return { ok: false, reason: 'That boat isn’t on offer' };
    if (h.booked.includes(id)) return { ok: false, reason: 'Already booked' };
    if (h.booked.length >= this.berths) return { ok: false, reason: 'A bigger Welcome Center can greet more boats' };
    if (!this.canAfford(def)) return { ok: false, reason: 'Not enough hearts' };
    if (h.pass && Object.keys(def.cost).length) h.pass = undefined;
    else for (const [t, n] of Object.entries(def.cost)) h.hearts[t as GuestType]! -= n;
    h.booked.push(id);
    return { ok: true };
  }

  /** Enough hearts for a boat, or a sea captain has paid for it. */
  canAfford(def: BoatDef): boolean {
    return !!this.harbour.pass || canPay(def.cost, this.harbour.hearts);
  }

  // ---------- regulars (Pass 21) ----------

  regularOf(g: Guest): Regular | undefined {
    return g.regular ? this.regulars.find((r) => r.id === g.regular) : undefined;
  }

  /** Does this room have what a regular always asks for? */
  suits(g: Guest, room: Building): boolean {
    const r = this.regularOf(g);
    if (!r) return false;
    const next = () => this.neighboursOf(room, g.id);
    switch (r.trait) {
      case 'writer':
        return !next().some((o) => this.getOn(g.type, o.type) < 0);
      case 'friends':
        return next().some((o) => o.type === g.type);
      case 'spender':
        return this.roomTier(room) >= Math.min(4, GUEST_TYPES[g.type].tier + 1);
      case 'captain':
        return this.starsOf(room) >= 1;
      case 'foodie':
        return this.wishMet(room, 'buffet');
    }
  }

  /** Staying here now, or already on the way. */
  regularHere(id: number): boolean {
    const f = this.ferry;
    return this.harbour.guest === id || f.regular === id || !!f.runs?.some((r) => r.regular === id) || this.guests.some((g) => g.regular === id && !g.leaving && g.state !== 'gone');
  }

  /** The regular who wrote to ask for a room next month: one letter a season. */
  get letter(): Regular | undefined {
    const h = this.harbour;
    const season = Math.floor(this.day / SEASON_MONTHS);
    if (h.letterOn !== season && this.regulars.length) {
      const free = this.regulars.filter((r) => !this.regularHere(r.id));
      const rng = new Rng(h.dice ^ (season * 7919 + 13));
      h.letterOn = season;
      h.letter = free[Math.floor(rng.next() * free.length)]?.id;
    }
    return this.regulars.find((r) => r.id === h.letter && !this.regularHere(r.id));
  }

  inviteCost(id: number): number {
    return this.letter?.id === id ? 0 : INVITE_XP;
  }

  /** Have a regular come next month, one at a time. Whoever wrote comes for nothing. */
  invite(id: number): { ok: true } | { ok: false; reason: string } {
    const h = this.harbour;
    const r = this.regulars.find((x) => x.id === id);
    if (!r) return { ok: false, reason: 'You don’t know them' };
    if (h.invited) return { ok: false, reason: 'One regular a month' };
    if (this.regularHere(id)) return { ok: false, reason: `${r.name} is here already` };
    const cost = this.inviteCost(id);
    if (this.research.points < cost) return { ok: false, reason: 'Not enough XP' };
    this.research.points -= cost;
    if (!cost) h.letter = undefined;
    h.invited = id;
    return { ok: true };
  }

  /** A party goes home: a regular leaves their gift, and a delighted stranger may become one. */
  private sayGoodbye(g: Guest): void {
    const r = this.regularOf(g);
    if (r) {
      const pleased = !!g.asked && g.satisfaction >= HEART_MOOD;
      r.visits++;
      if (pleased) {
        r.pleased++;
        const h = this.harbour;
        if (r.trait === 'friends') h.friends = [...(h.friends ?? []), ...Array.from({ length: FRIENDS }, () => g.type)];
        if (r.trait === 'captain') h.pass = true;
        if (r.trait === 'foodie') this.addHearts(g.type, FOODIE_HEARTS);
        if (r.trait === 'spender') {
          this.world.earn(TIP);
          this.today.thanks = (this.today.thanks ?? 0) + TIP;
        }
        this.season.tally.regulars = (this.season.tally.regulars ?? 0) + 1;
        this.checkSeason();
      }
      this.emit({ type: 'regularLeft', regular: r, pleased });
      return;
    }
    const season = Math.floor((this.day - 1) / SEASON_MONTHS);
    if (g.regular || !g.byHand || g.satisfaction < REGULAR_MOOD || this.harbour.metOn === season || this.regulars.length >= REGULARS_MAX) return;
    this.harbour.metOn = season;
    const rng = new Rng((this.harbour.dice ^ (g.id * 2654435761)) | 0);
    const regular = meetRegular(this.regulars, g.type, () => rng.next());
    this.regulars.push(regular);
    this.emit({ type: 'newRegular', regular });
  }

  /** Who's on the way this month: the ferry's next trips and the special boats, soonest first. */
  get onTheWay(): Array<{ at: number; types: GuestType[]; boat?: string; regular?: number }> {
    return (this.ferry.runs ?? []).filter((r) => r.types).map((r) => ({ at: r.at, types: r.types!, ...(r.boat ? { boat: r.boat } : {}), ...(r.regular ? { regular: r.regular } : {}) }));
  }

  /** Best free room for a party, or null. */
  bestRoom(g: Guest): { room: Building; score: number } | null {
    let best: { room: Building; score: number } | null = null;
    for (const b of this.world.buildings) {
      if (!this.hasVacancy(b)) continue;
      const score = this.match(g, b).score;
      if (!best || score > best.score) best = { room: b, score };
    }
    return best;
  }

  private autoAssign(g: Guest): boolean {
    const best = this.bestRoom(g);
    return !!best && this.checkIn(g.id, best.room.id, true).ok;
  }

  /** Auto-assign every party in the queue (needs a Front Desk). Returns how many got a room. */
  autoCheckInAll(): number {
    if (!this.hasFrontDesk && !this.autoCheckIn) return 0;
    let n = 0;
    for (const g of this.queue) if (this.autoAssign(g)) n++;
    return n;
  }

  private giveUp(g: Guest): void {
    g.leaving = true;
    g.departing = true;
    g.satisfaction = 0;
    g.thought = 'We waited ages for a room. Never again!';
    g.state = 'waiting';
    // No ferry in: the water taxi takes them (Pass 8).
    if (this.ferry.phase !== 'docked') {
      g.state = 'boarding';
      g.waypoints = [{ x: g.x, z: g.z }, this.berth];
      g.wp = 0;
    }
    this.today.turnedAway++;
    this.remember(g, null, -20, 'we waited ages on the pier and never got a room');
    // Not everyone who leaves bothers to write a review.
    if (this.rng.next() < 0.5) this.writeReview(g, 1);
    this.emit({ type: 'gaveUp', guestId: g.id });
  }

  /**
   * Pick what to do next: whatever best fills their emptiest meters, weighted by
   * walking distance, the 12-tile rule, queues and prices.
   */
  private decide(g: Guest): void {
    if (g.leaving) return this.plan(g, { kind: 'dock' });
    if (g.roomId === null || !this.building(g.roomId)) {
      g.roomId = null;
      g.leaving = true;
      g.thought = 'My room is gone!';
      return this.plan(g, { kind: 'dock' });
    }
    const bk = g.booking;
    if (bk && bk.phase === 'signed' && this.building(bk.hubId) && this.minutes >= SLOT_START[bk.slot] - Math.max(GATHER_LEAD, this.walkMinutes(g, this.building(bk.hubId)!) + 60)) {
      bk.phase = 'going';
      g.thought = 'Time to meet the group!';
      return this.plan(g, { kind: 'building', id: bk.hubId, purpose: 'activity' });
    }
    if (this.minutes >= (GUEST_TYPES[g.type].bedtime ?? EVENING))
      return this.plan(g, { kind: 'building', id: g.roomId, purpose: 'room' });

    const options = this.options(g);
    let best = options[0];
    let bestU = -1;
    for (const o of options) {
      const u = o.utility * this.rng.range(0.75, 1.25);
      if (u > bestU) {
        bestU = u;
        best = o;
      }
    }
    g.avoid = null;
    if (best.goal.kind === 'building' && best.goal.purpose === 'food' && g.needs.hunger < 35)
      g.thought = 'I’m starving!';
    this.plan(g, best.goal);
  }

  /** Every choice a guest could make right now, with how much they'd like it. */
  options(g: Guest): Array<{ goal: Goal; utility: number }> {
    const out: Array<{ goal: Goal; utility: number }> = [];
    const room = g.roomId !== null ? this.building(g.roomId) : undefined;
    const from = g.tile;
    const m = g.needs;
    const sky = this.sky;

    for (const b of this.world.buildings) {
      const def = this.venueDef(b);
      if (!def || !from || b.id === g.avoid || g.declined.includes(b.id)) continue;
      const key = `b${b.id}`;
      const goals = this.access(b);
      const d = this.paths.distance(key, goals, from);
      if (d >= UNREACHABLE) continue;
      const v = this.venue(b.id);
      const deficit = 100 - m[def.need];
      const type = GUEST_TYPES[g.type];
      if (def.only && !def.only.includes(g.type)) continue;
      let u = Math.min(def.gain, deficit) * (deficit > 30 ? 1 : 0.3);
      if (type.likes.includes(b.kind)) u *= 1.6;
      // Taste: a place two classes above their budget isn't their kind of place.
      if (BUILDINGS[b.kind].quality - g.tier >= 2) u *= 0.25;
      if (type.dislikes.includes(b.kind)) u *= 0.15;
      for (const [n, add] of Object.entries(def.bonus ?? {})) u += Math.min(add ?? 0, 100 - m[n as keyof Meters]) * 0.5;
      u *= 1 / (1 + d / (GUEST_TYPES[g.type].walkShy ? 5 : 8));
      // The 12-tile rule is measured from their room's door.
      if (room && this.roomDistance(room, key, goals) > this.farTiles) u *= FAR_FACTOR;
      if (hasModule(b, 'neonSign')) u *= 1.35;
      if (this.living) u *= (1 + this.starsOf(b) * 0.08) * skyPull(sky, b.kind) * (this.minutes >= 17 * 60 && LATE.has(b.kind) && this.upgraded('happyHour') ? 1.6 : 1);
      u *= 1 / (1 + v.line.length / 2);
      // Price isn't known until they get there (GDD); only an empty wallet keeps them away.
      if (g.wallet < this.partyPrice(g, b, v)) u = 0;
      out.push({ goal: { kind: 'building', id: b.id, purpose: 'food' }, utility: u });
    }

    if (room) {
      const deficit = 100 - m.rest + (100 - m.comfort) * 0.5;
      const d = from ? this.paths.distance(`b${room.id}`, this.access(room), from) : 0;
      out.push({ goal: { kind: 'building', id: room.id, purpose: 'rest' }, utility: ((deficit * 0.6) / (1 + d / 10)) * (sky === 'rain' || sky === 'storm' ? 1.4 : 1) });
    }

    // The beach (Pass 5): fun and comfort, if a path reaches it.
    if (from && !this.life.noBeach) {
      const entrances = this.world.beachEntrances();
      if (entrances.length) {
        const d = this.paths.distance('beach', entrances, from);
        if (d < UNREACHABLE) {
          const q = this.beachQuality();
          const u = ((100 - m.fun) * 0.35 + (100 - m.comfort) * 0.15 + 6) * (0.6 + q / 200);
          out.push({ goal: { kind: 'beach' }, utility: (u / (1 + d / 8)) * skyPull(sky, 'beach') });
        }
      }
    }

    const tiles = this.world.pathTiles();
    // A stroll is the free fallback for fun: always possible, but less fun than a venue.
    out.push({ goal: { kind: 'tile', tile: this.rng.pick(tiles) }, utility: ((100 - m.fun) * 0.2 + 4) * skyPull(sky, 'stroll') });
    return out;
  }

  /** Tiles guests will happily walk from their room. */
  private get farTiles(): number {
    return this.upgraded('golfCarts') ? Infinity : FAR_TILES;
  }

  private roomDistance(room: Building, key: string, goals: Tile[]): number {
    let best = UNREACHABLE;
    for (const t of this.access(room)) best = Math.min(best, this.paths.distance(key, goals, t));
    return best;
  }

  /** Turn a goal into waypoints from the guest's current tile. */
  private plan(g: Guest, goal: Goal, retried = false): void {
    // On the sand they walk straight; nothing to route.
    if (goal.kind === 'beachSpot' || goal.kind === 'leaveBeach') return;
    if (goal.kind === 'beach' && !this.world.beachReached()) return retried ? this.strand(g) : this.decide(g);
    // A stroll target that is no longer a path is simply forgotten.
    if (goal.kind === 'tile' && !this.world.isPath(goal.tile.x, goal.tile.y)) {
      if (retried) goal = { kind: 'dock' };
      else return this.decide(g);
    }
    g.goal = goal;
    g.state = 'walking';
    const from = g.tile && this.world.isPath(g.tile.x, g.tile.y) ? g.tile : null;
    if (!from) return retried ? this.strand(g) : this.teleportToDock(g, goal);

    let key: string;
    let goals: Tile[];
    let b: Building | undefined;
    if (goal.kind === 'building') {
      b = this.building(goal.id);
      if (!b) return this.decide(g);
      key = `b${b.id}`;
      goals = this.access(b);
    } else if (goal.kind === 'dock') {
      key = 'dock';
      goals = [this.world.dock];
    } else if (goal.kind === 'beach') {
      key = 'beach';
      goals = this.world.beachEntrances();
    } else {
      key = `t${goal.tile.x},${goal.tile.y}`;
      goals = [goal.tile];
    }

    const route = this.paths.route(key, goals, from);
    if (!route) return retried ? this.strand(g) : this.teleportToDock(g, goal);
    const pts: Point[] = [from, ...route].map((t) => {
      const n = this.world.nodePos(t);
      return { x: n.x, z: n.y, tile: { x: t.x, y: t.y } };
    });
    const end = route.length ? route[route.length - 1] : from;
    if (b) pts.push(this.doorPoint(b, end));
    if (goal.kind === 'dock') pts.push(...this.pierWalk(true).slice(1, 2), this.waitingSpot());
    g.waypoints = pts;
    g.wp = 0;
  }

  /** Fallback when a guest is cut off (e.g. the path under them was removed). */
  private teleportToDock(g: Guest, goal: Goal): void {
    const d = this.world.dock;
    g.tile = { ...d };
    g.x = g.px = d.x + 0.5;
    g.z = g.pz = d.y + 0.5;
    if (goal.kind === 'dock') return this.strand(g);
    this.plan(g, goal, true);
  }

  /** Last resort: walk out along the pier and wait there. */
  private strand(g: Guest): void {
    g.goal = { kind: 'dock' };
    g.state = 'walking';
    g.waypoints = [...this.pierWalk(true).slice(0, 2), this.waitingSpot()];
    g.wp = 0;
  }

  /** A point just inside the building's edge next to the access tile. */
  private doorPoint(b: Building, access: Tile): Point {
    const p = this.world.doorPoint(b, access);
    return { x: p.x, z: p.y };
  }

  /** The point a path node sits at. */
  private nodePoint(t: Tile): Point {
    const n = this.world.nodePos(t);
    return { x: n.x, z: n.y };
  }

  private access(b: Building): Tile[] {
    return accessOf(this.world, b);
  }

  /** Footprints within `radius` tiles of each other (any direction). */
  private near(a: Building, b: Building, radius: number): boolean {
    const ta = this.world.tilesOf(a);
    const tb = this.world.tilesOf(b);
    return ta.some((p) => tb.some((q) => Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y)) <= radius));
  }

  private building(id: number): Building | undefined {
    return this.world.building(id);
  }

  /** After the map changes: fix guests whose room, target or path disappeared, and re-route walkers. */
  private reconcile(): void {
    this.stale = false;
    for (const id of Object.keys(this.venues).map(Number)) if (!this.building(id)) delete this.venues[id];
    // A demolished hub drops out of the plan, and its bookings with it.
    this.dayPlan = this.dayPlan.filter((p) => {
      const b = this.building(p.hubId);
      // A hub that lost its route (moved) needs a new one before it runs again.
      return !!b && (!activityOf(b.kind)?.route || !!this.world.routeOf(b.id));
    });
    for (const g of this.guests) {
      if (g.booking && !this.building(g.booking.hubId)) g.booking = null;
      if (g.state === 'inline' && (g.insideId === null || !this.building(g.insideId))) {
        g.insideId = null;
        g.state = 'walking';
        this.decide(g);
        continue;
      }
      if (g.roomId !== null && !this.building(g.roomId)) {
        g.roomId = null;
        if (!g.leaving) {
          g.leaving = true;
          g.thought = 'My room is gone!';
        }
      }
      if (g.state === 'inside' && (g.insideId === null || !this.building(g.insideId))) {
        g.insideId = null;
        g.state = 'walking';
        this.decide(g);
        continue;
      }
      if (g.state === 'walking' && g.goal) {
        if (g.goal.kind === 'building' && !this.building(g.goal.id)) this.decide(g);
        // Guests already heading out along the pier don't need a new route.
        else if (g.goal.kind === 'dock' && g.tile && g.tile.x === this.world.dock.x && g.tile.y === this.world.dock.y) continue;
        else this.plan(g, g.goal);
      }
    }
  }

  // ---------- persistence ----------

  snapshot(): SimSnapshot {
    return {
      version: 9,
      staff: structuredClone(this.staff),
      candidates: structuredClone(this.candidates),
      nextWorkerId: this.nextWorkerId,
      books: structuredClone(this.books),
      welcome: { ...this.welcome },
      automation: { assign: this.autoCheckIn, maintenance: this.autoMaintenance, peak: this.peakGuests },
      plan: this.dayPlan.map((p) => ({ ...p })),
      activityPrices: { ...this.activityPrices },
      trips: structuredClone(this.trips),
      slotsDone: { ...this.slotsDone },
      maintenance: this.maintenance,
      campaign: this.campaign ? this.campaign.snapshot() : null,
      redDays: this.redDays,
      investor: this.investor ? { ...this.investor } : null,
      offer: this.offer ? { ...this.offer } : null,
      research: this.research.snapshot(),
      progression: this.progression,
      reviews: structuredClone(this.reviews),
      nextReviewId: this.nextReviewId,
      roomRates: { ...this.roomRates },
      night: this.night ? structuredClone(this.night) : null,
      venues: structuredClone(this.venues),
      minutes: this.minutes,
      rng: this.rng.state,
      nextGuestId: this.nextGuestId,
      ferry: { ...this.ferry },
      guests: this.guests.filter((g) => g.state !== 'gone').map((g) => structuredClone(g)),
      today: { ...this.today },
      ...(this.brought ? { upgrades: [...this.brought] } : {}),
      ...(this.living ? { living: structuredClone(this.life) } : {}),
      ...(this.hosting ? { harbour: structuredClone(this.harbour), season: structuredClone(this.season) } : {}),
    };
  }

  restore(s: SimSnapshot): void {
    if (s.version !== 9) throw new Error('Incompatible save');
    this.staff = structuredClone(s.staff);
    this.candidates = structuredClone(s.candidates);
    this.nextWorkerId = s.nextWorkerId;
    this.books = structuredClone(s.books);
    this.welcome = s.welcome ? { ...s.welcome } : { drinks: false, leis: false };
    if (s.automation) {
      this.autoCheckIn = s.automation.assign;
      this.autoMaintenance = s.automation.maintenance;
      this.peakGuests = s.automation.peak;
    }
    this.maintenance = s.maintenance;
    this.dayPlan = s.plan.map((p) => ({ ...p }));
    this.activityPrices = { ...s.activityPrices };
    this.trips = structuredClone(s.trips);
    this.slotsDone = { ...s.slotsDone };
    this.campaign?.dispose();
    // A mission that no longer exists (renamed or retired) leaves the resort in free play.
    this.campaign = s.campaign && scenarioDef(s.campaign.scenario) ? new Campaign(this, s.campaign.scenario, structuredClone(s.campaign)) : null;
    this.redDays = s.redDays;
    this.investor = s.investor ? { ...s.investor } : null;
    this.offer = s.offer ? { ...s.offer } : null;
    if (!this.sharedResearch) this.research.restore(s.research);
    this.progression = s.progression;
    this.reviews = structuredClone(s.reviews);
    this.nextReviewId = s.nextReviewId;
    this.roomRates = { ...s.roomRates };
    this.night = s.night ? structuredClone(s.night) : null;
    this.venues = structuredClone(s.venues);
    this.minutes = s.minutes;
    this.rng.state = s.rng;
    this.nextGuestId = s.nextGuestId;
    this.ferry = { ...s.ferry };
    this.guests = s.guests.map((g) => structuredClone(g));
    this.today = { ...s.today };
    this.harbour = s.harbour ? structuredClone(s.harbour) : freshHarbour(this.world.day, (s.rng ^ 0x51ab) | 0);
    this.season = s.season ? structuredClone(s.season) : freshSeason(this.world.day, (s.rng ^ 0x5ea5) | 0);
    this.brought = s.upgrades ? [...s.upgrades] : null;
    this.life = s.living ? structuredClone(s.living) : freshLiving((s.rng ^ 0x2f6b) | 0);
    this.spell = null;
    this.spots.clear();
    this.lastSky = this.sky;
    // A snapshot is consistent with the world saved beside it, so routes stay valid.
    this.stale = false;
  }

  reset(): void {
    this.restore({
      version: 9,
      staff: [caretaker()],
      candidates: {},
      nextWorkerId: 2,
      books: [],
      plan: [],
      activityPrices: {},
      trips: [],
      slotsDone: { morning: 0, afternoon: 0, evening: 0 },
      maintenance: 'normal',
      campaign: null,
      redDays: 0,
      investor: null,
      offer: null,
      research: { points: 0, done: [] },
      progression: this.progression,
      reviews: [],
      nextReviewId: 1,
      roomRates: { 1: DEFAULT_PRICE },
      night: null,
      venues: {},
      minutes: DAY_START,
      rng: 0x1234abcd,
      nextGuestId: 1,
      ferry: { phase: 'away', t: 0, toUnload: 0, unloadTimer: 0, cameToday: false },
      guests: [],
      today: emptyStats(),
    });
  }
}

/** Still needs a room: on the pier, or walking off the boat without one. */
export function isUnhoused(g: Guest): boolean {
  return !g.leaving && g.roomId === null && (g.state === 'queued' || g.state === 'arriving');
}

export function isMoving(g: Guest): boolean {
  return g.state === 'arriving' || g.state === 'walking' || g.state === 'boarding';
}

/** True if a guest should be drawn. */
export function isVisible(g: Guest): boolean {
  return g.state !== 'inside' && g.state !== 'gone';
}
