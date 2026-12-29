import { describe } from 'vitest';
import { winnable } from './medals';

describe('every gold in Hawaii can be won', () => {
  for (const id of ['aloha', 'festival', 'retreat', 'oneRoof', 'stormWatch', 'crown']) winnable(id, true, ['gold']);
});
