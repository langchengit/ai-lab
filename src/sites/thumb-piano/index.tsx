import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import s from './thumb-piano.module.css'

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
const midiName = (m: number) => `${NAMES[m % 12]}${Math.floor(m / 12) - 1}`
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12)

// 17 tines, lowest in the middle, rising alternately right and left as on most kalimbas
const SCALES: Record<string, number[]> = {
  'C major': [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84, 86, 88],
  'G major': [55, 57, 59, 60, 62, 64, 66, 67, 69, 71, 72, 74, 76, 78, 79, 81, 83],
  'A minor pentatonic': [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84, 86, 88, 91, 93, 96],
  'D dorian': [62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84, 86, 88, 89],
}
const N = 17
// tine position on the board for the n-th note (0 = lowest, in the middle)
const slot = (n: number) => (n === 0 ? 8 : n % 2 === 1 ? 8 + (n + 1) / 2 : 8 - n / 2)
const KEYS = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';', 'q', 'w', 'e', 'r', 't', 'y', 'u']

// A clamped-free steel bar: pitch falls with the square of its length. Overtones at 6.27 and 17.55 times.
const LREF = 160, FREF = hz(60) // a 160 unit tine sounds middle C
const lengthFor = (m: number) => LREF * Math.sqrt(FREF / hz(m))

