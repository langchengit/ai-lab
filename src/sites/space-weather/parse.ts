// Parsers for NOAA SWPC JSON products. No DOM here, so they can be tested with node.
// The products/ files have shipped both as arrays of arrays (first row is the header)
// and as arrays of objects, so every parser goes through toRows() and looks keys up loosely.

export type Row = Record<string, unknown>

export function toRows(j: unknown): Row[] {
  if (!Array.isArray(j) || j.length === 0) return []
  if (Array.isArray(j[0])) {
    const header = (j[0] as unknown[]).map((h) => String(h).trim())
    return j.slice(1).filter(Array.isArray).map((r) => {
      const o: Row = {}
      header.forEach((h, i) => (o[h] = (r as unknown[])[i]))
      return o
    })
  }
  return j.filter((r): r is Row => typeof r === 'object' && r !== null && !Array.isArray(r))
}

/** First value whose key matches one of the names, ignoring case. */
export function pick(row: Row, ...names: string[]): unknown {
  const want = names.map((n) => n.toLowerCase())
  for (const k of Object.keys(row)) if (want.includes(k.toLowerCase())) return row[k]
  return undefined
}

export function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  return null
}

/** SWPC times are UTC: "2026-12-10 03:00:00.000" or "2026-12-10T03:00:00". */
export function parseTime(v: unknown): number | null {
  if (typeof v !== 'string' || !v.trim()) return null
  let s = v.trim().replace(' ', 'T')
  if (!/(Z|[+-]\d\d:?\d\d)$/.test(s)) s += 'Z'
  const t = Date.parse(s)
  return Number.isFinite(t) ? t : null
}

export interface KpPoint { t: number; kp: number }
export function parseKp(j: unknown): KpPoint[] {
  return toRows(j)
    .map((r) => ({ t: parseTime(pick(r, 'time_tag', 'time')), kp: num(pick(r, 'Kp', 'kp_index', 'kp')) }))
    .filter((p): p is KpPoint => p.t !== null && p.kp !== null && p.kp >= 0 && p.kp <= 9)
    .sort((a, b) => a.t - b.t)
}

export interface WindPoint { t: number; speed: number | null; density: number | null }
export function parsePlasma(j: unknown): WindPoint[] {
  return toRows(j)
    .map((r) => ({ t: parseTime(pick(r, 'time_tag', 'time')), speed: num(pick(r, 'speed')), density: num(pick(r, 'density')) }))
    .filter((p): p is WindPoint => p.t !== null && (p.speed !== null || p.density !== null))
    .sort((a, b) => a.t - b.t)
}

export interface MagPoint { t: number; bz: number | null; bt: number | null }
export function parseMag(j: unknown): MagPoint[] {
  return toRows(j)
    .map((r) => ({ t: parseTime(pick(r, 'time_tag', 'time')), bz: num(pick(r, 'bz_gsm', 'bz')), bt: num(pick(r, 'bt')) }))
    .filter((p): p is MagPoint => p.t !== null && p.bz !== null)
    .sort((a, b) => a.t - b.t)
}

export interface ScaleValue { level: number | null; text: string }
export interface ScaleDay {
  key: number // 0 = latest observed, 1..3 = forecast days
  date: string
  G: ScaleValue
  S: ScaleValue & { prob: number | null }
  R: ScaleValue & { minorProb: number | null; majorProb: number | null }
}
function scaleOf(o: unknown): ScaleValue {
  const r = (typeof o === 'object' && o !== null ? o : {}) as Row
  const t = pick(r, 'Text')
  return { level: num(pick(r, 'Scale')), text: typeof t === 'string' ? t : '' }
}
export function parseScales(j: unknown): ScaleDay[] {
  if (typeof j !== 'object' || j === null) return []
  const entries: [string, unknown][] = Array.isArray(j) ? j.map((v, i) => [String(i), v]) : Object.entries(j)
  const out: ScaleDay[] = []
  for (const [k, v] of entries) {
    const key = Number(k)
    if (!Number.isInteger(key) || key < 0 || typeof v !== 'object' || v === null) continue
    const r = v as Row
    const S = (pick(r, 'S') ?? {}) as Row
    const R = (pick(r, 'R') ?? {}) as Row
    const date = pick(r, 'DateStamp')
    out.push({
      key,
      date: typeof date === 'string' ? date : '',
      G: scaleOf(pick(r, 'G')),
      S: { ...scaleOf(S), prob: num(pick(S, 'Prob')) },
      R: { ...scaleOf(R), minorProb: num(pick(R, 'MinorProb')), majorProb: num(pick(R, 'MajorProb')) },
    })
  }
  return out.sort((a, b) => a.key - b.key)
}

export interface Alert { id: string; issued: number; headline: string; code: string; message: string }
const HEAD = /^(ALERT|WARNING|WATCH|SUMMARY|EXTENDED WARNING|CANCEL \w+|CANCELLATION|CONTINUED ALERT|ADVISORY)\b.*$/m
export function parseAlerts(j: unknown): Alert[] {
  return toRows(j)
    .map((r, i) => {
      const msg = String(pick(r, 'message') ?? '').replace(/\r\n?/g, '\n').trim()
      const issued = parseTime(pick(r, 'issue_datetime', 'issue_time'))
      const code = (msg.match(/Message Code:\s*(\S+)/) ?? [])[1] ?? String(pick(r, 'product_id') ?? '')
      const head = (msg.match(HEAD) ?? [])[0] ?? msg.split('\n').find((l) => l.trim()) ?? ''
      return { id: `${code}-${issued}-${i}`, issued, headline: head.trim(), code, message: msg }
    })
    .filter((a): a is Alert => a.issued !== null && a.message !== '')
    .sort((a, b) => b.issued - a.issued)
}
