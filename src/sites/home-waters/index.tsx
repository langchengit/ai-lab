import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { DEFAULT_ROOMS, forecast, type Line } from './forecast'
import { H, W, layout } from './layout'
import s from './home-waters.module.css'

const KEY = 'ai-lab:home-waters:rooms'
const TZ = 'America/Toronto'
const MAX_ROOMS = 14

function todayKey() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}
function shift(key: string, days: number) {
  const d = new Date(key + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}
const longDate = (key: string) => {
  const d = new Date(key + 'T12:00:00Z')
  const o = (x: Intl.DateTimeFormatOptions) => d.toLocaleDateString('en-GB', { ...x, timeZone: 'UTC' })
  return `${o({ weekday: 'long' })} ${o({ day: 'numeric', month: 'long', year: 'numeric' })}`
}

export default function HomeWaters() {
  const [today] = useState(todayKey)
  const [offset, setOffset] = useState(0)
  const [rooms, setRooms] = useState<string[]>(DEFAULT_ROOMS)
  const [draft, setDraft] = useState('')
  const [active, setActive] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [canSpeak, setCanSpeak] = useState(false)
  const loaded = useRef(false)
  const id = useId()

  const dateKey = shift(today, offset)
  const fc = useMemo(() => forecast(dateKey, rooms.length ? rooms : ['House'], longDate(dateKey)), [dateKey, rooms])

  useEffect(() => {
    setCanSpeak(typeof window !== 'undefined' && 'speechSynthesis' in window)
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
      if (Array.isArray(v) && v.every((x) => typeof x === 'string') && v.length) setRooms(v.slice(0, MAX_ROOMS))
    } catch { /* ignore */ }
    loaded.current = true
    return () => { try { window.speechSynthesis?.cancel() } catch { /* ignore */ } }
  }, [])
  useEffect(() => {
    if (!loaded.current) return
    try { localStorage.setItem(KEY, JSON.stringify(rooms)) } catch { /* ignore */ }
  }, [rooms])

  const stop = () => {
    try { window.speechSynthesis.cancel() } catch { /* ignore */ }
    setReading(false); setActive(null)
  }
  // a new day or new rooms make a new bulletin, so stop reading the old one
  useEffect(() => { if (loaded.current) stop() }, [dateKey, rooms])

  const read = () => {
    const syn = window.speechSynthesis
    syn.cancel()
    const voices = syn.getVoices()
    const voice = voices.find((v) => v.lang === 'en-GB') ?? voices.find((v) => v.lang.startsWith('en'))
    setReading(true)
    fc.lines.forEach((l, i) => {
      const u = new SpeechSynthesisUtterance(l.label ? `${l.label}. ${l.text}` : l.text)
      if (voice) u.voice = voice
      u.lang = voice?.lang ?? 'en-GB'
      u.rate = 0.8; u.pitch = 0.95
      u.onstart = () => setActive(l.id)
      if (i === fc.lines.length - 1) u.onend = () => { setActive(null); setReading(false) }
      u.onerror = (e) => { if (e.error !== 'interrupted' && e.error !== 'canceled') { setActive(null); setReading(false) } }
      syn.speak(u)
    })
  }

  const addRoom = () => {
    const name = draft.trim().replace(/\s+/g, ' ').slice(0, 28)
    if (!name || rooms.length >= MAX_ROOMS || rooms.some((r) => r.toLowerCase() === name.toLowerCase())) return
    setRooms([...rooms, name]); setDraft('')
  }
  const rename = (i: number, v: string) => setRooms(rooms.map((r, j) => (j === i ? v.slice(0, 28) : r)))
  const tidy = () => setRooms((rs) => {
    const seen = new Set<string>()
    return rs.map((r) => r.trim().replace(/\s+/g, ' ')).filter((r) => r && !seen.has(r.toLowerCase()) && seen.add(r.toLowerCase()))
  })
  const move = (i: number, d: number) => {
    const j = i + d
    if (j < 0 || j >= rooms.length) return
    const n = [...rooms]; [n[i], n[j]] = [n[j], n[i]]; setRooms(n)
  }

  const activeLine = fc.lines.find((l) => l.id === active)
  const lit = activeLine?.kind === 'area' || activeLine?.kind === 'station' ? activeLine.rooms ?? [] : []

  return (
    <main className={s.page}>
      <header className={s.mast}>
        <div className={s.cartouche}>
          <p className={s.kicker}>Household Weather Office · Chart HW 1</p>
          <h1 className={s.title}>Home Waters</h1>
          <p className={s.subtitle}>A sea area forecast for the rooms of your house, issued four times a day</p>
        </div>
        <div className={s.listing}>
          <p className={s.issue}>No. {Math.max(1, Math.round((Date.parse(dateKey) - Date.parse('2026-01-01')) / 864e5) + 1)} · {longDate(dateKey)}</p>
          <div className={s.controls}>
            <button type="button" onClick={() => setOffset(offset - 1)}>← Previous day</button>
            <button type="button" onClick={() => setOffset(0)} disabled={offset === 0}>Today</button>
            <button type="button" onClick={() => setOffset(offset + 1)} disabled={offset >= 0}>Next day →</button>
          </div>
          <div className={s.controls}>
            <button type="button" className={s.primary} onClick={read} disabled={!canSpeak || reading}>Read it</button>
            <button type="button" onClick={stop} disabled={!reading}>Stop</button>
            {!canSpeak && <span className={s.note}>This browser has no speech voice.</span>}
          </div>
        </div>
      </header>

      <div className={s.grid}>
        <section className={s.bulletin} aria-label="Forecast" aria-live="off">
          {fc.lines.map((l) => <Row key={l.id} l={l} on={l.id === active} />)}
        </section>

        <aside className={s.side}>
          <Chart rooms={rooms} warned={fc.warned} lit={lit} stations={fc.stations} />
          <p className={s.legend}>
            <span className={s.keyWarn} aria-hidden="true" /> Draught warning in force
            <span className={s.keyStation} aria-hidden="true" /> Coastal station
          </p>
        </aside>

        <section className={s.rooms} aria-labelledby={id + 'rh'}>
            <h2 id={id + 'rh'} className={s.h2}>Sea areas</h2>
            <p className={s.small}>In reading order. Rename, reorder or add up to {MAX_ROOMS}. Rooms with garden, yard or patio in the name go outside.</p>
            <ol className={s.list}>
              {rooms.map((r, i) => (
                <li key={i}>
                  <span className={s.num}>{i + 1}</span>
                  <input aria-label={`Area ${i + 1} name`} value={r} onChange={(e) => rename(i, e.target.value)} onBlur={tidy} />
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${r} up`}>↑</button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === rooms.length - 1} aria-label={`Move ${r} down`}>↓</button>
                  <button type="button" onClick={() => setRooms(rooms.filter((_, j) => j !== i))} disabled={rooms.length <= 1} aria-label={`Remove ${r}`}>×</button>
                </li>
              ))}
            </ol>
            <form className={s.add} onSubmit={(e) => { e.preventDefault(); addRoom() }}>
              <label htmlFor={id + 'n'}>New area</label>
              <input id={id + 'n'} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Box Room" maxLength={28} />
              <button type="submit" disabled={!draft.trim() || rooms.length >= MAX_ROOMS}>Add</button>
            </form>
            <button type="button" className={s.reset} onClick={() => setRooms(DEFAULT_ROOMS)}>Restore the default areas</button>
        </section>
      </div>

      <footer className={s.foot}>
        Each bulletin is fixed by the date and the list of areas, so it reads the same all day and changes at midnight Toronto time. Wind is given on the Beaufort scale; gale is force 8.
        Visibility runs good, moderate, poor, very poor.
      </footer>
    </main>
  )
}

function Row({ l, on }: { l: Line; on: boolean }) {
  const cls = [s.line, s['k_' + l.kind], on ? s.on : ''].join(' ')
  if (l.kind === 'area' || l.kind === 'station' || l.kind === 'synopsis') {
    return <p className={cls} data-on={on ? 1 : undefined}><b className={s.name}>{l.label}.</b> {l.text}</p>
  }
  return <p className={cls} data-on={on ? 1 : undefined}>{l.text}</p>
}

function labelLines(name: string, w: number) {
  const words = name.toUpperCase().split(' ')
  const size = Math.max(8, Math.min(15, (w - 14) / (Math.max(...words.map((x) => x.length)) * 0.78)))
  const per = Math.max(1, Math.floor((w - 14) / (size * 0.72)))
  const out: string[] = []
  for (const wd of words) {
    const last = out[out.length - 1]
    if (last && (last + ' ' + wd).length <= per) out[out.length - 1] = last + ' ' + wd
    else out.push(wd)
  }
  return { size, out }
}

function Chart({ rooms, warned, lit, stations }: { rooms: string[]; warned: string[]; lit: string[]; stations: { name: string; room: string }[] }) {
  const L = useMemo(() => layout(rooms.length ? rooms : ['House']), [rooms])
  const pid = useId().replace(/:/g, '')
  const byRoom = new Map<string, number>()
  return (
    <figure className={s.chart}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Chart of ${rooms.length} sea areas${warned.length ? `, warnings in ${warned.join(', ')}` : ''}`}>
        <defs>
          <pattern id={pid + 'h'} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="7" className={s.hatch} />
          </pattern>
        </defs>
        <rect x="0" y="0" width={W} height={H} className={s.margin} />
        {/* graticule ticks on the neat line */}
        {Array.from({ length: 33 }, (_, i) => <line key={'t' + i} x1={i * 20} y1={0} x2={i * 20} y2={i % 5 ? 5 : 10} className={s.tick} />)}
        {Array.from({ length: 24 }, (_, i) => <line key={'l' + i} x1={0} y1={i * 20} x2={i % 5 ? 5 : 10} y2={i * 20} className={s.tick} />)}
        <rect x="12" y="12" width={W - 24} height={H - 24} className={s.neat} />
        {L.rects.map((r) => {
          const warn = warned.includes(r.name)
          return (
            <g key={r.name}>
              <rect x={r.x} y={r.y} width={r.w} height={r.h} className={lit.includes(r.name) ? s.seaLit : s.sea} />
              {warn && <rect x={r.x} y={r.y} width={r.w} height={r.h} fill={`url(#${pid}h)`} />}
              <rect x={r.x + 5} y={r.y + 5} width={Math.max(0, r.w - 10)} height={Math.max(0, r.h - 10)} className={s.shoal} />
            </g>
          )
        })}
        {L.sound.map((p, i) => <text key={'s' + i} x={p.x} y={p.y} className={s.sounding}>{p.v}</text>)}
        {L.rects.map((r) => <rect key={'b' + r.name} x={r.x} y={r.y} width={r.w} height={r.h} className={s.bound} />)}
        <rect x={L.house.x} y={L.house.y} width={L.house.w} height={L.house.h} className={s.coast} />
        {L.rects.map((r) => {
          const { size, out } = labelLines(r.name, r.w)
          const cy = r.y + r.h / 2 - ((out.length - 1) * size * 1.05) / 2
          return (
            <text key={'n' + r.name} x={r.x + r.w / 2} y={cy} textAnchor="middle" dominantBaseline="middle" className={warned.includes(r.name) ? s.areaWarn : s.area} style={{ fontSize: size }}>
              {out.map((t, i) => <tspan key={i} x={r.x + r.w / 2} dy={i ? size * 1.05 : 0}>{t}</tspan>)}
            </text>
          )
        })}
        {stations.map((st) => {
          const r = L.rects.find((x) => x.name === st.room)
          if (!r) return null
          const k = byRoom.get(st.room) ?? 0
          byRoom.set(st.room, k + 1)
          const x = r.x + 10; const y = r.y + r.h - 12 - k * 16
          return (
            <g key={st.name}>
              <circle cx={x} cy={y} r="4" className={s.stDot} />
              <circle cx={x} cy={y} r="1.4" className={s.stCore} />
              <text x={x + 8} y={y + 3.5} className={s.stName}>{st.name.replace(/^The /, '')}</text>
            </g>
          )
        })}
        <Rose x={W - 52} y={70} />
        <text x={W - 20} y={H - 18} textAnchor="end" className={s.scale}>Scale 1:40 · Soundings in inches of dust</text>
      </svg>
    </figure>
  )
}

function Rose({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`} aria-hidden="true">
      <circle r="22" className={s.roseRing} />
      <circle r="17" className={s.roseRing} />
      {Array.from({ length: 32 }, (_, i) => {
        const a = (i / 32) * Math.PI * 2
        const r1 = i % 8 === 0 ? 14 : i % 4 === 0 ? 17 : 19.5
        return <line key={i} x1={Math.sin(a) * r1} y1={-Math.cos(a) * r1} x2={Math.sin(a) * 22} y2={-Math.cos(a) * 22} className={s.roseTick} />
      })}
      <polygon points="0,-20 3,0 0,3 -3,0" className={s.roseN} />
      <polygon points="0,20 3,0 0,-3 -3,0" className={s.roseS} />
      <text y="-27" textAnchor="middle" className={s.roseLabel}>N</text>
    </g>
  )
}
