import { useEffect, useRef, useState } from 'react'
import s from './hurdy-gurdy.module.css'

// Diatonic chanter in G, like a common keyboard on a G/C instrument. Shift gives the sharp above.
const KEYS = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';']
const NAMES = ['G', 'A', 'B', 'C', 'D', 'E', 'F♯', 'G', 'A', 'B']
const SEMIS = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16] // above G4
const G4 = 392
const hz = (semi: number) => G4 * Math.pow(2, semi / 12)

interface Voice { osc: OscillatorNode; osc2: OscillatorNode; g: GainNode; f: BiquadFilterNode }
interface Engine { ctx: AudioContext; master: GainNode; chanter: Voice; drones: Voice[]; buzz: { g: GainNode; lfo: OscillatorNode; osc: OscillatorNode } }

function voice(ctx: AudioContext, out: AudioNode, f0: number, bright: number): Voice {
  const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = f0
  const osc2 = ctx.createOscillator(); osc2.type = 'sawtooth'; osc2.frequency.value = f0 * 1.003
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = f0 * bright; f.Q.value = 2
  const g = ctx.createGain(); g.gain.value = 0
  osc.connect(f); osc2.connect(f); f.connect(g); g.connect(out)
  osc.start(); osc2.start()
  return { osc, osc2, g, f }
}

function build(): Engine | null {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  if (!AC) return null
  const ctx = new AC()
  const master = ctx.createGain(); master.gain.value = 0.5
  // a wooden body: two resonant peaks
  const b1 = ctx.createBiquadFilter(); b1.type = 'peaking'; b1.frequency.value = 280; b1.Q.value = 2; b1.gain.value = 6
  const b2 = ctx.createBiquadFilter(); b2.type = 'peaking'; b2.frequency.value = 2600; b2.Q.value = 1.5; b2.gain.value = 4
  master.connect(b1); b1.connect(b2); b2.connect(ctx.destination)
  const chanter = voice(ctx, master, G4, 7)
  const drones = [voice(ctx, master, 130.81, 5), voice(ctx, master, 196, 5)] // C3 and G3
  // the trompette string and its buzzing bridge, the dog: a tone chopped by a fast pulse
  const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = 261.63
  const chop = ctx.createGain(); chop.gain.value = 0
  const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 30
  const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 0.5
  lfo.connect(lfoAmt); lfoAmt.connect(chop.gain)
  const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 1800; bf.Q.value = 0.8
  const g = ctx.createGain(); g.gain.value = 0
  osc.connect(chop); chop.connect(bf); bf.connect(g); g.connect(master)
  osc.start(); lfo.start()
  return { ctx, master, chanter, drones, buzz: { g, lfo, osc } }
}

