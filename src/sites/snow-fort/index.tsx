import { useCallback, useEffect, useRef, useState } from 'react'
import { LEVELS } from './levels'
import { start, step, marks, dailyDef, DT, NO_INPUT, type Input, type LevelDef, type State, type Ev, type Side } from './rules'
import { makeBot, decide, type Bot } from './bot'
import { Sfx } from './sfx'
import { createGame, type Game } from './game'
import s from './snow-fort.module.css'

const KEY = 'ai-lab:snow-fort:'
type Screen = 'title' | 'levels' | 'brief' | 'play' | 'paused' | 'end'
type Mode = 'level' | 'daily' | 'duel'
interface DailyBest { date: string; today: number; best: number; streak: number; last: string }
interface Hud { score: [number, number]; target: number; left: number; wind: number; balls: [boolean[], boolean[]]; charge: [number, number]; last: [number, number]; packing: [number, number]; sudden: boolean }
interface Res { winner: number; score: [number, number]; marks: number; newBest: boolean; margin: number }

function read<T>(k: string, fallback: T): T {
  try { const raw = localStorage.getItem(KEY + k); return raw ? (JSON.parse(raw) as T) : fallback } catch { return fallback }
}
function write(k: string, v: unknown) { try { localStorage.setItem(KEY + k, JSON.stringify(v)) } catch { /* storage off */ } }
function today() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date()) } catch { return new Date().toISOString().slice(0, 10) }
}
const yesterday = (d: string) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10) }
const markText = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)
const windText = (w: number) => (Math.abs(w) < 0.15 ? 'Calm' : `${w > 0 ? '→' : '←'} ${Math.abs(w).toFixed(1)}`)

function duelDef(): LevelDef {
  const d = dailyDef(Math.floor(Math.random() * 1e8))
  return { ...d, name: 'Two players', teach: 'Player one on the left: A and D to walk, S to crouch, W to throw. Player two on the right: the arrow keys.', target: 5, wind: d.wind * 0.6 }
}

