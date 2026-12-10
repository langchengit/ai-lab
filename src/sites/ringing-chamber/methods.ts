// Change ringing: every row is an order of the bells, and a bell may move at most one place between rows.
// Place notation lists who stays still. "x" means every pair swaps.
export interface Method { id: string; name: string; bells: number; lead: string; note: string }

export const METHODS: Method[] = [
  { id: 'hunt', name: 'Plain Hunt', bells: 6, lead: 'x.16', note: 'Every bell walks from front to back and home again. Most other methods are built from this.' },
  { id: 'bob', name: 'Plain Bob Minor', bells: 6, lead: 'x.16.x.16.x.16.x.16.x.16.x.12', note: 'Plain hunt, except that each time the treble leads, one bell stays in second place and the last four dodge in pairs.' },
  { id: 'little', name: 'Little Bob Minor', bells: 6, lead: 'x.16.x.14.x.16.x.12', note: 'The treble only hunts as far as fourth place, so the back bells stay busy.' },
  { id: 'clement', name: "St Clement's College Bob Minor", bells: 6, lead: 'x.16.x.36.x.36.x.36.x.16.x.12', note: 'Two bells dodge with each other on the front while the other four hunt behind them.' },
  { id: 'cambridge', name: 'Cambridge Surprise Minor', bells: 6, lead: 'x.36.x.14.x.12.x.36.x.14.x.56.x.14.x.36.x.12.x.14.x.36.x.12', note: 'A hard one. The treble dodges on its way out and back, and the line is twice as long.' },
  { id: 'grandsire', name: 'Grandsire Doubles', bells: 5, lead: '3.1.5.1.5.1.5.1.5.1', note: 'Five bells change and the sixth, the tenor, rings last in every row to keep time.' },
]

/** One whole course: rows until the bells are back in order. Rows hold bell numbers from 1. */
export function course(m: Method): number[][] {
  const steps = m.lead.split('.')
  const rows = [Array.from({ length: m.bells }, (_, i) => i + 1)]
  const home = rows[0].join('')
  do {
    for (const st of steps) {
      const prev = rows[rows.length - 1], next = [...prev]
      const still = st === 'x' ? [] : [...st].map(Number)
      for (let i = 0; i < m.bells;) {
        if (still.includes(i + 1) || i === m.bells - 1) i++
        else { next[i] = prev[i + 1]; next[i + 1] = prev[i]; i += 2 }
      }
      rows.push(next)
    }
  } while (rows[rows.length - 1].join('') !== home && rows.length < 1000)
  return m.bells === 5 ? rows.map((r) => [...r, 6]) : rows
}
