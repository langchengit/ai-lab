import { useEffect, useMemo, useRef, useState } from 'react'
import s from './meeting-meter.module.css'

type Per = 'hour' | 'year'
type Row = { id: number; role: string; count: string; rate: string; per: Per }
type Setup = { name: string; currency: string; mult: string; hours: string; rows: Row[] }
type Session = { base: number; startedAt: number | null; firstStart: number | null; endedAt: number | null }

const KEY_SETUP = 'ai-lab:meeting-meter:setup'
const KEY_SESSION = 'ai-lab:meeting-meter:session'

const CURRENCIES = ['USD', 'CAD', 'EUR', 'GBP', 'AUD', 'CHF', 'JPY', 'INR', 'CNY', 'SEK', 'BRL', 'MXN']

const DEFAULT_SETUP: Setup = {
  name: 'Weekly sync',
  currency: 'USD',
  mult: '1.3',
  hours: '2080',
  rows: [
    { id: 1, role: 'Engineer', count: '4', rate: '130000', per: 'year' },
    { id: 2, role: 'Product manager', count: '1', rate: '140000', per: 'year' },
    { id: 3, role: 'Contract designer', count: '1', rate: '85', per: 'hour' },
  ],
}
const EMPTY_SESSION: Session = { base: 0, startedAt: null, firstStart: null, endedAt: null }

const num = (v: string) => {
  const n = Number(v.replace(/,/g, '').trim())
  return Number.isFinite(n) && n > 0 ? n : 0
}

function minorDigits(currency: string) {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2 } catch { return 2 }
}

function money(v: number, currency: string) {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency }).format(v) } catch { return v.toFixed(2) }
}

