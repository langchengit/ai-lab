import { useCallback, useEffect, useRef, useState } from 'react'
import { PICKUP_POOL, SEASON } from './levels'
import { Sfx } from './sfx'
import { createGame, type Game, type GameEvent, type Input, type MatchSetup } from './game'
import s from './floppy-hoops.module.css'

const KEY = 'ai-lab:floppy-hoops:'
const PICKUP = -1
const DUO = -2
type Screen = 'title' | 'play' | 'paused' | 'over'
interface Progress { margin: number[] } // best winning margin per game, 0 = not won

const read = (k: string) => { try { return localStorage.getItem(KEY + k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(KEY + k, v) } catch { /* storage off */ } }
function loadProgress(): Progress {
  try {
    const p = JSON.parse(read('progress') ?? '{}') as Partial<Progress>
    return { margin: SEASON.map((_, i) => p.margin?.[i] ?? 0) }
  } catch {
    return { margin: SEASON.map(() => 0) }
  }
}
const marksFor = (margin: number) => (margin >= 3 ? 3 : margin)
const marks = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)

function setupFor(i: number): MatchSetup {
  if (i === PICKUP) return { mods: 'random', pool: PICKUP_POOL, to: 5, cpu: [null, 2] }
  if (i === DUO) return { mods: 'random', pool: PICKUP_POOL, to: 5, cpu: [null, null] }
  const g = SEASON[i]
  return { mods: g.mods, pool: g.pool, to: g.to, cpu: [null, g.skill] }
}

