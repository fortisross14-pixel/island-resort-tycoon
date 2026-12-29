import { NODES, type ResearchNode } from './research';

/**
 * Upgrades (Pass 20). Most research is yours everywhere, but these change how a resort works, so
 * you bring three to each new one. Every one asks for a different resort: spread out, by the
 * jungle, full of parties next to couples… Cheaper supplies, solar panels, storm shutters and
 * everything you can build aren't here: they never take a place.
 */
export const UPGRADE_SLOTS = 3;

/** What each asks you to do, in a line; the topic's own blurb says what it does. */
export const UPGRADES: ReadonlyArray<{ id: string; icon: string; tip: string }> = [
  { id: 'betterBeds', icon: '🔇', tip: 'Mix any guests' },
  { id: 'brochures', icon: '📰', tip: 'More say in who comes' },
  { id: 'loyalty', icon: '💌', tip: 'Save your hearts' },
  { id: 'happyHour', icon: '🍹', tip: 'Build bars' },
  { id: 'chefSchool', icon: '👩‍🍳', tip: 'Build restaurants' },
  { id: 'golfCarts', icon: '🛺', tip: 'Spread out' },
  { id: 'natureReserve', icon: '🦜', tip: 'Build by the sea and jungle' },
  { id: 'stylists', icon: '🎨', tip: 'Decorate in one style' },
  { id: 'gardeners', icon: '🌱', tip: 'Plant a lot' },
  { id: 'ecoResort', icon: '♻️', tip: 'Build big' },
];
const IDS = new Set(UPGRADES.map((u) => u.id));

export const isUpgrade = (id: string): boolean => IDS.has(id);

export const upgradeNode = (id: string): ResearchNode => NODES.find((n) => n.id === id)!;

/** A valid choice: known ones you have, no doubles, three at most. */
export function tidyPicks(picks: readonly string[], has: (id: string) => boolean): string[] {
  return [...new Set(picks)].filter((id) => isUpgrade(id) && has(id)).slice(0, UPGRADE_SLOTS);
}

/** What to suggest for the next resort: what you brought last time, then others while there's a place. */
export function suggestPicks(last: readonly string[], has: (id: string) => boolean): string[] {
  const mine = UPGRADES.map((u) => u.id).filter(has);
  // With three or fewer there's nothing to choose: they all come.
  return mine.length <= UPGRADE_SLOTS ? mine : tidyPicks(last, has);
}
