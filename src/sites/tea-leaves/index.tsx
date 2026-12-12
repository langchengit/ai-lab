import { useCallback, useEffect, useRef, useState, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react'
import { TURNS_NEEDED, mulberry, newCup, place, read, settled, step, type Cup, type Match } from './engine.ts'
import { drawCup, geo, unit } from './draw.ts'
import s from './tea-leaves.module.css'

const KEY = 'ai-lab:tea-leaves:cups'
const DT = 1 / 60

type Phase = 'swirl' | 'drain' | 'read'

const seedNow = () => (Math.random() * 2 ** 32) >>> 0

export default function TeaLeaves() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const cupRef = useRef<Cup | null>(null)
  const rngRef = useRef(mulberry(1))
  const phaseRef = useRef<Phase>('swirl')
  const matchesRef = useRef<Match[] | null>(null)
  const drag = useRef({ on: false, last: 0, t: 0, av: 0, moved: 0 })
  const kick = useRef({ left: 0, dir: 1 })
  const swirled = useRef(0) // radians stirred so far
  const motion = useRef(true)

  const [phase, setPhase] = useState<Phase>('swirl')
  const [turns, setTurns] = useState(0)
  const [matches, setMatches] = useState<Match[]>([])
  const [cupNo, setCupNo] = useState(1)
  const [date, setDate] = useState('')

  const fresh = useCallback(() => {
    const rng = mulberry(seedNow())
    rngRef.current = rng
    cupRef.current = newCup(rng)
    phaseRef.current = 'swirl'
    matchesRef.current = null
    swirled.current = 0
    kick.current.left = 0
    setPhase('swirl'); setTurns(0); setMatches([])
  }, [])

  const finish = useCallback(() => {
    const cup = cupRef.current
    if (!cup) return
    const found = read(cup).matches
    matchesRef.current = found
    phaseRef.current = 'read'
    setMatches(found)
    setPhase('read')
    let n = 1
    try {
      n = (Number(localStorage.getItem(KEY)) || 0) + 1
      localStorage.setItem(KEY, String(n))
    } catch { /* storage unavailable */ }
    setCupNo(n)
  }, [])

  useEffect(() => {
    fresh()
    try { setCupNo((Number(localStorage.getItem(KEY)) || 0) + 1) } catch { /* storage unavailable */ }
    setDate(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))
  }, [fresh])

  // simulation and drawing loop
  useEffect(() => {
    const c = canvasRef.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onMq = () => { motion.current = !mq.matches }
    onMq()
    mq.addEventListener('change', onMq)

    let size = 0
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.max(1, Math.round(c.clientWidth * dpr))
      if (w !== size) { size = w; c.width = w; c.height = w }
    }
    const ro = new ResizeObserver(fit)
    ro.observe(c)
    fit()

    let raf = 0, last = performance.now(), acc = 0, shownTurns = 0
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const cup = cupRef.current
      if (!cup) return
      acc += Math.min(1 / 30, (now - last) / 1000)
      last = now
      const d = drag.current
      if (d.on && now - d.t > 90) d.av *= 0.8 // pointer held still
      while (acc >= DT) {
        acc -= DT
        if (phaseRef.current === 'read') continue
        let stir: number | null = null
        if (d.on && phaseRef.current === 'swirl') stir = Math.max(-12, Math.min(12, d.av))
        const k = kick.current
        if (k.left > 0 && phaseRef.current === 'swirl') {
          stir = 7.5 * k.dir
          k.left -= DT
          swirled.current += Math.min(DT, k.left + DT) * (Math.PI * 2) / 0.85
        }
        step(cup, DT, rngRef.current, stir)
      }
      if (phaseRef.current === 'swirl') {
        const t = Math.min(TURNS_NEEDED, Math.floor(swirled.current / (Math.PI * 2) + 1e-6))
        if (t !== shownTurns) { shownTurns = t; setTurns(t) }
      } else shownTurns = -1
      if (phaseRef.current === 'drain' && settled(cup)) finish()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      drawCup(ctx, geo(size), cup, matchesRef.current, motion.current)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      mq.removeEventListener('change', onMq)
    }
  }, [finish])

  const angleAt = (e: RPointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget
    const r = c.getBoundingClientRect()
    const g = geo(r.width)
    const [x, y] = unit(g, e.clientX - r.left, e.clientY - r.top)
    return { a: Math.atan2(y, x), r: Math.hypot(x, y) }
  }
  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (phaseRef.current !== 'swirl') return
    const { a, r } = angleAt(e)
    if (r > 1.6) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { on: true, last: a, t: performance.now(), av: 0, moved: 0 }
  }
  const move = (e: RPointerEvent<HTMLCanvasElement>) => {
    const d = drag.current
    if (!d.on) return
    const { a, r } = angleAt(e)
    const now = performance.now()
    let da = a - d.last
    if (da > Math.PI) da -= Math.PI * 2
    if (da < -Math.PI) da += Math.PI * 2
    d.last = a
    if (r < 0.12) return
    const dt = Math.max(0.008, (now - d.t) / 1000)
    d.t = now
    const inst = da / dt
    d.av = d.av * 0.6 + inst * 0.4
    if (Math.abs(inst) > 1.2) swirled.current += Math.abs(da)
  }
  const up = () => { drag.current.on = false; drag.current.av = 0 }

  const swirlOnce = () => {
    if (phaseRef.current !== 'swirl') return
    kick.current = { left: Math.min(2.55, kick.current.left + 0.85), dir: 1 }
  }
  const drainCup = () => {
    const cup = cupRef.current
    if (!cup || phaseRef.current !== 'swirl') return
    cup.draining = true
    phaseRef.current = 'drain'
    setPhase('drain')
    if (!motion.current) {
      // reduced motion: settle the cup at once
      for (let i = 0; i < 4000 && !settled(cup); i++) step(cup, DT, rngRef.current, null)
      finish()
    }
  }
  const onKey = (e: RKeyboardEvent<HTMLCanvasElement>) => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); swirlOnce() }
  }

  const ready = turns >= TURNS_NEEDED

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.series}>Parlour pastimes, no. 7</p>
        <h1>Tea Leaves</h1>
        <p className={s.lede}>Swirl the cup three times, drain it, and read what the leaves leave behind.</p>
      </header>

      <main className={s.grid}>
        <section className={s.plate} aria-labelledby="tl-cup">
          <h2 id="tl-cup" className={s.h2}>The cup</h2>
          <canvas
            ref={canvasRef}
            className={s.cup}
            role="img"
            tabIndex={0}
            aria-label={phase === 'read' ? `Drained teacup with ${matches.length} marked clumps of leaves` : 'Teacup of tea with loose leaves. Drag in circles to swirl it.'}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onKeyDown={onKey}
          />
          <div className={s.controls}>
            <p className={s.count} aria-live="polite">
              {phase === 'swirl' ? `Turns ${turns} of ${TURNS_NEEDED}` : phase === 'drain' ? 'Draining' : 'Drained'}
            </p>
            {phase === 'read' ? (
              <button type="button" className={s.go} onClick={fresh}>New cup</button>
            ) : (
              <>
                <button type="button" onClick={swirlOnce} disabled={phase !== 'swirl'}>Swirl once</button>
                <button type="button" className={s.go} onClick={drainCup} disabled={!ready || phase !== 'swirl'}>Drain the cup</button>
              </>
            )}
          </div>
          <p className={s.model}>
            How the cup moves: sunk leaves creep to the middle while the tea spins. Floating ones gather in rafts and stick to the wall where the falling tea leaves them.
          </p>
        </section>

        <section className={s.side} aria-labelledby="tl-card">
          <h2 id="tl-card" className={s.h2}>The reading</h2>
          {phase !== 'read' ? (
            <ol className={s.steps}>
              <li className={phase === 'swirl' && !ready ? s.now : undefined}><b>Swirl.</b> Drag round the cup three times, or press Swirl once three times.</li>
              <li className={phase === 'swirl' && ready ? s.now : phase === 'drain' ? s.now : undefined}><b>Drain.</b> The tea runs off. The leaves stay where they land.</li>
              <li><b>Read.</b> Each clump is matched to the nearest sign and its place in the cup.</li>
            </ol>
          ) : (
            <article className={s.card} aria-live="polite">
              <header className={s.cardHead}>
                <span>Cup no. {cupNo}</span>
                <span>{date}</span>
              </header>
              {matches.length === 0 ? (
                <p className={s.clear}>A clear cup. Nothing to read.</p>
              ) : (
                <ol className={s.signs}>
                  {matches.map((m, i) => {
                    const p = place(m.cx, m.cy)
                    return (
                      <li key={i}>
                        <span className={s.num} aria-hidden="true">{i + 1}</span>
                        <div>
                          <h3>{m.sym.name}<small>{m.size} leaves</small></h3>
                          <p>{m.sym.meaning}</p>
                          <p className={s.when}>{p.when}{p.where ? ` ${p.where}` : ''}</p>
                        </div>
                      </li>
                    )
                  })}
                </ol>
              )}
              <footer className={s.cardFoot}>Larger clumps first. They count for more.</footer>
            </article>
          )}

          <table className={s.key}>
            <caption>Where a sign sits</caption>
            <tbody>
              <tr><th scope="row">Near the rim</th><td>Soon, within days</td></tr>
              <tr><th scope="row">On the sides</th><td>In the coming weeks</td></tr>
              <tr><th scope="row">At the bottom</th><td>Far off</td></tr>
              <tr><th scope="row">By the handle</th><td>Home and family</td></tr>
              <tr><th scope="row">Facing the handle</th><td>Strangers, away from home</td></tr>
            </tbody>
          </table>
        </section>
      </main>

      <footer className={s.foot}>
        <p>A parlour game. The signs and meanings follow the popular tea-cup reading booklets of the 1920s, paraphrased. The leaves know nothing about you.</p>
      </footer>
    </div>
  )
}
