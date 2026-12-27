import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent, type MouseEvent as RMouseEvent } from 'react'
import { LEVELS, dailyDef } from './levels'
import { start, step, nextRun, total, stars as starsFor, markTimes, surfaceAt, fmt, DT, NX, HW, ICE, type LevelDef, type State, type Ev } from './rules'
import { plan, driver, drive, rng, type Driver } from './bot'
import { Sfx } from './sfx'
import { createGame, PACK_COLORS, type Game } from './game'
import s from './toboggan-run.module.css'

const KEY = 'ai-lab:toboggan-run:'
type Screen = 'title' | 'hills' | 'brief' | 'play' | 'sheet' | 'paused' | 'end'
type Mode = 'level' | 'daily'
interface DailyBest { date: string; today: number; best: number; streak: number; last: string }
interface GhostRec { total: number; times: number[]; paths: number[][] }
interface Hud { run: string; time: string; tot: string; surf: number; speed: number; who: number }
const NAMES = ['Red', 'Blue']

function read<T>(k: string, fallback: T): T {
  try { const raw = localStorage.getItem(KEY + k); return raw ? (JSON.parse(raw) as T) : fallback } catch { return fallback }
}
function write(k: string, v: unknown) { try { localStorage.setItem(KEY + k, JSON.stringify(v)) } catch { /* storage off or full */ } }
function today() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date()) } catch { return new Date().toISOString().slice(0, 10) }
}
const yesterday = (d: string) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10) }
const markText = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)
const SURF = ['Fresh', 'Packed', 'Fast', 'Ice']

interface Held { l: boolean; r: boolean; b: boolean }
const noHeld = (): Held => ({ l: false, r: false, b: false })

