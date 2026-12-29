import { useEffect, useRef, useState } from 'react'
import s from './metronome-sync.module.css'

// Metronomes on a board that can roll. Each pendulum is kept swinging by its escapement (modelled as a
// van der Pol term that pumps small swings and damps big ones). When a pendulum swings it pushes the
// board the other way, and the board's motion nudges every other pendulum. With the board free to roll,
// they fall into step; with the board on the table, they drift apart at their own rates.
const G = 9.81, L = 0.22, M_BOB = 0.06, AMP = 0.5, EPS = 0.06
interface Sim { th: number[]; w: number[]; om: number[]; x: number; v: number; t: number; hist: number[]; last: number[] }

function make(n: number, spread: number, seed: number): Sim {
  let r = seed
  const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647 }
  const om0 = Math.sqrt(G / L)
  return {
    th: Array.from({ length: n }, () => (rnd() - 0.5) * 2 * AMP),
    w: Array.from({ length: n }, () => (rnd() - 0.5) * 2 * AMP * om0),
    om: Array.from({ length: n }, (_, i) => om0 * (1 + spread * (n > 1 ? (i / (n - 1) - 0.5) : 0) + spread * 0.3 * (rnd() - 0.5))),
    x: 0, v: 0, t: 0, hist: [], last: Array(n).fill(0),
  }
}

function step(S: Sim, dt: number, board: number, free: boolean) {
  const n = S.th.length
  const f = S.th.map((th, i) => -EPS * S.om[i] * ((th * th) / (AMP * AMP) - 1) * S.w[i] - S.om[i] * S.om[i] * Math.sin(th))
  let a = 0
  if (free) {
    let num = 0, cos2 = 0
    for (let i = 0; i < n; i++) { const c = Math.cos(S.th[i]); num += f[i] * c - S.w[i] * S.w[i] * Math.sin(S.th[i]); cos2 += c * c }
    a = (-M_BOB * L * num - 0.05 * S.v) / (board + n * M_BOB - M_BOB * cos2)
  }
  for (let i = 0; i < n; i++) {
    const acc = f[i] - (Math.cos(S.th[i]) / L) * a
    S.w[i] += acc * dt
    S.th[i] += S.w[i] * dt
  }
  S.v += a * dt; S.x += S.v * dt
  // the board's rollers sit in a shallow dip, so it does not wander off
  S.v -= S.x * 2 * dt
  S.t += dt
}
// how together they are: 1 when every pendulum is at the same point of its swing
function order(S: Sim) {
  let c = 0, sn = 0
  S.th.forEach((th, i) => { const p = Math.atan2(-S.w[i] / S.om[i], th); c += Math.cos(p); sn += Math.sin(p) })
  return Math.hypot(c, sn) / S.th.length
}

