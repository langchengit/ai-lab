import { useCallback, useEffect, useRef, useState } from 'react'
import { NOTES, STEPS, TUNES, decode, empty, encode, freq } from './tunes'
import s from './strip-box.module.css'

const KEY = 'ai-lab:strip-box:'
const CELL = 18
const STEPS_PER_TURN = 8

// one tine of a steel comb: a bright fundamental, a fast-dying overtone at the bar's 6.27 ratio, and a tick
class Box {
  ctx: AudioContext
  out: GainNode
  noise: AudioBuffer
  constructor() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new AC()
    const c = this.ctx
    this.out = c.createGain()
    this.out.gain.value = 0.5
    // the wooden case: a short feedback delay through a low-pass
    const dly = c.createDelay(0.1), fb = c.createGain(), lp = c.createBiquadFilter()
    dly.delayTime.value = 0.023
    fb.gain.value = 0.28
    lp.type = 'lowpass'; lp.frequency.value = 2600
    this.out.connect(c.destination)
    this.out.connect(dly)
    dly.connect(lp).connect(fb).connect(dly)
    lp.connect(c.destination)
    const len = Math.floor(c.sampleRate * 0.03)
    this.noise = c.createBuffer(1, len, c.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len)
  }
  pluck(f: number, t: number) {
    const c = this.ctx
    const decay = Math.max(0.7, 2.6 - f / 1100)
    const a = c.createOscillator(), ga = c.createGain()
    a.frequency.value = f
    ga.gain.setValueAtTime(0, t)
    ga.gain.linearRampToValueAtTime(0.22, t + 0.003)
    ga.gain.exponentialRampToValueAtTime(0.0004, t + decay)
    a.connect(ga).connect(this.out)
    a.start(t); a.stop(t + decay + 0.05)
    if (f * 6.27 < 16000) {
      const b = c.createOscillator(), gb = c.createGain()
      b.frequency.value = f * 6.27
      gb.gain.setValueAtTime(0.05, t)
      gb.gain.exponentialRampToValueAtTime(0.0003, t + 0.18)
      b.connect(gb).connect(this.out)
      b.start(t); b.stop(t + 0.2)
    }
    const n = c.createBufferSource(), hp = c.createBiquadFilter(), gn = c.createGain()
    n.buffer = this.noise
    hp.type = 'highpass'; hp.frequency.value = 3500
    gn.gain.value = 0.05
    n.connect(hp).connect(gn).connect(this.out)
    n.start(t)
  }
}

