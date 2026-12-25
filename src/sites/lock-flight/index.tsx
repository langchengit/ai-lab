import { Fragment, useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { LEVELS } from './levels'
import { start, step, work, plan, toggleSide, togglePump, stamps as stampsFor, dailyDef, DT, type LevelDef, type State, type Ev } from './rules'
import { makeBot, decide, type Bot } from './bot'
import { Sfx } from './sfx'
import { createGame, type Game } from './game'
import s from './lock-flight.module.css'

const KEY = 'ai-lab:lock-flight:'
type Screen = 'title' | 'levels' | 'brief' | 'play' | 'paused' | 'end'
type Mode = 'level' | 'daily'
interface DailyBest { date: string; today: number; best: number; streak: number; last: string }
interface Res { won: boolean; why: string; stamps: number; time: number; faults: number; water: number; through: number; newBest: boolean }
interface LockHud { label: string; state: string; can: boolean; busy: boolean; side: boolean; useSide: boolean; sideVol: number; high: boolean }
interface Hud { clock: string; through: number; total: number; faults: number; reservoir: string; pumpOn: boolean; pounds: { f: number; aground: boolean; name: string }[]; locks: LockHud[] }

function read<T>(k: string, fallback: T): T {
  try { const raw = localStorage.getItem(KEY + k); return raw ? (JSON.parse(raw) as T) : fallback } catch { return fallback }
}
function write(k: string, v: unknown) { try { localStorage.setItem(KEY + k, JSON.stringify(v)) } catch { /* storage off */ } }
function today() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date()) } catch { return new Date().toISOString().slice(0, 10) }
}
const yesterday = (d: string) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10) }
const stampText = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)
const clockOf = (t: number, dusk: number) => { const m = Math.round(8 * 60 + (dusk > 1e8 ? t : (t / dusk) * 10 * 60)); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }

// The level list shows where each twist first appears.
const TWISTS = LEVELS.map((l) => l.twist ?? '')

