import { useCallback, useEffect, useState } from 'react'
import s from './launch-board.module.css'
import { parseLaunches, type Launch } from './parse'

const API = 'https://ll.thespacedevs.com/2.2.0/launch'
const FEEDS = {
  upcoming: `${API}/upcoming/?limit=20&mode=normal`,
  previous: `${API}/previous/?limit=10&mode=normal`,
} as const
type FeedKey = keyof typeof FEEDS
const KEY = 'ai-lab:launch-board:'
const TTL = 15 * 60 * 1000

interface Feed {
  rows: Launch[] | null
  at: number | null // when the rows were fetched
  error: string | null
  loading: boolean
}
const EMPTY: Feed = { rows: null, at: null, error: null, loading: true }

function readCache(k: FeedKey): { at: number; rows: Launch[] } | null {
  try {
    const raw = localStorage.getItem(KEY + k)
    if (!raw) return null
    const v = JSON.parse(raw) as { at?: unknown; rows?: unknown }
    if (typeof v.at !== 'number' || !Array.isArray(v.rows)) return null
    return { at: v.at, rows: v.rows as Launch[] }
  } catch {
    return null
  }
}
function writeCache(k: FeedKey, at: number, rows: Launch[]) {
  try { localStorage.setItem(KEY + k, JSON.stringify({ at, rows })) } catch { /* storage full or blocked */ }
}

async function load(k: FeedKey, force: boolean, signal: AbortSignal): Promise<Feed> {
  const cached = readCache(k)
  if (cached && !force && Date.now() - cached.at < TTL) return { rows: cached.rows, at: cached.at, error: null, loading: false }
  const fail = (msg: string): Feed => ({ rows: cached?.rows ?? null, at: cached?.at ?? null, error: msg, loading: false })
  try {
    const r = await fetch(FEEDS[k], { signal })
    if (r.status === 429) return fail('Launch Library 2 says too many requests from this connection (HTTP 429). The free tier allows about 15 an hour.')
    if (!r.ok) return fail(`Launch Library 2 answered HTTP ${r.status}.`)
    const rows = parseLaunches(await r.json())
    if (rows.length === 0) return fail('The response had no launches this page could read.')
    const at = Date.now()
    writeCache(k, at, rows)
    return { rows, at, error: null, loading: false }
  } catch (e) {
    if (signal.aborted) return EMPTY
    return fail(e instanceof Error && e.message ? `Request failed: ${e.message}.` : 'Request failed.')
  }
}

