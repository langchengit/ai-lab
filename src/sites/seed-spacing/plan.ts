// Bed layout maths. Plants sit half a spacing in from every edge, so a bed edge is shared like a row gap.

// Typical spacings printed on seed packets, in inches: [in the row, between rows, seeds per station]
export const CROPS: { name: string; s: number; r: number; per: number }[] = [
  { name: 'Beet', s: 3, r: 12, per: 1 },
  { name: 'Bush bean', s: 4, r: 18, per: 1 },
  { name: 'Pole bean', s: 6, r: 30, per: 2 },
  { name: 'Broccoli', s: 18, r: 24, per: 2 },
  { name: 'Cabbage', s: 18, r: 24, per: 2 },
  { name: 'Carrot', s: 2, r: 12, per: 3 },
  { name: 'Chard', s: 8, r: 18, per: 1 },
  { name: 'Corn', s: 10, r: 30, per: 2 },
  { name: 'Cucumber', s: 12, r: 36, per: 2 },
  { name: 'Garlic', s: 6, r: 12, per: 1 },
  { name: 'Kale', s: 18, r: 24, per: 2 },
  { name: 'Leaf lettuce', s: 4, r: 12, per: 3 },
  { name: 'Head lettuce', s: 10, r: 12, per: 3 },
  { name: 'Onion', s: 4, r: 12, per: 2 },
  { name: 'Pea', s: 2, r: 18, per: 1 },
  { name: 'Pepper', s: 18, r: 24, per: 1 },
  { name: 'Potato', s: 12, r: 30, per: 1 },
  { name: 'Radish', s: 2, r: 6, per: 2 },
  { name: 'Spinach', s: 4, r: 12, per: 2 },
  { name: 'Tomato', s: 24, r: 36, per: 1 },
  { name: 'Zucchini', s: 36, r: 48, per: 2 },
  { name: 'Basil', s: 10, r: 12, per: 3 },
]

export interface Band { crop: string; len: number; s: number; r: number; per: number; offset: boolean }
export interface Placed { band: number; x: number; y: number }
export interface BandResult { rows: number; perRow: number[]; plants: number; seeds: number; x0: number; x1: number }

// positions of every plant in a band that runs from x0 to x1 along a bed W wide
export function placeBand(b: Band, x0: number, W: number, germ: number) {
  const pts: { x: number; y: number }[] = []
  const r = b.offset ? b.s * 0.866 : b.r
  const L = b.len
  if (b.s <= 0 || r <= 0 || L <= 0 || W <= 0) return { pts, res: { rows: 0, perRow: [], plants: 0, seeds: 0, x0, x1: x0 + Math.max(0, L) } as BandResult }
  const nRows = Math.max(1, Math.floor(W / r + 1e-9))
  const yPad = (W - (nRows - 1) * r) / 2
  const perRow: number[] = []
  for (let i = 0; i < nRows; i++) {
    const shift = b.offset && i % 2 ? b.s / 2 : 0
    const avail = L - shift
    let n = Math.max(0, Math.floor(avail / b.s + 1e-9))
    if (n === 0 && !shift) n = 1
    const xPad = (avail - (n - 1) * b.s) / 2
    for (let k = 0; k < n; k++) pts.push({ x: x0 + shift + xPad + k * b.s, y: yPad + i * r })
    perRow.push(n)
  }
  const plants = pts.length
  return { pts, res: { rows: nRows, perRow, plants, seeds: Math.ceil((plants * b.per) / Math.max(0.05, germ)), x0, x1: x0 + L } }
}
