import { useCallback, useEffect, useRef, useState } from 'react'
import s from './step-bench.module.css'

const VOICES = ['Kick', 'Snare', 'Clap', 'Closed hat', 'Open hat', 'Tom'] as const
const SHORT = ['BD', 'SD', 'CP', 'CH', 'OH', 'LT']
const STEPS = 16
type Grid = boolean[][]

const PRESETS: { name: string; rows: string[] }[] = [
  { name: 'Four on the floor', rows: ['8888', '0808', '0000', '2222', '0000', '0000'] },
  { name: 'Broken beat', rows: ['8124', '0808', '0001', 'aaaa', '0200', '0040'] },
  { name: 'Half time', rows: ['8020', '0080', '0080', 'aaaa', '0002', '0004'] },
  { name: 'Shuffle', rows: ['8a08', '0808', '0000', 'bbbb', '0000', '0010'] },
]

const empty = (): Grid => VOICES.map(() => Array(STEPS).fill(false))
const toHex = (row: boolean[]) => {
  let out = ''
  for (let g = 0; g < 4; g++) {
    let n = 0
    for (let b = 0; b < 4; b++) if (row[g * 4 + b]) n |= 8 >> b
    out += n.toString(16)
  }
  return out
}
const fromHex = (h: string): boolean[] => {
  const row: boolean[] = []
  for (let g = 0; g < 4; g++) {
    const n = parseInt(h[g] ?? '0', 16) || 0
    for (let b = 0; b < 4; b++) row.push(!!(n & (8 >> b)))
  }
  return row
}

interface State { grid: Grid; bpm: number; swing: number; levels: number[]; tunes: number[] }
const DEFAULT: State = {
  grid: PRESETS[0].rows.map(fromHex),
  bpm: 118,
  swing: 0,
  levels: [0.9, 0.7, 0.6, 0.45, 0.4, 0.6],
  tunes: [1, 1, 1, 1, 1, 1],
}

function readHash(): State {
  try {
    const q = new URLSearchParams(window.location.hash.slice(1))
    const p = q.get('p')
    if (!p) return DEFAULT
    const rows = p.split('.')
    return {
      ...DEFAULT,
      grid: VOICES.map((_, i) => fromHex(rows[i] ?? '0000')),
      bpm: Math.min(200, Math.max(60, +(q.get('t') ?? 118) || 118)),
      swing: Math.min(60, Math.max(0, +(q.get('s') ?? 0) || 0)),
    }
  } catch {
    return DEFAULT
  }
}

// ---------- synth ----------
class Kit {
  ctx: AudioContext
  out: GainNode
  noise: AudioBuffer
  constructor() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new AC()
    this.out = this.ctx.createGain()
    this.out.gain.value = 0.8
    const comp = this.ctx.createDynamicsCompressor()
    this.out.connect(comp).connect(this.ctx.destination)
    const len = this.ctx.sampleRate
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
  }
  env(t: number, peak: number, decay: number) {
    const g = this.ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.003)
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay)
    g.connect(this.out)
    return g
  }
  osc(t: number, type: OscillatorType, f0: number, f1: number, sweep: number, dest: AudioNode, dur: number) {
    const o = this.ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(f0, t)
    o.frequency.exponentialRampToValueAtTime(f1, t + sweep)
    o.connect(dest)
    o.start(t)
    o.stop(t + dur)
  }
  hiss(t: number, dest: AudioNode, dur: number, type: BiquadFilterType, freq: number, q = 0.7) {
    const src = this.ctx.createBufferSource()
    src.buffer = this.noise
    const f = this.ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    src.connect(f).connect(dest)
    src.start(t, Math.random() * 0.5)
    src.stop(t + dur)
  }
  play(v: number, t: number, level: number, tune: number) {
    if (level <= 0) return
    switch (v) {
      case 0: { // kick
        const g = this.env(t, level, 0.45)
        this.osc(t, 'sine', 160 * tune, 42 * tune, 0.11, g, 0.5)
        const c = this.env(t, level * 0.3, 0.02)
        this.osc(t, 'square', 1200, 300, 0.01, c, 0.03)
        break
      }
      case 1: { // snare
        const n = this.env(t, level * 0.8, 0.2)
        this.hiss(t, n, 0.22, 'highpass', 1200 * tune)
        const b = this.env(t, level * 0.5, 0.1)
        this.osc(t, 'triangle', 220 * tune, 160 * tune, 0.08, b, 0.12)
        break
      }
      case 2: { // clap: three quick bursts then a tail
        for (let k = 0; k < 3; k++) {
          const g = this.env(t + k * 0.011, level * 0.7, 0.012 + k * 0.004 + (k === 2 ? 0.16 : 0))
          this.hiss(t + k * 0.011, g, 0.2, 'bandpass', 1400 * tune, 1.4)
        }
        break
      }
      case 3: { // closed hat
        const g = this.env(t, level * 0.6, 0.05)
        this.hiss(t, g, 0.06, 'highpass', 7500 * tune)
        break
      }
      case 4: { // open hat
        const g = this.env(t, level * 0.5, 0.32)
        this.hiss(t, g, 0.34, 'highpass', 6800 * tune)
        break
      }
      case 5: { // tom
        const g = this.env(t, level, 0.32)
        this.osc(t, 'sine', 210 * tune, 120 * tune, 0.18, g, 0.34)
        break
      }
    }
  }
}

