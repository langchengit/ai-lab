// Time zone arithmetic on top of Intl.DateTimeFormat. No DOM, no tz library.
export const SLOT = 15 // minutes per column
export const N = 96 // 24 hours of 15 minute columns
export const AWAKE_FROM = 7 * 60
export const AWAKE_TO = 22 * 60

const fmts = new Map<string, Intl.DateTimeFormat>()
function fmt(tz: string) {
  let f = fmts.get(tz)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    fmts.set(tz, f)
  }
  return f
}

export function validTz(tz: string) {
  try { fmt(tz); return true } catch { return false }
}

/** Minutes the zone is ahead of UTC at this instant. */
export function offsetMin(tz: string, ms: number) {
  const p = fmt(tz).formatToParts(new Date(ms))
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0)
  const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second'))
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000)
}

/** The instant of local midnight at the start of y-m-d in tz. */
export function zonedMidnight(tz: string, date: string) {
  const [y, m, d] = date.split('-').map(Number)
  const guess = Date.UTC(y, m - 1, d)
  const o1 = offsetMin(tz, guess)
  let t = guess - o1 * 60000
  const o2 = offsetMin(tz, t)
  if (o2 !== o1) t = guess - o2 * 60000
  return t
}

export interface Local { ymd: string; dow: number; min: number; off: number; dayNum: number }
export function local(tz: string, ms: number): Local {
  const off = offsetMin(tz, ms)
  const d = new Date(ms + off * 60000)
  const ymd = d.toISOString().slice(0, 10)
  return { ymd, dow: d.getUTCDay(), min: d.getUTCHours() * 60 + d.getUTCMinutes(), off, dayNum: Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 864e5) }
}

export const dayNum = (ymd: string) => Math.floor(Date.parse(ymd + 'T00:00:00Z') / 864e5)
export const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10)
export function todayIn(tz: string, ms: number) { return local(tz, ms).ymd }

export const hhmm = (min: number) => {
  const m = ((min % 1440) + 1440) % 1440
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
}
export const fmtOff = (off: number) => {
  const a = Math.abs(off)
  return 'UTC' + (off < 0 ? '-' : '+') + String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0')
}
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const dayLabel = (ymd: string) => {
  const d = new Date(ymd + 'T00:00:00Z')
  return `${DOW[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`
}
export const dowShort = (dow: number) => DOW[dow]

export type Kind = 'work' | 'edge' | 'off' | 'night'
export const PENALTY: Record<Kind, number> = { work: 0, edge: 1, off: 2, night: 5 }

export function inWork(min: number, start: number, end: number) {
  if (start === end) return true
  return start < end ? min >= start && min < end : min >= start || min < end
}

export function classify(l: Local, start: number, end: number, skipWeekend: boolean): Kind {
  const weekend = skipWeekend && (l.dow === 0 || l.dow === 6)
  if (inWork(l.min, start, end)) return weekend ? 'off' : 'work'
  if (l.min < AWAKE_FROM || l.min >= AWAKE_TO) return 'night'
  return weekend ? 'off' : 'edge'
}

export interface Row { slots: Local[]; kinds: Kind[]; dst: boolean }
export function buildRow(tz: string, t0: number, start: number, end: number, skipWeekend: boolean): Row {
  const slots: Local[] = []
  const kinds: Kind[] = []
  for (let i = 0; i < N; i++) {
    const l = local(tz, t0 + i * SLOT * 60000)
    slots.push(l)
    kinds.push(classify(l, start, end, skipWeekend))
  }
  return { slots, kinds, dst: slots[0].off !== slots[N - 1].off }
}

export interface Candidate { start: number; cost: number }
/** Rank meeting starts of `len` columns, best first, with no two overlapping. */
export function rank(rows: Row[], len: number, t0: number, count = 5): Candidate[] {
  if (!rows.length) return []
  const cands: Candidate[] = []
  for (let s = 0; s + len <= N; s++) {
    let cost = 0
    for (const r of rows) for (let k = s; k < s + len; k++) cost += PENALTY[r.kinds[k]]
    // small nudge toward starts on the hour or half hour
    const m = Math.round((t0 / 60000 + s * SLOT) % 30)
    cands.push({ start: s, cost: cost + (m === 0 ? 0 : 0.01) })
  }
  cands.sort((a, b) => a.cost - b.cost || a.start - b.start)
  const out: Candidate[] = []
  for (const c of cands) {
    if (out.some((o) => Math.abs(o.start - c.start) < len)) continue
    out.push(c)
    if (out.length === count) break
  }
  return out
}

/** Runs of columns where every row is in working hours. */
export function overlapRuns(rows: Row[]) {
  const runs: [number, number][] = []
  if (!rows.length) return runs
  let s = -1
  for (let i = 0; i <= N; i++) {
    const all = i < N && rows.every((r) => r.kinds[i] === 'work')
    if (all && s < 0) s = i
    if (!all && s >= 0) { runs.push([s, i]); s = -1 }
  }
  return runs
}
