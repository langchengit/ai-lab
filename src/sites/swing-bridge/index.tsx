import { useCallback, useEffect, useRef, useState } from 'react'
import { LEVELS, dailyDef, endlessDef } from './levels.ts'
import { start, step, toggle, cost, marksFor, markLine, eta, gust, committed, canStop, inZone, BOAT_NAME, BOAT_PATIENCE, AMB_LIMIT, type LevelDef, type State, type Phase } from './rules.ts'
import { Sfx } from './sfx.ts'
import { createGame, type Game } from './game.ts'
import s from './swing-bridge.module.css'

const KEY = 'ai-lab:swing-bridge:'
type Screen = 'title' | 'levels' | 'play' | 'paused' | 'end'
type Mode = 'level' | 'daily' | 'endless'
interface Daily { date: string; best: number; streak: number; last: string }
interface End { won: boolean; why: string; cars: number; boats: number; total: number; marks: number; best: number; passed: number; secs: number }

function read<T>(k: string, fb: T): T { try { const r = localStorage.getItem(KEY + k); return r ? (JSON.parse(r) as T) : fb } catch { return fb } }
function write(k: string, v: unknown) { try { localStorage.setItem(KEY + k, JSON.stringify(v)) } catch { /* storage off */ } }
function today() { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date()) } catch { return new Date().toISOString().slice(0, 10) } }
const yesterday = (d: string) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10) }
const dots = (n: number) => '●'.repeat(n) + '○'.repeat(3 - n)
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

const PHASE_TEXT: Record<Phase, string> = {
  closed: 'Shut to boats, road open', clearing: 'Clearing the deck', gating: 'Barriers coming down', opening: 'Swinging open',
  open: 'Open to boats', closing: 'Swinging shut', ungating: 'Barriers going up',
}
const opening = (p: Phase) => p === 'clearing' || p === 'gating' || p === 'opening' || p === 'open'

