import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Organ } from './organ'
import { chart, CHART_FEET, CHART_MAX, mixtureLabel, noteName, PRESETS, STOPS, type Stop } from './stops'
import s from './drawstops.module.css'

// Two rows of the computer keyboard, laid out like a tracker: Z row from C3, Q row from C4.
const KEYMAP: Record<string, number> = {}
const LOWER = ['KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM']
const UPPER = ['KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU',
  'KeyI', 'Digit9', 'KeyO', 'Digit0', 'KeyP', 'BracketLeft', 'Equal', 'BracketRight']
LOWER.forEach((c, i) => { KEYMAP[c] = 48 + i })
UPPER.forEach((c, i) => { KEYMAP[c] = 60 + i })
const CODE_LABEL: Record<string, string> = { BracketLeft: '[', BracketRight: ']', Equal: '=' }
const LABEL: Record<number, string> = {}
for (const [code, midi] of Object.entries(KEYMAP))
  LABEL[midi] = CODE_LABEL[code] ?? code.replace(/^Key|^Digit/, '')

const LO = 48
const HI = 84
const BLACK = new Set([1, 3, 6, 8, 10])
const TREM = 'tremulant'

function Foot({ f }: { f: Stop['foot'] }) {
  if (f === 'III') return <>III</>
  const [w, n, d] = f
  return (
    <>
      {w > 0 && w}
      {d > 0 && <span className={s.frac}><sup>{n}</sup>/<sub>{d}</sub></span>}
      {'′'}
    </>
  )
}

