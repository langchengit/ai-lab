import { useCallback, useEffect, useRef, useState } from 'react'
import { LEVELS } from './levels'
import { compile, start, deliver, step, judge, counting, forecast, zoneOf, dailyDef, rng, total, DT, TIME_SCALE, type Level, type LevelDef, type State, type Ev, type Team } from './rules'
import { makeBot, decide } from './bot'
import { Sfx } from './sfx'
import { createGame, type Game } from './game'
import s from './hurry-hard.module.css'

const KEY = 'ai-lab:hurry-hard:'
type Screen = 'title' | 'levels' | 'brief' | 'play' | 'paused' | 'end' | 'between'
type Mode = 'level' | 'daily' | 'match'
interface DailyBest { date: string; today: number; best: number; streak: number; last: string }
interface Match { end: number; ends: number; score: [number[], number[]]; hammer: Team }
interface Hud { name: string; shot: number; shots: number; call: string; zone: number; line: string; split: number; swept: number; team: Team; running: boolean; ready: boolean; brushing: boolean }
interface Res { ok: boolean; why: string; stamps: number; close: number; points: number; newBest: boolean }

function read<T>(k: string, fallback: T): T {
  try { const raw = localStorage.getItem(KEY + k); return raw ? (JSON.parse(raw) as T) : fallback } catch { return fallback }
}
function write(k: string, v: unknown) { try { localStorage.setItem(KEY + k, JSON.stringify(v)) } catch { /* storage off */ } }
function today() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date()) } catch { return new Date().toISOString().slice(0, 10) }
}
const yesterday = (d: string) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10) }
const stampText = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)
const ENDS = 4

function matchDef(m: Match): LevelDef {
  const first: Team = m.hammer === 0 ? 1 : 0
  const order: Team[] = Array.from({ length: 6 }, (_, i) => (i % 2 === 0 ? first : m.hammer))
  return { name: `End ${m.end + 1} of ${m.ends}`, teach: '', goal: 'Score the end', stones: [], shots: [], auto: 6, order, win: [], seed: 4000 + m.end * 97 + Math.floor(Math.random() * 1e6) }
}

