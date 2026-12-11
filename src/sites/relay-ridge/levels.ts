import { generate, hash, parse, scramble, solve, type Board, type GenOpts, type State } from './rules.ts'

// Each map is drawn solved. start is the turned-away layout the sheet opens with, and par is the fewest taps that win.
// Boards were picked from generated ones by their par and how few ways there are to win.
// scripts/solve-relay.ts checks every par again.
// Legend: . ground  ~ lake  # peak  > v < ^ transmitter  o B G receiver (orange, blue, green)
// / \ mirror  x X splitter  E S W N relay (facing)  b g filter  q quiet zone
interface Authored { name: string; tag?: string; note: string; rows: string[]; start?: number[]; par?: number }
interface Generated { name: string; tag?: string; note: string; gen: GenOpts; seed: number }
export type LevelDef = Authored | Generated

export const LEVELS: LevelDef[] = [
  {
    name: 'First light', tag: 'mirrors', note: 'Tap a mirror to flip it. Get the beam to the dish.',
    par: 3, start: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
    rows: [
      '......#.',
      '/.\\...\\#',
      '.o./...<',
      '........',
      '.\\/...\\.',
      '\\../.../',
    ],
  },
  {
    name: 'Switchback', note: 'Some mirrors are already right. Leave those alone.',
    par: 5, start: [1, 1, 1, 0, 1, 1, 1, 0, 1, 0, 0, 1, 0],
    rows: [
      '././..\\..',
      '...\\.\\./.',
      '....#....',
      '...o\\..#.',
      '..~.\\/\\.<',
      '....\\....',
      '.....././',
    ],
  },
  {
    name: 'Ridgeline', tag: 'peaks', note: 'Peaks stop the beam. Go around.',
    par: 6, start: [1, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 1, 0, 1],
    rows: [
      './\\.#...\\',
      '.#...#\\.#',
      '..#..#.##',
      'o./..\\/.<',
      '.../././.',
      '\\./......',
      '.#.\\../..',
    ],
  },
  {
    name: 'Long way round', note: 'The short way is blocked. Count the turns before you tap.',
    par: 7, start: [1, 1, 0, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1],
    rows: [
      '././.\\....',
      '>../.\\...\\',
      '.#....#...',
      '.../......',
      '#....##...',
      '..~/.\\.\\//',
      '......./..',
      '..~.#o..//',
    ],
  },
  {
    name: 'Fork', tag: 'splitters', note: 'A splitter lets half the beam through and turns the other half.',
    par: 6, start: [1, 1, 0, 0, 1, 1, 1, 0, 1, 1, 1, 0, 0, 1, 0],
    rows: [
      '.......v\\',
      '.#/.\\...\\',
      '...o././.',
      '#....\\\\./',
      '.~..\\o.##',
      '..\\X.././',
      '.....\\...',
    ],
  },
  {
    name: 'Twin valleys', note: 'Three dishes from one beam.',
    par: 8, start: [1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1],
    rows: [
      './..\\.#./.',
      '.X\\///...<',
      '...\\././..',
      '#....o#~..',
      '\\.\\..x.o..',
      '.o....#..\\',
      '#.........',
      '..//......',
    ],
  },
  {
    name: 'Relay tower', tag: 'relays', note: 'A relay sends any beam it catches out the way it faces. Right-click or Shift turns it back.',
    par: 7, start: [0, 1, 0, 1, 0, 0, 1, 1, 1, 1, 1],
    rows: [
      '..#.#....',
      '>...\\....',
      'o./W/..#/',
      '\\././....',
      '.#./#....',
      '.........',
      '..../.../',
    ],
  },
  {
    name: 'Signal chain', note: 'Splitters and relays together.',
    par: 9, start: [1, 0, 1, 1, 0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1],
    rows: [
      '..~.../.\\#',
      '........./',
      '..........',
      '...#/.N.\\\\',
      '....#...~.',
      '.../.#../.',
      '>...\\...ox',
      '../N\\./..o',
    ],
  },
  {
    name: 'Observatory', tag: 'quiet zones', note: 'The beam must not cross an observatory.',
    par: 8, start: [0, 0, 1, 1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0],
    rows: [
      '/\\/...\\..#',
      '.\\/....\\./',
      '..........',
      'X.\\#q....\\',
      '.q\\..o\\..<',
      '....#../~.',
      '\\...o~\\...',
    ],
  },
  {
    name: 'Night watch', note: 'One wrong splitter wakes the astronomers.',
    par: 10, start: [1, 0, 0, 3, 1, 1, 0, 1, 1, 0, 1, 0, 0, 0],
    rows: [
      '...../\\./.',
      '#q#..S....',
      './.....#..',
      '...qq.x.\\.',
      '..#.#...o.',
      'ox.../\\..<',
      '..........',
      'o/.N.\\#/..',
    ],
  },
  {
    name: 'Blue hour', tag: 'filters', note: 'A filter tints the beam. Dishes only take their own color.',
    par: 8, start: [1, 0, 1, 0, 0, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0],
    rows: [
      '../..\\/..\\',
      '#...\\..#/x',
      '...#.\\/G/.',
      '..\\g...\\.G',
      '...../.\\.<',
      '...../\\.#.',
      '..\\#......',
    ],
  },
  {
    name: 'Green line', note: 'Two tints, three dishes.',
    par: 10, start: [0, 1, 3, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1],
    rows: [
      '\\.v~/..E.\\',
      '.\\.../.XB.',
      '.......\\B.',
      '..\\b/\\...x',
      '.......\\#.',
      '../#....\\B',
      '.....##...',
      '../.....#.',
    ],
  },
  {
    name: 'Watershed', note: 'Everything so far.',
    par: 12, start: [1, 0, 0, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 1],
    rows: [
      './...W...\\',
      '.X.\\......',
      '..///o.##.',
      '#.\\.x.\\/./',
      '~.#\\..o...',
      '.o.\\../..q',
      '~.....#...',
      '../.q.#^..',
    ],
  },
  {
    name: 'High pass', note: 'Mind the observatories.',
    par: 13, start: [0, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 0, 0, 0, 1, 0, 1],
    rows: [
      '//./...\\.q',
      'q.../\\#.#q',
      '././.\\.x..',
      '.N.\\.o#o..',
      '..~.......',
      './#.\\x.\\./',
      '....~.#.#.',
      '#..^...o..',
    ],
  },
  {
    name: 'Prism valley', note: 'Tints, relays and splitters.',
    par: 13, start: [3, 0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 1],
    rows: [
      '.q..S.\\/.\\',
      '/.g./#..\\.',
      '../.XG\\X#.',
      '\\./#G.#..o',
      '......\\..#',
      '...../.\\.<',
      '.#.....#..',
      '/..#......',
    ],
  },
  {
    name: 'Summit', note: 'The last ridge.',
    par: 13, start: [1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 1, 2, 1],
    rows: [
      '.v~.#..#..q',
      '#b../.B.#.~',
      '..#......B\\',
      '\\....#B...X',
      '.X../..../.',
      '\\.../.\\..\\.',
      '...q..X..\\.',
      '.\\../#B..E/',
    ],
  },
]

export interface Puzzle { name: string; note: string; board: Board; start: State; par: number; solution?: State }

const cache = new Map<number, Puzzle>()
export function levelPuzzle(i: number): Puzzle {
  const hit = cache.get(i)
  if (hit) return hit
  const L = LEVELS[i]
  let p: Puzzle
  if ('rows' in L && L.start && L.par) {
    const { board, solved } = parse(L.rows)
    p = { name: L.name, note: L.note, board, start: L.start, par: L.par, solution: solved }
  } else if ('rows' in L) {
    const { board, solved } = parse(L.rows)
    // keep the hardest of a few fixed scrambles
    let start = solved, par = 0
    for (let k = 0; k < 8; k++) {
      const st = scramble(board, solved, hash(L.name) + k)
      const sol = solve(board, st)
      if (sol && sol.par > par) { start = st; par = sol.par }
    }
    p = { name: L.name, note: L.note, board, start, par }
  } else {
    const g = generate(L.gen, L.seed)
    p = { name: L.name, note: L.note, board: g.board, start: g.start, par: g.par }
  }
  cache.set(i, p)
  return p
}
