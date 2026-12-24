/**
 * Building catalogue. The prototype started with Rooms, Snack Bar, Buffet and Footpath
 * (GDD); Pass 1 adds research tier 1. The full plan, with unlock tiers and quality
 * classes, is in docs/CATALOGUE.md. Numbers are first-pass values for the balance pass.
 */

export type BuildingKind =
  | 'basicRooms'
  | 'standardRooms'
  | 'snackBar'
  | 'buffet'
  | 'beachBar'
  | 'giftShop'
  | 'pool'
  | 'frontDesk'
  | 'researchOffice'
  | 'gardenBungalows'
  | 'italianRestaurant'
  | 'seafoodRestaurant'
  | 'asianRestaurant'
  | 'gym'
  | 'spa'
  | 'boutique'
  | 'diveShop'
  | 'kidsClub'
  | 'nightclub'
  | 'suites'
  | 'fineDining'
  | 'movieTheater'
  | 'conferenceHall'
  | 'waterVillas'
  | 'helipad'
  | 'marina'
  // Activity hubs (Pass 4): scheduled in the planner.
  | 'trailHut'
  | 'yogaDeck'
  | 'kayakRental'
  | 'excursionPier'
  // Pass 5: the Welcome Center (placed for you) and beach buildings.
  | 'welcomeCenter'
  | 'lifeguardTower'
  | 'changingRooms'
  | 'lockers'
  | 'towelRental'
  | 'beachFoodPost'
  | 'beachClub'
  | 'umbrella'
  // Pass 8: the Main Building you draw, and the wings its floor plan creates.
  | 'mainBuilding'
  | 'hotelRooms'
  | 'hotelComfort'
  | 'hotelSuperior'
  | 'hotelSuite'
  | 'lobbyBar'
  | 'hotelLounge'
  | 'lobbyDesk'
  | 'buffetHall'
  | 'restrooms'
  // Decor (Pass 4): small items that make the resort prettier.
  | 'palmTree'
  | 'bench'
  | 'lampPost'
  | 'beachChairs'
  | 'flowerBed'
  | 'tikiTorch'
  | 'surfboardRack'
  | 'tikiTotem'
  | 'hammocks'
  | 'bunting'
  | 'welcomeArch'
  // Decor packs from research (Pass 10).
  | 'fernCluster'
  | 'flowerArch'
  | 'topiary'
  | 'koiPond'
  | 'rockFall'
  | 'flamingos'
  | 'parrotPerch'
  | 'sandcastle'
  | 'lifeRing'
  | 'firePit'
  | 'leiStand'
  | 'steelDrums'
  | 'boatPlanter'
  | 'treasureChest'
  | 'cannon'
  | 'pirateMast'
  | 'stoneLantern'
  | 'bambooFountain'
  | 'bonsai'
  | 'moonGate'
  | 'fountain'
  | 'marbleStatue'
  | 'clockTower'
  | 'roseUrn';

export type BuildingFamily = 'rooms' | 'food' | 'fun' | 'services' | 'decor';

/** The four resort ratings (Pass 4) plus the overall. */
export type RatingCategory = 'lodging' | 'amenities' | 'activities' | 'decor';
export const RATING_CATEGORIES: RatingCategory[] = ['lodging', 'amenities', 'activities', 'decor'];
export const RATING_NAMES: Record<RatingCategory, string> = {
  lodging: 'Lodging',
  amenities: 'Amenities',
  activities: 'Activities',
  decor: 'Decoration',
};

/** Decoration topics (Pass 10): three or more of one topic together make a themed area. */
export type DecorTheme = 'garden' | 'beach' | 'hawaiian' | 'caribbean' | 'pirate' | 'zen' | 'classic';
export const DECOR_THEMES: DecorTheme[] = ['garden', 'beach', 'hawaiian', 'caribbean', 'pirate', 'zen', 'classic'];
export const THEME_NAMES: Record<DecorTheme, string> = {
  garden: 'Garden',
  beach: 'Beach',
  hawaiian: 'Hawaiian',
  caribbean: 'Caribbean',
  pirate: 'Pirate',
  zen: 'Zen',
  classic: 'Classic',
};
/** Topics that don't go side by side. Garden, Beach and Classic go with everything. */
export const CLASHES: Record<DecorTheme, DecorTheme[]> = {
  garden: [],
  beach: [],
  classic: [],
  hawaiian: ['caribbean', 'pirate', 'zen'],
  caribbean: ['hawaiian', 'zen'],
  pirate: ['hawaiian', 'zen'],
  zen: ['hawaiian', 'caribbean', 'pirate'],
};

