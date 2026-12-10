// Paper sizes, portrait (width x height).
// ISO sizes are defined in millimetres; North American sizes are defined in inches.
export type Series = 'A' | 'B' | 'C' | 'US' | 'ANSI' | 'Arch'

export interface Paper {
  id: string
  name: string
  series: Series
  w: number // mm
  h: number // mm
  inch?: [number, number] // exact inch definition for US sizes
  note?: string
}

const iso = (series: Series, rows: [number, number][]): Paper[] =>
  rows.map(([w, h], i) => ({ id: `${series}${i}`, name: `${series}${i}`, series, w, h }))

const us = (series: Series, rows: [string, number, number, string?][]): Paper[] =>
  rows.map(([name, wi, hi, note]) => ({
    id: `${series}-${name}`.replace(/\s+/g, '-'),
    name,
    series,
    w: Math.round(wi * 25.4 * 100) / 100,
    h: Math.round(hi * 25.4 * 100) / 100,
    inch: [wi, hi],
    note,
  }))

export const PAPERS: Paper[] = [
  ...iso('A', [[841, 1189], [594, 841], [420, 594], [297, 420], [210, 297], [148, 210], [105, 148], [74, 105], [52, 74], [37, 52], [26, 37]]),
  ...iso('B', [[1000, 1414], [707, 1000], [500, 707], [353, 500], [250, 353], [176, 250], [125, 176], [88, 125], [62, 88], [44, 62], [31, 44]]),
  ...iso('C', [[917, 1297], [648, 917], [458, 648], [324, 458], [229, 324], [162, 229], [114, 162], [81, 114], [57, 81], [40, 57], [28, 40]]),
  ...us('US', [
    ['Letter', 8.5, 11],
    ['Legal', 8.5, 14],
    ['Tabloid', 11, 17, 'Ledger is the same sheet turned landscape.'],
    ['Executive', 7.25, 10.5],
    ['Half Letter', 5.5, 8.5, 'Also called Statement.'],
  ]),
  ...us('ANSI', [
    ['ANSI A', 8.5, 11],
    ['ANSI B', 11, 17],
    ['ANSI C', 17, 22],
    ['ANSI D', 22, 34],
    ['ANSI E', 34, 44],
  ]),
  ...us('Arch', [
    ['Arch A', 9, 12],
    ['Arch B', 12, 18],
    ['Arch C', 18, 24],
    ['Arch D', 24, 36],
    ['Arch E', 36, 48],
  ]),
]

export const SERIES: { id: Series; std: string }[] = [
  { id: 'A', std: 'ISO 216' },
  { id: 'B', std: 'ISO 216' },
  { id: 'C', std: 'ISO 269, envelopes' },
  { id: 'US', std: 'North American office sizes' },
  { id: 'ANSI', std: 'ANSI/ASME Y14.1, drawings' },
  { id: 'Arch', std: 'US architectural drawings' },
]

export const inches = (p: Paper): [number, number] => p.inch ?? [p.w / 25.4, p.h / 25.4]
export const points = (p: Paper): [number, number] => {
  const [w, h] = inches(p)
  return [Math.round(w * 72), Math.round(h * 72)]
}
