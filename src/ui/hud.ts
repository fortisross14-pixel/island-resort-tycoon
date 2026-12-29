import { MOOD_OF, MOOD_WORDS, boatDef } from '../sim/boats';
import { wishText } from './boatView';
import { SLOTS, SLOT_NAMES, type Slot } from '../sim/activities';
import { ROLES, ROLE_JOBS, ROLE_NAMES, type Role } from '../sim/staff';
import { MAINTENANCE_EFFECT, MAINTENANCE_LEVELS, MAINTENANCE_NAMES, type MaintenanceLevel } from '../sim/ratings';
import { yearOf } from '../sim/calendar';
import { BUILDINGS, BUILDING_KINDS, CLASHES, DECOR_THEMES, PATH_COST, QUALITY_NAMES, RATING_CATEGORIES, RATING_NAMES, THEME_NAMES, type BuildingKind, type DecorTheme, type RatingCategory } from '../sim/buildings';
import { LODGES } from '../sim/designs';
import { MAIN_MIN, SHELL_TILE } from '../sim/mainBuilding';
import { nodeFor } from '../sim/research';
import { WISHES, verdictOf, type Match, type Wish } from '../sim/match';
import { PLURAL, meantFor } from '../sim/fit';
import { ROOM_BASE_RATE } from '../sim/needs';
import { BUILD, buildName } from '../update';
import { VERDICTS, className, classStars, notesHtml } from './fitView';
import type { Branch, NodeStatus, ResearchNode } from '../sim/research';
import { LIKES } from '../sim/ratings';
import { tabsHtml, treeHtml } from './researchTree';
import { GUEST_TYPES, PATIENCE_SECONDS, type Guest } from '../sim/sim';
import type { Building } from '../sim/world';

export type DesignItem = `design:${number}`;
export type TrayItem = BuildingKind | 'path' | 'land' | 'bulldoze' | 'beach' | 'designer' | DesignItem;

/** The design a card builds, or null. */
export const designId = (item: TrayItem): number | null => (item.startsWith('design:') ? Number(item.slice(7)) : null);

/** A room design's card in the build tray (Pass 13). */
export interface DesignCard {
  id: number;
  name: string;
  /** The building it goes up as, for the picture. */
  kind: BuildingKind;
  cls: number;
  /** "3 × 2 tiles · comfort 5". */
  size: string;
  cost: number;
  rate: number;
  affordable: boolean;
  lock: string | null;
  /** Rooms standing from an older version. */
  outdated: number;
}

const OTHER_NAMES = { path: 'Footpath', land: 'Buy land', bulldoze: 'Bulldoze', beach: 'Beach area', designer: 'Room designer' };

/** One activity hub in the Plan sheet (Pass 4 step 3). */
export interface PlanRow {
  hubId: number;
  name: string;
  activity: string;
  icon: TrayItem;
  quality: number;
  /** Why it can't be planned yet (no route), or null. */
  blocked: string | null;
  slots: Record<Slot, boolean>;
  /** Today's result per slot: people who went, or null if it hasn't run. */
  went: Record<Slot, number | null>;
  price: number;
}

/** The People view (Pass 5). */
export interface PeopleData {
  role: Role;
  workers: Array<{ id: number; name: string; skill: number; wage: number; role: Role; busy: string }>;
  candidates: Array<{ name: string; skill: number; wage: number }> | null;
  /** Maintenance: how many buildings the team keeps up with. */
  coverage?: string;
  /** Operations: rows of the shift table. */
  shifts?: Array<{ task: string; label: string; cells: Record<Slot, { open: boolean; who: string | null; note?: string }> }>;
  /** Security: places that need a lifeguard. */
  posts?: Array<{ id: number; label: string; who: string | null }>;
}

export interface FinanceData {
  months: Array<{ label: string; revenue: Record<string, number>; expenses: Record<string, number> }>;
}

export interface HudHandlers {
  /** Another menu was opened: whatever was picked to build is put down. */
  onMenu(): void;
  /** The list of lessons. */
  onGuide(): void;
  onEditDesign(id: number): void;
  onStaffOffer(role: Role): void;
  onHire(role: Role, index: number): void;
  onFire(workerId: number): void;
  /** Drop a worker on a shift cell ('shift:<slot>:<task>') or a post ('post:<id>'); null worker = clear it. */
  onAssign(workerId: number | null, target: string): void;
  /** A worker dragged out of the sheet over the island (null: off it again), and dropped there. */
  onStaffOverMap(workerId: number | null, x: number, y: number): void;
  onStaffDropMap(workerId: number, x: number, y: number): void;
  onPeopleRole(role: Role): void;
  /** Toggle a hub's session in a slot, or open the hub (Plan sheet). */
  onPlanToggle(hubId: number, slot: Slot): void;
  onPlanOpen(hubId: number): void;
  /** Maintenance level picked in the ratings popover (Pass 4). */
  onMaintenance(level: MaintenanceLevel): void;
  onTrayDown(item: TrayItem, e: PointerEvent): void;
  /** A card chosen from the keyboard (no drag). */
  onTraySelect(item: TrayItem): void;
  onRotate(): void;
  /** Turn the camera a quarter (Pass 6): -1 anticlockwise, +1 clockwise. */
  onTurnView(dir: 1 | -1): void;
  onDemolish(): void;
  onUndo(): void;
  onCancel(): void;
  /** The Build button that shows when placing with a finger. */
  onConfirm(): void;
  onZoom(by: number): void;
  onNewIsland(): void;
  onSpeed(speed: Speed): void;
  onTab(tab: Tab): void;
  onGuestDown(id: number, e: PointerEvent): void;
  onAutoAssign(): void;
  /** The room offered to the picked party: look at the next one, or check them in. */
  onOfferStep(dir: 1 | -1): void;
  onOfferTake(): void;
  /** A party in the Staying list was tapped. */
  onSelectStaying(id: number): void;
  onResearch(id: string): void;
  /** Bring an upgrade to this resort. */
  onBring(id: string): void;
  upgrades(picked: string | null, open: boolean): string;
  /** What each kind of guest wants, here. */
  guestGuide(): string;
  /** A regular's own name, or the kind of guest; and what a regular asks for, in this room (Pass 21). */
  guestName(g: Guest): string;
  guestAsk(g: Guest, room: Building | null): string;
  onGoals(): void;
  onToggleSound(): void;
  onToggleMotion(): void;
  /** Look for a newer version and refresh to it; resolves with what to tell the player. */
  onUpdate(): Promise<string>;
}

/** Which sheet is open above the dock; 'none' leaves the island clear. */
export type Tab = 'build' | 'guests' | 'plan' | 'none';
export type BusinessView = 'finances' | 'plan' | 'people' | 'research';

export type Category = 'paths' | 'rooms' | 'food' | 'fun' | 'services' | 'decor';

const WISH_ICONS: Record<Wish, string> = {
  conference: '<svg viewBox="0 0 16 16"><rect x="2" y="4" width="12" height="8" fill="#34495e"/><rect x="4" y="6" width="8" height="4" fill="#9fd8ee"/></svg>',
  fineDining: '<svg viewBox="0 0 16 16"><circle cx="8" cy="9" r="5" fill="#fff" stroke="#c9a227" stroke-width="1.5"/><rect x="2" y="3" width="1" height="10" fill="#666"/><rect x="13" y="3" width="1" height="10" fill="#666"/></svg>',
  kidsClub: '<svg viewBox="0 0 16 16"><path d="M3 13 L9 3 L11 3 L5 13 Z" fill="#7bc96f"/><circle cx="12" cy="10" r="3" fill="#ff6b6b"/></svg>',
  spa: '<svg viewBox="0 0 16 16"><path d="M8 2 q-5 6 0 12 q5 -6 0 -12 Z" fill="#5fb3a5"/></svg>',
  gym: '<svg viewBox="0 0 16 16"><rect x="4" y="7" width="8" height="2" fill="#ff6b6b"/><rect x="2" y="5" width="3" height="6" fill="#ff6b6b"/><rect x="11" y="5" width="3" height="6" fill="#ff6b6b"/></svg>',
  nightclub: '<svg viewBox="0 0 16 16"><rect x="2" y="3" width="12" height="10" rx="2" fill="#2a2d38"/><circle cx="8" cy="8" r="2.5" fill="#ff3fa4"/></svg>',
  snacks: '<svg viewBox="0 0 16 16"><rect x="3" y="7" width="10" height="7" fill="#ffe2bd"/><path d="M2 7 L4 3 H12 L14 7 Z" fill="#f2b441"/></svg>',
  buffet: '<svg viewBox="0 0 16 16"><path d="M1 7 L4 4 H12 L15 7 Z" fill="#3fa7a0"/><rect x="2" y="7" width="12" height="6" fill="#fff4e2" stroke="#d9c4a0" stroke-width=".6"/></svg>',
  quiet: '<svg viewBox="0 0 16 16"><path d="M11 2.5 A6 6 0 1 0 13.5 11 A4.6 4.6 0 0 1 11 2.5 Z" fill="#6b7fd6"/></svg>',
  pool: '<svg viewBox="0 0 16 16"><rect x="2" y="4" width="12" height="9" rx="2" fill="#4fc6e8"/><path d="M3 9 q2.5 -2 5 0 t5 0" stroke="#fff" stroke-width="1.2" fill="none"/></svg>',
  bar: '<svg viewBox="0 0 16 16"><path d="M2 7 L8 2 L14 7 Z" fill="#d9b46a"/><rect x="4" y="7" width="8" height="6" fill="#a8754a"/></svg>',
  shortWalk: '<svg viewBox="0 0 16 16"><path d="M2 10 H14 L12 13 H4 Z" fill="#a8754a"/><rect x="7.2" y="3" width="1.6" height="7" fill="#7d5534"/><path d="M8.8 3.5 L13 7 H8.8 Z" fill="#fff"/></svg>',
};

const ICON_SHIRTS: Record<string, string[]> = {
  backpacker: ['#ff9f43'],
  couple: ['#ff7aa8', '#b38cf0'],
  family: ['#4fb0e8', '#7bc96f', '#ffd166', '#ff9f43'],
  wellness: ['#c9f0e4'],
  party: ['#ff3fa4', '#9b5cff', '#00d1c1'],
  vip: ['#222831', '#f2b441'],
  business: ['#34495e'],
};

function peopleIcon(g: Guest): string {
  const shirts = ICON_SHIRTS[g.type] ?? ['#ff9f43'];
  const fig = (x: number, c: string, s: number) =>
    `<g transform="translate(${x} ${28 - 28 * s}) scale(${s})"><circle cx="0" cy="9" r="4" fill="#f4cfa8"/><path d="M-6 26 Q-6 14 0 14 Q6 14 6 26 Z" fill="${c}"/></g>`;
  const n = g.size;
  const step = n === 1 ? 0 : Math.min(10, 22 / (n - 1));
  const x0 = 16 - (step * (n - 1)) / 2;
  let out = '';
  for (let k = 0; k < n; k++) out += fig(x0 + k * step, shirts[k % shirts.length], g.type === 'family' && k >= 2 ? 0.7 : 1);
  return `<svg viewBox="0 0 32 28">${out}</svg>`;
}

/** 0 = paused. */
export type Speed = 0 | 1 | 2 | 4;

