import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LEVELS, dailyDef } from './levels'
import { compile, start, step, takeBearing, dispatch, stamps as stampsOf, lineEnd, windVec, SIZE, DT, TOWN_R, type Level, type LevelDef, type State, type Ev } from './rules'
import { makeBot, botStep, botEvents, type Bot } from './bot'
import { contours } from './map'
import { Sfx, spoken } from './sfx'
import { createGame, type Game } from './game'
import s from './cross-bearing.module.css'

const KEY = 'ai-lab:cross-bearing:'
type Screen = 'title' | 'levels' | 'brief' | 'play' | 'paused' | 'end'
type Mode = 'level' | 'daily'
interface DailyBest { date: string; today: number; best: number; streak: number; last: string }
interface Snap {
  t: number; acres: number; limit: number; free: number; crews: State['crews']; lines: State['lines']; fires: { id: number; x: number; y: number; r: number; rMax: number; out: boolean; worked: boolean }[]
  windFrom: number; windKmh: number; out: number
}
interface LogLine { id: number; t: number; who: string; text: string; tone: 'radio' | 'me' | 'crew' | 'bad' }
interface Res { win: boolean; why: string; acres: number; stamps: number; t: number; out: number; newBest: boolean }

function read<T>(k: string, fallback: T): T {
  try { const raw = localStorage.getItem(KEY + k); return raw ? (JSON.parse(raw) as T) : fallback } catch { return fallback }
}
function write(k: string, v: unknown) { try { localStorage.setItem(KEY + k, JSON.stringify(v)) } catch { /* storage off */ } }
function today() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date()) } catch { return new Date().toISOString().slice(0, 10) }
}
const yesterday = (d: string) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10) }
const stampText = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)
const deg3 = (d: number) => String(Math.round(((d % 360) + 360) % 360) % 360).padStart(3, '0')
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const point = (d: number) => POINTS[Math.round((((d % 360) + 360) % 360) / 45) % 8]
const DASH = ['', '1.2 0.5', '0.3 0.4']
const acresText = (a: number) => Math.round(a).toLocaleString('en-US')