export default function HurryHard() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [mode, setMode] = useState<Mode>('level')
  const modeRef = useRef<Mode>('level')
  const [levelIx, setLevelIx] = useState(0)
  const levelRef = useRef(0)
  const LRef = useRef<Level | null>(null)
  const SRef = useRef<State | null>(null)
  const demoRef = useRef<{ L: Level; S: State; B: ReturnType<typeof makeBot> } | null>(null)
  const keys = useRef({ p1: false, p2: false, touch: false })
  const readyT = useRef(0)
  const pathRef = useRef<{ off: number[]; on: number[] }>({ off: [], on: [] })
  const [hud, setHud] = useState<Hud | null>(null)
  const [stamps, setStamps] = useState<number[]>(LEVELS.map(() => 0))
  const [dailyBest, setDailyBest] = useState<DailyBest>({ date: '', today: -1, best: -1, streak: 0, last: '' })
  const [muted, setMuted] = useState(false)
  const [failed3d, setFailed3d] = useState(false)
  const [res, setRes] = useState<Res | null>(null)
  const [match, setMatch] = useState<Match | null>(null)
  const matchRef = useRef<Match | null>(null)
  const [def, setDef] = useState<LevelDef | null>(null)
  const [flash, setFlash] = useState('')
  const flashT = useRef(0)

  const go = useCallback((sc: Screen) => { screenRef.current = sc; setScreen(sc) }, [])
  const say = useCallback((t: string) => { setFlash(t); window.clearTimeout(flashT.current); flashT.current = window.setTimeout(() => setFlash(''), 1600) }, [])

  const load = useCallback((def: LevelDef, seed?: number) => {
    const L = compile(def)
    const S = start(L, seed ?? def.seed + Math.floor(Math.random() * 1e6))
    LRef.current = L; SRef.current = S
    setDef(def)
    demoRef.current = null
    readyT.current = 0
    pathRef.current = { off: [], on: [] }
    gameRef.current?.reset(S)
    gameRef.current?.sync(S, null, null)
    setRes(null)
  }, [])

  const startLevel = useCallback((i: number) => {
    sfxRef.current?.init()
    modeRef.current = 'level'; setMode('level')
    levelRef.current = i; setLevelIx(i)
    load(LEVELS[i])
    go('brief')
  }, [go, load])

  const startDaily = useCallback(() => {
    sfxRef.current?.init()
    modeRef.current = 'daily'; setMode('daily')
    const d = today()
    const def = dailyDef(Number(d.replace(/-/g, '')))
    load(def, def.seed)
    go('brief')
  }, [go, load])

  const startEnd = useCallback((m: Match) => {
    matchRef.current = m; setMatch(m)
    load(matchDef(m))
    go('play')
  }, [go, load])

  const startMatch = useCallback(() => {
    sfxRef.current?.init()
    modeRef.current = 'match'; setMode('match')
    startEnd({ end: 0, ends: ENDS, score: [[], []], hammer: 1 })
  }, [startEnd])

  const finish = useCallback(() => {
    const L = LRef.current, S = SRef.current
    if (!L || !S) return
    const md = modeRef.current
    if (md === 'match') {
      const m = matchRef.current
      if (!m) return
      const ct = counting(S)
      const n: Match = { ...m, score: [m.score[0].slice(), m.score[1].slice()] }
      n.score[0].push(ct.team === 0 ? ct.n : 0)
      n.score[1].push(ct.team === 1 ? ct.n : 0)
      if (ct.team !== -1) n.hammer = ct.team === 0 ? 1 : 0
      matchRef.current = n; setMatch(n)
      sfxRef.current?.result(true)
      window.setTimeout(() => go('between'), 900)
      return
    }
    const j = judge(L, S)
    if (md === 'daily') {
      const ct = counting(S)
      const pts = ct.team === 0 ? ct.n : 0
      const d = today()
      let newBest = false
      setDailyBest((o) => {
        const n = { ...o }
        if (n.date !== d) { n.streak = n.last === yesterday(d) ? n.streak + 1 : 1; n.date = d; n.today = -1; n.last = d }
        if (pts > n.today) { n.today = pts; newBest = true }
        n.best = Math.max(n.best, pts)
        write('daily', n)
        return n
      })
      setRes({ ok: pts > 0, why: ct.team === 1 ? `They score ${ct.n}.` : 'Nobody scores.', stamps: 0, close: j.close, points: pts, newBest })
      sfxRef.current?.result(pts > 0)
    } else {
      let newBest = false
      if (j.ok) setStamps((p) => {
        const n = p.slice()
        if (j.stamps > n[levelRef.current]) { n[levelRef.current] = j.stamps; newBest = true }
        write('stamps', n)
        return n
      })
      setRes({ ...j, points: 0, newBest })
      sfxRef.current?.result(j.ok)
    }
    window.setTimeout(() => go('end'), 1100)
  }, [go])
  const startLevelRef = useRef(startLevel)
  useEffect(() => { startLevelRef.current = startLevel }, [startLevel])
  const finishRef = useRef(finish)
  useEffect(() => { finishRef.current = finish }, [finish])

  const handleEvents = useCallback((evs: Ev[]) => {
    const sfx = sfxRef.current
    for (const e of evs) {
      if (!sfx) continue
      if (e.k === 'hit') sfx.hit(e.s)
      else if (e.k === 'board') sfx.thud()
      else if (e.k === 'release') sfx.release()
      else if (e.k === 'out' && e.why === 'hog') say('Hogged. It never cleared the far hog line.')
      else if (e.k === 'out' && e.why === 'back') say('Through the back.')
    }
    if (evs.some((e) => e.k === 'over')) finishRef.current()
  }, [say])

  // ---- setup and the main loop ----
  useEffect(() => {
    setStamps((p) => { const r = read<number[]>('stamps', p); return LEVELS.map((_, i) => r[i] ?? 0) })
    setDailyBest((o) => read<DailyBest>('daily', o))
    const m = read<boolean>('muted', false)
    setMuted(m)
    const sfx = new Sfx(); sfx.muted = m; sfxRef.current = sfx
    const host = hostRef.current
    if (!host) return
    let game: Game
    try { game = createGame(host) } catch { setFailed3d(true); return }
    gameRef.current = game
    const newDemo = () => {
      const L = compile(LEVELS[11])
      const S = start(L, Math.floor(Math.random() * 1e6))
      demoRef.current = { L, S, B: makeBot(0, rng(5)) }
      LRef.current = L; SRef.current = S
      game.reset(S)
    }
    newDemo()

    let raf = 0, last = performance.now(), acc = 0, hudT = 0, overT = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      const sc = screenRef.current
      const L = LRef.current, S = SRef.current
      if (!L || !S) return
      const demo = demoRef.current && demoRef.current.S === S ? demoRef.current : null
      const evs: Ev[] = []
      const live = sc === 'play' || sc === 'end' || sc === 'between' || !!demo
      if (live) {
        if (S.phase === 'ready' && (demo || sc === 'play')) {
          readyT.current += dt
          if (readyT.current > (demo ? 1 : 1.7)) { readyT.current = 0; deliver(L, S) }
        }
        if (demo && S.phase === 'over') { overT += dt; if (overT > 3) { overT = 0; newDemo() } }
        acc += dt * TIME_SCALE
        let n = 0
        while (acc >= DT && n++ < 12) {
          acc -= DT
          let sweep = false
          if (demo) sweep = decide(L, S, demo.B)
          else if (sc === 'play') {
            const k = keys.current
            sweep = modeRef.current === 'match' ? (S.team === 0 ? k.p1 : k.p2) || k.touch : k.p1 || k.p2 || k.touch
          }
          step(L, S, sweep, DT)
          if (S.events.length) { evs.push(...S.events); S.events.length = 0 }
        }
        if (n > 12) acc = 0
      }
      const Sn = SRef.current!
      const f = Sn.phase === 'run' ? forecast(L, Sn, L.def.ghost && !demo ? pathRef.current : undefined) : null
      if (!f || !L.def.ghost || demo) { pathRef.current.off.length = 0 }
      game.sync(Sn, L.def.ghost && !demo ? pathRef.current : null, Sn.plan ? { x: Sn.plan.tx, y: Sn.plan.ty } : (Sn.shots[Sn.shot]?.x !== undefined ? { x: Sn.shots[Sn.shot].x!, y: Sn.shots[Sn.shot].y! } : null))
      game.frame(Sn, sc === 'paused' ? 0 : dt, evs, demo ? 'title' : Sn.phase === 'over' ? 'over' : 'play')
      if (!demo) handleEvents(evs)
      const fastest = Math.max(0, ...Sn.stones.filter((q) => q.live).map((q) => Math.hypot(q.vx, q.vy)))
      sfx.run(sc === 'paused' ? 0 : fastest, Sn.sweeping && sc === 'play')
      if (!demo && (sc === 'play' || sc === 'paused')) {
        hudT -= dt
        if (hudT <= 0) {
          hudT = 0.1
          const p = Sn.plan
          let zone = 0, line = ''
          const a = Sn.stones[Sn.active]
          if (f && p && a) {
            zone = zoneOf(f.off.y)
            const hit = p.call === 'takeout' || p.call === 'stay'
            const ex = hit ? f.off.cx : f.off.y >= p.ty - 0.3 ? f.off.x : f.on.cx
            const d = Number.isNaN(ex) ? 0 : (ex - p.tx) * a.spin
            line = a.y > p.ty - 1.5 ? '' : Math.abs(d) < 0.18 ? 'Line is good' : d > 0 ? 'Curling too much' : 'Let it curl'
          }
          setHud({
            name: L.def.name, shot: Math.min(Sn.shot + 1, total(L)), shots: total(L), call: p?.label ?? '', zone, line,
            split: Sn.split, swept: Sn.swept, team: Sn.team, running: Sn.phase === 'run', ready: Sn.phase === 'ready', brushing: Sn.sweeping,
          })
        }
      }
    }
    raf = requestAnimationFrame(loop)

    const isP1 = (e: KeyboardEvent) => e.code === 'Space' || e.code === 'KeyA' || e.code === 'ShiftLeft'
    const isP2 = (e: KeyboardEvent) => e.code === 'Enter' || e.code === 'KeyL' || e.code === 'ShiftRight' || e.code === 'NumpadEnter'
    const down = (e: KeyboardEvent) => {
      const sc = screenRef.current
      if (isP1(e) || isP2(e)) {
        if (sc === 'play') { e.preventDefault(); if (isP1(e)) keys.current.p1 = true; else keys.current.p2 = true }
        return
      }
      if ((e.code === 'KeyP' || e.code === 'Escape') && (sc === 'play' || sc === 'paused')) { e.preventDefault(); go(sc === 'play' ? 'paused' : 'play') }
      else if (e.code === 'KeyM') { const sf = sfxRef.current; if (sf) { const nm = !sf.muted; sf.setMuted(nm); setMuted(nm); write('muted', nm) } }
      else if (e.code === 'KeyR' && (sc === 'play' || sc === 'paused' || sc === 'end') && modeRef.current === 'level') startLevelRef.current(levelRef.current)
    }
    const up = (e: KeyboardEvent) => { if (isP1(e)) keys.current.p1 = false; if (isP2(e)) keys.current.p2 = false }
    const blur = () => { keys.current = { p1: false, p2: false, touch: false }; if (screenRef.current === 'play') go('paused') }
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
  }, [go, handleEvents])
  const toggleMute = () => { const sf = sfxRef.current; if (!sf) return; sf.init(); const nm = !sf.muted; sf.setMuted(nm); setMuted(nm); write('muted', nm) }
  const touchOn = (e: React.PointerEvent) => { if (screenRef.current !== 'play') return; e.preventDefault(); keys.current.touch = true }
  const touchOff = () => { keys.current.touch = false }
  const toTitle = () => { const host = hostRef.current; if (host && gameRef.current) { const L = compile(LEVELS[11]); const S = start(L, 9); demoRef.current = { L, S, B: makeBot(0, rng(7)) }; LRef.current = L; SRef.current = S; gameRef.current.reset(S) } go('title') }

  const unlocked = (i: number) => i === 0 || stamps[i - 1] > 0
  const m = match
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} onPointerDown={touchOn} onPointerUp={touchOff} onPointerCancel={touchOff} onPointerLeave={touchOff} />
      {failed3d && <p className={s.no3d}>This game needs WebGL, and this browser did not start it.</p>}

      {(screen === 'play' || screen === 'paused') && hud && (
        <div className={s.hud}>
          <div className={s.ticket}>
            <div className={s.cell}><p className={s.k}>{mode === 'match' ? 'Match' : mode === 'daily' ? 'Daily end' : `Level ${levelIx + 1}`}</p><p className={s.v}>{hud.name}</p></div>
            <div className={s.cell}><p className={s.k}>Stone</p><p className={s.v}>{hud.shot} / {hud.shots}</p></div>
            {mode === 'match' && m && <div className={s.cell}><p className={s.k}>Score</p><p className={s.v}><span className={s.p1}>{sum(m.score[0])}</span> : <span className={s.p2}>{sum(m.score[1])}</span></p></div>}
          </div>
          <div className={s.card} data-team={hud.team}>
            <p className={s.k}>{mode === 'match' ? (hud.team === 0 ? 'Player one brushes' : 'Player two brushes') : 'Skip calls'}</p>
            <p className={s.call}>{hud.call || (hud.ready ? 'Thrower is in the hack' : '')}</p>
            <div className={s.readout}>
              <div><p className={s.k}>Weight zone</p><p className={s.zone}>{hud.running && hud.zone ? (hud.zone > 10 ? 'Thru' : hud.zone) : '-'}</p></div>
              <div><p className={s.k}>Line</p><p className={s.line}>{hud.running ? hud.line || '-' : '-'}</p></div>
              <div><p className={s.k}>Hog to hog</p><p className={s.line}>{hud.split ? hud.split.toFixed(1) + ' s' : '-'}</p></div>
            </div>
            <p className={s.zonescale}>Zones: 1-3 short of the house, 4 top of the twelve-foot, 7 the button, 10 back of the house.</p>
          </div>
          <div className={s.btns}>
            <button type="button" onClick={() => go(screen === 'play' ? 'paused' : 'play')}>{screen === 'paused' ? 'Resume' : 'Pause'}<kbd>P</kbd></button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}<kbd>M</kbd></button>
          </div>
          <p className={s.hint}>{mode === 'match' ? 'Player one: Space or A. Player two: Enter or L. Or hold the screen.' : 'Hold Space, or hold the screen, to brush.'}</p>
          <button type="button" className={s.brush} data-on={hud.brushing ? '1' : '0'}
            onPointerDown={(e) => { e.stopPropagation(); keys.current.touch = true }} onPointerUp={touchOff} onPointerCancel={touchOff} onPointerLeave={touchOff}>Brush</button>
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
          <p className={s.kicker}>A curling game for the brooms</p>
          <h1 className={s.title}>Hurry Hard</h1>
          <p className={s.how}>The skip calls the shot and the thrower lets it go a little off. You are the two sweepers: hold to brush, and the stone runs farther and straighter.</p>
          <p className={s.how}>Ice you brush stays keen for every stone after.</p>
          <div className={s.actions}>
            <button type="button" onClick={() => { sfxRef.current?.init(); go('levels') }}>Levels</button>
            <button type="button" onClick={startDaily}>Daily end</button>
            <button type="button" onClick={startMatch}>Two players</button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
          </div>
          <p className={s.small}>Daily end today: {dailyBest.date === today() && dailyBest.today >= 0 ? `${dailyBest.today} scored` : 'not played'} · best {Math.max(0, dailyBest.best)} · streak {dailyBest.streak} day{dailyBest.streak === 1 ? '' : 's'}</p>
        </div></div>
      )}

      {screen === 'levels' && (
        <div className={s.overlay}><div className={`${s.sheet} ${s.wide}`}>
          <div className={s.listHead}><h2 className={s.h2}>Draw sheet</h2><button type="button" onClick={toTitle}>Back</button></div>
          <table className={s.table}>
            <thead><tr><th>No.</th><th>Level</th><th>New</th><th>Stamps</th></tr></thead>
            <tbody>
              {LEVELS.map((lv, i) => (
                <tr key={lv.name}>
                  <td>{i + 1}</td>
                  <td><button type="button" className={s.rowBtn} disabled={!unlocked(i)} onClick={() => startLevel(i)}>{lv.name}</button></td>
                  <td className={s.twist}>{lv.twist ?? ''}</td>
                  <td className={s.stamps}>{unlocked(i) ? stampText(stamps[i]) : 'locked'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={s.small}>Stamps: make the shot, then sit your best stone within 0.95 m and 0.38 m of the button.</p>
        </div></div>
      )}

      {screen === 'brief' && def && (
        <div className={s.overlay}><div className={s.sheet}>
          <p className={s.kicker}>{mode === 'daily' ? `Daily end, ${today()}` : `Level ${levelIx + 1}${def.twist ? ` · new: ${def.twist}` : ''}`}</p>
          <h2 className={s.h2}>{def.name}</h2>
          <p className={s.how}>{def.teach}</p>
          <p className={s.goal}>Goal: {def.goal}</p>
          <div className={s.actions}>
            <button type="button" autoFocus onClick={() => { sfxRef.current?.init(); go('play') }}>Throw</button>
            <button type="button" onClick={mode === 'daily' ? toTitle : () => go('levels')}>Back</button>
          </div>
        </div></div>
      )}

      {screen === 'end' && res && (
        <div className={s.overlay}><div className={s.sheet}>
          <p className={s.kicker}>{mode === 'daily' ? 'Daily end' : `Level ${levelIx + 1}`}</p>
          <h2 className={s.h2}>{mode === 'daily' ? (res.points > 0 ? `You score ${res.points}` : res.why) : res.ok ? 'Made it' : 'Missed'}</h2>
          {mode === 'level' && <p className={s.how}>{res.ok ? `${stampText(res.stamps)}  Best stone ${Number.isFinite(res.close) ? res.close.toFixed(2) + ' m' : 'out'} from the button.` : res.why}</p>}
          {mode === 'daily' && <p className={s.how}>Today's best {Math.max(0, dailyBest.today)} · all-time {Math.max(0, dailyBest.best)} · streak {dailyBest.streak}</p>}
          {res.newBest && <p className={s.goal}>New best.</p>}
          <div className={s.actions}>
            {mode === 'level' && res.ok && levelIx + 1 < LEVELS.length && <button type="button" autoFocus onClick={() => startLevel(levelIx + 1)}>Next level</button>}
            {mode === 'level' && <button type="button" autoFocus={!res.ok} onClick={() => startLevel(levelIx)}>Try again<kbd>R</kbd></button>}
            {mode === 'daily' && <button type="button" autoFocus onClick={startDaily}>Play it again</button>}
            <button type="button" onClick={mode === 'daily' ? toTitle : () => go('levels')}>{mode === 'daily' ? 'Title' : 'Levels'}</button>
          </div>
        </div></div>
      )}

      {screen === 'between' && m && (
        <div className={s.overlay}><div className={`${s.sheet} ${s.wide}`}>
          <p className={s.kicker}>{m.score[0].length >= m.ends ? 'Final' : `After end ${m.score[0].length}`}</p>
          <h2 className={s.h2}>{m.score[0].length >= m.ends ? (sum(m.score[0]) === sum(m.score[1]) ? 'Tied' : sum(m.score[0]) > sum(m.score[1]) ? 'Player one wins' : 'Player two wins') : 'Scoreboard'}</h2>
          <table className={s.board}>
            <thead><tr><th>End</th>{Array.from({ length: m.ends }, (_, i) => <th key={i}>{i + 1}</th>)}<th>Total</th></tr></thead>
            <tbody>
              {[0, 1].map((tm) => (
                <tr key={tm}><th className={tm === 0 ? s.p1 : s.p2}>Player {tm === 0 ? 'one' : 'two'}</th>{Array.from({ length: m.ends }, (_, i) => <td key={i}>{m.score[tm][i] ?? ''}</td>)}<td>{sum(m.score[tm])}</td></tr>
              ))}
            </tbody>
          </table>
          <p className={s.small}>Six stones an end. The side that did not score throws last next end.</p>
          <div className={s.actions}>
            {m.score[0].length < m.ends ? <button type="button" autoFocus onClick={() => startEnd({ ...m, end: m.score[0].length })}>Next end</button> : <button type="button" autoFocus onClick={startMatch}>New match</button>}
            <button type="button" onClick={toTitle}>Title</button>
          </div>
        </div></div>
      )}
    </div>
  )
}