export default function SwingBridge() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const SRef = useRef<State | null>(null)
  const defRef = useRef<LevelDef>(LEVELS[0])
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [mode, setMode] = useState<Mode>('level')
  const modeRef = useRef<Mode>('level')
  const [levelIx, setLevelIx] = useState(0)
  const levelRef = useRef(0)
  const [marks, setMarks] = useState<number[]>(() => LEVELS.map(() => 0))
  const [bests, setBests] = useState<number[]>(() => LEVELS.map(() => 0))
  const [daily, setDaily] = useState<Daily>({ date: '', best: 0, streak: 0, last: '' })
  const [endless, setEndless] = useState(0)
  const [muted, setMuted] = useState(false)
  const [failed3d, setFailed3d] = useState(false)
  const [, setTick] = useState(0)
  const [msg, setMsg] = useState('')
  const [end, setEnd] = useState<End | null>(null)
  const finishRef = useRef<(won: boolean, why: string) => void>(() => {})

  const go = useCallback((sc: Screen) => { screenRef.current = sc; setScreen(sc) }, [])

  // ---------- setup and the loop ----------
  useEffect(() => {
    setMarks(read('marks', LEVELS.map(() => 0)))
    setBests(read('bests', LEVELS.map(() => 0)))
    setDaily(read('daily', { date: '', best: 0, streak: 0, last: '' }))
    setEndless(read('endless', 0))
    const m = read('muted', false)
    setMuted(m)
    const sfx = new Sfx()
    sfx.muted = m
    sfxRef.current = sfx
    const host = hostRef.current!
    let game: Game
    try { game = createGame(host) } catch { setFailed3d(true); return () => sfx.dispose() }
    gameRef.current = game
    // the title screen runs a quiet shift with nobody at the controls but a careful one
    const demo = start({ ...endlessDef(7), endless: false, dur: 99999, cars: 0.06 })
    SRef.current = demo
    let raf = 0, last = performance.now(), acc = 0, hud = 0, lastHonk = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      const S = SRef.current
      const sc = screenRef.current
      if (!S) return
      if (sc === 'paused') { game.sync(S, 0); return }
      if (sc === 'play' || sc === 'title' || sc === 'levels') {
        acc += dt
        while (acc >= 1 / 60) {
          acc -= 1 / 60
          if (sc !== 'play') {
            // demo keeper: opens for boats that need it and shuts as soon as they are through
            const need = S.boats.filter((b) => !b.passed && !b.kind.under && b.spawned)
            const want = need.some((b) => eta(S, b) < 12 || committed(b) || inZone(b) || !canStop(b))
            if (want !== opening(S.phase)) toggle(S)
          }
          step(S, 1 / 60)
          for (const e of S.ev) {
            if (sc !== 'play') continue
            if (e.k === 'phase') {
              if (e.phase === 'gating' || e.phase === 'ungating') sfx.bell()
              sfx.motorOn(e.phase === 'opening' || e.phase === 'closing')
              if (e.phase === 'open' || e.phase === 'ungating') sfx.clunk()
            } else if (e.k === 'horn') { sfx.horn(e.boat.kind.id === 'barge' || e.boat.kind.id === 'cruiser'); setMsg(`The ${BOAT_NAME[e.boat.kind.id].toLowerCase()} is sounding her horn.`) }
            else if (e.k === 'honk') { if (S.t - lastHonk > 3) { lastHonk = S.t; sfx.honk() } }
            else if (e.k === 'amb') { setMsg(`Ambulance at the ${e.car.side === 0 ? 'north' : 'south'} gate. Get it across within ${AMB_LIMIT} seconds.`) }
            else if (e.k === 'passed') { if (!e.boat.kind.under) sfx.passed() }
            else if (e.k === 'fail') {
              if (e.why.includes('swung into')) { game.splinter(); game.shake(2.4); sfx.crash() }
              finishRef.current(false, e.why)
            } else if (e.k === 'done') finishRef.current(true, S.why)
          }
          S.ev.length = 0
          if (S.over) break
        }
        if (sc === 'play') sfx.sirenOn(S.queues.some((q) => q.some((c) => c.amb)) && !S.over)
      }
      game.sync(SRef.current!, dt)
      hud += dt
      if (hud > 0.1 && sc === 'play') { hud = 0; setTick((t) => (t + 1) % 1e6) }
    }
    raf = requestAnimationFrame(loop)
    const ro = new ResizeObserver(() => game.resize())
    ro.observe(host)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); game.dispose(); gameRef.current = null; sfx.dispose() }
  }, [])

  const load = useCallback((def: LevelDef) => {
    defRef.current = def
    SRef.current = start(def)
    gameRef.current?.reset()
    setMsg(def.note)
    setEnd(null)
    sfxRef.current?.motorOn(false)
    sfxRef.current?.sirenOn(false)
  }, [])

  const openLevel = useCallback((i: number) => {
    sfxRef.current?.init(); sfxRef.current?.click()
    modeRef.current = 'level'; setMode('level')
    levelRef.current = i; setLevelIx(i)
    load(LEVELS[i]); go('play')
  }, [load, go])
  const openDaily = useCallback(() => {
    sfxRef.current?.init(); sfxRef.current?.click()
    modeRef.current = 'daily'; setMode('daily')
    load(dailyDef(Number(today().replace(/-/g, '')))); go('play')
  }, [load, go])
  const openEndless = useCallback(() => {
    sfxRef.current?.init(); sfxRef.current?.click()
    modeRef.current = 'endless'; setMode('endless')
    load(endlessDef(Math.floor(Math.random() * 1e6))); go('play')
  }, [load, go])
  const restart = useCallback(() => {
    sfxRef.current?.click()
    const d = modeRef.current === 'endless' ? endlessDef(Math.floor(Math.random() * 1e6)) : defRef.current
    load(d); go('play')
  }, [load, go])

  // ---------- the end of a shift ----------
  const finish = useCallback((won: boolean, why: string) => {
    const S = SRef.current!
    const sfx = sfxRef.current
    sfx?.motorOn(false); sfx?.sirenOn(false)
    if (won) sfx?.win(); else if (!why.includes('swung into')) sfx?.lose()
    const total = cost(S)
    const base = { won, why, cars: S.carDelay / 60, boats: S.boatDelay / 60, total, passed: S.passed, secs: S.t }
    if (modeRef.current === 'level') {
      const i = levelRef.current
      const mk = won ? marksFor(S.def, total) : 0
      let best = total
      if (won) {
        setMarks((p) => { const n = [...p]; n[i] = Math.max(n[i], mk); write('marks', n); return n })
        setBests((p) => { const n = [...p]; n[i] = p[i] ? Math.min(p[i], total) : total; best = n[i]; write('bests', n); return n })
      }
      setEnd({ ...base, marks: mk, best })
    } else if (modeRef.current === 'daily') {
      const d = today()
      setDaily((p) => {
        if (!won) { setEnd({ ...base, marks: 0, best: p.date === d ? p.best : 0 }); return p }
        const streak = p.last === d ? p.streak : p.last === yesterday(d) ? p.streak + 1 : 1
        const best = p.date === d && p.best ? Math.min(p.best, total) : total
        const n = { date: d, best, streak, last: d }
        write('daily', n)
        setEnd({ ...base, marks: 0, best })
        return n
      })
    } else {
      setEndless((p) => { const b = Math.max(p, S.passed); write('endless', b); setEnd({ ...base, marks: 0, best: b }); return b })
    }
    window.setTimeout(() => go('end'), won ? 300 : 1400)
  }, [go])
  useEffect(() => { finishRef.current = finish }, [finish])

  const swing = useCallback(() => {
    const S = SRef.current
    if (!S || screenRef.current !== 'play' || S.over) return
    sfxRef.current?.init()
    toggle(S)
    setTick((t) => t + 1)
  }, [])

  const toggleMute = useCallback(() => {
    setMuted((m) => { const n = !m; sfxRef.current?.setMuted(n); write('muted', n); return n })
  }, [])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const sc = screenRef.current
      if (e.key === 'm' || e.key === 'M') { toggleMute(); return }
      if ((e.key === 'p' || e.key === 'P' || e.key === 'Escape') && (sc === 'play' || sc === 'paused')) { e.preventDefault(); go(sc === 'play' ? 'paused' : 'play'); return }
      if (sc !== 'play') return
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) swing() }
      else if (e.key === 'r' || e.key === 'R') restart()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [go, restart, swing, toggleMute])

  // ---------- render ----------
  const S = SRef.current
  const def = defRef.current
  const inPlay = (screen === 'play' || screen === 'paused') && S && S.def === def
  const nextLevel = mode === 'level' && levelIx < LEVELS.length - 1
  const firstOpen = Math.max(0, marks.findIndex((m) => m === 0))
  const title = mode === 'daily' ? `Daily shift, ${today()}` : mode === 'endless' ? 'Endless shift' : `${levelIx + 1}. ${def.name}`

  let board: { id: number; dir: string; name: string; under: boolean; state: string; warn: boolean; held: number }[] = []
  if (inPlay && S) {
    board = S.boats.filter((b) => !b.passed && b.spec.t - S.t < 50).sort((a, b) => eta(S, a) - eta(S, b)).slice(0, 5).map((b) => {
      const e = eta(S, b)
      const state = !b.spawned ? `due in ${Math.ceil(e)} s` : inZone(b) ? 'passing' : b.v < 0.1 ? `held ${Math.floor(b.held)} s` : e > 0.5 ? `brakes in ${Math.ceil(e)} s` : committed(b) || !canStop(b) ? 'coming through' : 'braking'
      return { id: b.id, dir: b.spec.end === 0 ? '→' : '←', name: BOAT_NAME[b.kind.id], under: b.kind.under, state, warn: !b.kind.under && (committed(b) || !canStop(b)) && !S.angle, held: b.held / BOAT_PATIENCE }
    })
  }
  const amb = inPlay && S ? S.queues.flatMap((q) => q.filter((c) => c.amb)).map((c) => AMB_LIMIT - (S.t - c.at)) : []
  const g = inPlay && S ? gust(S.def, S.t) * (S.def.gust ?? 0) : 0
  const danger = inPlay && S ? S.boats.some((b) => b.spawned && !b.passed && !b.kind.under && (inZone(b) || committed(b) || !canStop(b))) && (S.phase === 'open' || S.phase === 'opening') : false

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} aria-label="Canal crossing seen from above" />
      {failed3d && <p className={s.fail3d}>This game needs WebGL, and this browser could not start it.</p>}
      <button className={s.mute} onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>

      {screen === 'title' && (
        <section className={s.card} aria-labelledby="sb-title">
          <p className={s.kicker}>Bridge keeper, canal and road</p>
          <h1 id="sb-title" className={s.title}>Swing Bridge</h1>
          <p className={s.lede}>The deck takes eight seconds to swing, boats need a long way to stop, and while it stands open both road queues grow toward the junction.</p>
          <div className={s.row}>
            <button className={s.primary} onClick={() => openLevel(Math.min(firstOpen, LEVELS.length - 1))}>Play</button>
            <button onClick={() => { sfxRef.current?.init(); go('levels') }}>Shifts</button>
            <button onClick={openDaily}>Daily shift</button>
            <button onClick={openEndless}>Endless shift</button>
          </div>
          <p className={s.small}>Space or the big button swings the bridge. Open it before a boat has to brake, shut it once she is clear.</p>
          <p className={s.small}>P pause, R restart, M sound.{daily.streak > 0 ? ` Daily streak ${daily.streak}.` : ''}{endless > 0 ? ` Endless best ${endless} boats.` : ''}</p>
        </section>
      )}

      {screen === 'levels' && (
        <section className={s.card} aria-labelledby="sb-levels">
          <h2 id="sb-levels" className={s.h2}>Shifts</h2>
          <ol className={s.ledger}>
            {LEVELS.map((L, i) => (
              <li key={L.name}>
                <button onClick={() => openLevel(i)} disabled={i > 0 && marks[i - 1] === 0 && marks[i] === 0}>
                  <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
                  <span className={s.lname}>{L.name}{L.twist && <em>New: {L.twist.toLowerCase()}</em>}</span>
                  <span className={s.lmarks} aria-label={`${marks[i]} of 3 marks`}>{dots(marks[i])}</span>
                  <span className={s.lbest}>{bests[i] ? `best ${bests[i].toFixed(1)} min` : `${L.boats.length} boats`}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className={s.row}>
            <button onClick={openDaily}>Daily shift{daily.date === today() && daily.best ? `, best ${daily.best.toFixed(1)} min` : ''}</button>
            <button onClick={openEndless}>Endless{endless ? `, best ${endless} boats` : ''}</button>
            <button onClick={() => go('title')}>Back</button>
          </div>
        </section>
      )}

      {inPlay && S && (
        <>
          <header className={s.hud}>
            <div>
              <p className={s.hudName}>{title}</p>
              <p className={s.hudStat}>
                {clock(S.t)}{def.endless ? '' : ` of ${clock(def.dur)}`} · lost {cost(S).toFixed(1)} min
                {mode === 'level' ? ` · three marks under ${markLine(def.par, 3).toFixed(1)}` : ''}{def.endless ? ` · ${S.passed} boats through` : ''}
              </p>
            </div>
            <div className={s.hudBtns}>
              <button onClick={() => go(screen === 'play' ? 'paused' : 'play')}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
              <button onClick={restart}>Restart</button>
            </div>
          </header>

          <aside className={s.road} aria-label="Road">
            <p className={s.panelHead}>Road</p>
            {(['North', 'South'] as const).map((name, i) => {
              const n = S.queues[i].length
              return (
                <div key={name} className={s.queue}>
                  <span>{name}</span>
                  <span className={s.bar} aria-hidden="true"><span style={{ width: `${Math.min(100, (n / def.cap) * 100)}%` }} data-hot={n / def.cap > 0.7 ? '1' : '0'} /></span>
                  <span className={s.qn}>{n}/{def.cap}</span>
                </div>
              )
            })}
            {amb.map((left, i) => <p key={i} className={s.amb}>Ambulance waiting, {Math.max(0, Math.ceil(left))} s left</p>)}
          </aside>

          <aside className={s.board} aria-label="Boats due">
            <p className={s.panelHead}>Boats due</p>
            <table>
              <tbody>
                {board.map((b) => (
                  <tr key={b.id} data-warn={b.warn ? '1' : '0'}>
                    <td className={s.dir}>{b.dir}</td>
                    <td>{b.name}{b.under && <em> fits under</em>}</td>
                    <td className={s.st}>{b.state}{b.held > 0.4 && <span className={s.pat} style={{ width: `${Math.min(100, b.held * 100)}%` }} />}</td>
                  </tr>
                ))}
                {board.length === 0 && <tr><td colSpan={3} className={s.st}>Nothing on the radio.</td></tr>}
              </tbody>
            </table>
          </aside>

          <div className={s.control}>
            <div className={s.state}>
              <span className={s.dial} aria-hidden="true"><span style={{ transform: `rotate(${-S.angle * 90}deg)` }} /></span>
              <span>
                <strong>{PHASE_TEXT[S.phase]}</strong>
                {S.def.gust ? <span className={s.wind}>Wind <span className={s.windBar}><span style={{ width: `${g * 100}%` }} /></span>{g > 0.3 ? ' gusting, slow swing' : ''}</span> : null}
              </span>
            </div>
            <button className={s.swing} data-danger={danger ? '1' : '0'} onClick={swing} disabled={S.over}>
              {opening(S.phase) ? 'Swing shut' : 'Swing open'} <kbd>Space</kbd>
            </button>
          </div>
          <p className={s.msg} role="status">{msg}</p>

          {screen === 'paused' && (
            <section className={s.card} aria-label="Paused">
              <h2 className={s.h2}>Paused</h2>
              <div className={s.row}>
                <button className={s.primary} onClick={() => go('play')}>Resume</button>
                <button onClick={restart}>Restart</button>
                <button onClick={() => go('levels')}>Shifts</button>
              </div>
            </section>
          )}
        </>
      )}

      {screen === 'end' && end && (
        <section className={s.card} aria-labelledby="sb-end">
          <p className={s.kicker}>{title}</p>
          <h2 id="sb-end" className={s.title2}>{mode === 'endless' ? `${end.passed} boats` : end.won ? 'Shift done' : 'Shift stopped'}</h2>
          <p className={s.lede}>{end.why}</p>
          <table className={s.sheet}>
            <tbody>
              {mode === 'endless' ? (
                <>
                  <tr><th>Kept the bridge</th><td>{clock(end.secs)}</td></tr>
                  <tr><th>Best</th><td>{end.best} boats</td></tr>
                </>
              ) : (
                <>
                  <tr><th>Car minutes lost</th><td>{end.cars.toFixed(1)}</td></tr>
                  <tr><th>Boat minutes lost</th><td>{end.boats.toFixed(1)} <small>counted four times</small></td></tr>
                  <tr><th>Total</th><td>{end.total.toFixed(1)} min</td></tr>
                  {mode === 'level' && end.won && <tr><th>Marks</th><td>{dots(end.marks)} <small>3 under {markLine(def.par, 3).toFixed(1)}, 2 under {markLine(def.par, 2).toFixed(1)}</small></td></tr>}
                  {end.won && <tr><th>{mode === 'daily' ? 'Best today' : 'Best'}</th><td>{end.best.toFixed(1)} min</td></tr>}
                  {mode === 'daily' && end.won && <tr><th>Streak</th><td>{daily.streak} days</td></tr>}
                </>
              )}
            </tbody>
          </table>
          <div className={s.row}>
            {end.won && nextLevel && <button className={s.primary} onClick={() => openLevel(levelIx + 1)}>Next shift</button>}
            <button className={end.won && nextLevel ? '' : s.primary} onClick={restart}>Work it again</button>
            <button onClick={() => go('levels')}>Shifts</button>
          </div>
        </section>
      )}
    </div>
  )
}