export default function LockFlight() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [mode, setMode] = useState<Mode>('level')
  const modeRef = useRef<Mode>('level')
  const [levelIx, setLevelIx] = useState(0)
  const defRef = useRef<LevelDef>(LEVELS[0])
  const SRef = useRef<State | null>(null)
  const demoRef = useRef<{ def: LevelDef; S: State; B: Bot } | null>(null)
  const [hud, setHud] = useState<Hud | null>(null)
  const [stamps, setStamps] = useState<number[]>(LEVELS.map(() => 0))
  const [daily, setDaily] = useState<DailyBest>({ date: '', today: -1, best: -1, streak: 0, last: '' })
  const [muted, setMuted] = useState(false)
  const [failed3d, setFailed3d] = useState(false)
  const [res, setRes] = useState<Res | null>(null)
  const [flash, setFlash] = useState('')
  const flashT = useRef(0)

  const go = useCallback((sc: Screen) => { screenRef.current = sc; setScreen(sc) }, [])
  const say = useCallback((t: string) => { setFlash(t); window.clearTimeout(flashT.current); flashT.current = window.setTimeout(() => setFlash(''), 2200) }, [])

  const load = useCallback((def: LevelDef, seed?: number) => {
    defRef.current = def
    const S = start(def, seed ?? def.seed + Math.floor(Math.random() * 1e6))
    SRef.current = S
    demoRef.current = null
    gameRef.current?.build(def, S)
    setRes(null)
  }, [])

  const startDemo = useCallback(() => {
    const def = LEVELS[2]
    const S = start(def, 99)
    let k = 7
    demoRef.current = { def, S, B: makeBot({ react: 1.1, slip: 0, pair: true }, () => { k = (k * 16807) % 2147483647; return k / 2147483647 }) }
    gameRef.current?.build(def, S)
  }, [])

  const openLevel = useCallback((i: number) => {
    sfxRef.current?.init()
    modeRef.current = 'level'; setMode('level')
    setLevelIx(i)
    load(LEVELS[i])
    go('brief')
  }, [load, go])

  const openDaily = useCallback(() => {
    sfxRef.current?.init()
    modeRef.current = 'daily'; setMode('daily')
    const d = today()
    load(dailyDef(Number(d.replace(/-/g, ''))), Number(d.replace(/-/g, '')))
    go('brief')
  }, [load, go])

  const doWork = useCallback((i: number, turn = false) => {
    const S = SRef.current
    if (!S || screenRef.current !== 'play') return
    sfxRef.current?.init()
    if (work(defRef.current, S, i, turn)) sfxRef.current?.paddle()
  }, [])

  // ---- finish a level or the daily ----
  const finish = useCallback(() => {
    const S = SRef.current!
    const def = defRef.current
    if (modeRef.current === 'level') {
      const st = stampsFor(def, S)
      setStamps((prev) => { const n = [...prev]; n[levelIx] = Math.max(n[levelIx], st); write('stamps', n); return n })
      setRes({ won: S.phase === 'won', why: S.why, stamps: st, time: S.t, faults: S.faults, water: S.drawn + S.pumped * 0.5, through: S.through, newBest: false })
    } else {
      const d = today()
      setDaily((prev) => {
        const fresh = prev.date !== d
        const todayBest = fresh ? S.through : Math.max(prev.today, S.through)
        const streak = prev.last === d ? prev.streak : prev.last === yesterday(d) ? prev.streak + 1 : 1
        const n: DailyBest = { date: d, today: todayBest, best: Math.max(prev.best, S.through), streak, last: d }
        write('daily', n)
        setRes({ won: false, why: S.why, stamps: 0, time: S.t, faults: S.faults, water: S.drawn, through: S.through, newBest: S.through > prev.best })
        return n
      })
    }
    sfxRef.current?.silence()
    go('end')
  }, [go, levelIx])
  const finishRef = useRef(finish)
  useEffect(() => { finishRef.current = finish }, [finish])

  // ---- setup ----
  useEffect(() => {
    setStamps(() => { const v = read<number[]>('stamps', []); return LEVELS.map((_, i) => v[i] ?? 0) })
    setDaily(read<DailyBest>('daily', { date: '', today: -1, best: -1, streak: 0, last: '' }))
    const m = read<boolean>('muted', false)
    setMuted(m)
    const sfx = new Sfx(); sfx.muted = m; sfxRef.current = sfx
    const host = hostRef.current!
    let game: Game
    try { game = createGame(host) } catch { setFailed3d(true); return () => sfx.dispose() }
    gameRef.current = game
    startDemo()
    let raf = 0, last = performance.now(), acc = 0, hudT = 0
    const evs: Ev[] = []
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      const sc = screenRef.current
      const demo = demoRef.current
      const S = demo ? demo.S : SRef.current
      const def = demo ? demo.def : defRef.current
      if (!S) return
      evs.length = 0
      if (demo || sc === 'play') {
        acc += dt
        while (acc >= DT) {
          if (demo) decide(def, S, demo.B, DT)
          step(def, S, DT)
          evs.push(...S.events); S.events.length = 0
          acc -= DT
        }
        if (demo && S.phase !== 'play') { startDemo(); return }
      } else acc = 0
      if (!demo && sc === 'play') {
        const sfx = sfxRef.current!
        for (const e of evs) {
          if (e.k === 'gate') sfx.gate()
          else if (e.k === 'done') sfx.done()
          else if (e.k === 'complain') { sfx.horn(); say('A boat has waited too long. That is a fault.') }
          else if (e.k === 'flood') { sfx.splash(); say(`Pound ${e.pound} has flooded the towpath. That is a fault.`) }
          else if (e.k === 'aground') { sfx.thud(); say(e.pound === S.locks.length ? 'The summit is aground.' : `Pound ${e.pound} is aground. Run water down to it.`) }
          else if (e.k === 'refuse') { sfx.thud(); say(e.why) }
        }
        sfx.run(S.locks.filter((l) => l.phase === 'sluice').length, S.boats.filter((b) => b.state === 'travel' || (b.state === 'lock' && b.lock >= 0 && S.locks[b.lock].phase !== 'sluice')).length)
        if (S.phase !== 'play') finishRef.current()
      }
      game.frame(S, sc === 'play' || demo ? dt : 0, evs)
      hudT -= dt
      if (!demo && hudT <= 0 && (sc === 'play' || sc === 'paused' || sc === 'brief')) {
        hudT = 0.1
        const N = S.locks.length
        setHud({
          clock: clockOf(S.t, def.dusk), through: S.through, total: S.boats.length, faults: S.faults,
          reservoir: def.summit.reservoir > 1e8 ? '' : S.reservoir.toFixed(1), pumpOn: S.pumpOn,
          pounds: S.pounds.map((P, p) => ({ f: p === 0 ? 0.5 : Math.max(-0.3, Math.min(1, P.vol / P.cap)), aground: P.aground, name: p === 0 ? 'River' : p === N ? 'Summit' : `Pound ${p}` })),
          locks: S.locks.map((L, i) => {
            const pl = plan(S, i)
            const label = pl.kind === 'busy' ? (L.phase === 'sluice' ? (L.high ? 'Emptying' : 'Filling') : L.phase === 'enter' ? 'Boats in' : 'Boats out') : pl.kind === 'boat' ? `${pl.fill ? 'Take up' : 'Take down'} ${pl.n}` : pl.fill ? 'Fill empty' : 'Empty'
            return { label, state: L.high ? 'Full' : 'Empty', can: pl.kind !== 'busy', busy: pl.kind === 'busy', side: L.side, useSide: L.useSide, sideVol: L.sideVol, high: L.high }
          }),
        })
      }
    }
    raf = requestAnimationFrame(loop)

    const onKey = (e: KeyboardEvent) => {
      const sc = screenRef.current
      if (e.key === 'm' || e.key === 'M') { setMuted((v) => { const n = !v; sfxRef.current?.setMuted(n); write('muted', n); return n }); return }
      if (sc === 'play') {
        const d = e.code.startsWith('Digit') ? Number(e.code.slice(5)) : NaN
        const S = SRef.current
        if (S && d >= 1 && d <= S.locks.length) { e.preventDefault(); if (work(defRef.current, S, d - 1, e.shiftKey)) sfxRef.current?.paddle(); return }
        if (e.key === 'p' || e.key === 'P') { if (S) togglePump(defRef.current, S); return }
        if (e.key === 'Escape' || e.key === ' ') { e.preventDefault(); go('paused'); sfxRef.current?.silence(); return }
      } else if (sc === 'paused' && (e.key === 'Escape' || e.key === ' ')) { e.preventDefault(); go('play') }
    }
    window.addEventListener('keydown', onKey)
    const onBlur = () => { if (screenRef.current === 'play') { go('paused'); sfxRef.current?.silence() } }
    window.addEventListener('blur', onBlur)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', onBlur)
      window.clearTimeout(flashT.current)
      game.dispose(); gameRef.current = null
      sfx.dispose()
    }
  }, [go, say, startDemo])

  const onStageClick = (e: RPointerEvent) => {
    if (screenRef.current !== 'play') return
    const i = gameRef.current?.pick(e.clientX, e.clientY) ?? -1
    if (i >= 0) doWork(i)
  }
  const toggleMute = () => setMuted((v) => { const n = !v; sfxRef.current?.setMuted(n); write('muted', n); return n })
  const def = defRef.current
  const unlocked = (i: number) => i === 0 || stamps[i - 1] > 0
  const N = def.locks.length

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} onPointerDown={onStageClick} aria-label="The lock flight in 3D" />
      {failed3d && <p className={s.no3d}>This game needs WebGL, which this browser has turned off.</p>}

      {(screen === 'play' || screen === 'paused') && hud && (
        <div className={s.hud}>
          <div className={s.ticket}>
            <div className={s.cell}><p className={s.k}>{mode === 'daily' ? 'Daily flight' : `Level ${levelIx + 1}`}</p><p className={s.v}>{mode === 'daily' ? today() : def.name}</p></div>
            <div className={s.cell}><p className={s.k}>Clock</p><p className={s.v}>{hud.clock}{mode === 'level' && <span className={s.dim}> / 18:00</span>}</p></div>
            <div className={s.cell}><p className={s.k}>Through</p><p className={s.v}>{hud.through}{mode === 'level' && <span className={s.dim}>/{hud.total}</span>}</p></div>
            <div className={s.cell}><p className={s.k}>Faults</p><p className={s.v} data-bad={hud.faults > 0 ? '1' : '0'}>{hud.faults}<span className={s.dim}>/{mode === 'daily' ? 3 : def.faults + 1}</span></p></div>
            {hud.reservoir && <div className={s.cell}><p className={s.k}>Reservoir</p><p className={s.v}>{hud.reservoir}</p></div>}
          </div>
          <div className={s.btns}>
            {def.pump ? <button type="button" onClick={() => SRef.current && togglePump(def, SRef.current)} aria-pressed={hud.pumpOn}>Pump {hud.pumpOn ? 'on' : 'off'}<kbd>P</kbd></button> : null}
            <button type="button" onClick={() => { go('paused'); sfxRef.current?.silence() }}>Pause<kbd>Esc</kbd></button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}<kbd>M</kbd></button>
          </div>
          {flash && <p className={s.flash} role="status">{flash}</p>}
          <div className={s.board} style={{ gridTemplateColumns: `repeat(${N}, 14px minmax(0, 1fr)) 14px` }}>
            {hud.locks.map((L, i) => (
              <Fragment key={i}>
                <Gauge p={hud.pounds[i]} />
                <div className={s.lock} data-busy={L.busy ? '1' : '0'}>
                  <p className={s.lockHead}><span>Lock {i + 1}</span><span className={s.dim}>{L.state}</span></p>
                  <button type="button" className={s.work} disabled={!L.can} onClick={() => doWork(i)}>{L.label}<kbd>{i + 1}</kbd></button>
                  <div className={s.minor}>
                    <button type="button" disabled={!L.can} onClick={() => doWork(i, true)} title={`Turn lock ${i + 1} empty (Shift + ${i + 1})`}>Turn</button>
                    {L.side && <button type="button" aria-pressed={L.useSide} disabled={!L.can} onClick={() => SRef.current && toggleSide(SRef.current, i)} title="Side pond lever">Pond {L.useSide ? 'on' : 'off'}</button>}
                  </div>
                </div>
              </Fragment>
            ))}
            <Gauge p={hud.pounds[N]} />
          </div>
        </div>
      )}

      {screen === 'title' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>A canal game</p>
            <h1 className={s.title}>Lock Flight</h1>
            <p className={s.how}>Work a flight of locks so every boat gets up or down the hill before dusk.</p>
            <p className={s.how}>Water is the budget. Each boat you lift drains the pound above it, and each one you lower fills the pound below.</p>
            <div className={s.actions}>
              <button type="button" onClick={() => openLevel(Math.max(0, stamps.findIndex((v) => v === 0) === -1 ? 0 : stamps.findIndex((v) => v === 0)))}>Play</button>
              <button type="button" onClick={() => go('levels')}>Levels</button>
              <button type="button" onClick={openDaily}>Daily flight</button>
              <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
            </div>
            <p className={s.small}>Keys: 1 to 6 work a lock, Shift + number turns it empty, P pump, Esc pause, M mute. On a phone, use the board at the bottom.{daily.best >= 0 ? ` Daily best: ${daily.best} boats, streak ${daily.streak}.` : ''}</p>
          </div>
        </div>
      )}

      {screen === 'levels' && (
        <div className={s.overlay}>
          <div className={`${s.sheet} ${s.wide}`}>
            <div className={s.listHead}><h2 className={s.h2}>Levels</h2><button type="button" onClick={() => go('title')}>Back</button></div>
            <table className={s.table}>
              <thead><tr><th>No.</th><th>Flight</th><th>New here</th><th>Stamps</th></tr></thead>
              <tbody>
                {LEVELS.map((l, i) => (
                  <tr key={l.name}>
                    <td>{i + 1}</td>
                    <td><button type="button" className={s.rowBtn} disabled={!unlocked(i)} onClick={() => openLevel(i)}>{l.name}<span className={s.dim}> · {l.locks.length} locks</span></button></td>
                    <td className={s.twist}>{TWISTS[i]}</td>
                    <td className={s.stamps} aria-label={`${stamps[i]} of 3 stamps`}>{stampText(stamps[i])}</td>
                  </tr>
                ))}
                <tr>
                  <td>D</td>
                  <td><button type="button" className={s.rowBtn} onClick={openDaily}>Daily flight<span className={s.dim}> · endless</span></button></td>
                  <td className={s.twist}>Same for everyone</td>
                  <td className={s.stamps}>{daily.date === today() && daily.today >= 0 ? `${daily.today} today` : daily.best >= 0 ? `best ${daily.best}` : ''}</td>
                </tr>
              </tbody>
            </table>
            <p className={s.small}>Stamps: get every boat through; no faults; use no more reservoir water than the par. Each level opens when you clear the one before.</p>
          </div>
        </div>
      )}

      {screen === 'brief' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>{mode === 'daily' ? `Daily flight · ${today()}` : `Level ${levelIx + 1} of ${LEVELS.length}${def.twist ? ` · new: ${def.twist}` : ''}`}</p>
            <h2 className={s.h2}>{def.name}</h2>
            <p className={s.how}>{def.teach}</p>
            {mode === 'level'
              ? <p className={s.goal}>{def.boats.length} boats, {N} locks. Through by 18:00 with no more than {def.faults} faults. Par: {def.par} lockfuls from the reservoir.</p>
              : <p className={s.goal}>{N} locks. Score one point for every boat through.{daily.date === today() && daily.today >= 0 ? ` Your best today: ${daily.today}.` : ''}</p>}
            <p className={s.small}>Faults: a boat that waits too long at one lock, or a pound that floods its towpath.</p>
            <div className={s.actions}>
              <button type="button" onClick={() => { sfxRef.current?.init(); go('play') }}>Start</button>
              <button type="button" onClick={() => { startDemo(); go(mode === 'daily' ? 'title' : 'levels') }}>Back</button>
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
              <button type="button" onClick={() => { if (mode === 'daily') openDaily(); else openLevel(levelIx) }}>Restart</button>
              <button type="button" onClick={() => { startDemo(); go('levels') }}>Levels</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'end' && res && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>{mode === 'daily' ? 'Daily flight' : `Level ${levelIx + 1}`}</p>
            <h2 className={s.h2}>{mode === 'daily' ? `${res.through} boats through` : res.won ? 'Flight cleared' : 'Flight closed'}</h2>
            <p className={s.how}>{res.why}</p>
            <table className={s.board2}>
              <tbody>
                <tr><th>Clock</th><td>{clockOf(res.time, def.dusk)}</td></tr>
                <tr><th>Boats through</th><td>{res.through}</td></tr>
                <tr><th>Faults</th><td>{res.faults}</td></tr>
                <tr><th>Reservoir water</th><td>{res.water.toFixed(1)}{mode === 'level' ? ` (par ${def.par})` : ''}</td></tr>
                {mode === 'level' && <tr><th>Stamps</th><td className={s.stamps}>{stampText(res.stamps)}</td></tr>}
                {mode === 'daily' && <tr><th>Best</th><td>{daily.best}{res.newBest ? ' (new)' : ''}, streak {daily.streak}</td></tr>}
              </tbody>
            </table>
            <div className={s.actions}>
              {mode === 'level' && res.won && levelIx < LEVELS.length - 1 && <button type="button" onClick={() => openLevel(levelIx + 1)}>Next level</button>}
              <button type="button" onClick={() => { if (mode === 'daily') openDaily(); else openLevel(levelIx) }}>Try again</button>
              <button type="button" onClick={() => { startDemo(); go('levels') }}>Levels</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Gauge({ p }: { p: { f: number; aground: boolean; name: string } }) {
  const pct = Math.max(0, Math.min(1, (p.f + 0.3) / 1.3))
  return (
    <div className={s.gauge} title={p.name} aria-label={`${p.name}: ${p.name === 'River' ? 'river level' : `${Math.round(p.f * 100)}% full`}`} data-aground={p.aground ? '1' : '0'}>
      <span className={s.fill} style={{ height: `${pct * 100}%` }} />
      <span className={s.zero} />
    </div>
  )
}