export default function TobogganRun() {
  const hostRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [mode, setMode] = useState<Mode>('level')
  const modeRef = useRef<Mode>('level')
  const [levelIx, setLevelIx] = useState(0)
  const levelRef = useRef(0)
  const defRef = useRef<LevelDef>(LEVELS[0])
  const SRef = useRef<State | null>(null)
  const demoRef = useRef<{ S: State; lines: number[][]; D: Driver } | null>(null)
  const ghostRef = useRef<GhostRec | null>(null)
  const pathsRef = useRef<number[][]>([])
  const [hud, setHud] = useState<Hud | null>(null)
  const [marks, setMarks] = useState<number[]>(LEVELS.map(() => 0))
  const [bests, setBests] = useState<number[]>(LEVELS.map(() => -1))
  const [daily, setDaily] = useState<DailyBest>({ date: '', today: -1, best: -1, streak: 0, last: '' })
  const [muted, setMuted] = useState(false)
  const [two, setTwo] = useState(false)
  const twoRef = useRef(false)
  const [failed3d, setFailed3d] = useState(false)
  const [sheetTick, setSheetTick] = useState(0)
  const [endInfo, setEndInfo] = useState<{ marks: number; newBest: boolean; prevBest: number } | null>(null)
  const [flash, setFlash] = useState('')
  const flashT = useRef(0)
  const held = useRef<Held>(noHeld())
  const btn = useRef<Held>(noHeld())

  const go = useCallback((sc: Screen) => { screenRef.current = sc; setScreen(sc) }, [])
  const say = useCallback((t: string) => { setFlash(t); window.clearTimeout(flashT.current); flashT.current = window.setTimeout(() => setFlash(''), 2400) }, [])

  const ghostKey = () => (modeRef.current === 'daily' ? `ghost:daily:${today()}` : `ghost:${levelRef.current}`)
  const load = useCallback((def: LevelDef) => {
    defRef.current = def
    const S = start(def, twoRef.current ? 2 : 1)
    SRef.current = S
    demoRef.current = null
    pathsRef.current = []
    ghostRef.current = twoRef.current ? null : read<GhostRec | null>(ghostKey(), null)
    held.current = noHeld(); btn.current = noHeld()
    gameRef.current?.build(def, S)
    setEndInfo(null)
  }, [])

  const startDemo = useCallback(() => {
    const def = LEVELS[4]
    const S = start(def, 1)
    const P = plan(def, 30, Date.now() % 97)
    demoRef.current = { S, lines: P.lines, D: driver(P.lines[0], { noise: 0.1, lag: 0.05, wobble: 0.2 }, rng(Date.now() % 1000)) }
    gameRef.current?.build(def, S)
  }, [])

  const openLevel = useCallback((i: number) => {
    sfxRef.current?.init()
    modeRef.current = 'level'; setMode('level')
    levelRef.current = i; setLevelIx(i)
    load(LEVELS[i])
    go('brief')
  }, [load, go])
  const openDaily = useCallback(() => {
    sfxRef.current?.init()
    modeRef.current = 'daily'; setMode('daily')
    load(dailyDef(Number(today().replace(/-/g, ''))))
    go('brief')
  }, [load, go])

  const finishLevel = useCallback(() => {
    const S = SRef.current!
    const def = defRef.current
    if (S.players === 2) { sfxRef.current?.win(); setEndInfo({ marks: 0, newBest: false, prevBest: -1 }); go('end'); return }
    const t = total(S, 0)
    const g = ghostRef.current
    const newBest = !g || t < g.total
    if (newBest) write(ghostKey(), { total: t, times: S.times[0].slice(), paths: pathsRef.current.map((p) => p.map((v) => Math.round(v * 10) / 10)) })
    if (modeRef.current === 'level') {
      const i = levelRef.current
      const m = starsFor(def, t)
      if (m > 0) sfxRef.current?.win(); else sfxRef.current?.lose()
      let prevBest = -1
      setMarks((prev) => { const n = [...prev]; n[i] = Math.max(n[i], m); write('marks', n); return n })
      setBests((prev) => { prevBest = prev[i]; const n = [...prev]; n[i] = prev[i] < 0 ? t : Math.min(prev[i], t); write('bests', n); return n })
      setEndInfo({ marks: m, newBest, prevBest })
    } else {
      sfxRef.current?.win()
      const d = today()
      setDaily((prev) => {
        const fresh = prev.date !== d
        const streak = prev.last === d ? prev.streak : prev.last === yesterday(d) ? prev.streak + 1 : 1
        const n: DailyBest = { date: d, today: fresh || prev.today < 0 ? t : Math.min(prev.today, t), best: prev.best < 0 ? t : Math.min(prev.best, t), streak, last: d }
        write('daily', n)
        setEndInfo({ marks: 0, newBest: prev.best < 0 || t < prev.best, prevBest: prev.best })
        return n
      })
    }
    go('end')
  }, [go])
  const finishRef = useRef(finishLevel)
  useEffect(() => { finishRef.current = finishLevel }, [finishLevel])

  const advance = useCallback(() => {
    const S = SRef.current
    if (!S || S.phase !== 'between') return
    sfxRef.current?.click()
    const before = S.pack.reduce((a, b) => a + b, 0)
    nextRun(S)
    const after = S.pack.reduce((a, b) => a + b, 0)
    const def = S.def
    if (S.runIx % S.players === 0 && S.runIx > 0) {
      const round = S.runIx / S.players
      if (def.drift) { const [a, b] = def.drift[(round - 1) % def.drift.length]; say(`The wind has filled ${a <= -HW + 0.1 ? 'the left side' : b >= HW - 0.1 ? 'the right side' : 'the middle'} with fresh snow.`) }
      else if (def.club && after > before) say('The club has been down. Their lines are on the map.')
    }
    go('play')
  }, [go, say])
  const advanceRef = useRef(advance)
  useEffect(() => { advanceRef.current = advance }, [advance])

  // ---- setup ----
  useEffect(() => {
    setMarks(() => { const v = read<number[]>('marks', []); return LEVELS.map((_, i) => v[i] ?? 0) })
    setBests(() => { const v = read<number[]>('bests', []); return LEVELS.map((_, i) => v[i] ?? -1) })
    setDaily(read<DailyBest>('daily', { date: '', today: -1, best: -1, streak: 0, last: '' }))
    const m = read<boolean>('muted', false)
    setMuted(m)
    const tw = read<boolean>('two', false)
    setTwo(tw); twoRef.current = tw
    const sfx = new Sfx(); sfx.muted = m; sfxRef.current = sfx
    const host = hostRef.current!
    let game: Game
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    try { game = createGame(host, reduce) } catch { setFailed3d(true); return () => sfx.dispose() }
    gameRef.current = game
    startDemo()
    let raf = 0, last = performance.now(), acc = 0, hudT = 0, mapT = 0
    const evs: Ev[] = []
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      const sc = screenRef.current
      const demo = demoRef.current
      const S = demo ? demo.S : SRef.current
      if (!S) return
      evs.length = 0
      const live = demo || sc === 'play'
      if (live) {
        if (!demo) {
          const l = held.current.l || btn.current.l, r = held.current.r || btn.current.r
          S.sled.steer = l === r ? 0 : l ? -1 : 1
          S.sled.brake = held.current.b || btn.current.b
        }
        acc += dt
        while (acc >= DT) {
          if (demo) drive(S, demo.D)
          step(S, DT)
          evs.push(...S.events); S.events.length = 0
          acc -= DT
        }
        if (demo && S.phase === 'between') { nextRun(S); demo.D = driver(demo.lines[Math.min(demo.lines.length - 1, S.runIx)], demo.D.skill, demo.D.rnd) }
        if (demo && S.phase === 'done') { startDemo(); return }
      } else acc = 0
      const sfx = sfxRef.current!
      if (!demo && sc === 'play') {
        for (const e of evs) {
          if (e.k === 'beep') sfx.beep()
          else if (e.k === 'go') sfx.go()
          else if (e.k === 'crash') { sfx.crash(); say('Tree. That costs a second.') }
          else if (e.k === 'fence') sfx.fence()
          else if (e.k === 'gate') sfx.gate()
          else if (e.k === 'miss') { sfx.miss(); say('Missed a gate: three seconds added.') }
          else if (e.k === 'jump') sfx.jump()
          else if (e.k === 'land') sfx.land()
          else if (e.k === 'ice') sfx.ice()
          else if (e.k === 'finish') {
            sfx.finish()
            pathsRef.current.push(S.sled.path.slice())
            sfx.silence()
            if (S.phase === 'done') window.setTimeout(() => { if (SRef.current === S && screenRef.current === 'play') finishRef.current() }, 900)
            else { go('sheet'); setSheetTick((v) => v + 1) }
          }
        }
        const surf = S.phase === 'run' ? surfaceAt(S, S.sled.x, S.sled.z) : 0
        sfx.run(S.phase === 'run', Math.hypot(S.sled.vx, S.sled.vz), Math.min(ICE, surf), S.sled.air > 0, S.sled.brake, dt)
      }
      // the ghost rides the same run of your best attempt
      const runNo = Math.floor(S.runIx / S.players)
      const gp = !demo && ghostRef.current ? ghostRef.current.paths[runNo] ?? null : null
      game.frame(S, live ? dt : sc === 'sheet' || sc === 'end' ? dt : 0, evs, gp, S.phase === 'run' ? S.sled.t : 0, S.who)
      mapT -= dt
      if (!demo && mapT <= 0 && mapRef.current && sc !== 'title' && sc !== 'hills') { mapT = 0.12; drawMap(mapRef.current, S, gp) }
      hudT -= dt
      if (!demo && hudT <= 0 && (sc === 'play' || sc === 'paused' || sc === 'sheet')) {
        hudT = 0.1
        const done = S.times[S.who].reduce((a, b) => a + b, 0)
        setHud({
          run: `${runNo + 1}/${S.def.runs}`,
          time: S.phase === 'run' ? fmt(S.sled.t + S.sled.pen) : S.phase === 'count' ? '0.00' : fmt(S.times[S.who][S.times[S.who].length - 1] ?? 0),
          tot: fmt(done + (S.phase === 'run' ? S.sled.t + S.sled.pen : 0)),
          surf: S.phase === 'run' ? Math.min(ICE, surfaceAt(S, S.sled.x, S.sled.z)) : 0,
          speed: Math.round(Math.hypot(S.sled.vx, S.sled.vz) * 3.6),
          who: S.who,
        })
      }
    }
    raf = requestAnimationFrame(loop)

    const map = (e: KeyboardEvent): keyof Held | null => {
      switch (e.code) {
        case 'KeyA': case 'ArrowLeft': return 'l'
        case 'KeyD': case 'ArrowRight': return 'r'
        case 'KeyS': case 'ArrowDown': case 'Space': return 'b'
      }
      return null
    }
    const onKey = (e: KeyboardEvent) => {
      const sc = screenRef.current
      if (e.key === 'm' || e.key === 'M') { setMuted((v) => { const n = !v; sfxRef.current?.setMuted(n); write('muted', n); return n }); return }
      if (sc === 'play') {
        const k = map(e)
        if (k) { e.preventDefault(); held.current[k] = true; return }
        if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') { e.preventDefault(); go('paused'); sfxRef.current?.silence(); return }
      } else if (sc === 'paused' && (e.key === 'Escape' || e.key === 'p' || e.key === 'P')) { e.preventDefault(); go('play') }
      else if (sc === 'sheet' && !e.repeat && (e.key === 'Enter' || e.code === 'Space')) { e.preventDefault(); advanceRef.current() }
    }
    const onUp = (e: KeyboardEvent) => { const k = map(e); if (k) held.current[k] = false }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onUp)
    const onBlur = () => { held.current = noHeld(); btn.current = noHeld(); if (screenRef.current === 'play') { go('paused'); sfxRef.current?.silence() } }
    window.addEventListener('blur', onBlur)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', onBlur)
      window.clearTimeout(flashT.current)
      game.dispose(); gameRef.current = null
      sfx.dispose()
    }
  }, [go, say, startDemo])

  const hold = (k: keyof Held, v: boolean) => { btn.current[k] = v; if (v) sfxRef.current?.init() }
  const holdProps = (k: keyof Held) => ({
    onPointerDown: (e: RPointerEvent) => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); hold(k, true) },
    onPointerUp: () => hold(k, false), onPointerCancel: () => hold(k, false), onLostPointerCapture: () => hold(k, false),
    onContextMenu: (e: RMouseEvent) => e.preventDefault(),
  })
  const toggleMute = () => setMuted((v) => { const n = !v; sfxRef.current?.setMuted(n); write('muted', n); return n })
  const toggleTwo = () => setTwo((v) => { const n = !v; twoRef.current = n; write('two', n); return n })
  const restart = () => { if (mode === 'daily') openDaily(); else openLevel(levelIx) }
  const def = defRef.current
  const S = SRef.current
  const unlocked = (i: number) => i === 0 || marks[i - 1] > 0
  const firstOpen = () => { const i = marks.findIndex((v) => v === 0); return i < 0 ? 0 : i }
  const playing = screen === 'play' || screen === 'paused' || screen === 'sheet'
  const label = mode === 'daily' ? `Daily hill · ${today()}` : `Hill ${levelIx + 1} of ${LEVELS.length} · ${def.name}`
  const mk = markTimes(def)
  void sheetTick

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} aria-label="The hill in 3D" />
      {failed3d && <p className={s.no3d}>This game needs WebGL, which this browser has turned off.</p>}

      {playing && hud && (
        <div className={s.hud}>
          <div className={s.card}>
            {S && S.players === 2 && <div className={s.cell}><p className={s.k}>Sledder</p><p className={s.v} data-who={hud.who}>{NAMES[hud.who]}</p></div>}
            <div className={s.cell}><p className={s.k}>Run</p><p className={s.v}>{hud.run}</p></div>
            <div className={s.cell}><p className={s.k}>This run</p><p className={s.v}>{hud.time}</p></div>
            <div className={s.cell}><p className={s.k}>Total</p><p className={s.v}>{hud.tot}</p></div>
            {mode === 'level' && <div className={`${s.cell} ${s.wideOnly}`}><p className={s.k}>Par</p><p className={s.v}>{fmt(def.par)}</p></div>}
            <div className={`${s.cell} ${s.wideOnly}`}><p className={s.k}>Snow</p><p className={s.v}>{SURF[hud.surf]}</p></div>
          </div>
          <div className={s.btns}>
            <button type="button" onClick={() => { go('paused'); sfxRef.current?.silence() }}>Pause<kbd>Esc</kbd></button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}<kbd>M</kbd></button>
          </div>
          <div className={s.mapBox}>
            <p className={s.mapHead}>Map</p>
            <canvas ref={mapRef} className={s.map} aria-label="Map of the hill from above, with every packed cell shaded" />
            <ul className={s.legend}>{SURF.map((n, i) => <li key={n}><i style={{ background: PACK_COLORS[i] }} />{n}</li>)}</ul>
          </div>
          {flash && screen === 'play' && <p className={s.flash} role="status">{flash}</p>}
          <div className={s.pad}>
            <button type="button" className={s.padBtn} {...holdProps('l')} aria-label="Steer left">◀</button>
            <button type="button" className={`${s.padBtn} ${s.brake}`} {...holdProps('b')}>Brake</button>
            <button type="button" className={s.padBtn} {...holdProps('r')} aria-label="Steer right">▶</button>
          </div>
        </div>
      )}

      {screen === 'title' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>Club race card · three runs or more</p>
            <h1 className={s.title}>Toboggan<br />Run</h1>
            <p className={s.how}>Every run packs the snow under your sled, so the line you rode is faster the next time. Ride it three times and it glazes to ice: the fastest snow there is, and it will not turn.</p>
            <p className={s.how}>Your time is the total of all your runs. Steer with A and D or the arrow keys; S or Space brakes.</p>
            <div className={s.actions}>
              <button type="button" onClick={() => openLevel(firstOpen())}>Play</button>
              <button type="button" onClick={() => go('hills')}>Hills</button>
              <button type="button" onClick={openDaily}>Daily hill</button>
              <button type="button" onClick={toggleTwo} aria-pressed={two}>{two ? 'Two sledders' : 'One sledder'}</button>
              <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
            </div>
            <p className={s.small}>Esc pauses, M mutes. Two sledders take turns on one keyboard and share the snow: every line you pack, they can use. A ghost of your best attempt rides beside you.{daily.best >= 0 ? ` Daily best ${fmt(daily.best)}, streak ${daily.streak}.` : ''}</p>
          </div>
        </div>
      )}

      {screen === 'hills' && (
        <div className={s.overlay}>
          <div className={`${s.sheet} ${s.wide}`}>
            <div className={s.listHead}><h2 className={s.h2}>Hills</h2><button type="button" onClick={() => go('title')}>Back</button></div>
            <table className={s.table}>
              <thead><tr><th>No.</th><th>Hill</th><th>New here</th><th>Runs</th><th>Best</th><th>Marks</th></tr></thead>
              <tbody>
                {LEVELS.map((l, i) => (
                  <tr key={l.name}>
                    <td>{i + 1}</td>
                    <td><button type="button" className={s.rowBtn} disabled={!unlocked(i)} onClick={() => openLevel(i)}>{l.name}</button></td>
                    <td className={s.twist}>{l.twist ?? ''}</td>
                    <td>{l.runs}</td>
                    <td>{bests[i] >= 0 ? fmt(bests[i]) : ''}</td>
                    <td className={s.marks} aria-label={`${marks[i]} of 3 marks`}>{markText(marks[i])}</td>
                  </tr>
                ))}
                <tr>
                  <td>D</td>
                  <td><button type="button" className={s.rowBtn} onClick={openDaily}>Daily hill</button></td>
                  <td className={s.twist}>Same for everyone</td>
                  <td>4</td>
                  <td>{daily.date === today() && daily.today >= 0 ? fmt(daily.today) : ''}</td>
                  <td className={s.marks}>{daily.best >= 0 ? `best ${fmt(daily.best)}` : ''}</td>
                </tr>
              </tbody>
            </table>
            <p className={s.small}>One mark for a total inside par, two for halfway to the best line the solver found, three for matching it. Each hill opens when you make par on the one before.</p>
            <div className={s.actions}><button type="button" onClick={toggleTwo} aria-pressed={two}>{two ? 'Two sledders' : 'One sledder'}</button></div>
          </div>
        </div>
      )}

      {screen === 'brief' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>{label}{mode === 'level' && def.twist ? ` · new: ${def.twist}` : ''}</p>
            <h2 className={s.h2}>{def.name}</h2>
            <p className={s.how}>{def.brief}</p>
            {mode === 'level'
              ? <p className={s.goal}>{def.runs} runs. Par {fmt(mk[0])} total; {fmt(mk[1])} for two marks, {fmt(mk[2])} for three.</p>
              : <p className={s.goal}>{def.runs} runs, {def.len} m each. Lowest total wins.{daily.date === today() && daily.today >= 0 ? ` Your best today: ${fmt(daily.today)}.` : ''}</p>}
            {two && <p className={s.small}>Red goes first, then Blue, run by run. Lowest total wins.</p>}
            <div className={s.actions}>
              <button type="button" onClick={() => { sfxRef.current?.init(); go('play') }}>Start</button>
              <button type="button" onClick={() => { startDemo(); go(mode === 'daily' ? 'title' : 'hills') }}>Back</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'sheet' && S && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>{label}</p>
            <h2 className={s.h2}>{S.players === 2 ? `${NAMES[S.who]}: ` : ''}Run {S.times[S.who].length} in {fmt(S.times[S.who][S.times[S.who].length - 1])}</h2>
            <TimingSheet S={S} ghost={ghostRef.current} />
            <p className={s.small}>The map shows where the snow is packed now. Darker cells are faster; blue is ice.</p>
            <div className={s.actions}>
              <button type="button" onClick={advance}>{S.players === 2 ? `${NAMES[(S.runIx + 1) % 2]}'s run` : 'Next run'}<kbd>Enter</kbd></button>
              <button type="button" onClick={restart}>Restart</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'paused' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <h2 className={s.h2}>Paused</h2>
            <div className={s.actions}>
              <button type="button" onClick={() => go('play')}>Resume</button>
              <button type="button" onClick={restart}>Restart</button>
              <button type="button" onClick={() => { startDemo(); go('hills') }}>Hills</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'end' && S && endInfo && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>{label}</p>
            {S.players === 2
              ? <h2 className={s.h2}>{total(S, 0) === total(S, 1) ? 'Dead heat' : `${NAMES[total(S, 0) < total(S, 1) ? 0 : 1]} wins by ${fmt(Math.abs(total(S, 0) - total(S, 1)))}`}</h2>
              : <h2 className={s.h2}>{fmt(total(S, 0))} total{mode === 'level' ? (endInfo.marks > 0 ? ', inside par' : ', over par') : ''}</h2>}
            <TimingSheet S={S} ghost={null} />
            {S.players === 1 && (
              <table className={s.board2}>
                <tbody>
                  {mode === 'level' && <tr><th>Par</th><td>{fmt(def.par)}</td></tr>}
                  {mode === 'level' && <tr><th>Marks</th><td className={s.marks}>{markText(endInfo.marks)}</td></tr>}
                  <tr><th>Best</th><td>{mode === 'daily' ? fmt(daily.best) : fmt(bests[levelIx])}{endInfo.newBest ? ' (new, saved as your ghost)' : ''}</td></tr>
                  {mode === 'daily' && <tr><th>Streak</th><td>{daily.streak} {daily.streak === 1 ? 'day' : 'days'}</td></tr>}
                </tbody>
              </table>
            )}
            <div className={s.actions}>
              {mode === 'level' && endInfo.marks > 0 && levelIx < LEVELS.length - 1 && S.players === 1 && <button type="button" onClick={() => openLevel(levelIx + 1)}>Next hill</button>}
              <button type="button" onClick={restart}>Go again</button>
              <button type="button" onClick={() => { startDemo(); go('hills') }}>Hills</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function TimingSheet({ S, ghost }: { S: State; ghost: GhostRec | null }) {
  const rows = Array.from({ length: S.def.runs }, (_, i) => i)
  return (
    <table className={s.timing}>
      <thead><tr><th>Run</th>{S.times.map((_, p) => <th key={p}>{S.players === 2 ? NAMES[p] : 'Time'}</th>)}<th>Penalty</th>{ghost && <th>Ghost</th>}</tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r}>
            <td>{r + 1}</td>
            {S.times.map((t, p) => <td key={p}>{t[r] !== undefined ? fmt(t[r]) : ''}</td>)}
            <td>{S.pens.map((pe) => (pe[r] ? `+${pe[r]}` : '')).filter(Boolean).join(' / ')}</td>
            {ghost && <td className={s.dimc}>{ghost.times?.[r] !== undefined ? fmt(ghost.times[r]) : ''}</td>}
          </tr>
        ))}
        <tr className={s.sum}><td>Total</td>{S.times.map((_, p) => <td key={p}>{fmt(total(S, p))}</td>)}<td />{ghost && <td className={s.dimc}>{fmt(ghost.total)}</td>}</tr>
      </tbody>
    </table>
  )
}

