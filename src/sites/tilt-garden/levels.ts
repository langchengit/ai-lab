// Authored beds. Each was picked from a seeded search, then checked by scripts/solve-tilt.ts,
// which also confirms `par` is the fewest tilts that plant every seed.
export interface LevelDef {
  name: string
  rows: string[]
  par: number
  tag?: string // the twist this bed introduces
  note: string
}

export const LEVELS: LevelDef[] = [
  { name: 'First furrow', par: 3, note: 'Seeds roll until something stops them. Roll the seed onto the soil.',
    rows: ['-####-', '#....#', '#.o.##', '#.#.S#', '-####-'] },
  { name: 'Rock garden', par: 6, note: 'Rocks are the only brakes. Plan the stops.',
    rows: ['-#####-', '##S#..#', '#....o#', '#...#.#', '##...##', '-#####-'] },
  { name: 'Open edge', par: 5, tag: 'edges', note: 'Where there is no rock, a seed rolls straight off the island.',
    rows: ['-.S#..-', '##....#', '#.#....', '.......', '#.....o', '-#...#-'] },
  { name: 'Two seeds', par: 7, tag: 'two seeds', note: 'Every seed rolls on every tilt. A flower blocks like a rock.',
    rows: ['-#####-', '##.o.S#', '#..o..#', '##..S.#', '#.....#', '###...#', '-####--'] },
  { name: 'Hedgerow', par: 9, note: 'Use one seed as a stop for the other.',
    rows: ['-#..o##-', '#......#', '#.#....#', '...S....', '#o...#.#', '#.....S#', '-#.....-'] },
  { name: 'Mud', par: 7, tag: 'mud', note: 'Mud stops anything that rolls into it. The next tilt pulls it out.',
    rows: ['-#.#..-', '#.m..##', '.o....#', '.##...#', '#..m#..', '-..S..-'] },
  { name: 'Wet spring', par: 9, note: 'Two seeds, two puddles.',
    rows: ['-#.###--', '....SS.m', '..#o...#', '.#.....#', '.......#', '#o.m..#-', '--##.#--'] },
  { name: 'Three rows', par: 11, note: 'Three seeds. The first flower changes the field.',
    rows: ['-#...#--', '#......#', '#.......', '#o..#.m.', '#S..o.o.', 'S...S.##', '#......-', '-..##..-'] },
  { name: 'Stones', par: 8, tag: 'stones', note: 'Stones roll like seeds but never grow. They can fall off safely.',
    rows: ['-#####-', '....#.#', '#.....B', '...#..#', '.#...S#', '#...o##', '-.####-'] },
  { name: 'Rockfall', par: 11, note: 'Two stones to park or push off.',
    rows: ['-#..###-', '#.B.S..S', '........', '..#....#', '#..#....', '-...B..-', '-#o.#o.-'] },
  { name: 'Quarry', par: 12, note: 'Stones and mud together.',
    rows: ['--m.###-', '-#.o.#.#', '...#...#', '#.#....#', '#.....B#', 'mS..S#.#', '...o#..-', '-#####--'] },
  { name: 'Cracked ground', par: 7, tag: 'cracked ground', note: 'Cracked ground falls away once something rolls off it.',
    rows: ['-c####-', '.....c#', '#.....#', '...#.##', 'oc...##', '-S##c#-'] },
  { name: 'Sinkholes', par: 9, note: 'Each crack is good for one crossing.',
    rows: ['-#####.-', '#...#o.-', '#..S...#', '#c....#.', '#.o...c.', '##..B..S', '--c..#.-'] },
  { name: 'Landslip', par: 11, note: 'Cracks and mud. Order matters.',
    rows: ['-.##.##-', '#......#', '##..#..#', '#..m.#..', '#o.#...o', '#...cS.#', '-..m.Sc#', '-#.c.#--'] },
  { name: 'Two kinds', par: 9, tag: 'two kinds', note: 'White seeds only take the pale soil. Ochre only the dark.',
    rows: ['-###S#-', '..#...#', '#..p..#', '#.....#', '#..T...', '#.o...#', '-###.#-'] },
  { name: 'Borders', par: 12, note: 'A wrong seed rolls straight over soil that is not its own.',
    rows: ['-#S.###-', '-..#...#', '#.p.o..#', '#.....m.', '........', '#S..##o#', '-#.##..-', '-#....T-'] },
  { name: 'Orchard', par: 14, note: 'Everything at once.',
    rows: ['--#.##.--', '##......#', '#.oc.....', '...#....#', '##B....T#', '#...#.#S#', '##S..o.c-', '--##p..--'] },
  { name: 'Last bed', par: 15, note: 'Four seeds, two kinds, one stone. The last bed.',
    rows: ['-S.##.#.-', '-..#T...#', '#....#..#', '#...mc...', '..m.p.o##', '.B..o#...', '#.......#', '-.pS.c.T-', '--..#..--'] },
]
