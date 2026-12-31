import { useCallback, useEffect, useRef, useState } from 'react'
import { LEVELS, dailyDef } from './levels.ts'
import { parse, clone, walk, saw, won, dark, stranded, type Dir, type State, type LevelDef } from './rules.ts'
import { Sfx } from './sfx.ts'
import { createGame, type Game } from './game.ts'
import s from './ice-harvest.module.css'

const KEY = 'ai-lab:ice-harvest:'
type Screen = 'title' | 'levels' | 'play' | 'paused' | 'end'
type Def = LevelDef & { par: number }
interface Daily { date: string; best: number; streak: number; last: string }
interface End { won: boolean; moves: number; par: number; marks: number; got: number; quota: number; best: number; daily: boolean }

function read<T>(k: string, fb: T): T { try { const r = localStorage.getItem(KEY + k); return r ? (JSON.parse(r) as T) : fb } catch { return fb } }
function write(k: string, v: unknown) { try { localStorage.setItem(KEY + k, JSON.stringify(v)) } catch { /* storage off */ } }
function today() { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date()) } catch { return new Date().toISOString().slice(0, 10) } }
const yesterday = (d: string) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10) }
const marksFor = (moves: number, par: number) => (moves <= par ? 3 : moves <= par + Math.ceil(par * 0.2) + 2 ? 2 : 1)
const dots = (n: number) => '●'.repeat(n) + '○'.repeat(3 - n)
const KEYS: Record<string, Dir> = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 }

// the title screen shows the first lake
const TITLE_DEF = LEVELS[5]