// ---- the hill map: the run from above, every cell shaded by how packed it is ----
const RGB = PACK_COLORS.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)])
let off: HTMLCanvasElement | null = null
function drawMap(cv: HTMLCanvasElement, S: State, ghost: number[] | null) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const Wd = cv.clientWidth, H = cv.clientHeight
  if (!Wd || !H) return
  if (cv.width !== Math.round(Wd * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(Wd * dpr); cv.height = Math.round(H * dpr) }
  const c = cv.getContext('2d')
  if (!c) return
  const def = S.def
  const rows = Math.ceil(def.len)
  if (!off) off = document.createElement('canvas')
  if (off.width !== NX || off.height !== rows) { off.width = NX; off.height = rows }
  const oc = off.getContext('2d')!
  const img = oc.createImageData(NX, rows)
  for (let r = 0; r < rows; r++) for (let x = 0; x < NX; x++) {
    const p = Math.min(ICE, S.pack[r * NX + x]), o = (r * NX + x) * 4, col = RGB[p]
    img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255
  }
  oc.putImageData(img, 0, 0)
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.imageSmoothingEnabled = false
  c.drawImage(off, 0, 0, Wd, H)
  const X = (x: number) => ((x + HW) / (HW * 2)) * Wd
  const Y = (z: number) => (z / def.len) * H
  c.fillStyle = '#1f6f4a'
  for (const t of def.trees) { c.beginPath(); c.arc(X(t.x), Y(t.z), 2.2, 0, Math.PI * 2); c.fill() }
  c.lineWidth = 2
  def.gates.forEach((g, k) => { c.strokeStyle = k % 2 ? '#2856a3' : '#c2410c'; c.beginPath(); c.moveTo(X(g.a), Y(g.z)); c.lineTo(X(g.b), Y(g.z)); c.stroke() })
  c.strokeStyle = '#d49a2a'; c.lineWidth = 3
  for (const j of def.jumps) { c.beginPath(); c.moveTo(X(j.a), Y(j.z)); c.lineTo(X(j.b), Y(j.z)); c.stroke() }
  if (ghost && S.phase === 'run') {
    const i = Math.min(ghost.length / 3 - 1, Math.floor(S.sled.t / 0.1))
    c.strokeStyle = '#161616'; c.lineWidth = 1
    c.strokeRect(X(ghost[i * 3]) - 2.5, Y(ghost[i * 3 + 1]) - 2.5, 5, 5)
  }
  const sx = X(S.sled.x), sy = Y(Math.min(def.len, S.sled.z))
  c.fillStyle = S.who === 1 ? '#2856a3' : '#c2410c'
  c.beginPath(); c.moveTo(sx, sy + 5); c.lineTo(sx - 4, sy - 3); c.lineTo(sx + 4, sy - 3); c.closePath(); c.fill()
  c.strokeStyle = '#161616'; c.lineWidth = 1
  c.strokeRect(0.5, 0.5, Wd - 1, H - 1)
}
