import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { pitchOf, KEYS, freq, noteName, CHART, TUNES, parseTune } from './whistle'
import { Voice } from './audio'
import s from './penny-whistle.module.css'

const HOLE_KEYS = ['f', 'd', 's', 'j', 'k', 'l']
const STEP: Record<number, number> = { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 10: 6, 11: 6 }
const OPEN = [false, false, false, false, false, false]

function Diagram({ holes, over, small }: { holes: boolean[]; over?: boolean; small?: boolean }) {
  const r = small ? 4 : 6, gap = small ? 11 : 16
  return (
    <svg className={s.diag} width={r * 2 + 6} height={gap * 6 + 10 + (over ? 10 : 0)} viewBox={`0 0 ${r * 2 + 6} ${gap * 6 + 10 + (over ? 10 : 0)}`} aria-hidden="true">
      {holes.map((h, i) => <circle key={i} cx={r + 3} cy={r + 4 + i * gap + (i > 2 ? 3 : 0)} r={r} className={h ? s.dFull : s.dOpen} />)}
      {over && <text x={r + 3} y={gap * 6 + 16} textAnchor="middle" className={s.dPlus}>+</text>}
    </svg>
  )
}

export default function PennyWhistle() {
  const voiceRef = useRef<Voice | null>(null)
  const [keyHoles, setKeyHoles] = useState<boolean[]>(OPEN)
  const [touchHoles, setTouchHoles] = useState<boolean[]>(OPEN)
  const [blowKey, setBlowKey] = useState(false)
  const [blowBtn, setBlowBtn] = useState(false)
  const [hardKey, setHardKey] = useState(false)
  const [hardBtn, setHardBtn] = useState(false)
  const [toggleMode, setToggleMode] = useState(false)
  const [auto, setAuto] = useState(false)
  const [keyIx, setKeyIx] = useState(0)
  const [vib, setVib] = useState(0)
  const [vol, setVol] = useState(0.6)
  const [started, setStarted] = useState(false)
  const [tuneIx, setTuneIx] = useState(0)
  const [pos, setPos] = useState(0)
  const artic = useRef(0)
  const counted = useRef(-1)
  const lastSemi = useRef<number | null>(null)

  const holes = keyHoles.map((h, i) => h || touchHoles[i])
  const anyHole = holes.some(Boolean)
  const blowing = blowKey || blowBtn || (auto && keyHoles.some(Boolean))
  const hard = hardKey || hardBtn
  const semi = pitchOf(holes) + (hard ? 12 : 0)
  const midi = KEYS[keyIx].midi + semi
  const nn = noteName(midi)
  const tune = parseTune(TUNES[tuneIx].notes)

  const ensure = useCallback(() => {
    if (!voiceRef.current) { try { voiceRef.current = new Voice() } catch { return } }
    if (voiceRef.current.ctx.state === 'suspended') void voiceRef.current.ctx.resume()
    setStarted(true)
  }, [])

  useEffect(() => { voiceRef.current?.set(freq(midi), blowing, hard, vib) }, [midi, blowing, hard, vib])
  useEffect(() => { voiceRef.current?.setVolume(vol) }, [vol])
  useEffect(() => () => voiceRef.current?.dispose(), [])

  // each new breath or new note is a fresh articulation; a repeated note has to be played again
  useEffect(() => {
    const cur = blowing ? semi : null
    if (cur !== lastSemi.current) { if (cur !== null) artic.current++; lastSemi.current = cur }
  }, [semi, blowing])
  // follow the tune: a note counts once it has sounded for a moment
  useEffect(() => {
    const want = tune[pos]
    if (!blowing || !want || counted.current === artic.current || Math.round(semi) !== want.semi || Math.abs(semi - Math.round(semi)) > 0.2) return
    const a = artic.current
    const id = window.setTimeout(() => { counted.current = a; setPos((p) => Math.min(tune.length, p + 1)) }, 90)
    return () => window.clearTimeout(id)
  }, [semi, blowing, pos, tune])

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'SELECT' || t.tagName === 'INPUT')) return
      const k = e.key.toLowerCase()
      const i = HOLE_KEYS.indexOf(k)
      if (i >= 0) { e.preventDefault(); ensure(); setKeyHoles((h) => h.map((v, j) => (j === i ? true : v))); return }
      if (e.code === 'Space') { e.preventDefault(); ensure(); setBlowKey(true); return }
      if (e.key === 'Shift') setHardKey(true)
    }
    const up = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase()
      const i = HOLE_KEYS.indexOf(k)
      if (i >= 0) setKeyHoles((h) => h.map((v, j) => (j === i ? false : v)))
      if (e.code === 'Space') setBlowKey(false)
      if (e.key === 'Shift') setHardKey(false)
    }
    const blur = () => { setKeyHoles(OPEN); setBlowKey(false); setHardKey(false) }
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur) }
  }, [ensure])

  const holeDown = (i: number) => (e: RPointerEvent) => {
    e.preventDefault(); ensure()
    if (toggleMode) setTouchHoles((h) => h.map((v, j) => (j === i ? !v : v)))
    else { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); setTouchHoles((h) => h.map((v, j) => (j === i ? true : v))) }
  }
  const holeUp = (i: number) => () => { if (!toggleMode) setTouchHoles((h) => h.map((v, j) => (j === i ? false : v))) }
  const hold = (set: (v: boolean) => void) => ({
    onPointerDown: (e: RPointerEvent) => { e.preventDefault(); ensure(); (e.currentTarget as Element).setPointerCapture?.(e.pointerId); set(true) },
    onPointerUp: () => set(false), onPointerCancel: () => set(false), onLostPointerCapture: () => set(false),
  })

  // staff position, written as for a D whistle
  const r = Math.round(semi)
  const step = STEP[((r % 12) + 12) % 12] + (r >= 12 ? 7 : 0)
  const natural = ((r % 12) + 12) % 12 === 10
  const LINE = 10, bottom = 86
  const noteY = bottom - (step - 1) * (LINE / 2)
  const ledgers: number[] = []
  if (step <= 0) ledgers.push(bottom + LINE)
  for (let st = 11; st <= step; st += 2) ledgers.push(bottom - (st - 1) * (LINE / 2))

  const HX = [182, 226, 270, 346, 390, 434]

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kick}>A tutor for the six-hole whistle</p>
        <h1 className={s.title}>Penny Whistle</h1>
        <p className={s.lede}>Cover the holes with F D S (left hand) and J K L (right hand), and hold Space to blow. Hold Shift as well to overblow into the second octave.</p>
      </header>

      <section className={s.instrument} aria-label="Whistle">
        <svg className={s.whistle} viewBox="0 0 600 120" role="group" aria-label="Six finger holes">
          <rect x={20} y={44} width={560} height={32} className={s.tube} />
          <rect x={20} y={44} width={110} height={32} className={s.head2} />
          <polygon points="20,44 40,44 40,76 20,70" className={s.lip} />
          <rect x={98} y={44} width={18} height={10} className={s.window} />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <g key={i}>
              <circle cx={HX[i]} cy={60} r={13} className={holes[i] ? s.hFull : s.hOpen}
                role="button" aria-pressed={holes[i]} aria-label={`Hole ${i + 1}`} tabIndex={-1}
                onPointerDown={holeDown(i)} onPointerUp={holeUp(i)} onPointerCancel={holeUp(i)} onLostPointerCapture={holeUp(i)} />
              <text x={HX[i]} y={102} textAnchor="middle" className={s.keyLab}>{HOLE_KEYS[i].toUpperCase()}</text>
            </g>
          ))}
          <text x={226} y={26} textAnchor="middle" className={s.handLab}>left hand</text>
          <text x={390} y={26} textAnchor="middle" className={s.handLab}>right hand</text>
        </svg>
        <div className={s.pad} role="group" aria-label="Finger holes">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <button key={i} type="button" className={s.padHole} aria-pressed={holes[i]} aria-label={`Hole ${i + 1}`}
              onPointerDown={holeDown(i)} onPointerUp={holeUp(i)} onPointerCancel={holeUp(i)} onLostPointerCapture={holeUp(i)} onContextMenu={(e) => e.preventDefault()}>{i + 1}</button>
          ))}
        </div>
        <div className={s.controls}>
          <button type="button" className={s.blow} aria-pressed={blowing} {...hold(setBlowBtn)}>Blow<kbd>Space</kbd></button>
          <button type="button" className={s.over} aria-pressed={hard} {...hold(setHardBtn)}>Overblow<kbd>Shift</kbd></button>
          <div className={s.readout} aria-live="polite">
            <span className={s.note}>{blowing ? nn.name : '·'}<sup>{blowing ? nn.octave : ''}</sup></span>
            <span className={s.cents}>{blowing && nn.cents !== 0 ? `${nn.cents > 0 ? '+' : ''}${nn.cents} cents` : blowing ? 'in tune' : 'not blowing'}</span>
          </div>
          <svg className={s.staff} viewBox="0 0 140 120" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((l) => <line key={l} x1={6} x2={134} y1={bottom - l * LINE} y2={bottom - l * LINE} className={s.sLine} />)}
            <text x={12} y={bottom - 3 * LINE - 2} className={s.sharp}>♯</text>
            <text x={20} y={bottom - 1.5 * LINE + 1} className={s.sharp}>♯</text>
            {(blowing || anyHole) && <>
              {ledgers.map((y) => <line key={y} x1={76} x2={104} y1={y} y2={y} className={s.sLine} />)}
              {natural && <text x={66} y={noteY + 5} className={s.sharp}>♮</text>}
              <ellipse cx={90} cy={noteY} rx={7} ry={5} transform={`rotate(-20 90 ${noteY})`} className={blowing ? s.head3 : s.headGhost} />
            </>}
          </svg>
        </div>
      </section>

      <section className={s.opts} aria-label="Options">
        <label>Whistle in <select value={keyIx} onChange={(e) => setKeyIx(+e.target.value)}>{KEYS.map((k, i) => <option key={k.name} value={i}>{k.name}</option>)}</select></label>
        <label>Vibrato <input type="range" min={0} max={40} value={vib} onChange={(e) => setVib(+e.target.value)} /></label>
        <label>Volume <input type="range" min={0} max={1} step={0.05} value={vol} onChange={(e) => setVol(+e.target.value)} /></label>
        <label className={s.check}><input type="checkbox" checked={toggleMode} onChange={(e) => { setToggleMode(e.target.checked); setTouchHoles(OPEN) }} /> Tapping a hole leaves it covered</label>
        <label className={s.check}><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Blow whenever a hole key is down</label>
        {!started && <span className={s.hintStart}>Sound starts on your first key or tap.</span>}
      </section>

      <div className={s.cols}>
        <section className={s.chart} aria-label="Fingering chart">
          <h2 className={s.h2}>Fingering chart, D whistle</h2>
          <div className={s.chartRow}>
            {CHART.map((c) => (
              <div key={c.label} className={s.chartCell}>
                <Diagram holes={c.holes} over={c.over} />
                <span>{c.label}</span>
              </div>
            ))}
          </div>
          <p className={s.small}>Black is covered. A plus means overblow. C natural is a cross-fingering: the top hole open with the next two covered. On other whistles the shapes are the same and every note moves with the key.</p>
        </section>

        <section className={s.tune} aria-label="Tune to follow">
          <h2 className={s.h2}>Play along</h2>
          <div className={s.tuneHead}>
            <select value={tuneIx} onChange={(e) => { setTuneIx(+e.target.value); setPos(0) }} aria-label="Tune">{TUNES.map((t, i) => <option key={t.name} value={i}>{t.name}</option>)}</select>
            <button type="button" onClick={() => setPos(0)}>From the top</button>
          </div>
          <ol className={s.notes}>
            {tune.map((n, i) => {
              const c = CHART.find((x) => x.label === n.label) ?? CHART[0]
              return (
                <li key={i} data-s={i < pos ? 'done' : i === pos ? 'now' : 'todo'}>
                  <Diagram holes={c.holes} over={c.over} small />
                  <span>{n.label}</span>
                </li>
              )
            })}
          </ol>
          <p className={s.small}>{pos >= tune.length ? 'That is the whole tune.' : `Next: ${tune[pos].label}. Play it and the marker moves on. Tunes are written for a D whistle.`}</p>
        </section>
      </div>
    </div>
  )
}
