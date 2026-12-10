import { generate, hash, parse, scramble, solve, type Board, type GenOpts, type State } from './rules.ts'

// Each map is drawn solved. The game turns the pieces away from the answer with a fixed seed.
// Legend: . ground  ~ lake  # peak  > v < ^ transmitter  o B G receiver (orange, blue, green)
// / \ mirror  x X splitter  E S W N relay (facing)  b g filter  q quiet zone
interface Authored { name: string; tag?: string; note: string; rows: string[] }
interface Generated { name: string; tag?: string; note: string; gen: GenOpts; seed: number }
export type LevelDef = Authored | Generated

export const LEVELS: LevelDef[] = [
  {
    name: 'First light', tag: 'mirrors', note: 'Tap a mirror to flip it. Get the beam to the dish.',
    rows: [
      '.......',
      '>...\\..',
      '.......',
      '.~..o..',
      '.......',
    ],
  },
  {
    name: 'Switchback', note: 'Three mirrors. Only some of them need to move.',
    rows: [
      '........',
      '>..\\....',
      '........',
      '...\\..\\.',
      './/.....',
      '......o.',
    ],
  },
  {
    name: 'Ridgeline', tag: 'peaks', note: 'Peaks stop the beam. Go around.',
    rows: [
      '....v....',
      '.........',
      './..\\..\\.',
      '....#....',
      '..#...#..',
      '.\\..o../.',
      '.........',
    ],
  },
  {
    name: 'Saddle', note: 'Two transmitters, two dishes. Beams can cross.',
    rows: [
      '>...\\.....',
      '.....#./.o',
      './#.......',
      '....\\....o',
      '#.......#.',
      '...~~.\\...',
      '.......\\.<',
    ],
  },
  {
    name: 'Fork', tag: 'splitters', note: 'A splitter lets half the beam through and turns the other half.',
    rows: [
      '..#.....',
      '>..X...o',
      '........',
      '.\\.....#',
      '...\\..o.',
      '........',
    ],
  },
  {
    name: 'Twin valleys', note: 'Three dishes from one beam.',
    rows: [
      '....o.....',
      '..#.....#.',
      '>...x..X.o',
      '.\\..#.....',
      '......#...',
      '.......\\.o',
      '...~~.....',
    ],
  },
  {
    name: 'Relay tower', tag: 'relays', note: 'A relay sends any beam it catches out the way it faces. Right-click or Shift turns it back.',
    rows: [
      '.........',
      '.........',
      '....#....',
      '>...S.#..',
      '.....~...',
      '.........',
      '....E...o',
    ],
  },
  {
    name: 'Signal chain', note: 'Splitters and relays together.',
    rows: [
      'o..W......',
      '....#.....',
      '>..x..S..#',
      '.#........',
      '......\\..o',
      '........#.',
      '.......N..',
    ],
  },
  {
    name: 'Observatory', tag: 'quiet zones', note: 'The beam must not cross an observatory.',
    rows: [
      '../....\\.',
      '.........',
      '.#.......',
      '>./......',
      '.....#...',
      '.........',
      '..\\.q..o.',
    ],
  },
  {
    name: 'Night watch', note: 'One wrong splitter wakes the astronomers.',
    rows: [
      '....v.....',
      '..#.......',
      '.o..x...q.',
      '......#...',
      '..........',
      '.q..E....o',
      '....\\.....',
    ],
  },
  {
    name: 'Blue hour', tag: 'filters', note: 'A filter tints the beam. Dishes only take their own color.',
    rows: [
      '......#...',
      '>...X...\\.',
      '.......#..',
      '....\\.b..B',
      '..........',
      '........o.',
    ],
  },
  {
    name: 'Green line', note: 'Two tints, three dishes.',
    rows: [
      '...v......',
      '.\\........',
      '...X...g\\.',
      'o..x...#..',
      '...b..#...',
      '~.......G.',
      '.B./....#.',
    ],
  },
  {
    name: 'Watershed', note: 'Everything so far.',
    gen: { w: 9, h: 7, receivers: 2, splits: true, relays: true, quiet: 1, filters: false, peaks: 6, decoys: 3, minPar: 4 }, seed: 1201,
  },
  {
    name: 'High pass', note: 'Mind the observatories.',
    gen: { w: 10, h: 7, receivers: 3, splits: true, relays: true, quiet: 2, filters: false, peaks: 7, decoys: 3, minPar: 5 }, seed: 1302,
  },
  {
    name: 'Prism valley', note: 'Tints, relays and splitters.',
    gen: { w: 10, h: 8, receivers: 3, splits: true, relays: true, quiet: 1, filters: true, peaks: 7, decoys: 4, minPar: 5 }, seed: 1403,
  },
  {
    name: 'Summit', note: 'The last ridge.',
    gen: { w: 10, h: 8, receivers: 3, splits: true, relays: true, quiet: 2, filters: true, peaks: 8, decoys: 5, minPar: 6 }, seed: 1504,
  },
]

export interface Puzzle { name: string; note: string; board: Board; start: State; par: number }

const cache = new Map<number, Puzzle>()
export function levelPuzzle(i: number): Puzzle {
  const hit = cache.get(i)
  if (hit) return hit
  const L = LEVELS[i]
  let p: Puzzle
  if ('rows' in L) {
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
