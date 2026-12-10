import { useCallback, useEffect, useRef, useState } from 'react'
import { Diver, FLOORS, Goose, Ladder, type Rider } from './floors.tsx'
import s from './slow-lift.module.css'

const TOP = FLOORS.length - 1
type Phase = 'wait' | 'move' | 'open' | 'shut' | 'end'
const MOVE = 2200, OPEN = 5200, SHUT = 1300

class Sound {
  ctx: AudioContext | null = null
  hum: GainNode | null = null
  muted = false
  start() {
    if (this.ctx) { void this.ctx.resume(); return }
    const c = new AudioContext()
    this.ctx = c
    this.hum = c.createGain()
    this.hum.gain.value = 0
    for (const f of [55, 82.6, 110.4]) {
      const o = c.createOscillator()
      o.type = 'triangle'
      o.frequency.value = f
      o.connect(this.hum)
      o.start()
    }
    this.hum.connect(c.destination)
  }
  motor(on: boolean) { if (this.ctx && this.hum) this.hum.gain.setTargetAtTime(on && !this.muted ? 0.05 : 0, this.ctx.currentTime, 0.2) }
  tone(f: number, d: number, v: number, at = 0, type: OscillatorType = 'sine') {
    const c = this.ctx
    if (!c || this.muted) return
    const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain()
    o.type = type
    o.frequency.value = f
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(v, t + 0.02)
    g.gain.setValueAtTime(v, t + d * 0.5)
    g.gain.exponentialRampToValueAtTime(0.0001, t + d)
    o.connect(g).connect(c.destination)
    o.start(t)
    o.stop(t + d + 0.05)
  }
  ding() { this.tone(880, 0.9, 0.09); this.tone(698, 1.2, 0.08, 0.28) }
  arrive(sign: string) {
    this.ding()
    if (sign === 'Choir') for (const f of [196, 247, 294, 392, 494]) this.tone(f, 5.4, 0.035, 0.7, 'triangle')
    if (sign.startsWith('Pond') || sign === 'Offices to let' || sign === 'Roof') { this.tone(310, 0.16, 0.06, 1.6, 'sawtooth'); this.tone(280, 0.22, 0.06, 1.85, 'sawtooth') }
  }
  alarm() { for (let i = 0; i < 6; i++) this.tone(i % 2 ? 1200 : 1500, 0.09, 0.05, i * 0.09, 'square') }
  dispose() { void this.ctx?.close(); this.ctx = null }
}

