import { useEffect, useRef, useState } from 'react'
import s from './ships-bell.module.css'

interface Watch { name: string; start: number; end: number; note: string }
const WATCHES: Watch[] = [
  { name: 'Middle', start: 0, end: 4, note: 'The graveyard watch. Midnight to four.' },
  { name: 'Morning', start: 4, end: 8, note: 'Dawn, scrubbing decks, breakfast at the end.' },
  { name: 'Forenoon', start: 8, end: 12, note: 'Ends at noon, when the sun sight fixes the day’s run.' },
  { name: 'Afternoon', start: 12, end: 16, note: 'Four hours, eight bells, like the others.' },
  { name: 'First dog', start: 16, end: 18, note: 'Half a watch. See below for why.' },
  { name: 'Last dog', start: 18, end: 20, note: 'The second half. Also called the second dog watch.' },
  { name: 'First', start: 20, end: 24, note: 'Evening to midnight.' },
]

// bells for the half hour that has just struck, given minutes since midnight
function bellsAt(min: number, rn: boolean) {
  const k = Math.floor(min / 30)
  let b = k % 8 === 0 ? 8 : k % 8
  if (rn && k >= 37 && k <= 39) b = k - 36 // Royal Navy custom: 1, 2, 3, then 8 in the last dog watch
  return b
}
function watchAt(min: number) {
  const h = min / 60
  return WATCHES.find((w) => h >= w.start && h < w.end) ?? WATCHES[0]
}
const pad = (n: number) => String(n).padStart(2, '0')
const hhmm = (min: number) => `${pad(Math.floor(min / 60) % 24)}${pad(min % 60)}`

function Strokes({ n, big }: { n: number; big?: boolean }) {
  const pairs: number[] = []
  for (let i = 0; i < n; i += 2) pairs.push(Math.min(2, n - i))
  return (
    <span className={big ? s.strokesBig : s.strokes} aria-label={`${n} bell${n === 1 ? '' : 's'}`}>
      {pairs.map((p, i) => <span key={i} className={s.pair}>{Array.from({ length: p }, (_, j) => <i key={j} />)}</span>)}
    </span>
  )
}

// A bell voice: a few inharmonic partials (hum, prime, tierce, quint, nominal and above) with long decays.
function strike(ctx: AudioContext, out: AudioNode, when: number, f = 523) {
  const parts: [number, number, number][] = [[0.5, 0.35, 4], [1, 0.5, 3], [1.19, 0.3, 2.2], [1.5, 0.18, 1.8], [2, 0.32, 1.6], [2.51, 0.12, 1], [2.99, 0.1, 0.8], [4.07, 0.06, 0.5]]
  for (const [r, a, d] of parts) {
    const o = ctx.createOscillator()
    o.frequency.value = f * r
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, when)
    g.gain.exponentialRampToValueAtTime(a * 0.4, when + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, when + d)
    o.connect(g); g.connect(out)
    o.start(when); o.stop(when + d + 0.05)
  }
}

