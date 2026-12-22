import { useEffect, useRef, useState } from 'react'
import s from './steel-pan.module.css'

// A low-D tenor pan laid out in fourths and fifths: going round the rim each note is a fifth above
// the last one, and the same pitch class sits one octave up on the next ring in.
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
const FIFTHS = [2, 9, 4, 11, 6, 1, 8, 3, 10, 5, 0, 7] // D A E B F# C# G# D# A# F C G
interface Note { midi: number; ring: 0 | 1 | 2; ang: number; key: string }
const KEYS_OUT = 'zxcvbnm,./as'.split(''), KEYS_MID = 'dfghjkl;qwer'.split(''), KEYS_IN = 'tyu'.split('')
const NOTES: Note[] = []
FIFTHS.forEach((pc, k) => {
  const ang = -Math.PI / 2 + (k / 12) * Math.PI * 2
  const m0 = 60 + pc + (pc < 2 ? 12 : 0) // D4 up to C#5 on the outer ring
  NOTES.push({ midi: m0, ring: 0, ang, key: KEYS_OUT[k] })
  NOTES.push({ midi: m0 + 12, ring: 1, ang, key: KEYS_MID[k] })
})
;[[2, 0], [4, 2], [6, 4]].forEach(([pc, k], j) => NOTES.push({ midi: 74 + 12 + pc - 2, ring: 2, ang: -Math.PI / 2 + (k / 12) * Math.PI * 2, key: KEYS_IN[j] }))
const nameOf = (m: number) => NAMES[m % 12] + (Math.floor(m / 12) - 1)
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12)

class Pan {
  ctx: AudioContext
  out: GainNode
  verb: ConvolverNode
  noise: AudioBuffer
  constructor() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new AC()
    this.out = this.ctx.createGain(); this.out.gain.value = 0.55
    const comp = this.ctx.createDynamicsCompressor()
    this.out.connect(comp); comp.connect(this.ctx.destination)
    // a short yard-sized room
    const len = this.ctx.sampleRate * 1.4
    const ir = this.ctx.createBuffer(2, len, this.ctx.sampleRate)
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3) }
    this.verb = this.ctx.createConvolver(); this.verb.buffer = ir
    const vg = this.ctx.createGain(); vg.gain.value = 0.22
    this.verb.connect(vg); vg.connect(comp)
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.05, this.ctx.sampleRate)
    const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1
  }
  // tuners set the fundamental, the octave and the twelfth (or double octave) on each note area
  strike(midi: number, vel: number, partials: number[], sustain: number, sympathy: number) {
    const c = this.ctx, t = c.currentTime, f = hz(midi)
    const g = c.createGain(); g.gain.value = 1
    g.connect(this.out); g.connect(this.verb)
    const ratios = [1, 2, 3, 4], amps = partials, decays = [1.6, 0.9, 0.5, 0.35]
    ratios.forEach((r, i) => {
      if (amps[i] <= 0) return
      const o = c.createOscillator(); o.type = 'sine'
      // a hint of the pitch rising as the dent stops ringing hard, and a few cents of stretch
      o.frequency.setValueAtTime(f * r * (1 + i * 0.0012) * 0.997, t)
      o.frequency.exponentialRampToValueAtTime(f * r * (1 + i * 0.0012), t + 0.06)
      const og = c.createGain()
      const peak = vel * amps[i] * 0.22 * Math.min(1, 600 / (f * r) + 0.3)
      og.gain.setValueAtTime(0.0001, t)
      og.gain.linearRampToValueAtTime(peak, t + 0.004)
      og.gain.exponentialRampToValueAtTime(0.0001, t + decays[i] * sustain * (f < 400 ? 1.3 : 1))
      o.connect(og); og.connect(g)
      o.start(t); o.stop(t + decays[i] * sustain * 1.4 + 0.1)
    })
    // the stick: rubber on steel, a short bright tick
    const n = c.createBufferSource(); n.buffer = this.noise
    const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = Math.min(6000, f * 5); nf.Q.value = 2
    const ng = c.createGain(); ng.gain.setValueAtTime(vel * 0.12, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.03)
    n.connect(nf); nf.connect(ng); ng.connect(this.out); n.start(t)
    // neighbouring note areas tuned to the octave below or above ring along quietly
    if (sympathy > 0) for (const m of [midi - 12, midi + 12]) {
      if (!NOTES.some((x) => x.midi === m)) continue
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = hz(m)
      const og = c.createGain()
      og.gain.setValueAtTime(0.0001, t); og.gain.linearRampToValueAtTime(vel * 0.03 * sympathy, t + 0.08); og.gain.exponentialRampToValueAtTime(0.0001, t + 1.2 * sustain)
      o.connect(og); og.connect(g); o.start(t); o.stop(t + 1.3 * sustain + 0.1)
    }
  }
}