function clock(sec: number) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`
}

function timeOfDay(ms: number) {
  return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
}

function isSetup(v: unknown): v is Setup {
  const o = v as Setup
  return !!o && typeof o === 'object' && typeof o.currency === 'string' && Array.isArray(o.rows) &&
    o.rows.every((r) => r && typeof r.role === 'string' && typeof r.count === 'string' && typeof r.rate === 'string' && (r.per === 'hour' || r.per === 'year'))
}

function Drums({ text, lead }: { text: string; lead: number }) {
  // text is digits with one optional '.', lead = number of leading zeros shown dimmed
  const chars = text.split('')
  const digitIndex = chars.map((_, k) => chars.slice(0, k).filter((c) => c !== '.').length)
  return (
    <span className={s.drums} aria-hidden="true">
      {chars.map((ch, k) => {
        if (ch === '.') return <span key={`p${k}`} className={s.point} />
        const d = Number(ch)
        return (
          <span key={k} className={`${s.drum} ${digitIndex[k] < lead ? s.dim : ''}`}>
            <span className={s.strip} style={{ transform: `translateY(${-d * 10}%)` }}>
              {'0123456789'.split('').map((n) => <span key={n}>{n}</span>)}
            </span>
          </span>
        )
      })}
    </span>
  )
}

export default function MeetingMeter() {
  const [setup, setSetup] = useState<Setup>(DEFAULT_SETUP)
  const [session, setSession] = useState<Session>(EMPTY_SESSION)
  const [now, setNow] = useState(0)
  const loaded = useRef(false)
  const nextId = useRef(10)

  // Load saved setup and session after mount.
  useEffect(() => {
    try {
      const a = localStorage.getItem(KEY_SETUP)
      if (a) {
        const p = JSON.parse(a)
        if (isSetup(p)) {
          setSetup({ ...DEFAULT_SETUP, ...p })
          nextId.current = p.rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1
        }
      }
      const b = localStorage.getItem(KEY_SESSION)
      if (b) {
        const q = JSON.parse(b) as Session
        if (q && typeof q.base === 'number') setSession({ ...EMPTY_SESSION, ...q })
      }
    } catch { /* storage unavailable */ }
    setNow(Date.now())
    loaded.current = true
  }, [])

  useEffect(() => {
    if (!loaded.current) return
    try { localStorage.setItem(KEY_SETUP, JSON.stringify(setup)) } catch { /* ignore */ }
  }, [setup])
  useEffect(() => {
    if (!loaded.current) return
    try { localStorage.setItem(KEY_SESSION, JSON.stringify(session)) } catch { /* ignore */ }
  }, [session])

  const running = session.startedAt !== null
  const ended = session.endedAt !== null
  const started = session.firstStart !== null

  useEffect(() => {
    if (!running) return
    const t = window.setInterval(() => setNow(Date.now()), 200)
    return () => window.clearInterval(t)
  }, [running])

  const elapsedMs = session.base + (session.startedAt !== null ? Math.max(0, now - session.startedAt) : 0)
  const sec = Math.floor(elapsedMs / 1000)

  const mult = num(setup.mult) || 1
  const hours = num(setup.hours) || 2080
  const lines = useMemo(() => setup.rows.map((r) => {
    const c = Math.floor(num(r.count))
    const rate = num(r.rate)
    const hourly = r.per === 'year' ? rate / hours : rate
    return { ...r, c, hourly, perHour: c * hourly }
  }), [setup.rows, hours])
  const wagesPerHour = lines.reduce((a, l) => a + l.perHour, 0)
  const loadedPerHour = wagesPerHour * mult
  const people = lines.reduce((a, l) => a + l.c, 0)
  const cost = (loadedPerHour * sec) / 3600

  const minor = minorDigits(setup.currency)
  const scaled = Math.round(cost * 10 ** minor)
  const intDigits = Math.max(5, String(Math.floor(scaled / 10 ** minor)).length)
  const raw = String(scaled).padStart(intDigits + minor, '0')
  const drumText = minor > 0 ? `${raw.slice(0, intDigits)}.${raw.slice(intDigits)}` : raw
  const firstNonZero = raw.slice(0, intDigits).search(/[1-9]/)
  const lead = firstNonZero === -1 ? intDigits - 1 : firstNonZero
  const symbol = useMemo(() => {
    try {
      return new Intl.NumberFormat('en', { style: 'currency', currency: setup.currency }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? setup.currency
    } catch { return setup.currency }
  }, [setup.currency])

  const startPause = () => {
    const t = Date.now()
    setNow(t)
    setSession((x) => {
      if (x.endedAt !== null) return x
      if (x.startedAt !== null) return { ...x, base: x.base + (t - x.startedAt), startedAt: null }
      return { ...x, startedAt: t, firstStart: x.firstStart ?? t }
    })
  }
  const end = () => {
    const t = Date.now()
    setNow(t)
    setSession((x) => {
      if (x.firstStart === null || x.endedAt !== null) return x
      const base = x.startedAt !== null ? x.base + (t - x.startedAt) : x.base
      return { ...x, base, startedAt: null, endedAt: t }
    })
  }
  const reset = () => { setSession(EMPTY_SESSION); setNow(Date.now()) }

  const keys = useRef({ startPause, end })
  useEffect(() => { keys.current = { startPause, end } })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.tagName === 'BUTTON')) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); keys.current.startPause() }
      else if (e.key === 'e' || e.key === 'E') keys.current.end()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const locked = started
  const update = (id: number, patch: Partial<Row>) =>
    setSetup((x) => ({ ...x, rows: x.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) }))
  const addRow = () => setSetup((x) => ({ ...x, rows: [...x.rows, { id: nextId.current++, role: '', count: '1', rate: '', per: 'year' }] }))
  const removeRow = (id: number) => setSetup((x) => ({ ...x, rows: x.rows.filter((r) => r.id !== id) }))

  const status = ended ? 'Stopped' : running ? 'Hired' : started ? 'Paused' : 'Vacant'
  const fm = (v: number) => money(v, setup.currency)
  const durH = sec / 3600
  const wagesTotal = wagesPerHour * durH
  const receiptNo = session.firstStart !== null ? String(session.firstStart % 100000).padStart(5, '0') : '00000'

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Tariff 1 · per attendee hour</p>
        <h1>Meeting Meter</h1>
        <p className={s.lede}>Enter who is in the room and what they are paid, then start the meter. It adds the cost of everyone's time each second and prints a receipt when you stop.</p>
      </header>

      <div className={s.layout}>
        <section className={s.meterCol} aria-label="Meter">
          <div className={s.housing}>
            <div className={s.topRow}>
              <span className={s.brand}>Meeting meter</span>
              <span className={`${s.flag} ${running ? s.flagOn : ''}`}>{status}</span>
            </div>

            <div className={s.window}>
              <span className={s.windowLabel}>Fare <i>{setup.currency}</i></span>
              <div className={s.fareRow}>
                <span className={s.sym} aria-hidden="true">{symbol}</span>
                <Drums text={drumText} lead={lead} />
              </div>
              <span className={s.sr} aria-live="off">{fm(cost)}</span>
            </div>

            <div className={s.subRow}>
              <div className={s.small}>
                <span className={s.windowLabel}>Time</span>
                <b className={s.lcd}>{clock(sec)}</b>
              </div>
              <div className={s.small}>
                <span className={s.windowLabel}>Per minute</span>
                <b className={s.lcd}>{fm(loadedPerHour / 60)}</b>
              </div>
              <div className={s.small}>
                <span className={s.windowLabel}>Seats</span>
                <b className={s.lcd}>{people}</b>
              </div>
            </div>

            <div className={s.keys}>
              <button type="button" className={`${s.key} ${s.keyMain}`} onClick={startPause} disabled={ended || people === 0 || loadedPerHour === 0}>
                {running ? 'Pause' : started ? 'Resume' : 'Start'} <kbd>Space</kbd>
              </button>
              <button type="button" className={s.key} onClick={end} disabled={!started || ended}>
                End <kbd>E</kbd>
              </button>
              <button type="button" className={s.key} onClick={reset} disabled={!started}>
                Reset
              </button>
            </div>
          </div>
          <p className={s.rateLine}>
            {people} {people === 1 ? 'person' : 'people'} at {fm(loadedPerHour)} an hour, {fm(loadedPerHour / 60)} a minute, loaded ×{mult.toFixed(2)}.
          </p>

          {ended && (
            <div className={s.receiptWrap}>
              <article className={s.receipt} aria-label="Receipt">
                <p className={s.rcCenter}><b>MEETING METER</b><br />{setup.name.trim() || 'Untitled meeting'}</p>
                <p className={s.rcCenter}>
                  {new Date(session.firstStart ?? 0).toLocaleDateString('en-CA')} &nbsp; No. {receiptNo}<br />
                  {timeOfDay(session.firstStart ?? 0)} to {timeOfDay(session.endedAt ?? 0)}
                </p>
                <hr />
                <table className={s.rcTable}>
                  <tbody>
                    {lines.filter((l) => l.c > 0 && l.hourly > 0).map((l) => (
                      <tr key={l.id}>
                        <td>
                          {(l.role.trim() || 'Attendee').toUpperCase()}<br />
                          <span>{l.c} x {fm(l.hourly)}/h</span>
                        </td>
                        <td>{fm(l.perHour * durH)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <hr />
                <table className={s.rcTable}>
                  <tbody>
                    <tr><td>Wages</td><td>{fm(wagesTotal)}</td></tr>
                    <tr><td>Overhead {Math.round((mult - 1) * 100)}%</td><td>{fm(wagesTotal * (mult - 1))}</td></tr>
                    <tr className={s.rcTotal}><td>TOTAL</td><td>{fm(cost)}</td></tr>
                  </tbody>
                </table>
                <hr />
                <table className={s.rcTable}>
                  <tbody>
                    <tr><td>Duration</td><td>{clock(sec)}</td></tr>
                    <tr><td>Attendees</td><td>{people}</td></tr>
                    <tr><td>Per minute</td><td>{fm(loadedPerHour / 60)}</td></tr>
                    <tr><td>Person hours</td><td>{(people * durH).toFixed(2)}</td></tr>
                  </tbody>
                </table>
                <p className={s.rcCenter}>* * * THANK YOU * * *</p>
              </article>
              <div className={s.receiptKeys}>
                <button type="button" className={s.key} onClick={() => window.print()}>Print receipt</button>
                <button type="button" className={s.key} onClick={reset}>New meeting</button>
              </div>
            </div>
          )}
        </section>

        <section className={s.sheet} aria-labelledby="mm-setup">
          <h2 id="mm-setup">Rate card</h2>
          {locked && <p className={s.lockNote}>The rate card is locked while a meeting is on the meter. Reset to change it.</p>}
          <fieldset disabled={locked} className={s.fields}>
            <div className={s.topFields}>
              <label className={s.field}>
                <span>Meeting</span>
                <input value={setup.name} onChange={(e) => setSetup((x) => ({ ...x, name: e.target.value }))} maxLength={40} />
              </label>
              <label className={s.field}>
                <span>Currency</span>
                <select value={setup.currency} onChange={(e) => setSetup((x) => ({ ...x, currency: e.target.value }))}>
                  {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            </div>

            <table className={s.rows}>
              <thead>
                <tr><th scope="col">Role</th><th scope="col">Count</th><th scope="col">Pay</th><th scope="col">Per</th><th scope="col"><span className={s.sr}>Remove</span></th></tr>
              </thead>
              <tbody>
                {setup.rows.map((r, i) => (
                  <tr key={r.id}>
                    <td><input aria-label={`Role ${i + 1}`} value={r.role} placeholder="Role" onChange={(e) => update(r.id, { role: e.target.value })} maxLength={28} /></td>
                    <td><input aria-label={`Count ${i + 1}`} inputMode="numeric" value={r.count} onChange={(e) => update(r.id, { count: e.target.value })} className={s.numIn} /></td>
                    <td><input aria-label={`Pay ${i + 1}`} inputMode="decimal" value={r.rate} placeholder="0" onChange={(e) => update(r.id, { rate: e.target.value })} className={s.numIn} /></td>
                    <td>
                      <select aria-label={`Pay period ${i + 1}`} value={r.per} onChange={(e) => update(r.id, { per: e.target.value as Per })}>
                        <option value="year">Year</option>
                        <option value="hour">Hour</option>
                      </select>
                    </td>
                    <td><button type="button" className={s.remove} onClick={() => removeRow(r.id)} aria-label={`Remove row ${i + 1}`}>×</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button type="button" className={s.add} onClick={addRow} disabled={setup.rows.length >= 20}>+ Add role</button>

            <div className={s.topFields}>
              <label className={s.field}>
                <span>Loaded cost multiplier</span>
                <input inputMode="decimal" value={setup.mult} onChange={(e) => setSetup((x) => ({ ...x, mult: e.target.value }))} className={s.numIn} />
              </label>
              <label className={s.field}>
                <span>Paid hours per year</span>
                <input inputMode="numeric" value={setup.hours} onChange={(e) => setSetup((x) => ({ ...x, hours: e.target.value }))} className={s.numIn} />
              </label>
            </div>
          </fieldset>

          <div className={s.notes}>
            <p><b>Loaded cost.</b> An employee costs more than their pay: benefits, payroll taxes, equipment and office space come on top. The multiplier scales pay to cover that. Use 1 for pay only. 1.25 to 1.4 is a common rule of thumb for staff. Contractor rates usually include it already, so use 1 if the room is mostly contractors.</p>
            <p><b>Annual pay</b> is turned into an hourly rate by dividing by paid hours per year. 2080 is 40 hours over 52 weeks.</p>
            <p><b>Keys.</b> Space starts and pauses, E ends the meeting. The rate card and a running meter are kept in this browser, so a reload does not lose the count.</p>
          </div>
        </section>
      </div>
    </main>
  )
}
