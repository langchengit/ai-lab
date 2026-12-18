import { useEffect, useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { PLACES, type Place } from './cities'
import { N, SLOT, addDays, buildRow, dayLabel, dayNum, dowShort, fmtOff, hhmm, overlapRuns, rank, todayIn, validTz, zonedMidnight, type Kind, type Row } from './tz'
import s from './overlap.module.css'

interface City { name: string; tz: string; start: number; end: number }
const KEY = 'ai-lab:overlap:cities'
const MAX = 8
const DEFAULTS: City[] = [
  { name: 'Toronto', tz: 'America/Toronto', start: 540, end: 1020 },
  { name: "St. John's", tz: 'America/St_Johns', start: 540, end: 1020 },
  { name: 'London', tz: 'Europe/London', start: 540, end: 1020 },
  { name: 'Berlin', tz: 'Europe/Berlin', start: 540, end: 1020 },
]
const LENS = [2, 3, 4, 6, 8]
const KIND_TEXT: Record<Kind, string> = { work: 'working hours', edge: 'early or late', off: 'weekend', night: 'night' }

const cityId = (c: City) => c.tz + '|' + c.name
const clean = (n: string) => n.replace(/[~,]/g, ' ').trim().slice(0, 40)
const zoneName = (tz: string) => tz.split('/').pop()!.replace(/_/g, ' ')
const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const toMin = (v: string) => { const [h, m] = v.split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : 0 }
const okMin = (n: number) => Number.isInteger(n) && n >= 0 && n < 1440

function parseCities(v: string | null): City[] | null {
  if (!v) return null
  const out: City[] = []
  for (const part of v.split(',')) {
    const [tz, name, a, b] = part.split('~')
    const start = Number(a), end = Number(b)
    if (!tz || !validTz(tz) || !okMin(start) || !okMin(end)) continue
    const c = { tz, name: clean(name || zoneName(tz)) || zoneName(tz), start, end }
    if (!out.some((o) => cityId(o) === cityId(c))) out.push(c)
  }
  return out.length ? out.slice(0, MAX) : null
}
const encodeCities = (cs: City[]) => cs.map((c) => [c.tz, c.name, c.start, c.end].join('~')).join(',')

export default function Overlap() {
  const [cities, setCities] = useState<City[]>(DEFAULTS)
  const [date, setDate] = useState(() => todayIn('America/Toronto', Date.now()))
  const [sel, setSel] = useState<number | null>(null)
  const [len, setLen] = useState(4)
  const [skipWeekend, setSkipWeekend] = useState(true)
  const [query, setQuery] = useState('')
  const [zones, setZones] = useState<string[]>([])
  const [now, setNow] = useState<number | null>(null)
  const [copied, setCopied] = useState<'' | 'ok' | 'fail'>('')
  const [loaded, setLoaded] = useState(false)
  const id = useId()

  // load: URL hash first, then saved list
  useEffect(() => {
    const apply = () => {
      const p = new URLSearchParams(window.location.hash.slice(1))
      const fromHash = parseCities(p.get('c'))
      let list = fromHash
      if (!list) { try { list = parseCities(window.localStorage.getItem(KEY)) } catch { list = null } }
      const cs = list ?? DEFAULTS
      setCities(cs)
      const d = p.get('d')
      setDate(d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) ? d : todayIn(cs[0].tz, Date.now()))
      const t = Number(p.get('t')), l = Number(p.get('l'))
      setLen(LENS.includes(l) ? l : 4)
      setSel(p.has('t') && Number.isInteger(t) && t >= 0 && t < N ? t : null)
      setSkipWeekend(p.get('w') !== '0')
      setLoaded(true)
    }
    apply()
    window.addEventListener('hashchange', apply)
    const sv = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf
    try { if (sv) setZones(sv('timeZone')) } catch { /* older browser */ }
    setNow(Date.now())
    const iv = window.setInterval(() => setNow(Date.now()), 30000)
    return () => { window.removeEventListener('hashchange', apply); window.clearInterval(iv) }
  }, [])

  const t0 = useMemo(() => zonedMidnight(cities[0].tz, date), [cities, date])
  const rows: Row[] = useMemo(() => cities.map((c) => buildRow(c.tz, t0, c.start, c.end, skipWeekend)), [cities, t0, skipWeekend])
  const runs = useMemo(() => overlapRuns(rows), [rows])
  const best = useMemo(() => rank(rows, len, t0), [rows, len, t0])
  const start = Math.min(sel ?? best[0]?.start ?? 36, N - len)

  // save list and selection
  useEffect(() => {
    if (!loaded) return
    try { window.localStorage.setItem(KEY, encodeCities(cities)) } catch { /* storage blocked */ }
    const c = cities.map((x) => [x.tz, encodeURIComponent(x.name), x.start, x.end].join('~')).join(',')
    window.history.replaceState(null, '', `#c=${c}&d=${date}&t=${start}&l=${len}${skipWeekend ? '' : '&w=0'}`)
  }, [loaded, cities, date, start, len, skipWeekend])

  const homeDay = dayNum(date)
  const homeMin = (k: number) => rows[0].slots[Math.min(k, N - 1)].min + (k >= N ? SLOT : 0)

  const lines = cities.map((c, i) => {
    const a = rows[i].slots[start], b = rows[i].slots[start + len - 1]
    const off = a.dayNum - homeDay
    const kinds = rows[i].kinds.slice(start, start + len)
    const worst = (['night', 'off', 'edge', 'work'] as Kind[]).find((k) => kinds.includes(k)) ?? 'work'
    return { c, day: dayLabel(a.ymd), from: hhmm(a.min), to: hhmm(b.min + SLOT), off, worst, utc: fmtOff(a.off) }
  })
  const allWork = lines.every((l) => l.worst === 'work')

  const text = [
    `Meeting, ${len * SLOT} min`,
    ...lines.map((l) => `${l.c.name.padEnd(Math.max(...lines.map((x) => x.c.name.length)) + 2)}${l.day}  ${l.from} to ${l.to}${l.off ? ` (${l.off > 0 ? '+' : ''}${l.off} day)` : ''}`),
  ].join('\n')

  const copy = async () => {
    const full = text + '\n' + window.location.href
    try { await navigator.clipboard.writeText(full); setCopied('ok') } catch { setCopied('fail') }
    window.setTimeout(() => setCopied(''), 2500)
  }

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const k = Math.floor(((e.clientX - r.left) / r.width) * N)
    setSel(Math.max(0, Math.min(N - len, k)))
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 4 : 1
    let k = start
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') k += step
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') k -= step
    else if (e.key === 'Home') k = 0
    else if (e.key === 'End') k = N - len
    else return
    e.preventDefault()
    setSel(Math.max(0, Math.min(N - len, k)))
  }

  const update = (i: number, patch: Partial<City>) => setCities((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)))
  const remove = (i: number) => { setCities((cs) => cs.filter((_, j) => j !== i)); setSel(null) }
  const makeHome = (i: number) => {
    const c = cities[i]
    // keep the same instant in view: the new home's local date at the selected time
    setDate(rows[i].slots[start].ymd)
    setCities((cs) => [c, ...cs.filter((_, j) => j !== i)])
    setSel(null)
  }
  const add = (p: Place) => {
    const c: City = { name: p.name, tz: p.tz, start: 540, end: 1020 }
    if (cities.length >= MAX || cities.some((o) => cityId(o) === cityId(c))) return
    setCities((cs) => [...cs, c])
    setQuery('')
  }

  const results = useMemo(() => {
    const q = fold(query.trim())
    if (!q) return []
    const known = PLACES.filter((p) => validTz(p.tz) && (fold(p.name).includes(q) || fold(p.country).includes(q) || fold(p.tz).includes(q)))
    known.sort((a, b) => Number(!fold(a.name).startsWith(q)) - Number(!fold(b.name).startsWith(q)))
    const extra = zones.filter((z) => fold(z).includes(q.replace(/ /g, '_')) && !known.some((p) => p.tz === z)).slice(0, 4)
      .map((z) => ({ name: zoneName(z), country: 'Time zone', tz: z }))
    return [...known.slice(0, 8), ...extra]
  }, [query, zones])

  const nowK = now !== null ? (now - t0) / (SLOT * 60000) : -1
  const pct = (k: number) => `${(k / N) * 100}%`
  const dstNotes = cities.filter((_, i) => rows[i].dst).map((c) => c.name)

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Working hours timetable</p>
        <h1 className={s.title}>Overlap</h1>
        <p className={s.lede}>Each line is one city across the same 24 hours. White is working time. The ruled band is when everyone is at work. Click or drag on the board to set the meeting.</p>
      </header>

      <section className={s.bar} aria-label="Date and length">
        <div className={s.dateGroup}>
          <button type="button" onClick={() => { setDate(addDays(date, -1)); setSel(null) }} aria-label="Previous day">&lsaquo;</button>
          <label className={s.field}>
            <span>Date in {cities[0].name}</span>
            <input type="date" value={date} onChange={(e) => { if (e.target.value) { setDate(e.target.value); setSel(null) } }} />
          </label>
          <button type="button" onClick={() => { setDate(addDays(date, 1)); setSel(null) }} aria-label="Next day">&rsaquo;</button>
          <button type="button" className={s.today} onClick={() => { setDate(todayIn(cities[0].tz, Date.now())); setSel(null) }}>Today</button>
        </div>
        <label className={s.field}>
          <span>Length</span>
          <select value={len} onChange={(e) => setLen(Number(e.target.value))}>
            {LENS.map((l) => <option key={l} value={l}>{l * SLOT < 60 ? `${l * SLOT} min` : `${(l * SLOT) / 60} h`.replace('.5', '½')}</option>)}
          </select>
        </label>
        <label className={s.check}>
          <input type="checkbox" checked={skipWeekend} onChange={(e) => setSkipWeekend(e.target.checked)} />
          <span>No work on Saturday and Sunday</span>
        </label>
      </section>

      <div className={s.board} style={{ gridTemplateRows: `30px repeat(${cities.length}, var(--row))` }}>
        <div className={s.axisLabel} style={{ gridRow: 1 }}>{dayLabel(date)}</div>
        <div className={s.axis} style={{ gridRow: 1 }}>
        </div>
        {cities.map((c, i) => {
          const r = rows[i]
          const segs: { a: number; b: number; k: Kind }[] = []
          r.kinds.forEach((k, j) => { const last = segs[segs.length - 1]; if (last && last.k === k) last.b = j + 1; else segs.push({ a: j, b: j + 1, k }) })
          const hours: { a: number; b: number; h: number; day: string | null; kind: Kind }[] = []
          r.slots.forEach((l, j) => {
            if (l.min % 60 === 0) hours.push({ a: j, b: j + 4, h: l.min / 60, day: l.min === 0 || hours.length === 0 ? dowShort(l.dow) : null, kind: r.kinds[j] })
          })
          hours.forEach((h, j) => { h.b = Math.min(hours[j + 1]?.a ?? N, h.a + 4) })
          if (hours.length && hours[0].a > 0 && hours[0].h !== 0) hours[0].day = null
          const first = r.slots[0]
          return [
            <div key={cityId(c) + 'l'} className={s.rowLabel} style={{ gridRow: i + 2 }}>
              <b>{c.name}</b>
              <span>{fmtOff(first.off)}{i === 0 ? ' · home' : ''}</span>
            </div>,
            <div key={cityId(c) + 's'} className={s.strip} style={{ gridRow: i + 2 }} aria-hidden="true">
              {segs.map((g) => <i key={g.a} className={s[g.k]} style={{ left: pct(g.a), width: pct(g.b - g.a) }} />)}
              {hours.map((h) => (
                <span key={h.a} className={`${s.hour} ${h.h === 0 ? s.midnight : ''} ${h.h % 2 ? s.odd : ''}`} data-k={h.kind} style={{ left: pct(h.a), width: pct(h.b - h.a) }}>
                  {String(h.h).padStart(2, '0')}
                  {h.day && <em data-we={h.day === 'Sat' || h.day === 'Sun' ? '1' : '0'}>{h.day}</em>}
                </span>
              ))}
            </div>,
          ]
        })}
        <div
          className={s.over}
          style={{ gridRow: `1 / ${cities.length + 2}` }}
          role="slider"
          tabIndex={0}
          aria-label="Meeting start"
          aria-valuemin={0}
          aria-valuemax={N - len}
          aria-valuenow={start}
          aria-valuetext={`${hhmm(homeMin(start))} in ${cities[0].name}`}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pick(e) }}
          onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) pick(e) }}
          onKeyDown={onKey}
        >
          {runs.map(([a, b]) => (
            <div key={a} className={s.band} style={{ left: pct(a), width: pct(b - a) }}>
              <span>{hhmm(homeMin(a))} to {hhmm(homeMin(b - 1) + SLOT)}</span>
            </div>
          ))}
          {nowK >= 0 && nowK < N && <div className={s.now} style={{ left: pct(nowK) }} />}
          <div className={s.sel} style={{ left: pct(start), width: pct(len) }}>
            <span>{hhmm(homeMin(start))}</span>
          </div>
        </div>
      </div>

      <p className={s.shared} data-none={runs.length ? '0' : '1'}>
        {runs.length ? `Everyone is working ${runs.map(([a, b]) => `${hhmm(homeMin(a))} to ${hhmm(homeMin(b - 1) + SLOT)}`).join(' and ')} ${cities[0].name} time, ${(runs.reduce((n, [a, b]) => n + b - a, 0) * SLOT / 60).toString().replace('.5', '½').replace('.25', '¼').replace('.75', '¾')} h in all.` : 'No time on this date when everyone is in working hours. The best slots below keep the damage small.'}
      </p>
      <ul className={s.legend} aria-label="Key">
        <li><i className={s.work} />Working hours</li>
        <li><i className={s.edge} />Early or late, 07:00 to 22:00</li>
        <li><i className={s.off} />Weekend</li>
        <li><i className={s.night} />Night</li>
        <li><i className={s.bandKey} />Everyone working</li>
        <li><i className={s.selKey} />Meeting</li>
      </ul>
      {dstNotes.length > 0 && <p className={s.note}>Clocks change on this date in {dstNotes.join(', ')}. The board already accounts for it.</p>}

      <div className={s.split}>
        <section className={s.panel} aria-labelledby={id + 'm'}>
          <h2 id={id + 'm'} className={s.h2}>Meeting</h2>
          <p className={s.status} data-ok={allWork ? '1' : '0'}>
            {allWork ? 'Inside working hours in every city.' : `Outside working hours in ${lines.filter((l) => l.worst !== 'work').map((l) => l.c.name).join(', ')}.`}
          </p>
          <table className={s.dep}>
            <thead><tr><th>City</th><th>Day</th><th>Time</th><th /></tr></thead>
            <tbody>
              {lines.map((l) => (
                <tr key={cityId(l.c)} data-k={l.worst}>
                  <td><b>{l.c.name}</b><small>{l.utc}</small></td>
                  <td>{l.day}{l.off !== 0 && <span className={s.off1}>{l.off > 0 ? '+' : ''}{l.off}</span>}</td>
                  <td className={s.time}>{l.from}<small>to {l.to}</small></td>
                  <td className={s.kind}>{KIND_TEXT[l.worst]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className={s.copyRow}>
            <button type="button" className={s.primary} onClick={copy}>Copy as text</button>
            <span role="status">{copied === 'ok' ? 'Copied with a link to this board.' : copied === 'fail' ? 'Copy was blocked. Select the text below.' : ''}</span>
          </div>
          {copied === 'fail' && <textarea className={s.fallback} readOnly value={text} rows={lines.length + 1} aria-label="Meeting as text" />}
        </section>

        <section className={s.panel} aria-labelledby={id + 'b'}>
          <h2 id={id + 'b'} className={s.h2}>Best slots</h2>
          <p className={s.sub}>Ranked by how few people are outside their hours, and how far.</p>
          <ol className={s.best}>
            {best.map((b, n) => {
              const out = cities.map((c, i) => ({ c, k: rows[i].kinds.slice(b.start, b.start + len), m: rows[i].slots[b.start].min }))
                .filter((o) => o.k.some((k) => k !== 'work'))
              return (
                <li key={b.start}>
                  <button type="button" onClick={() => setSel(b.start)} aria-pressed={start === b.start}>
                    <span className={s.rank}>{n + 1}</span>
                    <span className={s.bt}>{hhmm(homeMin(b.start))}<small> to {hhmm(homeMin(b.start + len - 1) + SLOT)}</small></span>
                    <span className={s.bw}>{out.length === 0 ? 'Everyone in working hours' : out.map((o) => `${o.c.name} ${hhmm(o.m)}${o.k.includes('night') ? ' (night)' : ''}`).join(', ')}</span>
                  </button>
                </li>
              )
            })}
          </ol>
          <p className={s.sub}>Times in {cities[0].name}.</p>
        </section>
      </div>

      <section className={s.panel} aria-labelledby={id + 'c'}>
        <h2 id={id + 'c'} className={s.h2}>Cities <small>{cities.length} of {MAX}</small></h2>
        <table className={s.cities}>
          <thead><tr><th>City</th><th>Zone</th><th>Work from</th><th>Until</th><th /></tr></thead>
          <tbody>
            {cities.map((c, i) => (
              <tr key={cityId(c)}>
                <td className={s.cname}><b>{c.name}</b></td>
                <td className={s.zone}>{c.tz}</td>
                <td><input type="time" step={900} value={hhmm(c.start)} aria-label={`${c.name} work starts`} onChange={(e) => update(i, { start: toMin(e.target.value) })} /></td>
                <td><input type="time" step={900} value={hhmm(c.end)} aria-label={`${c.name} work ends`} onChange={(e) => update(i, { end: toMin(e.target.value) })} /></td>
                <td className={s.acts}>
                  {i > 0 ? <button type="button" onClick={() => makeHome(i)}>Make home</button> : <span className={s.homeTag}>Home</span>}
                  <button type="button" onClick={() => remove(i)} disabled={cities.length <= 1} aria-label={`Remove ${c.name}`}>Remove</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className={s.search}>
          <label className={s.field} htmlFor={id + 'q'}>
            <span>Add a city or IANA zone</span>
            <input
              id={id + 'q'}
              value={query}
              disabled={cities.length >= MAX}
              placeholder={cities.length >= MAX ? 'Eight cities is the limit' : 'Lisbon, Japan, Asia/Kathmandu'}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) add(results[0]) }}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          {results.length > 0 && (
            <ul className={s.results}>
              {results.map((p) => {
                const has = cities.some((c) => c.tz === p.tz && c.name === p.name)
                return (
                  <li key={p.tz + p.name}>
                    <button type="button" onClick={() => add(p)} disabled={has}>
                      <b>{p.name}</b><span>{p.country}</span><code>{p.tz}</code>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {query.trim() !== '' && results.length === 0 && <p className={s.sub}>No city or zone matches that.</p>}
        </div>
      </section>

      <footer className={s.foot}>
        Offsets and daylight saving rules come from your browser's own time zone database through Intl.DateTimeFormat, in 15 minute steps, so zones like India, Nepal and Newfoundland line up. The link in the address bar holds the whole board.
      </footer>
    </main>
  )
}
