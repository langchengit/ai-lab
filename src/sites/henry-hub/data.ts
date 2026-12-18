// Pure data helpers for Henry Hub. No DOM.
export const DATA_URL = 'https://raw.githubusercontent.com/datasets/natural-gas/main/data/daily.csv'

export interface Day { d: string; t: number; y: number; m: number; p: number }

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function parseCsv(text: string): Day[] {
  const out: Day[] = []
  for (const line of text.split(/\r?\n/)) {
    const m = /^(\d{4})-(\d{2})-(\d{2}),([0-9.]+)\s*$/.exec(line)
    if (!m) continue
    const p = Number(m[4])
    if (!(p > 0)) continue
    const y = +m[1], mo = +m[2], d = +m[3]
    out.push({ d: `${m[1]}-${m[2]}-${m[3]}`, t: Date.UTC(y, mo - 1, d) / 864e5, y, m: mo - 1, p })
  }
  out.sort((a, b) => a.t - b.t)
  return out
}

export const fmtDate = (d: string, short = false) => {
  const [y, m, dd] = d.split('-')
  return short ? `${MONTHS[+m - 1]} ${y}` : `${+dd} ${MONTHS[+m - 1]} ${y}`
}
export const usd = (p: number) => p.toFixed(2)

/** Highest prices, at least `sep` days apart from each other. */
export function peaks(days: Day[], n: number, sep = 330): Day[] {
  const sorted = [...days].sort((a, b) => b.p - a.p)
  const picked: Day[] = []
  for (const d of sorted) {
    if (picked.length >= n) break
    if (picked.every((q) => Math.abs(q.t - d.t) > sep)) picked.push(d)
  }
  return picked.sort((a, b) => a.t - b.t)
}

/** Mean price per calendar month, keyed by year. */
export function monthGrid(days: Day[]) {
  const sums = new Map<number, { s: number[]; c: number[] }>()
  for (const d of days) {
    let r = sums.get(d.y)
    if (!r) { r = { s: Array(12).fill(0), c: Array(12).fill(0) }; sums.set(d.y, r) }
    r.s[d.m] += d.p; r.c[d.m]++
  }
  const years = [...sums.keys()].sort((a, b) => a - b)
  return years.map((y) => {
    const r = sums.get(y)!
    const months = r.s.map((s, i) => (r.c[i] ? s / r.c[i] : null))
    const n = r.c.reduce((a, b) => a + b, 0)
    const mean = r.s.reduce((a, b) => a + b, 0) / n
    return { year: y, months, mean, full: months.every((v) => v !== null) }
  })
}

export const median = (xs: number[]) => {
  if (!xs.length) return NaN
  const s = [...xs].sort((a, b) => a - b)
  const h = s.length >> 1
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2
}

/** For each month, the median over full years of (month mean / year mean). */
export function seasonIndex(grid: ReturnType<typeof monthGrid>) {
  const full = grid.filter((g) => g.full)
  return MONTHS.map((_, i) => median(full.map((g) => (g.months[i] as number) / g.mean)))
}

/** Rolling mean of the absolute change between trading days. */
export function rollingMoves(days: Day[], win: number, pct: boolean) {
  const out: { t: number; d: string; v: number }[] = []
  const ch: number[] = []
  let sum = 0
  for (let i = 1; i < days.length; i++) {
    const a = Math.abs(days[i].p - days[i - 1].p)
    const v = pct ? (a / days[i - 1].p) * 100 : a
    ch.push(v); sum += v
    if (ch.length > win) sum -= ch[ch.length - win - 1]
    if (ch.length >= win) out.push({ t: days[i].t, d: days[i].d, v: sum / win })
  }
  return out
}

/** Share of all days priced at or below p, 0..100. */
export function percentile(days: Day[], p: number) {
  let k = 0
  for (const d of days) if (d.p <= p) k++
  return (k / days.length) * 100
}

/** Mean price in a seven day window around the same calendar date in every year. */
export function sameWeek(days: Day[], ref: Day) {
  const md = new Date(ref.t * 864e5)
  const res: { year: number; p: number }[] = []
  const first = days[0].y
  for (let y = first; y <= ref.y; y++) {
    const c = Date.UTC(y, md.getUTCMonth(), md.getUTCDate()) / 864e5
    const win = days.filter((d) => d.t > c - 4 && d.t <= c + 3 && (y < ref.y || d.t <= ref.t))
    if (y === ref.y) { res.push({ year: y, p: ref.p }); continue }
    if (win.length) res.push({ year: y, p: win.reduce((a, b) => a + b.p, 0) / win.length })
  }
  return res
}

/** Index of the day nearest to time t. */
export function nearest(days: { t: number }[], t: number) {
  let lo = 0, hi = days.length - 1
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (days[mid].t < t) lo = mid; else hi = mid }
  return Math.abs(days[lo].t - t) <= Math.abs(days[hi].t - t) ? lo : hi
}