export default function FloppyHoops() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const inputRef = useRef<Input>({ p1: false, p2: false })
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [level, setLevel] = useState(0)
  const levelRef = useRef(0)
  const [progress, setProgress] = useState<Progress>(loadProgress)
  const progressRef = useRef(progress)
  const [muted, setMuted] = useState(() => read('muted') === '1')
  const [score, setScore] = useState<[number, number]>([0, 0])
  const [labels, setLabels] = useState<string[]>([])
  const [card, setCard] = useState(0)
  const [stuck, setStuck] = useState(false)
  const [flash, setFlash] = useState<{ team: 0 | 1; swish: boolean; n: number } | null>(null)
  const [result, setResult] = useState<{ winner: 0 | 1; score: [number, number]; best: boolean } | null>(null)
  const [streak, setStreak] = useState(() => Number(read('streak')) || 0)
  const [bestStreak, setBestStreak] = useState(() => Number(read('best-streak')) || 0)
  const streakRef = useRef(streak)

  const go = useCallback((sc: Screen) => { screenRef.current = sc; setScreen(sc) }, [])

  const onEvent = useCallback((e: GameEvent) => {
    if (e.type === 'point') {
      setScore(e.score)
      if (e.labels[0] === 'stuck') { setStuck(true); setCard((c) => c + 1) }
      else if (e.labels.length || e.score[0] + e.score[1] === 0) { setStuck(false); setLabels(e.labels); setCard((c) => c + 1) }
    } else if (e.type === 'score') {
      setScore(e.score)
      setFlash({ team: e.team, swish: e.swish, n: Date.now() })
    } else if (e.type === 'over') {
      const i = levelRef.current
      let best = false
      if (i >= 0 && e.winner === 0) {
        const margin = e.score[0] - e.score[1]
        const p = progressRef.current
        if (margin > p.margin[i]) {
          best = true
          const next = { margin: p.margin.map((m, k) => (k === i ? margin : m)) }
          progressRef.current = next
          setProgress(next)
          write('progress', JSON.stringify(next))
        }
      } else if (i === PICKUP) {
        const st = e.winner === 0 ? streakRef.current + 1 : 0
        streakRef.current = st
        setStreak(st)
        write('streak', String(st))
        if (st > (Number(read('best-streak')) || 0)) { best = true; setBestStreak(st); write('best-streak', String(st)) }
      }
      setResult({ winner: e.winner, score: e.score, best })
      window.setTimeout(() => { if (screenRef.current === 'play') go('over') }, 900)
    }
  }, [go])
  const onEventRef = useRef(onEvent)
  useEffect(() => { onEventRef.current = onEvent }, [onEvent])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const sfx = new Sfx()
    sfx.muted = read('muted') === '1'
    sfxRef.current = sfx
    const game = createGame(host, sfx, inputRef.current, (e) => onEventRef.current(e))
    gameRef.current = game
    return () => { game.dispose(); sfx.dispose(); gameRef.current = null; sfxRef.current = null }
  }, [])

  useEffect(() => {
    if (!card) return
    const t = window.setTimeout(() => setCard(0), 1700)
    return () => window.clearTimeout(t)
  }, [card])
  useEffect(() => {
    if (!flash) return
    const t = window.setTimeout(() => setFlash(null), 1300)
    return () => window.clearTimeout(t)
  }, [flash])

  const start = useCallback((i: number) => {
    sfxRef.current?.init()
    sfxRef.current?.click()
    levelRef.current = i
    setLevel(i)
    inputRef.current.p1 = inputRef.current.p2 = false
    setScore([0, 0])
    setResult(null)
    setFlash(null)
    gameRef.current?.start(setupFor(i))
    go('play')
  }, [go])

  const pause = useCallback((p: boolean) => {
    if (p && screenRef.current !== 'play') return
    if (!p && screenRef.current !== 'paused') return
    gameRef.current?.setPaused(p)
    inputRef.current.p1 = inputRef.current.p2 = false
    go(p ? 'paused' : 'play')
  }, [go])

  const toTitle = useCallback(() => {
    gameRef.current?.attract()
    go('title')
  }, [go])

  const toggleMute = useCallback(() => {
    setMuted((m) => { const n = !m; sfxRef.current?.setMuted(n); write('muted', n ? '1' : '0'); return n })
  }, [])

  useEffect(() => {
    const which = (e: KeyboardEvent): 'p1' | 'p2' | null => {
      const duo = levelRef.current === DUO
      if (e.code === 'KeyW') return 'p1'
      if (e.code === 'ArrowUp') return duo ? 'p2' : 'p1'
      if (e.code === 'Space' && !duo) return 'p1'
      return null
    }
    const down = (e: KeyboardEvent) => {
      const sc = screenRef.current
      const k = which(e)
      if (k && sc === 'play') { inputRef.current[k] = true; e.preventDefault(); return }
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { if (sc === 'play') pause(true); else if (sc === 'paused') pause(false) }
      else if (e.key === 'r' || e.key === 'R') { if (sc !== 'title') start(levelRef.current) }
      else if (e.key === 'm' || e.key === 'M') toggleMute()
      else if (e.key === 'Enter' && sc === 'over') {
        const i = levelRef.current
        if (i >= 0 && result?.winner === 0 && i + 1 < SEASON.length) start(i + 1)
        else start(i)
      }
    }
    const up = (e: KeyboardEvent) => { const k = which(e); if (k) inputRef.current[k] = false }
    const blur = () => { inputRef.current.p1 = inputRef.current.p2 = false; if (screenRef.current === 'play') pause(true) }
    const vis = () => { if (document.hidden) blur() }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', vis)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      document.removeEventListener('visibilitychange', vis)
    }
  }, [pause, start, toggleMute, result])

  // touch and mouse: hold anywhere on the court; in two-player games each half belongs to one side
  const pointers = useRef(new Map<number, 'p1' | 'p2'>())
  const press = (e: React.PointerEvent<HTMLDivElement>) => {
    if (screenRef.current !== 'play') return
    const r = e.currentTarget.getBoundingClientRect()
    const side = levelRef.current === DUO && e.clientX - r.left > r.width / 2 ? 'p2' : 'p1'
    pointers.current.set(e.pointerId, side)
    inputRef.current[side] = true
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const release = (e: React.PointerEvent<HTMLDivElement>) => {
    const side = pointers.current.get(e.pointerId)
    pointers.current.delete(e.pointerId)
    if (side && ![...pointers.current.values()].includes(side)) inputRef.current[side] = false
  }

  const isSeason = level >= 0
  const G = isSeason ? SEASON[level] : null
  const awayName = level === DUO ? 'Player two' : level === PICKUP ? 'Pickup side' : G?.name ?? ''
  const homeName = level === DUO ? 'Player one' : 'Home'
  const to = setupFor(level).to
  const unlocked = (i: number) => i === 0 || progress.margin[i - 1] > 0
  const total = progress.margin.reduce((a, m) => a + marksFor(m), 0)
  const won = result?.winner === 0
  const lastGame = level === SEASON.length - 1

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} onPointerDown={press} onPointerUp={release} onPointerCancel={release}
        onContextMenu={(e) => e.preventDefault()} aria-label="Court. Hold to jump and raise your arm, let go to shoot." />

      {(screen === 'play' || screen === 'paused') && (
        <div className={s.hud}>
          <div className={s.board} aria-live="polite">
            <div className={`${s.side} ${s.home}`}><span className={s.team}>{homeName}</span><span className={s.num}>{score[0]}</span></div>
            <div className={s.mid}>
              <span>first to {to}</span>
              <span className={s.twist}>{labels.length ? labels.join(', ') : 'plain court'}</span>
            </div>
            <div className={`${s.side} ${s.away}`}><span className={s.num}>{score[1]}</span><span className={s.team}>{awayName}</span></div>
          </div>
          {card > 0 && (
            <div className={s.card} key={card}>
              <span className={s.cardK}>{stuck ? 'Ball stuck' : 'Next point'}</span>
              <span className={s.cardV}>{stuck ? 'Jump ball' : labels.length ? labels.join(' + ') : 'Plain court'}</span>
            </div>
          )}
          {flash && (
            <div className={`${s.flash} ${flash.team === 0 ? s.flashHome : s.flashAway}`} key={flash.n}>
              {flash.swish ? 'Swish' : 'Basket'}
            </div>
          )}
          <div className={s.btns}>
            <button type="button" onClick={() => pause(screen === 'play')}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
          </div>
          <p className={s.turn}>Turn your phone sideways to see the whole court.</p>
          <p className={s.keys}>
            {level === DUO ? 'Red: W or the left half, shoots right. Blue: ↑ or the right half, shoots left.' : 'Red shoots right → · W, ↑, space, or hold the court'}
          </p>
        </div>
      )}

      {screen === 'title' && (
        <div className={s.overlay}>
          <div className={`${s.sheet} ${s.wide}`}>
            <p className={s.kicker}>Season programme · {SEASON.length} games</p>
            <h1 className={s.title}>Floppy Hoops</h1>
            <p className={s.how}>
              One button moves both your players. Tap to hop. You play red and shoot at the red basket on the right. With the ball, hold and let go to shoot: a longer hold throws a higher arc, and about half a second drops in.
              <br />
              Without the ball, jump at the carrier to knock it loose or get a hand on it to steal it, and jump under their shot to block it. Players sway while standing, so press as they lean the way you want to go.
            </p>
            <ol className={s.games}>
              {SEASON.map((g, i) => (
                <li key={g.name}>
                  <button type="button" disabled={!unlocked(i)} onClick={() => start(i)}>
                    <span className={s.gnum}>{String(i + 1).padStart(2, '0')}</span>
                    <span className={s.gname}>
                      v {g.name}
                      {g.tag && <span className={s.tag}>new: {g.tag}</span>}
                    </span>
                    <span className={s.marks}>{unlocked(i) ? marks(marksFor(progress.margin[i])) : 'locked'}</span>
                  </button>
                </li>
              ))}
            </ol>
            <div className={s.free}>
              <button type="button" className={s.freeBtn} onClick={() => start(PICKUP)}>
                <span>Pickup</span>
                <span className={s.dim}>Random twist every point · streak {streak} · best {bestStreak}</span>
              </button>
              <button type="button" className={s.freeBtn} onClick={() => start(DUO)}>
                <span>Two players</span>
                <span className={s.dim}>One keyboard: W against ↑</span>
              </button>
            </div>
            <div className={s.row}>
              <span className={s.dim}>{total} of {SEASON.length * 3} marks · win by 3 for all three · P pause · R restart · M sound</span>
              <button type="button" className={s.link} onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'paused' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <h2 className={s.h2}>Time out</h2>
            {G && <p className={s.how}>{G.note}</p>}
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => pause(false)}>Resume</button>
              <button type="button" onClick={() => start(level)}>Restart game</button>
              <button type="button" onClick={toTitle}>Programme</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'over' && result && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>{isSeason ? `Game ${level + 1} · v ${G?.name}` : level === PICKUP ? 'Pickup' : 'Two players'}</p>
            <h2 className={s.h2}>
              {level === DUO ? (result.winner === 0 ? 'Player one wins' : 'Player two wins') : won ? 'Home win' : 'Away win'}
            </h2>
            <p className={s.final}><span>{result.score[0]}</span>–<span>{result.score[1]}</span></p>
            {isSeason && won && <p className={s.how}>{marks(marksFor(result.score[0] - result.score[1]))} {result.best ? 'New best margin.' : ''} {lastGame ? `${total} of ${SEASON.length * 3} marks across the season.` : ''}</p>}
            {isSeason && !won && <p className={s.how}>{G?.note}</p>}
            {level === PICKUP && <p className={s.how}>{won ? `Streak ${streak}.` : 'Streak back to 0.'} Best {bestStreak}{result.best ? ', new' : ''}.</p>}
            <div className={s.actions}>
              {isSeason && won && !lastGame && <button type="button" className={s.primary} onClick={() => start(level + 1)}>Next game</button>}
              <button type="button" className={isSeason && won && !lastGame ? undefined : s.primary} onClick={() => start(level)}>{won || !isSeason ? 'Play again' : 'Rematch'}</button>
              <button type="button" onClick={toTitle}>Programme</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
