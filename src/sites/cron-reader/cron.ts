// Cron expression parsing and next-run search. No DOM.
export interface Field { name: string; min: number; max: number; names?: string[] }
export const FIELDS: Field[] = [
  { name: 'minute', min: 0, max: 59 },
  { name: 'hour', min: 0, max: 23 },
  { name: 'day of month', min: 1, max: 31 },
  { name: 'month', min: 1, max: 12, names: ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'] },
  { name: 'day of week', min: 0, max: 7, names: ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] },
]
export const MACROS: Record<string, string> = {
  '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0',
  '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *',
}
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export interface Parsed { sets: boolean[][]; star: boolean[]; raw: string[]; expanded: string }

function val(tok: string, f: Field): number {
  const up = tok.toUpperCase()
  if (f.names) { const k = f.names.indexOf(up); if (k >= 0) return k + (f.min === 1 ? 1 : 0) }
  if (!/^\d+$/.test(tok)) throw new Error(`"${tok}" is not a number in the ${f.name} field`)
  const n = +tok
  if (n < f.min || n > f.max) throw new Error(`${n} is outside ${f.min} to ${f.max} in the ${f.name} field`)
  return n
}

export function parseField(src: string, f: Field): boolean[] {
  const set = new Array(f.max + 1).fill(false)
  if (src === '') throw new Error(`The ${f.name} field is empty`)
  for (const part of src.split(',')) {
    const [range, stepS] = part.split('/')
    if (part.split('/').length > 2) throw new Error(`"${part}" has two steps in the ${f.name} field`)
    const step = stepS === undefined ? 1 : +stepS
    if (stepS !== undefined && (!/^\d+$/.test(stepS) || step < 1)) throw new Error(`"/${stepS}" is not a step in the ${f.name} field`)
    let lo: number, hi: number
    if (range === '*') { lo = f.min; hi = f.name === 'day of week' ? 6 : f.max }
    else if (range.includes('-')) {
      const [a, b] = range.split('-')
      lo = val(a, f); hi = val(b, f)
      if (hi < lo) throw new Error(`The range ${range} runs backwards in the ${f.name} field`)
    } else { lo = val(range, f); hi = stepS !== undefined ? (f.name === 'day of week' ? 6 : f.max) : lo }
    for (let v = lo; v <= hi; v += step) set[v] = true
  }
  if (f.name === 'day of week' && set[7]) { set[0] = true; set[7] = false }
  return set
}

export function parse(expr: string): Parsed {
  let e = expr.trim().replace(/\s+/g, ' ')
  const macro = MACROS[e.toLowerCase()]
  if (e.toLowerCase() === '@reboot') throw new Error('@reboot runs once when the machine starts, so it has no schedule to show')
  if (macro) e = macro
  const raw = e.split(' ')
  if (raw.length !== 5) throw new Error(`A cron line has 5 fields. This one has ${raw.length}`)
  const sets = raw.map((r, i) => parseField(r, FIELDS[i]))
  const star = raw.map((r) => r === '*' || r === '*/1')
  return { sets, star, raw, expanded: e }
}

// ---------- English ----------
function runs(set: boolean[], lo: number, hi: number) {
  const out: [number, number][] = []
  for (let v = lo; v <= hi; v++) if (set[v]) { const last = out[out.length - 1]; if (last && last[1] === v - 1) last[1] = v; else out.push([v, v]) }
  return out
}
function list(items: string[]) {
  if (items.length <= 1) return items.join('')
  return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1]
}
function stepOf(raw: string) { const m = raw.match(/^(\*|\d+)\/(\d+)$/); return m ? +m[2] : 0 }
const two = (n: number) => String(n).padStart(2, '0')