export interface DecorDef {
  /** Appeal added at the item's own tile; it fades out to `radius` tiles away. */
  appeal: number;
  radius: number;
  theme?: DecorTheme;
  /** Beach items go on sand only. */
  sand?: boolean;
  /** Comes with a decoration pack from research. */
  pack?: boolean;
}

/**
 * Quality class (Pass 1): how premium a building is, separate from when it unlocks.
 * Rooms use it as their tier; richer guests expect a higher class.
 */
export type Quality = 1 | 2 | 3 | 4;
export const QUALITY_NAMES: Record<Quality, string> = { 1: 'Budget', 2: 'Mid', 3: 'Premium', 4: 'Luxury' };

export interface BuildingDef {
  kind: BuildingKind;
  name: string;
  family: BuildingFamily;
  /** Footprint at rotation 0, in tiles. */
  w: number;
  h: number;
  cost: number;
  /** Daily upkeep (GDD: ~1–2% of build cost). Charged from M5. */
  upkeep: number;
  /** Short line for the build tray. */
  blurb: string;
  quality: Quality;
  /** Research tier that unlocks it; 0 = available from the start. */
  unlock: number;
  /** Must have a side on the shore (GDD "(beach)" buildings). */
  coast?: boolean;
  /** Makes nearby rooms less quiet. */
  noisy?: boolean;
  /** Decor items (family 'decor'). */
  decor?: DecorDef;
  /** Which rating a guest's visit counts towards (default: by family). */
  rating?: RatingCategory;
  /** Part of the island: can't be moved or bulldozed (the Welcome Center). */
  fixed?: boolean;
  /** Placed for you; not in the build sheet. */
  auto?: boolean;
  /**
   * Where it may stand (Pass 5): 'beach' on beach-area tiles only, 'any' anywhere, otherwise
   * inland (never on the beach area).
   */
  zone?: 'beach' | 'any';
  /** Serves the area around it rather than taking visitors: needs no path of its own. */
  passive?: boolean;
  /** Pass 8: drawn as a rectangle on the map; its size and floor plan are the player's. */
  drawn?: boolean;
  /** Pass 8: a wing inside a Main Building (no tiles of its own, never in the build sheet). */
  component?: boolean;
}

/** Inland unless it says otherwise; decor goes anywhere. */
export function zoneOf(kind: BuildingKind): 'beach' | 'inland' | 'any' {
  const d = BUILDINGS[kind];
  return d.zone ?? (d.family === 'decor' || d.coast ? 'any' : 'inland');
}

/** Which resort rating a building feeds. */
export function ratingOf(kind: BuildingKind): RatingCategory {
  const d = BUILDINGS[kind];
  if (d.rating) return d.rating;
  return d.family === 'rooms' ? 'lodging' : d.family === 'decor' ? 'decor' : 'amenities';
}

function decor(kind: BuildingKind, name: string, cost: number, quality: Quality, blurb: string, def: DecorDef): BuildingDef {
  // Beach decor (umbrellas, loungers, surfboards) stands on the beach area (Pass 5).
  return { kind, name, family: 'decor', w: 1, h: 1, cost, upkeep: Math.max(1, Math.round(cost * 0.01)), blurb, quality, unlock: def.pack ? 1 : 0, decor: def, ...(def.sand ? { zone: 'beach' as const } : {}) };
}

