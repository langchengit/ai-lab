import { useEffect, useMemo, useState } from 'react'
import s from './warning-board.module.css'

interface Alert {
  id: string; event: string; severity: string; urgency: string; headline: string | null; areaDesc: string
  sent: string; expires: string | null; ends: string | null; senderName: string; ugc: string[]
}
type Load = { state: 'loading' } | { state: 'error'; msg: string } | { state: 'ok'; alerts: Alert[]; at: Date }

const API = 'https://api.weather.gov/alerts/active?status=actual&message_type=alert,update'
const SEV = ['Extreme', 'Severe', 'Moderate', 'Minor', 'Unknown']
// a tile grid of the states: [code, column, row]
const TILES: [string, number, number][] = [
  ['AK', 0, 0], ['ME', 11, 0], ['VT', 10, 1], ['NH', 11, 1],
  ['WA', 0, 2], ['ID', 1, 2], ['MT', 2, 2], ['ND', 3, 2], ['MN', 4, 2], ['IL', 5, 2], ['WI', 6, 2], ['MI', 7, 2], ['NY', 8, 2], ['RI', 9, 2], ['MA', 10, 2],
  ['OR', 0, 3], ['NV', 1, 3], ['WY', 2, 3], ['SD', 3, 3], ['IA', 4, 3], ['IN', 5, 3], ['OH', 6, 3], ['PA', 7, 3], ['NJ', 8, 3], ['CT', 9, 3],
  ['CA', 0, 4], ['UT', 1, 4], ['CO', 2, 4], ['NE', 3, 4], ['MO', 4, 4], ['KY', 5, 4], ['WV', 6, 4], ['VA', 7, 4], ['MD', 8, 4], ['DE', 9, 4],
  ['AZ', 1, 5], ['NM', 2, 5], ['KS', 3, 5], ['AR', 4, 5], ['TN', 5, 5], ['NC', 6, 5], ['SC', 7, 5], ['DC', 8, 5],
  ['OK', 3, 6], ['LA', 4, 6], ['MS', 5, 6], ['AL', 6, 6], ['GA', 7, 6],
  ['HI', 0, 7], ['TX', 3, 7], ['FL', 8, 7], ['PR', 10, 7],
]
const STATES = new Set(TILES.map((t) => t[0]))
const when = (iso: string | null) => {
  if (!iso) return 'until further notice'
  const d = new Date(iso)
  return d.toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })
}

