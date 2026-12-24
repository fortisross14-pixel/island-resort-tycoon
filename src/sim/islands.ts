import type { Layout, Plot, Tile } from './world';
import type { Landmark } from './activities';

/**
 * Hand-authored islands (Pass 4). Each map is three layers of text, one character per tile:
 *
 *  - terrain: `~` deep sea, `-` shallow sea, `*` reef, `o` lagoon (inland water),
 *             `s` sand, `g` grass, `j` jungle, `k` rock
 *  - heights: `.` or `0`–`3` for land (water is always 0)
 *  - plots:   `.` not for sale (sea), otherwise a letter per plot of land you can own
 *
 * The dock is a sand tile on the south coast with water below it, where the pier runs out
 * to the ferry. Edit the text to reshape an island; `tests/islands.test.ts` checks the rules.
 */
export interface IslandDef {
  id: string;
  name: string;
  blurb: string;
  /** Tiny, small, medium or large: shown on the map and used to pick ferry sizes later. */
  scale: 'tiny' | 'small' | 'medium' | 'large';
  /**
   * Pass 6: the text map is a sketch drawn at 1/`upscale` of the island's real size. Each
   * character becomes upscale × upscale tiles, and coasts, hills and plot borders are
   * roughened with smooth noise so the island doesn't look blocky. Default 1 (as drawn).
   */
  upscale?: number;
  dock: Tile;
  /** Plot letters you own at the start. */
  start: string[];
  /** Places worth a hike or a boat trip (Pass 4 step 3). */
  landmarks: Landmark[];
  terrain: string[];
  heights: string[];
  plots: string[];
}

export type TerrainCode = '~' | '-' | '*' | 'o' | 's' | 'g' | 'j' | 'k';