export default function StripBox() {
  const [grid, setGrid] = useState<boolean[][]>(() => TUNES[0].grid())
  const gridRef = useRef(grid)
  const [playing, setPlaying] = useState(false)
  const playingRef = useRef(false)
  const [bpm, setBpm] = useState(96)
  const bpmRef = useRef(96)
  const [head, setHead] = useState(0) // playhead position in steps, fractional
  const posRef = useRef(0)
  const [cursor, setCursor] = useState<[number, number]>([12, 0])
  const [angle, setAngle] = useState(0)
  const [copied, setCopied] = useState(false)
  const boxRef = useRef<Box | null>(null)
  const tines = useRef<number[]>(NOTES.map(() => 0))
  const [wobble, setWobble] = useState<{ amp: number[]; ph: number }>({ amp: NOTES.map(() => 0), ph: 0 })
  const stripRef = useRef<SVGSVGElement>(null)
  const crankRef = useRef<SVGSVGElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const crank = useRef<{ a: number } | null>(null)

  useEffect(() => { gridRef.current = grid }, [grid])
  useEffect(() => { bpmRef.current = bpm }, [bpm])

  // load a strip from the link or from last time
  useEffect(() => {
    const fromHash = window.location.hash.length > 1 ? decode(window.location.hash.slice(1)) : null
    let saved: boolean[][] | null = null
    try { const raw = localStorage.getItem(KEY + 'strip'); if (raw) saved = decode(raw) } catch { /* storage off */ }
    const g = fromHash ?? saved
    if (g) queueMicrotask(() => setGrid(g))
  }, [])
  useEffect(() => {
    try { localStorage.setItem(KEY + 'strip', encode(grid)) } catch { /* storage off */ }
  }, [grid])

  const ensure = () => {
    if (!boxRef.current) {
      try { boxRef.current = new Box() } catch { return null }
    }
    if (boxRef.current.ctx.state === 'suspended') void boxRef.current.ctx.resume()
    return boxRef.current
  }

  // play every hole whose column the comb passes between two positions
  const sound = useCallback((from: number, to: number) => {
    const box = boxRef.current
    if (!box || to <= from) return
    const g = gridRef.current
    const now = box.ctx.currentTime
    for (let k = Math.floor(from) + 1; k <= Math.floor(to); k++) {
      const col = ((k % STEPS) + STEPS) % STEPS
      for (let r = 0; r < NOTES.length; r++) {
        if (g[r][col]) {
          box.pluck(freq(NOTES[r]), now + 0.005)
          tines.current[r] = 1
        }
      }
    }
  }, [])

  // one loop drives the motor, the tine wobble and the playhead
  useEffect(() => {
    let raf = 0, last = performance.now()
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (playingRef.current) {
        const before = posRef.current
        posRef.current += dt * (bpmRef.current / 60) * 2
        sound(before, posRef.current)
      }
      let moving = false
      for (let r = 0; r < tines.current.length; r++) {
        if (tines.current[r] > 0.01) { tines.current[r] *= Math.pow(0.02, dt); moving = true } else tines.current[r] = 0
      }
      setHead(posRef.current % STEPS)
      // keep the comb line in view when the strip is wider than the screen
      const wrap = wrapRef.current
      if (wrap && wrap.scrollWidth > wrap.clientWidth && (playingRef.current || crank.current)) {
        const x = (posRef.current % STEPS) * CELL
        if (x < wrap.scrollLeft + 20 || x > wrap.scrollLeft + wrap.clientWidth - 40) wrap.scrollLeft = Math.max(0, x - 20)
      }
      setAngle((posRef.current / STEPS_PER_TURN) * 360)
      if (moving) setWobble({ amp: [...tines.current], ph: now })
      else setWobble((w) => (w.amp.some((a) => a > 0) ? { amp: NOTES.map(() => 0), ph: now } : w))
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [sound])

  useEffect(() => () => { void boxRef.current?.ctx.close() }, [])

  const toggle = (r: number, c: number) => {
    setGrid((g) => g.map((row, i) => (i === r ? row.map((v, j) => (j === c ? !v : v)) : row)))
    const box = ensure()
    if (box && !grid[r][c]) { box.pluck(freq(NOTES[r]), box.ctx.currentTime + 0.005); tines.current[r] = 1 }
  }

  // punching: click or drag across the strip
  const drag = useRef<{ on: boolean; set: boolean } | null>(null)
  const cellAt = (e: React.PointerEvent) => {
    const svg = stripRef.current
    if (!svg) return null
    const rect = svg.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * STEPS * CELL
    const y = ((e.clientY - rect.top) / rect.height) * NOTES.length * CELL
    const c = Math.floor(x / CELL), r = Math.floor(y / CELL)
    if (c < 0 || c >= STEPS || r < 0 || r >= NOTES.length) return null
    return [r, c] as [number, number]
  }
  const onDown = (e: React.PointerEvent) => {
    const at = cellAt(e)
    if (!at) return
    const [r, c] = at
    drag.current = { on: true, set: !grid[r][c] }
    setCursor([r, c])
    toggle(r, c)
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
  }
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current?.on) return
    const at = cellAt(e)
    if (!at) return
    const [r, c] = at
    if (grid[r][c] !== drag.current.set) toggle(r, c)
  }
  const onUp = () => { drag.current = null }

  const onKey = (e: React.KeyboardEvent) => {
    const [r, c] = cursor
    const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
    if (moves[e.key]) {
      e.preventDefault()
      const [dr, dc] = moves[e.key]
      setCursor([Math.max(0, Math.min(NOTES.length - 1, r + dr)), (c + dc + STEPS) % STEPS])
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      toggle(r, c)
    }
  }

  // the crank: drag round it to turn the strip by hand
  const crankAngle = (e: React.PointerEvent) => {
    const r = crankRef.current!.getBoundingClientRect()
    return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2))
  }
  const crankDown = (e: React.PointerEvent) => {
    ensure()
    crank.current = { a: crankAngle(e) }
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
  }
  const crankMove = (e: React.PointerEvent) => {
    if (!crank.current) return
    const a = crankAngle(e)
    let d = a - crank.current.a
    if (d > Math.PI) d -= Math.PI * 2
    if (d < -Math.PI) d += Math.PI * 2
    crank.current.a = a
    if (d <= 0) return // a music box only turns one way
    const before = posRef.current
    posRef.current += (d / (Math.PI * 2)) * STEPS_PER_TURN
    sound(before, posRef.current)
  }
  const crankUp = () => { crank.current = null }

  const play = () => {
    if (!ensure()) return
    playingRef.current = !playingRef.current
    setPlaying(playingRef.current)
  }
  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}#${encode(grid)}`
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      window.location.hash = encode(grid)
    }
  }
  const holes = grid.reduce((a, row) => a + row.filter(Boolean).length, 0)

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>No. 18 movement, C major</p>
        <h1 className={s.title}>Strip Box</h1>
        <p className={s.lede}>Punch holes in the paper strip, then turn the crank. Each hole plucks one tooth of the steel comb as it passes. Drag round the crank to play it by hand, or let the motor turn it.</p>
      </header>

      <section className={s.machine}>
        <div className={s.comb} aria-hidden="true">
          {NOTES.map((n, i) => (
            <div key={n} className={s.tooth} style={{ height: CELL }}>
              <span className={s.note}>{n}</span>
              <span className={s.steel} style={{ width: 26 + i * 2.4, transform: `translateY(${Math.sin(wobble.ph / 9 + i) * wobble.amp[i] * 2.5}px)` }} />
            </div>
          ))}
        </div>
        <div className={s.stripWrap} ref={wrapRef}>
          <svg
            ref={stripRef}
            className={s.strip}
            viewBox={`0 0 ${STEPS * CELL} ${NOTES.length * CELL}`}
            width={STEPS * CELL}
            height={NOTES.length * CELL}
            role="grid"
            aria-label={`Paper strip, ${holes} holes. Arrow keys move, space punches.`}
            tabIndex={0}
            onKeyDown={onKey}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
          >
            {Array.from({ length: STEPS / 8 }, (_, b) => (
              <rect key={b} x={b * 8 * CELL} y={0} width={8 * CELL} height={NOTES.length * CELL} className={b % 2 ? s.barB : s.barA} />
            ))}
            {NOTES.map((n, r) => <line key={n} x1={0} x2={STEPS * CELL} y1={r * CELL + CELL / 2} y2={r * CELL + CELL / 2} className={n.startsWith('C') ? s.lineC : s.line} />)}
            {Array.from({ length: STEPS + 1 }, (_, c) => <line key={c} x1={c * CELL} x2={c * CELL} y1={0} y2={NOTES.length * CELL} className={c % 8 === 0 ? s.bar : c % 2 === 0 ? s.beat : s.sub} />)}
            {grid.map((row, r) => row.map((v, c) => v ? <rect key={`${r}-${c}`} x={c * CELL + 3} y={r * CELL + 4} width={CELL - 6} height={CELL - 8} className={s.hole} /> : null))}
            <rect x={cursor[1] * CELL + 1} y={cursor[0] * CELL + 1} width={CELL - 2} height={CELL - 2} className={s.cursor} />
            <line x1={head * CELL} x2={head * CELL} y1={0} y2={NOTES.length * CELL} className={s.head2} />
          </svg>
        </div>
      </section>

      <section className={s.controls}>
        <svg
          ref={crankRef}
          className={s.crank}
          viewBox="-50 -50 100 100"
          width={100}
          height={100}
          role="slider"
          aria-label="Crank. Drag clockwise to turn the strip."
          aria-valuenow={Math.floor(head)}
          aria-valuemin={0}
          aria-valuemax={STEPS}
          onPointerDown={crankDown}
          onPointerMove={crankMove}
          onPointerUp={crankUp}
          onPointerCancel={crankUp}
        >
          <circle r={44} className={s.crankRing} />
          <g transform={`rotate(${angle})`}>
            <rect x={-4} y={-4} width={38} height={8} className={s.crankArm} />
            <circle cx={34} cy={0} r={9} className={s.crankKnob} />
          </g>
          <circle r={7} className={s.crankHub} />
        </svg>
        <div className={s.ctl}>
          <button type="button" className={s.primary} onClick={play} aria-pressed={playing}>{playing ? 'Stop the motor' : 'Run the motor'}</button>
          <label className={s.tempo}>
            <span>Tempo</span>
            <input type="range" min={50} max={170} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} />
            <output>{bpm} bpm</output>
          </label>
          <div className={s.row}>
            {TUNES.map((t) => <button key={t.name} type="button" onClick={() => { setGrid(t.grid()); posRef.current = 0 }}>{t.name}</button>)}
            <button type="button" onClick={() => setGrid(empty())}>Blank strip</button>
            <button type="button" onClick={share}>{copied ? 'Link copied' : 'Copy link'}</button>
          </div>
          <p className={s.small}>{holes} holes. 64 steps, eight to a bar. The strip loops. Tunes are traditional or long out of copyright.</p>
        </div>
      </section>
    </main>
  )
}
