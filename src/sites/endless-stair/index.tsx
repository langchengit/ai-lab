import { useCallback, useEffect, useRef, useState } from 'react'
import { C0, Engine, NAMES, envGain, layout, pcOf, type Mode, type Params, type Shape, type Wave } from './engine'
import s from './endless-stair.module.css'

const KEY = 'ai-lab:endless-stair:'
const KEYMAP = ['a', 'w', 's', 'e', 'd', 'f', 't', 'g', 'y', 'h', 'u', 'j']
const MODES: { id: Mode; label: string; tag: string }[] = [
  { id: 'scale', label: 'Shepard scale', tag: 'A' },
  { id: 'glide', label: 'Risset glissando', tag: 'B' },
  { id: 'keys', label: 'Play the stair', tag: 'C' },
]

const DEFAULTS: Params = { centre: 440, width: 8, shape: 'cosine', n: 8, wave: 'sine', volume: 0.5, speed: 1, rate: 3, dir: 1 }

type Votes = Record<number, [number, number]> // pitch class of the first tone -> [heard up, heard down]

// ---------- Fig. 1: spectrum ----------
const SW = 800, SH = 250, SL = 44, SR = 14, ST = 16, SB = 40
const FX0 = Math.log2(20 / C0), FX1 = Math.log2(20000 / C0)
const sx = (x: number) => SL + ((x - FX0) / (FX1 - FX0)) * (SW - SL - SR)
const sy = (g: number) => ST + (1 - g) * (SH - ST - SB)
const TICKS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]
const tickLabel = (f: number) => (f >= 1000 ? `${f / 1000}k` : `${f}`)

function Spectrum({ q, e, lit }: { q: number; e: Params; lit: boolean }) {
  const parts = layout(q / 12, e)
  const c = Math.log2(e.centre / C0)
  const pts: string[] = []
  for (let i = 0; i <= 200; i++) {
    const x = FX0 + ((FX1 - FX0) * i) / 200
    pts.push(`${sx(x).toFixed(1)},${sy(envGain(x, e)).toFixed(1)}`)
  }
  const lo = c - e.n / 2, hi = c + e.n / 2
  return (
    <svg className={s.fig} viewBox={`0 0 ${SW} ${SH}`} role="img" aria-label="Spectrum: partial amplitudes against log frequency, with the spectral envelope">
      <rect x={SL} y={ST} width={SW - SL - SR} height={SH - ST - SB} className={s.frame} />
      {TICKS.map((f) => {
        const X = sx(Math.log2(f / C0))
        return (
          <g key={f}>
            <line x1={X} x2={X} y1={SH - SB} y2={SH - SB + 5} className={s.axis} />
            <line x1={X} x2={X} y1={ST} y2={SH - SB} className={s.grid} />
            <text x={X} y={SH - SB + 17} className={s.tick} textAnchor="middle">{tickLabel(f)}</text>
          </g>
        )
      })}
      {[0, 0.5, 1].map((g) => (
        <g key={g}>
          <line x1={SL - 5} x2={SL} y1={sy(g)} y2={sy(g)} className={s.axis} />
          <text x={SL - 8} y={sy(g) + 4} className={s.tick} textAnchor="end">{g.toFixed(1)}</text>
        </g>
      ))}
      <text x={(SW + SL) / 2} y={SH - 4} className={s.axisLabel} textAnchor="middle">frequency, Hz (log scale)</text>
      <text x={12} y={(SH - SB + ST) / 2} className={s.axisLabel} textAnchor="middle" transform={`rotate(-90 12 ${(SH - SB + ST) / 2})`}>gain</text>
      {[lo, hi].map((x, i) => x > FX0 && x < FX1 && (
        <g key={i}>
          <line x1={sx(x)} x2={sx(x)} y1={ST} y2={SH - SB} className={s.wrap} />
          <text x={sx(x) + (i ? -4 : 4)} y={ST + 12} className={s.tick} textAnchor={i ? 'end' : 'start'}>wrap</text>
        </g>
      ))}
      <polyline points={pts.join(' ')} className={s.env} />
      {parts.map((p, j) => {
        if (p.x < FX0 || p.x > FX1) return null
        const X = sx(p.x)
        return (
          <g key={j} className={lit ? s.partLit : s.part}>
            <line x1={X} x2={X} y1={sy(0)} y2={sy(p.g)} />
            <circle cx={X} cy={sy(p.g)} r={3.2} />
          </g>
        )
      })}
    </svg>
  )
}