export default function MetronomeSync() {
  const [n, setN] = useState(5)
  const [board, setBoard] = useState(1.5)
  const [spread, setSpread] = useState(0.015)
  const [free, setFree] = useState(true)
  const [seed, setSeed] = useState(12345)
  const [sound, setSound] = useState(false)
  const [r, setR] = useState(0)
  const cvs = useRef<HTMLCanvasElement>(null)
  const plot = useRef<HTMLCanvasElement>(null)
  const sim = useRef<Sim>(make(5, 0.015, 12345))
  const par = useRef({ board, free, sound })
  const audio = useRef<AudioContext | null>(null)
  useEffect(() => { par.current = { board, free, sound } }, [board, free, sound])
  useEffect(() => { sim.current = make(n, spread, seed) }, [n, spread, seed])

  const toggleSound = () => {
    if (!audio.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      audio.current = new AC()
    }
    void audio.current.resume()
    setSound((x) => !x)
  }
  useEffect(() => () => { void audio.current?.close() }, [])

  useEffect(() => {
    let raf = 0, last = performance.now(), ui = 0
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const tick = (i: number) => {
      const ctx = audio.current
      if (!ctx || !par.current.sound) return
      const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter()
      o.type = 'square'; o.frequency.value = 1900 + i * 60
      f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 3
      g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.025)
      o.connect(f); f.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.03)
    }
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now
      const S = sim.current, P = par.current
      const sub = 12
      for (let k = 0; k < sub; k++) {
        const before = S.th.slice()
        step(S, dt / sub, P.board, P.free)
        S.th.forEach((th, i) => { if ((before[i] < 0) !== (th < 0)) tick(i) })
      }
      const ord = order(S)
      S.hist.push(ord); if (S.hist.length > 900) S.hist.shift()
      // draw the board and metronomes
      const c = cvs.current, p = plot.current
      if (!c || !p) return
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const W = c.clientWidth, H = c.clientHeight
      if (c.width !== Math.round(W * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr) }
      const g = c.getContext('2d')!
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H)
      const floor = H - 20, nM = S.th.length
      const sc = Math.min(1.2, (H - 80) / 230)
      const bw = Math.min(W - 40, 110 * nM + 60), shift = still ? 0 : S.x * (150 * sc / L)
      const bx = W / 2 - bw / 2 + shift
      g.fillStyle = '#161616'; g.fillRect(0, floor, W, 2)
      if (P.free) for (const cx of [bx + 40, bx + bw - 40]) { g.beginPath(); g.arc(cx - shift * 0.5 + shift * 0.5, floor - 14, 14, 0, Math.PI * 2); g.fillStyle = '#9aa3a6'; g.fill(); g.strokeStyle = '#161616'; g.stroke() }
      const top = P.free ? floor - 28 : floor
      g.fillStyle = '#b98a55'; g.fillRect(bx, top - 12, bw, 12); g.strokeStyle = '#161616'; g.strokeRect(bx + 0.5, top - 11.5, bw - 1, 11)
      for (let i = 0; i < nM; i++) {
        const cx = bx + 30 + ((bw - 60) * (i + 0.5)) / nM, base = top - 12
        // the case: a tall wooden pyramid
        g.beginPath(); g.moveTo(cx - 34 * sc, base); g.lineTo(cx - 14 * sc, base - 170 * sc); g.lineTo(cx + 14 * sc, base - 170 * sc); g.lineTo(cx + 34 * sc, base); g.closePath()
        g.fillStyle = i % 2 ? '#6b4226' : '#7a4c2c'; g.fill(); g.strokeStyle = '#161616'; g.stroke()
        g.fillStyle = '#ece8df'; g.fillRect(cx - 9 * sc, base - 150 * sc, 18 * sc, 120 * sc)
        // the arm swings from a pivot low in the case, weight near the top
        const piv = { x: cx, y: base - 22 * sc }, len = 150 * sc, th = S.th[i]
        const ex = piv.x + Math.sin(th) * len, ey = piv.y - Math.cos(th) * len
        g.strokeStyle = '#161616'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(piv.x, piv.y); g.lineTo(ex, ey); g.stroke(); g.lineWidth = 1
        const wx = piv.x + Math.sin(th) * len * 0.72, wy = piv.y - Math.cos(th) * len * 0.72
        g.save(); g.translate(wx, wy); g.rotate(th); g.fillStyle = '#c2410c'; g.fillRect(-8 * sc, -6 * sc, 16 * sc, 12 * sc); g.restore()
        g.beginPath(); g.arc(piv.x, piv.y, 3, 0, Math.PI * 2); g.fillStyle = '#161616'; g.fill()
      }
      // the togetherness trace
      const pw = p.clientWidth, ph = p.clientHeight
      if (p.width !== Math.round(pw * dpr)) { p.width = Math.round(pw * dpr); p.height = Math.round(ph * dpr) }
      const q = p.getContext('2d')!
      q.setTransform(dpr, 0, 0, dpr, 0, 0); q.clearRect(0, 0, pw, ph)
      q.strokeStyle = '#d8d1c2'; for (const v of [0, 0.5, 1]) { q.beginPath(); q.moveTo(0, 4 + (1 - v) * (ph - 8)); q.lineTo(pw, 4 + (1 - v) * (ph - 8)); q.stroke() }
      q.strokeStyle = '#161616'; q.lineWidth = 1.5; q.beginPath()
      S.hist.forEach((v, k) => { const x = (k / 900) * pw, y = 4 + (1 - v) * (ph - 8); if (k) q.lineTo(x, y); else q.moveTo(x, y) })
      q.stroke(); q.lineWidth = 1
      ui += dt; if (ui > 0.25) { ui = 0; setR(ord) }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Coupled oscillators</p>
        <h1>Metronome Sync</h1>
        <p className={s.lede}>Start some metronomes out of step on a board resting on two cans. The board rocks a little with every swing, and within a minute or so they tick together. Put the board on the table and they never do.</p>
      </header>

      <canvas ref={cvs} className={s.stage} aria-label="Metronomes on a board" />
      <div className={s.meter}>
        <span>In step</span>
        <canvas ref={plot} className={s.plot} aria-label="How closely the metronomes are in step over the last half minute" />
        <b>{Math.round(r * 100)}%</b>
      </div>

      <section className={s.controls}>
        <div className={s.row} role="group" aria-label="Board">
          <button aria-pressed={free} onClick={() => setFree(true)}>Board on cans</button>
          <button aria-pressed={!free} onClick={() => setFree(false)}>Board on the table</button>
        </div>
        <label>Metronomes <input type="range" min={2} max={8} value={n} onChange={(e) => setN(Number(e.target.value))} /><b>{n}</b></label>
        <label>Board mass <input type="range" min={0.2} max={5} step={0.1} value={board} onChange={(e) => setBoard(Number(e.target.value))} /><b>{board.toFixed(1)} kg</b></label>
        <label>Tempo spread <input type="range" min={0} max={0.06} step={0.001} value={spread} onChange={(e) => setSpread(Number(e.target.value))} /><b>{(spread * 100).toFixed(1)}%</b></label>
        <div className={s.row}>
          <button onClick={() => setSeed((x) => (x * 48271) % 2147483647)}>Knock them out of step</button>
          <button aria-pressed={sound} onClick={toggleSound}>{sound ? 'Ticks on' : 'Ticks off'}</button>
        </div>
      </section>

      <section className={s.model}>
        <h2>The model</h2>
        <p>Each metronome is a pendulum whose escapement gives it a small kick every swing, so it keeps a steady amplitude whatever you start it at. When an arm swings right, the board is pushed left, and that push reaches every other arm. Arms swinging the same way add their pushes and arms swinging opposite ways cancel, and the in-phase pattern is the one that survives. A heavier board moves less, so it takes longer. If the tempos differ by more than the board can pull together, they never lock.</p>
        <p>Equations: each arm follows θ″ = −ω²sin θ − εω(θ²/θ₀² − 1)θ′ − (cos θ / ℓ) x″, and the board follows Newton's law with the arms' reaction forces.</p>
      </section>
    </main>
  )
}