export default function HurdyGurdy() {
  const eng = useRef<Engine | null>(null)
  const wheelRef = useRef<SVGGElement>(null)
  const [started, setStarted] = useState(false)
  const [held, setHeld] = useState<number | null>(null)
  const [drones, setDrones] = useState([true, true])
  const [dog, setDog] = useState(true)
  const [speedShow, setSpeedShow] = useState(0)
  const st = useRef({ speed: 0, angle: 0, drag: false, lastA: 0, lastT: 0, space: false, note: -1, sharp: false, prev: 0 })
  const dronesRef = useRef(drones); const dogRef = useRef(dog)
  useEffect(() => { dronesRef.current = drones; dogRef.current = dog }, [drones, dog])

  const start = () => {
    if (!eng.current) eng.current = build()
    void eng.current?.ctx.resume()
    setStarted(true)
  }

  useEffect(() => {
    let raf = 0, last = performance.now(), shown = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000); last = now
      const S = st.current
      if (S.space) S.speed += (2.4 - S.speed) * Math.min(1, dt * 4)
      if (!S.drag && !S.space) S.speed *= Math.pow(0.15, dt) // the wheel coasts down
      S.angle += S.speed * dt * Math.PI * 2
      if (wheelRef.current) wheelRef.current.setAttribute('transform', `rotate(${(S.angle * 180 / Math.PI) % 360} 120 210)`)
      const E = eng.current
      if (E) {
        const t = E.ctx.currentTime
        const v = Math.min(1, S.speed / 2.4) // turns per second against a brisk 2.4
        const acc = (S.speed - S.prev) / Math.max(dt, 1e-3); S.prev = S.speed
        const level = v * 0.22
        const pitch = S.note >= 0 ? hz(SEMIS[S.note] + (S.sharp ? 1 : 0)) : G4
        E.chanter.osc.frequency.setTargetAtTime(pitch, t, 0.01); E.chanter.osc2.frequency.setTargetAtTime(pitch * 1.003, t, 0.01)
        E.chanter.g.gain.setTargetAtTime(level * (S.note >= 0 ? 1 : 0.75), t, 0.03)
        E.chanter.f.frequency.setTargetAtTime(pitch * (3 + v * 6), t, 0.05)
        E.drones.forEach((d, i) => d.g.gain.setTargetAtTime(dronesRef.current[i] ? level * 0.6 : 0, t, 0.05))
        // the dog lifts when the wheel speeds up past a threshold, as a player does with a stroke of the crank
        const buzzOn = dogRef.current && (S.speed > 2.0 || acc > 6)
        E.buzz.g.gain.setTargetAtTime(buzzOn ? 0.18 * v + 0.05 : 0, t, 0.015)
        E.buzz.lfo.frequency.setTargetAtTime(22 + v * 18, t, 0.05)
      }
      shown += dt
      if (shown > 0.1) { shown = 0; setSpeedShow(S.speed) }
    }
    raf = requestAnimationFrame(loop)
    const down = (e: KeyboardEvent) => {
      if (e.repeat) return
      const k = e.key.toLowerCase()
      const i = KEYS.indexOf(k)
      if (i >= 0) { st.current.note = i; st.current.sharp = e.shiftKey; setHeld(i) }
      if (e.key === ' ') { e.preventDefault(); st.current.space = true }
    }
    const up = (e: KeyboardEvent) => {
      const i = KEYS.indexOf(e.key.toLowerCase())
      if (i >= 0 && st.current.note === i) { st.current.note = -1; setHeld(null) }
      if (e.key === ' ') st.current.space = false
    }
    window.addEventListener('keydown', down); window.addEventListener('keyup', up)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', down); window.removeEventListener('keyup', up)
      void eng.current?.ctx.close(); eng.current = null
    }
  }, [])

  // cranking: the angle swept by the pointer around the wheel's centre sets the speed
  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!started) start()
    const S = st.current
    const r = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width * 640, y = 60 + (e.clientY - r.top) / r.height * 330
    if (Math.hypot(x - 120, y - 210) > 110) return
    e.currentTarget.setPointerCapture(e.pointerId)
    S.drag = true; S.lastA = Math.atan2(y - 210, x - 120); S.lastT = performance.now()
  }
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const S = st.current
    if (!S.drag) return
    const r = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width * 640, y = 60 + (e.clientY - r.top) / r.height * 330
    const a = Math.atan2(y - 210, x - 120)
    let d = a - S.lastA
    if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2
    const now = performance.now(), dt = Math.max(1, now - S.lastT) / 1000
    const turns = Math.abs(d) / (Math.PI * 2) / dt
    S.speed += (Math.min(4, turns) - S.speed) * Math.min(1, dt * 10)
    S.lastA = a; S.lastT = now
  }
  const onUp = () => { st.current.drag = false }
  const press = (i: number | null) => { st.current.note = i ?? -1; st.current.sharp = false; setHeld(i); if (!started) start() }

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Plan, 1:4 · hurdy-gurdy in G/C</p>
        <h1 className={s.title}>Hurdy-Gurdy</h1>
        <p className={s.lede}>A rosined wheel bows every string at once. Keys stop the melody string, the drones hum underneath, and a stroke of the crank lifts the buzzing bridge so it rattles in time.</p>
      </header>

      {!started && <button className={s.start} onClick={start}>Start sound</button>}

      <svg className={s.plan} viewBox="0 60 640 330" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} role="img" aria-label="Plan drawing of a hurdy-gurdy. Drag in circles on the wheel to crank it.">
        <path d="M40 210 C40 90 170 70 250 110 L560 150 C600 155 615 180 615 210 C615 240 600 265 560 270 L250 310 C170 350 40 330 40 210 Z" className={s.body} />
        <line x1="40" y1="210" x2="615" y2="210" className={s.center} />
        {/* strings */}
        {[192, 200, 210, 220, 228].map((y, i) => <line key={y} x1="70" y1={y} x2="600" y2={y + (i - 2) * 2} className={s.str} data-on={(i === 2 ? speedShow > 0.1 : i === 0 ? drones[0] && speedShow > 0.1 : i === 4 ? drones[1] && speedShow > 0.1 : i === 1 ? dog && speedShow > 2 : false) || undefined} />)}
        {/* keybox */}
        <rect x="250" y="168" width="290" height="84" className={s.box} />
        {NAMES.map((n, i) => (
          <g key={i} className={s.key} data-on={held === i || undefined}>
            <rect x={262 + i * 27} y={240} width={20} height={30} />
            <text x={272 + i * 27} y={290}>{n}</text>
          </g>
        ))}
        {/* wheel, seen through the body, and the crank */}
        <g ref={wheelRef}>
          <circle cx="120" cy="210" r="78" className={s.wheel} />
          <line x1="120" y1="210" x2="120" y2="132" className={s.spoke} />
          <line x1="120" y1="210" x2="198" y2="210" className={s.spoke} />
          <line x1="120" y1="210" x2="120" y2="288" className={s.spoke} />
          <line x1="120" y1="210" x2="42" y2="210" className={s.spoke} />
          <circle cx="120" cy="120" r="9" className={s.handle} />
        </g>
        <circle cx="120" cy="210" r="6" className={s.hub} />
        <text x="44" y="372" className={s.lab}>Drag round the wheel to crank</text>
        <text x="410" y="140" className={s.lab}>keybox</text>
        <text x="560" y="300" className={s.lab}>tailpiece</text>
      </svg>

      <div className={s.keysRow} role="group" aria-label="Keys">
        {NAMES.map((n, i) => (
          <button key={i} aria-pressed={held === i} onPointerDown={() => press(i)} onPointerUp={() => press(null)} onPointerLeave={() => held === i && press(null)}>
            <b>{n}</b><kbd>{KEYS[i]}</kbd>
          </button>
        ))}
      </div>

      <div className={s.ctl}>
        <label><input type="checkbox" checked={drones[0]} onChange={(e) => setDrones([e.target.checked, drones[1]])} /> Drone C</label>
        <label><input type="checkbox" checked={drones[1]} onChange={(e) => setDrones([drones[0], e.target.checked])} /> Drone G</label>
        <label><input type="checkbox" checked={dog} onChange={(e) => setDog(e.target.checked)} /> Buzzing bridge</label>
        <button onPointerDown={() => { if (!started) start(); st.current.space = true }} onPointerUp={() => { st.current.space = false }} onPointerLeave={() => { st.current.space = false }}>Hold to crank</button>
        <span className={s.speed}>{speedShow.toFixed(1)} turns/s</span>
      </div>
      <p className={s.help}>Keys A S D F G H J K L ; play G to B. Hold Shift for the sharp above. Space cranks at a steady 2.4 turns a second; turn faster than 2 a second, or jerk the crank, and the bridge buzzes.</p>
    </main>
  )
}