// ---------- Fig. 2: the stair ----------
const TW = 46, TH = 22, GW = 380, GH = 300
function Stair({ q, reduced }: { q: number; reduced: boolean }) {
  const qq = reduced ? Math.round(q) : q
  const base = Math.floor(qq)
  const cx = GW / 2 - 10, cy = GH / 2 + 20
  const steps = []
  for (let i = -6; i <= 6; i++) {
    const n = base + i
    const x = cx + (n - qq) * TW
    const y = cy - (n - qq) * TH
    steps.push({ n, x, y })
  }
  // outline of the stair mass: treads and risers, filled down to the floor
  let d = `M ${steps[0].x} ${GH}`
  for (const st of steps) d += ` L ${st.x} ${st.y} L ${st.x + TW} ${st.y}`
  const last = steps[steps.length - 1]
  d += ` L ${last.x + TW} ${GH} Z`
  const here = steps[6]
  return (
    <svg className={s.fig} viewBox={`0 0 ${GW} ${GH}`} role="img" aria-label={`Staircase, marker on step ${NAMES[pcOf(qq)]}`}>
      <defs>
        <pattern id="es-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" className={s.hatch} />
        </pattern>
      </defs>
      <rect x={0.5} y={0.5} width={GW - 1} height={GH - 1} className={s.frame} />
      <path d={d} fill="url(#es-hatch)" className={s.mass} />
      {steps.map((st) => {
        const pc = ((st.n % 12) + 12) % 12
        return (
          <g key={st.n}>
            <line x1={st.x} x2={st.x + TW} y1={st.y} y2={st.y} className={pc === 0 ? s.treadC : s.tread} />
            <text x={st.x + TW / 2} y={st.y - 6} className={s.stepLabel} textAnchor="middle">{NAMES[pc]}</text>
          </g>
        )
      })}
      <line x1={here.x + TW / 2} x2={here.x + TW / 2} y1={here.y - 12} y2={here.y - 36} className={s.flag} />
      <circle cx={here.x + TW / 2} cy={here.y - 7} r={6} className={s.marker} />
    </svg>
  )
}

