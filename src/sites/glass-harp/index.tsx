import { useCallback, useEffect, useRef, useState } from 'react'
import { Harp } from './audio'
import { createScene } from './scene'
import { F0, noteOf, pitch, SCALES, tune } from './tuning'
import s from './glass-harp.module.css'

const KEYS = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k']
const ROOTS = ['C', 'D', 'E', 'F', 'G', 'A', 'B♭']
const ROOT_MIDI = [72, 74, 76, 77, 79, 81, 82]

export default function GlassHarp() {
  const hostRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<ReturnType<typeof createScene> | null>(null)
  const harpRef = useRef<Harp | null>(null)
  const [fills, setFills] = useState<number[]>(() => tune(72, SCALES[0].steps).map((f) => f ?? 0.5))
  const fillsRef = useRef(fills)
  const [on, setOn] = useState<boolean[]>(() => F0.map(() => false))
  const [mode, setMode] = useState<'rub' | 'tap'>('rub')
  const modeRef = useRef(mode)
  const [root, setRoot] = useState(0)
  const [scale, setScale] = useState(0)
  const [volume, setVolume] = useState(0.6)

  useEffect(() => { modeRef.current = mode }, [mode])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const sc = createScene(host)
    sceneRef.current = sc
    const harp = new Harp()
    harpRef.current = harp
    fillsRef.current.forEach((f, i) => sc.setFill(i, f))
    return () => {
      sc.dispose()
      harp.dispose()
      sceneRef.current = null
      harpRef.current = null
    }
  }, [])

  const applyFills = useCallback((next: number[]) => {
    fillsRef.current = next
    setFills(next)
    next.forEach((f, i) => {
      sceneRef.current?.setFill(i, f)
      harpRef.current?.bend(i, pitch(F0[i], f))
    })
  }, [])

  const press = useCallback((i: number) => {
    const harp = harpRef.current
    if (!harp || i < 0) return
    harp.init()
    const f = pitch(F0[i], fillsRef.current[i])
    if (modeRef.current === 'tap') {
      harp.tap(f)
      sceneRef.current?.setOn(i, true)
      window.setTimeout(() => sceneRef.current?.setOn(i, false), 160)
      return
    }
    harp.start(i, f)
    sceneRef.current?.setOn(i, true)
    setOn((o) => o.map((v, k) => (k === i ? true : v)))
  }, [])
  const release = useCallback((i: number) => {
    if (i < 0) return
    harpRef.current?.stop(i)
    sceneRef.current?.setOn(i, false)
    setOn((o) => o.map((v, k) => (k === i ? false : v)))
  }, [])

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'SELECT' || e.repeat || e.metaKey || e.ctrlKey) return
      const i = KEYS.indexOf(e.key.toLowerCase())
      if (i >= 0) { press(i); e.preventDefault() }
    }
    const up = (e: KeyboardEvent) => {
      const i = KEYS.indexOf(e.key.toLowerCase())
      if (i >= 0) release(i)
    }
    const blur = () => { harpRef.current?.stopAll(); F0.forEach((_, i) => sceneRef.current?.setOn(i, false)); setOn(F0.map(() => false)) }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [press, release])

  // pointer on the 3D table: each pointer holds one glass
  const held = useRef(new Map<number, number>())
  const onDown = (e: React.PointerEvent) => {
    const i = sceneRef.current?.pick(e.clientX, e.clientY) ?? -1
    if (i < 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    held.current.set(e.pointerId, i)
    press(i)
  }
  const onUp = (e: React.PointerEvent) => {
    const i = held.current.get(e.pointerId)
    if (i === undefined) return
    held.current.delete(e.pointerId)
    release(i)
  }

  const doTune = () => applyFills(tune(ROOT_MIDI[root], SCALES[scale].steps).map((f, i) => f ?? fillsRef.current[i]))

  return (
    <main className={s.page}>
      <header className={s.head}>
        <h1 className={s.h1}>Glass Harp</h1>
        <p className={s.lede}>
          Eight wine glasses with water in them. Hold a glass (or keys A to K) to rub its rim; set the water below.
          More water, lower note.
        </p>
      </header>

      <div ref={hostRef} className={s.stage} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={onUp}
        role="application" aria-label="Glasses. Press and hold a glass to play it, or use keys A S D F G H J K." />

      <section className={s.desk} aria-label="Water and tuning">
        <div className={s.bar}>
          <div className={s.group} role="radiogroup" aria-label="Play by">
            <button type="button" aria-pressed={mode === 'rub'} onClick={() => setMode('rub')}>Rub</button>
            <button type="button" aria-pressed={mode === 'tap'} onClick={() => setMode('tap')}>Tap</button>
          </div>
          <label className={s.field}>Key
            <select value={root} onChange={(e) => setRoot(+e.target.value)}>
              {ROOTS.map((r, i) => <option key={r} value={i}>{r}</option>)}
            </select>
          </label>
          <label className={s.field}>Scale
            <select value={scale} onChange={(e) => setScale(+e.target.value)}>
              {SCALES.map((x, i) => <option key={x.name} value={i}>{x.name}</option>)}
            </select>
          </label>
          <button type="button" className={s.primary} onClick={doTune}>Pour to scale</button>
          <button type="button" onClick={() => applyFills(F0.map(() => 0))}>Empty all</button>
          <label className={s.field}>Volume
            <input type="range" min={0} max={1} step={0.05} value={volume}
              onChange={(e) => { const v = +e.target.value; setVolume(v); harpRef.current?.setVolume(v) }} />
          </label>
        </div>

        <ol className={s.glasses}>
          {F0.map((f0, i) => {
            const f = pitch(f0, fills[i])
            const n = noteOf(f)
            return (
              <li key={i} className={s.glass} data-on={on[i] ? '1' : '0'}>
                <span className={s.key}>{KEYS[i].toUpperCase()}</span>
                <span className={s.note}>{n.name}</span>
                <span className={s.cents}>{n.cents > 0 ? '+' : ''}{n.cents}¢</span>
                <span className={s.hz}>{f.toFixed(0)} Hz</span>
                <label className={s.water}>
                  <span className={s.sr}>Water in glass {i + 1}</span>
                  <input type="range" min={0} max={1} step={0.005} value={fills[i]}
                    onChange={(e) => applyFills(fillsRef.current.map((v, k) => (k === i ? +e.target.value : v)))} />
                </label>
                <span className={s.pct}>{Math.round(fills[i] * 100)}% full</span>
              </li>
            )
          })}
        </ol>
      </section>

      <section className={s.notes}>
        <h2 className={s.h2}>The model</h2>
        <p>
          A rubbed glass rings in its lowest bending mode, the rim flexing into an oval. Water rides along with the wall and
          adds mass, so the note falls. A. P. French measured this in <i>In vino veritas</i> (American Journal of Physics 51,
          1983) and found f = f₀ / √(1 + α(h/H)⁴), where h is the water depth and H the bowl depth. The fourth power is
          why a quarter-full glass sounds almost the same as an empty one and the last third of the water does most of the work.
        </p>
        <p>
          Here α is 1.25, so a full glass sounds a fifth below its empty note. The eight empty glasses ring from {F0[0]} to {F0[F0.length - 1]} Hz.
          Pour to scale solves the formula backwards for the water each glass needs. The sound is synthesized: a sine at the ringing
          frequency, a quieter partial at 2.72 times it, a slight wobble from the finger, and filtered friction noise.
        </p>
      </section>
    </main>
  )
}
