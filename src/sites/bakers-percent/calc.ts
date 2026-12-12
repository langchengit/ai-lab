// Pure formula and schedule math. No DOM access here.

export type Kind = 'flour' | 'water' | 'salt' | 'levain' | 'yeast' | 'extra'
export interface Row { id: string; kind: Kind; name: string; pct: string; g: string }
export type Mode = 'pct' | 'g'
export type Size = 'total' | 'loaves'
export type Proof = 'room' | 'cold'

export interface State {
  mode: Mode
  size: Size
  total: string
  loaves: string
  loafWeight: string
  levainHyd: string
  rows: Row[]
  start: string
  temp: string
  autolyse: string
  folds: string
  proof: Proof
  coldHours: string
  bake: string
}

export const num = (t: string | undefined) => {
  const v = parseFloat(String(t ?? '').replace(',', '.'))
  return isFinite(v) && v > 0 ? v : 0
}

export interface Line { row: Row; pct: number; g: number }
export interface Result {
  lines: Line[]
  flourPct: number // sum of the flour rows in percent
  dough: number
  mixFlour: number
  levainFlour: number
  levainWater: number
  totalFlour: number
  totalWater: number
  hydration: number
  preferment: number
  salt: number
  yeast: number
  problem: string
}

export function targetWeight(st: State) {
  return st.size === 'total' ? num(st.total) : num(st.loaves) * num(st.loafWeight)
}

export function solve(st: State): Result {
  const rows = st.rows
  let lines: Line[]
  let problem = ''
  if (st.mode === 'pct') {
    const sum = rows.reduce((a, r) => a + num(r.pct), 0)
    const target = targetWeight(st)
    const unit = sum > 0 ? target / sum : 0
    lines = rows.map((row) => ({ row, pct: num(row.pct), g: num(row.pct) * unit }))
    if (!(target > 0)) problem = 'Enter a dough weight.'
  } else {
    const flour = rows.filter((r) => r.kind === 'flour').reduce((a, r) => a + num(r.g), 0)
    lines = rows.map((row) => ({ row, g: num(row.g), pct: flour > 0 ? (num(row.g) / flour) * 100 : 0 }))
    if (!(flour > 0)) problem = 'Enter the weight of at least one flour.'
  }
  const pick = (k: Kind) => lines.filter((l) => l.row.kind === k).reduce((a, l) => a + l.g, 0)
  const flourPct = lines.filter((l) => l.row.kind === 'flour').reduce((a, l) => a + l.pct, 0)
  if (!problem && st.mode === 'pct' && Math.abs(flourPct - 100) > 0.05)
    problem = `The flours add up to ${round(flourPct, 1)}%. They should add up to 100%.`
  const mixFlour = pick('flour')
  const lev = pick('levain')
  const h = num(st.levainHyd) / 100
  const levainFlour = lev / (1 + h)
  const levainWater = lev - levainFlour
  const totalFlour = mixFlour + levainFlour
  const totalWater = pick('water') + levainWater
  const dough = lines.reduce((a, l) => a + l.g, 0)
  const of = (x: number) => (totalFlour > 0 ? (x / totalFlour) * 100 : 0)
  return {
    lines, flourPct, dough, mixFlour, levainFlour, levainWater, totalFlour, totalWater, problem,
    hydration: of(totalWater), preferment: of(levainFlour), salt: of(pick('salt')), yeast: of(pick('yeast')),
  }
}

export const round = (v: number, d = 0) => {
  const f = 10 ** d
  return Math.round(v * f) / f
}

// Grams shown to 1 g, small amounts to 0.1 g.
export const grams = (g: number) => (g < 20 ? round(g, 1).toFixed(1) : String(Math.round(g)))

// ---------- schedule ----------
// Rule of thumb: fermentation runs about twice as fast for every 8 C warmer.
// Sourdough base: 5 h at 24 C with 10% prefermented flour. Yeast base: 1.5 h at 24 C with 1% instant yeast.
export function bulkMinutes(tempC: number, preferment: number, yeast: number) {
  const t = Math.min(32, Math.max(16, tempC || 24))
  const temp = 2 ** ((24 - t) / 8)
  const rates: number[] = []
  if (preferment > 0) rates.push(1 / (5 * Math.pow(10 / Math.max(preferment, 1), 0.4)))
  if (yeast > 0) rates.push(1 / (1.5 * Math.pow(1 / Math.max(yeast, 0.05), 0.5)))
  if (!rates.length) return 0
  const hours = (1 / rates.reduce((a, r) => a + r, 0)) * temp
  return Math.min(16 * 60, Math.max(45, Math.round((hours * 60) / 15) * 15))
}