export default function SlowLift() {
  const [floor, setFloor] = useState(0)
  const [phase, setPhase] = useState<Phase>('wait')
  const [riders, setRiders] = useState<Rider[]>([])
  const [pushes, setPushes] = useState(0)
  const [said, setSaid] = useState('')
  const [muted, setMuted] = useState(false)
  const [took, setTook] = useState(0)
  const t0 = useRef(0)
  const sound = useRef<Sound | null>(null)

  useEffect(() => {
    const x = new Sound()
    sound.current = x
    return () => { x.dispose(); sound.current = null }
  }, [])

  useEffect(() => {
    if (phase === 'wait' || phase === 'end') return
    const wait = phase === 'move' ? MOVE : phase === 'open' ? OPEN : SHUT
    const id = window.setTimeout(() => {
      if (phase === 'move') {
        const n = floor + 1, f = FLOORS[n]
        setFloor(n)
        sound.current?.motor(false)
        sound.current?.arrive(f.sign)
        if (n === TOP) { setTook(Math.round((performance.now() - t0.current) / 1000)); setPhase('end') } else setPhase('open')
        setSaid('')
      } else if (phase === 'open') {
        const f = FLOORS[floor]
        setRiders((r) => [...r.filter((x) => x !== f.off), ...(f.on ? [f.on] : [])])
        setPhase('shut')
      } else {
        sound.current?.motor(true)
        setPhase('move')
      }
    }, wait)
    return () => window.clearTimeout(id)
  }, [phase, floor])

  const go = useCallback(() => {
    sound.current?.start()
    t0.current = performance.now()
    setPushes(0)
    setSaid('')
    setPhase('shut')
  }, [])
  const again = () => { setFloor(0); setRiders([]); setPhase('wait'); setSaid(''); setPushes(0) }
  const close = () => {
    const n = pushes + 1
    setPushes(n)
    setSaid(n === 1 ? 'You press Close doors.' : n === 5 ? 'You press it harder.' : n === 12 ? 'It is a very nice button.' : n === 25 ? 'The paint is coming off.' : `You have pressed Close doors ${n} times.`)
  }
  const mute = () => {
    const m = !muted
    setMuted(m)
    if (sound.current) { sound.current.muted = m; sound.current.motor(!m && phase === 'move') }
  }

  const open = phase === 'wait' || phase === 'open' || phase === 'end'
  const f = FLOORS[floor]
  const num = (n: number) => (n === 0 ? 'L' : String(n))
  const text = said || (phase === 'move' ? `Going up. Next stop, ${floor + 1}.` : f.line)

  return (
    <main className={s.page}>
      <section className={s.car} aria-label="Inside the lift">
        <div className={s.dial}><span>{num(phase === 'move' ? floor + 1 : floor)}</span><i data-up={phase === 'move' ? '1' : '0'}>▲</i></div>
        <svg viewBox="0 0 440 440" role="img" aria-label={open ? `The doors are open on ${f.sign || 'a brick wall'}` : 'The doors are shut'}>
          <defs><clipPath id="slow-lift-door"><rect x="100" y="44" width="240" height="360" /></clipPath></defs>
          <rect x="-400" width="1240" height="440" fill="#8a4b2a" />
          {[-134, -96, -58, -20, 18, 56, 358, 396, 434, 472, 510, 548].map((x) => <rect key={x} x={x} y="20" width="26" height="384" fill="#7a3f22" />)}
          <rect x="-400" y="404" width="1240" height="36" fill="#3a2419" />
          <rect x="90" y="34" width="260" height="370" fill="#d9a32c" />
          <g clipPath="url(#slow-lift-door)">
            <g transform="translate(100 44)">{f.scene}</g>
            <g className={s.door} style={{ transform: open ? 'translateX(-122px)' : 'none' }}><rect x="100" y="44" width="120" height="360" fill="#b9ab8c" /><rect x="112" y="60" width="92" height="328" fill="none" stroke="#978a6c" strokeWidth="3" /><path d="M219 44V404" stroke="#6b604a" strokeWidth="2" /></g>
            <g className={s.door} style={{ transform: open ? 'translateX(122px)' : 'none' }}><rect x="220" y="44" width="120" height="360" fill="#b9ab8c" /><rect x="236" y="60" width="92" height="328" fill="none" stroke="#978a6c" strokeWidth="3" /><path d="M221 44V404" stroke="#6b604a" strokeWidth="2" /></g>
          </g>
          {f.sign && open && <g><rect x={220 - f.sign.length * 5.2 - 12} y="6" width={f.sign.length * 10.4 + 24} height="26" fill="#2a1c15" /><text x="220" y="25" textAnchor="middle" className={s.sign}>{f.sign}</text></g>}
          {riders.includes('diver') && <Diver x={56} y={428} />}
          {riders.includes('ladder') && <Ladder x={386} y={432} />}
          {riders.includes('goose') && <g transform="translate(330 432) scale(-1.15 1.15)"><Goose x={0} y={0} /></g>}
          {riders.includes('cake') && <g transform="translate(214 424)"><rect x="-34" y="0" width="68" height="7" fill="#fbf5e6" /><path d="M-18 0V-22L20-12V0Z" fill="#f2e3c2" /><path d="M-18-22L20-12V-6L-18-14Z" fill="#c4552d" /></g>}
        </svg>
        <p className={s.say} aria-live="polite">{text}</p>
      </section>

      <section className={s.panel} aria-label="Buttons">
        <h1>Slow Lift</h1>
        {phase === 'end' ? (
          <div className={s.end}>
            <p>You went up 24 floors in <b>{Math.floor(took / 60)} min {took % 60} s</b>.</p>
            <p>{pushes ? `You pressed Close doors ${pushes} ${pushes === 1 ? 'time' : 'times'}. It is not connected to anything.` : 'You never pressed Close doors. The lift noticed.'}</p>
            <p>You also have cake.</p>
            <button type="button" className={s.big} onClick={again}>Take the slide down</button>
          </div>
        ) : (
          <>
            <ol className={s.keys}>
              {FLOORS.map((_, i) => i).slice(1).reverse().map((i) => (
                <li key={i}>
                  <button type="button" data-lit={phase !== 'wait' && i > floor ? '1' : '0'} disabled={phase !== 'wait' || i !== TOP} onClick={go} aria-label={i === TOP ? 'Floor 24, roof' : `Floor ${i}`}>{i}</button>
                </li>
              ))}
            </ol>
            <div className={s.low}>
              <button type="button" onClick={close} disabled={phase === 'wait'}>Close doors</button>
              <button type="button" disabled={phase === 'wait'} onClick={() => { sound.current?.alarm(); setSaid('The alarm is answered by a recording of this lift.') }}>Alarm</button>
              <button type="button" onClick={mute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
            </div>
            <p className={s.rule}>{phase === 'wait' ? 'Press 24.' : 'Someone has pressed all the other buttons.'}</p>
          </>
        )}
        <p className={s.plate}>Max. load 8 persons or 1 ladder</p>
      </section>
    </main>
  )
}