/** A room type inside a Main Building (Pass 10); upkeep is per unit. */
function wing(kind: BuildingKind, name: string, family: BuildingFamily, upkeep: number, quality: Quality, blurb: string): BuildingDef {
  return { kind, name, family, w: 1, h: 1, cost: 0, upkeep, blurb, quality, unlock: 0, component: true, auto: true };
}

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  basicRooms: {
    kind: 'basicRooms',
    name: 'Basic Rooms',
    family: 'rooms',
    w: 2,
    h: 2,
    cost: 1500,
    upkeep: 30,
    blurb: '2 rooms',
    quality: 1,
    unlock: 0,
  },
  standardRooms: {
    kind: 'standardRooms',
    name: 'Standard Rooms',
    family: 'rooms',
    w: 2,
    h: 2,
    cost: 2800,
    upkeep: 50,
    blurb: '2 nicer rooms',
    quality: 2,
    unlock: 1,
  },
  snackBar: {
    kind: 'snackBar',
    name: 'Snack Bar',
    family: 'food',
    w: 1,
    h: 1,
    cost: 1200,
    upkeep: 15,
    blurb: 'Snacks',
    quality: 1,
    unlock: 0,
    noisy: true,
  },
  buffet: {
    kind: 'buffet',
    name: 'Buffet',
    family: 'food',
    w: 3,
    h: 2,
    cost: 4000,
    upkeep: 60,
    blurb: 'Meals',
    quality: 1,
    unlock: 0,
    noisy: true,
  },
  beachBar: {
    kind: 'beachBar',
    name: 'Beach Bar',
    family: 'fun',
    w: 2,
    h: 1,
    cost: 2500,
    upkeep: 35,
    blurb: 'Drinks · shore',
    quality: 2,
    unlock: 1,
    coast: true,
    noisy: true,
  },
  giftShop: {
    kind: 'giftShop',
    name: 'Gift Shop',
    family: 'fun',
    w: 1,
    h: 2,
    cost: 2000,
    upkeep: 25,
    blurb: 'Souvenirs',
    quality: 2,
    unlock: 1,
  },
  pool: {
    kind: 'pool',
    name: 'Pool',
    family: 'fun',
    w: 4,
    h: 3,
    cost: 6000,
    upkeep: 80,
    blurb: 'Free · fun, comfort',
    quality: 2,
    unlock: 1,
  },
  frontDesk: {
    kind: 'frontDesk',
    name: 'Front Desk',
    family: 'services',
    w: 2,
    h: 2,
    cost: 3000,
    upkeep: 40,
    blurb: 'Auto check-in',
    quality: 2,
    unlock: 1,
  },
  researchOffice: {
    kind: 'researchOffice',
    name: 'Research Office',
    family: 'services',
    w: 2,
    h: 2,
    cost: 2500,
    upkeep: 30,
    blurb: '+4 research a night',
    quality: 1,
    unlock: 0,
  },
  // ---------- tier 2 ----------
  gardenBungalows: {
    kind: 'gardenBungalows',
    name: 'Garden Bungalows',
    family: 'rooms',
    w: 3,
    h: 2,
    cost: 4500,
    upkeep: 85,
    blurb: '2 premium rooms',
    quality: 3,
    unlock: 2,
  },
  italianRestaurant: restaurant('italianRestaurant', 'Italian Restaurant'),
  seafoodRestaurant: restaurant('seafoodRestaurant', 'Seafood Restaurant'),
  asianRestaurant: restaurant('asianRestaurant', 'Asian Restaurant'),
  gym: {
    kind: 'gym',
    name: 'Gym',
    family: 'fun',
    w: 2,
    h: 2,
    cost: 4000,
    upkeep: 50,
    blurb: 'Comfort · fun',
    quality: 2,
    unlock: 2,
  },
  spa: {
    kind: 'spa',
    name: 'Spa',
    family: 'fun',
    w: 3,
    h: 3,
    cost: 8000,
    upkeep: 100,
    blurb: 'Comfort · rest',
    quality: 3,
    unlock: 2,
  },
  boutique: {
    kind: 'boutique',
    name: 'Boutique',
    family: 'fun',
    w: 2,
    h: 2,
    cost: 5000,
    upkeep: 60,
    blurb: 'Premium shopping',
    quality: 3,
    unlock: 2,
  },
  diveShop: {
    kind: 'diveShop',
    name: 'Dive Shop',
    family: 'fun',
    w: 2,
    h: 2,
    cost: 6000,
    upkeep: 70,
    blurb: 'Dive trips · shore',
    quality: 3,
    unlock: 2,
    coast: true,
    rating: 'activities',
  },
  kidsClub: {
    kind: 'kidsClub',
    name: 'Kids’ Club',
    family: 'fun',
    w: 3,
    h: 2,
    cost: 4500,
    upkeep: 55,
    blurb: 'Families · per child',
    quality: 2,
    unlock: 2,
    noisy: true,
  },
  nightclub: {
    kind: 'nightclub',
    name: 'Nightclub',
    family: 'fun',
    w: 3,
    h: 3,
    cost: 9000,
    upkeep: 110,
    blurb: 'Party · loud at night',
    quality: 3,
    unlock: 3,
    noisy: true,
  },
  // ---------- tiers 3 and 4 (expansion) ----------
  suites: {
    kind: 'suites',
    name: 'Suites',
    family: 'rooms',
    w: 3,
    h: 3,
    cost: 9000,
    upkeep: 140,
    blurb: '2 luxury suites',
    quality: 4,
    unlock: 3,
  },
  fineDining: {
    kind: 'fineDining',
    name: 'Fine Dining',
    family: 'food',
    w: 3,
    h: 3,
    cost: 11000,
    upkeep: 140,
    blurb: 'Luxury meals',
    quality: 4,
    unlock: 3,
  },
  movieTheater: {
    kind: 'movieTheater',
    name: 'Movie Theater',
    family: 'fun',
    w: 3,
    h: 3,
    cost: 7000,
    upkeep: 90,
    blurb: 'Films · fun',
    quality: 2,
    unlock: 3,
  },
  conferenceHall: {
    kind: 'conferenceHall',
    name: 'Conference Hall',
    family: 'services',
    w: 4,
    h: 3,
    cost: 10000,
    upkeep: 120,
    blurb: 'Brings business guests',
    quality: 3,
    unlock: 3,
  },
  waterVillas: {
    kind: 'waterVillas',
    name: 'Water Villas',
    family: 'rooms',
    w: 2,
    h: 2,
    cost: 8000,
    upkeep: 120,
    blurb: '2 luxury villas · shore',
    quality: 4,
    unlock: 4,
    coast: true,
  },
  helipad: {
    kind: 'helipad',
    name: 'Helipad',
    family: 'services',
    w: 3,
    h: 3,
    cost: 12000,
    upkeep: 150,
    blurb: 'Brings VIPs',
    quality: 4,
    unlock: 4,
    noisy: true,
  },
  marina: {
    kind: 'marina',
    name: 'Marina',
    family: 'fun',
    w: 4,
    h: 2,
    cost: 12000,
    upkeep: 140,
    blurb: 'Yacht trips · shore',
    quality: 4,
    unlock: 4,
    coast: true,
    rating: 'activities',
  },
  trailHut: {
    kind: 'trailHut',
    name: 'Trail Hut',
    family: 'fun',
    w: 1,
    h: 1,
    cost: 1800,
    upkeep: 20,
    blurb: 'Guided jungle hikes · draw a trail',
    quality: 1,
    unlock: 0,
    rating: 'activities',
  },
  yogaDeck: {
    kind: 'yogaDeck',
    name: 'Yoga Deck',
    family: 'fun',
    w: 2,
    h: 2,
    cost: 2500,
    upkeep: 25,
    blurb: 'Classes · best with a view',
    quality: 2,
    unlock: 0,
    rating: 'activities',
  },
  kayakRental: {
    kind: 'kayakRental',
    name: 'Kayak Rental',
    family: 'fun',
    w: 1,
    h: 1,
    cost: 2200,
    upkeep: 25,
    blurb: 'Paddle tours · shore · draw a route',
    quality: 1,
    unlock: 1,
    coast: true,
    rating: 'activities',
  },
  excursionPier: {
    kind: 'excursionPier',
    name: 'Excursion Pier',
    family: 'fun',
    w: 1,
    h: 2,
    cost: 4000,
    upkeep: 45,
    blurb: 'Boat tours to sea life · shore · draw a route',
    quality: 2,
    unlock: 1,
    coast: true,
    rating: 'activities',
  },
  welcomeCenter: {
    kind: 'welcomeCenter',
    name: 'Welcome Center',
    family: 'services',
    w: 2,
    h: 1,
    cost: 0,
    upkeep: 15,
    blurb: 'Greets arrivals at the pier',
    quality: 1,
    unlock: 0,
    fixed: true,
    auto: true,
  },
  lifeguardTower: {
    kind: 'lifeguardTower',
    name: 'Lifeguard Tower',
    family: 'services',
    w: 1,
    h: 1,
    cost: 600,
    upkeep: 10,
    blurb: 'Needs a lifeguard (Security) · beach',
    quality: 1,
    unlock: 0,
    zone: 'beach',
    passive: true,
  },
  changingRooms: {
    kind: 'changingRooms',
    name: 'Changing Rooms',
    family: 'services',
    w: 2,
    h: 1,
    cost: 900,
    upkeep: 12,
    blurb: 'Showers and cabins · beach',
    quality: 1,
    unlock: 0,
    zone: 'beach',
    passive: true,
  },
  lockers: {
    kind: 'lockers',
    name: 'Lockers',
    family: 'services',
    w: 1,
    h: 1,
    cost: 500,
    upkeep: 6,
    blurb: 'Safe for valuables · 2 a visit · beach',
    quality: 1,
    unlock: 0,
    zone: 'beach',
    passive: true,
  },
  towelRental: {
    kind: 'towelRental',
    name: 'Towel Rental',
    family: 'services',
    w: 1,
    h: 1,
    cost: 400,
    upkeep: 6,
    blurb: 'Towels and loungers · 3 a visit · beach',
    quality: 1,
    unlock: 0,
    zone: 'beach',
    passive: true,
  },
  beachFoodPost: {
    kind: 'beachFoodPost',
    name: 'Beach Food Post',
    family: 'food',
    w: 1,
    h: 1,
    cost: 1100,
    upkeep: 15,
    blurb: 'Snacks and juice on the sand · beach',
    quality: 1,
    unlock: 0,
    zone: 'beach',
  },
  beachClub: {
    kind: 'beachClub',
    name: 'Beach Club',
    family: 'fun',
    w: 3,
    h: 2,
    cost: 7000,
    upkeep: 80,
    blurb: 'Daybeds, drinks and music · beach',
    quality: 3,
    unlock: 2,
    zone: 'beach',
    noisy: true,
  },
  // ---------- Pass 8: the Main Building and its wings ----------
  mainBuilding: {
    kind: 'mainBuilding',
    name: 'Main Building',
    family: 'services',
    w: 4,
    h: 3,
    cost: 0, // priced by its walls and floor plan (mainBuilding.ts)
    upkeep: 0, // per tile, see Sim.upkeepOf
    blurb: 'Draw the walls, then every room inside',
    quality: 2,
    unlock: 0,
    drawn: true,
  },
  hotelRooms: {
    kind: 'hotelRooms',
    name: 'Simple Rooms',
    family: 'rooms',
    w: 1,
    h: 1,
    cost: 0,
    upkeep: 4, // a room
    blurb: 'Simple rooms in the Main Building',
    quality: 1,
    unlock: 0,
    component: true,
    auto: true,
  },
  hotelComfort: wing('hotelComfort', 'Comfort Rooms', 'rooms', 7, 2, 'Bedrooms with their own bathroom'),
  hotelSuperior: wing('hotelSuperior', 'Superior Rooms', 'rooms', 12, 3, 'Big, well-furnished bedrooms'),
  hotelSuite: wing('hotelSuite', 'Hotel Suites', 'rooms', 20, 4, 'The best bedrooms in the building'),
  lobbyBar: wing('lobbyBar', 'Hotel Bar', 'fun', 4, 2, 'Drinks indoors, whatever the weather'),
  hotelLounge: wing('hotelLounge', 'Lounge', 'fun', 2, 2, 'Sofas out of the sun and rain'),
  lobbyDesk: {
    kind: 'lobbyDesk',
    name: 'Reception',
    family: 'services',
    w: 1,
    h: 1,
    cost: 0,
    upkeep: 20,
    blurb: 'Checks guests in for you',
    quality: 2,
    unlock: 0,
    component: true,
    auto: true,
  },
  buffetHall: {
    kind: 'buffetHall',
    name: 'Buffet',
    family: 'food',
    w: 1,
    h: 1,
    cost: 0,
    upkeep: 3, // a seat
    blurb: 'Tables and stations you lay out',
    quality: 2,
    unlock: 0,
    component: true,
    auto: true,
  },
  restrooms: {
    kind: 'restrooms',
    name: 'Restrooms',
    family: 'services',
    w: 1,
    h: 1,
    cost: 0,
    upkeep: 3, // a tile
    blurb: 'Free to use',
    quality: 1,
    unlock: 0,
    component: true,
    auto: true,
    rating: 'amenities',
  },
  umbrella: decor('umbrella', 'Beach Umbrella', 80, 1, 'Shade on the sand', { appeal: 4, radius: 1, theme: 'beach', sand: true }),
  palmTree: decor('palmTree', 'Palm Tree', 150, 1, 'Shade and a postcard look', { appeal: 6, radius: 2 }),
  bench: decor('bench', 'Bench', 100, 1, 'A place to sit by the path', { appeal: 3, radius: 1 }),
  lampPost: decor('lampPost', 'Lamp Post', 180, 1, 'Warm light along the paths', { appeal: 4, radius: 2 }),
  beachChairs: decor('beachChairs', 'Beach Chairs', 250, 2, 'Loungers and an umbrella · sand', { appeal: 7, radius: 2, theme: 'beach', sand: true }),
  flowerBed: decor('flowerBed', 'Hibiscus Bed', 120, 1, 'Bright flowers · Hawaiian', { appeal: 5, radius: 2, theme: 'hawaiian' }),
  tikiTorch: decor('tikiTorch', 'Tiki Torch', 160, 1, 'Flames at dusk · Hawaiian', { appeal: 5, radius: 2, theme: 'hawaiian' }),
  surfboardRack: decor('surfboardRack', 'Surfboard Rack', 350, 2, 'Boards in the sand · Hawaiian · sand', { appeal: 8, radius: 2, theme: 'hawaiian', sand: true }),
  tikiTotem: decor('tikiTotem', 'Tiki Totem', 600, 3, 'A carved landmark · Hawaiian', { appeal: 13, radius: 3, theme: 'hawaiian' }),
  hammocks: decor('hammocks', 'Hammocks', 300, 2, 'Swing between palms · Caribbean', { appeal: 7, radius: 2, theme: 'caribbean' }),
  bunting: decor('bunting', 'Bunting', 200, 1, 'Strings of colour · Caribbean', { appeal: 5, radius: 2, theme: 'caribbean' }),
  welcomeArch: decor('welcomeArch', 'Welcome Arch', 700, 3, 'A painted gateway · Caribbean', { appeal: 14, radius: 3, theme: 'caribbean' }),
  // Decoration packs (Pass 10).
  fernCluster: decor('fernCluster', 'Fern Cluster', 110, 1, 'Big leaves for shady corners', { appeal: 5, radius: 2, theme: 'garden', pack: true }),
  flowerArch: decor('flowerArch', 'Flower Arch', 450, 2, 'Walk under the blossoms', { appeal: 10, radius: 3, theme: 'garden', pack: true }),
  topiary: decor('topiary', 'Topiary', 280, 2, 'Hedges cut into shapes', { appeal: 7, radius: 2, theme: 'garden', pack: true }),
  koiPond: decor('koiPond', 'Koi Pond', 650, 3, 'Orange fish under lilies', { appeal: 13, radius: 3, theme: 'garden', pack: true }),
  rockFall: decor('rockFall', 'Little Waterfall', 900, 3, 'Water over mossy rocks', { appeal: 16, radius: 3, theme: 'garden', pack: true }),
  flamingos: decor('flamingos', 'Flamingos', 520, 2, 'A pink flock on one leg', { appeal: 11, radius: 3, theme: 'garden', pack: true }),
  parrotPerch: decor('parrotPerch', 'Parrot Perch', 360, 2, 'Two loud, bright parrots', { appeal: 8, radius: 2, theme: 'garden', pack: true }),
  sandcastle: decor('sandcastle', 'Sandcastle', 140, 1, 'Someone worked all day on it', { appeal: 6, radius: 2, theme: 'beach', pack: true, sand: true }),
  lifeRing: decor('lifeRing', 'Life Ring Post', 130, 1, 'Red, white and ready', { appeal: 5, radius: 2, theme: 'beach', pack: true }),
  firePit: decor('firePit', 'Fire Pit', 420, 2, 'Logs round a warm fire', { appeal: 10, radius: 3, theme: 'hawaiian', pack: true }),
  leiStand: decor('leiStand', 'Lei Stand', 300, 2, 'Flower garlands for everyone', { appeal: 8, radius: 2, theme: 'hawaiian', pack: true }),
  steelDrums: decor('steelDrums', 'Steel Drums', 320, 2, 'The sound of carnival', { appeal: 8, radius: 2, theme: 'caribbean', pack: true }),
  boatPlanter: decor('boatPlanter', 'Boat Planter', 380, 2, 'An old boat full of flowers', { appeal: 9, radius: 2, theme: 'caribbean', pack: true }),
  treasureChest: decor('treasureChest', 'Treasure Chest', 340, 2, 'Gold spilling out', { appeal: 8, radius: 2, theme: 'pirate', pack: true }),
  cannon: decor('cannon', 'Old Cannon', 420, 2, 'Aimed at the horizon', { appeal: 9, radius: 2, theme: 'pirate', pack: true }),
  pirateMast: decor('pirateMast', 'Pirate Mast', 950, 3, 'A crow’s nest and a black flag', { appeal: 17, radius: 3, theme: 'pirate', pack: true }),
  stoneLantern: decor('stoneLantern', 'Stone Lantern', 220, 2, 'A soft glow at night', { appeal: 7, radius: 2, theme: 'zen', pack: true }),
  bambooFountain: decor('bambooFountain', 'Bamboo Fountain', 380, 2, 'Tock … tock … tock', { appeal: 9, radius: 2, theme: 'zen', pack: true }),
  bonsai: decor('bonsai', 'Bonsai', 300, 2, 'A hundred years in one pot', { appeal: 8, radius: 2, theme: 'zen', pack: true }),
  moonGate: decor('moonGate', 'Moon Gate', 980, 3, 'A round door in a stone wall', { appeal: 17, radius: 3, theme: 'zen', pack: true }),
  fountain: decor('fountain', 'Fountain', 850, 3, 'Three tiers of water', { appeal: 16, radius: 3, theme: 'classic', pack: true }),
  marbleStatue: decor('marbleStatue', 'Marble Statue', 620, 3, 'Elegant from every side', { appeal: 13, radius: 3, theme: 'classic', pack: true }),
  clockTower: decor('clockTower', 'Street Clock', 480, 2, 'Always on island time', { appeal: 10, radius: 2, theme: 'classic', pack: true }),
  roseUrn: decor('roseUrn', 'Rose Urn', 200, 2, 'Roses in white stone', { appeal: 6, radius: 2, theme: 'classic', pack: true }),
};