export interface Step { at: number; dur: number; label: string; note: string; key?: boolean }

export function schedule(st: State, r: Result): { steps: Step[]; bulk: number; proof: number } {
  const bulk = bulkMinutes(num(st.temp) || 24, r.preferment, r.yeast)
  const steps: Step[] = []
  let t = 0
  const auto = Math.min(180, num(st.autolyse))
  if (auto > 0) {
    steps.push({ at: t, dur: auto, label: 'Autolyse', note: 'Mix the flour and water only. Cover and rest.' })
    t += auto
  }
  const adds = ['levain', 'salt', 'yeast'].filter((k) => r.lines.some((l) => l.row.kind === k && l.g > 0))
  steps.push({ at: t, dur: 10, label: 'Mix', note: adds.length ? `Add the ${adds.join(', ')}${auto > 0 ? '' : ' with the flour and water'}. Mix until even.` : 'Mix everything until even.' })
  t += 10
  if (bulk === 0) return { steps: [...steps, { at: t, dur: 0, label: 'No leavening', note: 'Add levain or yeast to get a schedule.' }], bulk, proof: 0 }
  const folds = Math.min(8, Math.floor(num(st.folds)))
  steps.push({ at: t, dur: bulk, label: 'Bulk ferment', note: `About ${hm(bulk)} at the dough temperature. It should rise by about half and feel airy.`, key: true })
  for (let i = 1; i <= folds; i++) {
    const at = t + i * 30
    if (at >= t + bulk - 15) break
    steps.push({ at, dur: 0, label: `Fold ${i}`, note: 'Stretch and fold each side over the middle.' })
  }
  t += bulk
  steps.push({ at: t, dur: 25, label: 'Divide and pre-shape', note: 'Round each piece loosely. Rest uncovered.' })
  t += 25
  steps.push({ at: t, dur: 10, label: 'Shape', note: 'Shape tight and place seam up in a floured basket or tin.' })
  t += 10
  const proof = st.proof === 'cold'
    ? Math.round(Math.min(48, Math.max(2, num(st.coldHours) || 12)) * 60)
    : Math.min(240, Math.max(45, Math.round((bulk * 0.5) / 15) * 15))
  steps.push({ at: t, dur: proof, label: st.proof === 'cold' ? 'Cold proof' : 'Final proof', note: st.proof === 'cold' ? 'Cover and refrigerate at about 4 C.' : 'Cover. A floured fingertip dent should spring back slowly.', key: true })
  const bake = Math.min(180, Math.max(10, num(st.bake) || 45))
  steps.push({ at: t + proof - 45, dur: 45, label: 'Preheat oven', note: 'Heat the oven and any baking stone or pot.' })
  t += proof
  steps.push({ at: t, dur: bake, label: 'Bake', note: 'Score and bake until deep brown.' })
  t += bake
  steps.push({ at: t, dur: 60, label: 'Cool', note: 'Cool on a rack at least an hour before cutting.' })
  steps.sort((a, b) => a.at - b.at)
  return { steps, bulk, proof }
}

export const hm = (m: number) => {
  const h = Math.floor(m / 60), mm = Math.round(m % 60)
  return h ? (mm ? `${h} h ${mm} min` : `${h} h`) : `${mm} min`
}

// Clock time from a start "HH:MM" plus minutes, with a day number.
export function clock(start: string, plus: number) {
  const m = /^(\d{1,2}):(\d{2})/.exec(start)
  const base = m ? Math.min(23, +m[1]) * 60 + Math.min(59, +m[2]) : 8 * 60
  const t = base + Math.round(plus)
  const day = Math.floor(t / 1440) + 1
  const min = ((t % 1440) + 1440) % 1440
  return { day, time: `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}` }
}