export default function ThumbPiano() {
  const [scale, setScale] = useState('C major')
  const [notes, setNotes] = useState<number[]>(SCALES['C major'])
  const [ring, setRing] = useState<boolean[]>(Array(N).fill(false))
  const timers = useRef<number[]>([])
  const [buzz, setBuzz] = useState(false)
  const ctxRef = useRef<{ ctx: AudioContext; out: GainNode; body: BiquadFilterNode } | null>(null)
  const notesRef = useRef(notes)
  const buzzRef = useRef(buzz)
  useEffect(() => { notesRef.current = notes; buzzRef.current = buzz }, [notes, buzz])
  const drag = useRef<{ n: number; y: number; m: number } | null>(null)

  const audio = () => {
    if (ctxRef.current) { if (ctxRef.current.ctx.state === 'suspended') void ctxRef.current.ctx.resume(); return ctxRef.current }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return null
    const ctx = new AC()
    const out = ctx.createGain()
    out.gain.value = 0.5
    // the box: a soft resonance around 220 Hz
    const body = ctx.createBiquadFilter()
    body.type = 'peaking'; body.frequency.value = 220; body.Q.value = 1.4; body.gain.value = 6
    body.connect(out); out.connect(ctx.destination)
    ctxRef.current = { ctx, out, body }
    return ctxRef.current
  }

  const pluck = (n: number, vel = 1) => {
    const a = audio()
    if (!a) return
    const { ctx, body } = a
    const f = hz(notesRef.current[n])
    const t = ctx.currentTime
    const parts: [number, number, number][] = [[1, 1, 2.6], [6.267, 0.18, 0.35], [17.55, 0.05, 0.08]]
    for (const [r, amp, dec] of parts) {
      if (f * r > 16000) continue
      const o = ctx.createOscillator()
      o.frequency.value = f * r
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.28 * amp * vel, t + 0.003)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dec * (1.4 - Math.min(0.8, f / 2000)))
      o.connect(g); g.connect(body)
      o.start(t); o.stop(t + dec * 1.5 + 0.05)
    }
    if (buzzRef.current) {
      // a loose bead rattling against the tine
      const o = ctx.createOscillator()
      o.type = 'square'; o.frequency.value = f
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.025 * vel, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6)
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500
      o.connect(hp); hp.connect(g); g.connect(body)
      o.start(t); o.stop(t + 0.65)
    }
    // the thumb's click
    const len = Math.floor(ctx.sampleRate * 0.012)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2
    const src = ctx.createBufferSource(); src.buffer = buf
    const g = ctx.createGain(); g.gain.value = 0.12 * vel
    src.connect(g); g.connect(body); src.start(t)
    setRing((h) => { const x = [...h]; x[n] = true; return x })
    window.clearTimeout(timers.current[n])
    timers.current[n] = window.setTimeout(() => setRing((h) => { const x = [...h]; x[n] = false; return x }), 350)
  }
  const pluckRef = useRef(pluck)
  useEffect(() => { pluckRef.current = pluck })

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT')) return
      const i = KEYS.indexOf(e.key.toLowerCase())
      if (i < 0) return
      e.preventDefault()
      // keys run left to right across the board
      const n = Array.from({ length: N }, (_, k) => k).find((k) => slot(k) === i)
      if (n !== undefined) pluckRef.current(n)
    }
    window.addEventListener('keydown', down)
    const ts = timers.current
    return () => { window.removeEventListener('keydown', down); ts.forEach((t) => window.clearTimeout(t)); void ctxRef.current?.ctx.close() }
  }, [])

  const chooseScale = (k: string) => { setScale(k); setNotes(SCALES[k]) }

  // board geometry (SVG units)
  const BW = 560, pitch = BW / (N + 1), bridgeY = 300
  const onTineDown = (n: number, e: RPointerEvent<SVGGElement>) => {
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    drag.current = { n, y: e.clientY, m: notes[n] }
    pluck(n)
  }
  const onTineMove = (e: RPointerEvent<SVGGElement>) => {
    const d = drag.current
    if (!d) return
    const svg = (e.currentTarget as SVGGElement).ownerSVGElement
    if (!svg) return
    const scale = 330 / svg.getBoundingClientRect().height
    const dy = (e.clientY - d.y) * scale
    // dragging the tine tip up lengthens it (lower note)
    const L = lengthFor(d.m) - dy
    const m = Math.round(69 + 12 * Math.log2((FREF * (LREF / Math.max(40, L)) ** 2) / 440))
    const clamped = Math.max(52, Math.min(96, m))
    if (clamped !== notes[d.n]) {
      setNotes((ns) => { const x = [...ns]; x[d.n] = clamped; return x })
      setScale('Custom')
      notesRef.current = notes.map((v, i) => (i === d.n ? clamped : v))
      pluck(d.n, 0.6)
    }
  }
  const onTineUp = () => { drag.current = null }

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Lamellophone · 17 tines · steel on wood</p>
        <h1 className={s.title}>Thumb Piano</h1>
        <p className={s.lede}>A 17-tine kalimba with its tines drawn to length. Pluck a tine, or drag its tip to retune it: a steel tine’s pitch falls with the square of its length.</p>
      </header>

      <div className={s.bar}>
        <label className={s.field}><span>Tuning</span>
          <select value={scale} onChange={(e) => chooseScale(e.target.value)}>
            {Object.keys(SCALES).map((k) => <option key={k}>{k}</option>)}
            {scale === 'Custom' && <option>Custom</option>}
          </select>
        </label>
        <label className={s.check}><input type="checkbox" checked={buzz} onChange={(e) => setBuzz(e.target.checked)} /> Rattling bead</label>
        <p className={s.keysHint}>Keys A to ; and Q to U play the tines from left to right.</p>
      </div>

      <div className={s.board}>
        <svg viewBox={`0 80 ${BW} 330`} role="group" aria-label="Kalimba tines">
          <rect x="10" y="88" width={BW - 20} height="314" className={s.wood} />
          <circle cx={BW / 2} cy={378} r="16" className={s.hole} />
          <rect x="30" y={bridgeY - 6} width={BW - 60} height="12" className={s.bridge} />
          <rect x="30" y={bridgeY + 16} width={BW - 60} height="6" className={s.bar2} />
          {notes.map((m, n) => {
            const x = pitch * (slot(n) + 1)
            const L = lengthFor(m)
            const ringing = ring[n]
            return (
              <g key={n} className={s.tine} data-ring={ringing ? '1' : '0'} onPointerDown={(e) => onTineDown(n, e)} onPointerMove={onTineMove} onPointerUp={onTineUp} onPointerCancel={onTineUp}
                role="button" tabIndex={0} aria-label={`${midiName(m)}, key ${KEYS[slot(n)].toUpperCase()}`} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pluck(n) } }}>
                <rect x={x - pitch / 2} y={bridgeY - L - 10} width={pitch} height={L + 40} className={s.hit} />
                <rect x={x - 6} y={bridgeY - L} width="12" height={L + 26} className={s.steel} />
                <text x={x} y={bridgeY - L - 8} className={s.note}>{midiName(m).replace(/-?\d$/, '')}</text>
                <text x={x} y={bridgeY + 44} className={s.hz}>{Math.round(hz(m))}</text>
              </g>
            )
          })}
        </svg>
      </div>
      <p className={s.foot}>
        How it sounds: each tine is a steel bar clamped at one end. Its first overtone sits 6.27 times above the note and the next 17.55 times, which is why a kalimba sounds bell-like rather than like a string. Those overtones die away within a fraction of a second; the fundamental rings on through a resonance in the wooden box. Numbers under the bridge are each tine’s frequency in hertz.
      </p>
    </main>
  )
}
