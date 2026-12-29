import { describe } from 'vitest';
import { winnable } from './medals';

describe('every gold in the Caribbean can be won', () => {
  for (const id of ['openForBusiness', 'islandKitchen', 'lagoonDays', 'familyCove', 'hideaway', 'grandHotel', 'longBeach', 'sunAndSea', 'newPaint', 'jewel']) winnable(id, true, ['gold']);
});
