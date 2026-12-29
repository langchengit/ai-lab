import { useCallback, useEffect, useRef, useState } from 'react'
import s from './flue-pipe.module.css'

// A flue pipe, worked out the textbook way.
// Speed of sound c = 331.3 + 0.606 T m/s. An open pipe sounds c / 2L', a stopped pipe c / 4L',
// where L' is the body length plus an end correction of about 0.3 of the diameter at each open end.
// The tone is drawn as a sum of harmonics: narrow pipes and low mouths keep more upper harmonics,
// stopped pipes lose the even ones. That part is a sketch of how pipes behave, not a measured model.
const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
const KEYS = 'awsedftgyhujk'
const H = 16

function noteName(f: number) {
  const m = 69 + 12 * Math.log2(f / 440)
  const r = Math.round(m)
  return { name: `${NAMES[((r % 12) + 12) % 12]}${Math.floor(r / 12) - 1}`, cents: Math.round((m - r) * 100) }
}

export default function FluePipe() {
  const [len, setLen] = useState(60) // cm of body
  const [dia, setDia] = useState(5) // cm
  const [cut, setCut] = useState(0.28) // mouth height over mouth width
  const [stopped, setStopped] = useState(false)
  const [temp, setTemp] = useState(18)
  const [playing, setPlaying] = useState(false)
  const ctxRef = useRef<AudioContext | null>(null)
  const voice = useRef<{ stop: () => void } | null>(null)

  const c = 331.3 + 0.606 * temp
  const eff = (len + (stopped ? 1 : 2) * 0.3 * dia) / 100
  const f = stopped ? c / (4 * eff) : c / (2 * eff)
  const ratio = len / dia // length to diameter: high is narrow
  const amps = (() => {
    // brighter when narrow and when the mouth is cut low
    const k = Math.max(0.6, 2.6 - Math.log2(Math.max(1, ratio)) * 0.32 + (cut - 0.25) * 3)
    return Array.from({ length: H }, (_, i) => { const n = i + 1; if (stopped && n % 2 === 0) return n === 2 ? 0.04 : 0; return 1 / Math.pow(n, k) })
  })()
  const note = noteName(f)

  const ensure = () => {
    if (!ctxRef.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      ctxRef.current = new AC()
    }
    if (ctxRef.current.state === 'suspended') void ctxRef.current.resume()
    return ctxRef.current
  }

  const start = useCallback((freq: number, a: number[]) => {
    const ctx = ensure()
    voice.current?.stop()
    const t = ctx.currentTime
    const real = new Float32Array(H + 1), imag = new Float32Array(H + 1)
    a.forEach((v, i) => { if (freq * (i + 1) < 16000) imag[i + 1] = v })
    const o = ctx.createOscillator()
    o.setPeriodicWave(ctx.createPeriodicWave(real, imag))
    o.frequency.value = freq
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22, t + 0.06)
    // the pipe takes a moment to settle on its note, so it starts a little flat
    o.frequency.setValueAtTime(freq * 0.985, t); o.frequency.exponentialRampToValueAtTime(freq, t + 0.08)
    // wind noise through the mouth, and the chiff as it starts
    const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const n = ctx.createBufferSource(); n.buffer = nb; n.loop = true
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = Math.min(9000, freq * 3); bp.Q.value = 4
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.18, t); ng.gain.exponentialRampToValueAtTime(0.012, t + 0.09)
    n.connect(bp); bp.connect(ng); ng.connect(ctx.destination)
    o.connect(g); g.connect(ctx.destination)
    o.start(t); n.start(t)
    setPlaying(true)
    voice.current = {
      stop: () => {
        const e = ctx.currentTime
        g.gain.cancelScheduledValues(e); g.gain.setTargetAtTime(0, e, 0.03)
        ng.gain.cancelScheduledValues(e); ng.gain.setTargetAtTime(0, e, 0.02)
        o.stop(e + 0.3); n.stop(e + 0.3)
        setPlaying(false)
      },
    }
  }, [])
  const stop = useCallback(() => { voice.current?.stop(); voice.current = null }, [])

  // a rank of 13 pipes from this one up an octave, diameters halving on the 17th pipe
  const rank = Array.from({ length: 13 }, (_, i) => {
    const fi = f * Math.pow(2, i / 12)
    const di = dia * Math.pow(0.5, i / 16)
    const li = (stopped ? c / (4 * fi) : c / (2 * fi)) * 100 - (stopped ? 1 : 2) * 0.3 * di
    return { f: fi, d: di, l: li }
  })

  useEffect(() => {
    const held = new Set<string>()
    const down = (e: KeyboardEvent) => {
      if (e.repeat || (e.target as HTMLElement).tagName === 'INPUT') return
      const i = KEYS.indexOf(e.key.toLowerCase())
      if (i < 0) return
      held.add(e.key.toLowerCase())
      start(rank[i].f, amps)
    }
    const up = (e: KeyboardEvent) => { held.delete(e.key.toLowerCase()); if (!held.size) stop() }
    window.addEventListener('keydown', down); window.addEventListener('keyup', up)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up) }
  })
  useEffect(() => () => { voice.current?.stop(); void ctxRef.current?.close() }, [])

  // drawing: the pipe in front view at a fixed scale
  const S = 3.2 // px per cm
  const pw = dia * S, foot = 14 * S, body = len * S
  const mouthH = Math.max(2, dia * 0.785 * cut * S) // mouth width is about a quarter of the circumference
  const DW = 220, DH = Math.max(260, body + foot + 56)
  const x0 = DW / 2 - pw / 2, top = 36

  const slider = (label: string, v: number, set: (n: number) => void, min: number, max: number, step: number, unit: string, fmt = (n: number) => String(n)) => (
    <label className={s.sl}><span>{label}</span><input type="range" min={min} max={max} step={step} value={v} onChange={(e) => set(Number(e.target.value))} /><b>{fmt(v)} {unit}</b></label>
  )

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Pipe scaling sheet</p>
        <h1>Flue Pipe</h1>
        <p className={s.lede}>Set the length, width and mouth of an organ flue pipe, then blow it. Hold the button, or play a rank of thirteen pipes on the keys A to K.</p>
      </header>

      <div className={s.layout}>
        <figure className={s.drawing}>
          <svg viewBox={`0 0 ${DW} ${DH}`} role="img" aria-label={`Front view of a ${stopped ? 'stopped' : 'open'} pipe ${len} cm long and ${dia} cm wide`}>
            {stopped && <rect x={x0 - 3} y={top - 8} width={pw + 6} height={10} className={s.cap} />}
            <rect x={x0} y={top} width={pw} height={body} className={s.body} />
            <rect x={x0 + pw * 0.2} y={top + body - mouthH} width={pw * 0.6} height={mouthH} className={s.mouth} />
            <line x1={x0 + pw * 0.2} x2={x0 + pw * 0.8} y1={top + body} y2={top + body} className={s.ink} />
            <path d={`M${x0} ${top + body} L${x0 + pw * 0.5 - 3} ${top + body + foot} L${x0 + pw * 0.5 + 3} ${top + body + foot} L${x0 + pw} ${top + body} Z`} className={s.body} />
            <line x1={x0 + pw + 14} x2={x0 + pw + 14} y1={top} y2={top + body} className={s.dim} />
            <text x={x0 + pw + 18} y={top + body / 2} className={s.lab}>{len} cm</text>
            <line x1={x0} x2={x0 + pw} y1={top - 14} y2={top - 14} className={s.dim} />
            <text x={x0 + pw / 2} y={top - 18} className={s.lab} textAnchor="middle">{dia} cm</text>
          </svg>
          <figcaption>Front view, drawn to scale with its foot.</figcaption>
        </figure>

        <section className={s.controls}>
          <div className={s.readout}>
            <div><span>Pitch</span><b>{f.toFixed(1)} Hz</b></div>
            <div><span>Nearest note</span><b>{note.name} <small>{note.cents >= 0 ? '+' : ''}{note.cents} cents</small></b></div>
            <div><span>Length to width</span><b>{ratio.toFixed(1)}</b></div>
          </div>
          {slider('Body length', len, setLen, 8, 250, 1, 'cm')}
          {slider('Diameter', dia, setDia, 0.8, 16, 0.1, 'cm', (n) => n.toFixed(1))}
          {slider('Mouth height', cut, setCut, 0.15, 0.45, 0.01, 'of width', (n) => n.toFixed(2))}
          {slider('Air temperature', temp, setTemp, 0, 32, 1, '°C')}
          <div className={s.row} role="group" aria-label="Pipe top">
            <button aria-pressed={!stopped} onClick={() => setStopped(false)}>Open top</button>
            <button aria-pressed={stopped} onClick={() => setStopped(true)}>Stopped top</button>
          </div>
          <button className={s.blow} aria-pressed={playing}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start(f, amps) }} onPointerUp={stop} onPointerCancel={stop}
            onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start(f, amps) } }} onKeyUp={(e) => { if (e.key === ' ' || e.key === 'Enter') stop() }}>
            {playing ? 'Sounding' : 'Hold to blow'}
          </button>

          <h2>Harmonics</h2>
          <svg viewBox="0 0 320 90" className={s.spec} role="img" aria-label="Relative strength of the first sixteen harmonics">
            {amps.map((a, i) => <rect key={i} x={4 + i * 19.6} y={84 - Math.max(0.5, a * 80)} width={13} height={Math.max(0.5, a * 80)} className={s.bar} />)}
            <line x1={0} x2={320} y1={84.5} y2={84.5} className={s.ink} />
          </svg>
          <p className={s.note}>Narrow pipes sound stringy and wide ones like a flute. A stopped pipe sounds an octave lower than an open one of the same length and loses its even harmonics. Warm air carries sound faster, so every pipe goes sharp as the room warms.</p>
        </section>
      </div>

      <section className={s.rank} aria-labelledby="fp-rank">
        <h2 id="fp-rank">A rank from this pipe</h2>
        <div className={s.pipes}>
          {rank.map((p, i) => (
            <button key={i} className={s.rp} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start(p.f, amps) }} onPointerUp={stop} onPointerCancel={stop} aria-label={`${noteName(p.f).name}, ${p.l.toFixed(1)} cm`}>
              <span className={s.rpBody} style={{ height: `${Math.max(6, (p.l / rank[0].l) * 140)}px`, width: `${Math.max(4, p.d * 4)}px` }} />
              <kbd>{KEYS[i].toUpperCase()}</kbd>
              <small>{noteName(p.f).name}</small>
            </button>
          ))}
        </div>
        <p className={s.note}>Each pipe is cut a semitone above the one before, and the diameter halves every 16 semitones (halving on the 17th pipe), a common way to scale a rank.</p>
      </section>
    </main>
  )
}
