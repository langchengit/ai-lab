import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent, type MouseEvent as RMouseEvent } from 'react'
import { LEVELS, dailyDef, rng } from './levels'
import { start, step, stars as starsFor, dailyScore, spare, forecastMax, water, layers, land, col, DT, CAP, RING, type LevelDef, type State, type Ev } from './rules'
import { makeBot, decide, type Bot } from './bot'
import { Sfx } from './sfx'
import { createGame, type Game } from './game'
import s from './crest.module.css'

const KEY = 'ai-lab:crest:'
type Screen = 'title' | 'levels' | 'brief' | 'play' | 'paused' | 'end'
type Mode = 'level' | 'daily'
interface DailyBest { date: string; today: number; best: number; streak: number; last: string }
interface Res { won: boolean; why: string; stars: number; dry: number; spare: number; score: number; newBest: boolean }
interface Hud { clock: string; pile: number; carts: number[]; dry: number; next: string; boil: string }

function read<T>(k: string, fallback: T): T {
  try { const raw = localStorage.getItem(KEY + k); return raw ? (JSON.parse(raw) as T) : fallback } catch { return fallback }
}
function write(k: string, v: unknown) { try { localStorage.setItem(KEY + k, JSON.stringify(v)) } catch { /* storage off */ } }
function today() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date()) } catch { return new Date().toISOString().slice(0, 10) }
}
const yesterday = (d: string) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10) }
const starText = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)
// the night runs from 22:00 to 06:00
const clockOf = (t: number, dur: number) => { const m = Math.round(22 * 60 + (Math.min(t, dur) / dur) * 8 * 60); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` }
const TWISTS = LEVELS.map((l) => l.twist ?? '')

interface Held { l: boolean; r: boolean; lay: boolean; lift: boolean }
const noHeld = (): Held => ({ l: false, r: false, lay: false, lift: false })

export default function Crest() {
  const hostRef = useRef<HTMLDivElement>(null)
  const secRef = useRef<HTMLCanvasElement>(null)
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
  const [stars, setStars] = useState<number[]>(LEVELS.map(() => 0))
  const [daily, setDaily] = useState<DailyBest>({ date: '', today: -1, best: -1, streak: 0, last: '' })
  const [muted, setMuted] = useState(false)
  const [coop, setCoop] = useState(false)
  const coopRef = useRef(false)
  const [failed3d, setFailed3d] = useState(false)
  const [res, setRes] = useState<Res | null>(null)
  const [flash, setFlash] = useState('')
  const flashT = useRef(0)
  const held = useRef<Held[]>([noHeld(), noHeld()])
  const btn = useRef<Held>(noHeld())

  const go = useCallback((sc: Screen) => { screenRef.current = sc; setScreen(sc) }, [])
  const say = useCallback((t: string) => { setFlash(t); window.clearTimeout(flashT.current); flashT.current = window.setTimeout(() => setFlash(''), 2600) }, [])

  const load = useCallback((def: LevelDef) => {
    defRef.current = def
    const S = start(def, coopRef.current ? 2 : 1)
    SRef.current = S
    demoRef.current = null
    held.current = [noHeld(), noHeld()]
    btn.current = noHeld()
    gameRef.current?.build(def, S)
    setRes(null)
  }, [])

  const startDemo = useCallback(() => {
    const def = LEVELS[2]
    const S = start(def, 1)
    demoRef.current = { def, S, B: makeBot({ react: 0.6, slip: 0, margin: 0.15, horizon: 80, waste: 0 }, rng(Date.now() % 1000), 1) }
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
    load(dailyDef(Number(today().replace(/-/g, ''))))
    go('brief')
  }, [load, go])

  const finish = useCallback(() => {
    const S = SRef.current!
    const def = defRef.current
    const dry = def.houses - S.flooded
    if (S.phase === 'won') sfxRef.current?.win(); else sfxRef.current?.lose()
    if (modeRef.current === 'level') {
      const st = starsFor(def, S)
      setStars((prev) => { const n = [...prev]; n[levelIx] = Math.max(n[levelIx], st); write('stars', n); return n })
      setRes({ won: S.phase === 'won', why: S.why, stars: st, dry, spare: spare(S), score: 0, newBest: false })
    } else {
      const d = today()
      const sc = dailyScore(def, S)
      setDaily((prev) => {
        const fresh = prev.date !== d
        const streak = prev.last === d ? prev.streak : prev.last === yesterday(d) ? prev.streak + 1 : 1
        const n: DailyBest = { date: d, today: fresh ? sc : Math.max(prev.today, sc), best: Math.max(prev.best, sc), streak, last: d }
        write('daily', n)
        setRes({ won: S.phase === 'won', why: S.why, stars: 0, dry, spare: spare(S), score: sc, newBest: sc > prev.best })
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
    setStars(() => { const v = read<number[]>('stars', []); return LEVELS.map((_, i) => v[i] ?? 0) })
    setDaily(read<DailyBest>('daily', { date: '', today: -1, best: -1, streak: 0, last: '' }))
    const m = read<boolean>('muted', false)
    setMuted(m)
    const co = read<boolean>('coop', false)
    setCoop(co); coopRef.current = co
    const sfx = new Sfx(); sfx.muted = m; sfxRef.current = sfx
    const host = hostRef.current!
    let game: Game
    try { game = createGame(host) } catch { setFailed3d(true); return () => sfx.dispose() }
    gameRef.current = game
    startDemo()
    let raf = 0, last = performance.now(), acc = 0, hudT = 0, secT = 0, fcT = -1
    let fc: number[] = []
    let overSaid = false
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
        if (!demo) {
          // keys and on-screen buttons drive the crews
          S.crews.forEach((c, ci) => {
            const h = held.current[ci]
            const b = ci === 0 ? btn.current : noHeld()
            const l = h.l || b.l, r = h.r || b.r
            c.mv = l === r ? 0 : l ? -1 : 1
            c.lay = h.lay || b.lay
            c.lift = !c.lay && (h.lift || b.lift)
          })
        }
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
          if (e.k === 'lay') sfx.thud()
          else if (e.k === 'lift' || e.k === 'pile') sfx.scrape()
          else if (e.k === 'deliver') { sfx.horn(); say(`The truck has dropped ${e.n} bags at the depot.`) }
          else if (e.k === 'reveal') { sfx.reveal(); say('New forecast from the upstream gauge. The red line has moved.'); fcT = -1 }
          else if (e.k === 'boil') { sfx.boil(); say(`A boil behind chainage ${e.i * 10}. Ring it with ${RING} bags.`) }
          else if (e.k === 'ringed') say('Boil ringed.')
          else if (e.k === 'slump') { sfx.slump(); game.shake(0.4); say(`The bank slumped at chainage ${e.i * 10}. It is two layers lower now.`); fcT = -1 }
          else if (e.k === 'house') { sfx.bell(); say('A house has flooded.') }
          else if (e.k === 'over' && !overSaid) { overSaid = true; say('Water is coming over the wall.') }
        }
        sfx.run(true, S.inflow.reduce((a, b) => a + b, 0))
        if (S.phase !== 'play') { overSaid = false; finishRef.current() }
      }
      game.frame(def, S, sc === 'play' || demo ? dt : 0, evs)
      // the long section, redrawn ten times a second
      secT -= dt; fcT -= dt
      if (fcT <= 0) { fc = def.ground.map((_, i) => forecastMax(def, i, S.t, S.t)); fcT = 0.5 }
      if (!demo && secT <= 0 && secRef.current && (sc === 'play' || sc === 'paused' || sc === 'brief')) { secT = 0.1; drawSection(secRef.current, def, S, fc) }
      hudT -= dt
      if (!demo && hudT <= 0 && (sc === 'play' || sc === 'paused' || sc === 'brief')) {
        hudT = 0.15
        const nd = def.deliveries[S.nextDel]
        const boil = S.boils.find((b) => !b.done)
        setHud({
          clock: clockOf(S.t, def.dur), pile: S.pile, carts: S.crews.map((c) => c.cart), dry: def.houses - S.flooded,
          next: nd ? `${nd.n} at ${clockOf(nd.t, def.dur)}` : '',
          boil: boil ? `Boil at ch ${boil.col * 10}: ${Math.max(0, Math.ceil(22 - boil.t))}s, ${boil.ring}/${RING} bags` : '',
        })
      }
    }
    raf = requestAnimationFrame(loop)

    const map = (e: KeyboardEvent): [number, keyof Held] | null => {
      const two = coopRef.current
      switch (e.code) {
        case 'KeyA': return [0, 'l']
        case 'KeyD': return [0, 'r']
        case 'KeyW': return [0, 'lay']
        case 'KeyS': return [0, 'lift']
        case 'ArrowLeft': return [two ? 1 : 0, 'l']
        case 'ArrowRight': return [two ? 1 : 0, 'r']
        case 'ArrowUp': return [two ? 1 : 0, 'lay']
        case 'ArrowDown': return [two ? 1 : 0, 'lift']
        case 'Space': return two ? null : [0, 'lay']
      }
      return null
    }
    const onKey = (e: KeyboardEvent) => {
      const sc = screenRef.current
      if (e.repeat && sc !== 'play') return
      if (e.key === 'm' || e.key === 'M') { setMuted((v) => { const n = !v; sfxRef.current?.setMuted(n); write('muted', n); return n }); return }
      if (sc === 'play') {
        const k = map(e)
        if (k) { e.preventDefault(); held.current[k[0]][k[1]] = true; return }
        if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') { e.preventDefault(); go('paused'); sfxRef.current?.silence(); return }
      } else if (sc === 'paused' && (e.key === 'Escape' || e.key === 'p' || e.key === 'P')) { e.preventDefault(); go('play') }
    }
    const onUp = (e: KeyboardEvent) => { const k = map(e); if (k) held.current[k[0]][k[1]] = false }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onUp)
    const onBlur = () => { held.current = [noHeld(), noHeld()]; btn.current = noHeld(); if (screenRef.current === 'play') { go('paused'); sfxRef.current?.silence() } }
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

  const walkTo = (c: number | null) => {
    const S = SRef.current
    if (!S || c === null || screenRef.current !== 'play') return
    S.crews[0].tx = c
    S.crews[0].mv = 0
  }
  const onStage = (e: RPointerEvent) => { if (e.target === e.currentTarget || (e.target as HTMLElement).tagName === 'CANVAS') walkTo(gameRef.current?.pick(e.clientX, e.clientY) ?? null) }
  const onSection = (e: RPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const def = defRef.current
    const f = (e.clientX - r.left - PAD_L) / (r.width - PAD_L - PAD_R)
    walkTo(col(def, f * (def.n - 1)))
  }
  const hold = (k: keyof Held, v: boolean) => { btn.current[k] = v; if (v) sfxRef.current?.init() }
  const holdProps = (k: keyof Held) => ({
    onPointerDown: (e: RPointerEvent) => { e.preventDefault(); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); hold(k, true) },
    onPointerUp: () => hold(k, false), onPointerCancel: () => hold(k, false), onLostPointerCapture: () => hold(k, false),
    onContextMenu: (e: RMouseEvent) => e.preventDefault(),
  })
  const toggleMute = () => setMuted((v) => { const n = !v; sfxRef.current?.setMuted(n); write('muted', n); return n })
  const toggleCoop = () => setCoop((v) => { const n = !v; coopRef.current = n; write('coop', n); return n })
  const def = defRef.current
  const unlocked = (i: number) => i === 0 || stars[i - 1] > 0
  const firstOpen = () => { const i = stars.findIndex((v) => v === 0); return i < 0 ? 0 : i }

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} onPointerDown={onStage} aria-label="The river bank in 3D. Tap the bank to walk there." />
      {failed3d && <p className={s.no3d}>This game needs WebGL, which this browser has turned off.</p>}

      {(screen === 'play' || screen === 'paused' || screen === 'brief') && (
        <div className={s.hud}>
          {hud && screen !== 'brief' && (
            <div className={s.ticket}>
              <div className={s.cell}><p className={s.k}>{mode === 'daily' ? 'Daily river' : `Night ${levelIx + 1}`}</p><p className={s.v}>{mode === 'daily' ? today().slice(5) : def.name}</p></div>
              <div className={s.cell}><p className={s.k}>Clock</p><p className={s.v}>{hud.clock}<span className={`${s.dim} ${s.wideOnly}`}> / 06:00</span></p></div>
              <div className={s.cell}><p className={s.k}>Pile</p><p className={s.v}>{hud.pile}</p></div>
              <div className={s.cell}><p className={s.k}>Carrying</p><p className={s.v}>{hud.carts.join(' + ')}<span className={s.dim}>/{CAP}</span></p></div>
              <div className={s.cell}><p className={s.k}>Dry houses</p><p className={s.v} data-bad={hud.dry < def.houses ? '1' : '0'}>{hud.dry}<span className={s.dim}>/{def.houses}</span></p></div>
              {hud.next && <div className={`${s.cell} ${s.wideOnly}`}><p className={s.k}>Next truck</p><p className={s.v}>{hud.next}</p></div>}
            </div>
          )}
          {screen !== 'brief' && (
            <div className={s.btns}>
              <button type="button" onClick={() => { go('paused'); sfxRef.current?.silence() }}>Pause<kbd>Esc</kbd></button>
              <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}<kbd>M</kbd></button>
            </div>
          )}
          {flash && screen === 'play' && <p className={s.flash} role="status">{flash}</p>}
          {hud?.boil && screen === 'play' && <p className={s.boil}>{hud.boil}</p>}
          <div className={s.bottom}>
            <div className={s.section}>
              <p className={s.secHead}><span>Long section</span><span className={s.key}><i className={s.kGround} />bank <i className={s.kBags} />bags <i className={s.kWater} />river now <i className={s.kPeak} />forecast peak</span></p>
              <canvas ref={secRef} className={s.secCanvas} onPointerDown={onSection} aria-label="Long section of the bank. Tap a point to send your crew there." />
            </div>
            <div className={s.pad}>
              <button type="button" className={s.padBtn} {...holdProps('l')} aria-label="Walk upstream">◀</button>
              <button type="button" className={`${s.padBtn} ${s.lay}`} {...holdProps('lay')}>Lay<kbd>W</kbd></button>
              <button type="button" className={`${s.padBtn} ${s.lift}`} {...holdProps('lift')}>Lift<kbd>S</kbd></button>
              <button type="button" className={s.padBtn} {...holdProps('r')} aria-label="Walk downstream">▶</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'title' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>Flood warning in force · 22:00 to 06:00</p>
            <h1 className={s.title}>Crest</h1>
            <p className={s.how}>A flood crest is coming down the river, and your town has a pile of sandbags. Build the low spots up before the crest reaches them.</p>
            <p className={s.how}>There are never enough bags. Once the crest has gone past a wall, lift it and carry the bags down to meet it again.</p>
            <div className={s.actions}>
              <button type="button" onClick={() => openLevel(firstOpen())}>Play</button>
              <button type="button" onClick={() => go('levels')}>Nights</button>
              <button type="button" onClick={openDaily}>Daily river</button>
              <button type="button" onClick={toggleCoop} aria-pressed={coop}>{coop ? 'Two crews' : 'One crew'}</button>
              <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
            </div>
            <p className={s.small}>Keys: A and D walk, W lays bags, S lifts them, Esc pauses, M mutes. Two crews share one keyboard: the second uses the arrow keys. On a phone, tap the long section to walk and hold Lay or Lift.{daily.best >= 0 ? ` Daily best: ${daily.best}, streak ${daily.streak}.` : ''}</p>
          </div>
        </div>
      )}

      {screen === 'levels' && (
        <div className={s.overlay}>
          <div className={`${s.sheet} ${s.wide}`}>
            <div className={s.listHead}><h2 className={s.h2}>Nights</h2><button type="button" onClick={() => go('title')}>Back</button></div>
            <table className={s.table}>
              <thead><tr><th>No.</th><th>Town reach</th><th>New here</th><th>Marks</th></tr></thead>
              <tbody>
                {LEVELS.map((l, i) => (
                  <tr key={l.name}>
                    <td>{i + 1}</td>
                    <td><button type="button" className={s.rowBtn} disabled={!unlocked(i)} onClick={() => openLevel(i)}>{l.name}</button></td>
                    <td className={s.twist}>{TWISTS[i]}</td>
                    <td className={s.stars} aria-label={`${stars[i]} of 3 marks`}>{starText(stars[i])}</td>
                  </tr>
                ))}
                <tr>
                  <td>D</td>
                  <td><button type="button" className={s.rowBtn} onClick={openDaily}>Daily river</button></td>
                  <td className={s.twist}>Same for everyone</td>
                  <td className={s.stars}>{daily.date === today() && daily.today >= 0 ? `${daily.today} today` : daily.best >= 0 ? `best ${daily.best}` : ''}</td>
                </tr>
              </tbody>
            </table>
            <p className={s.small}>Marks: keep enough houses dry; keep every house dry; let no water over the wall at all. Each night opens when you get through the one before.</p>
            <div className={s.actions}><button type="button" onClick={toggleCoop} aria-pressed={coop}>{coop ? 'Two crews' : 'One crew'}</button></div>
          </div>
        </div>
      )}

      {screen === 'brief' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>{mode === 'daily' ? `Daily river · ${today()}` : `Night ${levelIx + 1} of ${LEVELS.length}${def.twist ? ` · new: ${def.twist}` : ''}`}</p>
            <h2 className={s.h2}>{def.name}</h2>
            <p className={s.how}>{def.brief}</p>
            {mode === 'level'
              ? <p className={s.goal}>Keep {def.need} of {def.houses} houses dry until 06:00. {def.pile} bags on the pile{def.deliveries.length ? `, ${def.deliveries.reduce((a, d) => a + d.n, 0)} more coming by truck` : ''}.</p>
              : <p className={s.goal}>100 points for every dry house at 06:00, plus one for every bag left over.{daily.date === today() && daily.today >= 0 ? ` Your best today: ${daily.today}.` : ''}</p>}
            <p className={s.small}>The red line on the long section is the highest the forecast says the river will reach. Build the ochre above it.</p>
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
              <button type="button" onClick={() => { startDemo(); go('levels') }}>Nights</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'end' && res && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>{mode === 'daily' ? `Daily river · ${today()}` : `Night ${levelIx + 1} · ${def.name}`}</p>
            <h2 className={s.h2}>{mode === 'daily' ? `${res.score} points` : res.won ? 'The town is dry enough' : 'The town went under'}</h2>
            <p className={s.how}>{res.why}</p>
            <table className={s.board2}>
              <tbody>
                <tr><th>Dry houses</th><td>{res.dry} of {def.houses}</td></tr>
                <tr><th>Bags left over</th><td>{res.spare}</td></tr>
                {mode === 'level' && <tr><th>Marks</th><td className={s.stars}>{starText(res.stars)}</td></tr>}
                {mode === 'daily' && <tr><th>Best</th><td>{daily.best}{res.newBest ? ' (new)' : ''}, streak {daily.streak}</td></tr>}
              </tbody>
            </table>
            <div className={s.actions}>
              {mode === 'level' && res.won && levelIx < LEVELS.length - 1 && <button type="button" onClick={() => openLevel(levelIx + 1)}>Next night</button>}
              <button type="button" onClick={() => { if (mode === 'daily') openDaily(); else openLevel(levelIx) }}>Try again</button>
              <button type="button" onClick={() => { startDemo(); go('levels') }}>Nights</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ---- the long section: an engineer's profile of the bank, drawn on a 2D canvas ----
const PAD_L = 30, PAD_R = 8
function drawSection(cv: HTMLCanvasElement, def: LevelDef, S: State, fc: number[]) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const W = cv.clientWidth, H = cv.clientHeight
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr) }
  const c = cv.getContext('2d')
  if (!c) return
  c.setTransform(dpr, 0, 0, dpr, 0, 0)
  c.clearRect(0, 0, W, H)
  const top = 6, bot = H - 16
  const lo = 2, hi = 12
  const Y = (v: number) => bot - ((v - lo) / (hi - lo)) * (bot - top)
  const cw = (W - PAD_L - PAD_R) / def.n
  const X = (i: number) => PAD_L + i * cw
  c.font = '10px "Overpass Mono", monospace'
  c.fillStyle = '#5d584e'
  c.strokeStyle = '#cfc6b2'
  c.lineWidth = 1
  for (let v = 2; v <= hi; v += 2) {
    c.beginPath(); c.moveTo(PAD_L, Math.round(Y(v)) + 0.5); c.lineTo(W - PAD_R, Math.round(Y(v)) + 0.5); c.stroke()
    c.fillText(String(v), 6, Y(v) + 3)
  }
  for (let i = 0; i < def.n; i += 4) c.fillText(String(i * 10), X(i) + 1, H - 4)
  // water now
  c.fillStyle = '#2856a3'
  c.beginPath(); c.moveTo(X(0), bot)
  for (let i = 0; i < def.n; i++) { const w = water(def, i, S.t); c.lineTo(X(i), Y(w)); c.lineTo(X(i + 1), Y(w)) }
  c.lineTo(X(def.n), bot); c.closePath(); c.fill()
  // bank and bags
  for (let i = 0; i < def.n; i++) {
    const g = land(def, S, i), k = layers(S.b[i])
    c.fillStyle = '#b9ad8a'; c.fillRect(X(i), Y(g), cw + 0.5, bot - Y(g))
    if (k > 0) { c.fillStyle = '#c4a067'; c.fillRect(X(i) + 1, Y(g + k), cw - 1, Y(g) - Y(g + k)); c.strokeStyle = '#6b4226'; c.strokeRect(X(i) + 1.5, Y(g + k) + 0.5, cw - 2, Y(g) - Y(g + k) - 1) }
    if (S.inflow[i] > 0) { c.fillStyle = '#c2410c'; c.fillRect(X(i), top, cw, 3) }
    if (def.weak.includes(i)) { c.fillStyle = '#161616'; c.fillRect(X(i) + cw / 2 - 1.5, bot + 2, 3, 3) }
  }
  c.strokeStyle = '#161616'; c.lineWidth = 1
  c.beginPath()
  for (let i = 0; i < def.n; i++) { const tp = land(def, S, i) + layers(S.b[i]); c.moveTo(X(i), Y(tp)); c.lineTo(X(i + 1), Y(tp)) }
  c.stroke()
  // forecast peak, waves included
  c.strokeStyle = '#c2410c'; c.lineWidth = 2; c.setLineDash([5, 3])
  c.beginPath()
  for (let i = 0; i < def.n; i++) { const y = Y(fc[i] ?? 0); if (i === 0) c.moveTo(X(i), y); else c.lineTo(X(i), y); c.lineTo(X(i + 1), y) }
  c.stroke(); c.setLineDash([])
  // depot and crews
  c.fillStyle = '#161616'
  const dx = X(def.depot) + cw / 2
  c.fillRect(dx - 5, bot + 1, 10, 4)
  c.fillText('depot', Math.min(W - 40, dx + 7), bot - 4)
  S.crews.forEach((cr, ci) => {
    const x = X(cr.x) + cw / 2
    c.fillStyle = ci === 0 ? '#c2410c' : '#1b2a4a'
    c.beginPath(); c.moveTo(x, top + 4); c.lineTo(x - 6, top - 4 + 2); c.lineTo(x + 6, top - 4 + 2); c.closePath(); c.fill()
    c.fillRect(x - 0.5, top + 4, 1.5, bot - top - 4)
  })
}
