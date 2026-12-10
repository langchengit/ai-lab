import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { course, METHODS } from './methods.ts'
import { createBells, HIT, SWING, Tower, type Swing } from './ring.ts'
import s from './ringing-chamber.module.css'

const ROUNDS = 4 // rows of 123456 before the changes start
const RH = 17, CW = 23
const COLORS = ['', '#b3261e', '#1c4f8a']

export default function RingingChamber() {
  const hostRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const tower = useRef<Tower | null>(null)
  const swings = useRef<(Swing | null)[]>(Array.from({ length: 7 }, () => null))
  const [mid, setMid] = useState('bob')
  const [line, setLine] = useState(2)
  const [mine, setMine] = useState(0)
  const mineRef = useRef(0)
  const [pace, setPace] = useState(2)
  const paceRef = useRef(2)
  const [on, setOn] = useState(false)
  const [row, setRow] = useState(-1)
  const [marks, setMarks] = useState<number[]>([])
  const run = useRef({ timer: 0, next: 0, row: 0, place: 0, due: [] as { t: number; done: boolean }[], shown: [] as { t: number; row: number }[] })

  const method = METHODS.find((m) => m.id === mid) ?? METHODS[0]
  const rows = useMemo(() => [...Array.from({ length: ROUNDS }, () => [1, 2, 3, 4, 5, 6]), ...course(method).slice(1), [1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6]], [method])
  const rowsRef = useRef(rows)

  const stop = useCallback(() => {
    window.clearInterval(run.current.timer)
    run.current.timer = 0
    setOn(false)
  }, [])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const t = new Tower()
    tower.current = t
    const r = run.current
    const off = createBells(host, () => t.ctx?.currentTime ?? 0, swings.current, () => mineRef.current, (b) => {
      if (r.timer) return
      t.start()
      const at = (t.ctx?.currentTime ?? 0) + 0.05 + SWING * HIT
      swings.current[b] = { at }
      t.strike(b, at)
    })
    return () => {
      window.clearInterval(r.timer)
      off()
      t.dispose()
      tower.current = null
    }
  }, [])

  const begin = useCallback(() => {
    const t = tower.current, r = run.current
    if (!t) return
    t.start()
    const ctx = t.ctx
    if (!ctx) return
    window.clearInterval(r.timer)
    Object.assign(r, { next: ctx.currentTime + SWING * HIT + 0.3, row: 0, place: 0, due: [], shown: [] })
    setMarks([])
    setRow(0)
    setOn(true)
    r.timer = window.setInterval(() => {
      const list = rowsRef.current, now = ctx.currentTime
      // the swing starts well before the strike, so plan about two seconds ahead
      while (r.row < list.length && r.next < now + SWING * HIT + 0.15) {
        const bell = list[r.row][r.place]
        swings.current[bell] = { at: r.next }
        if (bell === mineRef.current) r.due.push({ t: r.next, done: false })
        else t.strike(bell, r.next)
        if (r.place === 0) r.shown.push({ t: r.next, row: r.row })
        r.next += paceRef.current / 6
        if (++r.place === 6) {
          r.place = 0
          r.row++
          if (r.row % 2 === 0) r.next += paceRef.current / 6 // the customary pause after every second row
        }
      }
      while (r.shown.length && r.shown[0].t <= now) setRow(r.shown.shift()!.row)
      if (r.row >= list.length && now > r.next + 1) stop()
    }, 25)
  }, [stop])

  const pull = useCallback(() => {
    const t = tower.current, r = run.current
    if (!t?.ctx || !mineRef.current || !r.timer) return
    const now = t.ctx.currentTime
    t.strike(mineRef.current, now, 1.1)
    const d = r.due.filter((q) => !q.done).sort((a, b) => Math.abs(a.t - now) - Math.abs(b.t - now))[0]
    if (!d || Math.abs(d.t - now) > 0.6) return
    d.done = true
    setMarks((m) => [...m, Math.round((now - d.t) * 1000)].slice(-40))
  }, [])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || !mineRef.current || !run.current.timer) return
      e.preventDefault()
      if (!e.repeat) pull()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [pull])

  useEffect(() => {
    const box = listRef.current
    if (box && row >= 0) box.scrollTop = row * RH - box.clientHeight / 2
  }, [row])

  const choose = (id: string) => {
    stop()
    const m = METHODS.find((x) => x.id === id) ?? METHODS[0]
    setMid(id)
    setRow(-1)
    rowsRef.current = [...Array.from({ length: ROUNDS }, () => [1, 2, 3, 4, 5, 6]), ...course(m).slice(1), [1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6]]
    if (listRef.current) listRef.current.scrollTop = 0
  }
  const path = (b: number) => rows.map((r, i) => `${i ? 'L' : 'M'}${r.indexOf(b) * CW + CW / 2} ${i * RH + RH / 2}`).join('')
  const avg = marks.length ? Math.round(marks.reduce((a, b) => a + Math.abs(b), 0) / marks.length) : 0
  const lastMark = marks[marks.length - 1]

  return (
    <main className={s.page}>
      <section className={s.tower} data-mine={mine > 0 && on ? '1' : '0'}>
        <div ref={hostRef} className={s.stage} role="img" aria-label="Six bells hung on wheels. Click one to ring it." />
        {mine > 0 && on && (
          <div className={s.pull}>
            <button type="button" onPointerDown={(e) => { e.preventDefault(); pull() }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.repeat) pull() }}>Ring bell {mine}</button>
            <p aria-live="off">{marks.length ? `${lastMark > 0 ? `${lastMark} ms late` : lastMark < 0 ? `${-lastMark} ms early` : 'Exact'}. Average miss ${avg} ms` : 'Tap or press Space when the bell comes round to the top'}</p>
          </div>
        )}
      </section>
      <section className={s.panel}>
        <h1>Ringing Chamber</h1>
        <p className={s.lede}>English church bells are rung in changing orders instead of tunes. Each bell can move only one place at a time, and no order is repeated until they all come back to 1 2 3 4 5 6.</p>
        <label className={s.field}><span>Method</span>
          <select value={mid} onChange={(e) => choose(e.target.value)}>{METHODS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
        </label>
        <p className={s.note}>{method.note} {course(method).length - 1} changes.</p>
        <div className={s.row}>
          <button type="button" className={s.go} onClick={on ? stop : begin}>{on ? 'Stand' : 'Ring'}</button>
          <label className={s.pace}><span>One row every {pace.toFixed(1)} s</span><input type="range" min={1.4} max={3.6} step={0.1} value={pace} onChange={(e) => { const v = Number(e.target.value); setPace(v); paceRef.current = v }} /></label>
        </div>
        <fieldset className={s.pick}><legend>Ring one yourself</legend>
          {[0, 1, 2, 3, 4, 5, 6].map((b) => <button type="button" key={b} aria-pressed={mine === b} onClick={() => { setMine(b); mineRef.current = b; run.current.due = []; setMarks([]); if (b) setLine(b) }}>{b || 'None'}</button>)}
        </fieldset>
        <fieldset className={s.pick}><legend>Show the line of</legend>
          {[1, 2, 3, 4, 5, 6].map((b) => <button type="button" key={b} aria-pressed={line === b} onClick={() => setLine(b)}>{b}</button>)}
        </fieldset>
        <div ref={listRef} className={s.sheet} tabIndex={0} aria-label="The rows of the method">
          <svg width={CW * 6} height={rows.length * RH} role="presentation">
            {row >= 0 && <rect x="0" y={row * RH} width={CW * 6} height={RH} className={s.cur} />}
            {rows.map((r, i) => <g key={i}>{r.map((b, p) => <text key={b} x={p * CW + CW / 2} y={i * RH + RH - 4} className={b === 1 || b === line ? s.hot : s.num}>{b}</text>)}</g>)}
            <path d={path(1)} stroke={COLORS[1]} className={s.line} />
            {line !== 1 && <path d={path(line)} stroke={COLORS[2]} className={s.line} />}
          </svg>
          <p>Red follows bell 1, the treble.{line === 1 ? '' : ` Blue follows bell ${line}. Ringers learn the blue line by heart.`}</p>
        </div>
      </section>
    </main>
  )
}