export function describe(p: Parsed): string {
  const [mi, ho, dm, mo, dw] = p.sets
  const [rmi, rho] = p.raw
  let time: string
  const mins = runs(mi, 0, 59), hrs = runs(ho, 0, 23)
  const minCount = mi.filter(Boolean).length, hrCount = ho.filter(Boolean).length
  if (p.star[0] && p.star[1]) time = 'Every minute'
  else if (p.star[0]) time = `Every minute of ${hrsText(hrs)}`
  else if (stepOf(rmi) && rmi.startsWith('*')) time = `Every ${stepOf(rmi)} minutes` + (p.star[1] ? '' : ` during ${hrsText(hrs)}`)
  else if (p.star[1]) time = minCount === 1 ? `At minute ${mins[0][0]} of every hour` : `At minutes ${list(mins.map(([a, b]) => (a === b ? String(a) : `${a} to ${b}`)))} of every hour`
  else if (minCount * hrCount <= 6) {
    const times: string[] = []
    for (let h = 0; h < 24; h++) if (ho[h]) for (let m = 0; m < 60; m++) if (mi[m]) times.push(`${two(h)}:${two(m)}`)
    time = `At ${list(times)}`
  } else if (stepOf(rho) && rho.startsWith('*') && minCount === 1) time = `At minute ${mins[0][0]} of every ${stepOf(rho)}th hour`.replace('every 2th', 'every 2nd').replace('every 3th', 'every 3rd')
  else time = `At minute${minCount > 1 ? 's' : ''} ${list(mins.map(([a, b]) => (a === b ? String(a) : `${a} to ${b}`)))} past ${hrsText(hrs)}`
  const parts = [time]
  const domR = !p.star[2], dowR = !p.star[4]
  const dayText = (set: boolean[]) => list(runs(set, 0, 6).map(([a, b]) => (a === b ? DAYS[a] : b === a + 1 ? `${DAYS[a]} and ${DAYS[b]}` : `${DAYS[a]} to ${DAYS[b]}`)))
  const domText = (set: boolean[]) => {
    const r = runs(set, 1, 31)
    const st = stepOf(p.raw[2])
    if (st && p.raw[2].startsWith('*')) return `every ${st}th day of the month, counting from the 1st`
    return 'on day ' + list(r.map(([a, b]) => (a === b ? String(a) : `${a} to ${b}`))) + ' of the month'
  }
  const oneDay = runs(dm, 1, 31), oneMonth = runs(mo, 1, 12)
  if (domR && !dowR && oneDay.length === 1 && oneDay[0][0] === oneDay[0][1] && oneMonth.length === 1 && oneMonth[0][0] === oneMonth[0][1]) {
    parts.push(`on ${oneDay[0][0]} ${MONTHS[oneMonth[0][0] - 1]}`)
    return parts.join(', ') + '.'
  }
  if (domR && dowR) parts.push(`${domText(dm)}, and also every ${dayText(dw)}`)
  else if (domR) parts.push(domText(dm))
  else if (dowR) parts.push(dayText(dw).split(' and ').length > 1 || dayText(dw).includes(' to ') ? `on ${dayText(dw)}` : `every ${dayText(dw)}`)
  if (!p.star[3]) parts.push('in ' + list(runs(mo, 1, 12).map(([a, b]) => (a === b ? MONTHS[a - 1] : `${MONTHS[a - 1]} to ${MONTHS[b - 1]}`))))
  return parts.join(', ') + '.'
}
function hrsText(hrs: [number, number][]) {
  return list(hrs.map(([a, b]) => (a === b ? `${two(a)}:00 to ${two(a)}:59` : `${two(a)}:00 to ${two(b)}:59`))).replace(/^/, '')
}

// ---------- next runs in a time zone ----------
export interface Run { utc: number; wall: { y: number; mo: number; d: number; h: number; mi: number; dow: number } }
const fmts = new Map<string, Intl.DateTimeFormat>()
function wallOf(t: number, tz: string) {
  let f = fmts.get(tz)
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short' }); fmts.set(tz, f) }
  const o: Record<string, string> = {}
  for (const p of f.formatToParts(new Date(t))) o[p.type] = p.value
  return { y: +o.year, mo: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday) }
}
function dayMatch(p: Parsed, w: { mo: number; d: number; dow: number }) {
  if (!p.sets[3][w.mo]) return false
  const domR = !p.star[2], dowR = !p.star[4]
  const a = p.sets[2][w.d], b = p.sets[4][w.dow]
  if (domR && dowR) return a || b // classic cron: either day field can match
  return a && b
}
export function nextRuns(p: Parsed, from: number, tz: string, count: number, yearsLimit = 8): Run[] {
  const out: Run[] = []
  // start at the next whole minute, then walk hour by hour aligned to the zone's wall-clock hours
  let t = Math.ceil((from + 1) / 60000) * 60000
  const w0 = wallOf(t, tz)
  let hourStart = t - w0.mi * 60000
  const end = from + yearsLimit * 366 * 86400000
  while (out.length < count && hourStart < end) {
    const w = wallOf(hourStart, tz)
    if (w.mi !== 0) { hourStart -= w.mi * 60000; continue }
    if (dayMatch(p, w) && p.sets[1][w.h]) {
      for (let m = 0; m < 60 && out.length < count; m++) {
        if (!p.sets[0][m]) continue
        const at = hourStart + m * 60000
        if (at < t) continue
        out.push({ utc: at, wall: { ...w, mi: m } })
      }
      hourStart += 3600000
    } else if (!dayMatch(p, w)) {
      // skip to the next wall-clock midnight
      hourStart += (24 - w.h) * 3600000
      const w2 = wallOf(hourStart, tz)
      if (w2.h !== 0) hourStart -= ((w2.h + 12) % 24 - 12) * 3600000
    } else hourStart += 3600000
    t = Math.max(t, from)
  }
  return out
}