export const ISLANDS: IslandDef[] = [
  {
    id: 'coconutKey',
    name: 'Coconut Key',
    blurb: 'A tiny island: the pier on the west shore, a sheltered cove beach to the south and a jungle hill.',
    scale: 'small',
    // Pass 6: twice the drawing, so the first mission has room to build.
    upscale: 3,
    dock: { x: 6, y: 14 },
    start: ['A'],
    landmarks: [
      { x: 10, y: 7, kind: 'viewpoint', name: 'Coconut Peak' },
      { x: 8, y: 6, kind: 'ruins', name: 'Old Lookout' },
      { x: 19, y: 5, kind: 'turtles', name: 'Turtle Shallows' },
      { x: 21, y: 7, kind: 'coral', name: 'Coral Garden' },
      { x: 21, y: 17, kind: 'dolphins', name: 'Dolphin Point' },
    ],
  terrain: [
    '~~~~~~~~~~~~~~~~~~~~~~~~',
    '~~~~~~~~~~~~~~~~~~~~~~~~',
    '~~~~--------~~~~~~~~~~~~',
    '~~~~---------------~*~~~',
    '~~~---ssss--------*****~',
    '~~~---sjjjs--ssss-*****~',
    '~~~--sgjjjjssjjgs-*****~',
    '~~~---sjjgkkgjjggs*****~',
    '~~----sjjjjjjjgggs--*~~~',
    '~----sggjjjjgjjgggs---~~',
    '~---sggggjjjjjggggs----~',
    '~--sgggggggggggggggs---~',
    '~--sggggggggggggggggs--~',
    '~--ssgggggggggggggggs--~',
    '~----sssgsggggggssss---~',
    '~-------sssggsssssss---~',
    '~~~-----sssssssssss---~~',
    '~~~~~~---sssssss------~~',
    '~~~~~~----ssss-------~~~',
    '~~~~~~~-----------~~~~~~',
    '~~~~~~~~-------~~~~~~~~~',
    '~~~~~~~~~~~~~~~~~~~~~~~~',
    '~~~~~~~~~~~~~~~~~~~~~~~~',
    '~~~~~~~~~~~~~~~~~~~~~~~~',
  ],
  heights: [
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........11..............',
    '.......1112..11.........',
    '.......11222211.........',
    '.......11222211.........',
    '.......11122111.........',
    '........111111..........',
    '.........1111...........',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  plots: [
      '........................',
      '........................',
      '........................',
      '........................',
      '......BBBC..............',
      '......BBBCC..CCDD.......',
      '.....BBBBCCCCCCDD.......',
      '......BBBCCCCCCDDD......',
      '......BBBCCCCCCDDD......',
      '.....BBBBCCCCCCDDDD.....',
      '....BBBBBCCCCCCDDDD.....',
      '...AAAAAAAAAAAADDDDD....',
      '...AAAAAAAAAAAADDDDDD...',
      '...AAAAAAAAAAAADDDDDD...',
      '.....AAAAAAAAAADDDDD....',
      '........AAAAAAADDDDD....',
      '........AAAAAAADDDD.....',
      '.........AAAAAAD........',
      '..........AAAA..........',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
    ],

  },
  {
    id: 'twinPalms',
    name: 'Twin Palms',
    blurb: 'Two jungle hills around a calm inner lagoon, with a long beach in the south.',
    scale: 'medium',
    upscale: 3,
    dock: { x: 18, y: 29 },
    start: ['A'],
    landmarks: [
      { x: 9, y: 12, kind: 'waterfall', name: 'Twin Falls' },
      { x: 6, y: 16, kind: 'ruins', name: 'Stone Circle' },
      { x: 28, y: 10, kind: 'viewpoint', name: 'East Lookout' },
      { x: 16, y: 14, kind: 'mangroves', name: 'Lagoon Mangroves' },
      { x: 18, y: 2, kind: 'turtles', name: 'Turtle Reef' },
      { x: 33, y: 22, kind: 'coral', name: 'Coral Garden' },
      { x: 33, y: 27, kind: 'dolphins', name: 'Dolphin Bay' },
    ],
  terrain: [
    '~~~~~~~~~~~~~~~~****~~~~~~~~~~~~~~~~',
    '~~~~~~~~~~~~~~~******~~~~~~~~~~~~~~~',
    '~~~~~~~~~~~~~~~******~~~~~~~~~~~~~~~',
    '~~~~~~~~~~~~~~~******~~~~~~~~~~~~~~~',
    '~~~~~~~~~~~----******--~~------~~~~~',
    '~~~~~~~~~-------****-----------~~~~~',
    '~~~----------s----sss------ss---~~~~',
    '~~---------ssgssssgggs---ssjs---~~~~',
    '~~---ss----sjjggggggggsssgjjjs---~~~',
    '~~--sjjssssjjjgggssgggjjjjgjjs----~~',
    '~~--sjjjjjjjggjssoossggjjjjjjjs----~',
    '~~--sjjjjjggjjsoooooosjjjjjggjjs----',
    '~~--sjgjkkjjgjsoooooosjjjggjjggjs---',
    '~---sjjjgjjjjsoooooooosjjgggjgjggs--',
    '----sjjjjjjjjsoooooooosjjgjgjjjjgs--',
    '---sjjggjjjjjjsoooooosgjjgjjjjjggs--',
    '--sggjjgjjgjjgsoooooosgggjggjjgggs--',
    '--sgggggjjgggggssoossgggggggggggs---',
    '-sgggggggggggggggssggggggggggggs----',
    '--sggggggggggggggggggggggggggggs---~',
    '---ssssggggggggggggggggggggggggs**~~',
    '-------sgggggggggggggggggggggggs***~',
    '~------sgggggggggggggggggggggggs***~',
    '~~---ssggggggggggggggggggggggggs**~~',
    '~~--sggggggggggggggggggggggssggs--~~',
    '~~--sssssgsssgggggggggggsss--sss--~~',
    '~~-----sssssssgggggsssssssss------~~',
    '~~-----ssss-sssgggssssssssss------~~',
    '~~~~~--sss--ssssssssssssssss--~~~~~~',
    '~~~~~-------sssssss-----------~~~~~~',
    '~~~~~-------ssssss------------~~~~~~',
    '~~~~~~~~~~-----------~~~~~~~~~~~~~~~',
    '~~~~~~~~~~----------~~~~~~~~~~~~~~~~',
    '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
  ],
  heights: [
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '.........................1111.......',
    '.....11....11..........111111.......',
    '.....11222211..........1112211......',
    '.....122222211........111222211.....',
    '.....122332211........1122222211....',
    '.....12233221..........122222211....',
    '.....12222221..........112222111....',
    '.....11222211..........11122111.....',
    '.....11111111..........11111111.....',
    '.......1111..............1111.......',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
  ],
  plots: [
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '.............D....EEE......EE.......',
    '...........DDDDDDFFEEE...EEEE.......',
    '.....DD....DDDDDDFFEEEEEEEEEEE......',
    '....DDDDDDDDDDDDFFFFEEEEEEEEEE......',
    '....DDDDDDDDDDDDF..FEEEEEEEEEEE.....',
    '....DDDDDDDDDDD......EEEEEEEEEEE....',
    '....DDDDDDDDDDD......EEEEEEEEEEEE...',
    '....DDDDDDDDDD........EEEEEEEEEEEE..',
    '....DDDDDDDDDD........EEEEEEEEEEEE..',
    '...DDDDDDDDDDDF......FEEEEEEEEEEEE..',
    '..DDDDDDDDDDDFF......FFEEEEEEEEEEE..',
    '..DDDDDDDBBBBFFFF..FFFFCCCCEEEEEE...',
    '.BBBBBBBBBBBBBFFFFFFFFCCCCCCCCCC....',
    '..BBBBBBBBBBBBFFFFFFFFCCCCCCCCCC....',
    '...BBBBBBBBBBBBFFFFFFCCCCCCCCCCC....',
    '.......BBBBBBBBAAAAAACCCCCCCCCCC....',
    '.......BBBBBBBBAAAAAACCCCCCCCCCC....',
    '.....BBBBBBBBBAAAAAAAACCCCCCCCCC....',
    '....BBBBBBBBBBAAAAAAAACCCCCCCCCC....',
    '....BBBBBBBBBBAAAAAAAACCCCC..CCC....',
    '.......BBBBBBBAAAAAAAACCCCCC........',
    '.......BBBB.BBAAAAAAAACCCCCC........',
    '.......BBB..BAAAAAAAAAACCCCC........',
    '............BAAAAAA.................',
    '............BAAAAA..................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
    '....................................',
  ],
  },
  {
    id: 'farSands',
    name: 'Far Sands',
    blurb: 'A long island whose best beach is at the far end, a long walk from the dock.',
    scale: 'medium',
    upscale: 3,
    dock: { x: 11, y: 28 },
    start: ['A'],
    landmarks: [
      { x: 11, y: 18, kind: 'viewpoint', name: 'Sunset Hill' },
      { x: 22, y: 18, kind: 'ruins', name: 'Pirate Fort' },
      { x: 38, y: 14, kind: 'turtles', name: 'Turtle Point' },
      { x: 30, y: 31, kind: 'coral', name: 'Coral Garden' },
      { x: 1, y: 21, kind: 'dolphins', name: 'Dolphin Channel' },
    ],
    terrain: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~------***',
      '~~---------------~~~~~~~------------****',
      '~-----------------~~~~~~---------sss****',
      '~---sss---sssss-----------ssss--sssss***',
      '~--sgggsssjjjjjs----------ssssssssssss**',
      '~--sggjjjjgjjjjjsss--sssssssssssssssss**',
      '~--sgggjgjkkjjjjggjssjgjgjsssssssggssss-',
      '~--sggjjjjkkjgjjggjgjjgjggsgggssgggssss-',
      '---sggjjjjjgjjjggggjgjjjjjgggggggggssss-',
      '---sggggjjjjjjjggggjgjggjggggggggggssss-',
      '--sggggjjgjjjjjggggggjggggsggggggggssss-',
      '--sgggggggjjjgggggggggggggssgggggggssss-',
      '--sgggggggggggggggggggggggsssgggggssss--',
      '---sgggggggggggssggggggggsssssgggssss---',
      '----sgggggggggs--sggggggs--ssssggssss---',
      '~----sgggggggs----ssssss----ssssssss---~',
      '~~----sgggggs---------------sssssss----~',
      '~~~----ssggs-----------------ssssss---~~',
      '~~~~-----ss----~~~~~~~~~~~--**ssss---~~~',
      '~~~~~---------~~~~~~~~~~~~~-****-----~~~',
      '~~~~~~~------~~~~~~~~~~~~~~******---~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~****~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~****~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    heights: [
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '..........11111.........................',
      '.......11222211.........................',
      '.......11222211.........................',
      '.......11222211.........................',
      '.......11222211.........................',
      '.......11111111.........................',
      '........111111..........................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
    ],
    plots: [
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '.................................DDD....',
      '....BBB...BBBBB...........DDDD..DDDDD...',
      '...BBBBBBBBBBBBB..........DDDDDDDDDDDD..',
      '...BBBBBBBBBBBBBBCC..CCCCDDDDDDDDDDDDD..',
      '...BBBBBBBBBBBBBCCCCCCCCCCDDDDDDDDDDDDD.',
      '...BBBBBBBBBBBBBCCCCCCCCCCDDDDDDDDDDDDD.',
      '...AAAAAAABBBBBCCCCCCCCCCCCDDDDDDDDDDDD.',
      '...AAAAAAAAAAAACCCCCCCCCCCCCDDDDDDDDDDE.',
      '..AAAAAAAAAAAAACCCCCCCCCCCCCEEEEEEEEEEE.',
      '..AAAAAAAAAAAAACCCCCCCCCCCCEEEEEEEEEEEE.',
      '..AAAAAAAAAAAAACCCCCCCCCCCCEEEEEEEEEEE..',
      '...AAAAAAAAAAAAACCCCCCCCCCEEEEEEEEEEE...',
      '....AAAAAAAAAAA..CCCCCCCC..EEEEEEEEEE...',
      '.....AAAAAAAAA....CCCCCC....EEEEEEEE....',
      '......AAAAAAA...............EEEEEEE.....',
      '.......AAAAA.................EEEEEE.....',
      '.........AA...................EEEE......',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
      '........................................',
    ],
  },
  {
    id: 'oldHarbour',
    name: 'Old Harbour',
    blurb: 'A sheltered harbour, a jungle headland and an old resort that has seen better days.',
    scale: 'medium',
    upscale: 3,
    dock: { x: 21, y: 27 },
    start: ['A'],
    landmarks: [
      { x: 26, y: 10, kind: 'viewpoint', name: 'Lighthouse Rock' },
      { x: 8, y: 10, kind: 'ruins', name: 'Old Mission' },
      { x: 27, y: 12, kind: 'cave', name: 'Smugglers’ Cave' },
      { x: 3, y: 24, kind: 'coral', name: 'West Reef' },
      { x: 33, y: 26, kind: 'turtles', name: 'Turtle Cove' },
      { x: 19, y: 31, kind: 'dolphins', name: 'Harbour Mouth' },
    ],
    terrain: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~------~~~~~~~~~~~',
      '~~~~~-------~~~~~~---------~~~~~~~~~',
      '~~~~----------~~~----ss-----~~~~~~~~',
      '~~~----sss-----~~---sgjss-----~~~~~~',
      '~~~---sjggss-------sgjjjjs------~~~~',
      '~~---sjjjjjgs------sgjjjjjss----~~~~',
      '~~---sjjjgjggsss--sgjjjgjjjjss---~~~',
      '~---sgjggjjgggggssggjjjjjjgjjs----~~',
      '----sjjjgjjjggggggggjjjgjkkjjjs----~',
      '---sjggjgjjjggggggggjjjjjjjjjjjs----',
      '--sggjjjjjjgggggggggggjgggjjjgjgs---',
      '--sggggjjjgggggggggggjggjjjjjjjggs--',
      '--sggggggggggggggggggggjjjgjjjggggs-',
      '--sgggggggggggggggggggggjjjjggggggs-',
      '---sggggggggggggggggggggggggggggggs-',
      '----sgggggggggggggggggggggggggggggs-',
      '~----sgggggggggggggggggggggggggggs--',
      '~~---sggggggggggggggggggggggggggs---',
      '~~~--sgggggggggggggggggggggggggs----',
      '~~~---sgggggggggggggggggggggggs----~',
      '~****-ssggggggggggggggggggggss----~~',
      '~****-sssggggggggggggggggggggsss--~~',
      '~****---ssggggggggggggggggggssss***~',
      '~****----sssssssssssgggggsssss-****~',
      '~~~~~~----ssssssssssssssssss---****~',
      '~~~~~~~-------------sssss------****~',
      '~~~~~~~~----------------------~~~~~~',
      '~~~~~~~~~~~~~~~~~~---------~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    heights: [
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '........................1...........',
      '......................1111..........',
      '......................111111........',
      '.....................11122221.......',
      '.....................111222211......',
      '.....................1112222111.....',
      '.....................1112222111.....',
      '......................11111111......',
      '......................11111111......',
      '........................1111........',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
    ],
    plots: [
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '.....................CC.............',
      '.......BBB..........CCCCC...........',
      '......BBBBBB.......CCCCCCC..........',
      '.....BBBBBBBB......CCCCCCCCC........',
      '.....BBBBBBBBBBB..CCCCCCCCCCCC......',
      '....BBBBBBBBBBBBBCCCCCCCCCCCCC......',
      '....BBBBBBBBBBBBBCCCCCCCCCCCCCC.....',
      '...BBBBBBBBBBBBBBCCCCCCCCCCCCCCC....',
      '..BBBBBBBBBBBBBBBBCCCCCCCCCCCCCCC...',
      '..BBBBBBBBBBBBBBBBCCCCCCCCCCCCCCCC..',
      '..BBBBBBBBBBBBBBAAACCCCCCCCCCCCCCEE.',
      '..BBBBBBBBBBBBBAAAAACCCCCCCCCCEEEEE.',
      '...DDBBBBBBBBBAAAAAAACCCCCCEEEEEEEE.',
      '....DDDDBBBBBAAAAAAAAACCEEEEEEEEEEE.',
      '.....DDDDDDBAAAAAAAAAAAEEEEEEEEEEE..',
      '.....DDDDDDDAAAAAAAAAAAEEEEEEEEEE...',
      '.....DDDDDDDAAAAAAAAAAAEEEEEEEEE....',
      '......DDDDDDAAAAAAAAAAEEEEEEEEE.....',
      '......DDDDDDDAAAAAAAAAEEEEEEEE......',
      '......DDDDDDDAAAAAAAAAEEEEEEEEEE....',
      '........DDDDDAAAAAAAAAEEEEEEEEEE....',
      '.........DDDDAAAAAAAAAEEEEEEEE......',
      '..........DDDAAAAAAAAAEEEEEE........',
      '....................AAEEE...........',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
      '....................................',
    ],
  },
  {
    id: 'hanaleiBay',
    name: 'Hanalei Bay',
    blurb: 'A horseshoe of green mountains round a quiet bay. The ferry lands on the beach in the middle.',
    scale: 'medium',
    upscale: 3,
    dock: { x: 18, y: 21 },
    start: ['A'],
    landmarks: [
      { x: 12, y: 10, kind: 'waterfall', name: 'Rainbow Falls' },
      { x: 26, y: 10, kind: 'viewpoint', name: 'Mist Peak' },
      { x: 30, y: 21, kind: 'cave', name: 'Sea Cave' },
      { x: 6, y: 18, kind: 'ruins', name: 'Stone Temple' },
      { x: 14, y: 27, kind: 'turtles', name: 'Turtle Beach' },
      { x: 7, y: 31, kind: 'coral', name: 'West Reef' },
      { x: 19, y: 30, kind: 'dolphins', name: 'Bay Mouth' },
    ],
    terrain: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~----~~~~~~~~---~~~~~~~~~~~~~~~~',
      '~~~~~~-------------------~~~~~~~~~~~~~',
      '~~~~~------------------------~~*~~~~~~',
      '~~~~------sssssssssssss-------***~~~~~',
      '~~~~~----ssggggssssssgsssss--*****~~~~',
      '~~~~----ssggjjjjjjggggggggsss-***~~~~~',
      '~~***--ssggjjjjjjjggggggggggss-*-~~~~~',
      '~~***-ssjjjjjjjjjjggggggggjggss---~~~~',
      '~~***ssjjjjjjkjjjjggggggggjjggs----~~~',
      '~---ssggjjjjkkjjjjjggggggjjjjgss---~~~',
      '~---sggjjjjkkkjjjjjgjjjjjkjjjggss---~~',
      '~--sssjjjjkkkjjjjjjggjjjjjjjjjggs---~~',
      '~--sssjjjjjjjjjjjjgggjjjjjjjjjjgss--~~',
      '~--ssjjjjjjjjjjjjjggggjjjjjjjjjggs--~~',
      '~--sssjjggggggggggggggjjjjjjjjgggs---~',
      '~--sssgggggggggggggggggjjjjjgggggs---~',
      '~---sssggggggggggggggggjjjjjgggggss--~',
      '~---sssggggggggggggggggjjjjjggjgggs--~',
      '~~---sssggggggggggggggggggggjjjjjss--~',
      '~~---sssgggggsssggggggggsggjjjjjjss--~',
      '~~~---sggggsssssssssssssgssjjjjjjss--~',
      '~~~---sggggssss--------ssssjjjjjsss---',
      '~~~~--ssgsgss------------ssgjjsssss---',
      '~~~~---ssssss------------sssssssss----',
      '~~~~----sssss--~--~~-----sssssss------',
      '~~~-~----ssss--~~~~~~~---sgss---------',
      '~~~~-~----sss--~~~~~~~---sss---------~',
      '~~~~~~~----ss--~~~~~~~~--ss----~~--~~~',
      '~~~~~~~*----s---~~~~~~~--s----~~~~~~~~',
      '~~~~~~***-------~~~~~~~------~~~~~~~~~',
      '~~~~~*****------~~~~~~~-----~~~~~~~~~~',
      '~~~~~~***-------~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~*~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    heights: [
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '............111111....................',
      '...........11222111.11111.............',
      '..........112222111.1112111...........',
      '.........1122322111.11222211..........',
      '........11223322211.112222211.........',
      '.......112233322111.111223221.........',
      '......1122333222111..112222211........',
      '......112222222111...1112222211.......',
      '.....1112222111111....111111111.......',
      '......1111111...........111111........',
      '......1111111...........1111..........',
      '........1111..........................',
      '..............................1.......',
      '............................11111.....',
      '...........................111111.....',
      '...........................111211.....',
      '...........................11111......',
      '............................11........',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
    ],
    plots: [
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '..........DDDDDEEEEEEEE...............',
      '.........DDDDDDEEEEEEEEEFFF...........',
      '........DDDDDDDEEEEEEEEEFFFFF.........',
      '.......DDDDDDDDEEEEEEEEEFFFFFF........',
      '......DDDDDDDDDDEEEEEEEEFFFFFFF.......',
      '.....DDDDDDDDDDDEEEEEEEEFFFFFFF.......',
      '....DDDDDDDDDDDDEEEEEEEEFFFFFFFF......',
      '....DDDDDDDDDDDDEEEEEEEECCCCFFFFF.....',
      '...BBBBBBBBBBBBAAAAEEEECCCCCCCCCC.....',
      '...BBBBBBBBBBBBAAAAAAACCCCCCCCCCCC....',
      '...BBBBBBBBBBBBAAAAAAACCCCCCCCCCCC....',
      '...BBBBBBBBBBBBAAAAAAACCCCCCCCCCCC....',
      '...BBBBBBBBBBBBAAAAAAACCCCCCCCCCCC....',
      '....BBBBBBBBBBAAAAAAAAACCCCCCCCCCCC...',
      '....BBBBBBBBBAAAAAAAAAAACCCCCCCCCCC...',
      '.....BBBBBBBBAAAAAAAAAAACCCCCCCCCCC...',
      '.....GGGGBBBBAAAAAAAAAAACCCCCHHHHHH...',
      '......GGGGBBBAAAAAAAAAAACCCCHHHHHHH...',
      '......GGGGGGGGA........AHHHHHHHHHHH...',
      '......GGGGGGG............HHHHHHHHHH...',
      '.......GGGGGG............HHHHHHHHH....',
      '........GGGGG............HHHHHHH......',
      '.........GGGG............HHHH.........',
      '..........GGG............HHH..........',
      '...........GG............HH...........',
      '............G............H............',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
      '......................................',
    ],
  },
  {
    id: 'maunaAhi',
    name: 'Mauna Ahi',
    blurb: 'A sleeping volcano fills the middle of this big island. The flat land lies all round its foot.',
    scale: 'large',
    upscale: 3,
    dock: { x: 20, y: 33 },
    start: ['A'],
    landmarks: [
      { x: 21, y: 12, kind: 'viewpoint', name: 'Crater Rim' },
      { x: 16, y: 18, kind: 'cave', name: 'Lava Tube' },
      { x: 27, y: 13, kind: 'waterfall', name: 'Steaming Falls' },
      { x: 9, y: 24, kind: 'ruins', name: 'Fire Temple' },
      { x: 3, y: 24, kind: 'turtles', name: 'Turtle Cove' },
      { x: 38, y: 12, kind: 'coral', name: 'Fire Reef' },
      { x: 33, y: 37, kind: 'dolphins', name: 'South Point' },
    ],
    terrain: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~----~~~~---~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~------------------~~~~~~~~~~~~~~~~',
      '~~~~~~~~--------------------~~~~~~~~~~~~~~',
      '~~~~~~~~-----sssss--------------~~~~~~~~~~',
      '~~~~~~~~---sssgggsssssssss--------~~~~~~~~',
      '~~~~~~~~---sssgggggggsssssssss-----~~~~~~~',
      '~~~~~~~---sssgggjjjjjjjjsssggsss----~~~~~~',
      '~~~~~~----sssggjjjjjjjjjjjjggggss----~~~~~',
      '~~~~~----sssggjjjjjkkkkkkjjjggggss---~*~~~',
      '~~~~----ssssggjjjjkkkkkjjjjjjggggss--***~~',
      '~~~----ssgggggjjjjkkkkkkjjjjjjggggs-*****~',
      '~~----ssgggggjjjjjkkkkkkkjjjjjggggss-***~~',
      '~~---ssggggggjjjjjkkkkkkkjjjjjgggggs--*~~~',
      '~---ssgggggggjjjjjkkkkkkkjjjjjggggsss---~~',
      '----sssggggggjjjjjkkkkkkkjjjjjggggsss---~~',
      '---sssgggggggjjjjjkkkkkkkjjjjggggggsss--~~',
      '---sssgjjggggjjjjjjkkkkkjjjjjggggggsss----',
      '---ssggjjjggggjjjjjjjjjjjjjjjgggggggss----',
      '---ssggjjjggggjjjjjjjjjjjjjjggggggggsss---',
      '---sssgggggggggjjjjjjjjjjjjggggggggggss---',
      '---ssssgggggggggjjjjjjjjjjgggggggggggs----',
      '~-**sssggggggggggggjjjjggggggggggggggs----',
      '~-***sssgggggggggggggggggggggggggggggs----',
      '~~***sssgggggggggggggggggggggggggggggs--~~',
      '~~~---ssgggggggggggggggggggggggggggggs--~~',
      '~~~---ssggggggggggggggggggggggggggssss--~~',
      '~~~~---ssgggggggggggggggggggggsssssss----~',
      '~~~~----sgggggggggggggggggggggssssss-----~',
      '~~~-----sssggggggggggggggggggsss---------~',
      '~~~~------sssgggsgggggggggggss----------~~',
      '~~~~~-------ssssgssssssggggss-----~~~--~~~',
      '~~~~~----------sssssssssssss----~~~~~~~~~~',
      '~~~~~~~-----------------s------~~*~~~~~~~~',
      '~~~~~~~~~--~~-----------------~~***~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~---------*****~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~***~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~*~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    heights: [
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '................11111111..................',
      '...............111111111111...............',
      '..............11112222222111..............',
      '..............111222222222111.............',
      '..............1122233333222111............',
      '.............11122333333322111............',
      '.............11122333333322211............',
      '.............11222333333322211............',
      '.............11122333333322111............',
      '.............1112233333332211.............',
      '.............1112223333322211.............',
      '..............111222222222111.............',
      '..............11112222222111..............',
      '...............111111211111...............',
      '................1111111111................',
      '...................1111...................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
    ],
    plots: [
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '.............FFFFF........................',
      '...........FFFFFFFFFHHGGGG................',
      '...........FFFFFFFFFHHGGGGGGGG............',
      '..........FFFFFFFFFFHHGGGGGGGGGG..........',
      '..........FFFFFFFFFFHHGGGGGGGGGGG.........',
      '.........FFFFFFFFFFHHHHGGGGGGGGGGG........',
      '........FFFFFFFFFFHHHHHHGGGGGGGGGGG.......',
      '.......DFFFFFFFFFHHHHHHHHGGGGGGGGGE.......',
      '......DDDFFFFFFFHHHHHHHHHHGGGGGGGEEE......',
      '.....DDDDDFFFFFHHHHHHHHHHHHGGGGGEEEE......',
      '....DDDDDDDFFFHHHHHHHHHHHHHHGGGEEEEEE.....',
      '....DDDDDDDDFFHHHHHHHHHHHHHHGGEEEEEEE.....',
      '...DDDDDDDDDDDDHHHHHHHHHHHHHEEEEEEEEEE....',
      '...DDDDDDDDDDDDDHHHHHHHHHHHEEEEEEEEEEE....',
      '...DDDDDDDDDDDDDHHHHHHHHHHHEEEEEEEEEEE....',
      '...DDDDDDDDDDDDIIIIIIIIIIIIEEEEEEEEEEEE...',
      '...DDDDDDDBBBBBIIIIIIIIIIIIICCCCEEEEEEE...',
      '...DDDDDDBBBBBBIIIIIIIIIIIIICCCCCEEEEE....',
      '....DDDDBBBBBBBIIIIIIIIIIIIICCCCCCEEEE....',
      '.....DDBBBBBBBBIIIIIIIIIIIIICCCCCCCEEE....',
      '.....BBBBBBBBBBBIIIIIIIIIIICCCCCCCCCCC....',
      '......BBBBBBBBBBBIIIIIIIIICCCCCCCCCCCC....',
      '......BBBBBBBBBBBAAAAIIIICCCCCCCCCCCCC....',
      '.......BBBBBBBBBAAAAAAAAAACCCCCCCCCCC.....',
      '........BBBBBBBAAAAAAAAAAAACCCCCCCCC......',
      '........BBBBBBAAAAAAAAAAAAAACCCC..........',
      '..........BBBBAAAAAAAAAAAAAACC............',
      '............BBAAAAAAAAAAAAAAC.............',
      '...............AAAAAAAAAAAAA..............',
      '........................A.................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
      '..........................................',
    ],
  },
];