const ICONS: Record<Exclude<TrayItem, DesignItem>, string> = {
  designer: '<svg viewBox="0 0 32 32"><rect x="3" y="5" width="26" height="22" rx="2" fill="#fff4e2" stroke="#1d8a86" stroke-width="2"/><path d="M3 13h26M12 5v22" stroke="#1d8a86" stroke-width="1" opacity=".45"/><rect x="5" y="15" width="6" height="10" rx="1.5" fill="#ff7a59"/><rect x="5" y="15" width="6" height="3" rx="1" fill="#fff"/><path d="M15 23.5l8.5-8.5 3 3-8.5 8.5-3.6.6z" fill="#f5b82e" stroke="#8a5a00" stroke-width=".8"/></svg>',
  mainBuilding: '<svg viewBox="0 0 32 32"><rect x="4" y="9" width="24" height="19" fill="#fff4e2"/><rect x="3" y="6" width="26" height="4" fill="#e0704f"/><rect x="7" y="12" width="4" height="4" fill="#3b6e8f"/><rect x="14" y="12" width="4" height="4" fill="#3b6e8f"/><rect x="21" y="12" width="4" height="4" fill="#3b6e8f"/><rect x="7" y="18" width="4" height="4" fill="#3b6e8f"/><rect x="21" y="18" width="4" height="4" fill="#3b6e8f"/><rect x="14" y="20" width="4" height="8" fill="#3fa7a0"/></svg>',
  hotelRooms: '',
  hotelComfort: '',
  hotelSuperior: '',
  hotelSuite: '',
  lobbyBar: '',
  hotelLounge: '',
  lobbyDesk: '',
  buffetHall: '',
  restrooms: '',
  welcomeCenter: '<svg viewBox="0 0 32 32"><rect x="5" y="15" width="22" height="11" fill="#ffe2bd"/><path d="M3 15 L16 7 L29 15Z" fill="#d9b46a"/><rect x="11" y="18" width="10" height="2" fill="#2ec4b6"/><circle cx="8" cy="25" r="2" fill="#ff5fa2"/><circle cx="24" cy="25" r="2" fill="#ff5fa2"/></svg>',
  lifeguardTower: '<svg viewBox="0 0 32 32"><rect x="8" y="16" width="2" height="12" fill="#fff"/><rect x="22" y="16" width="2" height="12" fill="#fff"/><rect x="7" y="10" width="18" height="7" fill="#e64a3d"/><rect x="6" y="9" width="20" height="2" fill="#fff"/><rect x="23" y="3" width="1.5" height="7" fill="#fff"/><path d="M24.5 3 L29 5 L24.5 7Z" fill="#ffd23d"/></svg>',
  changingRooms: '<svg viewBox="0 0 32 32"><rect x="3" y="12" width="8" height="15" fill="#4fc6e8"/><rect x="12" y="12" width="8" height="15" fill="#ff7a59"/><rect x="21" y="12" width="8" height="15" fill="#ffd23d"/><rect x="2" y="10" width="28" height="3" fill="#fff"/></svg>',
  lockers: '<svg viewBox="0 0 32 32"><rect x="6" y="8" width="20" height="20" fill="#7aa7c7"/><rect x="12" y="9" width="1" height="18" fill="#3a4a52"/><rect x="19" y="9" width="1" height="18" fill="#3a4a52"/><circle cx="10" cy="17" r="1" fill="#3a4a52"/><circle cx="17" cy="17" r="1" fill="#3a4a52"/><circle cx="24" cy="17" r="1" fill="#3a4a52"/></svg>',
  towelRental: '<svg viewBox="0 0 32 32"><rect x="5" y="17" width="22" height="10" fill="#a8754a"/><rect x="6" y="11" width="4" height="7" fill="#ff7a59"/><rect x="11" y="11" width="4" height="7" fill="#2ec4b6"/><rect x="16" y="11" width="4" height="7" fill="#ffd23d"/><rect x="21" y="11" width="4" height="7" fill="#c88cff"/></svg>',
  beachFoodPost: '<svg viewBox="0 0 32 32"><path d="M4 12 L16 4 L28 12Z" fill="#d9b46a"/><rect x="7" y="12" width="2" height="8" fill="#a8754a"/><rect x="23" y="12" width="2" height="8" fill="#a8754a"/><rect x="5" y="19" width="22" height="9" fill="#f2b441"/><circle cx="13" cy="16" r="2" fill="#ff7a59"/><circle cx="19" cy="16" r="2" fill="#7fcf5a"/></svg>',
  beachClub: '<svg viewBox="0 0 32 32"><rect x="2" y="22" width="28" height="4" fill="#c99a64"/><rect x="3" y="15" width="11" height="7" fill="#fff"/><path d="M2 15 L8.5 9 L15 15Z" fill="#d9b46a"/><rect x="17" y="19" width="5" height="3" fill="#2ec4b6"/><rect x="24" y="19" width="5" height="3" fill="#fff"/><path d="M17 12 Q22 7 27 12Z" fill="#fff4e2"/><rect x="21.5" y="12" width="1" height="7" fill="#fff"/></svg>',
  umbrella: '<svg viewBox="0 0 32 32"><path d="M4 14 Q16 2 28 14Z" fill="#ff7a59"/><path d="M10 14 Q16 6 22 14Z" fill="#fff4e2"/><rect x="15.5" y="13" width="1" height="15" fill="#888"/><rect x="18" y="24" width="10" height="2" fill="#fff"/></svg>',
  trailHut: '<svg viewBox="0 0 32 32"><path d="M4 16 L16 6 L28 16Z" fill="#c9a35a"/><rect x="7" y="16" width="18" height="11" fill="#a8754a"/><rect x="14" y="20" width="4" height="7" fill="#7d5534"/><rect x="26" y="12" width="1.5" height="16" fill="#7d5534"/><rect x="24" y="12" width="6" height="3" fill="#2e9e4f"/></svg>',
  yogaDeck: '<svg viewBox="0 0 32 32"><rect x="3" y="7" width="26" height="2" fill="#f3e6c8"/><rect x="4" y="9" width="2" height="16" fill="#7d5534"/><rect x="26" y="9" width="2" height="16" fill="#7d5534"/><rect x="3" y="24" width="26" height="3" fill="#c99a64"/><circle cx="16" cy="13" r="2.5" fill="#3a4a52"/><path d="M16 15.5 L16 20 M11 18 L21 18 M16 20 L12 23.5 M16 20 L20 23.5" stroke="#3a4a52" stroke-width="2" stroke-linecap="round"/></svg>',
  kayakRental: '<svg viewBox="0 0 32 32"><rect x="2" y="22" width="28" height="6" fill="#6fd6d6"/><ellipse cx="16" cy="21" rx="12" ry="3" fill="#ff7a59"/><rect x="15" y="9" width="2" height="14" fill="#555" transform="rotate(30 16 16)"/><rect x="10" y="7" width="5" height="3" rx="1" fill="#ffd23d" transform="rotate(30 16 16)"/></svg>',
  excursionPier: '<svg viewBox="0 0 32 32"><rect x="2" y="22" width="28" height="7" fill="#6fd6d6"/><path d="M6 19 L26 19 L23 24 L9 24Z" fill="#fff"/><rect x="6" y="18" width="20" height="2" fill="#2e86c1"/><rect x="12" y="13" width="9" height="5" fill="#fff4e2"/><rect x="11" y="12" width="11" height="2" fill="#2e86c1"/><rect x="24" y="5" width="1.5" height="13" fill="#999"/><path d="M25.5 5 L30 7 L25.5 9Z" fill="#ff7a59"/></svg>',
  palmTree: '<svg viewBox="0 0 32 32"><path d="M15 29 C14 22 15 15 17 10" stroke="#9b6b43" stroke-width="2.5" fill="none"/><path d="M17 10 C12 6 7 7 4 11 C9 9 13 10 17 10Z M17 10 C17 5 14 2 10 2 C14 5 15 7 17 10Z M17 10 C21 6 25 6 28 8 C24 8 20 9 17 10Z M17 10 C22 11 25 14 26 18 C23 14 20 12 17 10Z" fill="#3f9a52"/></svg>',
  bench: '<svg viewBox="0 0 32 32"><rect x="5" y="16" width="22" height="3" fill="#a8754a"/><rect x="5" y="10" width="22" height="3" fill="#a8754a"/><rect x="7" y="19" width="2" height="7" fill="#7d5534"/><rect x="23" y="19" width="2" height="7" fill="#7d5534"/></svg>',
  lampPost: '<svg viewBox="0 0 32 32"><rect x="15" y="10" width="2" height="19" fill="#3a4a52"/><rect x="12" y="4" width="8" height="7" rx="1" fill="#f6d98b"/><rect x="11" y="3" width="10" height="2" fill="#3a4a52"/></svg>',
  beachChairs: '<svg viewBox="0 0 32 32"><path d="M4 12 Q16 2 28 12 Z" fill="#fff4e2" stroke="#e0c58a"/><rect x="15.5" y="11" width="1" height="16" fill="#999"/><path d="M4 26 L10 20 L14 20 L9 26Z" fill="#ff7a59"/><path d="M18 26 L24 20 L28 20 L23 26Z" fill="#4fc6e8"/></svg>',
  flowerBed: '<svg viewBox="0 0 32 32"><rect x="4" y="22" width="24" height="6" rx="2" fill="#8a5a3a"/><circle cx="10" cy="18" r="5" fill="#3f9a52"/><circle cx="22" cy="18" r="5" fill="#2f7d3a"/><circle cx="16" cy="15" r="5" fill="#3f9a52"/><circle cx="10" cy="15" r="2.5" fill="#ff3f6c"/><circle cx="17" cy="12" r="2.5" fill="#ffd23d"/><circle cx="23" cy="16" r="2.5" fill="#ff5fa2"/></svg>',
  tikiTorch: '<svg viewBox="0 0 32 32"><rect x="15" y="12" width="2.5" height="17" fill="#6b4a2a"/><rect x="13.5" y="9" width="5.5" height="4" fill="#3d2a18"/><path d="M16.2 2 C19 5 19 8 16.2 9 C13.5 8 13.5 5 16.2 2Z" fill="#ffb02e"/></svg>',
  surfboardRack: '<svg viewBox="0 0 32 32"><ellipse cx="9" cy="16" rx="3" ry="12" fill="#ff7a59"/><ellipse cx="16" cy="16" rx="3" ry="12" fill="#ffd23d"/><ellipse cx="23" cy="16" rx="3" ry="12" fill="#4fc6e8"/><rect x="4" y="18" width="24" height="2.5" fill="#7d5534"/></svg>',
  fernCluster: '<svg viewBox="0 0 32 32"><path d="M16 28C15 18 9 12 4 12M16 28C16 17 13 8 12 4M16 28C17 17 20 9 22 5M16 28C18 18 24 13 28 13" fill="none" stroke="#3f9a52" stroke-width="3.4" stroke-linecap="round"/><path d="M16 28C14 22 9 19 5 20M16 28C18 22 23 19 27 20" fill="none" stroke="#5fb857" stroke-width="3" stroke-linecap="round"/></svg>',
  flowerArch: '<svg viewBox="0 0 32 32"><path d="M7 29V14a9 9 0 0 1 18 0v15" fill="none" stroke="#3f9a52" stroke-width="5" stroke-linecap="round"/><circle cx="7" cy="24" r="2.4" fill="#ff7fa8"/><circle cx="7" cy="16" r="2.4" fill="#fff"/><circle cx="11" cy="8" r="2.4" fill="#ffd23d"/><circle cx="18" cy="6" r="2.4" fill="#ff7fa8"/><circle cx="24" cy="11" r="2.4" fill="#fff"/><circle cx="25" cy="19" r="2.4" fill="#ffd23d"/><circle cx="25" cy="26" r="2.4" fill="#ff7fa8"/></svg>',
  topiary: '<svg viewBox="0 0 32 32"><rect x="15" y="8" width="2" height="16" fill="#8c5730"/><circle cx="16" cy="7" r="3.6" fill="#3f9a52"/><circle cx="16" cy="13" r="5" fill="#3f9a52"/><circle cx="16" cy="20" r="5.6" fill="#3a8f45"/><rect x="10" y="24" width="12" height="6" rx="1" fill="#e0704f"/></svg>',
  koiPond: '<svg viewBox="0 0 32 32"><ellipse cx="16" cy="18" rx="13" ry="9" fill="#b9b5a8"/><ellipse cx="16" cy="18" rx="10.5" ry="6.8" fill="#4fc6e8"/><ellipse cx="12" cy="17" rx="3.6" ry="1.6" fill="#ff7a2f"/><path d="M8.6 17l-2.4-1.6v3.2z" fill="#ff7a2f"/><ellipse cx="20" cy="20" rx="3.2" ry="1.4" fill="#fff"/><circle cx="21" cy="14.5" r="2.2" fill="#3f9a52"/></svg>',
  rockFall: '<svg viewBox="0 0 32 32"><path d="M5 28L8 12l6-7h6l5 8 3 15z" fill="#b9b5a8"/><rect x="13" y="7" width="6" height="17" rx="2" fill="#9fe2f5"/><ellipse cx="16" cy="26" rx="11" ry="4" fill="#4fc6e8"/><circle cx="7" cy="24" r="3" fill="#6f9a4f"/></svg>',
  flamingos: '<svg viewBox="0 0 32 32"><path d="M15 18v11" fill="none" stroke="#e0607f" stroke-width="1.6" stroke-linecap="round"/><ellipse cx="16" cy="16" rx="6.5" ry="4.6" fill="#ff7fa8"/><path d="M21 15c4-2 3-6 0-7s-2-5 1-5" fill="none" stroke="#ff94b8" stroke-width="2.6" stroke-linecap="round"/><circle cx="22" cy="4" r="2" fill="#ff7fa8"/><path d="M23.5 3.5l3.5 2-3 1z" fill="#2a2d38"/></svg>',
  parrotPerch: '<svg viewBox="0 0 32 32"><rect x="4" y="21" width="24" height="2.4" rx="1" fill="#8c5730"/><rect x="15" y="21" width="2" height="9" fill="#8c5730"/><ellipse cx="16" cy="14" rx="5" ry="7" fill="#e0393b"/><circle cx="16" cy="7" r="4" fill="#e0393b"/><path d="M19 6l4 2-3 2.4z" fill="#2a2d38"/><ellipse cx="13" cy="15" rx="2.4" ry="5" fill="#2e6fd6"/><circle cx="17" cy="6" r="1" fill="#fff"/></svg>',
  sandcastle: '<svg viewBox="0 0 32 32"><path d="M4 28V15h3v-3h3v3h3V9h6v6h3v-3h3v3h3v13z" fill="#e6c98d"/><rect x="14" y="21" width="4" height="7" rx="2" fill="#a8834c"/><rect x="15.4" y="3" width="1.2" height="7" fill="#8c5730"/><path d="M16.6 3l5 2-5 2z" fill="#ff5f4f"/></svg>',
  lifeRing: '<svg viewBox="0 0 32 32"><rect x="15" y="2" width="2.4" height="28" fill="#d8cdb8"/><circle cx="16" cy="14" r="7.4" fill="none" stroke="#fff" stroke-width="4.6"/><circle cx="16" cy="14" r="7.4" fill="none" stroke="#e0393b" stroke-width="4.6" stroke-dasharray="5.8 5.8"/></svg>',
  firePit: '<svg viewBox="0 0 32 32"><path d="M16 4c5 5 7 8 7 12a7 7 0 0 1-14 0c0-3 2-4 3-7 2 1 3 2 3 4 2-2 2-5 1-9z" fill="#ff8a2f"/><path d="M16 13c3 3 3 4 3 6a3 3 0 0 1-6 0c0-2 2-3 3-6z" fill="#ffd23d"/><circle cx="7" cy="25" r="3" fill="#8d897c"/><circle cx="13" cy="25" r="3" fill="#8d897c"/><circle cx="19" cy="25" r="3" fill="#8d897c"/><circle cx="25" cy="25" r="3" fill="#8d897c"/></svg>',
  leiStand: '<svg viewBox="0 0 32 32"><path d="M3 12L16 4l13 8z" fill="#d9b46a"/><rect x="5" y="12" width="2" height="16" fill="#8c5730"/><rect x="25" y="12" width="2" height="16" fill="#8c5730"/><rect x="4" y="20" width="24" height="8" rx="1" fill="#c9965f"/><circle cx="11" cy="15.5" r="2.6" fill="none" stroke="#ff7fa8" stroke-width="1.8"/><circle cx="16" cy="15.5" r="2.6" fill="none" stroke="#ffd23d" stroke-width="1.8"/><circle cx="21" cy="15.5" r="2.6" fill="none" stroke="#b56bff" stroke-width="1.8"/></svg>',
  steelDrums: '<svg viewBox="0 0 32 32"><path d="M3 11h12l-2 9H5z" fill="#2e8fe0"/><path d="M17 11h12l-2 9h-8z" fill="#ff7a59"/><ellipse cx="9" cy="11" rx="6" ry="2.4" fill="#dfe5ea"/><ellipse cx="23" cy="11" rx="6" ry="2.4" fill="#dfe5ea"/><path d="M6 20v9M12 20v9M20 20v9M26 20v9" fill="none" stroke="#9aa3ab" stroke-width="1.6" stroke-linecap="round"/></svg>',
  boatPlanter: '<svg viewBox="0 0 32 32"><path d="M3 17h26l-4 10H8z" fill="#2ec4b6"/><rect x="3" y="15.5" width="26" height="2.4" fill="#fff"/><circle cx="9" cy="12" r="4" fill="#3f9a52"/><circle cx="16" cy="10" r="4.6" fill="#3f9a52"/><circle cx="23" cy="12" r="4" fill="#3f9a52"/><circle cx="9" cy="10" r="2" fill="#ff3f6c"/><circle cx="16" cy="8" r="2.2" fill="#ffd23d"/><circle cx="23" cy="10" r="2" fill="#ff7fa8"/></svg>',
  treasureChest: '<svg viewBox="0 0 32 32"><path d="M5 13c0-6 4-8 11-8s11 2 11 8z" fill="#8c5730"/><rect x="5" y="15" width="22" height="12" rx="1" fill="#7a4a26"/><rect x="8" y="12" width="16" height="4" rx="2" fill="#ffd23d"/><rect x="9" y="5" width="2.4" height="22" fill="#f2b441"/><rect x="21" y="5" width="2.4" height="22" fill="#f2b441"/><rect x="14" y="17" width="4" height="5" rx="1" fill="#f2b441"/></svg>',
  cannon: '<svg viewBox="0 0 32 32"><g transform="rotate(-14 16 14)"><rect x="6" y="9" width="22" height="8" rx="2" fill="#3b4148"/></g><circle cx="6" cy="16" r="3" fill="#3b4148"/><path d="M4 18h18v5H6z" fill="#8c5730"/><circle cx="9" cy="25" r="4" fill="#5b3519"/><circle cx="19" cy="25" r="4" fill="#5b3519"/><circle cx="27" cy="26" r="2.6" fill="#2a2d38"/></svg>',
  pirateMast: '<svg viewBox="0 0 32 32"><rect x="15" y="2" width="2" height="28" fill="#7a4a26"/><rect x="17" y="2" width="10" height="7" fill="#2a2d38"/><circle cx="22" cy="5" r="1.8" fill="#fff"/><rect x="20" y="7" width="4" height="1" fill="#fff"/><rect x="6" y="14" width="20" height="11" rx="1" fill="#efe3cb"/><rect x="9" y="14" width="3" height="11" fill="#c9402f"/><rect x="20" y="14" width="3" height="11" fill="#c9402f"/><rect x="11" y="10" width="10" height="3" rx="1" fill="#8c5730"/></svg>',
  stoneLantern: '<svg viewBox="0 0 32 32"><path d="M5 13L16 5l11 8z" fill="#a29d8e"/><rect x="11" y="13" width="10" height="7" fill="#f6d98b"/><rect x="9" y="20" width="14" height="2.4" fill="#b9b5a8"/><rect x="14" y="22" width="4" height="5" fill="#b9b5a8"/><rect x="10" y="27" width="12" height="3" rx="1" fill="#b9b5a8"/><rect x="15" y="2.6" width="2" height="3.4" fill="#b9b5a8"/></svg>',
  bambooFountain: '<svg viewBox="0 0 32 32"><rect x="6" y="5" width="2.6" height="24" fill="#a9b85a"/><rect x="10" y="8" width="2.6" height="21" fill="#a9b85a"/><path d="M9 9L21 14" fill="none" stroke="#c2cf72" stroke-width="3.2" stroke-linecap="round"/><path d="M21 15v7" fill="none" stroke="#9fe2f5" stroke-width="2" stroke-linecap="round"/><path d="M13 21h16l-2.4 8H15.4z" fill="#b9b5a8"/><ellipse cx="21" cy="21" rx="8" ry="2.2" fill="#4fc6e8"/></svg>',
  bonsai: '<svg viewBox="0 0 32 32"><path d="M16 24c0-5-4-6-1-10" fill="none" stroke="#8c5730" stroke-width="2.6" stroke-linecap="round"/><ellipse cx="12" cy="13" rx="7" ry="3.6" fill="#3a7f45"/><ellipse cx="20" cy="9" rx="6.4" ry="3.4" fill="#3a7f45"/><ellipse cx="22" cy="16" rx="5" ry="2.6" fill="#4f9a5a"/><rect x="8" y="24" width="16" height="5" rx="1" fill="#3b6e8f"/></svg>',
  moonGate: '<svg viewBox="0 0 32 32"><path fill-rule="evenodd" d="M3 8h26v21H3zM16 11a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z" fill="#f3efe4"/><path d="M1 8.6L4 4h24l3 4.6z" fill="#54606b"/><circle cx="5" cy="27" r="2.4" fill="#6f9a4f"/><circle cx="27" cy="27" r="2.4" fill="#ff7fa8"/></svg>',
  fountain: '<svg viewBox="0 0 32 32"><path d="M16 5c-4 0-5 4-5 6M16 5c4 0 5 4 5 6M10 14c-3 1-4 4-4 8M22 14c3 1 4 4 4 8" fill="none" stroke="#4fc6e8" stroke-width="1.8" stroke-linecap="round"/><rect x="14.6" y="8" width="2.8" height="16" fill="#b9b5a8"/><path d="M9 13h14l-3 3h-8z" fill="#f3efe4"/><path d="M2 23h28l-3 6H5z" fill="#f3efe4"/><ellipse cx="16" cy="23" rx="14" ry="2.6" fill="#4fc6e8"/></svg>',
  marbleStatue: '<svg viewBox="0 0 32 32"><path d="M7 14C9 6 17 3 24 9c-1 1-3 1-4 1-1 4-4 6-9 6 1-1 2-2 2-3-2 0-4 0-6 1z" fill="#dfe9ee"/><rect x="11" y="17" width="10" height="9" fill="#f3efe4"/><rect x="9" y="15" width="14" height="2.4" fill="#e2dccb"/><rect x="8" y="26" width="16" height="3.4" fill="#e2dccb"/></svg>',
  clockTower: '<svg viewBox="0 0 32 32"><rect x="15" y="14" width="2.4" height="14" fill="#2c4a4a"/><rect x="11" y="27" width="10" height="3" rx="1" fill="#2c4a4a"/><circle cx="16" cy="9.5" r="7.4" fill="#2c4a4a"/><circle cx="16" cy="9.5" r="5.6" fill="#f6d98b"/><path d="M16 9.5V6M16 9.5h2.6" fill="none" stroke="#2a2d38" stroke-width="1.4" stroke-linecap="round"/><circle cx="16" cy="20" r="1.8" fill="#f2b441"/></svg>',
  roseUrn: '<svg viewBox="0 0 32 32"><circle cx="16" cy="10" r="7.6" fill="#3a7f45"/><circle cx="12" cy="9" r="2.6" fill="#d6304f"/><circle cx="18" cy="6" r="2.6" fill="#ff9db4"/><circle cx="20" cy="11" r="2.6" fill="#d6304f"/><circle cx="15" cy="12.4" r="2.4" fill="#ff9db4"/><path d="M8 16h16c0 5-3 7-6 8v2h4v3H10v-3h4v-2c-3-1-6-3-6-8z" fill="#f3efe4"/></svg>',
  tikiTotem: '<svg viewBox="0 0 32 32"><rect x="10" y="4" width="12" height="25" fill="#8e5d33"/><rect x="8" y="3" width="16" height="3" fill="#2e9e4f"/><rect x="12" y="9" width="3" height="3" fill="#f2deaa"/><rect x="17" y="9" width="3" height="3" fill="#f2deaa"/><rect x="12" y="14" width="8" height="2" fill="#c0392b"/><rect x="12" y="19" width="3" height="3" fill="#f2deaa"/><rect x="17" y="19" width="3" height="3" fill="#f2deaa"/><rect x="12" y="24" width="8" height="2" fill="#c0392b"/></svg>',
  hammocks: '<svg viewBox="0 0 32 32"><rect x="4" y="8" width="2.5" height="20" fill="#9b6b43"/><rect x="25.5" y="8" width="2.5" height="20" fill="#9b6b43"/><path d="M6 12 Q16 26 26 12 Q16 20 6 12Z" fill="#e64a8a"/><path d="M8 14 Q16 21 24 14" stroke="#ffd23d" stroke-width="1.5" fill="none"/></svg>',
  bunting: '<svg viewBox="0 0 32 32"><rect x="3" y="6" width="2" height="22" fill="#ddd"/><rect x="27" y="6" width="2" height="22" fill="#ddd"/><path d="M4 8 Q16 16 28 8" stroke="#888" fill="none"/><path d="M7 9.5 L11 11.5 L8 16Z" fill="#ff3f6c"/><path d="M12 12 L16 12.5 L14 17Z" fill="#ffd23d"/><path d="M17 12.5 L21 12 L19 17Z" fill="#2ec4b6"/><path d="M22 11.5 L26 9.5 L24.5 15Z" fill="#7a5cff"/></svg>',
  welcomeArch: '<svg viewBox="0 0 32 32"><rect x="5" y="9" width="3.5" height="20" fill="#2ec4b6"/><rect x="23.5" y="9" width="3.5" height="20" fill="#2ec4b6"/><rect x="3" y="6" width="26" height="6" rx="1" fill="#ff7a59"/><rect x="7" y="7.5" width="18" height="3" fill="#ffd23d"/><circle cx="6.5" cy="5" r="3" fill="#3f9a52"/><circle cx="25.5" cy="5" r="3" fill="#3f9a52"/></svg>',
  suites: '<svg viewBox="0 0 32 32"><rect x="5" y="9" width="22" height="18" fill="#fdfaf3"/><rect x="4" y="7" width="24" height="3" fill="#c9a227"/><rect x="8" y="13" width="5" height="5" fill="#3b6e8f"/><rect x="19" y="13" width="5" height="5" fill="#3b6e8f"/><path d="M14 4 l2 -2 l2 2 l-2 2 Z" fill="#c9a227"/></svg>',
  fineDining: '<svg viewBox="0 0 32 32"><rect x="5" y="10" width="22" height="16" fill="#2c2c34"/><rect x="4" y="8" width="24" height="3" fill="#c9a227"/><rect x="8" y="14" width="16" height="6" fill="#f6d98b"/></svg>',
  movieTheater: '<svg viewBox="0 0 32 32"><rect x="4" y="8" width="24" height="19" fill="#7d3c98"/><rect x="7" y="11" width="18" height="6" fill="#f2b441"/><rect x="12" y="20" width="8" height="7" fill="#2a1a33"/></svg>',
  conferenceHall: '<svg viewBox="0 0 32 32"><rect x="3" y="10" width="26" height="16" fill="#eef3f7"/><rect x="2" y="8" width="28" height="3" fill="#34495e"/><rect x="6" y="14" width="20" height="6" fill="#3b6e8f"/></svg>',
  waterVillas: '<svg viewBox="0 0 32 32"><rect x="2" y="22" width="28" height="6" fill="#6fd6d6"/><rect x="4" y="19" width="24" height="3" fill="#a8754a"/><path d="M5 13 L10 7 L15 13 Z" fill="#d9b46a"/><rect x="6" y="13" width="8" height="6" fill="#f5ead6"/><path d="M17 13 L22 7 L27 13 Z" fill="#d9b46a"/><rect x="18" y="13" width="8" height="6" fill="#f5ead6"/></svg>',
  helipad: '<svg viewBox="0 0 32 32"><rect x="3" y="3" width="26" height="26" rx="3" fill="#5d6d7e"/><circle cx="16" cy="16" r="9" fill="none" stroke="#f2b441" stroke-width="2"/><path d="M12 10 V22 M20 10 V22 M12 16 H20" stroke="#fff" stroke-width="2.5"/></svg>',
  marina: '<svg viewBox="0 0 32 32"><rect x="2" y="20" width="28" height="8" fill="#6fd6d6"/><rect x="2" y="17" width="28" height="3" fill="#a8754a"/><path d="M8 17 L14 17 L13 21 L9 21 Z" fill="#fff"/><path d="M18 17 L26 17 L25 21 L19 21 Z" fill="#fff"/><rect x="21.5" y="6" width="1" height="11" fill="#999"/><path d="M22.5 7 L28 14 L22.5 14 Z" fill="#fff"/></svg>',
  kidsClub: '<svg viewBox="0 0 32 32"><rect x="4" y="12" width="16" height="14" fill="#ffd166"/><path d="M3 12 L12 5 L21 12 Z" fill="#4fb0e8"/><path d="M22 26 L28 14 L30 14 L24 26 Z" fill="#7bc96f"/><circle cx="12" cy="20" r="3" fill="#ff6b6b"/></svg>',
  nightclub: '<svg viewBox="0 0 32 32"><rect x="4" y="9" width="24" height="18" fill="#2a2d38"/><rect x="4" y="7" width="24" height="3" fill="#ff3fa4"/><rect x="9" y="13" width="14" height="3" fill="#9b5cff"/><rect x="13" y="19" width="6" height="8" fill="#111"/></svg>',
  researchOffice: '<svg viewBox="0 0 32 32"><rect x="6" y="12" width="20" height="15" fill="#eef3f7"/><rect x="5" y="10" width="22" height="3" fill="#6b7fd6"/><path d="M19 9 a5 5 0 0 1 8 -4" stroke="#999" stroke-width="2" fill="none"/><rect x="9" y="16" width="5" height="4" fill="#3b6e8f"/><rect x="18" y="16" width="5" height="4" fill="#3b6e8f"/></svg>',
  gardenBungalows: '<svg viewBox="0 0 32 32"><rect x="2" y="22" width="28" height="6" fill="#8cc860"/><path d="M3 14 L9 9 L15 14 Z" fill="#7a5a3a"/><rect x="4" y="14" width="10" height="8" fill="#a8754a"/><path d="M17 14 L23 9 L29 14 Z" fill="#7a5a3a"/><rect x="18" y="14" width="10" height="8" fill="#a8754a"/></svg>',
  italianRestaurant: '<svg viewBox="0 0 32 32"><path d="M3 13 L16 5 L29 13 Z" fill="#c0392b"/><rect x="5" y="13" width="22" height="13" fill="#fff4e2"/><rect x="10" y="15" width="12" height="4" fill="#2e9e4f"/></svg>',
  seafoodRestaurant: '<svg viewBox="0 0 32 32"><path d="M3 13 L16 5 L29 13 Z" fill="#2e86c1"/><rect x="5" y="13" width="22" height="13" fill="#fff4e2"/><path d="M10 21 q6 -6 12 0 q-6 6 -12 0 Z" fill="#ff8a4c"/></svg>',
  asianRestaurant: '<svg viewBox="0 0 32 32"><path d="M2 13 Q16 3 30 13 Z" fill="#8e2e2e"/><rect x="5" y="13" width="22" height="13" fill="#fff4e2"/><circle cx="16" cy="19" r="3" fill="#f2b441"/></svg>',
  gym: '<svg viewBox="0 0 32 32"><rect x="6" y="12" width="20" height="15" fill="#e9eef0"/><rect x="5" y="10" width="22" height="3" fill="#4a5560"/><rect x="10" y="18" width="12" height="2" fill="#ff6b6b"/><rect x="8" y="16" width="3" height="6" fill="#ff6b6b"/><rect x="21" y="16" width="3" height="6" fill="#ff6b6b"/></svg>',
  spa: '<svg viewBox="0 0 32 32"><path d="M4 13 L16 6 L28 13 Z" fill="#5fb3a5"/><rect x="6" y="13" width="20" height="13" fill="#fff"/><path d="M16 15 q-4 4 0 8 q4 -4 0 -8 Z" fill="#7fd8e8"/></svg>',
  boutique: '<svg viewBox="0 0 32 32"><rect x="6" y="12" width="20" height="15" fill="#f6effa"/><rect x="4" y="10" width="24" height="4" fill="#7f55b8"/><path d="M12 18 h8 l-1 7 h-6 Z" fill="#ffd166"/></svg>',
  diveShop: '<svg viewBox="0 0 32 32"><rect x="2" y="22" width="28" height="6" fill="#6fd6d6"/><rect x="5" y="11" width="14" height="11" fill="#3b8fd6"/><rect x="22" y="6" width="1.5" height="14" fill="#9b6b43"/><rect x="23.5" y="6" width="6" height="4" fill="#ff4d4d"/></svg>',
  beach: '<svg viewBox="0 0 32 32"><rect x="2" y="20" width="28" height="9" fill="#6fd6d6"/><path d="M2 21 Q16 14 30 21 V24 H2Z" fill="#f2deaa"/><path d="M8 14 Q14 6 20 14Z" fill="#ff7a59"/><rect x="13.5" y="13" width="1" height="8" fill="#888"/><circle cx="25" cy="8" r="3.5" fill="#ffd23d"/></svg>',
  bulldoze: '<svg viewBox="0 0 32 32"><rect x="9" y="10" width="13" height="9" rx="1.5" fill="#f2b441"/><rect x="11" y="6" width="7" height="6" fill="#f2b441"/><rect x="12" y="7" width="5" height="3" fill="#bfe7f5"/><path d="M22 12 L28 14 L28 24 L22 21 Z" fill="#8d897c"/><rect x="6" y="20" width="18" height="6" rx="3" fill="#3a4a52"/><circle cx="10" cy="23" r="1.8" fill="#888"/><circle cx="20" cy="23" r="1.8" fill="#888"/></svg>',
  land: '<svg viewBox="0 0 32 32"><path d="M2 22 Q16 14 30 22 V28 H2 Z" fill="#6fd6d6"/><path d="M7 21 Q16 10 25 21 Z" fill="#9fd36f"/><rect x="15" y="6" width="2" height="10" fill="#7d5534"/><path d="M17 6 L24 9 L17 12 Z" fill="#ff8a4c"/></svg>',
  path: '<svg viewBox="0 0 32 32"><path d="M6 28 C 10 18, 22 20, 26 4" stroke="currentColor" stroke-width="5" fill="none" stroke-linecap="round"/></svg>',
  basicRooms:
    '<svg viewBox="0 0 32 32"><path d="M4 15 L16 6 L28 15 Z" fill="#e0704f"/><rect x="7" y="15" width="18" height="12" fill="#fff4e2" stroke="#d9c4a0"/><rect x="10" y="19" width="4" height="8" fill="#7d5534"/><rect x="18" y="19" width="4" height="4" fill="#3b6e8f"/></svg>',
  snackBar:
    '<svg viewBox="0 0 32 32"><rect x="6" y="15" width="20" height="12" fill="#ffe2bd"/><path d="M4 15 L8 8 H24 L28 15 Z" fill="#f2b441"/><path d="M10 8 L8 15 M16 8 V15 M22 8 L24 15" stroke="#fff" stroke-width="2"/></svg>',
  buffet:
    '<svg viewBox="0 0 32 32"><path d="M2 14 L8 8 H24 L30 14 Z" fill="#3fa7a0"/><rect x="4" y="14" width="24" height="12" fill="#fff4e2"/><rect x="7" y="18" width="18" height="4" fill="#a8754a"/></svg>',
  standardRooms:
    '<svg viewBox="0 0 32 32"><path d="M4 12 L16 4 L28 12 Z" fill="#3fa7a0"/><rect x="7" y="12" width="18" height="15" fill="#ffe2bd"/><rect x="10" y="15" width="4" height="3" fill="#3b6e8f"/><rect x="18" y="15" width="4" height="3" fill="#3b6e8f"/><rect x="10" y="21" width="4" height="6" fill="#7d5534"/><rect x="18" y="21" width="4" height="3" fill="#3b6e8f"/></svg>',
  beachBar:
    '<svg viewBox="0 0 32 32"><path d="M2 14 L16 5 L30 14 Z" fill="#d9b46a"/><rect x="6" y="14" width="2" height="12" fill="#9b6b43"/><rect x="24" y="14" width="2" height="12" fill="#9b6b43"/><rect x="9" y="19" width="14" height="5" fill="#7d5534"/></svg>',
  giftShop:
    '<svg viewBox="0 0 32 32"><rect x="7" y="13" width="18" height="14" fill="#ffe7f0"/><path d="M5 13 L8 8 H24 L27 13 Z" fill="#ff7aa8"/><rect x="11" y="17" width="10" height="6" fill="#3b6e8f"/></svg>',
  pool: '<svg viewBox="0 0 32 32"><rect x="3" y="8" width="26" height="18" rx="3" fill="#f3e6cc"/><rect x="6" y="11" width="20" height="12" rx="2" fill="#4fc6e8"/><path d="M8 18 q4 -3 8 0 t8 0" stroke="#fff" stroke-width="2" fill="none"/></svg>',
  frontDesk:
    '<svg viewBox="0 0 32 32"><rect x="5" y="12" width="22" height="15" fill="#fff4e2"/><rect x="3" y="9" width="26" height="4" fill="#f2b441"/><rect x="10" y="4" width="12" height="5" fill="#3fa7a0"/><rect x="11" y="17" width="10" height="5" fill="#a8754a"/></svg>',
};

