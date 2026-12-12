// Frankfurter API helpers and the numbers the page derives from it. No DOM access here.

export const API = 'https://api.frankfurter.app'
export const FIRST_DATE = '1999-01-04'

export type Rates = Record<string, number>
export interface Snapshot { base: string; date: string; rates: Rates }
export interface Series {
  base: string
  start: string
  end: string
  dates: string[]
  days: number[] // days since 1970-01-01, UTC
  values: Record<string, (number | null)[]> // one unit of base, in each quote currency
}
export interface Move { code: string; from: number; to: number; pct: number } // from/to are indexes into Series.dates

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

export function dayNum(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / 86400000)
}
export function isoOf(day: number): string {
  return new Date(day * 86400000).toISOString().slice(0, 10)
}
export function shiftIso(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1 + months, 1))
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate()
  t.setUTCDate(Math.min(d, last))
  return t.toISOString().slice(0, 10)
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export function fmtDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return `${d} ${MON[m - 1]} ${y}`
}

export function fmtNum(v: number): string {
  const a = Math.abs(v)
  const digits = a >= 10000 ? 0 : a >= 100 ? 2 : a >= 1 ? 3 : a >= 0.01 ? 4 : 6
  return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}
export function fmtPct(p: number, digits = 1): string {
  const s = Math.abs(p * 100).toFixed(digits)
  if (Number(s) === 0) return `${s}%`
  return `${p > 0 ? '+' : '−'}${s}%`
}

export function currenciesUrl() { return `${API}/currencies` }
export function latestUrl(base: string) { return `${API}/latest?from=${base}` }
export function onDateUrl(date: string, base: string) { return `${API}/${date}?from=${base}` }
export function seriesUrl(start: string, base: string, quotes: string[]) {
  return `${API}/${start}..?from=${base}&to=${quotes.join(',')}`
}

export function parseCurrencies(j: unknown): Record<string, string> {
  if (!j || typeof j !== 'object') throw new Error('The currency list came back in an unexpected shape.')
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(j as Record<string, unknown>)) {
    if (/^[A-Z]{3}$/.test(k) && typeof v === 'string') out[k] = v
  }
  if (Object.keys(out).length < 2) throw new Error('The currency list came back empty.')
  return out
}

export function parseSnapshot(j: unknown): Snapshot {
  const o = j as { base?: unknown; date?: unknown; amount?: unknown; rates?: unknown }
  if (!o || typeof o.base !== 'string' || typeof o.date !== 'string' || !o.rates || typeof o.rates !== 'object') {
    throw new Error('The rate table came back in an unexpected shape.')
  }
  const amount = isNum(o.amount) ? o.amount : 1
  const rates: Rates = {}
  for (const [k, v] of Object.entries(o.rates as Record<string, unknown>)) if (isNum(v)) rates[k] = v / amount
  return { base: o.base, date: o.date, rates }
}

export function parseSeries(j: unknown, quotes: string[]): Series {
  const o = j as { base?: unknown; amount?: unknown; start_date?: unknown; end_date?: unknown; rates?: unknown }
  if (!o || typeof o.base !== 'string' || !o.rates || typeof o.rates !== 'object') {
    throw new Error('The time series came back in an unexpected shape.')
  }
  const amount = isNum(o.amount) ? o.amount : 1
  const table = o.rates as Record<string, unknown>
  const dates = Object.keys(table).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()
  if (dates.length < 2) throw new Error('The time series has fewer than two dates in it.')
  const values: Record<string, (number | null)[]> = {}
  for (const q of quotes) values[q] = []
  for (const d of dates) {
    const row = (table[d] ?? {}) as Record<string, unknown>
    for (const q of quotes) {
      const v = row[q]
      values[q].push(isNum(v) ? v / amount : null)
    }
  }
  return {
    base: o.base,
    start: typeof o.start_date === 'string' ? o.start_date : dates[0],
    end: typeof o.end_date === 'string' ? o.end_date : dates[dates.length - 1],
    dates,
    days: dates.map(dayNum),
    values,
  }
}

/** Median gap between points, in days. About 1 for daily data, 7 for weekly. */
export function medianGap(days: number[]): number {
  if (days.length < 2) return 0
  const gaps = days.slice(1).map((d, i) => d - days[i]).sort((a, b) => a - b)
  return gaps[Math.floor(gaps.length / 2)]
}

/**
 * Largest changes over 30 days on one line. For each point, compare with the last point
 * at least 30 days earlier (skipped if that point is more than 37 days back, which means a gap).
 * Picks the k largest by size, at least 90 days apart, so one crisis does not fill the list.
 */
export function largestMoves(code: string, days: number[], vals: (number | null)[], k: number): Move[] {
  const cands: Move[] = []
  let j = 0
  for (let i = 0; i < days.length; i++) {
    const v = vals[i]
    if (v === null) continue
    while (j + 1 < i && days[j + 1] <= days[i] - 30) j++
    if (days[j] > days[i] - 30 || days[i] - days[j] > 37) continue
    const w = vals[j]
    if (w === null) continue
    cands.push({ code, from: j, to: i, pct: v / w - 1 })
  }
  cands.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct))
  const out: Move[] = []
  for (const c of cands) {
    if (out.length >= k) break
    if (out.some((m) => Math.abs(days[m.to] - days[c.to]) < 90)) continue
    out.push(c)
  }
  return out
}

export function firstValue(vals: (number | null)[]): { i: number; v: number } | null {
  for (let i = 0; i < vals.length; i++) { const v = vals[i]; if (v !== null) return { i, v } }
  return null
}
export function lastValue(vals: (number | null)[]): { i: number; v: number } | null {
  for (let i = vals.length - 1; i >= 0; i--) { const v = vals[i]; if (v !== null) return { i, v } }
  return null
}

/** Round tick values covering [lo, hi], about n of them. */
export function niceTicks(lo: number, hi: number, n: number): number[] {
  if (!(hi > lo)) { const p = Math.abs(lo) * 0.05 || 1; lo -= p; hi += p }
  const raw = (hi - lo) / Math.max(1, n)
  const mag = 10 ** Math.floor(Math.log10(raw))
  const f = raw / mag
  const step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag
  const out: number[] = []
  for (let t = Math.ceil(lo / step) * step; t <= hi + step * 1e-9; t += step) out.push(Number(t.toPrecision(12)))
  return out
}

// Two inks, solid then dashed, so four lines stay apart in print colours.
export const LINE_STYLES = [
  { stroke: 'var(--ink)', dash: undefined },
  { stroke: 'var(--blue)', dash: undefined },
  { stroke: 'var(--ink)', dash: '6 3' },
  { stroke: 'var(--blue)', dash: '6 3' },
] as const