/** GDD: "Restaurant (themed: Italian, Seafood, Asian)", moved to tier 2 in Pass 1. */
function restaurant(kind: BuildingKind, name: string): BuildingDef {
  return {
    kind,
    name,
    family: 'food',
    w: 3,
    h: 3,
    cost: 7000,
    upkeep: 90,
    blurb: 'Premium meals',
    quality: 3,
    unlock: 2,
    noisy: true,
  };
}

export const BUILDING_KINDS = Object.keys(BUILDINGS) as BuildingKind[];

export const PATH_COST = 10;

// ---------- floors (Pass 1) ----------

/** Rooms per floor of a room building (GDD "Basic Rooms (2 per floor)"). */
export const ROOMS_PER_FLOOR = 2;
/** An extra floor costs this share of the building's price. */
export const FLOOR_COST_SHARE = 0.6;
/** Floors allowed before research, and after Tall Buildings (GDD: 3 early on, 6 after research). */
export const MAX_FLOORS_EARLY = 3;
export const MAX_FLOORS_RESEARCHED = 6;
/** Above this many floors, guests need an Elevator (GDD). */
export const ELEVATOR_ABOVE = 3;
export const ELEVATOR_COST = 2000;

export function floorCost(kind: BuildingKind): number {
  return Math.round((BUILDINGS[kind].cost * FLOOR_COST_SHARE) / 50) * 50;
}

/** Demolishing refunds this share of the build cost (GDD: 50%). */
export const DEMOLISH_REFUND = 0.5;

export const START_MONEY = 13000;

export type Rotation = 0 | 1 | 2 | 3;

/** Footprint after rotation: odd rotations swap width and height. */
export function footprint(kind: BuildingKind, rot: Rotation): { w: number; h: number } {
  const d = BUILDINGS[kind];
  return rot % 2 === 0 ? { w: d.w, h: d.h } : { w: d.h, h: d.w };
}