export default function Drawstops() {
  const organRef = useRef<Organ | null>(null)
  const holders = useRef(new Map<number, Set<string>>())
  const pointerNote = useRef(new Map<number, number>())
  const [drawn, setDrawn] = useState<Set<string>>(() => new Set(['stopdiap', 'flute']))
  const drawnRef = useRef(drawn)
  const [held, setHeld] = useState<number[]>([])
  const [volume, setVolume] = useState(0.7)
  const [reverb, setReverb] = useState(0.4)
  const [muted, setMuted] = useState(false)
  const [narrow, setNarrow] = useState(false)
  const [lowOct, setLowOct] = useState(LO + 12)

  useEffect(() => {
    const organ = new Organ()
    organRef.current = organ
    for (const id of drawnRef.current) {
      if (id === TREM) organ.setTremulant(true)
      else organ.setStop(id, true)
    }
    const mq = window.matchMedia('(max-width: 640px)')
    const onMq = () => setNarrow(mq.matches)
    onMq()
    mq.addEventListener('change', onMq)
    return () => {
      mq.removeEventListener('change', onMq)
      organ.dispose()
      organRef.current = null
    }
  }, [])

  const syncHeld = () => setHeld([...holders.current.keys()].sort((a, b) => a - b))

  const press = useCallback((midi: number, src: string) => {
    const organ = organRef.current
    if (!organ || midi < LO || midi > HI) return
    organ.init()
    let set = holders.current.get(midi)
    if (!set) { set = new Set(); holders.current.set(midi, set) }
    if (set.has(src)) return
    set.add(src)
    if (set.size === 1) { organ.noteOn(midi); syncHeld() }
  }, [])

  const release = useCallback((midi: number, src: string) => {
    const set = holders.current.get(midi)
    if (!set || !set.delete(src)) return
    if (set.size === 0) {
      holders.current.delete(midi)
      organRef.current?.noteOff(midi)
      syncHeld()
    }
  }, [])

  const releaseAll = useCallback(() => {
    organRef.current?.allOff()
    holders.current.clear()
    pointerNote.current.clear()
    setHeld([])
  }, [])

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range') return
      const midi = KEYMAP[e.code]
      if (midi === undefined) return
      e.preventDefault()
      if (!e.repeat) press(midi, 'k:' + e.code)
    }
    const up = (e: KeyboardEvent) => {
      const midi = KEYMAP[e.code]
      if (midi !== undefined) release(midi, 'k:' + e.code)
    }
    const vis = () => { if (document.hidden) releaseAll() }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', releaseAll)
    document.addEventListener('visibilitychange', vis)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', releaseAll)
      document.removeEventListener('visibilitychange', vis)
    }
  }, [press, release, releaseAll])

  const applyDrawn = (next: Set<string>) => {
    const organ = organRef.current
    organ?.init()
    for (const st of STOPS) {
      const on = next.has(st.id)
      if (on !== drawnRef.current.has(st.id)) organ?.setStop(st.id, on)
    }
    if (next.has(TREM) !== drawnRef.current.has(TREM)) organ?.setTremulant(next.has(TREM))
    drawnRef.current = next
    setDrawn(next)
  }
  const toggle = (id: string) => {
    const next = new Set(drawnRef.current)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    applyDrawn(next)
  }

  // manual: pointer down plays, dragging slides from key to key, each pointer holds one note
  const keyAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest('[data-midi]') as HTMLElement | null
    return el ? Number(el.dataset.midi) : -1
  }
  const onDown = (e: React.PointerEvent) => {
    const midi = keyAt(e.clientX, e.clientY)
    if (midi < 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    pointerNote.current.set(e.pointerId, midi)
    press(midi, 'p:' + e.pointerId)
  }
  const onMove = (e: React.PointerEvent) => {
    const cur = pointerNote.current.get(e.pointerId)
    if (cur === undefined) return
    const midi = keyAt(e.clientX, e.clientY)
    if (midi < 0 || midi === cur) return
    release(cur, 'p:' + e.pointerId)
    pointerNote.current.set(e.pointerId, midi)
    press(midi, 'p:' + e.pointerId)
  }
  const onUp = (e: React.PointerEvent) => {
    const cur = pointerNote.current.get(e.pointerId)
    if (cur === undefined) return
    pointerNote.current.delete(e.pointerId)
    release(cur, 'p:' + e.pointerId)
  }

  const lo = narrow ? lowOct : LO
  const hi = narrow ? lowOct + 24 : HI
  const keys = useMemo(() => {
    const whites: number[] = []
    const blacks: { midi: number; after: number }[] = []
    for (let m = lo; m <= hi; m++) {
      if (BLACK.has(m % 12)) blacks.push({ midi: m, after: whites.length })
      else whites.push(m)
    }
    return { whites, blacks }
  }, [lo, hi])
  const heldSet = new Set(held)

  const chartNote = held.length ? held[0] : LO
  const bars = useMemo(() => chart(drawn, chartNote), [drawn, chartNote])
  const peak = Math.max(0.0001, ...bars.own.map((v, i) => v + bars.over[i]))
  const groups = ['Foundations', 'Upperwork', 'Reeds'] as const
  const stopCount = STOPS.filter((st) => drawn.has(st.id)).length

  return (
    <main className={s.page}>
      <header className={s.head}>
        <h1 className={s.h1}>Drawstops</h1>
        <p className={s.lede}>
          A one-manual pipe organ. Pull stops, then play with the mouse, touch, or the Z and Q rows of the keyboard.
          Footage is the speaking length of the pipe for low C: 8′ sounds as written, 4′ an octave up, 16′ an octave down,
          2⅔′ and 1⅗′ add the third and fifth harmonics.
        </p>
      </header>

      <section className={s.jamb} aria-label="Stop jamb">
        {groups.map((g) => (
          <div key={g} className={s.group}>
            <h2 className={s.groupName}>{g}</h2>
            <div className={s.knobs}>
              {STOPS.filter((st) => st.group === g).map((st) => (
                <button key={st.id} type="button" className={s.knob} aria-pressed={drawn.has(st.id)}
                  data-reed={st.voicing === 'reed' ? '1' : '0'} onClick={() => toggle(st.id)}>
                  <span className={s.face}>
                    <span className={s.name}>{st.name}</span>
                    <span className={s.foot}><Foot f={st.foot} /></span>
                  </span>
                  <span className={s.shaft} aria-hidden="true" />
                </button>
              ))}
              {g === 'Reeds' && (
                <button type="button" className={s.knob} aria-pressed={drawn.has(TREM)} data-reed="0" onClick={() => toggle(TREM)}>
                  <span className={s.face}>
                    <span className={s.name}>Tremulant</span>
                    <span className={s.foot}>~</span>
                  </span>
                  <span className={s.shaft} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        ))}
      </section>

      <section className={s.pistons} aria-label="Combinations">
        <span className={s.label}>Combinations</span>
        {PRESETS.map((p) => (
          <button key={p.name} type="button" className={s.piston}
            onClick={() => applyDrawn(new Set(p.trem ? [...p.stops, TREM] : p.stops))}>{p.name}</button>
        ))}
        <button type="button" className={s.piston} data-cancel="1" onClick={() => applyDrawn(new Set())}>General cancel</button>
      </section>

      <section className={s.card} aria-label="Harmonic chart">
        <div className={s.cardHead}>
          <h2 className={s.h2}>Where the registration sounds</h2>
          <p className={s.cardNote}>
            Harmonics of 16′ C. Dark: a stop's own pitch. Light: its overtones.
            {drawn.has('mixture') && <> Mixture ranks {mixtureLabel(chartNote)} at {noteName(chartNote)}.</>}
            {stopCount === 0 && <> No stops drawn: the manual is silent.</>}
          </p>
        </div>
        <div className={s.chart} role="img"
          aria-label={`Bar chart of harmonics 1 to ${CHART_MAX}. Stop pitches at harmonics ${bars.own.map((v, i) => (v > 0 ? i : 0)).filter(Boolean).join(', ') || 'none'}.`}>
          {bars.own.slice(1).map((o, i) => {
            const h = i + 1
            const ov = bars.over[h]
            const tot = Math.sqrt((o + ov) / peak)
            const ownPart = o + ov > 0 ? tot * (o / (o + ov)) : 0
            const ft = CHART_FEET[h]
            return (
              <div key={h} className={s.col}>
                <div className={s.barArea}>
                  <div className={s.over} style={{ height: `${tot * 100}%` }} />
                  <div className={s.own} style={{ height: `${ownPart * 100}%` }} />
                </div>
                <span className={s.hn}>{h}</span>
                <span className={s.hf}>{ft ? <Foot f={ft} /> : ''}</span>
              </div>
            )
          })}
        </div>
      </section>

      <section className={s.console} aria-label="Manual">
        {narrow && (
          <div className={s.range} role="group" aria-label="Manual range">
            <button type="button" aria-pressed={lowOct === LO} onClick={() => { releaseAll(); setLowOct(LO) }}>C3 to C5</button>
            <button type="button" aria-pressed={lowOct === LO + 12} onClick={() => { releaseAll(); setLowOct(LO + 12) }}>C4 to C6</button>
          </div>
        )}
        <div className={s.manual} role="application"
          aria-label="Manual. Press keys to play, or use the Z row (C3) and Q row (C4) of the computer keyboard."
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          onContextMenu={(e) => e.preventDefault()}>
          {keys.whites.map((m) => (
            <div key={m} data-midi={m} className={s.white} data-on={heldSet.has(m) ? '1' : '0'}>
              {m % 12 === 0 && <span className={s.oct}>{noteName(m)}</span>}
              {LABEL[m] && <span className={s.kl}>{LABEL[m]}</span>}
            </div>
          ))}
          {keys.blacks.map(({ midi, after }) => (
            <div key={midi} data-midi={midi} className={s.black} data-on={heldSet.has(midi) ? '1' : '0'}
              style={{ left: `${((after - 0.3) / keys.whites.length) * 100}%`, width: `${(0.6 / keys.whites.length) * 100}%` }}>
              {LABEL[midi] && <span className={s.kl}>{LABEL[midi]}</span>}
            </div>
          ))}
        </div>
        <div className={s.controls}>
          <label className={s.field}>Volume
            <input type="range" min={0} max={1} step={0.02} value={volume}
              onChange={(e) => { const v = +e.target.value; setVolume(v); organRef.current?.setVolume(v) }} />
          </label>
          <label className={s.field}>Church
            <input type="range" min={0} max={1} step={0.02} value={reverb}
              onChange={(e) => { const v = +e.target.value; setReverb(v); organRef.current?.setReverb(v) }} />
          </label>
          <button type="button" aria-pressed={muted} onClick={() => { const m = !muted; setMuted(m); organRef.current?.setMuted(m) }}>
            {muted ? 'Muted' : 'Mute'}
          </button>
          <button type="button" onClick={releaseAll}>Release all notes</button>
          <span className={s.status} aria-live="polite">
            {held.length ? held.map(noteName).join(' ') : 'No keys held'}
          </span>
        </div>
      </section>

      <section className={s.notes}>
        <h2 className={s.h2}>How the stops add up</h2>
        <p>
          Each stop is a rank of pipes, one per key. An open pipe sounds a wavelength twice its length, so an 8 foot pipe gives
          low C and every halving goes up an octave. Mutations are the odd ones out: a 2⅔′ rank sounds a twelfth up, on the
          third harmonic of 8′, and a 1⅗′ Tierce sits on the fifth. Drawn together with 8′, 4′ and 2′ they build the Cornet,
          a reed-like colour made only from flue pipes.
        </p>
        <p>
          Open flues here carry all their harmonics, stopped flues (capped at the top) mostly odd ones, and the Trumpet is a
          reed with a dense, bright series. Flue pipes start with a short noisy chiff; every pipe shares one wind supply, which
          sags slightly as more pipes start speaking. The Mixture is three high ranks that break back down at C4 and C5 so the
          top of the keyboard does not climb out of hearing.
        </p>
      </section>
    </main>
  )
}