/* ---------- formatting ---------- */
const p2 = (n: number) => String(n).padStart(2, '0')
const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
const localDate = (t: number) => { const d = new Date(t); return `${DAYS[d.getDay()]} ${p2(d.getDate())} ${MONTHS[d.getMonth()]}` }
const localTime = (t: number) => { const d = new Date(t); return `${p2(d.getHours())}:${p2(d.getMinutes())}` }
const utcTime = (t: number) => { const d = new Date(t); return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}Z` }
const utcFull = (t: number) => {
  const d = new Date(t)
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())} UTC`
}
const localFull = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`
}
function countdown(net: number, now: number): string {
  const diff = net - now
  const sign = diff > 0 ? '-' : '+'
  const sec = Math.floor(Math.abs(diff) / 1000)
  const d = Math.floor(sec / 86400)
  const h = Math.floor(sec / 3600) % 24
  const m = Math.floor(sec / 60) % 60
  const x = sec % 60
  const dd = d > 99 ? '99' : p2(d)
  return `T${sign}${dd} ${p2(h)}:${p2(m)}:${p2(x)}`
}

type Tone = 'go' | 'red' | 'dim' | 'plain'
function statusWord(l: Launch): { word: string; tone: Tone } {
  const a = (l.statusAbbrev || l.statusName).toLowerCase()
  if (a === 'go') return { word: 'GO', tone: 'go' }
  if (a.includes('flight')) return { word: 'FLYING', tone: 'go' }
  if (a === 'success' || a.includes('successful')) return { word: 'SUCCESS', tone: 'plain' }
  if (a.includes('partial')) return { word: 'PARTIAL', tone: 'red' }
  if (a.includes('fail')) return { word: 'FAILURE', tone: 'red' }
  if (a.includes('hold')) return { word: 'HOLD', tone: 'red' }
  if (a === 'tbc') return { word: 'TBC', tone: 'dim' }
  if (a === 'tbd') return { word: 'TBD', tone: 'dim' }
  return { word: (l.statusAbbrev || '----').toUpperCase().slice(0, 7), tone: 'dim' }
}

/* ---------- split-flap characters ---------- */
function Flap({ text, tone = 'plain', size = 'md' }: { text: string; tone?: Tone; size?: 'md' | 'lg' }) {
  const [prev, setPrev] = useState(text)
  const [mask, setMask] = useState('')
  if (text !== prev) {
    // store-previous-value pattern: only characters that changed get the one-shot flap
    let m = ''
    for (let i = 0; i < text.length; i++) m += prev[i] === text[i] ? '0' : '1'
    setPrev(text)
    setMask(m)
  }
  return (
    <span className={`${s.flap} ${s[tone]} ${size === 'lg' ? s.flapLg : ''}`}>
      <span className={s.sr}>{text.trim()}</span>
      {[...text].map((ch, i) =>
        mask[i] === '1'
          ? <span key={`${i}:${ch}`} className={`${s.tile} ${s.flip}`} aria-hidden="true">{ch === ' ' ? ' ' : ch}</span>
          : <span key={i} className={s.tile} aria-hidden="true">{ch === ' ' ? ' ' : ch}</span>,
      )}
    </span>
  )
}

/* ---------- pad map ---------- */
function PadMap({ lat, lon, label }: { lat: number; lon: number; label: string }) {
  const x = lon + 180
  const y = 90 - lat
  const lons = [-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150]
  const lats = [-60, -30, 0, 30, 60]
  return (
    <svg className={s.map} viewBox="-14 -6 388 196" role="img" aria-label={`Pad position ${label}`}>
      <rect x="0" y="0" width="360" height="180" className={s.mapFrame} />
      {lons.map((l) => <line key={`o${l}`} x1={l + 180} x2={l + 180} y1="0" y2="180" className={l === 0 ? s.mapMain : s.mapLine} />)}
      {lats.map((l) => <line key={`a${l}`} y1={90 - l} y2={90 - l} x1="0" x2="360" className={l === 0 ? s.mapMain : s.mapLine} />)}
      {lats.map((l) => <text key={`t${l}`} x="-3" y={90 - l + 2.5} className={s.mapTxt} textAnchor="end">{l === 0 ? '0' : `${Math.abs(l)}${l > 0 ? 'N' : 'S'}`}</text>)}
      {[-120, -60, 0, 60, 120].map((l) => <text key={`u${l}`} x={l + 180} y="188" className={s.mapTxt} textAnchor="middle">{l === 0 ? '0' : `${Math.abs(l)}${l > 0 ? 'E' : 'W'}`}</text>)}
      <line x1={x} x2={x} y1="0" y2="180" className={s.mapCross} />
      <line y1={y} y2={y} x1="0" x2="360" className={s.mapCross} />
      <circle cx={x} cy={y} r="4" className={s.mapDot} />
    </svg>
  )
}

const fmtCoord = (lat: number, lon: number) =>
  `${Math.abs(lat).toFixed(3)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(3)}°${lon >= 0 ? 'E' : 'W'}`

function Detail({ l }: { l: Launch }) {
  const rows: [string, string][] = [
    ['Vehicle', l.vehicleFull],
    ['Provider', l.provider],
    ['Orbit', l.orbit],
    ['NET, local', localFull(l.net)],
    ['NET, UTC', utcFull(l.net)],
    ['Window opens', l.windowStart !== null ? `${localFull(l.windowStart)} / ${utcFull(l.windowStart)}` : ''],
    ['Window closes', l.windowEnd !== null ? `${localFull(l.windowEnd)} / ${utcFull(l.windowEnd)}` : ''],
    ['Status', l.statusName],
    ['Pad', l.pad],
    ['Location', l.location],
    ['Coordinates', l.lat !== null && l.lon !== null ? fmtCoord(l.lat, l.lon) : ''],
  ]
  return (
    <div className={s.detail}>
      <div className={s.detailText}>
        <h3 className={s.detailTitle}>{l.mission || l.name}</h3>
        {l.webcastLive && <p className={s.live}>Webcast live now</p>}
        <p className={s.desc}>{l.missionDesc || 'No mission description in the record.'}</p>
        <dl className={s.facts}>
          {rows.filter(([, v]) => v).map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
        {l.url && <p className={s.small}><a href={l.url} target="_blank" rel="noreferrer">Launch Library 2 record (JSON)</a></p>}
      </div>
      <figure className={s.mapBox}>
        {l.lat !== null && l.lon !== null
          ? <PadMap lat={l.lat} lon={l.lon} label={fmtCoord(l.lat, l.lon)} />
          : <p className={s.small}>No pad coordinates in the record.</p>}
        <figcaption className={s.small}>Equirectangular grid, 30° spacing. Dot marks the pad.</figcaption>
      </figure>
    </div>
  )
}

function Board({ title, code, feed, now, open, onToggle }: {
  title: string; code: string; feed: Feed; now: number; open: string | null; onToggle: (id: string) => void
}) {
  return (
    <section className={s.board} aria-label={title}>
      <div className={s.boardHead}>
        <h2 className={s.h2}><span>{code}</span>{title}</h2>
        {feed.at !== null && <span className={s.fetched}>Fetched {localDate(feed.at)} {localTime(feed.at)}</span>}
      </div>
      {feed.error && (
        <p className={s.error} role="status">
          {feed.error} {feed.rows ? 'Showing the last copy this browser saved.' : 'No saved copy in this browser yet. Try again later.'}
        </p>
      )}
      {feed.loading && !feed.rows && <p className={s.wait}>Fetching from Launch Library 2</p>}
      {feed.rows && (
        <>
          <div className={`${s.grid} ${s.colHead}`} aria-hidden="true">
            <span>T-minus</span><span>Local / UTC</span><span>Vehicle</span><span>Mission</span>
            <span className={s.cProv}>Provider</span><span className={s.cPad}>Pad</span><span>Status</span>
          </div>
          <ul className={s.rows}>
            {feed.rows.map((l) => {
              const st = statusWord(l)
              const isOpen = open === code + l.id
              return (
                <li key={l.id} className={isOpen ? s.open : undefined}>
                  <button type="button" className={`${s.grid} ${s.row}`} aria-expanded={isOpen} onClick={() => onToggle(code + l.id)}>
                    <span className={s.cT}><Flap text={countdown(l.net, now)} tone={st.tone === 'dim' ? 'dim' : 'plain'} /></span>
                    <span className={s.cTime}>
                      <b>{localDate(l.net)} {localTime(l.net)}</b>
                      <i>{utcTime(l.net)}</i>
                    </span>
                    <span className={s.cVeh}>{l.vehicle}</span>
                    <span className={s.cMis}>{l.mission || 'Unnamed'}{l.webcastLive && <em className={s.liveTag}>Live</em>}</span>
                    <span className={s.cProv}>{l.provider}</span>
                    <span className={s.cPad}>{l.location || l.pad}</span>
                    <span className={s.cStat}><Flap text={st.word.padEnd(7, ' ')} tone={st.tone} /></span>
                  </button>
                  {isOpen && <Detail l={l} />}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}

export default function LaunchBoard() {
  const [up, setUp] = useState<Feed>(EMPTY)
  const [prev, setPrev] = useState<Feed>(EMPTY)
  const [now, setNow] = useState(() => Date.now())
  const [round, setRound] = useState({ n: 0, force: false })
  const [open, setOpen] = useState<string | null>(null)
  const [lastTry, setLastTry] = useState(0)

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    const ctl = new AbortController()
    load('upcoming', round.force, ctl.signal).then((f) => { if (!ctl.signal.aborted) setUp(f) })
    load('previous', round.force, ctl.signal).then((f) => { if (!ctl.signal.aborted) setPrev(f) })
    return () => ctl.abort()
  }, [round])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const toggle = useCallback((id: string) => setOpen((o) => (o === id ? null : id)), [])
  const oldest = Math.min(up.at ?? 0, prev.at ?? 0)
  const nextAllowed = oldest + TTL
  const canRefresh = !up.loading && !prev.loading && now >= nextAllowed && now - lastTry > 60_000
  const refresh = () => {
    setLastTry(Date.now())
    setUp((f) => ({ ...f, loading: true }))
    setPrev((f) => ({ ...f, loading: true }))
    setRound((r) => ({ n: r.n + 1, force: true }))
  }
  const lastAt = Math.max(up.at ?? 0, prev.at ?? 0)

  return (
    <main className={s.page}>
      <header className={s.head}>
        <div className={s.titleRow}>
          <h1 className={s.title}><Flap text="LAUNCH BOARD" size="lg" /></h1>
          <div className={s.clocks} aria-label="Current time">
            <div><span>Local</span><Flap text={`${localTime(now)}:${p2(new Date(now).getSeconds())}`} /></div>
            <div><span>UTC</span><Flap text={`${utcTime(now).slice(0, 5)}:${p2(new Date(now).getUTCSeconds())}`} /></div>
          </div>
        </div>
        <div className={s.dateline}>
          <p className={s.lede}>
            Orbital launches worldwide: the next 20 and the last 10. NET means no earlier than. Times are in your
            local zone with UTC beside them. Select a row for the mission, window and pad.
          </p>
          <div className={s.refresh}>
            <button type="button" className={s.btn} onClick={refresh} disabled={!canRefresh}>Refresh</button>
            <span className={s.small}>
              {up.loading || prev.loading ? 'Loading' : canRefresh ? 'Copy is over 15 minutes old' : `Kept for 15 min. Next refresh ${localTime(Math.max(nextAllowed, lastTry + 60_000))}`}
            </span>
          </div>
        </div>
      </header>

      <Board title="Departures" code="UP" feed={up} now={now} open={open} onToggle={toggle} />
      <Board title="Recent" code="LAST" feed={prev} now={now} open={open} onToggle={toggle} />

      <footer className={s.foot}>
        <p>
          Data: <a href="https://thespacedevs.com/llapi" target="_blank" rel="noreferrer">Launch Library 2</a> by{' '}
          <a href="https://thespacedevs.com" target="_blank" rel="noreferrer">The Space Devs</a>, API v2.2.0
          {lastAt > 0 ? `, fetched ${localFull(lastAt)} local (${utcFull(lastAt)})` : ''}. The free API allows about 15
          requests an hour, so this page keeps a copy in your browser for 15 minutes. Dates can move; check the provider before you travel.
        </p>
      </footer>
    </main>
  )
}