const RINGS = [
  { r: 205, rx: 44, ry: 34 },
  { r: 130, rx: 28, ry: 31 },
  { r: 52, rx: 24, ry: 19 },
]

export default function SteelPan() {
  const panRef = useRef<Pan | null>(null)
  const [ready, setReady] = useState(false)
  const [lit, setLit] = useState<Record<number, number>>({})
  const [last, setLast] = useState('')
  const [partials, setPartials] = useState<'tuned' | 'pure'>('tuned')
  const [sustain, setSustain] = useState(1)
  const [sym, setSym] = useState(true)
  const [labels, setLabels] = useState<'names' | 'keys'>('names')
  const opts = useRef({ partials: [1, 0.55, 0.32, 0.12], sustain: 1, sym: 1 })
  const rolls = useRef<Map<string, number>>(new Map())

  const start = () => {
    if (!panRef.current) { try { panRef.current = new Pan() } catch { return } }
    void panRef.current.ctx.resume()
    setReady(true)
  }
  const play = (n: Note, vel = 0.9) => {
    if (!panRef.current) start()
    const p = panRef.current
    if (!p) return
    p.strike(n.midi, vel, opts.current.partials, opts.current.sustain, opts.current.sym)
    setLit((o) => ({ ...o, [n.midi]: (o[n.midi] ?? 0) + 1 }))
    setLast(`${nameOf(n.midi)}  ${hz(n.midi).toFixed(1)} Hz`)
    window.setTimeout(() => setLit((o) => { const c = { ...o }; c[n.midi] = Math.max(0, (c[n.midi] ?? 1) - 1); return c }), 160)
  }
  // holding a note rolls it, the way panists sustain long notes
  const stopRoll = (id: string) => {
    const t = rolls.current.get(id + 't'); if (t) { window.clearTimeout(t); rolls.current.delete(id + 't') }
    const h = rolls.current.get(id); if (h) { window.clearInterval(h); rolls.current.delete(id) }
  }
  const roll = (id: string, n: Note) => {
    stopRoll(id)
    play(n)
    const t = window.setTimeout(() => {
      let k = 0
      rolls.current.set(id, window.setInterval(() => { k++; play(n, 0.5 + 0.15 * Math.sin(k)) }, 85))
    }, 220)
    rolls.current.set(id + 't', t)
  }
  const rollRef = useRef(roll), stopRef = useRef(stopRoll)
  useEffect(() => { rollRef.current = roll; stopRef.current = stopRoll })

  useEffect(() => {
    opts.current = { partials: partials === 'tuned' ? [1, 0.55, 0.32, 0.12] : [1, 0, 0, 0], sustain, sym: sym ? 1 : 0 }
  }, [partials, sustain, sym])

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      const n = NOTES.find((x) => x.key === e.key.toLowerCase())
      if (!n) return
      e.preventDefault()
      rollRef.current('k' + n.key, n)
    }
    const up = (e: KeyboardEvent) => { stopRef.current('k' + e.key.toLowerCase()) }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    const map = rolls.current
    return () => {
      window.removeEventListener('keydown', down); window.removeEventListener('keyup', up)
      for (const h of map.values()) { window.clearInterval(h); window.clearTimeout(h) }
      void panRef.current?.ctx.close()
    }
  }, [])

  const scale = () => {
    const seq = [62, 64, 66, 67, 69, 71, 73, 74, 76, 78, 79, 81, 83, 85, 86]
    seq.forEach((m, i) => window.setTimeout(() => { const n = NOTES.find((x) => x.midi === m); if (n) play(n, 0.8) }, i * 170))
  }

  const C = 260
  return (
    <div className={s.page}>
      <div className={s.wrap}>
        <div>
          <h1 className={s.h1}>Steel Pan</h1>
          <p className={s.lede}>A low-D tenor pan, 27 notes in fourths and fifths. Tap a note to strike it. Hold it down to roll it.</p>
          <div className={s.panWrap}>
            <svg className={s.pan} viewBox="0 0 520 520" role="group" aria-label="Pan face">
              <circle cx={C} cy={C} r={252} fill="#e7dfcd" stroke="#1d1b17" strokeWidth="3" />
              <circle cx={C} cy={C} r={242} fill="none" stroke="#1d1b17" strokeWidth="1" />
              <circle cx={C} cy={C} r={166} fill="none" stroke="#1d1b17" strokeWidth="0.8" strokeDasharray="3 4" />
              <circle cx={C} cy={C} r={90} fill="none" stroke="#1d1b17" strokeWidth="0.8" strokeDasharray="3 4" />
              {NOTES.map((n) => {
                const ring = RINGS[n.ring]
                const x = C + Math.cos(n.ang) * ring.r, y = C + Math.sin(n.ang) * ring.r
                const on = (lit[n.midi] ?? 0) > 0
                const id = 'p' + n.midi
                return (
                  <g key={n.midi} className={s.note} tabIndex={0} role="button" aria-label={nameOf(n.midi)}
                    onPointerDown={(e) => { e.preventDefault(); (e.currentTarget as Element).setPointerCapture?.(e.pointerId); roll(id, n) }}
                    onPointerUp={() => stopRoll(id)} onPointerCancel={() => stopRoll(id)} onPointerLeave={() => stopRoll(id)}
                    onKeyDown={(e) => { if (e.key === 'Enter') play(n) }}>
                    <ellipse cx={x} cy={y} rx={ring.rx} ry={ring.ry} transform={`rotate(${(n.ang * 180) / Math.PI + 90} ${x} ${y})`}
                      fill={on ? '#d49a2a' : '#f6f1e6'} stroke="#1d1b17" strokeWidth={on ? 2.5 : 1.5} />
                    <text x={x} y={y + 5} textAnchor="middle" fontSize={n.ring === 2 ? 12 : 15} fontWeight={700} fontFamily="Bricolage Grotesque, sans-serif" fill="#1d1b17" pointerEvents="none">
                      {labels === 'names' ? nameOf(n.midi).replace(/\d/, '') : n.key.toUpperCase()}
                    </text>
                    {labels === 'names' && <text x={x} y={y + 17} textAnchor="middle" fontSize="9" fontFamily="JetBrains Mono, monospace" fill="#6c665b" pointerEvents="none">{Math.floor(n.midi / 12) - 1}</text>}
                  </g>
                )
              })}
            </svg>
            {!ready && <div className={s.start}><button type="button" onClick={start}>Start sound</button></div>}
          </div>
          <p className={s.last} aria-live="polite">{last}</p>
        </div>
        <aside className={s.side}>
          <p className={s.k}>Tone</p>
          <div className={s.btns}>
            <button type="button" aria-pressed={partials === 'tuned'} onClick={() => setPartials('tuned')}>Tuned partials</button>
            <button type="button" aria-pressed={partials === 'pure'} onClick={() => setPartials('pure')}>Fundamental only</button>
          </div>
          <label className={s.ctl}><span>Ring time <span className={s.mono}>{sustain.toFixed(1)}x</span></span>
            <input type="range" min={0.4} max={2.5} step={0.1} value={sustain} onChange={(e) => setSustain(+e.target.value)} /></label>
          <div className={s.btns}>
            <button type="button" aria-pressed={sym} onClick={() => setSym(!sym)}>Sympathetic ring</button>
            <button type="button" onClick={scale}>Play a scale</button>
          </div>
          <p className={s.k}>Labels</p>
          <div className={s.btns}>
            <button type="button" aria-pressed={labels === 'names'} onClick={() => setLabels('names')}>Note names</button>
            <button type="button" aria-pressed={labels === 'keys'} onClick={() => setLabels('keys')}>Keyboard keys</button>
          </div>
          <p className={s.k}>How it is laid out</p>
          <p className={s.p}>Going round the rim, each note is a fifth above the one before: D, A, E, B and so on. So the two notes beside any note are its fifth and its fourth, which are the notes a melody reaches for most.</p>
          <p className={s.p}>The middle ring repeats the same notes an octave up, right behind their partners. Three high notes sit in the centre.</p>
          <p className={s.k}>How it is tuned</p>
          <p className={s.p}>A tuner hammers each note area so it rings at its own pitch and also at the octave and the twelfth above. That stack is what makes a pan sound like a pan; switch to fundamental only to hear it without. Struck notes also set the note an octave away humming.</p>
          <p className={s.p + ' ' + s.mono}>Keys: outer ring Z to A, middle ring D to R, centre T Y U.</p>
        </aside>
      </div>
    </div>
  )
}