export default function WarningBoard() {
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [state, setState] = useState<string | null>(null)
  const [event, setEvent] = useState<string | null>(null)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    const ctl = new AbortController()
    fetch(API, { signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`The weather service answered ${r.status}.`); return r.json() })
      .then((j: { features: { properties: Record<string, unknown> }[] }) => {
        const alerts: Alert[] = j.features.map((f) => {
          const p = f.properties as Record<string, unknown>
          const geo = (p.geocode as { UGC?: string[] } | undefined)?.UGC ?? []
          return {
            id: String(p['@id'] ?? p.id ?? ''), event: String(p.event ?? 'Alert'), severity: String(p.severity ?? 'Unknown'), urgency: String(p.urgency ?? ''),
            headline: (p.headline as string | null) ?? null, areaDesc: String(p.areaDesc ?? ''), sent: String(p.sent ?? ''),
            expires: (p.expires as string | null) ?? null, ends: (p.ends as string | null) ?? null, senderName: String(p.senderName ?? ''), ugc: geo,
          }
        })
        setLoad({ state: 'ok', alerts, at: new Date() })
      })
      .catch((e: unknown) => { if (!ctl.signal.aborted) setLoad({ state: 'error', msg: e instanceof Error ? e.message : 'The request failed.' }) })
    return () => ctl.abort()
  }, [tries])

  const alerts = useMemo(() => (load.state === 'ok' ? load.alerts : []), [load])
  const statesOf = (a: Alert) => [...new Set(a.ugc.map((u) => u.slice(0, 2)).map((c) => (STATES.has(c) ? c : 'Marine')))]
  const byState = useMemo(() => {
    const m = new Map<string, number>()
    for (const a of alerts) for (const st of statesOf(a)) m.set(st, (m.get(st) ?? 0) + 1)
    return m
  }, [alerts])
  const byEvent = useMemo(() => {
    const m = new Map<string, { n: number; sev: number }>()
    for (const a of alerts) {
      const e = m.get(a.event) ?? { n: 0, sev: 9 }
      e.n++
      e.sev = Math.min(e.sev, SEV.indexOf(a.severity) < 0 ? 4 : SEV.indexOf(a.severity))
      m.set(a.event, e)
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n)
  }, [alerts])
  const max = Math.max(1, ...byState.values())
  const shown = alerts
    .filter((a) => (!state || statesOf(a).includes(state)) && (!event || a.event === event))
    .sort((a, b) => (SEV.indexOf(a.severity) - SEV.indexOf(b.severity)) || a.event.localeCompare(b.event))
  const topEvents = byEvent.slice(0, 14)
  const evMax = Math.max(1, ...topEvents.map((e) => e[1].n))

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Live from the US National Weather Service</p>
        <h1 className={s.title}>Warning Board</h1>
        <p className={s.lede}>
          Every weather warning, watch and advisory in force across the United States right now, read from the National Weather Service alerts feed when you open this page.
        </p>
        <p className={s.stamp}>
          {load.state === 'ok' ? <>Fetched {load.at.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} · {alerts.length} alerts in force</> : load.state === 'loading' ? 'Fetching the feed…' : 'Feed unavailable'}
          {' '}<button type="button" onClick={() => { setLoad({ state: 'loading' }); setTries((t) => t + 1) }}>Refresh</button>
        </p>
      </header>

      {load.state === 'error' && (
        <p className={s.err}>Could not read the alerts feed. {load.msg} The feed is at <a href="https://api.weather.gov/alerts/active">api.weather.gov/alerts/active</a>, or see <a href="https://www.weather.gov/">weather.gov</a>.</p>
      )}

      {load.state === 'ok' && (
        <>
          <section className={s.top}>
            <div className={s.mapBox}>
              <h2 className={s.h2}>Alerts by state</h2>
              <div className={s.map} role="group" aria-label="Choose a state">
                {TILES.map(([c, x, y]) => {
                  const n = byState.get(c) ?? 0
                  const k = n / max
                  return (
                    <button
                      key={c} type="button" className={s.tile} data-on={state === c ? '1' : '0'} data-hot={k > 0.5 ? '1' : '0'}
                      style={{ gridColumn: x + 1, gridRow: y + 1, background: n ? `rgba(179, 38, 30, ${0.12 + k * 0.88})` : undefined }}
                      onClick={() => setState(state === c ? null : c)} aria-pressed={state === c} aria-label={`${c}: ${n} alerts`}
                    >
                      <b>{c}</b><span>{n || ''}</span>
                    </button>
                  )
                })}
              </div>
              <p className={s.small}>Coastal and lake waters: {byState.get('Marine') ?? 0} alerts. An alert covering several states counts in each.</p>
            </div>
            <div className={s.evBox}>
              <h2 className={s.h2}>Most common</h2>
              <ol className={s.events}>
                {topEvents.map(([e, v]) => (
                  <li key={e}>
                    <button type="button" data-on={event === e ? '1' : '0'} onClick={() => setEvent(event === e ? null : e)} aria-pressed={event === e}>
                      <span className={s.evName}>{e}</span>
                      <span className={s.bar}><i data-sev={v.sev} style={{ width: `${(v.n / evMax) * 100}%` }} /></span>
                      <span className={s.evN}>{v.n}</span>
                    </button>
                  </li>
                ))}
              </ol>
              {byEvent.length > topEvents.length && <p className={s.small}>And {byEvent.length - topEvents.length} other kinds of alert.</p>}
            </div>
          </section>

          <section className={s.list}>
            <h2 className={s.h2}>
              {shown.length} alert{shown.length === 1 ? '' : 's'}{state ? ` touching ${state}` : ''}{event ? `, ${event.toLowerCase()}` : ''}, most severe first
              {(state || event) && <button type="button" className={s.clear} onClick={() => { setState(null); setEvent(null) }}>Show all</button>}
            </h2>
            {shown.length === 0 && <p className={s.small}>Nothing in force for this choice.</p>}
            <ul>
              {shown.slice(0, 150).map((a) => (
                <li key={a.id} className={s.item} data-sev={a.severity}>
                  <p className={s.ev}><span className={s.sev}>{a.severity}</span> {a.event}</p>
                  <p className={s.area}>{a.areaDesc}</p>
                  <p className={s.meta}>{a.senderName} · until {when(a.ends ?? a.expires)} · <a href={a.id}>full text</a></p>
                </li>
              ))}
            </ul>
            {shown.length > 150 && <p className={s.small}>Showing the first 150. Pick a state or a kind of alert to narrow the list.</p>}
          </section>
        </>
      )}

      <footer className={s.foot}>
        Source: <a href="https://www.weather.gov/documentation/services-web-api">National Weather Service API</a>, active alerts endpoint. The NWS is the official source; check <a href="https://www.weather.gov/">weather.gov</a> or local broadcasts before acting on any warning.
      </footer>
    </main>
  )
}
