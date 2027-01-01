import { useCallback, useEffect, useRef, useState } from 'react'
import { LEVELS, dailyDef } from './levels.ts'
import { create, step, grade, canLeave, leave, timeLeft, SNOW, WET, ICE, RUT, type Input, type LevelDef, type State, type Ev, type Grade } from './rules.ts'
import { Bot } from './bot.ts'
import { Sfx } from './sfx.ts'
import { createGame, type Game, type Ghost } from './game.ts'
import s from './between-periods.module.css'

const KEY = 'ai-lab:between-periods:'
type Screen = 'title' | 'levels' | 'play' | 'paused' | 'end'
interface Daily { date: string; best: number; streak: number; last: string }
interface End { g: Grade; horn: boolean; best: number; daily: boolean; name: string; pass: number; time: number }

function read<T>(k: string, fb: T): T { try { const r = localStorage.getItem(KEY + k); return r ? (JSON.parse(r) as T) : fb } catch { return fb } }
function write(k: string, v: unknown) { try { localStorage.setItem(KEY + k, JSON.stringify(v)) } catch { /* storage off */ } }
function today() { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date()) } catch { return new Date().toISOString().slice(0, 10) } }
const yesterday = (d: string) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10) }
const dots = (n: number) => '●'.repeat(n) + '○'.repeat(3 - n)
// the intermission clock on the scoreboard reads 15:00 down to 0:00 whatever the real length
const board = (S: State) => { const sec = Math.ceil((timeLeft(S) / S.def.clock) * 900); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` }
const DT = 1 / 60

export default function BetweenPeriods() {
  const hostRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const SRef = useRef<State | null>(null)
  const botRef = useRef<Bot | null>(null)
  const defRef = useRef<LevelDef>(LEVELS[0])
  const keys = useRef({ up: false, down: false, left: false, right: false })
  const touch = useRef({ up: false, down: false, left: false, right: false })
  const waterRef = useRef(true)
  const ghostRef = useRef<Ghost | null>(null)
  const recRef = useRef<Ghost>({ x: [], y: [], th: [] })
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
  const [view, setViewS] = useState<'chase' | 'over'>('chase')
  const [water, setWater] = useState(true)
  const [failed3d, setFailed3d] = useState(false)
  const [, setTick] = useState(0)
  const [msg, setMsg] = useState('')
  const [end, setEnd] = useState<End | null>(null)

  const demoRef = useRef<() => void>(() => {})
  const go = useCallback((sc: Screen) => {
    const was = screenRef.current
    screenRef.current = sc; setScreen(sc)
    if ((sc === 'title' || sc === 'levels') && was !== 'title' && was !== 'levels') demoRef.current()
  }, [])

  const drawMap = useCallback(() => {
    const cv = mapRef.current, S = SRef.current
    if (!cv || !S) return
    if (cv.width !== S.W || cv.height !== S.H) { cv.width = S.W; cv.height = S.H }
    const c = cv.getContext('2d')
    if (!c) return
    const img = c.createImageData(S.W, S.H), d = img.data
    for (let gy = 0; gy < S.H; gy++) for (let gx = 0; gx < S.W; gx++) {
      const i = gx + gy * S.W, o = (gx + (S.H - 1 - gy) * S.W) * 4, st = S.cell[i]
      let r = 0, g = 0, b = 0, a = 0
      if (st === SNOW) { r = 196; g = 190; b = 178; a = 255 }
      else if (st === WET) { r = 40; g = 86; b = 163; a = 255 }
      else if (st === ICE) { if (S.coats[i] < S.need[i]) { r = 150; g = 170; b = 200 } else { r = 250; g = 250; b = 246 } a = 255 }
      else if (st === RUT) { r = 179; g = 38; b = 30; a = 255 }
      d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = a
    }
    c.putImageData(img, 0, 0)
    c.fillStyle = '#161616'
    const mx = S.x + S.W / 2, my = S.H - (S.y + S.H / 2)
    c.fillRect(mx - 2.5, my - 2.5, 5, 5)
  }, [])

  // ---------- setup and the loop ----------
  useEffect(() => {
    setMarks(read('marks', LEVELS.map(() => 0)))
    setBests(read('bests', LEVELS.map(() => 0)))
    setDaily(read('daily', { date: '', best: 0, streak: 0, last: '' }))
    const m = read('muted', false)
    setMuted(m)
    const v = read<'chase' | 'over'>('view', window.innerWidth < 600 ? 'over' : 'chase')
    setViewS(v)
    const sfx = new Sfx()
    sfx.muted = m
    sfxRef.current = sfx
    const host = hostRef.current!
    let game: Game
    try { game = createGame(host) } catch { setFailed3d(true); return () => sfx.dispose() }
    gameRef.current = game
    const demo = () => {
      const S = create(LEVELS[1])
      SRef.current = S
      botRef.current = new Bot(S, { order: 'in', step: 6.2 })
      game.setView('over')
      game.load(S, null)
    }
    demoRef.current = demo
    demo()
    let raf = 0, last = performance.now(), acc = 0, frame = 0, lastSec = -1
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      const S = SRef.current
      if (!S) return
      const sc = screenRef.current
      frame++
      if (sc === 'title' || sc === 'levels') {
        // the demo: the bot does a sheet behind the menu
        acc += dt
        while (acc >= DT) { acc -= DT; step(S, botRef.current!.input(), DT) }
        if (S.over || botRef.current!.mode === 'done') demo()
        game.sync(S, dt, false, 0)
        sfx.drive(0, false, false, 0)
        return
      }
      if (sc === 'play' && !S.over) {
        acc += dt
        const k = keys.current, t = touch.current
        const inp: Input = {
          throttle: (k.up || t.up ? 1 : 0) - (k.down || t.down ? 1 : 0),
          steer: (k.left || t.left ? 1 : 0) - (k.right || t.right ? 1 : 0),
          water: waterRef.current,
        }
        const evs: Ev[] = []
        while (acc >= DT && !S.over) {
          acc -= DT
          step(S, inp, DT, evs)
          const rec = recRef.current
          if (S.t * 10 >= rec.x.length) { rec.x.push(+S.x.toFixed(2)); rec.y.push(+S.y.toFixed(2)); rec.th.push(+S.th.toFixed(3)) }
        }
        game.play(evs, S)
        for (const e of evs) {
          if (e.k === 'bump') { sfx.bump(e.power); setMsg('Into the boards. Ease off in the corners.') }
          else if (e.k === 'rut') { sfx.rut(); setMsg('A tyre went through wet water. That leaves a rut.') }
          else if (e.k === 'dry') { sfx.dry(); setMsg('The tank is dry. Go back to the gate and stop to fill it.') }
          else if (e.k === 'refill') { sfx.refill(); setMsg('Filling the tank.') }
          else if (e.k === 'full') { sfx.full(); setMsg('Tank full.') }
          else if (e.k === 'gate') setMsg('Stopped at the gate. Press E to leave the ice, or drive on.')
          else if (e.k === 'horn') sfx.horn()
        }
        const sec = Math.ceil(timeLeft(S))
        if (sec !== lastSec) { lastSec = sec; if (sec <= 10 && sec > 0) sfx.tick() }
        sfx.drive(S.v, S.water && S.tankLeft > 0 && Math.abs(S.v) > 0.6, true, 0.4 + 0.6 * (1 - timeLeft(S) / S.def.clock))
        if (S.over) finish()
      } else {
        acc = 0
        sfx.drive(0, false, false, 0)
      }
      game.sync(S, sc === 'paused' ? 0 : dt, true, S.t)
      if (frame % 6 === 0) { drawMap(); setTick((x) => x + 1) }
    }
    raf = requestAnimationFrame(loop)
    const ro = new ResizeObserver(() => game.resize())
    ro.observe(host)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); game.dispose(); gameRef.current = null; sfx.dispose() }
  }, [])

  const finishRef = useRef<() => void>(() => {})
  function finish() { finishRef.current() }
  finishRef.current = () => {
    const S = SRef.current!, def = defRef.current
    const g = grade(S)
    let best = 0
    if (dailyRef.current) {
      const d = read<Daily>('daily', { date: '', best: 0, streak: 0, last: '' })
      const t = today()
      if (d.date !== t) { d.date = t; d.best = 0 }
      if (g.pass) {
        if (g.pct > d.best) { d.best = +g.pct.toFixed(1); write('ghost-daily', { date: t, run: recRef.current }) }
        if (d.last !== t) { d.streak = d.last === yesterday(t) ? d.streak + 1 : 1; d.last = t }
      }
      write('daily', d); setDaily(d); best = d.best
    } else {
      const i = levelRef.current
      const ms = read('marks', LEVELS.map(() => 0)), bs = read('bests', LEVELS.map(() => 0))
      if (g.pass) {
        ms[i] = Math.max(ms[i] ?? 0, g.marks)
        if (g.pct > (bs[i] ?? 0)) { bs[i] = +g.pct.toFixed(1); write('ghost-' + i, recRef.current) }
        write('marks', ms); write('bests', bs); setMarks(ms); setBests(bs)
      }
      best = bs[i] ?? 0
    }
    if (g.pass) sfxRef.current?.win(); else sfxRef.current?.lose()
    setEnd({ g, horn: S.lateHorn, best, daily: dailyRef.current, name: def.name, pass: def.pass, time: S.t })
    window.setTimeout(() => { if (screenRef.current === 'play') go('end') }, S.lateHorn ? 1400 : 500)
  }

  const load = useCallback((def: LevelDef, gh: Ghost | null) => {
    defRef.current = def
    const S = create(def)
    SRef.current = S
    recRef.current = { x: [], y: [], th: [] }
    ghostRef.current = gh
    waterRef.current = true; setWater(true)
    gameRef.current?.setView(read<'chase' | 'over'>('view', window.innerWidth < 600 ? 'over' : 'chase'))
    gameRef.current?.load(S, gh)
    setMsg(def.note)
    setEnd(null)
  }, [])

  const openLevel = useCallback((i: number) => {
    sfxRef.current?.init(); sfxRef.current?.click()
    dailyRef.current = false; setIsDaily(false)
    levelRef.current = i; setLevelIx(i)
    load(LEVELS[i], read<Ghost | null>('ghost-' + i, null)); go('play')
  }, [load, go])
  const openDaily = useCallback(() => {
    sfxRef.current?.init(); sfxRef.current?.click()
    dailyRef.current = true; setIsDaily(true)
    const t = today()
    const gd = read<{ date: string; run: Ghost } | null>('ghost-daily', null)
    load(dailyDef(t), gd && gd.date === t ? gd.run : null); go('play')
  }, [load, go])
  const restart = useCallback(() => {
    sfxRef.current?.click()
    if (dailyRef.current) openDaily(); else openLevel(levelRef.current)
  }, [openDaily, openLevel])
  const next = useCallback(() => { const i = levelRef.current + 1; if (i < LEVELS.length) openLevel(i); else go('levels') }, [openLevel, go])
  const toggleMute = useCallback(() => {
    setMuted((m) => { const v = !m; write('muted', v); sfxRef.current?.setMuted(v); return v })
  }, [])
  const toggleWater = useCallback(() => { waterRef.current = !waterRef.current; setWater(waterRef.current); sfxRef.current?.click() }, [])
  const toggleView = useCallback(() => {
    setViewS((v) => { const n = v === 'chase' ? 'over' : 'chase'; write('view', n); gameRef.current?.setView(n); return n })
  }, [])
  const tryLeave = useCallback(() => {
    const S = SRef.current
    if (!S || screenRef.current !== 'play') return
    if (canLeave(S)) { leave(S); sfxRef.current?.click() }
  }, [])
  const pause = useCallback(() => { if (screenRef.current === 'play') go('paused'); else if (screenRef.current === 'paused') go('play') }, [go])

  // ---------- keyboard ----------
  useEffect(() => {
    const map: Record<string, keyof typeof keys.current> = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' }
    const down = (e: KeyboardEvent) => {
      const sc = screenRef.current
      if (e.code in map) { keys.current[map[e.code]] = true; if (sc === 'play') e.preventDefault(); return }
      if (e.code === 'KeyM') { toggleMute(); return }
      if (e.code === 'KeyV') { toggleView(); return }
      if (sc === 'play') {
        if (e.code === 'Space') { e.preventDefault(); toggleWater(); return }
        if (e.code === 'KeyE' || e.code === 'Enter') { e.preventDefault(); tryLeave(); return }
        if (e.code === 'KeyR') { restart(); return }
        if (e.code === 'KeyP' || e.code === 'Escape') { pause(); return }
      } else if (sc === 'paused') {
        if (e.code === 'KeyP' || e.code === 'Escape' || e.code === 'Space') { e.preventDefault(); go('play') }
      } else if (sc === 'end') {
        if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); if (end?.g.pass && !end.daily) next(); else restart() }
        if (e.code === 'KeyR') restart()
      }
    }
    const up = (e: KeyboardEvent) => { if (e.code in map) keys.current[map[e.code]] = false }
    const blur = () => { keys.current = { up: false, down: false, left: false, right: false } }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur) }
  }, [restart, next, go, toggleMute, toggleView, toggleWater, tryLeave, pause, end])

  const hold = (k: keyof typeof touch.current) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); touch.current[k] = true },
    onPointerUp: () => { touch.current[k] = false },
    onPointerCancel: () => { touch.current[k] = false },
    onLostPointerCapture: () => { touch.current[k] = false },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  })

  const S = SRef.current
  const def = defRef.current
  const live = screen === 'play' || screen === 'paused' || screen === 'end'
  const g = live && S ? grade(S) : null
  const unlocked = (i: number) => i === 0 || marks[i - 1] > 0
  const firstOpen = Math.max(0, LEVELS.findIndex((_, i) => !marks[i] && unlocked(i)))
  const atGate = live && S ? canLeave(S) : false
  const low = live && S ? timeLeft(S) < 15 : false

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} aria-label="The rink" />
      {failed3d && <p className={s.fail3d}>This game needs WebGL, which this browser has turned off.</p>}
      <div className={s.topBtns}>
        <button onClick={toggleView} aria-pressed={view === 'over'}>{view === 'over' ? 'View: rink' : 'View: driver'}</button>
        <button onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
      </div>

      {screen === 'title' && (
        <div className={s.card}>
          <p className={s.kicker}>Ice report, second intermission</p>
          <h1 className={s.title}>Between Periods</h1>
          <p className={s.lede}>You drive the ice resurfacer. It floods a strip behind it that takes seconds to freeze, and a tyre through wet water leaves a rut. Lay every pass against the last one, and be off the ice before the horn.</p>
          <div className={s.row}>
            <button className={s.primary} onClick={() => openLevel(firstOpen)}>{marks.some((m) => m) ? `Continue: rink ${firstOpen + 1}` : 'Start the first rink'}</button>
            <button onClick={() => { sfxRef.current?.init(); sfxRef.current?.click(); go('levels') }}>All rinks</button>
            <button onClick={openDaily}>Daily sheet</button>
          </div>
          <p className={s.small}>Arrows or WASD drive. Space turns the water on and off. Stop at the gate and press E to leave. V changes the view.</p>
          {daily.best > 0 && daily.date === today() && <p className={s.small}>Today's daily sheet: {daily.best}%. Streak {daily.streak}.</p>}
        </div>
      )}

      {screen === 'levels' && (
        <div className={s.card}>
          <h2 className={s.h2}>The rinks</h2>
          <ol className={s.ledger}>
            {LEVELS.map((L, i) => (
              <li key={L.name}>
                <button disabled={!unlocked(i)} onClick={() => openLevel(i)}>
                  <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
                  <span className={s.lname}>{L.name}{L.twist && <em>New: {L.twist.toLowerCase()}</em>}</span>
                  <span className={s.lmarks} aria-label={`${marks[i]} of 3 marks`}>{dots(marks[i])}</span>
                  <span className={s.lbest}>{bests[i] ? `${bests[i]}% / ${L.pass}` : `pass ${L.pass}%`}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className={s.row}>
            <button className={s.primary} onClick={openDaily}>Daily sheet</button>
            <button onClick={() => go('title')}>Back</button>
          </div>
          <p className={s.small}>The sheet grade counts clean ice and takes off two for every foot of rut. Each rink opens when you pass the one before. Your best run drives with you as a grey ghost.</p>
        </div>
      )}

      {live && S && g && (
        <>
          <div className={s.hud}>
            <p className={s.hudName}>{isDaily ? 'Daily sheet' : `${levelIx + 1}. ${def.name}`}</p>
            <div className={s.scoreboard}>
              <div><span>Clock</span><b data-low={low ? '1' : '0'}>{board(S)}</b></div>
              <div><span>Sheet</span><b>{g.pct.toFixed(1)}</b></div>
              <div><span>Pass</span><b>{def.pass}</b></div>
              <div><span>Ruts</span><b>{g.ruts}</b></div>
            </div>
            {def.tank > 0 && (
              <div className={s.tank} aria-label={`Tank ${Math.round((S.tankLeft / def.tank) * 100)} percent`}>
                <span>Tank</span><i><u style={{ width: `${(S.tankLeft / def.tank) * 100}%` }} /></i>
              </div>
            )}
          </div>
          <canvas ref={mapRef} className={s.map} aria-label="Map of the sheet: white is done, blue is wet, red is ruts" />
          <p className={s.msg} role="status">{msg}</p>
          <div className={s.controls}>
            <div className={s.steer}>
              <button aria-label="Steer left" {...hold('left')}>◀</button>
              <button aria-label="Steer right" {...hold('right')}>▶</button>
            </div>
            <div className={s.mid}>
              <button className={s.waterBtn} data-on={water ? '1' : '0'} aria-pressed={water} onClick={toggleWater}>{water ? 'Water on' : 'Water off'}</button>
              <button className={s.primary} disabled={!atGate} onClick={tryLeave}>Leave the ice</button>
              <button onClick={pause}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
            </div>
            <div className={s.pedals}>
              <button aria-label="Brake and reverse" {...hold('down')}>Brake</button>
              <button aria-label="Drive" className={s.gas} {...hold('up')}>Drive</button>
            </div>
          </div>
        </>
      )}

      {screen === 'paused' && (
        <div className={s.card}>
          <h2 className={s.h2}>Paused</h2>
          <div className={s.row}>
            <button className={s.primary} onClick={() => go('play')}>Resume</button>
            <button onClick={restart}>Restart rink</button>
            <button onClick={() => go('levels')}>All rinks</button>
          </div>
        </div>
      )}

      {screen === 'end' && end && (
        <div className={s.card}>
          <p className={s.kicker}>{end.g.pass ? 'Sheet passed' : end.horn ? 'Horn' : 'Sheet failed'}</p>
          <h2 className={s.title2}>{end.horn ? 'The teams came out' : `${end.g.pct.toFixed(1)}% clean`}</h2>
          {end.horn ? (
            <p className={s.lede}>You were still on the ice when the horn went. Leave time to drive back to the gate.</p>
          ) : end.g.pass ? (
            <p className={s.lede}>Off the ice with {Math.round(end.time)} seconds used. <span className={s.bigmarks}>{dots(end.g.marks)}</span>{end.best ? ` Best ${end.best}%.` : ''}</p>
          ) : (
            <p className={s.lede}>The sheet needed {end.pass}%. Fewer gaps and ruts will get it there.</p>
          )}
          <table className={s.report}>
            <tbody>
              <tr><th>Clean ice</th><td>{end.g.clean} ft²</td></tr>
              <tr><th>One coat of two</th><td>{end.g.thin} ft²</td></tr>
              <tr><th>Missed snow</th><td>{end.g.snow} ft²</td></tr>
              <tr><th>Ruts</th><td>{end.g.ruts} ft²</td></tr>
            </tbody>
          </table>
          {end.daily && end.g.pass && <p className={s.small}>Daily streak: {daily.streak}. A new sheet comes tomorrow.</p>}
          <div className={s.row}>
            {end.g.pass && !end.daily && levelIx + 1 < LEVELS.length && <button className={s.primary} onClick={next}>Next rink</button>}
            <button className={end.g.pass && !end.daily ? '' : s.primary} onClick={restart}>Try again</button>
            <button onClick={() => go('levels')}>All rinks</button>
          </div>
        </div>
      )}
    </div>
  )
}
