import { describe } from 'vitest';
import { winnable } from './medals';

describe('bronze and silver can be won in the Caribbean without extra research', () => {
  for (const id of ['openForBusiness', 'islandKitchen', 'lagoonDays', 'familyCove', 'hideaway', 'grandHotel', 'longBeach', 'sunAndSea', 'newPaint', 'jewel']) winnable(id, false, ['bronze', 'silver']);
});