function Figures({ engine, idle, params, reduced }: { engine: React.RefObject<Engine | null>; idle: number; params: Params; reduced: boolean }) {
  const [q, setQ] = useState(idle)
  const [lit, setLit] = useState(false)
  useEffect(() => {
    let raf = 0
    const loop = () => {
      const e = engine.current
      setQ(e ? e.displayQ() : idle)
      setLit(!!e && (e.running || e.keys.size > 0))
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [engine, idle])
  const oct = Math.trunc(q / 12), semi = Math.round(q) - oct * 12
  return (
    <div className={s.figs}>
      <figure className={s.figBox + ' ' + s.wide}>
        <Spectrum q={q} e={params} lit={lit} />
        <figcaption><b>Fig. 1.</b> The {params.n} partials, an octave apart, against log frequency. Each partial's height is its gain, read off the fixed envelope (red). A partial that reaches one wrap line comes back at the other, silent.</figcaption>
      </figure>
      <figure className={s.figBox}>
        <Stair q={q} reduced={reduced} />
        <figcaption><b>Fig. 2.</b> Pitch class <b>{NAMES[pcOf(q)]}</b>. Net climb {Math.round(q)} semitones ({oct} oct {Math.abs(semi)} st), same place.</figcaption>
      </figure>
    </div>
  )
}

export default function EndlessStair() {
  const [p, setP] = useState<Params>(DEFAULTS)
  const pRef = useRef<Params>({ ...DEFAULTS })
  const engine = useRef<Engine | null>(null)
  const [mode, setMode] = useState<Mode>('glide')
  const [running, setRunning] = useState(false)
  const [held, setHeld] = useState<Set<number>>(() => new Set())
  const [pairPc, setPairPc] = useState<number | null>(null)
  const [pairPick, setPairPick] = useState<'random' | number>('random')
  const [votes, setVotes] = useState<Votes>({})
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReduced(mq.matches)
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    try { const raw = localStorage.getItem(KEY + 'votes'); if (raw) setVotes(JSON.parse(raw) as Votes) } catch { /* storage off */ }
    return () => mq.removeEventListener('change', on)
  }, [])

  useEffect(() => () => { engine.current?.dispose(); engine.current = null }, [])

  const ensure = useCallback(() => {
    if (!engine.current) engine.current = new Engine(pRef.current)
    return engine.current
  }, [])

  const set = <K extends keyof Params>(k: K, v: Params[K]) => {
    const next = { ...pRef.current, [k]: v }
    if (k === 'n' && next.width > next.n) next.width = next.n
    Object.assign(pRef.current, next)
    setP(next)
    const e = engine.current
    if (!e) return
    if (k === 'volume') e.setVolume(v as number)
    if (k === 'wave') e.setWave(v as Wave)
    if (k === 'speed') e.setSpeed(v as number)
    if (k === 'n' && e.running && e.mode !== 'keys') e.start(e.mode as 'scale' | 'glide', e.displayQ())
  }

  const start = (m: Mode = mode) => {
    if (m === 'keys') return
    const e = ensure()
    e.start(m, e.displayQ())
    setRunning(true)
  }
  const stop = () => {
    engine.current?.stopAll()
    setRunning(false)
    setHeld(new Set())
  }
  const pickMode = (m: Mode) => {
    setMode(m)
    const e = engine.current
    if (!e) return
    if (m === 'keys') { e.stopLoop(); setRunning(false) }
    else if (running) start(m)
  }

  const down = useCallback((pc: number) => {
    ensure().noteOn(pc)
    setHeld((h) => new Set(h).add(pc))
  }, [ensure])
  const up = useCallback((pc: number) => {
    engine.current?.noteOff(pc)
    setHeld((h) => { const n = new Set(h); n.delete(pc); return n })
  }, [])

  useEffect(() => {
    if (mode !== 'keys') return
    const kd = (ev: KeyboardEvent) => {
      if (ev.repeat || ev.metaKey || ev.ctrlKey || ev.altKey) return
      const tag = (ev.target as HTMLElement | null)?.tagName
      if (tag === 'SELECT' || tag === 'TEXTAREA' || (tag === 'INPUT' && (ev.target as HTMLInputElement).type !== 'range')) return
      const i = KEYMAP.indexOf(ev.key.toLowerCase())
      if (i >= 0) { ev.preventDefault(); down(i) }
    }
    const ku = (ev: KeyboardEvent) => {
      const i = KEYMAP.indexOf(ev.key.toLowerCase())
      if (i >= 0) up(i)
    }
    const blur = () => { for (let i = 0; i < 12; i++) up(i) }
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
      window.removeEventListener('blur', blur)
      blur()
    }
  }, [mode, down, up])

  const timers = useRef<number[]>([])
  useEffect(() => () => { timers.current.forEach((t) => window.clearTimeout(t)) }, [])
  const playPair = (again = false) => {
    const e = ensure()
    const pc = again && pairPc !== null ? pairPc : pairPick === 'random' ? Math.floor(Math.random() * 12) : pairPick
    setPairPc(pc)
    const gap = e.playPair(pc)
    e.moveKeyQ(pc)
    timers.current.push(window.setTimeout(() => engine.current?.moveKeyQ((pc + 6) % 12), gap * 1000))
  }
  const vote = (dir: 0 | 1) => {
    if (pairPc === null) return
    const next = { ...votes }
    const v: [number, number] = [...(next[pairPc] ?? [0, 0])] as [number, number]
    v[dir]++
    next[pairPc] = v
    setVotes(next)
    setPairPc(null)
    try { localStorage.setItem(KEY + 'votes', JSON.stringify(next)) } catch { /* storage off */ }
  }
  const clearVotes = () => {
    setVotes({})
    try { localStorage.removeItem(KEY + 'votes') } catch { /* storage off */ }
  }

  const centreSlider = Math.round(Math.log2(p.centre / 100) * 100)

  return (
    <div className={s.page}>
      <header className={s.memo}>
        <div className={s.memoTop}>
          <span>Technical memorandum</span>
          <span>Subject: circular pitch</span>
        </div>
        <h1 className={s.title}>Endless Stair</h1>
        <p className={s.lede}>
          A tone built from octave-spaced partials under a fixed spectral envelope. Move every partial up and the tone climbs, yet it never leaves its register. Twelve semitones later it is the same sound.
        </p>
      </header>

      <section className={s.panel} aria-label="Transport">
        <div className={s.modes} role="group" aria-label="Mode">
          {MODES.map((m) => (
            <button key={m.id} type="button" className={mode === m.id ? s.modeOn : s.mode} aria-pressed={mode === m.id} onClick={() => pickMode(m.id)}>
              <span className={s.tag}>({m.tag})</span> {m.label}
            </button>
          ))}
        </div>
        <div className={s.transport}>
          {mode !== 'keys' && (
            <button type="button" className={s.go} onClick={() => start()} disabled={running}>{running ? 'Playing' : 'Start'}</button>
          )}
          <button type="button" className={s.stop} onClick={stop}>Stop</button>
        </div>
      </section>

      <Figures engine={engine} idle={0} params={p} reduced={reduced} />

      <div className={s.cols}>
        <section className={s.box} aria-label="Mode controls">
          <h2 className={s.h2}>{MODES.find((m) => m.id === mode)?.tag}. {MODES.find((m) => m.id === mode)?.label}</h2>
          {mode === 'scale' && (
            <>
              <p className={s.note}>Twelve discrete steps per octave, each a full Shepard tone. After step twelve the tone is identical to step one.</p>
              <label className={s.row}>
                <span>Step rate</span>
                <input type="range" min={0.5} max={8} step={0.5} value={p.rate} onChange={(ev) => set('rate', +ev.target.value)} />
                <output>{p.rate.toFixed(1)}/s</output>
              </label>
              <div className={s.row}>
                <span>Direction</span>
                <div className={s.seg} role="group" aria-label="Direction">
                  <button type="button" aria-pressed={p.dir === 1} className={p.dir === 1 ? s.segOn : s.segBtn} onClick={() => set('dir', 1)}>Up</button>
                  <button type="button" aria-pressed={p.dir === -1} className={p.dir === -1 ? s.segOn : s.segBtn} onClick={() => set('dir', -1)}>Down</button>
                </div>
                  </div>
            </>
          )}
          {mode === 'glide' && (
            <>
              <p className={s.note}>Every partial glides continuously. Negative speeds fall. At zero the tone holds still.</p>
              <label className={s.row}>
                <span>Speed</span>
                <input type="range" min={-6} max={6} step={0.1} value={p.speed} onChange={(ev) => set('speed', +ev.target.value)} />
                <output>{p.speed > 0 ? '+' : ''}{p.speed.toFixed(1)} st/s</output>
              </label>
              <div className={s.row}>
                <span>Presets</span>
                <div className={s.seg} role="group" aria-label="Speed presets">
                  {[-2, -0.5, 0, 0.5, 2].map((v) => (
                    <button key={v} type="button" className={p.speed === v ? s.segOn : s.segBtn} aria-pressed={p.speed === v} onClick={() => set('speed', v)}>{v > 0 ? '+' : ''}{v}</button>
                  ))}
                </div>
                  </div>
            </>
          )}
          {mode === 'keys' && (
            <>
              <p className={s.note}>Each key is one pitch class as a Shepard tone. Run up the keys and wrap from B to C: the stair keeps rising. Keys A W S E D F T G Y H U J.</p>
              <div className={s.keys}>
                {NAMES.map((nm, i) => (
                  <button
                    key={i}
                    type="button"
                    className={held.has(i) ? s.keyOn : NAMES[i].length > 1 ? s.keyB : s.key}
                    aria-label={`Play ${nm}`}
                    onPointerDown={(ev) => { ev.currentTarget.setPointerCapture(ev.pointerId); down(i) }}
                    onPointerUp={() => up(i)}
                    onPointerCancel={() => up(i)}
                    onKeyDown={(ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && !ev.repeat) { ev.preventDefault(); down(i) } }}
                    onKeyUp={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') up(i) }}
                  >
                    <span className={s.keyName}>{nm}</span>
                    <span className={s.keyHint}>{KEYMAP[i].toUpperCase()}</span>
                  </button>
                ))}
              </div>
              <div className={s.pair}>
                <h3 className={s.h3}>Tritone paradox</h3>
                <p className={s.note}>Two Shepard tones a half octave apart are equally far up or down. Listeners split on which way the step goes, and the answer depends on the pitch classes. Play a pair and record what you heard.</p>
                <div className={s.pairRow}>
                  <label className={s.inline}>
                    <span>First tone</span>
                    <select value={pairPick} onChange={(ev) => setPairPick(ev.target.value === 'random' ? 'random' : +ev.target.value)}>
                      <option value="random">random</option>
                      {NAMES.map((nm, i) => <option key={i} value={i}>{nm}</option>)}
                    </select>
                  </label>
                  <button type="button" className={s.btn} onClick={() => playPair()}>Play pair</button>
                  <button type="button" className={s.btn} onClick={() => playPair(true)} disabled={pairPc === null}>Repeat</button>
                </div>
                <div className={s.pairRow}>
                  <span className={s.pairNow}>{pairPc === null ? 'No pair pending.' : `${NAMES[pairPc]} then ${NAMES[(pairPc + 6) % 12]}. It went:`}</span>
                  <button type="button" className={s.btn} onClick={() => vote(0)} disabled={pairPc === null}>Up</button>
                  <button type="button" className={s.btn} onClick={() => vote(1)} disabled={pairPc === null}>Down</button>
                </div>
                <table className={s.votes}>
                  <caption>Your answers by first tone (up / down)</caption>
                  <thead><tr>{NAMES.map((nm) => <th key={nm} scope="col">{nm}</th>)}</tr></thead>
                  <tbody>
                    <tr>{NAMES.map((nm, i) => {
                      const v = votes[i]
                      const lean = v ? (v[0] > v[1] ? s.vUp : v[1] > v[0] ? s.vDown : '') : ''
                      return <td key={nm} className={lean}>{v ? `${v[0]}/${v[1]}` : '·'}</td>
                    })}</tr>
                  </tbody>
                </table>
                <button type="button" className={s.link} onClick={clearVotes}>Clear answers</button>
              </div>
            </>
          )}
        </section>

        <section className={s.box} aria-label="Tone controls">
          <h2 className={s.h2}>Tone</h2>
          <div className={s.row}>
            <span>Envelope</span>
            <div className={s.seg} role="group" aria-label="Envelope shape">
              {(['cosine', 'gauss'] as Shape[]).map((v) => (
                <button key={v} type="button" aria-pressed={p.shape === v} className={p.shape === v ? s.segOn : s.segBtn} onClick={() => set('shape', v)}>{v === 'cosine' ? 'Raised cosine' : 'Gaussian'}</button>
              ))}
            </div>
          </div>
          <label className={s.row}>
            <span>Centre</span>
            <input type="range" min={0} max={400} step={1} value={centreSlider} onChange={(ev) => set('centre', Math.round(100 * 2 ** (+ev.target.value / 100)))} />
            <output>{p.centre} Hz</output>
          </label>
          <label className={s.row}>
            <span>Width</span>
            <input type="range" min={2} max={p.n} step={0.5} value={p.width} onChange={(ev) => set('width', +ev.target.value)} />
            <output>{p.width.toFixed(1)} oct</output>
          </label>
          <label className={s.row}>
            <span>Partials</span>
            <input type="range" min={4} max={10} step={1} value={p.n} onChange={(ev) => set('n', +ev.target.value)} />
            <output>{p.n}</output>
          </label>
          <div className={s.row}>
            <span>Waveform</span>
            <div className={s.seg} role="group" aria-label="Waveform">
              {(['sine', 'triangle'] as Wave[]).map((v) => (
                <button key={v} type="button" aria-pressed={p.wave === v} className={p.wave === v ? s.segOn : s.segBtn} onClick={() => set('wave', v)}>{v === 'sine' ? 'Sine' : 'Triangle'}</button>
              ))}
            </div>
          </div>
          <label className={s.row}>
            <span>Volume</span>
            <input type="range" min={0} max={1} step={0.01} value={p.volume} onChange={(ev) => set('volume', +ev.target.value)} />
            <output>{Math.round(p.volume * 100)}%</output>
          </label>
          <p className={s.note}>A narrow envelope leaves one or two partials audible and the illusion weakens: you start to hear the wrap. Triangle partials add odd harmonics on top of each one.</p>
        </section>
      </div>

      <section className={s.notes} aria-label="Notes">
        <h2 className={s.h2}>Notes</h2>
        <ol className={s.ol}>
          <li>Pitch has two parts: height (low to high) and chroma, or pitch class (C, C♯, D and so on round to C). The envelope pins the height in place, so only the chroma moves. Since the ear judges each step by the shortest way round the circle, every step sounds like a step up.</li>
          <li>Roger Shepard built the discrete version in 1964 from components an octave apart under a fixed bell-shaped envelope. Twelve semitone steps bring back the identical tone, yet listeners report that each one rose.</li>
          <li>Jean-Claude Risset made the continuous version in the late 1960s: a glide that seems to rise or fall without end. He used it in his music.</li>
          <li>Diana Deutsch described the tritone paradox in 1986. A half-octave step has no shorter way round, and different listeners hear the same pair go opposite ways.</li>
          <li>Here: {p.n} sine or triangle oscillators, one per octave, inside an {p.n}-octave window centred on the envelope. Gains are recomputed every 20 ms from each partial's position on the envelope.</li>
        </ol>
        <h3 className={s.h3}>Reference</h3>
        <p className={s.ref}>R. N. Shepard, "Circularity in judgments of relative pitch," <i>J. Acoust. Soc. Am.</i> 36, 2346 (1964). <a href="https://doi.org/10.1121/1.1919362">doi:10.1121/1.1919362</a></p>
      </section>
    </div>
  )
}