/** Line icons for the HUD itself (24×24, currentColor). */
const UI: Record<string, string> = {
  coin: '<svg viewBox="0 0 24 24" class="ico coin"><circle cx="12" cy="12" r="10" fill="#f5b82e"/><circle cx="12" cy="12" r="6.5" fill="#ffe38a" opacity=".55"/><circle cx="12" cy="12" r="10" fill="none" stroke="#b67a0c" stroke-width="1.2"/></svg>',
  star: '<svg viewBox="0 0 24 24" class="ico"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.4l-5.9 3.2 1.3-6.6L2.5 9.4l6.6-.8z" fill="#f2b62a" stroke="#8a5a00" stroke-width="1.2" stroke-linejoin="round"/></svg>',
  build: '<svg viewBox="0 0 24 24" class="ico"><path d="M12 2l10 5-10 5L2 7zm-8.2 8.1L12 14.2l8.2-4.1L22 11l-10 5-10-5zm0 4L12 18.2l8.2-4.1L22 15l-10 5-10-5z"/></svg>',
  guests: '<svg viewBox="0 0 24 24" class="ico"><path d="M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm0 10c4.4 0 8 2.2 8 5v3H4v-3c0-2.8 3.6-5 8-5z"/></svg>',
  plan: '<svg viewBox="0 0 24 24" class="ico"><path d="M9 3h6a2 2 0 0 1 2 2v2h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h3V5a2 2 0 0 1 2-2zm0 2v2h6V5zm-5 7v7h16v-7h-6v2h-4v-2z"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" class="ico"><path d="M7 2h2v2h6V2h2v2h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2zM5 9v11h14V9zm2 2h4v3H7zm6 0h4v3h-4zm-6 5h4v2H7z"/></svg>',
  research: '<svg viewBox="0 0 24 24" class="ico"><path d="M9 2h6v2h-1v5.3l5.6 9.5A2 2 0 0 1 17.9 22H6.1a2 2 0 0 1-1.7-3.2L10 9.3V4H9zm-1.6 15h9.2l-2.4-4H9.8z"/></svg>',
  goals: '<svg viewBox="0 0 24 24" class="ico"><path d="M6 3h12v2h3v3a4 4 0 0 1-4 4h-.3A6 6 0 0 1 13 15.9V18h3v3H8v-3h3v-2.1A6 6 0 0 1 7.3 12H7a4 4 0 0 1-4-4V5h3zm-1 4v1a2 2 0 0 0 1.4 1.9A6 6 0 0 1 6 8V7zm14 0h-1v1a6 6 0 0 1-.4 1.9A2 2 0 0 0 19 8z"/></svg>',
  play: '<svg viewBox="0 0 24 24" class="ico"><path d="M8 5l12 7-12 7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" class="ico"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>',
  menu: '<svg viewBox="0 0 24 24" class="ico"><circle cx="5" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="19" cy="12" r="2.2"/></svg>',
  rotate: '<svg viewBox="0 0 24 24" class="ico"><path d="M12 4a8 8 0 0 1 7.7 6h2.1L18.5 14 15 10h2.6A6 6 0 1 0 18 14.5l1.9.6A8 8 0 1 1 12 4z"/></svg>',
  undo: '<svg viewBox="0 0 24 24" class="ico"><path d="M8 5 3 10l5 5v-3.5h6a4 4 0 0 1 0 8h-3V22h3a6.5 6.5 0 0 0 0-13H8z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" class="ico"><path d="M9 3h6l1 2h4v2H4V5h4zm-3 6h12l-1 12H7z"/></svg>',
  check: '<svg viewBox="0 0 24 24" class="ico"><path d="M9.5 16.2 5.3 12l-1.8 1.8 6 6L21 8.3l-1.8-1.8z"/></svg>',
  close: '<svg viewBox="0 0 24 24" class="ico"><path d="M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4L12 13.4 6.4 19 5 17.6l5.6-5.6L5 6.4z"/></svg>',
  info: '<svg viewBox="0 0 24 24" class="ico"><path d="M11 10h2v8h-2zm1-4.2a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6z"/></svg>',
  lock: '<svg viewBox="0 0 24 24" class="ico"><path d="M7 10V8a5 5 0 0 1 10 0v2h1v11H6V10zm2 0h6V8a3 3 0 0 0-6 0z"/></svg>',
  auto: '<svg viewBox="0 0 24 24" class="ico"><path d="M12 4a8 8 0 0 1 7.7 6h2.1L18.5 14 15 10h2.6A6 6 0 1 0 18 14.5l1.9.6A8 8 0 1 1 12 4zm-1 4h2v4.4l3 1.8-1 1.7-4-2.4z"/></svg>',
  paths: '<svg viewBox="0 0 24 24" class="ico"><path d="M5 22c1-6 4-8 7-10s5-5 6-10h2c-1 6-4 8-7 10s-5 5-6 10z"/></svg>',
  rooms: '<svg viewBox="0 0 24 24" class="ico"><path d="M3 6h2v6h6V8h7a3 3 0 0 1 3 3v8h-2v-3H5v3H3zM7.5 8.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"/></svg>',
  food: '<svg viewBox="0 0 24 24" class="ico"><path d="M7 2h2v7a3 3 0 0 1-2 2.8V22H5V11.8A3 3 0 0 1 3 9V2h2v6h1V2h1zm9 0c2.2 0 4 2.7 4 6.5 0 2.4-1 4-2.5 4.5V22h-2V2z"/></svg>',
  fun: '<svg viewBox="0 0 24 24" class="ico"><path d="M12 3a9 9 0 0 1 9 9h-8v8a1.5 1.5 0 0 1-3 0v-1h2v1h-.5V12H3a9 9 0 0 1 9-9z"/></svg>',
  decor: '<svg viewBox="0 0 24 24" class="ico"><path d="M12 2c1.2 2.6 3.6 3.4 6 3-1 2.4-.5 4.6 1.5 6.3-2.6.6-4 2.6-4 5.2-2-1.6-4.4-1.6-6.5 0 0-2.6-1.4-4.6-4-5.2C7 9.6 7.5 7.4 6.5 5c2.4.4 4.8-.4 5.5-3zm-1 15h2v5h-2z"/></svg>',
  services: '<svg viewBox="0 0 24 24" class="ico"><path d="M12 4a1.5 1.5 0 0 1 1.5 1.5v.3A6 6 0 0 1 18 11.7V16l2 2v1H4v-1l2-2v-4.3a6 6 0 0 1 4.5-5.9v-.3A1.5 1.5 0 0 1 12 4zm-2 16h4a2 2 0 0 1-4 0z"/></svg>',
};

