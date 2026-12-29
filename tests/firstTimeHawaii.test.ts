import { describe } from 'vitest';
import { winnable } from './medals';

describe('bronze and silver can be won in Hawaii without extra research', () => {
  for (const id of ['aloha', 'festival', 'retreat', 'oneRoof', 'stormWatch', 'crown']) winnable(id, false, ['bronze', 'silver']);
});