export default function CrossBearing() {
  const viewRef = useRef<HTMLDivElement>(null)
  const tapeRef = useRef<HTMLCanvasElement>(null)
  const readRef = useRef<HTMLSpanElement>(null)
  const mapRef = useRef<SVGSVGElement>(null)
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
  const demoRef = useRef<Bot | null>(null)
  const yawRef = useRef(0)
  const zoomRef = useRef(false)
  const keys = useRef({ l: false, r: false, fast: false })
  const [L, setL] = useState<Level | null>(null)
  const [snap, setSnap] = useState<Snap | null>(null)
  const [log, setLog] = useState<LogLine[]>([])
  const logId = useRef(0)
  const [stampsArr, setStamps] = useState<number[]>(LEVELS.map(() => 0))
  const [dailyBest, setDailyBest] = useState<DailyBest>({ date: '', today: -1, best: -1, streak: 0, last: '' })
  const [muted, setMuted] = useState(false)
  const [voice, setVoice] = useState(true)
  const [zoom, setZoom] = useState(false)
  const [failed3d, setFailed3d] = useState(false)
  const [res, setRes] = useState<Res | null>(null)
  const [def, setDef] = useState<LevelDef | null>(null)

  const go = useCallback((sc: Screen) => { screenRef.current = sc; setScreen(sc) }, [])
  const note = useCallback((who: string, text: string, tone: LogLine['tone']) => {
    const t = SRef.current?.t ?? 0
    setLog((p) => [...p.slice(-5), { id: logId.current++, t, who, text, tone }])
  }, [])

  const load = useCallback((d: LevelDef, seed: number, demo: boolean) => {
    const Lv = compile(d)
    const S = start(Lv, seed)
    LRef.current = Lv; SRef.current = S
    setL(Lv); setDef(d)
    demoRef.current = demo ? makeBot('strong', seed) : null
    yawRef.current = Math.round(Lv.towers.length > 1 ? (Math.atan2(Lv.towers[1].x - Lv.towers[0].x, Lv.towers[1].y - Lv.towers[0].y) * 180) / Math.PI : 0)
    gameRef.current?.setLevel(Lv)
    setLog([]); setRes(null); setSnap(null)
  }, [])

  const startLevel = useCallback((i: number) => {
    sfxRef.current?.init()
    modeRef.current = 'level'; setMode('level')
    levelRef.current = i; setLevelIx(i)
    load(LEVELS[i], LEVELS[i].seed * 31 + Math.floor(Math.random() * 1e6), false)
    go('brief')
  }, [go, load])

  const startDaily = useCallback(() => {
    sfxRef.current?.init()
    modeRef.current = 'daily'; setMode('daily')
    const n = Number(today().replace(/-/g, ''))
    load(dailyDef(n), n, false)
    go('brief')
  }, [go, load])

  const toTitle = useCallback(() => {
    load(LEVELS[6], 4242 + Math.floor(Math.random() * 1e5), true)
    go('title')
  }, [go, load])

  const finish = useCallback(() => {
    const Lv = LRef.current, S = SRef.current
    if (!Lv || !S) return
    let newBest = false
    if (modeRef.current === 'daily') {
      const d = today()
      setDailyBest((o) => {
        const n = { ...o }
        if (n.date !== d) { n.streak = n.last === yesterday(d) ? n.streak + 1 : 1; n.date = d; n.today = -1; n.last = d }
        if (S.out > n.today) { n.today = S.out; newBest = true }
        n.best = Math.max(n.best, S.out)
        write('daily', n)
        return n
      })
    } else if (S.win) {
      const st = stampsOf(Lv, S)
      setStamps((p) => {
        const n = p.slice()
        if (st > n[levelRef.current]) { n[levelRef.current] = st; newBest = true }
        write('stamps', n)
        return n
      })
    }
    setRes({ win: S.win, why: S.why, acres: S.acres, stamps: stampsOf(Lv, S), t: S.t, out: S.out, newBest })
    sfxRef.current?.result(S.win || modeRef.current === 'daily')
    window.setTimeout(() => go('end'), 1200)
  }, [go])
  const finishRef = useRef(finish)
  useEffect(() => { finishRef.current = finish }, [finish])
  const startLevelRef = useRef(startLevel)
  useEffect(() => { startLevelRef.current = startLevel }, [startLevel])

  const handle = useCallback((evs: Ev[]) => {
    const sfx = sfxRef.current, Lv = LRef.current, S = SRef.current
    if (!Lv || !S) return
    for (const e of evs) {
      if (e.k === 'radio') {
        const tw = Lv.towers[e.tower]
        note(tw.name, `smoke at ${deg3(e.deg)}°`, 'radio')
        sfx?.radio(); sfx?.say(`${tw.name}. Smoke, bearing ${spoken(e.deg)}.`)
      } else if (e.k === 'bearing') { note('You', `bearing ${deg3(e.deg)}°`, 'me'); sfx?.tick() }
      else if (e.k === 'dispatch') { note(`Crew ${e.crew + 1}`, 'rolling', 'crew'); sfx?.rolling() }
      else if (e.k === 'found') { note(`Crew ${e.crew + 1}`, 'on the fire', 'crew'); sfx?.radio(); sfx?.say(`Crew ${e.crew + 1}, on the fire.`) }
      else if (e.k === 'spot') { note(`Crew ${e.crew + 1}`, `nothing here, smoke ${e.km} km ${point(e.deg)}, going`, 'crew'); sfx?.radio(); sfx?.say(`Crew ${e.crew + 1}. Missed it. We see smoke to the ${point(e.deg).split('').map((c) => ({ N: 'north', E: 'east', S: 'south', W: 'west' })[c]).join(' ')}.`) }
      else if (e.k === 'empty') { note(`Crew ${e.crew + 1}`, 'nothing here', 'bad'); sfx?.empty() }
      else if (e.k === 'out') {
        const f = S.fires[e.fire]
        note('Dispatch', `fire out at ${acresText(Math.PI * f.rMax * f.rMax * 247.1)} acres`, 'crew'); sfx?.out()
      } else if (e.k === 'town') { note('Dispatch', `fire in ${Lv.def.towns[e.town].name}`, 'bad'); sfx?.alarm() }
      else if (e.k === 'shift') { note('Weather', `wind now from the ${point(S.windFrom)}`, 'radio'); sfx?.radio() }
    }
    if (evs.some((e) => e.k === 'over')) finishRef.current()
  }, [note])
  const handleRef = useRef(handle)
  useEffect(() => { handleRef.current = handle }, [handle])

  // ---- setup and main loop ----
  useEffect(() => {
    setStamps((p) => { const r = read<number[]>('stamps', p); return LEVELS.map((_, i) => r[i] ?? 0) })
    setDailyBest((o) => read<DailyBest>('daily', o))
    const m = read<boolean>('muted', false), vo = read<boolean>('voice', true)
    setMuted(m); setVoice(vo)
    const sfx = new Sfx(); sfx.muted = m; sfx.voice = vo; sfxRef.current = sfx
    const host = viewRef.current
    if (!host) return
    let game: Game
    try { game = createGame(host) } catch { setFailed3d(true); return }
    gameRef.current = game
    {
      const Lv = compile(LEVELS[6]); const S = start(Lv, 4242)
      LRef.current = Lv; SRef.current = S; demoRef.current = makeBot('strong', 4242)
      game.setLevel(Lv); setL(Lv); setDef(LEVELS[6])
    }
    const tape = tapeRef.current
    const tctx = tape?.getContext('2d') ?? null
    let raf = 0, last = performance.now(), acc = 0, hudT = 0, demoOver = 0

    const drawTape = (yaw: number, hf: number, S: State | null) => {
      if (!tape || !tctx) return
      const w = tape.clientWidth, h = tape.clientHeight
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      if (tape.width !== Math.round(w * dpr)) { tape.width = Math.round(w * dpr); tape.height = Math.round(h * dpr) }
      tctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      tctx.clearRect(0, 0, w, h)
      const night = !!LRef.current?.def.night
      tctx.fillStyle = night ? '#24211d' : '#ece4d0'; tctx.fillRect(0, 0, w, h)
      const ink = night ? '#ece8df' : '#161616'
      tctx.strokeStyle = ink; tctx.fillStyle = ink
      tctx.lineWidth = 1
      tctx.beginPath(); tctx.moveTo(0, 0.5); tctx.lineTo(w, 0.5); tctx.stroke()
      const ppd = w / hf
      const stepTick = ppd > 7 ? 1 : 5
      const stepLab = ppd > 14 ? 5 : ppd > 5 ? 10 : 30
      const d0 = Math.floor((yaw - hf / 2) / stepTick) * stepTick
      tctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace'
      tctx.textAlign = 'center'
      for (let d = d0; d <= yaw + hf / 2 + stepTick; d += stepTick) {
        const x = w / 2 + (d - yaw) * ppd
        const dd = ((d % 360) + 360) % 360
        const major = dd % stepLab === 0
        tctx.beginPath(); tctx.moveTo(x, 1); tctx.lineTo(x, major ? 11 : dd % 5 === 0 ? 7 : 4); tctx.stroke()
        if (major) tctx.fillText(dd % 90 === 0 ? ['N', 'E', 'S', 'W'][dd / 90] : String(dd), x, 24)
      }
      if (S) for (const ln of S.lines) {
        if (ln.dead || !ln.mine) continue
        const off = ((((ln.deg - yaw) % 360) + 540) % 360) - 180
        const x = w / 2 + off * ppd
        if (x < -6 || x > w + 6) continue
        tctx.fillStyle = '#c2410c'
        tctx.beginPath(); tctx.moveTo(x - 5, 1); tctx.lineTo(x + 5, 1); tctx.lineTo(x, 8); tctx.closePath(); tctx.fill()
      }
      tctx.fillStyle = '#c2410c'; tctx.fillRect(w / 2 - 1, 0, 2, h)
    }

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      const sc = screenRef.current
      const Lv = LRef.current, S = SRef.current
      if (!Lv || !S) return
      const demo = demoRef.current
      const evs: Ev[] = []
      const live = sc === 'play' || (demo && sc !== 'paused')
      if (live) {
        acc += dt
        let n = 0
        while (acc >= DT && n++ < 6) {
          acc -= DT
          if (demo) botStep(Lv, S, demo, DT)
          step(Lv, S, DT)
          if (demo) botEvents(demo, S, S.events)
          if (S.events.length) { evs.push(...S.events); S.events.length = 0 }
        }
        if (n > 6) acc = 0
        if (demo && S.phase === 'over') { demoOver += dt; if (demoOver > 3) { demoOver = 0; const L2 = compile(LEVELS[6]); LRef.current = L2; SRef.current = start(L2, Math.floor(Math.random() * 1e6)); demoRef.current = makeBot('strong', 77); game.setLevel(L2) } }
      }
      // turning
      if (demo) {
        // the demo looks toward the newest live fire it can see, slowly
        const f = [...S.fires].reverse().find((q) => !q.out)
        const me = Lv.towers[0]
        const want = f ? (Math.atan2(f.x - me.x, f.y - me.y) * 180) / Math.PI : yawRef.current + 6
        const dd = ((((want - yawRef.current) % 360) + 540) % 360) - 180
        yawRef.current += Math.max(-12 * dt, Math.min(12 * dt, dd * dt * 0.8))
      } else if (sc === 'play') {
        const k = keys.current
        const sp = (zoomRef.current ? 18 : 70) * (k.fast ? 2.2 : 1)
        if (k.l) yawRef.current -= sp * dt
        if (k.r) yawRef.current += sp * dt
      }
      yawRef.current = ((yawRef.current % 360) + 360) % 360
      game.frame(S, sc === 'paused' ? 0 : dt, yawRef.current, demo ? 0 : zoomRef.current ? 1 : 0)
      drawTape(yawRef.current, game.hfov(), demo ? null : S)
      if (readRef.current) readRef.current.textContent = deg3(yawRef.current) + '°'
      if (!demo) handleRef.current(evs)
      sfx.run(S.windKmh, sc === 'play')
      hudT -= dt
      if (hudT <= 0 && (sc === 'play' || sc === 'paused' || sc === 'title' || sc === 'end')) {
        hudT = 0.1
        setSnap({
          t: S.t, acres: S.acres, limit: Lv.def.limit, free: S.crews.filter((c) => c.state === 'idle').length,
          crews: S.crews.map((c) => ({ ...c })), lines: S.lines.filter((l) => !l.dead).map((l) => ({ ...l })),
          fires: S.fires.map((f) => ({ id: f.id, x: f.x, y: f.y, r: f.r, rMax: f.rMax, out: f.out, worked: f.crew >= 0 })),
          windFrom: S.windFrom, windKmh: S.windKmh, out: S.out,
        })
      }
    }
    raf = requestAnimationFrame(loop)

    const down = (e: KeyboardEvent) => {
      const sc = screenRef.current
      if (e.target instanceof HTMLElement && e.target.closest('button') && (e.code === 'Space' || e.code === 'Enter')) return
      const S = SRef.current, Lv = LRef.current
      if (sc === 'play' && S && Lv) {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') { keys.current.l = true; e.preventDefault() }
        else if (e.code === 'ArrowRight' || e.code === 'KeyD') { keys.current.r = true; e.preventDefault() }
        else if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) takeBearing(Lv, S, yawRef.current) }
        else if (e.code === 'KeyZ') { zoomRef.current = !zoomRef.current; setZoom(zoomRef.current) }
      }
      if (e.key === 'Shift') keys.current.fast = true
      if ((e.code === 'KeyP' || e.code === 'Escape') && (sc === 'play' || sc === 'paused')) { e.preventDefault(); go(sc === 'play' ? 'paused' : 'play') }
      else if (e.code === 'KeyM') { const nm = !sfx.muted; sfx.setMuted(nm); setMuted(nm); write('muted', nm) }
      else if (e.code === 'KeyV') { sfx.voice = !sfx.voice; if (!sfx.voice) sfx.hush(); setVoice(sfx.voice); write('voice', sfx.voice) }
      else if (e.code === 'KeyR' && (sc === 'play' || sc === 'paused' || sc === 'end') && modeRef.current === 'level') startLevelRef.current(levelRef.current)
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') keys.current.l = false
      if (e.code === 'ArrowRight' || e.code === 'KeyD') keys.current.r = false
      if (e.key === 'Shift') keys.current.fast = false
    }
    const blur = () => { keys.current = { l: false, r: false, fast: false }; if (screenRef.current === 'play') go('paused') }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
      game.dispose()
      gameRef.current = null
      sfx.dispose()
    }
  }, [go])

  // dragging the view turns the cab; a tap reads a bearing where you tapped
  const drag = useRef<{ x: number; yaw: number; t: number; moved: boolean; id: number } | null>(null)
  const onViewDown = (e: React.PointerEvent) => {
    if (screenRef.current !== 'play') return
    drag.current = { x: e.clientX, yaw: yawRef.current, t: performance.now(), moved: false, id: e.pointerId }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onViewMove = (e: React.PointerEvent) => {
    const d = drag.current, g = gameRef.current, host = viewRef.current
    if (!d || !g || !host || d.id !== e.pointerId) return
    const dx = e.clientX - d.x
    if (Math.abs(dx) > 5) d.moved = true
    if (d.moved) yawRef.current = d.yaw - (dx * g.hfov()) / host.clientWidth
  }
  const onViewUp = (e: React.PointerEvent) => {
    const d = drag.current, g = gameRef.current
    drag.current = null
    if (!d || !g || d.moved || screenRef.current !== 'play') return
    const Lv = LRef.current, S = SRef.current
    if (Lv && S) takeBearing(Lv, S, g.pick(e.clientX))
  }
  const onMap = (e: React.PointerEvent<SVGSVGElement>) => {
    if (screenRef.current !== 'play') return
    const svg = mapRef.current, Lv = LRef.current, S = SRef.current
    if (!svg || !Lv || !S) return
    const ctm = svg.getScreenCTM()
    if (!ctm) return
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
    if (p.x < 0 || p.y < 0 || p.x > SIZE || p.y > SIZE) return
    if (dispatch(Lv, S, p.x, SIZE - p.y) < 0) note('Dispatch', 'no crew free', 'bad')
  }
  const bearingBtn = () => { const Lv = LRef.current, S = SRef.current; if (Lv && S && screenRef.current === 'play') takeBearing(Lv, S, yawRef.current) }
  const toggleZoom = () => { zoomRef.current = !zoomRef.current; setZoom(zoomRef.current) }
  const toggleMute = () => { const sf = sfxRef.current; if (!sf) return; sf.init(); const nm = !sf.muted; sf.setMuted(nm); setMuted(nm); write('muted', nm) }
  const toggleVoice = () => { const sf = sfxRef.current; if (!sf) return; sf.voice = !sf.voice; if (!sf.voice) sf.hush(); setVoice(sf.voice); write('voice', sf.voice) }
  const nudge = (dir: number) => { yawRef.current += dir * (zoomRef.current ? 1 : 5) }

  const topo = useMemo(() => (L ? contours(L, [0.3, 0.45, 0.6, 0.75, 0.9, 1.05]) : []), [L])
  const unlocked = (i: number) => i === 0 || stampsArr[i - 1] > 0
  const playing = screen === 'play' || screen === 'paused'
  const night = !!def?.night
  const wv = snap ? windVec({ windFrom: snap.windFrom, windKmh: snap.windKmh } as State) : null

  return (
    <div className={s.page} data-night={night && playing ? '1' : '0'}>
      <div className={s.desk}>
        <section className={s.cab} aria-label="View from your tower">
          <div ref={viewRef} className={s.view} onPointerDown={onViewDown} onPointerMove={onViewMove} onPointerUp={onViewUp} onPointerCancel={() => { drag.current = null }} />
          {failed3d && <p className={s.no3d}>This game needs WebGL, and this browser did not start it.</p>}
          <div className={s.hair} aria-hidden="true" />
          <div className={s.finder}>
            <span ref={readRef} className={s.read}>000°</span>
            <canvas ref={tapeRef} className={s.tape} aria-hidden="true" />
          </div>
          {playing && snap && (
            <div className={s.strip}>
              <div className={s.cell}><p className={s.k}>{mode === 'daily' ? 'Daily shift' : `Level ${levelIx + 1}`}</p><p className={s.v}>{def?.name}</p></div>
              <div className={s.cell}><p className={s.k}>Clock</p><p className={s.v}>{clock(snap.t)}</p></div>
              <div className={s.cell}><p className={s.k}>Burned</p><p className={s.v} data-hot={snap.acres > snap.limit * 0.75 ? '1' : '0'}>{acresText(snap.acres)}<span className={s.of}> / {acresText(snap.limit)} ac</span></p></div>
              {mode === 'daily' && <div className={s.cell}><p className={s.k}>Fires out</p><p className={s.v}>{snap.out}</p></div>}
              <div className={s.cell}><p className={s.k}>Crews free</p><p className={s.v}>{snap.free} of {snap.crews.length}</p></div>
            </div>
          )}
          {playing && (
            <div className={s.tools}>
              <button type="button" onClick={() => nudge(-1)} aria-label="Turn left">◀</button>
              <button type="button" className={s.take} onClick={bearingBtn}>Take bearing<kbd>Space</kbd></button>
              <button type="button" onClick={() => nudge(1)} aria-label="Turn right">▶</button>
              <button type="button" onClick={toggleZoom} aria-pressed={zoom}>{zoom ? 'Glass in' : 'Glass'}<kbd>Z</kbd></button>
            </div>
          )}
        </section>

        <section className={s.sheetMap} aria-label="Map sheet">
          <svg ref={mapRef} className={s.map} viewBox={`-1.2 -1.2 ${SIZE + 2.4} ${SIZE + 2.4}`} onPointerDown={onMap} role="img" aria-label="Map of the forest with towers, towns, crews and bearing lines">
            <rect x={0} y={0} width={SIZE} height={SIZE} className={s.mapBg} />
            {topo.map((c, i) => <path key={c.level} d={c.d} className={i % 3 === 2 ? s.index : s.contour} />)}
            {Array.from({ length: 9 }, (_, i) => i * 5).map((g) => (
              <g key={g} className={s.grid}>
                <line x1={g} y1={0} x2={g} y2={SIZE} /><line x1={0} y1={g} x2={SIZE} y2={g} />
                {g < SIZE && <text x={g + 0.3} y={-0.3}>{g}</text>}
              </g>
            ))}
            {snap && snap.fires.filter((f) => f.out).map((f) => (
              <circle key={'b' + f.id} cx={f.x} cy={SIZE - f.y} r={Math.max(0.15, f.rMax)} className={s.scar} />
            ))}
            {L && def?.towns.map((tn) => (
              <g key={tn.name}>
                <circle cx={tn.x} cy={SIZE - tn.y} r={TOWN_R} className={s.town} />
                <text x={tn.x + 0.9} y={SIZE - tn.y + 0.35} className={s.label}>{tn.name}</text>
              </g>
            ))}
            {L && snap && snap.lines.map((ln) => {
              const tw = L.towers[ln.tower]
              const e = lineEnd(tw.x, tw.y, ln.deg)
              return <line key={ln.id} x1={tw.x} y1={SIZE - tw.y} x2={e.x} y2={SIZE - e.y} className={ln.mine ? s.mine : s.radio} strokeDasharray={DASH[ln.tower] || undefined} />
            })}
            {snap && snap.fires.filter((f) => !f.out && f.worked).map((f) => (
              <g key={'f' + f.id}>
                <circle cx={f.x} cy={SIZE - f.y} r={Math.max(0.2, f.r)} className={s.fire} />
              </g>
            ))}
            {L && L.towers.map((tw, i) => (
              <g key={tw.name} transform={`translate(${tw.x} ${SIZE - tw.y})`}>
                <polygon points="0,-0.9 0.8,0.55 -0.8,0.55" className={i === 0 ? s.meTower : s.tower} />
                <text x={1} y={0.4} className={s.label}>{i === 0 ? 'You' : tw.name}</text>
              </g>
            ))}
            {snap && snap.crews.map((c) => (
              <g key={c.id} transform={`translate(${c.x} ${SIZE - c.y})`}>
                {c.state === 'drive' && <line x1={0} y1={0} x2={c.tx - c.x} y2={-(c.ty - c.y)} className={s.route} />}
                <rect x={-0.5} y={-0.5} width={1} height={1} className={c.state === 'idle' ? s.crewIdle : s.crew} />
                <text x={-0.27} y={0.33} className={s.crewN}>{c.id + 1}</text>
              </g>
            ))}
            {wv && snap && snap.windKmh > 0 && (
              <g transform={`translate(${SIZE - 3} ${3})`} className={s.wind}>
                <circle r={2} />
                <line x1={-wv.x * 1.6} y1={wv.y * 1.6} x2={wv.x * 1.6} y2={-wv.y * 1.6} />
                <polygon points="0,-0.7 0.45,0.3 -0.45,0.3" transform={`translate(${wv.x * 1.6} ${-wv.y * 1.6}) rotate(${snap.windFrom + 180})`} />
              </g>
            )}
            <rect x={0} y={0} width={SIZE} height={SIZE} className={s.frame} />
          </svg>
          <div className={s.radioLog} aria-live="polite">
            {log.length === 0 && <p className={s.quiet}>{playing ? 'Radio quiet. Watch for smoke.' : 'Radio log'}</p>}
            {log.slice().reverse().map((l) => (
              <p key={l.id} data-tone={l.tone}><span className={s.lt}>{clock(l.t)}</span><b>{l.who}</b> {l.text}</p>
            ))}
          </div>
          {playing && (
            <div className={s.btns}>
              <button type="button" onClick={() => go(screen === 'play' ? 'paused' : 'play')}>{screen === 'paused' ? 'Resume' : 'Pause'}<kbd>P</kbd></button>
              <button type="button" onClick={toggleVoice} aria-pressed={voice}>{voice ? 'Voice on' : 'Voice off'}<kbd>V</kbd></button>
              <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}<kbd>M</kbd></button>
            </div>
          )}
          {playing && snap && snap.windKmh > 0 && <p className={s.windText}>Wind from the {point(snap.windFrom)}, {Math.round(snap.windKmh)} km/h</p>}
        </section>
      </div>

      {screen === 'paused' && (
        <div className={s.overlay}><div className={s.card}>
          <h2 className={s.h2}>Paused</h2>
          <div className={s.actions}>
            <button type="button" autoFocus onClick={() => go('play')}>Resume</button>
            {mode === 'level' && <button type="button" onClick={() => startLevel(levelIx)}>Restart<kbd>R</kbd></button>}
            <button type="button" onClick={toTitle}>Quit to title</button>
          </div>
        </div></div>
      )}

      {screen === 'title' && (
        <div className={s.overlay}><div className={s.card}>
          <p className={s.kicker}>A fire lookout game</p>
          <h1 className={s.title}>Cross Bearing</h1>
          <p className={s.how}>You can see which way the smoke is, but not how far. Read its bearing, hear another tower's on the radio, and send a crew to where the lines cross.</p>
          <div className={s.actions}>
            <button type="button" autoFocus onClick={() => { sfxRef.current?.init(); go('levels') }}>Levels</button>
            <button type="button" onClick={startDaily}>Daily shift</button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
          </div>
          <p className={s.small}>Daily shift today: {dailyBest.date === today() && dailyBest.today >= 0 ? `${dailyBest.today} fires out` : 'not played'} · best {Math.max(0, dailyBest.best)} · streak {dailyBest.streak} day{dailyBest.streak === 1 ? '' : 's'}</p>
        </div></div>
      )}

      {screen === 'levels' && (
        <div className={s.overlay}><div className={`${s.card} ${s.wide}`}>
          <div className={s.listHead}><h2 className={s.h2}>Shift roster</h2><button type="button" onClick={toTitle}>Back</button></div>
          <table className={s.table}>
            <thead><tr><th>No.</th><th>Shift</th><th>New</th><th>Stamps</th></tr></thead>
            <tbody>
              {LEVELS.map((lv, i) => (
                <tr key={lv.name}>
                  <td>{i + 1}</td>
                  <td><button type="button" className={s.rowBtn} disabled={!unlocked(i)} onClick={() => startLevel(i)}>{lv.name}</button></td>
                  <td className={s.twist}>{lv.twist ?? ''}</td>
                  <td className={s.stamps}>{unlocked(i) ? stampText(stampsArr[i]) : 'locked'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={s.small}>Win a shift by putting every fire out under its acre limit. Burn less for more stamps.</p>
        </div></div>
      )}

      {screen === 'brief' && def && (
        <div className={s.overlay}><div className={s.card}>
          <p className={s.kicker}>{mode === 'daily' ? `Daily shift, ${today()}` : `Level ${levelIx + 1}${def.twist ? ` · new: ${def.twist}` : ''}`}</p>
          <h2 className={s.h2}>{def.name}</h2>
          <p className={s.how}>{def.teach}</p>
          {mode === 'level' && <p className={s.goal}>Put out {def.fires.length} fire{def.fires.length === 1 ? '' : 's'} with under {acresText(def.limit)} acres burned. Three stamps under {acresText(def.stamps[0])}.</p>}
          <p className={s.small}>Drag the view or use ← → to turn. Tap the smoke or press Space for a bearing. Tap the map to send the nearest free crew.</p>
          <div className={s.actions}>
            <button type="button" autoFocus onClick={() => { sfxRef.current?.init(); go('play') }}>Start shift</button>
            <button type="button" onClick={mode === 'daily' ? toTitle : () => go('levels')}>Back</button>
          </div>
        </div></div>
      )}

      {screen === 'end' && res && (
        <div className={s.overlay}><div className={s.card}>
          <p className={s.kicker}>{mode === 'daily' ? `Daily shift, ${today()}` : `Level ${levelIx + 1}`}</p>
          <h2 className={s.h2}>{mode === 'daily' ? `${res.out} fire${res.out === 1 ? '' : 's'} out` : res.win ? 'Shift over, all out' : 'Lost the shift'}</h2>
          <p className={s.how}>{mode === 'daily' ? `${res.why} You lasted ${clock(res.t)}.` : res.win ? `${stampText(res.stamps)}  ${acresText(res.acres)} acres burned in ${clock(res.t)}.` : res.why}</p>
          {mode === 'daily' && <p className={s.how}>Today's best {Math.max(0, dailyBest.today)} · all-time {Math.max(0, dailyBest.best)} · streak {dailyBest.streak}</p>}
          {res.newBest && <p className={s.goal}>New best.</p>}
          <div className={s.actions}>
            {mode === 'level' && res.win && levelIx + 1 < LEVELS.length && <button type="button" autoFocus onClick={() => startLevel(levelIx + 1)}>Next shift</button>}
            {mode === 'level' && <button type="button" autoFocus={!res.win} onClick={() => startLevel(levelIx)}>Try again<kbd>R</kbd></button>}
            {mode === 'daily' && <button type="button" autoFocus onClick={startDaily}>Play it again</button>}
            <button type="button" onClick={mode === 'daily' ? toTitle : () => go('levels')}>{mode === 'daily' ? 'Title' : 'Levels'}</button>
          </div>
        </div></div>
      )}
    </div>
  )
}
