import { BUILDINGS, BUILDING_KINDS, type BuildingKind } from './buildings';

/**
 * Research (Pass 1; trees since Pass 10). Six trees: Rooms, Food, Decor, Nature, Fun and
 * Resort. A topic opens when the ones it grows from (`needs`, now and then from another tree)
 * are done; premium and luxury topics also need a star rating, so luxury can't be rushed
 * before the service is good.
 */

export type Branch = 'rooms' | 'food' | 'decor' | 'nature' | 'fun' | 'resort';

export const BRANCHES: Record<Branch, string> = {
  rooms: 'Rooms',
  food: 'Food',
  decor: 'Decor',
  nature: 'Nature',
  fun: 'Fun',
  resort: 'Resort',
};
export const BRANCH_LIST = Object.keys(BRANCHES) as Branch[];

export interface ResearchNode {
  id: string;
  name: string;
  branch: Branch;
  cost: number;
  unlocks: BuildingKind[];
  /** Topics that must be researched first. */
  needs?: string[];
  /** Star rating needed before it can be researched. */
  minStars?: number;
  blurb: string;
}

export const NODES: ResearchNode[] = [
  // Rooms: better rooms, and what goes in the Main Building's.
  { id: 'standardRooms', name: 'Standard Rooms', branch: 'rooms', cost: 18, unlocks: ['standardRooms'], blurb: 'Mid-class rooms couples expect' },
  { id: 'gardenBungalows', name: 'Garden Bungalows', branch: 'rooms', cost: 60, unlocks: ['gardenBungalows'], needs: ['standardRooms'], minStars: 3, blurb: 'Premium rooms in the green' },
  { id: 'suites', name: 'Suites', branch: 'rooms', cost: 90, unlocks: ['suites'], needs: ['gardenBungalows'], minStars: 4, blurb: 'Luxury rooms VIPs expect' },
  { id: 'waterVillas', name: 'Water Villas', branch: 'rooms', cost: 140, unlocks: ['waterVillas'], needs: ['suites'], minStars: 4.5, blurb: 'The finest rooms, over the sea' },
  { id: 'tallBuildings', name: 'Tall Buildings', branch: 'rooms', cost: 40, unlocks: [], needs: ['standardRooms'], blurb: 'Room buildings up to 6 floors' },
  { id: 'rooftops', name: 'Rooftop Pools', branch: 'rooms', cost: 35, unlocks: [], needs: ['tallBuildings', 'pool'], blurb: 'A pool on top of your rooms' },
  { id: 'ensuite', name: 'Bathrooms', branch: 'rooms', cost: 14, unlocks: [], blurb: 'Main Building: a bathroom in the room' },
  { id: 'jacuzzis', name: 'Jacuzzis', branch: 'rooms', cost: 45, unlocks: [], needs: ['ensuite'], blurb: 'Main Building: for Superior rooms and Suites' },
  { id: 'betterBeds', name: 'Soundproof Rooms', branch: 'rooms', cost: 16, unlocks: [], blurb: 'Clashing neighbours no longer mind' },
  { id: 'roomComforts', name: 'Room Comforts', branch: 'rooms', cost: 26, unlocks: [], needs: ['betterBeds'], blurb: 'Main Building: sofas, TVs, pianos, Lounge' },
  { id: 'minibars', name: 'Minibars', branch: 'rooms', cost: 24, unlocks: [], needs: ['roomComforts'], blurb: 'Main Building: a cold drink in the room' },
  // Food and drinks.
  { id: 'suppliers', name: 'Bulk Suppliers', branch: 'food', cost: 16, unlocks: [], blurb: 'Supplies cost a quarter less' },
  { id: 'restaurants', name: 'Themed Restaurants', branch: 'food', cost: 60, unlocks: ['italianRestaurant', 'seafoodRestaurant', 'asianRestaurant'], needs: ['suppliers'], minStars: 3, blurb: 'Italian, Seafood and Asian' },
  { id: 'fineDining', name: 'Fine Dining', branch: 'food', cost: 90, unlocks: ['fineDining'], needs: ['restaurants'], minStars: 4, blurb: 'Luxury meals' },
  { id: 'chefSchool', name: 'Chef School', branch: 'food', cost: 60, unlocks: [], needs: ['restaurants'], blurb: 'Meals please more and sell for a quarter more' },
  { id: 'beachBar', name: 'Beach Bar', branch: 'food', cost: 15, unlocks: ['beachBar'], blurb: 'Drinks on the shore' },
  { id: 'lobbyBar', name: 'Lobby Bar', branch: 'food', cost: 22, unlocks: [], needs: ['beachBar'], blurb: 'Main Building: a bar inside' },
  { id: 'beachClub', name: 'Beach Club', branch: 'food', cost: 50, unlocks: ['beachClub'], needs: ['beachBar'], blurb: 'Daybeds and drinks on the sand' },
  { id: 'happyHour', name: 'Happy Hour', branch: 'food', cost: 30, unlocks: [], needs: ['beachBar'], blurb: 'Bars fill up after 17:00' },
  { id: 'nightclub', name: 'Nightclub', branch: 'food', cost: 100, unlocks: ['nightclub'], needs: ['happyHour'], minStars: 3, blurb: 'Party groups love it; neighbours don’t' },
  // Decoration packs.
  { id: 'beachStyle', name: 'Beach Life', branch: 'decor', cost: 10, unlocks: ['sandcastle', 'lifeRing'], blurb: 'Sandcastles and life rings' },
  { id: 'luauNight', name: 'Luau Night', branch: 'decor', cost: 12, unlocks: ['firePit', 'leiStand'], blurb: 'Fire pit and lei stand' },
  { id: 'carnival', name: 'Carnival', branch: 'decor', cost: 12, unlocks: ['steelDrums', 'boatPlanter'], blurb: 'Steel drums and flower boats' },
  { id: 'pirateCove', name: 'Pirate Cove', branch: 'decor', cost: 22, unlocks: ['treasureChest', 'cannon', 'pirateMast'], needs: ['carnival'], blurb: 'Treasure, a cannon, a black flag' },
  { id: 'grandClassic', name: 'Grand Classic', branch: 'decor', cost: 18, unlocks: ['roseUrn', 'clockTower'], blurb: 'Rose urns and a street clock' },
  { id: 'fountains', name: 'Marble and Water', branch: 'decor', cost: 26, unlocks: ['fountain', 'marbleStatue'], needs: ['grandClassic'], blurb: 'A fountain and a statue' },
  { id: 'stylists', name: 'Stylists', branch: 'decor', cost: 40, unlocks: [], needs: ['fountains'], blurb: 'Themed areas look even better' },
  { id: 'zenGarden', name: 'Zen Garden', branch: 'decor', cost: 22, unlocks: ['stoneLantern', 'bonsai', 'bambooFountain'], needs: ['tropicalGarden'], blurb: 'Lanterns, bonsai and bamboo' },
  { id: 'moonGate', name: 'Moon Gate', branch: 'decor', cost: 24, unlocks: ['moonGate'], needs: ['zenGarden'], blurb: 'The showpiece of a Zen garden' },
  // Nature packages.
  { id: 'tropicalGarden', name: 'Tropical Garden', branch: 'nature', cost: 10, unlocks: ['fernCluster', 'flowerArch', 'topiary'], blurb: 'Ferns, topiary, a flower arch' },
  { id: 'waterFeatures', name: 'Water Features', branch: 'nature', cost: 24, unlocks: ['koiPond', 'rockFall'], needs: ['tropicalGarden'], blurb: 'A koi pond and a waterfall' },
  { id: 'wildlife', name: 'Wildlife', branch: 'nature', cost: 24, unlocks: ['flamingos', 'parrotPerch'], needs: ['tropicalGarden'], blurb: 'Flamingos and parrots' },
  { id: 'natureReserve', name: 'Nature Reserve', branch: 'nature', cost: 50, unlocks: [], needs: ['wildlife'], blurb: 'Sea views and jungle please twice as much' },
  { id: 'gardeners', name: 'Gardeners', branch: 'nature', cost: 22, unlocks: [], needs: ['tropicalGarden'], blurb: 'Decoration never wears out' },
  { id: 'solarPower', name: 'Solar Power', branch: 'nature', cost: 30, unlocks: [], blurb: 'Solar panels cut upkeep by a third' },
  { id: 'stormShutters', name: 'Storm Shutters', branch: 'nature', cost: 25, unlocks: [], needs: ['solarPower'], blurb: 'Storms do no damage' },
  { id: 'ecoResort', name: 'Eco Resort', branch: 'nature', cost: 100, unlocks: [], needs: ['stormShutters'], blurb: 'All upkeep a quarter less' },
  // Fun: things to do and buy.
  { id: 'pool', name: 'Pool', branch: 'fun', cost: 20, unlocks: ['pool'], blurb: 'Free fun and comfort' },
  { id: 'gym', name: 'Gym', branch: 'fun', cost: 45, unlocks: ['gym'], needs: ['pool'], blurb: 'Comfort and a little fun' },
  { id: 'spa', name: 'Spa', branch: 'fun', cost: 65, unlocks: ['spa'], needs: ['pool'], minStars: 3, blurb: 'Premium comfort and rest' },
  { id: 'kidsClub', name: 'Kids’ Club', branch: 'fun', cost: 45, unlocks: ['kidsClub'], needs: ['pool'], blurb: 'Keeps families happy' },
  { id: 'movieTheater', name: 'Movie Theater', branch: 'fun', cost: 70, unlocks: ['movieTheater'], needs: ['kidsClub'], blurb: 'Big crowds, rainy-day fun' },
  { id: 'giftShop', name: 'Gift Shop', branch: 'fun', cost: 12, unlocks: ['giftShop'], blurb: 'Souvenirs for every budget' },
  { id: 'boutique', name: 'Boutique', branch: 'fun', cost: 50, unlocks: ['boutique'], needs: ['giftShop'], minStars: 3, blurb: 'Premium shopping' },
  { id: 'watersports', name: 'Watersports', branch: 'fun', cost: 14, unlocks: ['kayakRental'], blurb: 'Kayak tours on calm water' },
  { id: 'diveShop', name: 'Dive Shop', branch: 'fun', cost: 55, unlocks: ['diveShop'], needs: ['watersports'], minStars: 3, blurb: 'Dive trips from the shore' },
  { id: 'marina', name: 'Marina', branch: 'fun', cost: 120, unlocks: ['marina'], needs: ['diveShop'], minStars: 4, blurb: 'Yacht trips' },
  // Running the resort.
  { id: 'frontDesk', name: 'Front Desk', branch: 'resort', cost: 15, unlocks: ['frontDesk'], blurb: 'Auto-assign and longer patience' },
  { id: 'golfCarts', name: 'Golf Carts', branch: 'resort', cost: 45, unlocks: [], needs: ['frontDesk'], blurb: 'No walk is too far for your guests' },
  { id: 'conferenceHall', name: 'Conference Hall', branch: 'resort', cost: 80, unlocks: ['conferenceHall'], needs: ['frontDesk'], minStars: 3, blurb: 'Brings business guests' },
  { id: 'helipad', name: 'Helipad', branch: 'resort', cost: 120, unlocks: ['helipad'], needs: ['conferenceHall'], minStars: 4, blurb: 'VIPs fly in' },
  { id: 'brochures', name: 'Travel Brochures', branch: 'resort', cost: 18, unlocks: [], blurb: 'Choose from 4 boats, not 3' },
  { id: 'loyalty', name: 'Loyalty Card', branch: 'resort', cost: 70, unlocks: [], needs: ['brochures', 'betterBeds'], blurb: 'Your ♥ favourites send 2 more parties a month' },
  { id: 'excursions', name: 'Excursions', branch: 'resort', cost: 20, unlocks: ['excursionPier'], blurb: 'Boat tours to the sea life' },
];

