import { useEffect, useMemo, useState } from 'react'
import s from './wall-planner.module.css'

const KEY = 'ai-lab:wall-planner:'
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WD = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const MARKS = ['', 'a', 'b', 'c'] as const
const MARK_NAME = { a: 'Red', b: 'Blue', c: 'Hatched' }

// Anonymous Gregorian algorithm for Easter Sunday
function easter(y: number) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(Date.UTC(y, month - 1, day))
}
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d))
const dow = (d: Date) => d.getUTCDay()
function nthMonday(y: number, m: number, n: number) { const first = utc(y, m, 1); const off = (8 - dow(first)) % 7; return utc(y, m, 1 + off + (n - 1) * 7) }
function mondayBefore(y: number, m: number, d: number) { const t = utc(y, m, d); const back = ((dow(t) + 6) % 7) || 7; return utc(y, m, d - back) }
const key = (d: Date) => d.toISOString().slice(0, 10)

// Ontario public holidays under the Employment Standards Act, plus the Civic Holiday, which is not one.
function holidays(y: number): Map<string, { name: string; stat: boolean }> {
  const h = new Map<string, { name: string; stat: boolean }>()
  const add = (d: Date, name: string, stat = true) => h.set(key(d), { name, stat })
  add(utc(y, 0, 1), "New Year's Day")
  add(nthMonday(y, 1, 3), 'Family Day')
  const e = easter(y)
  add(new Date(e.getTime() - 2 * 864e5), 'Good Friday')
  add(mondayBefore(y, 4, 25), 'Victoria Day')
  add(utc(y, 6, 1), 'Canada Day')
  add(nthMonday(y, 7, 1), 'Civic Holiday', false)
  add(nthMonday(y, 8, 1), 'Labour Day')
  add(nthMonday(y, 9, 2), 'Thanksgiving')
  add(utc(y, 11, 25), 'Christmas Day')
  add(utc(y, 11, 26), 'Boxing Day')
  return h
}
// ISO 8601 week number
function isoWeek(d: Date) {
  const t = new Date(d.getTime())
  const day = (dow(t) + 6) % 7
  t.setUTCDate(t.getUTCDate() - day + 3)
  const firstThu = new Date(Date.UTC(t.getUTCFullYear(), 0, 4))
  return 1 + Math.round(((t.getTime() - firstThu.getTime()) / 864e5 - 3 + ((dow(firstThu) + 6) % 7)) / 7)
}

export default function WallPlanner() {
  const [year, setYear] = useState(2027)
  const [showHol, setShowHol] = useState(true)
  const [showWeeks, setShowWeeks] = useState(true)
  const [pen, setPen] = useState<'a' | 'b' | 'c'>('a')
  const [marks, setMarks] = useState<Record<string, string>>({})

  useEffect(() => {
    try { const raw = localStorage.getItem(KEY + 'marks'); if (raw) setMarks(JSON.parse(raw)) } catch { /* no storage */ }
  }, [])
  const save = (m: Record<string, string>) => { setMarks(m); try { localStorage.setItem(KEY + 'marks', JSON.stringify(m)) } catch { /* no storage */ } }

  const hol = useMemo(() => holidays(year), [year])
  const holList = useMemo(() => [...hol.entries()].sort(), [hol])
  const days = (m: number) => new Date(Date.UTC(year, m + 1, 0)).getUTCDate()
  const count = Object.keys(marks).filter((k) => k.startsWith(String(year))).length

  const toggle = (k: string) => {
    const n = { ...marks }
    if (n[k] === pen) delete n[k]; else n[k] = pen
    save(n)
  }
  const clearYear = () => { const n: Record<string, string> = {}; for (const k of Object.keys(marks)) if (!k.startsWith(String(year))) n[k] = marks[k]; save(n) }

  return (
    <main className={s.page}>
      <header className={s.head}>
        <div>
          <p className={s.kicker}>Year planner</p>
          <h1 className={s.title}>{year}</h1>
        </div>
        <div className={s.tools}>
          <div className={s.group} role="group" aria-label="Year">
            <button onClick={() => setYear(year - 1)} aria-label="Previous year">←</button>
            <span className={s.yr}>{year}</span>
            <button onClick={() => setYear(year + 1)} aria-label="Next year">→</button>
          </div>
          <label className={s.tog}><input type="checkbox" checked={showHol} onChange={(e) => setShowHol(e.target.checked)} /> Ontario holidays</label>
          <label className={s.tog}><input type="checkbox" checked={showWeeks} onChange={(e) => setShowWeeks(e.target.checked)} /> Week numbers</label>
          <div className={s.group} role="group" aria-label="Marker">
            {(['a', 'b', 'c'] as const).map((p) => (
              <button key={p} aria-pressed={pen === p} onClick={() => setPen(p)}><i className={s.sw} data-m={p} /> {MARK_NAME[p]}</button>
            ))}
          </div>
          <button onClick={() => window.print()}>Print</button>
        </div>
      </header>
      <p className={s.help}>Click a day to mark it with the chosen pen; click again to clear. Marks stay in this browser. {count > 0 && <button className={s.link} onClick={clearYear}>Clear {count} marks in {year}</button>}</p>

      <div className={s.scroll}>
        <table className={s.grid}>
          <thead>
            <tr>{MONTHS.map((m) => <th key={m} scope="col" colSpan={2}>{m.slice(0, 3)}</th>)}</tr>
          </thead>
          <tbody>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
              <tr key={d}>
                {MONTHS.map((_, m) => {
                  if (d > days(m)) return <td key={m} colSpan={2} className={s.none} />
                  const dt = utc(year, m, d)
                  const k = key(dt)
                  const w = dow(dt)
                  const h = showHol ? hol.get(k) : undefined
                  const mk = marks[k]
                  return [
                    <td key={m + 'a'} className={`${s.wd} ${w === 0 || w === 6 ? s.we : ''}`}>{WD[w]}</td>,
                    <td key={m + 'b'} className={`${s.day} ${w === 0 || w === 6 ? s.we : ''} ${h ? (h.stat ? s.hol : s.civic) : ''}`} data-m={mk || undefined}>
                      <button onClick={() => toggle(k)} aria-label={`${MONTHS[m]} ${d}${h ? ', ' + h.name : ''}${mk ? ', marked ' + MARK_NAME[mk as 'a'] : ''}`}>
                        <b>{d}</b>
                        {showWeeks && w === 1 && <span className={s.wk}>{isoWeek(dt)}</span>}
                        {h && <span className={s.hn}>{h.name}</span>}
                      </button>
                    </td>,
                  ]
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showHol && (
        <section className={s.legend}>
          <h2>Ontario public holidays, {year}</h2>
          <ul>
            {holList.map(([k, h]) => (
              <li key={k}><span>{new Date(k + 'T12:00:00Z').toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })}</span> {h.name}{!h.stat && ' (not a public holiday under the ESA; many employers give it)'}</li>
            ))}
          </ul>
          <p>Dates follow the rules in Ontario's Employment Standards Act, 2000: Easter by the Gregorian computus, Family Day on the third Monday of February, Victoria Day on the Monday before May 25. Week numbers are ISO 8601, counted from the week with the year's first Thursday. Source: <a href="https://www.ontario.ca/document/your-guide-employment-standards-act-0/public-holidays">Ontario, Your guide to the Employment Standards Act: public holidays</a>.</p>
        </section>
      )}
    </main>
  )
}
void MARKS