export function islandDef(id: string): IslandDef {
  const d = ISLANDS.find((i) => i.id === id);
  if (!d) throw new Error(`Unknown island ${id}`);
  return d;
}

const PLOT_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** An island's map at its real size (after upscaling): one string per row for each layer. */
export interface IslandMap {
  size: number;
  terrain: string[];
  heights: string[];
  plots: string[];
  dock: Tile;
  landmarks: Landmark[];
  /** How many tiles each character of the text map became. */
  upscale: number;
}

const mapCache = new Map<string, IslandMap>();

/** Smooth value noise in [-1, 1] (deterministic: the island is the same every game). */
function noise(x: number, y: number, seed: number): number {
  const h = (ix: number, iy: number) => {
    let n = Math.imul(ix * 374761393 + iy * 668265263 + seed * 2147483647, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1103515245);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  };
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = h(xi, yi);
  const b = h(xi + 1, yi);
  const c = h(xi, yi + 1);
  const d = h(xi + 1, yi + 1);
  return (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy) * 2 - 1;
}

const isLandCode = (c: string) => 'sgjk'.includes(c);
const isWaterCode = (c: string) => !isLandCode(c);

/**
 * The island at its real size. With `upscale` k, each text tile becomes k×k tiles; the map is
 * sampled through a smooth warp (about half a sketch tile), so coasts and hill edges wander
 * naturally (plot borders stay straight). Around the dock and each landmark the warp fades out, so those
 * keep exactly the ground they were drawn on.
 */