export default function ShipsBell() {
  const [now, setNow] = useState<Date | null>(null)
  const [rn, setRn] = useState(true)
  const [auto, setAuto] = useState(false)
  const [ringing, setRinging] = useState(-1)
  const ctxRef = useRef<AudioContext | null>(null)
  const lastHalf = useRef(-1)
  const timers = useRef<number[]>([])

  useEffect(() => {
    const tick = () => setNow(new Date())
    tick()
    const id = window.setInterval(tick, 1000)
    return () => {
      window.clearInterval(id)
      timers.current.forEach((t) => window.clearTimeout(t))
      void ctxRef.current?.close()
    }
  }, [])

  const ring = (n: number) => {
    let ctx = ctxRef.current
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      ctx = new AC()
      ctxRef.current = ctx
    }
    if (ctx.state === 'suspended') void ctx.resume()
    const out = ctx.createGain()
    out.gain.value = 0.7
    out.connect(ctx.destination)
    // pairs: two quick strokes, then a pause
    let t = ctx.currentTime + 0.05
    const times: number[] = []
    for (let i = 0; i < n; i++) {
      times.push(t)
      strike(ctx, out, t)
      t += i % 2 === 0 ? 0.42 : 1.1
    }
    timers.current.forEach((x) => window.clearTimeout(x))
    timers.current = times.map((tt, i) => window.setTimeout(() => setRinging(i), (tt - ctx!.currentTime) * 1000))
    timers.current.push(window.setTimeout(() => setRinging(-1), (t - ctx.currentTime) * 1000 + 400))
  }

  const ringRef = useRef(ring)
  useEffect(() => { ringRef.current = ring })
  const min = now ? now.getHours() * 60 + now.getMinutes() : 0
  const half = Math.floor(min / 30)
  useEffect(() => {
    if (half === lastHalf.current) return
    const first = lastHalf.current === -1
    lastHalf.current = half
    if (auto && !first) ringRef.current(bellsAt(half * 30, rn))
  }, [half, auto, rn])

  const bells = bellsAt(min, rn)
  const w = watchAt(min)
  const nextMin = (half + 1) * 30
  const toNext = now ? nextMin * 60 - (min * 60 + now.getSeconds()) : 0
  const nextBells = bellsAt(nextMin % 1440, rn)

  // dial: 24 hours round, watches as arcs
  const R = 120, r0 = 84
  const ang = (h: number) => (h / 24) * Math.PI * 2 - Math.PI / 2
  const pt = (h: number, rad: number) => [Math.cos(ang(h)) * rad, Math.sin(ang(h)) * rad]
  const arc = (a: number, b: number) => {
    const [x0, y0] = pt(a, R), [x1, y1] = pt(b, R), [x2, y2] = pt(b, r0), [x3, y3] = pt(a, r0)
    const large = b - a > 12 ? 1 : 0
    return `M${x0} ${y0} A${R} ${R} 0 ${large} 1 ${x1} ${y1} L${x2} ${y2} A${r0} ${r0} 0 ${large} 0 ${x3} ${y3} Z`
  }
  const handH = now ? now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600 : 0

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Watchkeeping at sea</p>
        <h1 className={s.title}>Ship’s Bell</h1>
        <p className={s.lede}>How a ship tells the time by the bell, with a bell that strikes the right count for the time where you are.</p>
      </header>

      <section className={s.now} aria-live="polite">
        <div className={s.dialBox}>
          <svg viewBox="-140 -140 280 280" className={s.dial} role="img" aria-label={`24-hour dial of the watches. Now in the ${w.name.toLowerCase()} watch.`}>
            <circle r="132" className={s.rim} />
            {WATCHES.map((wt) => (
              <path key={wt.name} d={arc(wt.start, wt.end)} className={wt === w ? s.arcOn : s.arc} />
            ))}
            {Array.from({ length: 48 }, (_, i) => {
              const [x0, y0] = pt(i / 2, r0 - 4), [x1, y1] = pt(i / 2, r0 - (i % 2 ? 9 : 14))
              return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} className={s.tick} />
            })}
            {[0, 4, 8, 12, 16, 18, 20].map((h) => {
              const [x, y] = pt(h, r0 - 26)
              return <text key={h} x={x} y={y} className={s.hr}>{pad(h)}</text>
            })}
            {WATCHES.map((wt) => {
              const [x, y] = pt((wt.start + wt.end) / 2, (R + r0) / 2)
              return <text key={wt.name} x={x} y={y} className={wt === w ? s.wlOn : s.wl}>{wt.name.replace(' dog', ' D').replace('First D', '1st D').replace('Last D', '2nd D')}</text>
            })}
            {now && <line x1="0" y1="0" x2={pt(handH, R + 6)[0]} y2={pt(handH, R + 6)[1]} className={s.hand} />}
            <circle r="5" className={s.hub} />
          </svg>
        </div>
        <div className={s.readout}>
          <p className={s.k}>Ship’s time · your clock</p>
          <p className={s.time}>{now ? hhmm(min) : '----'}</p>
          <p className={s.watch}>{w.name} watch</p>
          <p className={s.bellsLine}><Strokes n={bells} big /> <span>{bells} bell{bells === 1 ? '' : 's'}</span></p>
          <p className={s.dim}>Struck at {hhmm(half * 30)}. Next: {nextBells} bell{nextBells === 1 ? '' : 's'} at {hhmm(nextMin % 1440)}, in {Math.floor(toNext / 60)}:{pad(toNext % 60)}.</p>
          <div className={s.controls}>
            <button type="button" className={s.strike} onClick={() => ring(bells)}>Strike {bells} bell{bells === 1 ? '' : 's'}</button>
            <label className={s.check}><input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); if (e.target.checked) ring(0) }} /> Strike on each half hour while this page is open</label>
            <label className={s.check}><input type="checkbox" checked={rn} onChange={(e) => setRn(e.target.checked)} /> Royal Navy last dog watch (1, 2, 3, then 8)</label>
          </div>
          {ringing >= 0 && <p className={s.ringing}>Stroke {ringing + 1}</p>}
        </div>
      </section>

      <section className={s.body}>
        <div className={s.col}>
          <h2 className={s.h2}>The count</h2>
          <p>The day is split into watches, mostly four hours long. The bell is struck every half hour: one bell half an hour into the watch, two at the hour, and so on up to eight bells when the watch ends. Strokes come in pairs, so five bells sounds as two, two, one.</p>
          <p>The count does not tell you the hour on its own. Three bells is 0130, 0530, 0930, 1330, 1730 or 2130. You need to know which watch you are in, which on board everyone does.</p>
          <h2 className={s.h2}>Why the dog watches</h2>
          <p>Seven watches in a day, not six. With an odd number, a crew standing watch in two or three turns takes a different watch each day, so nobody keeps the middle watch every night. The split also lets both halves eat in the evening.</p>
          <p>In the Royal Navy the last dog watch strikes one, two and three bells and then eight at 2000, rather than five, six, seven, eight. The story told for this is the Nore mutiny of 1797, said to have been set off at five bells in the last dog watch. Navies such as the US Navy count straight on to eight.</p>
          <h2 className={s.h2}>Other bells</h2>
          <p>At midnight on New Year’s Eve the bell is struck sixteen times, eight for the old year and eight for the new, by tradition by the youngest member of the ship’s company. A ship at anchor in fog rings the bell rapidly for about five seconds every minute so others can hear where it lies.</p>
        </div>
        <div className={s.col}>
          <h2 className={s.h2}>The full table</h2>
          <table className={s.table}>
            <thead><tr><th scope="col">Watch</th><th scope="col">Time</th><th scope="col">Bells, each half hour</th></tr></thead>
            <tbody>
              {WATCHES.map((wt) => {
                const halves: number[] = []
                for (let m = wt.start * 60 + 30; m <= wt.end * 60; m += 30) halves.push(m)
                return (
                  <tr key={wt.name} className={wt === w ? s.rowOn : ''}>
                    <th scope="row">{wt.name}<small>{wt.note}</small></th>
                    <td>{hhmm(wt.start * 60)}–{hhmm(wt.end * 60)}</td>
                    <td><span className={s.seq}>{halves.map((m) => <span key={m} title={hhmm(m)}>{bellsAt(m % 1440, rn)}</span>)}</span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <p className={s.src}>
            Sources: <a href="https://en.wikipedia.org/wiki/Ship%27s_bell">Ship’s bell</a> (Wikipedia), <a href="https://navymuseum.co.nz/explore/by-themes/customs-and-traditions/bells-on-warships">Bells on warships</a> (National Museum of the Royal New Zealand Navy), <a href="https://www.history.navy.mil/browse-by-topic/heritage/customs-and-traditions0/the-ship-s-bell.html">The Ship’s Bell</a> (US Naval History and Heritage Command), and the fog signal in rule 35 of the COLREGs.
          </p>
        </div>
      </section>
    </main>
  )
}