const CATEGORIES: Array<{ id: Category; label: string }> = [
  { id: 'paths', label: 'Paths' },
  { id: 'rooms', label: 'Rooms' },
  { id: 'food', label: 'Food' },
  { id: 'fun', label: 'Fun' },
  { id: 'services', label: 'Services' },
  { id: 'decor', label: 'Decor' },
];

export function categoryOf(item: TrayItem): Category {
  if (item === 'path' || item === 'land' || item === 'bulldoze' || item === 'beach') return 'paths';
  if (item === 'designer' || designId(item) !== null) return 'rooms';
  return BUILDINGS[item as BuildingKind].family as Category;
}

type DecorTopic = DecorTheme | 'basics';

const FANS: Record<string, string> = { backpacker: 'backpackers', couple: 'couples', family: 'families', wellness: 'wellness guests', party: 'party groups', vip: 'VIPs', business: 'business guests' };

function topicOf(item: TrayItem): DecorTopic {
  return (item in BUILDINGS && BUILDINGS[item as BuildingKind].decor?.theme) || 'basics';
}

/** Who loves a topic, and what it doesn't go with. */
export function topicNote(t: DecorTopic): string {
  if (t === 'basics') return 'Goes with every topic';
  const fans = Object.keys(LIKES).filter((g) => LIKES[g].includes(t)).map((g) => FANS[g]);
  const no = CLASHES[t].map((c) => THEME_NAMES[c]);
  return `${fans.length ? `Loved by ${fans.join(' and ')}` : 'Three together look better'}${no.length ? ` · Not next to ${no.join(' or ')}` : ''}`;
}

