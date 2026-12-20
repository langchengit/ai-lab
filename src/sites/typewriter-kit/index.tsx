import { useCallback, useEffect, useRef, useState } from 'react'
import s from './typewriter-kit.module.css'

const VOICES = [
  { id: 'key', name: 'Key', mark: 'x', hint: 'a type bar hitting the platen' },
  { id: 'space', name: 'Space bar', mark: '_', hint: 'the long bar, a dull thud' },
  { id: 'shift', name: 'Shift', mark: '^', hint: 'the whole basket lifting and dropping' },
  { id: 'bell', name: 'Bell', mark: '*', hint: 'the margin bell' },
  { id: 'ret', name: 'Return', mark: '¶', hint: 'the carriage ratchet and slam' },
] as const
type VoiceId = (typeof VOICES)[number]['id']
const STEPS = 16
type Grid = Record<VoiceId, boolean[]>
const empty = (): Grid => ({ key: Array(STEPS).fill(false), space: Array(STEPS).fill(false), shift: Array(STEPS).fill(false), bell: Array(STEPS).fill(false), ret: Array(STEPS).fill(false) })
const fromStr = (rows: Record<VoiceId, string>): Grid => {
  const g = empty()
  for (const v of VOICES) g[v.id] = rows[v.id].split('').map((c) => c !== '.')
  return g
}
const PRESETS: { name: string; bpm: number; swing: number; g: Grid }[] = [
  { name: 'Office, 1958', bpm: 104, swing: 0.18, g: fromStr({ key: 'x.x.xx.xx.x.xx.x', space: '....x.......x...', shift: '..........x.....', bell: '................', ret: '...............x' }) },
  { name: 'Telegram', bpm: 132, swing: 0, g: fromStr({ key: 'xxx.xxx.xxx.x.x.', space: '...x...x...x....', shift: 'x...............', bell: '........x.......', ret: '...............x' }) },
  { name: 'Deadline', bpm: 168, swing: 0.1, g: fromStr({ key: 'xxxxxxx.xxxxxx.x', space: '.......x......x.', shift: 'x.......x.......', bell: '............x...', ret: '...............x' }) },
  { name: 'Slow letter', bpm: 76, swing: 0.32, g: fromStr({ key: 'x...x.x...x...x.', space: '..x.......x.....', shift: '........x.......', bell: '..............x.', ret: '...............x' }) },
]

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
    this.out.connect(comp); comp.connect(this.ctx.destination)
    const n = this.ctx.sampleRate
    this.noise = this.ctx.createBuffer(1, n, n)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1
  }
  private nz(t: number, dur: number, type: BiquadFilterType, f: number, q: number, g: number) {
    const c = this.ctx, src = c.createBufferSource()
    src.buffer = this.noise
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q
    const env = c.createGain()
    env.gain.setValueAtTime(g, t); env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(fl); fl.connect(env); env.connect(this.out)
    src.start(t, Math.random() * 0.8); src.stop(t + dur + 0.02)
  }
  private sine(t: number, f: number, dur: number, g: number, end = 1) {
    const c = this.ctx, o = c.createOscillator()
    o.frequency.setValueAtTime(f, t)
    if (end !== 1) o.frequency.exponentialRampToValueAtTime(f * end, t + dur)
    const env = c.createGain()
    env.gain.setValueAtTime(0.0001, t); env.gain.exponentialRampToValueAtTime(g, t + 0.002); env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(env); env.connect(this.out)
    o.start(t); o.stop(t + dur + 0.02)
  }
  play(v: VoiceId, t: number, vel = 1) {
    const j = 0.85 + Math.random() * 0.3 // no two strikes alike
    if (v === 'key') {
      this.nz(t, 0.008, 'bandpass', 3400 * j, 1.2, 0.9 * vel)
      this.nz(t, 0.045, 'bandpass', 1300 * j, 4, 0.5 * vel)
      this.sine(t, 190 * j, 0.03, 0.35 * vel, 0.7)
    } else if (v === 'space') {
      this.nz(t, 0.09, 'lowpass', 700, 0.8, 0.7 * vel)
      this.sine(t, 95, 0.08, 0.6 * vel, 0.6)
      this.nz(t + 0.01, 0.02, 'bandpass', 2200, 2, 0.25 * vel)
    } else if (v === 'shift') {
      this.nz(t, 0.06, 'bandpass', 420, 2, 0.8 * vel); this.sine(t, 70, 0.1, 0.7 * vel, 0.7)
      this.nz(t + 0.075, 0.05, 'bandpass', 900, 3, 0.45 * vel); this.sine(t + 0.075, 120, 0.05, 0.3 * vel)
    } else if (v === 'bell') {
      this.nz(t, 0.005, 'highpass', 5000, 0.7, 0.4 * vel)
      this.sine(t, 2960, 1.4, 0.32 * vel); this.sine(t, 2960 * 2.76, 0.45, 0.1 * vel); this.sine(t, 2960 * 5.4, 0.16, 0.05 * vel)
    } else {
      // ratchet: clicks that speed up as the carriage runs back, then the slam
      let tt = t
      for (let i = 0; i < 11; i++) { this.nz(tt, 0.012, 'bandpass', 2600 + i * 60, 3, 0.35 * vel); tt += 0.026 - i * 0.0014 }
      this.nz(tt, 0.16, 'lowpass', 900, 1, 0.9 * vel)
      this.sine(tt, 62, 0.16, 0.8 * vel, 0.7)
      this.nz(tt, 0.01, 'bandpass', 4200, 2, 0.4 * vel)
    }
  }
}