export default function SnowFort() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [mode, setMode] = useState<Mode>('level')
  const modeRef = useRef<Mode>('level')
  const [levelIx, setLevelIx] = useState(0)
  const levelRef = useRef(0)
  const LRef = useRef<LevelDef | null>(null)
  const SRef = useRef<State | null>(null)
  const botsRef = useRef<[Bot | null, Bot | null]>([null, null])
  const demoRef = useRef(false)
  const keys = useRef<Record<string, boolean>>({})
  const touch = useRef<Input>({ ...NO_INPUT })
  const [hud, setHud] = useState<Hud | null>(null)
  const [stars, setStars] = useState<number[]>(LEVELS.map(() => 0))
  const [dailyBest, setDailyBest] = useState<DailyBest>({ date: '', today: -99, best: -99, streak: 0, last: '' })
  const [muted, setMuted] = useState(false)
  const [failed3d, setFailed3d] = useState(false)
  const [res, setRes] = useState<Res | null>(null)
  const [def, setDef] = useState<LevelDef | null>(null)
  const [flash, setFlash] = useState('')
  const flashT = useRef(0)
  const [touchUi, setTouchUi] = useState(false)

  const go = useCallback((sc: Screen) => { screenRef.current = sc; setScreen(sc) }, [])
  const say = useCallback((t: string) => { setFlash(t); window.clearTimeout(flashT.current); flashT.current = window.setTimeout(() => setFlash(''), 1700) }, [])

  const load = useCallback((d: LevelDef, seed: number, bots: [boolean, boolean], demo = false) => {
    const S = start(d, seed)
    LRef.current = d; SRef.current = S
    botsRef.current = [bots[0] ? makeBot(0, { noise: 0.05, react: 0.4, think: 0.8, smart: true, patience: 1.2 }) : null, bots[1] ? makeBot(1, d.bot) : null]
    demoRef.current = demo
    gameRef.current?.reset(d, S)
    setDef(d)
    setRes(null)
    touch.current = { ...NO_INPUT }
  }, [])

  const startLevel = useCallback((i: number) => {
    sfxRef.current?.init()
    modeRef.current = 'level'; setMode('level')
    levelRef.current = i; setLevelIx(i)
    load(LEVELS[i], LEVELS[i].seed + Math.floor(Math.random() * 1e6), [false, true])
    go('brief')
  }, [go, load])
  const startDaily = useCallback(() => {
    sfxRef.current?.init()
    modeRef.current = 'daily'; setMode('daily')
    const d = dailyDef(Number(today().replace(/-/g, '')))
    load(d, d.seed, [false, true])
    go('brief')
  }, [go, load])
  const startDuel = useCallback(() => {
    sfxRef.current?.init()
    modeRef.current = 'duel'; setMode('duel')
    const d = duelDef()
    load(d, d.seed, [false, false])
    go('brief')
  }, [go, load])
  const demo = useCallback(() => {
    const d = { ...LEVELS[5], time: 9999, target: 99 }
    load(d, Math.floor(Math.random() * 1e6), [true, true], true)
  }, [load])

  const finish = useCallback(() => {
    const L = LRef.current, S = SRef.current
    if (!L || !S) return
    const md = modeRef.current
    const score: [number, number] = [S.kids[0].hits, S.kids[1].hits]
    const margin = score[0] - score[1]
    let newBest = false
    let m = 0
    if (md === 'level') {
      m = marks(L, S)
      if (m > 0) setStars((p) => {
        const n = p.slice()
        if (m > n[levelRef.current]) { n[levelRef.current] = m; newBest = true }
        write('marks', n)
        return n
      })
    } else if (md === 'daily') {
      const d = today()
      setDailyBest((o) => {
        const n = { ...o }
        if (n.date !== d) { n.streak = n.last === yesterday(d) ? n.streak + 1 : 1; n.date = d; n.today = -99; n.last = d }
        if (margin > n.today) { n.today = margin; newBest = true }
        n.best = Math.max(n.best, margin)
        write('daily', n)
        return n
      })
    }
    sfxRef.current?.result(md === 'duel' ? true : S.winner === 0)
    window.setTimeout(() => { setRes({ winner: S.winner, score, marks: m, newBest, margin }); go('end') }, 1200)
  }, [go])
  const finishRef = useRef(finish)
  useEffect(() => { finishRef.current = finish }, [finish])
  const startLevelRef = useRef(startLevel)
  useEffect(() => { startLevelRef.current = startLevel }, [startLevel])

  const handleEvents = useCallback((evs: Ev[]) => {
    const sfx = sfxRef.current
    const duel = modeRef.current === 'duel'
    for (const e of evs) {
      if (e.k === 'throw') sfx?.throwBall(e.c)
      else if (e.k === 'splat') sfx?.splat(e.ice)
      else if (e.k === 'hit') sfx?.hit(e.who === 1)
      else if (e.k === 'scoop') sfx?.scoop()
      else if (e.k === 'pack') { sfx?.pack(); if (e.who === 0 || duel) say('Packed an iceball. It goes next.') }
      else if (e.k === 'bare' && (e.who === 0 || duel)) { sfx?.nope(); say('No snow in reach here. Move along to find some.') }
      else if (e.k === 'empty' && (e.who === 0 || duel)) { sfx?.nope(); say('Out of snowballs. Crouch and hold still to scoop.') }
    }
    if (evs.some((e) => e.k === 'over')) finishRef.current()
  }, [say])

  useEffect(() => {
    setStars((p) => { const r = read<number[]>('marks', p); return LEVELS.map((_, i) => r[i] ?? 0) })
    setDailyBest((o) => read<DailyBest>('daily', o))
    setTouchUi(window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 720)
    const m = read<boolean>('muted', false)
    setMuted(m)
    const sfx = new Sfx(); sfx.muted = m; sfxRef.current = sfx
    const host = hostRef.current
    if (!host) return
    let game: Game
    try { game = createGame(host) } catch { setFailed3d(true); return }
    gameRef.current = game
    demo()

    const k = keys.current
    const inputFor = (side: Side): Input => {
      const t = touch.current
      if (modeRef.current === 'duel') {
        return side === 0
          ? { left: !!k.KeyA, right: !!k.KeyD, crouch: !!k.KeyS, throw: !!k.KeyW }
          : { left: !!k.ArrowLeft, right: !!k.ArrowRight, crouch: !!k.ArrowDown, throw: !!k.ArrowUp }
      }
      return {
        left: !!(k.KeyA || k.ArrowLeft || t.left), right: !!(k.KeyD || k.ArrowRight || t.right),
        crouch: !!(k.KeyS || k.ArrowDown || t.crouch), throw: !!(k.KeyW || k.ArrowUp || k.Space || t.throw),
      }
    }
    let raf = 0, last = performance.now(), acc = 0, hudT = 0, demoT = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      const L = LRef.current, S = SRef.current
      if (!L || !S) return
      const sc = screenRef.current
      const isDemo = demoRef.current
      const evs: Ev[] = []
      if (isDemo || sc === 'play') {
        acc += dt
        let n = 0
        while (acc >= DT && n++ < 10) {
          acc -= DT
          const [b0, b1] = botsRef.current
          const ins: [Input, Input] = [b0 ? decide(L, S, b0, DT) : inputFor(0), b1 ? decide(L, S, b1, DT) : inputFor(1)]
          step(L, S, ins, DT)
          if (S.events.length) { evs.push(...S.events); S.events.length = 0 }
        }
        if (n > 10) acc = 0
      } else acc = 0
      if (isDemo) { demoT += dt; if (demoT > 40) { demoT = 0; demo() } }
      game.frame(S, sc === 'paused' ? 0 : dt, evs, { marks: [!isDemo, !isDemo && modeRef.current === 'duel'], title: isDemo })
      if (!isDemo) handleEvents(evs)
      sfx.weather(S.wind, !isDemo && (sc === 'play'))
      if (!isDemo && (sc === 'play' || sc === 'paused' || sc === 'brief')) {
        hudT -= dt
        if (hudT <= 0) {
          hudT = 0.06
          const [a, b] = S.kids
          setHud({
            score: [a.hits, b.hits], target: L.target, left: Math.max(0, L.time - S.t), wind: S.wind,
            balls: [a.balls.slice(), b.balls.slice()], charge: [a.charging ? a.charge : 0, b.charging ? b.charge : 0],
            last: [a.lastCharge, b.lastCharge], packing: [a.packT, b.packT], sudden: S.t >= L.time,
          })
        }
      }
    }
    raf = requestAnimationFrame(loop)

    const GAME_KEYS = new Set(['KeyA', 'KeyD', 'KeyS', 'KeyW', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space'])
    const down = (e: KeyboardEvent) => {
      const sc = screenRef.current
      if (GAME_KEYS.has(e.code)) {
        if (sc === 'play') { e.preventDefault(); k[e.code] = true }
        return
      }
      if ((e.code === 'KeyP' || e.code === 'Escape') && (sc === 'play' || sc === 'paused')) { e.preventDefault(); go(sc === 'play' ? 'paused' : 'play') }
      else if (e.code === 'KeyM') { const sf = sfxRef.current; if (sf) { const nm = !sf.muted; sf.setMuted(nm); setMuted(nm); write('muted', nm) } }
      else if (e.code === 'KeyR' && (sc === 'play' || sc === 'paused' || sc === 'end') && modeRef.current === 'level') startLevelRef.current(levelRef.current)
    }
    const up = (e: KeyboardEvent) => { if (GAME_KEYS.has(e.code)) k[e.code] = false }
    const blur = () => { for (const c of Object.keys(k)) k[c] = false; touch.current = { ...NO_INPUT }; if (screenRef.current === 'play') go('paused') }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      window.clearTimeout(flashT.current)
      game.dispose()
      gameRef.current = null
      sfx.dispose()
    }
  }, [go, handleEvents, demo])

  const toggleMute = () => { const sf = sfxRef.current; if (!sf) return; sf.init(); const nm = !sf.muted; sf.setMuted(nm); setMuted(nm); write('muted', nm) }
  const toTitle = () => { demo(); go('title') }
  const unlocked = (i: number) => i === 0 || stars[i - 1] > 0
  const hold = (key: keyof Input) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); touch.current[key] = true },
    onPointerUp: () => { touch.current[key] = false },
    onPointerCancel: () => { touch.current[key] = false },
    onLostPointerCapture: () => { touch.current[key] = false },
  })
  const meter = (side: Side, h: Hud) => (
    <div className={s.hand} data-side={side}>
      <p className={s.k}>{mode === 'duel' ? (side === 0 ? 'Player one' : 'Player two') : 'In hand'}</p>
      <div className={s.balls} aria-label={`${h.balls[side].length} snowballs`}>
        {[0, 1, 2].map((i) => <span key={i} className={s.ball} data-full={i < h.balls[side].length ? '1' : '0'} data-ice={h.balls[side][i] ? '1' : '0'} />)}
      </div>
      <div className={s.meter} aria-hidden="true">
        <span className={s.fill} style={{ width: `${h.charge[side] * 100}%` }} />
        {h.last[side] >= 0 && <span className={s.tick} style={{ left: `${h.last[side] * 100}%` }} />}
        {[0.25, 0.5, 0.75].map((q) => <span key={q} className={s.grad} style={{ left: `${q * 100}%` }} />)}
      </div>
      <p className={s.small2}>{h.packing[side] > 0 ? 'Packing…' : 'Wind-up · last throw marked'}</p>
    </div>
  )

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} />
      {failed3d && <p className={s.no3d}>This game needs WebGL, and this browser did not start it.</p>}

      {(screen === 'play' || screen === 'paused') && hud && def && (
        <div className={s.hud}>
          <div className={s.ticket}>
            <div className={s.cell}><p className={s.k}>{mode === 'level' ? `Plate ${levelIx + 1}` : mode === 'daily' ? 'Daily' : 'Duel'}</p><p className={s.v}>{def.name}</p></div>
            <div className={s.cell}><p className={s.k}>Hits, first to {hud.target}</p><p className={s.v}><span className={s.p1}>{hud.score[0]}</span> : <span className={s.p2}>{hud.score[1]}</span></p></div>
            <div className={s.cell}><p className={s.k}>{hud.sudden ? 'Next hit wins' : 'Time'}</p><p className={s.v}>{hud.sudden ? 'Bell' : `${Math.floor(hud.left / 60)}:${String(Math.floor(hud.left % 60)).padStart(2, '0')}`}</p></div>
            <div className={s.cell}><p className={s.k}>Wind</p><p className={s.v}>{windText(hud.wind)}</p></div>
          </div>
          <div className={s.btns}>
            <button type="button" onClick={() => go(screen === 'play' ? 'paused' : 'play')}>{screen === 'paused' ? 'Resume' : 'Pause'}<kbd>P</kbd></button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}<kbd>M</kbd></button>
          </div>
          {meter(0, hud)}
          {mode === 'duel' && meter(1, hud)}
          {touchUi && mode !== 'duel' && (
            <div className={s.pad}>
              <button type="button" aria-label="Walk left" {...hold('left')}>←</button>
              <button type="button" aria-label="Walk right" {...hold('right')}>→</button>
              <button type="button" {...hold('crouch')}>Crouch</button>
              <button type="button" className={s.throwBtn} {...hold('throw')}>Throw</button>
            </div>
          )}
          {!touchUi && mode !== 'duel' && <p className={s.hint}>A D or ← → walk · S or ↓ crouch and scoop · hold W, ↑ or Space to wind up</p>}
          {flash && <p className={s.flash}>{flash}</p>}
          {screen === 'paused' && (
            <div className={s.overlay}><div className={s.sheet}>
              <h2 className={s.h2}>Paused</h2>
              <div className={s.actions}>
                <button type="button" onClick={() => go('play')}>Resume</button>
                {mode === 'level' && <button type="button" onClick={() => startLevel(levelIx)}>Restart<kbd>R</kbd></button>}
                <button type="button" onClick={toTitle}>Quit to title</button>
              </div>
            </div></div>
          )}
        </div>
      )}

      {screen === 'title' && (
        <div className={s.overlay}><div className={s.sheet}>
          <p className={s.kicker}>Plate I · a snowball fight in section</p>
          <h1 className={s.title}>Snow Fort</h1>
          <p className={s.how}>You make every snowball from the snow in front of you, and behind your wall that snow is the wall.</p>
          <p className={s.how}>Every miss lands as snow, and their yard is where it piles up.</p>
          <div className={s.actions}>
            <button type="button" onClick={() => { sfxRef.current?.init(); go('levels') }}>Levels</button>
            <button type="button" onClick={startDaily}>Daily fort</button>
            <button type="button" onClick={startDuel}>Two players</button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
          </div>
          <p className={s.small}>Daily fort today: {dailyBest.date === today() && dailyBest.today > -99 ? `won by ${dailyBest.today}` : 'not played'} · best margin {dailyBest.best > -99 ? dailyBest.best : '-'} · streak {dailyBest.streak} day{dailyBest.streak === 1 ? '' : 's'}</p>
        </div></div>
      )}

      {screen === 'levels' && (
        <div className={s.overlay}><div className={`${s.sheet} ${s.wide}`}>
          <div className={s.listHead}><h2 className={s.h2}>Plates</h2><button type="button" onClick={toTitle}>Back</button></div>
          <table className={s.table}>
            <thead><tr><th>No.</th><th>Yard</th><th>New</th><th>Marks</th></tr></thead>
            <tbody>
              {LEVELS.map((lv, i) => (
                <tr key={lv.name}>
                  <td>{i + 1}</td>
                  <td><button type="button" className={s.rowBtn} disabled={!unlocked(i)} onClick={() => startLevel(i)}>{lv.name}</button></td>
                  <td className={s.twist}>{lv.twist ?? ''}</td>
                  <td className={s.stamps}>{unlocked(i) ? markText(stars[i]) : 'locked'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={s.small}>Marks: win, win by half the target or more, win without being hit.</p>
        </div></div>
      )}

      {screen === 'brief' && def && (
        <div className={s.overlay}><div className={s.sheet}>
          <p className={s.kicker}>{mode === 'daily' ? `Daily fort, ${today()}` : mode === 'duel' ? 'Two players, one keyboard' : `Plate ${levelIx + 1}${def.twist ? ` · new: ${def.twist}` : ''}`}</p>
          <h2 className={s.h2}>{def.name}</h2>
          <p className={s.how}>{def.teach}</p>
          <p className={s.goal}>First to {def.target} hits. {Math.round(def.time / 60 * 10) / 10} minutes on the clock. Wind {windText(def.wind).toLowerCase()}{def.gust ? ', gusting' : ''}.</p>
          <div className={s.actions}>
            <button type="button" autoFocus onClick={() => { sfxRef.current?.init(); go('play') }}>Start</button>
            <button type="button" onClick={mode === 'level' ? () => go('levels') : toTitle}>Back</button>
          </div>
        </div></div>
      )}

      {screen === 'end' && res && (
        <div className={s.overlay}><div className={s.sheet}>
          <p className={s.kicker}>{mode === 'daily' ? `Daily fort, ${today()}` : mode === 'duel' ? 'Two players' : `Plate ${levelIx + 1}`}</p>
          <h2 className={s.h2}>{mode === 'duel' ? (res.winner === -1 ? 'Draw' : res.winner === 0 ? 'Player one wins' : 'Player two wins') : res.winner === 0 ? 'You win' : res.winner === -1 ? 'Draw' : 'They win'}</h2>
          <p className={s.how}>Final score {res.score[0]} to {res.score[1]}.{mode === 'level' && res.marks > 0 ? `  ${markText(res.marks)}` : ''}</p>
          {mode === 'daily' && <p className={s.how}>Today's best margin {dailyBest.today} · all-time {dailyBest.best} · streak {dailyBest.streak}</p>}
          {res.newBest && <p className={s.goal}>New best.</p>}
          <div className={s.actions}>
            {mode === 'level' && res.winner === 0 && levelIx + 1 < LEVELS.length && <button type="button" autoFocus onClick={() => startLevel(levelIx + 1)}>Next plate</button>}
            {mode === 'level' && <button type="button" autoFocus={res.winner !== 0} onClick={() => startLevel(levelIx)}>Try again<kbd>R</kbd></button>}
            {mode === 'daily' && <button type="button" autoFocus onClick={startDaily}>Play it again</button>}
            {mode === 'duel' && <button type="button" autoFocus onClick={startDuel}>Rematch</button>}
            <button type="button" onClick={mode === 'level' ? () => go('levels') : toTitle}>{mode === 'level' ? 'Plates' : 'Title'}</button>
          </div>
        </div></div>
      )}
    </div>
  )
}