const fmt = (n: number) => Math.floor(n).toLocaleString('en-US');

/**
 * Plain-DOM overlay in the Lagoon Glass style: glass chips at the top, a five-icon dock at the
 * bottom (Build, Guests, Play, Research, Goals), and one sheet above the dock for whichever
 * tab is open. Cards show an icon and a price; details live behind the info button.
 */
export class Hud {
  private coinsEl: HTMLElement;
  private ratingEl: HTMLElement;
  private hintEl: HTMLElement;
  private toastEl: HTMLElement;
  private tools: HTMLElement;
  private undoBtn: HTMLButtonElement;
  private rotateBtn: HTMLButtonElement;
  private demolishBtn: HTMLButtonElement;
  private cards = new Map<TrayItem, HTMLButtonElement>();
  private dayEl: HTMLElement;
  private timeEl: HTMLElement;
  private speedBtn: HTMLButtonElement;
  private playBtn: HTMLButtonElement;
  private dockBtns: HTMLButtonElement[];
  private sheet: HTMLElement;
  private buildPane: HTMLElement;
  private guestPane: HTMLElement;
  private guestCards: HTMLElement;
  private emptyEl: HTMLElement;
  private badgeEl: HTMLElement;
  private rbadgeEl: HTMLElement;
  private chipEl: HTMLElement;
  private infoPop: HTMLElement;
  private menuPop: HTMLElement;
  private banner: HTMLElement;
  private queueKey = '';
  private patienceBars = new Map<number, HTMLElement>();
  private guestEls = new Map<number, HTMLElement>();
  private handlers: HudHandlers;
  private researchPane: HTMLElement;
  private researchKey = '';
  private toastTimer = 0;
  private category: Category = 'rooms';
  private topic: DecorTopic = 'basics';
  private speed: Speed = 1;
  private lastSpeed: Speed = 1;
  private infoFor: TrayItem | null = null;

  constructor(
    private root: HTMLElement,
    h: HudHandlers,
  ) {
    this.handlers = h;
    root.innerHTML = `
      <div class="sky-tint" aria-hidden="true"></div>
      <header class="top">
        <div class="chip glass" title="Coins">${UI.coin}<b data-coins>0</b></div>
        <button class="chip glass" data-ratings aria-expanded="false" title="Resort ratings">${UI.star}<b data-rating>2.5</b></button>
        <button class="chip glass round sky" data-sky aria-label="Weather">☀️</button>
        <button class="chip glass season-chip" data-season aria-label="Your season goal" hidden></button>
        <div class="chip glass clock" title="Year and date">
          <span class="day" data-day>D1</span><b data-time>07:00</b>
          <button class="speed" data-speedcycle aria-label="Game speed">1×</button>
        </div>
        <button class="chip glass round" data-menu aria-label="Menu" aria-expanded="false">${UI.menu}</button>
      </header>
      <div class="view-turn" role="group" aria-label="Turn the view">
        <button class="glass" data-turn="-1" aria-label="Turn view left (Q)" title="Turn view left (Q)">${UI.rotate}</button>
        <button class="glass mirror" data-turn="1" aria-label="Turn view right (E)" title="Turn view right (E)">${UI.rotate}</button>
        <button class="glass zoom" data-zoomby="1.4" aria-label="Zoom in">+</button>
        <button class="glass zoom" data-zoomby="0.72" aria-label="Zoom out">−</button>
      </div>
      <div class="menu-pop ratings-pop glass" data-ratingspop hidden>
        <div class="rating-rows" data-ratingrows></div>
        <p class="keys">Average of the last 50 reviews. Each guest type weighs the four differently.</p>
        <div class="maint"><span>Maintenance</span><div class="seg" role="group" aria-label="Maintenance" data-maint>${MAINTENANCE_LEVELS.map((l) => `<button data-level="${l}">${MAINTENANCE_NAMES[l]}</button>`).join('')}</div></div>
        <p class="keys" data-maintnote></p>
      </div>
      <div class="menu-pop sky-pop glass" data-skypop hidden></div>
      <div class="menu-pop glass" data-menupop hidden>
        <button data-new>Islands &amp; research…</button>
        <button data-lessons>Guide: learn to play…</button>
        <button data-full hidden>Full screen <span>Off</span></button>
        <button data-sound aria-pressed="true">Sound <span>On</span></button>
        <button data-motion aria-pressed="false">Reduce motion <span>Off</span></button>
        <div class="version"><b>${buildName(BUILD)}</b><button data-update>Look for a newer version</button><p data-updatemsg role="status" aria-live="polite"></p></div>
        <p class="keys for-touch">One finger moves the map · pinch to zoom · twist to turn it · hold a card for details</p>
        <p class="keys for-mouse">WASD move · right-drag turn and tilt · 1–9 build · R turn a building (Shift+wheel: finely) · Alt no snapping · X bulldoze · L land · G guests · Space pause · Ctrl+Z undo</p>
      </div>
      <div class="toast" data-toast role="status" aria-live="polite"></div>
      <div class="banner" data-banner aria-live="polite"></div>
      <div class="hint glass" data-hint></div>
      <div class="tools" data-tools>
        <button class="tool glass" data-rotate aria-label="Rotate (R)" title="Rotate (R)">${UI.rotate}<b>Turn</b></button>
        <button class="tool glass" data-undo aria-label="Undo (Ctrl+Z)" title="Undo (Ctrl+Z)">${UI.undo}<b>Undo</b></button>
        <button class="tool glass" data-demolish aria-label="Bulldoze (X)" title="Bulldoze (X): buildings, paths, jungle and rock">${UI.trash}<b>Bulldoze</b></button>
        <button class="tool stop" data-cancel aria-label="Stop building (Esc or right click)" title="Stop building (Esc or right click)">${UI.close}<b>Cancel</b></button>
        <button class="tool confirm" data-confirm hidden>${UI.check}<b></b><small></small></button>
      </div>
      <section class="sheet glass" data-sheet hidden>
        <div class="pane" data-pane="build">
          <div class="cats" role="tablist" data-cats>
            ${CATEGORIES.map((c) => `<button role="tab" data-cat="${c.id}">${UI[c.id]}<span>${c.label}</span></button>`).join('')}
          </div>
          <div class="topicbar" data-topics hidden>
            <div class="topicchips" role="group" aria-label="Decoration topic">${(['basics', ...DECOR_THEMES] as DecorTopic[]).map((t) => `<button data-topic="${t}">${t === 'basics' ? 'Basics' : THEME_NAMES[t]}</button>`).join('')}</div>
            <p data-topicnote></p>
          </div>
          <div class="cards" data-cards></div>
        </div>
        <div class="pane" data-pane="guests" hidden>
          <div class="way" data-way></div>
          <div class="cards">
            <button class="card auto" data-auto title="Place everyone in their best free room (−10 match)">${UI.auto}<b>Auto</b></button>
            <div class="guest-cards" data-guest-cards></div>
            <p class="empty" data-empty>No one is waiting.</p>
          </div>
          <div class="rfit" data-offer hidden></div>
          <h4 class="list-head"><button class="stay-toggle" data-staytoggle>Staying <small data-staycount></small></button><button class="guide-btn" data-guide>What guests want</button></h4>
          <div class="staying" data-staying role="list"></div>
        </div>
        <div class="pane" data-pane="plan" hidden>
          <div class="bviews" role="tablist">
            <button data-bview="finances">Finances</button>
            <button data-bview="plan" class="on">Plan</button>
            <button data-bview="people">People</button>
            <button data-bview="research">Research<b class="dot ok" data-rbadge2></b></button>
          </div>
          <div class="bview" data-bv="finances" hidden></div>
          <div class="bview" data-bv="plan"><div class="cards plan-cards" data-plan-cards></div></div>
          <div class="bview" data-bv="people" hidden></div>
          <div class="bview" data-bv="research" hidden>
            <p class="job">⭐ <b data-points>0</b> XP to spend. Medals pay most; happy guests add a little every month.</p>
            <div data-upgrades></div>
            <div class="research-cards" data-research-cards></div>
          </div>
        </div>
      </section>
      <div class="infopop glass" data-infopop hidden></div>
      <nav class="dock glass" aria-label="Main">
        <button data-dock="build">${UI.build}<span>Build</span></button>
        <button data-dock="guests">${UI.guests}<span>Guests</span><b class="dot" data-badge></b></button>
        <button class="play" data-play aria-label="Pause">${UI.pause}</button>
        <button data-dock="plan">${UI.plan}<span>Business</span><b class="dot ok" data-rbadge></b></button>
        <button data-dock="goals" data-goals>${UI.goals}<span>Goals</span></button>
      </nav>
      <div class="chip-drag" data-chip></div>
      <div class="chip-why glass" data-why></div>`;
    const q = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T;
    this.coinsEl = q('[data-coins]');
    this.ratingEl = q('[data-rating]');
    this.hintEl = q('[data-hint]');
    this.toastEl = q('[data-toast]');
    this.banner = q('[data-banner]');
    this.tools = q('[data-tools]');
    this.undoBtn = q('[data-undo]');
    this.rotateBtn = q('[data-rotate]');
    this.demolishBtn = q('[data-demolish]');
    this.dayEl = q('[data-day]');
    this.timeEl = q('[data-time]');
    this.speedBtn = q('[data-speedcycle]');
    this.playBtn = q('[data-play]');
    this.sheet = q('[data-sheet]');
    this.buildPane = q('[data-pane="build"]');
    this.guestPane = q('[data-pane="guests"]');
    this.researchPane = q('[data-bv="research"]');
    this.guestCards = q('[data-guest-cards]');
    this.emptyEl = q('[data-empty]');
    this.badgeEl = q('[data-badge]');
    this.rbadgeEl = q('[data-rbadge]');
    this.chipEl = q('[data-chip]');
    this.infoPop = q('[data-infopop]');
    this.menuPop = q('[data-menupop]');
    q('[data-season]').addEventListener('click', () => h.onGoals());
    this.dockBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-dock]')];