/** Points a Research Office adds each night. */
export const OFFICE_POINTS = 4;

export type NodeStatus =
  | { state: 'done' }
  | { state: 'available' }
  | { state: 'locked'; reason: string };

export interface ResearchState {
  points: number;
  done: string[];
}

export function nodeFor(kind: BuildingKind): ResearchNode | undefined {
  return NODES.find((n) => n.unlocks.includes(kind));
}

export class Research {
  points = 0;
  done = new Set<string>();

  status(node: ResearchNode, stars: number): NodeStatus {
    if (this.done.has(node.id)) return { state: 'done' };
    const first = (node.needs ?? []).filter((id) => !this.done.has(id));
    if (first.length) return { state: 'locked', reason: `Research ${first.map((id) => NODES.find((n) => n.id === id)!.name).join(' and ')} first` };
    if (node.minStars && stars < node.minStars) return { state: 'locked', reason: `Needs a ★${node.minStars} rating` };
    if (this.points < node.cost) return { state: 'locked', reason: `Needs ${node.cost} points` };
    return { state: 'available' };
  }

  research(id: string, stars: number): { ok: true } | { ok: false; reason: string } {
    const node = NODES.find((n) => n.id === id);
    if (!node) return { ok: false, reason: 'Unknown research' };
    const s = this.status(node, stars);
    if (s.state === 'done') return { ok: false, reason: 'Already researched' };
    if (s.state === 'locked') return { ok: false, reason: s.reason };
    this.points -= node.cost;
    this.done.add(node.id);
    return { ok: true };
  }

  /** True if a building can be built: it starts unlocked or its research is done. */
  isUnlocked(kind: BuildingKind): boolean {
    if (BUILDINGS[kind].unlock === 0) return true;
    const node = nodeFor(kind);
    return !!node && this.done.has(node.id);
  }

  /** Everything at once (sandbox, tests). */
  unlockAll(): void {
    for (const n of NODES) this.done.add(n.id);
  }

  snapshot(): ResearchState {
    return { points: this.points, done: [...this.done] };
  }

  restore(s: ResearchState): void {
    this.points = s.points;
    this.done = new Set(s.done);
  }
}

/** Buildings that research can unlock, for checks that every one has a node. */
export const RESEARCHABLE = BUILDING_KINDS.filter((k) => BUILDINGS[k].unlock > 0);