export default function StepBench() {
  const [st, setSt] = useState<State>(DEFAULT)
  const stRef = useRef(st)
  const [playing, setPlaying] = useState(false)
  const [cur, setCur] = useState(-1)
  const kitRef = useRef<Kit | null>(null)
  const timerRef = useRef(0)
  const nextRef = useRef({ step: 0, time: 0 })
  const queueRef = useRef<{ step: number; time: number }[]>([])
  const loaded = useRef(false)

  // read the pattern from the URL once, after mount
  useEffect(() => {
    const h = readHash()
    stRef.current = h
    setSt(h)
    loaded.current = true
  }, [])

  // write the pattern back to the URL
  useEffect(() => {
    stRef.current = st
    if (!loaded.current) return
    const p = st.grid.map(toHex).join('.')
    try {
      window.history.replaceState(null, '', `#p=${p}&t=${st.bpm}&s=${st.swing}`)
    } catch { /* ignore */ }
  }, [st])

  const schedule = useCallback(() => {
    const kit = kitRef.current
    if (!kit) return
    const S = stRef.current
    const ahead = kit.ctx.currentTime + 0.12
    const n = nextRef.current
    while (n.time < ahead) {
      const sixteenth = 60 / S.bpm / 4
      const swingDelay = n.step % 2 === 1 ? (S.swing / 100) * sixteenth * 0.66 : 0
      for (let v = 0; v < VOICES.length; v++) {
        if (S.grid[v][n.step]) kit.play(v, n.time + swingDelay, S.levels[v], S.tunes[v])
      }
      queueRef.current.push({ step: n.step, time: n.time + swingDelay })
      n.time += sixteenth
      n.step = (n.step + 1) % STEPS
    }
  }, [])

  const start = useCallback(() => {
    if (!kitRef.current) kitRef.current = new Kit()
    const kit = kitRef.current
    void kit.ctx.resume()
    nextRef.current = { step: 0, time: kit.ctx.currentTime + 0.06 }
    queueRef.current = []
    schedule()
    timerRef.current = window.setInterval(schedule, 25)
    setPlaying(true)
  }, [schedule])

  const stop = useCallback(() => {
    window.clearInterval(timerRef.current)
    setPlaying(false)
    setCur(-1)
  }, [])

  // playhead follows the audio clock
  useEffect(() => {
    if (!playing) return
    let raf = 0
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const kit = kitRef.current
      if (!kit) return
      const q = queueRef.current
      const now = kit.ctx.currentTime
      let shown = -1
      while (q.length && q[0].time <= now) shown = q.shift()!.step
      if (shown >= 0) setCur(shown)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  useEffect(() => () => {
    window.clearInterval(timerRef.current)
    void kitRef.current?.ctx.close()
  }, [])

  // space bar plays and stops
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' || tag === 'BUTTON' || tag === 'SELECT') return
      e.preventDefault()
      if (playing) stop()
      else start()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [playing, start, stop])

  const toggle = (v: number, i: number) => {
    const kit = kitRef.current
    if (!st.grid[v][i] && kit && !playing) kit.play(v, kit.ctx.currentTime, st.levels[v], st.tunes[v])
    setSt((o) => {
      const grid = o.grid.map((r) => [...r])
      grid[v][i] = !grid[v][i]
      return { ...o, grid }
    })
  }
  const setArr = (k: 'levels' | 'tunes', v: number, val: number) =>
    setSt((o) => {
      const a = [...o[k]]
      a[v] = val
      return { ...o, [k]: a }
    })
  const randomize = () => {
    const dens = [0.3, 0.18, 0.1, 0.5, 0.08, 0.1]
    setSt((o) => ({
      ...o,
      grid: VOICES.map((_, v) => Array.from({ length: STEPS }, (_, i) => (v === 0 && i % 4 === 0 ? Math.random() < 0.85 : Math.random() < dens[v]))),
    }))
  }
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard?.writeText(window.location.href).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    })
  }

  return (
    <div className={s.page}>
      <div className={s.unit}>
        <header className={s.plate}>
          <div>
            <p className={s.model}>Model SB-16 · six-voice rhythm bench</p>
            <h1 className={s.title}>Step Bench</h1>
          </div>
          <div className={s.transport}>
            <button type="button" className={`${s.play} ${playing ? s.live : ''}`} onClick={playing ? stop : start} aria-pressed={playing}>
              {playing ? 'Stop' : 'Play'}
            </button>
          </div>
        </header>

        <div className={s.knobs}>
          <label className={s.ctl}>
            <span>Tempo <b>{st.bpm}</b> bpm</span>
            <input type="range" min={60} max={200} value={st.bpm} onChange={(e) => setSt((o) => ({ ...o, bpm: +e.target.value }))} />
          </label>
          <label className={s.ctl}>
            <span>Swing <b>{st.swing}</b>%</span>
            <input type="range" min={0} max={60} value={st.swing} onChange={(e) => setSt((o) => ({ ...o, swing: +e.target.value }))} />
          </label>
          <label className={s.ctl}>
            <span>Pattern</span>
            <select
              defaultValue=""
              onChange={(e) => {
                const p = PRESETS[+e.target.value]
                if (p) setSt((o) => ({ ...o, grid: p.rows.map(fromHex) }))
                e.target.value = ''
              }}
            >
              <option value="" disabled>Load a preset</option>
              {PRESETS.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
            </select>
          </label>
        </div>

        <div className={s.matrix} role="grid" aria-label="Step grid">
          <div className={s.ruler} aria-hidden="true">
            <span />
            {Array.from({ length: STEPS }, (_, i) => (
              <span key={i} className={cur === i ? s.here : undefined}>{i + 1}</span>
            ))}
          </div>
          {VOICES.map((name, v) => (
            <div key={name} className={s.row} role="row">
              <span className={s.vname} title={name}>
                <b>{SHORT[v]}</b> <em>{name}</em>
              </span>
              {st.grid[v].map((on, i) => (
                <button
                  key={i}
                  type="button"
                  role="gridcell"
                  aria-label={`${name} step ${i + 1}`}
                  aria-pressed={on}
                  className={`${s.step} ${i % 4 === 0 ? s.beat : ''} ${on ? s.on : ''} ${cur === i ? s.cur : ''}`}
                  onClick={() => toggle(v, i)}
                />
              ))}
            </div>
          ))}
        </div>

        <div className={s.mixer}>
          {VOICES.map((name, v) => (
            <fieldset key={name} className={s.chan}>
              <legend>{SHORT[v]}</legend>
              <label>
                <span>Level</span>
                <input type="range" min={0} max={1} step={0.05} value={st.levels[v]} onChange={(e) => setArr('levels', v, +e.target.value)} />
              </label>
              <label>
                <span>Tune</span>
                <input type="range" min={0.5} max={2} step={0.05} value={st.tunes[v]} onChange={(e) => setArr('tunes', v, +e.target.value)} />
              </label>
            </fieldset>
          ))}
        </div>

        <footer className={s.foot}>
          <div className={s.btns}>
            <button type="button" onClick={randomize}>Random</button>
            <button type="button" onClick={() => setSt((o) => ({ ...o, grid: empty() }))}>Clear</button>
            <button type="button" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
          </div>
          <p className={s.note}>Space plays and stops. The pattern, tempo and swing live in the page address, so a copied link brings them back. Every sound is synthesized in your browser.</p>
        </footer>
      </div>
    </div>
  )
}