export function islandMap(id: string, sketch = false): IslandMap {
  const cached = mapCache.get(sketch ? `${id}:sketch` : id);
  if (cached) return cached;
  const d = islandDef(id);
  const k = sketch ? 1 : (d.upscale ?? 1);
  const n = d.terrain.length;
  if (k === 1) {
    const m: IslandMap = { size: n, terrain: d.terrain, heights: d.heights, plots: d.plots, dock: { ...d.dock }, landmarks: d.landmarks.map((l) => ({ ...l })), upscale: 1 };
    mapCache.set(sketch ? `${id}:sketch` : id, m);
    return m;
  }
  const size = n * k;
  const centre = (t: Tile) => ({ x: t.x * k + Math.floor(k / 2), y: t.y * k + Math.floor(k / 2) });
  // The dock sits on the bottom row of its block, so the water below it stays water.
  const dock = { x: d.dock.x * k + Math.floor(k / 2), y: d.dock.y * k + k - 1 };
  const landmarks = d.landmarks.map((l) => ({ ...l, ...centre(l) }));
  const anchors = [dock, ...landmarks];
  const amp = 0.55; // in sketch tiles
  const terrain: string[] = [];
  const heights: string[] = [];
  const plots: string[] = [];
  for (let y = 0; y < size; y++) {
    let tr = '';
    let hr = '';
    let pr = '';
    for (let x = 0; x < size; x++) {
      // Fade the warp near the dock and landmarks.
      let fade = 1;
      for (const a of anchors) fade = Math.min(fade, Math.max(0, (Math.hypot(x - a.x, y - a.y) - 2) / 4));
      const u = (x + 0.5) / k + amp * fade * noise(x / 3.2, y / 3.2, 1);
      const v = (y + 0.5) / k + amp * fade * noise(x / 3.2, y / 3.2, 2);
      const sx = Math.max(0, Math.min(n - 1, Math.floor(u)));
      const sy = Math.max(0, Math.min(n - 1, Math.floor(v)));
      const t = d.terrain[sy][sx];
      tr += t;
      hr += d.heights[sy][sx];
      // Plot borders stay on the sketch's grid (surveyed lots); land the warp pushed past a
      // border takes the plot of the sketch tile it came from.
      const px = Math.min(n - 1, Math.floor(x / k));
      const py = Math.min(n - 1, Math.floor(y / k));
      const straight = d.plots[py][px];
      pr += !isLandCode(t) ? '.' : straight !== '.' ? straight : d.plots[sy][sx];
    }
    terrain.push(tr);
    heights.push(hr);
    plots.push(pr);
  }
  // Tidy up: no lone land or water tiles left by the warp, and every raised tile is land.
  const t2 = terrain.map((r) => [...r]);
  const h2 = heights.map((r) => [...r]);
  const p2 = plots.map((r) => [...r]);
  for (let y = 1; y < size - 1; y++)
    for (let x = 1; x < size - 1; x++) {
      const near = [t2[y - 1][x], t2[y + 1][x], t2[y][x - 1], t2[y][x + 1]];
      const landN = near.filter(isLandCode).length;
      if (isLandCode(t2[y][x]) && landN === 0) {
        t2[y][x] = near[0];
        h2[y][x] = '.';
        p2[y][x] = '.';
      } else if (isWaterCode(t2[y][x]) && landN === 4 && t2[y][x] !== 'o') {
        t2[y][x] = 's';
        h2[y][x] = '.';
        p2[y][x] = p2[y - 1][x] !== '.' ? p2[y - 1][x] : p2[y][x - 1];
      }
    }
  const m: IslandMap = {
    size,
    terrain: t2.map((r) => r.join('')),
    heights: h2.map((r) => r.join('')),
    plots: p2.map((r) => r.join('')),
    dock,
    landmarks,
    upscale: k,
  };
  mapCache.set(id, m);
  return m;
}

/**
 * Turn an island's text layers into the World's layout. `sketch`: the text map as drawn, without
 * upscaling (tests that place things on exact tiles of the drawing use it).
 */
export function islandLayout(id: string, sketch = false): Layout {
  const d = islandDef(id);
  const map = islandMap(id, sketch);
  const size = map.size;
  const letters = [...new Set(map.plots.join('').replace(/\./g, ''))].sort();
  const plots: Plot[] = letters.map((ch) => {
    let x0 = size;
    let y0 = size;
    let x1 = -1;
    let y1 = -1;
    map.plots.forEach((row, y) =>
      [...row].forEach((c, x) => {
        if (c !== ch) return;
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }),
    );
    return { id: PLOT_LETTERS.indexOf(ch), x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, owned: d.start.includes(ch), buyable: !d.start.includes(ch) };
  });
  return {
    id: d.id,
    name: d.name,
    size,
    dock: { ...map.dock },
    plots,
    terrain: map.terrain.join(''),
    heights: map.heights.join('').replace(/\./g, '0'),
    plotMap: map.plots.join(''),
    landmarks: map.landmarks.map((l) => ({ ...l })),
    upscale: map.upscale,
    sketchDock: { ...d.dock },
  };
}