export default function TypewriterKit() {
  const [grid, setGrid] = useState<Grid>(() => PRESETS[0].g)
  const [bpm, setBpm] = useState(PRESETS[0].bpm)
  const [swing, setSwing] = useState(PRESETS[0].swing)
  const [playing, setPlaying] = useState(false)
  const [step, setStep] = useState(-1)
  const [words, setWords] = useState('Dear Sir, further to your letter of the ninth, we regret')
  const [lines, setLines] = useState<string[]>([''])
  const kit = useRef<Kit | null>(null)
  const st = useRef({ grid, bpm, swing, words, next: 0, at: 0, cursor: 0, upper: false })
  useEffect(() => { Object.assign(st.current, { grid, bpm, swing, words }) }, [grid, bpm, swing, words])
  const timer = useRef(0)
  const visual = useRef<{ t: number; step: number }[]>([])
  const raf = useRef(0)

  const ensure = () => {
    if (!kit.current) { try { kit.current = new Kit() } catch { return null } }
    if (kit.current.ctx.state === 'suspended') void kit.current.ctx.resume()
    return kit.current
  }

  // the typed sheet: each key step prints the next letter of the words, space prints a space, return feeds a line
  const typeOut = useCallback((ev: { key: boolean; space: boolean; shift: boolean; ret: boolean }) => {
    const S = st.current
    if (ev.shift) S.upper = true
    let add = ''
    if (ev.key) {
      // the key row types the words' letters in order; the space bar row supplies the spaces
      const letters = (S.words || 'x').replace(/\s+/g, '')
      const ch = letters[S.cursor % letters.length] ?? 'x'
      S.cursor++
      add += S.upper ? ch.toUpperCase() : ch
      S.upper = false
    }
    if (ev.space) add += ' '
    setLines((ls) => {
      const out = ls.slice()
      out[out.length - 1] = (out[out.length - 1] + add).slice(0, 46)
      if (ev.ret) out.push('')
      return out.slice(-7)
    })
  }, [])

  const tick = useCallback(() => {
    const k = kit.current
    if (!k) return
    const S = st.current
    const sixteenth = 60 / S.bpm / 4
    while (S.at < k.ctx.currentTime + 0.12) {
      const i = S.next % STEPS
      const t = S.at + (i % 2 ? sixteenth * S.swing : 0)
      const g = S.grid
      for (const v of VOICES) if (g[v.id][i]) k.play(v.id, t, i % 4 === 0 ? 1 : 0.85)
      visual.current.push({ t, step: i })
      const ev = { key: g.key[i], space: g.space[i], shift: g.shift[i], ret: g.ret[i] }
      const delay = Math.max(0, (t - k.ctx.currentTime) * 1000)
      window.setTimeout(() => typeOut(ev), delay)
      S.next++
      S.at += sixteenth
    }
  }, [typeOut])

  const start = () => {
    const k = ensure()
    if (!k) return
    st.current.next = 0
    st.current.at = k.ctx.currentTime + 0.05
    timer.current = window.setInterval(tick, 25)
    tick()
    const draw = () => {
      raf.current = requestAnimationFrame(draw)
      const now = k.ctx.currentTime
      const q = visual.current
      while (q.length > 1 && q[1].t <= now) q.shift()
      if (q.length && q[0].t <= now) setStep(q[0].step)
    }
    raf.current = requestAnimationFrame(draw)
    setPlaying(true)
  }
  const stop = () => {
    window.clearInterval(timer.current)
    cancelAnimationFrame(raf.current)
    visual.current = []
    setStep(-1)
    setPlaying(false)
  }
  useEffect(() => () => { window.clearInterval(timer.current); cancelAnimationFrame(raf.current); void kit.current?.ctx.close() }, [])

  // play the kit from the keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'BUTTON' || t.tagName === 'SELECT')) return
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const k = kit.current
      if (!k) return
      const now = k.ctx.currentTime
      if (e.key === 'Enter') { k.play('ret', now); typeOut({ key: false, space: false, shift: false, ret: true }) }
      else if (e.key === ' ') { e.preventDefault(); k.play('space', now); typeOut({ key: false, space: true, shift: false, ret: false }) }
      else if (e.key === 'Shift') k.play('shift', now)
      else if (e.key === 'Tab') return
      else if (e.key.length === 1) {
        k.play('key', now)
        const ch = e.key
        setLines((ls) => { const out = ls.slice(); out[out.length - 1] = (out[out.length - 1] + ch).slice(0, 46); return out })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [typeOut])

  const toggle = (v: VoiceId, i: number) => {
    ensure()
    setGrid((g) => ({ ...g, [v]: g[v].map((x, j) => (j === i ? !x : x)) }))
    if (!grid[v][i] && kit.current) kit.current.play(v, kit.current.ctx.currentTime)
  }
  const preset = (i: number) => { const p = PRESETS[i]; setGrid(p.g); setBpm(p.bpm); setSwing(p.swing) }

  return (
    <div className={s.page}>
      <header className={s.head}>
        <h1 className={s.title}>Typewriter Kit</h1>
        <p className={s.lede}>A 16-step drum machine whose five voices are synthesized typewriter sounds. The beat types a letter as it plays. You can also play it from your keyboard.</p>
      </header>

      <section className={s.machine}>
        <div className={s.bar}>
          <button type="button" className={s.play} onClick={playing ? stop : start} aria-pressed={playing}>{playing ? 'Stop' : 'Play'}</button>
          <label className={s.knob}><span>Tempo <b>{bpm}</b></span><input type="range" min="60" max="200" value={bpm} onChange={(e) => setBpm(+e.target.value)} /></label>
          <label className={s.knob}><span>Swing <b>{Math.round(swing * 100)}%</b></span><input type="range" min="0" max="0.5" step="0.01" value={swing} onChange={(e) => setSwing(+e.target.value)} /></label>
          <label className={s.knob}><span>Pattern</span>
            <select onChange={(e) => { if (e.target.value !== '') preset(+e.target.value) }} defaultValue="0">
              {PRESETS.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
            </select></label>
          <button type="button" className={s.clear} onClick={() => setGrid(empty())}>Clear</button>
        </div>

        <div className={s.sheet} role="grid" aria-label="Pattern">
          <div className={s.ruler} aria-hidden="true">
            <span />
            {Array.from({ length: STEPS }, (_, i) => <i key={i} data-on={i === step ? '1' : '0'}>{i % 4 === 0 ? i / 4 + 1 : '·'}</i>)}
          </div>
          {VOICES.map((v) => (
            <div key={v.id} className={s.row} role="row">
              <span className={s.name} title={v.hint}>{v.name}</span>
              {grid[v.id].map((on, i) => (
                <button key={i} type="button" role="gridcell" className={s.cell} data-on={on ? '1' : '0'} data-now={i === step ? '1' : '0'} data-beat={i % 4 === 0 ? '1' : '0'}
                  aria-pressed={on} aria-label={`${v.name}, step ${i + 1}`} onClick={() => toggle(v.id, i)}>{on ? v.mark : ''}</button>
              ))}
            </div>
          ))}
        </div>
      </section>

      <section className={s.paper}>
        <label className={s.words}><span>Words the key row types</span><input value={words} onChange={(e) => { setWords(e.target.value); st.current.cursor = 0 }} maxLength={200} /></label>
        <div className={s.platen} aria-live="off">
          {lines.map((l, i) => <p key={i} className={s.typed}>{l}{i === lines.length - 1 && <span className={s.caret} />}</p>)}
        </div>
        <button type="button" className={s.clear} onClick={() => { setLines(['']); st.current.cursor = 0 }}>Pull the sheet</button>
      </section>

      <footer className={s.foot}>
        <p>Every sound is made in the browser from filtered noise and a few sine waves: a short bright click and a hollow knock for a key, a low thud for the space bar, two knocks for the shift basket, three inharmonic partials for the bell, and a run of speeding clicks and a slam for the return. Each strike is pitched a little differently, the way real type bars are. Sound starts when you press Play or a pad.</p>
      </footer>
    </div>
  )
}