export default function IceHarvest() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const SRef = useRef<State | null>(null)
  const histRef = useRef<State[]>([])
  const defRef = useRef<Def>(LEVELS[0])
  const armedRef = useRef(false)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [isDaily, setIsDaily] = useState(false)
  const dailyRef = useRef(false)
  const [levelIx, setLevelIx] = useState(0)
  const levelRef = useRef(0)
  const [marks, setMarks] = useState<number[]>(() => LEVELS.map(() => 0))
  const [bests, setBests] = useState<number[]>(() => LEVELS.map(() => 0))
  const [daily, setDaily] = useState<Daily>({ date: '', best: 0, streak: 0, last: '' })
  const [muted, setMuted] = useState(false)
  const [armed, setArmed] = useState(false)
  const [failed3d, setFailed3d] = useState(false)
  const [, setTick] = useState(0)
  const [msg, setMsg] = useState('')
  const [end, setEnd] = useState<End | null>(null)

  const go = useCallback((sc: Screen) => { screenRef.current = sc; setScreen(sc) }, [])
  const arm = useCallback((v: boolean) => { armedRef.current = v; setArmed(v) }, [])

  // ---------- setup and the loop ----------
  useEffect(() => {
    setMarks(read('marks', LEVELS.map(() => 0)))
    setBests(read('bests', LEVELS.map(() => 0)))
    setDaily(read('daily', { date: '', best: 0, streak: 0, last: '' }))
    const m = read('muted', false)
    setMuted(m)
    const sfx = new Sfx()
    sfx.muted = m
    sfxRef.current = sfx
    const host = hostRef.current!
    let game: Game
    try { game = createGame(host) } catch { setFailed3d(true); return () => sfx.dispose() }
    gameRef.current = game
    const S = parse(TITLE_DEF)
    SRef.current = S
    game.load(S)
    let raf = 0, last = performance.now()
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      const S = SRef.current
      if (!S) return
      const def = defRef.current
      const dusk = screenRef.current === 'title' || screenRef.current === 'levels' ? 0.15
        : S.day ? Math.min(1, S.moves / S.day) : Math.min(0.8, S.moves / (def.par * 2.5))
      game.sync(S, screenRef.current === 'paused' ? 0 : dt, armedRef.current && screenRef.current === 'play', dusk)
    }
    raf = requestAnimationFrame(loop)
    const ro = new ResizeObserver(() => { game.resize(); if (SRef.current) game.load(SRef.current) })
    ro.observe(host)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); game.dispose(); gameRef.current = null; sfx.dispose() }
  }, [])

  const load = useCallback((def: Def) => {
    defRef.current = def
    const S = parse(def)
    SRef.current = S
    histRef.current = []
    gameRef.current?.load(S)
    arm(false)
    setMsg(def.note)
    setEnd(null)
  }, [arm])

  const finish = useCallback((ok: boolean) => {
    const S = SRef.current!, def = defRef.current
    const mk = ok ? marksFor(S.moves, def.par) : 0
    let best = 0
    if (dailyRef.current) {
      const d = read<Daily>('daily', { date: '', best: 0, streak: 0, last: '' })
      const t = today()
      if (d.date !== t) { d.date = t; d.best = 0 }
      if (ok) {
        if (!d.best || S.moves < d.best) d.best = S.moves
        if (d.last !== t) { d.streak = d.last === yesterday(t) ? d.streak + 1 : 1; d.last = t }
      }
      write('daily', d); setDaily(d); best = d.best
    } else if (ok) {
      const i = levelRef.current
      const ms = read('marks', LEVELS.map(() => 0)), bs = read('bests', LEVELS.map(() => 0))
      ms[i] = Math.max(ms[i] ?? 0, mk)
      if (!bs[i] || S.moves < bs[i]) bs[i] = S.moves
      write('marks', ms); write('bests', bs); setMarks(ms); setBests(bs); best = bs[i]
    }
    if (ok) sfxRef.current?.win(); else sfxRef.current?.lose()
    setEnd({ won: ok, moves: S.moves, par: def.par, marks: mk, got: S.got, quota: S.quota, best, daily: dailyRef.current })
    window.setTimeout(() => { if (screenRef.current === 'play') go('end') }, ok ? 650 : 900)
  }, [go])

  // one move from any input
  const move = useCallback((d: Dir, sawIt = false) => {
    if (screenRef.current !== 'play') return
    const S = SRef.current!
    if (won(S) || dark(S)) return
    const before = clone(S)
    const useSaw = sawIt || armedRef.current
    const evs = useSaw ? saw(S, d) : walk(S, d)
    if (useSaw) arm(false)
    const sfx = sfxRef.current
    if (S.moves !== before.moves) histRef.current.push(before)
    gameRef.current?.play(evs, S)
    for (const e of evs) {
      if (e.k === 'step') sfx?.step(e.snow)
      else if (e.k === 'saw') { sfx?.saw(); setMsg('Cut. The cake floats free where the ice was.') }
      else if (e.k === 'pole') {
        const dist = Math.abs((e.to % S.w) - (e.from % S.w)) + Math.abs(Math.floor(e.to / S.w) - Math.floor(e.from / S.w))
        sfx?.pole(dist)
        if (e.harvested) { window.setTimeout(() => sfxRef.current?.harvest(), 120 + dist * 90); setMsg(S.got >= S.quota ? 'Quota in. Walk back to the shore.' : `Cake ${S.got} of ${S.quota} is going up to the icehouse.`) }
      } else if (e.k === 'crack') { sfx?.crack(); setMsg('The grey ice broke up behind you.') }
      else if (e.k === 'bump') { sfx?.bump(); if (useSaw) setMsg('Only clear ice that touches open water can be cut.') }
    }
    const st = stranded(S)
    if (st) setMsg(st + ' Undo (Z) or restart (R).')
    setTick((t) => t + 1)
    if (won(S)) finish(true)
    else if (dark(S)) { setMsg('The sun is down.'); finish(false) }
  }, [arm, finish])

  const undo = useCallback(() => {
    if (screenRef.current !== 'play') return
    const prev = histRef.current.pop()
    if (!prev) return
    sfxRef.current?.click()
    SRef.current = prev
    gameRef.current?.load(prev)
    arm(false)
    setMsg('Took back one move.')
    setTick((t) => t + 1)
  }, [arm])

  const openLevel = useCallback((i: number) => {
    sfxRef.current?.init(); sfxRef.current?.click()
    dailyRef.current = false; setIsDaily(false)
    levelRef.current = i; setLevelIx(i)
    load(LEVELS[i]); go('play')
  }, [load, go])
  const openDaily = useCallback(() => {
    sfxRef.current?.init(); sfxRef.current?.click()
    dailyRef.current = true; setIsDaily(true)
    load(dailyDef(today())); go('play')
  }, [load, go])
  const restart = useCallback(() => { sfxRef.current?.click(); load(defRef.current); go('play') }, [load, go])
  const next = useCallback(() => { const i = levelRef.current + 1; if (i < LEVELS.length) openLevel(i); else go('levels') }, [openLevel, go])
  const toggleMute = useCallback(() => {
    setMuted((m) => { const v = !m; write('muted', v); sfxRef.current?.setMuted(v); return v })
  }, [])

  // ---------- keyboard ----------
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const sc = screenRef.current
      if (e.code === 'KeyM') { toggleMute(); return }
      if (sc === 'play') {
        if (e.code in KEYS) { e.preventDefault(); move(KEYS[e.code], e.shiftKey); return }
        if (e.code === 'Space' || e.code === 'KeyE') { e.preventDefault(); arm(!armedRef.current); sfxRef.current?.click(); return }
        if (e.code === 'KeyZ' || e.code === 'KeyU' || e.code === 'Backspace') { e.preventDefault(); undo(); return }
        if (e.code === 'KeyR') { restart(); return }
        if (e.code === 'KeyP' || e.code === 'Escape') { go('paused'); return }
      } else if (sc === 'paused') {
        if (e.code === 'KeyP' || e.code === 'Escape' || e.code === 'Space') { e.preventDefault(); go('play') }
      } else if (sc === 'end') {
        if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); if (end?.won && !end.daily) next(); else restart() }
        if (e.code === 'KeyR') restart()
      }
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [move, undo, restart, next, go, arm, toggleMute, end])

  // ---------- swipe on the lake ----------
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let sx = 0, sy = 0, on = false
    const dn = (e: PointerEvent) => { if (e.pointerType === 'mouse') return; on = true; sx = e.clientX; sy = e.clientY }
    const up = (e: PointerEvent) => {
      if (!on) return
      on = false
      const dx = e.clientX - sx, dy = e.clientY - sy
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return
      move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0))
    }
    host.addEventListener('pointerdown', dn)
    window.addEventListener('pointerup', up)
    return () => { host.removeEventListener('pointerdown', dn); window.removeEventListener('pointerup', up) }
  }, [move])

  const S = SRef.current
  const def = defRef.current
  const unlocked = (i: number) => i === 0 || marks[i - 1] > 0
  const firstOpen = Math.max(0, LEVELS.findIndex((_, i) => !marks[i] && unlocked(i)))
  const dayLeft = S && S.day ? Math.max(0, S.day - S.moves) : 0

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} aria-label="The frozen lake" />
      {failed3d && <p className={s.fail3d}>This game needs WebGL, which this browser has turned off.</p>}
      <button className={s.mute} onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>

      {screen === 'title' && (
        <div className={s.card}>
          <p className={s.kicker}>Lake ice, cut by hand</p>
          <h1 className={s.title}>Ice Harvest</h1>
          <p className={s.lede}>Saw cakes of clear ice out of the lake and pole them to the icehouse chute. Every cake you cut is ice you can no longer walk on, so leave yourself a way back to shore.</p>
          <div className={s.row}>
            <button className={s.primary} onClick={() => openLevel(firstOpen)}>{marks.some((m) => m) ? `Continue: lake ${firstOpen + 1}` : 'Start the first lake'}</button>
            <button onClick={() => { sfxRef.current?.init(); sfxRef.current?.click(); go('levels') }}>All lakes</button>
            <button onClick={openDaily}>Daily lake</button>
          </div>
          <p className={s.small}>Arrows or WASD walk and pole. Space raises the saw, then a direction cuts. Z undoes. On a phone, swipe or use the pad.</p>
          {daily.best > 0 && daily.date === today() && <p className={s.small}>Today's daily: {daily.best} moves. Streak {daily.streak}.</p>}
        </div>
      )}

      {screen === 'levels' && (
        <div className={s.card}>
          <h2 className={s.h2}>The lakes</h2>
          <ol className={s.ledger}>
            {LEVELS.map((L, i) => (
              <li key={L.name}>
                <button disabled={!unlocked(i)} onClick={() => openLevel(i)}>
                  <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
                  <span className={s.lname}>{L.name}{L.twist && <em>New: {L.twist.toLowerCase()}</em>}</span>
                  <span className={s.lmarks} aria-label={`${marks[i]} of 3 marks`}>{dots(marks[i])}</span>
                  <span className={s.lbest}>{bests[i] ? `${bests[i]} / par ${L.par}` : `par ${L.par}`}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className={s.row}>
            <button className={s.primary} onClick={openDaily}>Daily lake</button>
            <button onClick={() => go('title')}>Back</button>
          </div>
          <p className={s.small}>Three marks for par, two for close to it. Each lake opens when you finish the one before.</p>
        </div>
      )}

      {(screen === 'play' || screen === 'paused' || screen === 'end') && S && (
        <>
          <div className={s.hud}>
            <div>
              <p className={s.hudName}>{isDaily ? 'Daily lake' : `${levelIx + 1}. ${def.name}`}</p>
              <p className={s.hudStat}>
                Cakes <b>{S.got}/{S.quota}</b> · Moves <b>{S.moves}</b> · Par {def.par}
                {S.day > 0 && <> · Light left <b data-low={dayLeft <= 6 ? '1' : '0'}>{dayLeft}</b></>}
              </p>
            </div>
            <div className={s.hudBtns}>
              <button onClick={undo} disabled={!histRef.current.length}>Undo</button>
              <button onClick={restart}>Restart</button>
              <button onClick={() => go(screen === 'paused' ? 'play' : 'paused')}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
            </div>
          </div>
          {S.day > 0 && <div className={s.daybar} aria-hidden="true"><span style={{ width: `${(dayLeft / S.day) * 100}%` }} /></div>}
          <p className={s.msg} role="status">{msg}</p>
          <div className={s.pad}>
            <button className={s.sawBtn} data-on={armed ? '1' : '0'} aria-pressed={armed} onClick={() => { arm(!armedRef.current); sfxRef.current?.click() }}>{armed ? 'Saw up' : 'Saw'}</button>
            <div className={s.dpad}>
              <button aria-label="Up" className={s.up} onClick={() => move(0)}>▲</button>
              <button aria-label="Left" className={s.left} onClick={() => move(3)}>◀</button>
              <button aria-label="Right" className={s.right} onClick={() => move(1)}>▶</button>
              <button aria-label="Down" className={s.down} onClick={() => move(2)}>▼</button>
            </div>
          </div>
        </>
      )}

      {screen === 'paused' && (
        <div className={s.card}>
          <h2 className={s.h2}>Paused</h2>
          <div className={s.row}>
            <button className={s.primary} onClick={() => go('play')}>Resume</button>
            <button onClick={restart}>Restart lake</button>
            <button onClick={() => go('levels')}>All lakes</button>
          </div>
        </div>
      )}

      {screen === 'end' && end && (
        <div className={s.card}>
          <p className={s.kicker}>{end.won ? 'Shift done' : 'Shift lost'}</p>
          <h2 className={s.title2}>{end.won ? `${end.quota} ${end.quota === 1 ? 'cake' : 'cakes'} in` : 'Sundown'}</h2>
          {end.won ? (
            <p className={s.lede}>{end.moves} moves against a par of {end.par}. <span className={s.bigmarks}>{dots(end.marks)}</span>{end.best ? ` Best ${end.best}.` : ''}</p>
          ) : (
            <p className={s.lede}>The light went with {end.got} of {end.quota} cakes in. Try a shorter route.</p>
          )}
          {end.daily && end.won && <p className={s.small}>Daily streak: {daily.streak}. A new lake comes tomorrow.</p>}
          <div className={s.row}>
            {end.won && !end.daily && levelIx + 1 < LEVELS.length && <button className={s.primary} onClick={next}>Next lake</button>}
            <button className={end.won && !end.daily ? '' : s.primary} onClick={restart}>Try again</button>
            <button onClick={() => go('levels')}>All lakes</button>
          </div>
        </div>
      )}
    </div>
  )
}