    for (const b of this.dockBtns)
      b.addEventListener('click', () => {
        const t = b.dataset.dock!;
        if (t === 'goals') return h.onGoals();
        h.onTab(b.classList.contains('on') ? 'none' : (t as Tab));
      });
    this.playBtn.addEventListener('click', () => h.onSpeed(this.speed === 0 ? this.lastSpeed : 0));
    this.speedBtn.addEventListener('click', () => {
      const next: Speed = this.speed === 1 ? 2 : this.speed === 2 ? 4 : 1;
      h.onSpeed(next);
    });
    q('[data-auto]').addEventListener('click', () => h.onAutoAssign());
    q('[data-guide]').addEventListener('click', () => (this.infoPop.hidden || !this.infoPop.classList.contains('wide') ? this.showGuide() : this.hideInfo()));
    q('[data-staytoggle]').addEventListener('click', () => this.guestPane.classList.toggle('show-staying'));
    q('[data-offer]').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const step = t.closest<HTMLElement>('[data-offerstep]');
      if (step) h.onOfferStep(Number(step.dataset.offerstep) as 1 | -1);
      if (t.closest('[data-offertake]')) h.onOfferTake();
    });
    for (const b of root.querySelectorAll<HTMLElement>('[data-bview]'))
      b.addEventListener('click', () => this.setBusinessView(b.dataset.bview as BusinessView));
    this.bindPeople(h);
    q('[data-plan-cards]').addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const slot = t.closest<HTMLElement>('[data-slot]');
      if (slot) return h.onPlanToggle(Number(slot.dataset.hub), slot.dataset.slot as Slot);
      const open = t.closest<HTMLElement>('[data-open]');
      if (open) h.onPlanOpen(Number(open.dataset.open));
    });
    this.researchPane.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const tab = t.closest<HTMLElement>('[data-branch]');
      if (tab) return this.showTree(tab.dataset.branch as Branch);
      const up = t.closest<HTMLElement>('[data-up]');
      if (up) return this.refreshUpgrades(up.dataset.up!);
      const places = t.closest<HTMLElement>('[data-places-open]');
      if (places) return this.refreshUpgrades(null, places.getAttribute('aria-expanded') !== 'true');
      if (t.closest('[data-bring]') && this.pickedUpgrade) return h.onBring(this.pickedUpgrade);
      const c = t.closest<HTMLElement>('[data-node]');
      if (c) h.onResearch(c.dataset.node!);
    });
    q('[data-cats]').addEventListener('click', (e) => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('[data-cat]');
      if (!c) return;
      // Looking at other things to build puts down what you had picked.
      if (!c.classList.contains('on')) h.onMenu();
      this.setCategory(c.dataset.cat as Category);
    });
    q('[data-topics]').addEventListener('click', (e) => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('[data-topic]');
      if (!c) return;
      this.topic = c.dataset.topic as DecorTopic;
      this.setCategory('decor');
    });
    q('[data-menu]').addEventListener('click', () => {
      h.onMenu();
      this.toggleMenu();
    });
    q('[data-sky]').addEventListener('click', () => {
      h.onMenu();
      const pop = q('[data-skypop]');
      pop.hidden = !pop.hidden;
    });
    q('[data-ratings]').addEventListener('click', () => {
      h.onMenu();
      this.toggleRatings();
    });
    q('[data-maint]').addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-level]');
      if (b) h.onMaintenance(b.dataset.level as MaintenanceLevel);
    });
    q('[data-new]').addEventListener('click', () => {
      this.toggleMenu(false);
      h.onNewIsland();
    });
    q('[data-lessons]').addEventListener('click', () => {
      this.toggleMenu(false);
      h.onGuide();
    });
    q('[data-sound]').addEventListener('click', () => h.onToggleSound());
    q('[data-motion]').addEventListener('click', () => h.onToggleMotion());
    q('[data-update]').addEventListener('click', async (e) => {
      const b = e.currentTarget as HTMLElement;
      const msg = q('[data-updatemsg]');
      if (b.getAttribute('aria-disabled') === 'true') return;
      b.setAttribute('aria-disabled', 'true');
      msg.textContent = 'Looking…';
      msg.textContent = await h.onUpdate();
      b.removeAttribute('aria-disabled');
    });
    this.rotateBtn.addEventListener('click', () => h.onRotate());
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('[data-turn]')) b.addEventListener('click', () => h.onTurnView(Number(b.dataset.turn) as 1 | -1));
    this.demolishBtn.addEventListener('click', () => h.onDemolish());
    this.undoBtn.addEventListener('click', () => h.onUndo());
    q('[data-cancel]').addEventListener('click', () => h.onCancel());
    q('[data-confirm]').addEventListener('click', () => h.onConfirm());
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('[data-zoomby]')) b.addEventListener('click', () => h.onZoom(Number(b.dataset.zoomby)));
    const full = q<HTMLButtonElement>('[data-full]');
    full.hidden = !document.fullscreenEnabled;
    full.addEventListener('click', () => {
      this.toggleMenu(false);
      void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' })).catch(() => this.toast('Full screen isn’t available here'));
    });
    document.addEventListener('fullscreenchange', () => (full.querySelector('span')!.textContent = document.fullscreenElement ? 'On' : 'Off'));
    this.infoPop.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const edit = t.closest<HTMLElement>('[data-editdesign]');
      if (edit) h.onEditDesign(Number(edit.dataset.editdesign));
      if (edit || t.closest('[data-close]')) this.hideInfo();
    });
    document.addEventListener('pointerdown', (e) => {
      const t = e.target as HTMLElement;
      if (!this.infoPop.hidden && !t.closest('[data-infopop]') && !t.closest('.card .i') && !t.closest('[data-guide]')) this.hideInfo();
      const sky = this.root.querySelector<HTMLElement>('[data-skypop]')!;
      if (!sky.hidden && !t.closest('[data-skypop]') && !t.closest('[data-sky]')) sky.hidden = true;
      if (!this.menuPop.hidden && !t.closest('[data-menupop]') && !t.closest('[data-menu]')) this.toggleMenu(false);
      const rp = this.root.querySelector<HTMLElement>('[data-ratingspop]')!;
      if (!rp.hidden && !t.closest('[data-ratingspop]') && !t.closest('[data-ratings]')) this.toggleRatings(false);
    });

    for (const item of ['path', 'land', 'beach', 'bulldoze', 'designer', ...BUILDING_KINDS.filter((k) => !BUILDINGS[k].auto && !LODGES.includes(k))] as Array<Exclude<TrayItem, DesignItem>>) {
      const name = item in OTHER_NAMES ? OTHER_NAMES[item as keyof typeof OTHER_NAMES] : BUILDINGS[item as BuildingKind].name;
      const price = item === 'path' ? `${PATH_COST}` : item === 'land' || item === 'designer' ? '' : item === 'bulldoze' ? '150+' : item === 'beach' ? 'free' : item === 'mainBuilding' ? `${fmt(MAIN_MIN * MAIN_MIN * SHELL_TILE)}+` : fmt(BUILDINGS[item].cost);
      this.addCard(item, name, ICONS[item], price);
    }
    this.setCategory('rooms');
    // The tools (Cancel above all) sit clear of the sheet, whatever its height.
    new ResizeObserver(() => {
      if (this.sheet.offsetHeight) root.style.setProperty('--sheet-h', `${this.sheet.offsetHeight}px`);
    }).observe(this.sheet);
    // Which rows of cards are too long to fit, so a sideways swipe scrolls them.
    for (const row of root.querySelectorAll<HTMLElement>('.sheet .cards')) {
      const check = () => row.classList.toggle('swipes', [row, ...row.querySelectorAll<HTMLElement>('.guest-cards')].some((r) => r.scrollWidth > r.clientWidth + 4));
      new ResizeObserver(check).observe(row);
      new MutationObserver(check).observe(row, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    }
  }

  /** A card in the build tray: picture, name and price. */
  private addCard(item: TrayItem, name: string, icon: string, price: string): HTMLElement {
    const b = document.createElement('button');
    b.className = 'card';
    b.dataset.cat = categoryOf(item);
    b.setAttribute('aria-label', name);
    b.title = name;
    b.innerHTML = `<span class="icon">${icon}</span><b class="cname">${name}</b><span class="price">${item === 'designer' ? 'Your rooms' : `${UI.coin}<span data-price>${price}</span>`}</span><span class="i" role="button" aria-label="About ${name}" tabindex="-1">${UI.info}</span><span class="lockmark">${UI.lock}</span>`;
    let press = 0;
    b.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('.i')) return;
      e.preventDefault();
      // Long-press shows the details instead of picking the tool.
      const x = e.clientX;
      const y = e.clientY;
      press = window.setTimeout(() => {
        press = 0;
        this.showInfo(item);
      }, 450);
      const cancel = (ev: PointerEvent) => {
        if (ev.type === 'pointermove' && Math.hypot(ev.clientX - x, ev.clientY - y) < 8) return;
        clearTimeout(press);
        window.removeEventListener('pointermove', cancel);
        window.removeEventListener('pointerup', cancel);
      };
      window.addEventListener('pointermove', cancel);
      window.addEventListener('pointerup', cancel);
      this.handlers.onTrayDown(item, e);
    });
    b.querySelector('.i')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.infoFor === item && !this.infoPop.hidden) this.hideInfo();
      else this.showInfo(item);
    });
    b.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.handlers.onTraySelect(item);
      }
      if (e.key === 'i') this.showInfo(item);
    });
    this.root.querySelector<HTMLElement>('[data-cards]')!.appendChild(b);
    this.cards.set(item, b);
    return b;
  }

  private designs: DesignCard[] = [];

  /** The room designs lead the Rooms tab, cheapest first as you made them (Pass 13). */
  setDesigns(list: DesignCard[]): void {
    if (JSON.stringify(list) === JSON.stringify(this.designs)) return;
    this.designs = list;
    const active = [...this.cards].find(([, c]) => c.classList.contains('active'))?.[0];
    for (const [item, c] of this.cards)
      if (designId(item) !== null) {
        c.remove();
        this.cards.delete(item);
      }
    const before = this.cards.get('designer')!;
    for (const d of list) {
      const item: DesignItem = `design:${d.id}`;
      const c = this.addCard(item, d.name, ICONS[d.kind], fmt(d.cost));
      before.before(c);
      c.hidden = this.category !== 'rooms';
      c.classList.toggle('poor', !d.affordable);
      c.classList.toggle('active', item === active);
      if (d.outdated) c.insertAdjacentHTML('beforeend', `<b class="newer" title="${d.outdated} rooms can be updated">↑</b>`);
      this.setLocked(item, d.lock);
    }
  }


  // ---------- top bar ----------

  setClock(month: number, date: string, _guests: number): void {
    const d = `Y${yearOf(month)}`;
    if (this.dayEl.textContent !== d) this.dayEl.textContent = d;
    if (this.timeEl.textContent !== date) this.timeEl.textContent = date;
  }

  setRating(stars: number): void {
    const text = stars.toFixed(1);
    if (this.ratingEl.textContent === text) return;
    const up = Number(text) > Number(this.ratingEl.textContent);
    this.ratingEl.textContent = text;
    if (up) this.bump('rating');
  }

  /** The four ratings and the overall, with stars, plus the maintenance level. */
  setRatings(r: Record<RatingCategory | 'overall', number>, maintenance: MaintenanceLevel): void {
    const row = (label: string, v: number, main = false) => {
      const full = Math.round(v);
      const stars = '★'.repeat(full) + '☆'.repeat(5 - full);
      return `<div class="rrow${main ? ' main' : ''}"><span>${label}</span><span class="stars" aria-hidden="true">${stars}</span><b>${v.toFixed(1)}</b></div>`;
    };
    const html = row('Overall', r.overall, true) + RATING_CATEGORIES.map((c) => row(RATING_NAMES[c], r[c])).join('');
    const el = this.root.querySelector<HTMLElement>('[data-ratingrows]')!;
    if (el.innerHTML !== html) el.innerHTML = html;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-level]')) b.classList.toggle('on', b.dataset.level === maintenance);
    this.root.querySelector('[data-maintnote]')!.textContent = MAINTENANCE_EFFECT[maintenance];
  }

  private toggleRatings(open = this.root.querySelector<HTMLElement>('[data-ratingspop]')!.hidden): void {
    this.root.querySelector<HTMLElement>('[data-ratingspop]')!.hidden = !open;
    this.root.querySelector('[data-ratings]')!.setAttribute('aria-expanded', String(open));
    if (open) this.toggleMenu(false);
  }

  /** Popovers the guide waits for. */
  get openPops(): { ratings: boolean; wants: boolean } {
    return {
      ratings: !this.root.querySelector<HTMLElement>('[data-ratingspop]')!.hidden,
      wants: !this.infoPop.hidden && this.infoPop.classList.contains('wide'),
    };
  }

  setSpeed(speed: Speed): void {
    this.speed = speed;
    if (speed > 0) this.lastSpeed = speed;
    this.speedBtn.textContent = `${speed === 0 ? this.lastSpeed : speed}×`;
    this.playBtn.innerHTML = speed === 0 ? UI.play : UI.pause;
    this.playBtn.setAttribute('aria-label', speed === 0 ? 'Play' : 'Pause');
    this.playBtn.classList.toggle('paused', speed === 0);
  }

  setCoins(n: number): void {
    this.coinsEl.textContent = fmt(n);
    this.coinsEl.classList.toggle('neg', n < 0);
  }

  setSettings(sound: boolean, reduceMotion: boolean): void {
    const s = this.root.querySelector<HTMLElement>('[data-sound]')!;
    s.setAttribute('aria-pressed', String(sound));
    s.querySelector('span')!.textContent = sound ? 'On' : 'Off';
    const m = this.root.querySelector<HTMLElement>('[data-motion]')!;
    m.setAttribute('aria-pressed', String(reduceMotion));
    m.querySelector('span')!.textContent = reduceMotion ? 'On' : 'Off';
  }

  private toggleMenu(open = this.menuPop.hidden): void {
    this.menuPop.hidden = !open;
    this.root.querySelector('[data-menu]')!.setAttribute('aria-expanded', String(open));
  }

  /** A short pulse on a HUD element when its value improves. */
  bump(what: 'coins' | 'rating' | 'research' | 'guests'): void {
    const el =
      what === 'coins'
        ? this.coinsEl.parentElement!
        : what === 'rating'
          ? this.ratingEl.parentElement!
          : what === 'research'
            ? this.root.querySelector<HTMLElement>('[data-dock="plan"]')!
            : this.root.querySelector<HTMLElement>('[data-dock="guests"]')!;
    el.classList.remove('bump');
    void el.offsetWidth; // restart the animation
    el.classList.add('bump');
  }

  /** The large feedback tier: a banner with confetti (medals, scenario end). */
  celebrate(title: string, sub: string, confetti: boolean): void {
    const b = this.banner;
    const bits = confetti
      ? Array.from({ length: 24 }, (_, i) => {
          const c = ['#ff7a59', '#ffd34d', '#4fd1c5', '#7aa7ff', '#ff9ccc'][i % 5];
          return `<i style="--x:${(Math.random() * 2 - 1).toFixed(2)};--d:${(0.6 + Math.random() * 0.6).toFixed(2)}s;background:${c}"></i>`;
        }).join('')
      : '';
    b.innerHTML = `<div class="banner-card glass"><b>${title}</b><span>${sub}</span></div>${bits}`;
    b.classList.remove('show');
    void b.offsetWidth;
    b.classList.add('show');
  }

  setGoalsOpen(on: boolean): void {
    this.root.querySelector('[data-goals]')!.classList.toggle('on', on);
  }

  // ---------- sheet ----------

  setTab(tab: Tab): void {
    for (const b of this.dockBtns) if (b.dataset.dock !== 'goals') b.classList.toggle('on', b.dataset.dock === tab);
    this.sheet.hidden = tab === 'none';
    this.buildPane.hidden = tab !== 'build';
    this.guestPane.hidden = tab !== 'guests';
    this.root.querySelector<HTMLElement>('[data-pane="plan"]')!.hidden = tab !== 'plan';
    this.root.classList.toggle('sheet-open', tab !== 'none');
    if (tab !== 'build') this.hideInfo();
  }

  setCategory(cat: Category): void {
    this.category = cat;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-cat]'))
      if (b.tagName === 'BUTTON' && b.closest('[data-cats]')) {
        b.classList.toggle('on', b.dataset.cat === cat);
        b.setAttribute('aria-selected', String(b.dataset.cat === cat));
      }
    const topics = this.root.querySelector<HTMLElement>('[data-topics]')!;
    topics.hidden = cat !== 'decor';
    if (cat === 'decor') {
      for (const b of topics.querySelectorAll<HTMLElement>('[data-topic]')) {
        b.classList.toggle('on', b.dataset.topic === this.topic);
        b.setAttribute('aria-pressed', String(b.dataset.topic === this.topic));
      }
      topics.querySelector('[data-topicnote]')!.textContent = topicNote(this.topic);
    }
    for (const [item, c] of this.cards) c.hidden = c.dataset.cat !== cat || (cat === 'decor' && topicOf(item) !== this.topic);
    this.hideInfo();
  }

  /** Show the category that holds a card (e.g. after a keyboard shortcut picks it). */
  revealCard(item: TrayItem): void {
    const cat = categoryOf(item);
    if (cat === 'decor') this.topic = topicOf(item);
    if (cat !== this.category || cat === 'decor') this.setCategory(cat);
  }

  private showInfo(item: TrayItem): void {
    this.infoFor = item;
    const p = this.infoPop;
    p.classList.remove('wide');
    let html: string;
    if (item === 'path') html = `<b>Footpath</b><p>Drag from an existing path. Guests walk on paths. A building without one shows a red sign and stays empty until a path reaches it.</p><dl><dt>Cost</dt><dd>${UI.coin}${PATH_COST} a tile</dd></dl>`;
    else if (item === 'land') html = `<b>Buy land</b><p>Tap a plot next to your land. Bigger plots cost more, and each one costs more than the last.</p>`;
    else if (item === 'beach')
      html = `<b>Beach area</b><p>Mark your sand as beach. Beach buildings (lifeguard tower, changing rooms, umbrellas…) go on it, inland ones stay off it. Guests come for fun and comfort if a path touches it; a lifeguard on duty matters.</p>`;
    else if (item === 'bulldoze')
      html = `<b>Bulldoze</b><p>Clear a tile: buildings and paths give half their cost back; jungle (${UI.coin}150) and rock (${UI.coin}400) become grass. Landmarks stay.</p>`;
    else if (item === 'designer') html = `<b>Room designer</b><p>Lay out your own rooms, name them and set a price a night. Build them here, or inside the Main Building.</p>`;
    else if (designId(item) !== null) {
      const d = this.designs.find((x) => x.id === designId(item));
      if (!d) return;
      const def = BUILDINGS[d.kind];
      html = `<b>${d.name}</b><p>A building with two rooms of your design.</p>
        <dl><dt>Class</dt><dd>${className(d.cls)} ${classStars(d.cls)}</dd><dt>Room</dt><dd>${d.size}</dd><dt>Meant for</dt><dd>${meantFor(d.kind).map((t) => PLURAL[t]).join(', ')}</dd>
        <dt>A night</dt><dd>${UI.coin}${d.rate}</dd><dt>Cost</dt><dd>${UI.coin}${fmt(d.cost)}</dd><dt>Upkeep</dt><dd>${UI.coin}${def.upkeep} a day</dd></dl>
        ${d.lock ? `<p class="locked">${UI.lock} ${d.lock}</p>` : ''}
        ${d.outdated ? `<p>${d.outdated} older room${d.outdated === 1 ? '' : 's'} can be updated.</p>` : ''}
        <button class="edit" data-editdesign="${d.id}">Change this design</button>`;
    } else {
      const d = BUILDINGS[item as BuildingKind];
      const lock = this.cards.get(item)?.dataset.lock;
      const node = nodeFor(item as BuildingKind);
      html = `<b>${d.name}</b><p>${d.blurb}${d.coast ? '. Must touch the shore.' : '.'}</p>
        <dl>${d.family === 'rooms' && !d.component && item !== 'mainBuilding' ? `<dt>Class</dt><dd>${className(d.quality)} ${classStars(d.quality)}</dd><dt>Meant for</dt><dd>${meantFor(item as BuildingKind).map((t) => PLURAL[t]).join(', ')}</dd><dt>Earns</dt><dd>${UI.coin}${ROOM_BASE_RATE[d.quality]} a night</dd>` : `<dt>Class</dt><dd>${QUALITY_NAMES[d.quality]}</dd>`}<dt>Size</dt><dd>${d.w} × ${d.h}</dd>
        <dt>Cost</dt><dd>${UI.coin}${fmt(d.cost)}</dd><dt>Upkeep</dt><dd>${UI.coin}${d.upkeep} a day</dd></dl>
        ${lock ? `<p class="locked">${UI.lock} ${lock}${node ? ` (${node.cost} points)` : ''}</p>` : ''}`;
    }
    p.innerHTML = `<button class="x" data-close aria-label="Close">${UI.close}</button>${html}`;
    p.hidden = false;
  }

  /** Close the menu or the card info, whichever is open (Esc). */
  closePopover(): boolean {
    const rp = this.root.querySelector<HTMLElement>('[data-ratingspop]')!;
    if (!rp.hidden) {
      this.toggleRatings(false);
      return true;
    }
    if (!this.menuPop.hidden) {
      this.toggleMenu(false);
      return true;
    }
    if (!this.infoPop.hidden) {
      this.hideInfo();
      return true;
    }
    return false;
  }

  hideInfo(): void {
    this.infoPop.hidden = true;
    this.infoPop.classList.remove('wide');
    this.infoFor = null;
  }

  // ---------- guests ----------

  /** Rebuild the arrival cards when the queue changes; cheap to call every frame. */
  setQueue(queue: Guest[]): void {
    const key = queue.map((g) => g.id).join(',');
    if (key !== this.queueKey) {
      const grew = queue.length > this.queueKey.split(',').filter(Boolean).length;
      this.queueKey = key;
      this.guestCards.textContent = '';
      this.patienceBars.clear();
      this.guestEls.clear();
      for (const g of queue) this.guestCards.appendChild(this.guestCard(g));
      this.emptyEl.hidden = queue.length > 0;
      this.badgeEl.textContent = queue.length ? String(queue.length) : '';
      this.guestPane.querySelector<HTMLButtonElement>('[data-auto]')!.disabled = queue.length === 0;
      if (grew) this.bump('guests');
    }
    for (const g of queue) {
      const bar = this.patienceBars.get(g.id);
      if (!bar) continue;
      const f = Math.max(0, Math.min(1, g.patience / PATIENCE_SECONDS));
      bar.style.width = `${(f * 100).toFixed(1)}%`;
      bar.classList.toggle('urgent', f < 0.3);
    }
  }

  private stayKey = '';
  private wayKey = '';

  private seasonKey = '';
  /** The season's goal in the top bar (Pass 19); empty while there is none. */
  setSeason(html: string): void {
    if (html === this.seasonKey) return;
    this.seasonKey = html;
    const b = this.root.querySelector<HTMLElement>('[data-season]')!;
    b.innerHTML = html;
    b.hidden = !html;
  }

  /** What's on its way, and the hearts you have (Pass 18). */
  setWay(html: string): void {
    if (html === this.wayKey) return;
    this.wayKey = html;
    this.guestPane.querySelector('[data-way]')!.innerHTML = html;
  }

  /** Everyone with a room (Pass 6): who, where, how long and how happy. Tap a row to select. */
  setStaying(rows: Array<{ guest: Guest; room: string; mood: number }>): void {
    const key = rows.map((r) => `${r.guest.id}:${r.room}:${r.guest.nightsLeft}:${Math.round(r.mood / 10)}`).join('|');
    if (key === this.stayKey) return;
    this.stayKey = key;
    const el = this.guestPane.querySelector<HTMLElement>('[data-staying]')!;
    this.guestPane.querySelector('[data-staycount]')!.textContent = rows.length ? `${rows.length} part${rows.length === 1 ? 'y' : 'ies'}` : '';
    if (!rows.length) {
      el.innerHTML = '<p class="empty">No one is staying yet.</p>';
      return;
    }
    el.innerHTML = rows
      .map(({ guest: g, room, mood }) => {
        const face = mood >= 70 ? '😊' : mood >= 45 ? '🙂' : mood >= 25 ? '😐' : '☹️';
        const left = `${g.nightsLeft} night${g.nightsLeft === 1 ? '' : 's'}`;
        return `<button class="stay-row" role="listitem" data-stay="${g.id}"><span class="icon">${peopleIcon(g)}</span><b>${this.handlers.guestName(g)}${g.size > 1 ? ` · ${g.size}` : ''}</b><span class="room">${room}</span><span class="left">${left}</span><span class="mood" title="Happiness ${Math.round(mood)}">${face}</span></button>`;
      })
      .join('');
    for (const b of el.querySelectorAll<HTMLElement>('[data-stay]')) b.addEventListener('click', () => this.handlers.onSelectStaying(Number(b.dataset.stay)));
  }

  setSelectedGuest(id: number | null): void {
    for (const [gid, el] of this.guestEls) el.classList.toggle('active', gid === id);
  }

  /** The picked party: what they want, and the best free room for them with its reasons. */
  setOffer(g: Guest | null, o: { room: Building; name: string; tier: number; match: Match; at: number; of: number } | null): void {
    const el = this.guestPane.querySelector<HTMLElement>('[data-offer]')!;
    el.hidden = !g;
    // While someone waits, the sheet stays short so the rooms show above it.
    this.guestPane.classList.toggle('offering', !!g);
    if (!g) return;
    const def = GUEST_TYPES[g.type];
    const bw = boatDef(g.boat)?.wish;
    const ask = bw ? `${boatDef(g.boat)!.icon} ${wishText(bw)}` : '';
    const asks = this.handlers.guestAsk(g, o?.room ?? null);
    const want = `<p class="want"><b>${this.handlers.guestName(g)}</b> wants a ${className(def.tier)}${classStars(def.tier)} up to ${UI.coin}${g.budget} · ${g.wishes.map((w) => WISHES[w].label).join(' · ')}${ask ? ` · <b>${ask}</b>` : ''}</p>${asks ? `<p class="want rg-line"><b>${asks}</b></p>` : ''}`;
    const v = o ? verdictOf(o.match.score) : 'poor';
    el.innerHTML = o
      ? `${want}<div class="rfit-room">
          <div class="rfit-head"><b>${o.name}</b><span class="verdict ${v}">${VERDICTS[v].icon} ${VERDICTS[v].name} ${o.match.score}</span></div>
          ${notesHtml(o.match.notes)}
        </div>
        <div class="rfit-acts">${o.of > 1 ? `<button data-offerstep="-1" aria-label="Better room">‹</button><span>${o.at === 0 ? 'Best' : o.at + 1} of ${o.of}</span><button data-offerstep="1" aria-label="Next room">›</button>` : ''}<button class="take" data-offertake>Check in</button></div>`
      : `${want}<p class="want">No free rooms.</p>`;
  }

  /** Where the open sheet begins, in screen pixels: what's below it is covered. */
  get sheetTop(): number {
    return this.sheet.getBoundingClientRect().top;
  }

  private showGuide(): void {
    this.infoFor = null;
    this.infoPop.innerHTML = `<button class="x" data-close aria-label="Close">${UI.close}</button>${this.handlers.guestGuide()}`;
    this.infoPop.classList.add('wide');
    this.infoPop.hidden = false;
  }

  private guestCard(g: Guest): HTMLElement {
    const def = GUEST_TYPES[g.type];
    const boat = boatDef(g.boat);
    const name = this.handlers.guestName(g);
    const b = document.createElement('button');
    b.className = 'card guest';
    const wishes = g.wishes
      .map((w) => `<span class="wish" title="${WISHES[w].label}">${WISH_ICONS[w]}</span>`)
      .join('');
    b.innerHTML = `<span class="icon">${peopleIcon(g)}</span><b class="gname">${g.regular ? '★ ' : ''}${name}</b><span class="gmood ${MOOD_OF[g.type]}">${boat ? `${boat.icon} ` : ''}${MOOD_WORDS[MOOD_OF[g.type]]}</span><span class="gmeta"><b>${g.nightsLeft}</b>night${g.nightsLeft === 1 ? '' : 's'}</span><span class="gmeta">${UI.coin}<b>${g.budget}</b>/night</span><span class="wishes">${wishes}</span><span class="patience"><i></i></span>`;
    const label = `${name}${g.regular ? `, your regular (${def.name})` : ''}${g.size > 2 ? ` of ${g.size}` : ''}: ${g.nightsLeft} night${g.nightsLeft === 1 ? '' : 's'}, budget ${g.budget} a night, wants ${g.wishes.map((w) => WISHES[w].label.toLowerCase()).join(', ')}`;
    b.title = label;
    b.setAttribute('aria-label', label);
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.handlers.onGuestDown(g.id, e);
    });
    this.patienceBars.set(g.id, b.querySelector<HTMLElement>('.patience i')!);
    this.guestEls.set(g.id, b);
    return b;
  }

  /** A label that follows the finger while a guest card is dragged. */
  showChip(text: string, tone: 'ok' | 'warn' | 'bad' | 'info', x: number, y: number, why = ''): void {
    const c = this.chipEl;
    const w = this.root.querySelector<HTMLElement>('[data-why]')!;
    w.textContent = why;
    w.classList.toggle('show', !!why);
    c.textContent = text;
    c.dataset.tone = tone;
    // Kept on screen: near an edge the label slides along instead of running off.
    const half = c.offsetWidth / 2 + 8;
    const cx = Math.max(half, Math.min(window.innerWidth - half, x));
    c.style.transform = `translate(${Math.round(cx)}px, ${Math.round(Math.max(8, y - 64 - c.offsetHeight))}px) translateX(-50%)`;
    c.classList.add('show');
  }

  setDraggingGuest(on: boolean): void {
    this.root.classList.toggle('dragging-guest', on);
  }

  hideChip(): void {
    this.root.querySelector('[data-why]')?.classList.remove('show');
    this.chipEl.classList.remove('show');
  }

  // ---------- build cards ----------

  private skyKey = '';

  /** The weather chip and its little forecast. */
  setSky(now: { icon: string; name: string; tip: string }, forecast: Array<{ when: string; icon: string; name: string; tip: string }>): void {
    const key = now.name + forecast.map((f) => f.when + f.name).join();
    if (key === this.skyKey) return;
    this.skyKey = key;
    const chip = this.root.querySelector<HTMLElement>('[data-sky]')!;
    chip.textContent = now.icon;
    chip.title = `${now.name}: ${now.tip}`;
    chip.setAttribute('aria-label', `Weather: ${now.name}. Tap for the forecast`);
    this.root.querySelector('[data-skypop]')!.innerHTML = `<p class="sky-now"><b>${now.icon} ${now.name}</b>${now.tip}</p>${forecast
      .map((f) => `<p class="sky-row"><span>${f.when}</span><b>${f.icon} ${f.name}</b></p>`)
      .join('')}`;
  }

  /** Lock or unlock a build card; `reason` says what research it needs. */
  setLocked(item: TrayItem, reason: string | null): void {
    const c = this.cards.get(item);
    if (!c || (c.dataset.lock ?? '') === (reason ?? '')) return;
    c.classList.toggle('locked', reason !== null);
    c.dataset.lock = reason ?? '';
  }

  lockReason(item: TrayItem): string | null {
    return this.cards.get(item)?.dataset.lock || null;
  }

  /** The research trees, one at a time. Cheap to call often. */
  setResearch(points: number, nodes: Array<{ node: ResearchNode; status: NodeStatus }>): void {
    this.researchRows = nodes;
    const key = points + '|' + nodes.map((n) => n.node.id + n.status.state + ('reason' in n.status ? n.status.reason : '')).join(',');
    const available = nodes.filter((n) => n.status.state === 'available').length;
    const before = Number(this.rbadgeEl.textContent || 0);
    this.rbadgeEl.textContent = available ? String(available) : '';
    this.root.querySelector('[data-rbadge2]')!.textContent = this.rbadgeEl.textContent;
    if (available > before) this.bump('research');
    if (key === this.researchKey) return;
    this.researchKey = key;
    this.root.querySelector('[data-points]')!.textContent = String(points);
    this.showTree(this.branch);
  }

  private pickedUpgrade: string | null = null;
  /** The upgrades of this resort, over the trees (Pass 20). */
  refreshUpgrades(picked: string | null = null, open = !!picked): void {
    this.pickedUpgrade = picked;
    this.root.querySelector('[data-upgrades]')!.innerHTML = this.handlers.upgrades(picked, open);
  }

  private researchRows: Array<{ node: ResearchNode; status: NodeStatus }> = [];
  private branch: Branch = 'rooms';

  private showTree(branch: Branch): void {
    const box = this.root.querySelector<HTMLElement>('[data-research-cards]')!;
    const at = branch === this.branch ? box.querySelector('.rt-scroll') : null;
    const [left, top] = [at?.scrollLeft ?? 0, at?.scrollTop ?? 0];
    this.branch = branch;
    box.innerHTML = tabsHtml(this.researchRows, branch) + treeHtml(this.researchRows, branch);
    box.querySelector('.rt-scroll')!.scrollTo(left, top);
  }

  // ---------- business: finances and people (Pass 5) ----------

  businessView: BusinessView = 'plan';
  private pickedWorker: number | null = null;

  setBusinessView(v: BusinessView): void {
    this.businessView = v;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-bview]')) b.classList.toggle('on', b.dataset.bview === v);
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-bv]')) el.hidden = el.dataset.bv !== v;
    this.sheet.classList.toggle('tall', v !== 'plan');
    this.onBusinessView?.(v);
  }

  /** Set by the game: refresh the view that just opened. */
  onBusinessView: ((v: BusinessView) => void) | null = null;

  setFinances(d: FinanceData): void {
    const el = this.root.querySelector<HTMLElement>('[data-bv="finances"]')!;
    if (!d.months.length) {
      el.innerHTML = '<p class="empty">The books open at the end of your first month.</p>';
      return;
    }
    const total = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
    const max = Math.max(1, ...d.months.map((m) => Math.max(total(m.revenue), total(m.expenses))));
    const bars = d.months
      .map((m) => {
        const rev = total(m.revenue);
        const exp = total(m.expenses);
        const seg = (r: Record<string, number>, cls: string) =>
          Object.entries(r)
            .filter(([, v]) => v > 0)
            .map(([k, v]) => `<i class="${cls} ${k}" style="height:${((v / max) * 100).toFixed(1)}%" title="${k}: ${fmt(v)}"></i>`)
            .join('');
        return `<div class="fmonth"><div class="fbars"><div class="fbar rev">${seg(m.revenue, 'r')}</div><div class="fbar exp">${seg(m.expenses, 'e')}</div></div><b class="${rev - exp < 0 ? 'neg' : ''}">${rev - exp >= 0 ? '+' : '−'}${fmt(Math.abs(rev - exp))}</b><small>${m.label}</small></div>`;
      })
      .join('');
    const last = d.months[d.months.length - 1];
    const row = (r: Record<string, number>) =>
      Object.entries(r)
        .filter(([, v]) => v > 0)
        .map(([k, v]) => `<span><i class="dot-${k}"></i>${k} <b>${fmt(v)}</b></span>`)
        .join('');
    el.innerHTML = `<div class="fchart">${bars}</div>
      <div class="flegend"><p><b>Revenue</b> ${row(last.revenue)}</p><p><b>Expenses</b> ${row(last.expenses)}</p><small>Last month: ${last.label}</small></div>`;
  }

  setPeople(d: PeopleData): void {
    const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
    const roles = ROLES.map((r) => `<button data-prole="${r}" class="${r === d.role ? 'on' : ''}">${ROLE_NAMES[r]}</button>`).join('');
    const workers = d.workers.length
      ? d.workers
          .map(
            (w) => `<div class="worker ${this.pickedWorker === w.id ? 'picked' : ''}" data-worker="${w.id}" tabindex="0" role="button" aria-label="${w.name}, drag onto a job">
              <b>${w.name}</b><span class="stars">${stars(w.skill)}</span><small>${w.wage ? `${UI.coin}${fmt(w.wage)}/mo` : 'no wage'}${w.busy ? ` · ${w.busy}` : ''}</small>
              <button class="fire" data-fire="${w.id}" aria-label="Let ${w.name} go">✕</button>
            </div>`,
          )
          .join('')
      : `<p class="empty">No ${ROLE_NAMES[d.role].toLowerCase()} staff yet.</p>`;
    const cands = d.candidates
      ? `<div class="cands">${d.candidates
          .map(
            (c, i) => `<div class="cand"><b>${c.name}</b><span class="stars">${stars(c.skill)}</span><small>${UI.coin}${fmt(c.wage)} a month</small><button data-hire="${i}">Hire</button></div>`,
          )
          .join('')}</div>`
      : '';
    let jobs = '';
    if (d.coverage) jobs = `<p class="cover">${d.coverage}</p>`;
    if (d.shifts)
      jobs = d.shifts.length
        ? `<table class="shifts"><thead><tr><th></th>${SLOTS.map((sl) => `<th>${SLOT_NAMES[sl]}</th>`).join('')}</tr></thead><tbody>${d.shifts
            .map(
              (row) =>
                `<tr><th>${row.label}</th>${SLOTS.map((sl) => {
                  const c = row.cells[sl];
                  if (!c.open) return `<td class="closed">${c.note ?? '—'}</td>`;
                  const target = `shift:${sl}:${row.task}`;
                  return `<td class="drop ${c.who ? 'filled' : ''}" data-drop="${target}">${c.who ? `${c.who}<button class="unassign" data-unassign="${target}" aria-label="Clear">✕</button>` : '<span>Drop here</span>'}</td>`;
                }).join('')}</tr>`,
            )
            .join('')}</tbody></table><p class="cover">One job per shift: a guide on the boat in the morning can lead the hike in the afternoon. Sessions without a guide don't run.</p>`
        : '<p class="empty">Plan an activity session, or build the Welcome Center, to give operations staff something to do.</p>';
    if (d.posts)
      jobs = d.posts.length
        ? `<div class="posts">${d.posts
            .map(
              (p) => `<div class="drop post ${p.who ? 'filled' : ''}" data-drop="post:${p.id}"><b>${p.label}</b>${p.who ? `<span>${p.who}</span><button class="unassign" data-unassign="post:${p.id}" aria-label="Clear">✕</button>` : '<span>Drop a lifeguard here</span>'}</div>`,
            )
            .join('')}</div>`
        : '<p class="empty">Pools and beaches need lifeguards. You have none yet.</p>';
    const el = this.root.querySelector<HTMLElement>('[data-bv="people"]')!;
    el.innerHTML = `<div class="proles" role="tablist">${roles}</div>
      <p class="job">${ROLE_JOBS[d.role]}</p>
      <div class="workers">${workers}<button class="hire" data-offer>+ Hire new</button></div>${cands}${jobs}`;
  }

  /** Drag a worker card onto a job, or tap the card and then the job. */
  private bindPeople(h: HudHandlers): void {
    const el = this.root.querySelector<HTMLElement>('[data-bv="people"]')!;
    let drag: { id: number; sx: number; sy: number; ghost: HTMLElement | null } | null = null;
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const role = t.closest<HTMLElement>('[data-prole]');
      if (role) return h.onPeopleRole(role.dataset.prole as Role);
      if (t.closest('[data-offer]')) return h.onStaffOffer(this.currentRole());
      const hire = t.closest<HTMLElement>('[data-hire]');
      if (hire) return h.onHire(this.currentRole(), Number(hire.dataset.hire));
      const fire = t.closest<HTMLElement>('[data-fire]');
      if (fire) return h.onFire(Number(fire.dataset.fire));
      const un = t.closest<HTMLElement>('[data-unassign]');
      if (un) return h.onAssign(null, un.dataset.unassign!);
      const drop = t.closest<HTMLElement>('[data-drop]');
      if (drop && this.pickedWorker !== null) {
        const id = this.pickedWorker;
        this.pickedWorker = null;
        return h.onAssign(id, drop.dataset.drop!);
      }
    });
    el.addEventListener('pointerdown', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-worker]');
      if (!card || (e.target as HTMLElement).closest('[data-fire]')) return;
      drag = { id: Number(card.dataset.worker), sx: e.clientX, sy: e.clientY, ghost: null };
    });
    window.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (!drag.ghost && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 8) {
        const src = el.querySelector<HTMLElement>(`[data-worker="${drag.id}"]`);
        drag.ghost = document.createElement('div');
        drag.ghost.className = 'worker-ghost';
        drag.ghost.textContent = src?.querySelector('b')?.textContent ?? '';
        this.root.appendChild(drag.ghost);
      }
      if (drag.ghost) {
        drag.ghost.style.transform = `translate(${e.clientX - 40}px, ${e.clientY - 24}px)`;
        for (const d of el.querySelectorAll('.drop.over')) d.classList.remove('over');
        const under = document.elementFromPoint(e.clientX, e.clientY);
        under?.closest('[data-drop]')?.classList.add('over');
        // Out over the island: the game says what dropping here would do.
        h.onStaffOverMap(under instanceof HTMLCanvasElement ? drag.id : null, e.clientX, e.clientY);
      }
    });
    window.addEventListener('pointerup', (e) => {
      if (!drag) return;
      const d = drag;
      drag = null;
      if (!d.ghost) {
        // A tap picks the worker; the next tapped job gets them.
        this.pickedWorker = this.pickedWorker === d.id ? null : d.id;
        for (const w of el.querySelectorAll<HTMLElement>('[data-worker]')) w.classList.toggle('picked', Number(w.dataset.worker) === this.pickedWorker);
        return;
      }
      d.ghost.remove();
      h.onStaffOverMap(null, 0, 0);
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const drop = under?.closest<HTMLElement>('[data-drop]');
      if (drop) h.onAssign(d.id, drop.dataset.drop!);
      else if (under instanceof HTMLCanvasElement) h.onStaffDropMap(d.id, e.clientX, e.clientY);
    });
  }

  private currentRole(): Role {
    return (this.root.querySelector<HTMLElement>('[data-prole].on')?.dataset.prole as Role) ?? 'maintenance';
  }

  /** The Plan sheet: each activity hub with its three slots. */
  setPlan(rows: PlanRow[]): void {
    const html = rows.length
      ? rows
          .map((r) => {
            const slots = SLOTS.map((sl) => {
              const went = r.went[sl];
              const label = went === null ? SLOT_NAMES[sl] : `${SLOT_NAMES[sl]} · ${went}`;
              return `<button class="slot ${r.slots[sl] ? 'on' : ''}" data-slot="${sl}" data-hub="${r.hubId}" aria-pressed="${r.slots[sl]}" ${r.blocked ? 'disabled' : ''}>${label}</button>`;
            }).join('');
            const q = r.blocked ? `<span class="warn">${r.blocked}</span>` : `<span>Quality <b>${r.quality}</b> · ${UI.coin}${r.price} each</span>`;
            return `<div class="card plan"><button class="plan-head" data-open="${r.hubId}"><span class="icon">${ICONS[r.icon as BuildingKind]}</span><span><b>${r.activity}</b>${q}</span></button><div class="slots">${slots}</div></div>`;
          })
          .join('')
      : '<p class="empty">Build a Trail Hut or Yoga Deck (Fun) to plan activities.</p>';
    const el = this.root.querySelector<HTMLElement>('[data-plan-cards]')!;
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  setLandPrice(price: number): void {
    const el = this.cards.get('land')?.querySelector('[data-price]');
    if (el) el.textContent = fmt(price);
  }

  setAffordable(item: TrayItem, ok: boolean): void {
    this.cards.get(item)?.classList.toggle('poor', !ok);
  }

  /** Hide a card that doesn't apply here (the Main Building on small islands, Pass 8). */
  setCardHidden(item: TrayItem, hidden: boolean): void {
    const c = this.cards.get(item);
    if (c) c.hidden = hidden;
  }

  setActive(item: TrayItem | 'demolish' | 'route' | null, canRotate: boolean): void {
    for (const [k, b] of this.cards) b.classList.toggle('active', k === item);
    this.demolishBtn.classList.toggle('active', item === 'bulldoze' || item === 'demolish');
    this.demolishBtn.hidden = item === 'route';
    this.rotateBtn.hidden = !canRotate;
    this.tools.classList.toggle('show', item !== null);
    // Drawing a route ends with ✓ (keep it); every other tool stops with ✕.
    const cancel = this.tools.querySelector<HTMLButtonElement>('[data-cancel]')!;
    cancel.innerHTML = item === 'route' ? `${UI.check}<b>Save</b>` : `${UI.close}<b>Cancel</b>`;
    cancel.classList.toggle('stop', item !== 'route');
    cancel.classList.toggle('done', item === 'route');
    const label = item === 'route' ? 'Finish the route (Enter)' : 'Stop building (Esc or right click)';
    cancel.setAttribute('aria-label', label);
    cancel.title = label;
    if (item && item !== 'demolish' && item !== 'route') this.revealCard(item);
  }

  setUndo(enabled: boolean): void {
    this.undoBtn.disabled = !enabled;
  }

  /** Placing with a finger: the cards make room for the map. */
  setPlacing(on: boolean): void {
    this.root.classList.toggle('placing', on);
  }

  setTouch(on: boolean): void {
    this.root.classList.toggle('touch', on);
  }

  /** The button that says yes to what's on the map, or null to hide it. */
  setConfirm(label: string | null, detail = '', ok = true): void {
    const b = this.root.querySelector<HTMLButtonElement>('[data-confirm]')!;
    b.hidden = label === null;
    if (label === null) return;
    b.disabled = !ok;
    b.querySelector('b')!.textContent = label;
    b.querySelector('small')!.textContent = detail;
  }

  setHint(text: string): void {
    this.hintEl.textContent = text;
    this.hintEl.classList.toggle('show', text.length > 0);
  }

  toast(text: string, tone: 'bad' | 'info' | 'good' = 'bad'): void {
    this.toastEl.textContent = text;
    this.toastEl.dataset.tone = tone;
    this.toastEl.classList.remove('show');
    void this.toastEl.offsetWidth;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 2200);
  }
}
