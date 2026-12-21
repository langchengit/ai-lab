import { useCallback, useEffect, useRef, useState } from 'react'
import { LEVELS } from './levels'
import { compile, start, step, result, daily, rng, aheadBand, bandOf, cellOf, target, vmax, DT, NX, NZ, WX, WZ, idx, type Level, type State, type Ev, type Result } from './rules'
import { makeBot, decide, type Bot } from './bot'
import { Sfx } from './sfx'
import { createGame, type Game } from './game'
import s from './winter-road.module.css'

const KEY = 'ai-lab:winter-road:'
type Screen = 'title' | 'levels' | 'brief' | 'play' | 'paused' | 'end'
type Mode = 'level' | 'daily'
interface Progress { best: number[]; stamps: number[] }
interface DailyBest { date: string; today: number; all: number; streak: number; last: string }

function read<T>(k: string, fallback: T): T {
  try { const raw = localStorage.getItem(KEY + k); return raw ? (JSON.parse(raw) as T) : fallback } catch { return fallback }
}
function write(k: string, v: unknown) { try { localStorage.setItem(KEY + k, JSON.stringify(v)) } catch { /* storage off */ } }
function today() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date()) } catch { return new Date().toISOString().slice(0, 10) }
}
const daySeed = (d: string) => { let h = 2166136261; for (const c of d) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0 }
const yesterday = (d: string) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10) }
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`
const stampText = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)

interface Hud { name: string; leg: number; legs: number; loaded: boolean; clock: number; depth: number; ring: number; under: number; v: number; endless: boolean; phase: string; jolts: number }

// the speed dial: the needle, the red band where the ice rings here, and a pale band for the ice ahead
function drawDial(cv: HTMLCanvasElement, v: number, vc: number, ahead: { lo: number; hi: number } | null, vm: number, night: boolean) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const W = cv.clientWidth, H = cv.clientHeight
  if (!W || !H) return
  if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr) }
  const x = cv.getContext('2d')!
  x.setTransform(dpr, 0, 0, dpr, 0, 0)
  x.clearRect(0, 0, W, H)
  const cx = W / 2, cy = H * 0.9, R = Math.min(W * 0.46, H * 0.82)
  const MAXV = 80
  const ang = (q: number) => Math.PI + (Math.max(0, Math.min(MAXV, q)) / MAXV) * Math.PI
  const arc = (a: number, b: number, r0: number, r1: number, col: string) => {
    x.beginPath(); x.arc(cx, cy, r1, ang(a), ang(b)); x.arc(cx, cy, r0, ang(b), ang(a), true); x.closePath(); x.fillStyle = col; x.fill()
  }
  const ink = '#161616'
  if (ahead) arc(ahead.lo - bandOf(ahead.lo), ahead.hi + bandOf(ahead.hi), R * 0.56, R * 0.7, 'rgba(194,65,12,0.28)')
  if (vc > 0) { const bw = bandOf(vc); arc(vc - bw * 1.6, vc + bw * 1.6, R * 0.72, R * 0.98, 'rgba(194,65,12,0.35)'); arc(vc - bw * 0.7, vc + bw * 0.7, R * 0.72, R * 0.98, '#c2410c') }
  arc(vm, MAXV, R * 0.94, R * 0.98, ink)
  x.strokeStyle = ink; x.lineWidth = 1
  x.beginPath(); x.arc(cx, cy, R, Math.PI, 2 * Math.PI); x.stroke()
  x.font = `${Math.round(R * 0.11)}px "IBM Plex Mono", monospace`; x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle'
  for (let q = 0; q <= MAXV; q += 5) {
    const a = ang(q), long = q % 10 === 0
    x.lineWidth = long ? 1.6 : 0.8
    x.beginPath(); x.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); x.lineTo(cx + Math.cos(a) * R * (long ? 0.86 : 0.92), cy + Math.sin(a) * R * (long ? 0.86 : 0.92)); x.stroke()
    if (q % 20 === 0) x.fillText(String(q), cx + Math.cos(a) * R * 0.76, cy + Math.sin(a) * R * 0.76)
  }
  const a = ang(v)
  x.strokeStyle = ink; x.lineWidth = 2.6
  x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * R * 0.95, cy + Math.sin(a) * R * 0.95); x.stroke()
  x.beginPath(); x.arc(cx, cy, 4, 0, Math.PI * 2); x.fillStyle = ink; x.fill()
  x.font = `700 ${Math.round(R * 0.26)}px "Big Shoulders Display", sans-serif`
  x.fillText(String(Math.round(v)), cx, cy - R * 0.3)
  void night
}

function paintMini(L: Level): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = NX; c.height = NZ
  const x = c.getContext('2d')!
  const im = x.createImageData(NX, NZ)
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = idx(i, j), o = k * 4
    let r = 236, g = 232, b = 223
    if (L.pad[k]) { r = 185; g = 173; b = 148 }
    else if (L.lake[k]) { const t = Math.min(1, (L.vc[k] - 10) / 40); r = 221 - t * 120; g = 228 - t * 100; b = 227 - t * 40 }
    im.data[o] = r; im.data[o + 1] = g; im.data[o + 2] = b; im.data[o + 3] = 255
  }
  x.putImageData(im, 0, 0)
  return c
}
function drawMini(cv: HTMLCanvasElement, base: HTMLCanvasElement, L: Level, S: State) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const W = cv.clientWidth, H = cv.clientHeight
  if (!W || !H) return
  if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr) }
  const x = cv.getContext('2d')!
  x.setTransform(dpr, 0, 0, dpr, 0, 0)
  // crop to the lake
  const x0 = L.cx - L.a * 1.18, z0 = L.cz - L.b * 1.25, w = L.a * 2.36, h = L.b * 2.5
  const sc = Math.min(W / w, H / h)
  const ox = (W - w * sc) / 2, oz = (H - h * sc) / 2
  x.fillStyle = '#ece8df'; x.fillRect(0, 0, W, H)
  x.imageSmoothingEnabled = true
  x.drawImage(base, (x0 / WX) * NX, (z0 / WZ) * NZ, (w / WX) * NX, (h / WZ) * NZ, ox, oz, w * sc, h * sc)
  const P = (px: number, pz: number): [number, number] => [ox + (px - x0) * sc, oz + (pz - z0) * sc]
  x.fillStyle = '#22323d'
  for (let k = 0; k < S.dmg.length; k++) if (S.dmg[k] >= 1) { const i = k % NX, j = (k - i) / NX; const [px, pz] = P(i * 4, j * 4); x.fillRect(px, pz, Math.max(1, 4 * sc), Math.max(1, 4 * sc)) }
  const tg = target(L, S)
  const [tx, tz] = P(tg.x, tg.z)
  x.strokeStyle = '#d49a2a'; x.lineWidth = 2; x.strokeRect(tx - 4, tz - 4, 8, 8)
  const tr = S.truck
  const [px, pz] = P(tr.x, tr.z)
  x.save(); x.translate(px, pz); x.rotate(tr.h)
  x.fillStyle = '#c2410c'; x.beginPath(); x.moveTo(6, 0); x.lineTo(-4, -4); x.lineTo(-4, 4); x.closePath(); x.fill()
  x.restore()
  if (S.convoy) { const [qx, qz] = P(S.convoy.x, S.convoy.z); x.fillStyle = '#2856a3'; x.fillRect(qx - 2, qz - 2, 4, 4) }
  x.strokeStyle = '#161616'; x.lineWidth = 1; x.strokeRect(0.5, 0.5, W - 1, H - 1)
}

export default function WinterRoad() {
  const hostRef = useRef<HTMLDivElement>(null)
  const dialRef = useRef<HTMLCanvasElement>(null)
  const miniRef = useRef<HTMLCanvasElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [mode, setMode] = useState<Mode>('level')
  const modeRef = useRef<Mode>('level')
  const [levelIx, setLevelIx] = useState(0)
  const LRef = useRef<Level | null>(null)
  const SRef = useRef<State | null>(null)
  const miniBase = useRef<HTMLCanvasElement | null>(null)
  const demoRef = useRef<{ L: Level; S: State; B: Bot } | null>(null)
  const keys = useRef({ l: false, r: false, u: false, d: false })
  const touch = useRef({ l: false, r: false, u: false, d: false })
  const [hud, setHud] = useState<Hud | null>(null)
  const [progress, setProgress] = useState<Progress>({ best: LEVELS.map(() => 0), stamps: LEVELS.map(() => 0) })
  const [dailyBest, setDailyBest] = useState<DailyBest>({ date: '', today: 0, all: 0, streak: 0, last: '' })
  const [muted, setMuted] = useState(false)
  const [failed3d, setFailed3d] = useState(false)
  const [res, setRes] = useState<(Result & { newBest: boolean; daily: boolean }) | null>(null)
  const [teach, setTeach] = useState('')
  const [flash, setFlash] = useState('')
  const flashT = useRef(0)

  const go = useCallback((sc: Screen) => { screenRef.current = sc; setScreen(sc) }, [])

  const say = useCallback((t: string) => { setFlash(t); window.clearTimeout(flashT.current); flashT.current = window.setTimeout(() => setFlash(''), 1800) }, [])

  const finish = useCallback(() => {
    const L = LRef.current, S = SRef.current
    if (!L || !S) return
    const r = result(L, S)
    let newBest = false
    if (modeRef.current === 'daily') {
      const d = today()
      setDailyBest((o) => {
        const n = { ...o }
        if (n.date !== d) { n.streak = n.last === yesterday(d) ? n.streak + 1 : 1; n.date = d; n.today = 0; n.last = d }
        if (r.legs > n.today) { n.today = r.legs; newBest = true }
        n.all = Math.max(n.all, r.legs)
        write('daily', n)
        return n
      })
      setRes({ ...r, newBest: r.legs > 0 && newBest, daily: true })
    } else {
      setProgress((p) => {
        const n = { best: [...p.best], stamps: [...p.stamps] }
        if (r.ok) {
          const i = levelIx
          if (!n.best[i] || r.time < n.best[i]) { n.best[i] = Math.round(r.time * 10) / 10; newBest = true }
          n.stamps[i] = Math.max(n.stamps[i], r.stamps)
          write('progress', n)
        }
        return n
      })
      setRes({ ...r, newBest, daily: false })
    }
    window.setTimeout(() => go('end'), r.ok ? 900 : 1700)
  }, [go, levelIx])
  const finishRef = useRef(finish)
  useEffect(() => { finishRef.current = finish }, [finish])

  const handleEvents = useCallback((evs: Ev[]) => {
    const sfx = sfxRef.current
    const play = screenRef.current === 'play'
    for (const e of evs) {
      if (!sfx || !play) continue
      if (e.k === 'crack' && e.who >= 0) sfx.pew(e.lvl)
      else if (e.k === 'hole') sfx.hole()
      else if (e.k === 'jolt') { sfx.jolt(); say('Ridge too fast. The load took a jolt.') }
      else if (e.k === 'bump') sfx.bump()
      else if (e.k === 'wall') sfx.wall()
      else if (e.k === 'sink') sfx.sink()
      else if (e.k === 'deliver') { sfx.deliver(); const L = LRef.current; if (L && !L.def.endless && e.leg < L.def.legs) say(e.leg % 2 ? 'Unloaded. Head back empty.' : 'Loaded. Out you go.'); else if (L?.def.endless) say('Load ' + e.leg + ' in. Time added.') }
      else if (e.k === 'done') sfx.done()
      else if (e.k === 'late') sfx.late()
    }
    if (play && evs.some((e) => e.k === 'done' || e.k === 'sink' || e.k === 'late')) finishRef.current()
  }, [say])

  // ---- setup and the main loop ----
  useEffect(() => {
    setProgress((p) => { const r = read<Progress>('progress', p); return { best: LEVELS.map((_, i) => r.best?.[i] ?? 0), stamps: LEVELS.map((_, i) => r.stamps?.[i] ?? 0) } })
    setDailyBest((o) => read<DailyBest>('daily', o))
    const m = read<boolean>('muted', false)
    setMuted(m)
    const sfx = new Sfx(); sfx.muted = m; sfxRef.current = sfx
    const host = hostRef.current
    if (!host) return
    let game: Game
    try { game = createGame(host) } catch { setFailed3d(true); return }
    gameRef.current = game
    const L = compile(LEVELS[5])
    const S = start(L)
    demoRef.current = { L, S, B: makeBot(0, rng(3)) }
    LRef.current = L; SRef.current = S
    game.load(L, S)
    miniBase.current = paintMini(L)

    let raf = 0, last = performance.now(), acc = 0, hudT = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      const sc = screenRef.current
      const Lc = LRef.current, Sc = SRef.current
      if (!Lc || !Sc) return
      const evs: Ev[] = []
      const playing = sc === 'play' || sc === 'end'
      const demo = demoRef.current && demoRef.current.S === Sc ? demoRef.current : null
      if (sc !== 'paused') {
        acc += dt
        while (acc >= DT) {
          acc -= DT
          let input = { steer: 0, throttle: 0 }
          if (demo) {
            input = decide(Lc, Sc, demo.B, DT)
            if (Sc.phase === 'sunk' || Sc.phase === 'late' || Sc.phase === 'done' || Sc.leg > 3) {
              const nS = start(Lc); demo.S = nS; demo.B = makeBot(0, rng(Math.floor(now))); SRef.current = nS; gameRef.current?.load(Lc, nS); break
            }
          } else if (sc === 'play') {
            const k = keys.current, t = touch.current
            const l = k.l || t.l, r = k.r || t.r, u = k.u || t.u, d = k.d || t.d
            input = { steer: (r ? 1 : 0) - (l ? 1 : 0), throttle: u && !d ? 1 : d ? -1 : 0 }
          }
          step(Lc, Sc, input, DT)
          if (Sc.events.length) { evs.push(...Sc.events); Sc.events.length = 0 }
        }
      }
      const Sn = SRef.current!
      game.frame(Sn, sc === 'paused' ? 0 : dt, evs, demo ? 'title' : 'play')
      if (!demo) handleEvents(evs)
      const on = playing && !demo && (Sn.phase === 'drive' || Sn.phase === 'turn' || Sn.phase === 'unload')
      sfx.drive(Sn.truck.v, Sn.stress, on && sc === 'play')
      if (!demo && (sc === 'play' || sc === 'paused')) {
        const k = cellOf(Sn.truck.x, Sn.truck.z)
        const onIce = k >= 0 && Lc.lake[k] && !Lc.pad[k]
        if (dialRef.current) drawDial(dialRef.current, Sn.truck.v, onIce ? Lc.vc[k] : 0, aheadBand(Lc, Sn.truck.x, Sn.truck.z, Sn.truck.h), vmax(Sn.truck.loaded), !!Lc.def.night)
        if (miniRef.current && miniBase.current) drawMini(miniRef.current, miniBase.current, Lc, Sn)
        hudT -= dt
        if (hudT <= 0) {
          hudT = 0.12
          setHud({
            name: Lc.def.name, leg: Sn.leg, legs: Lc.def.legs, loaded: Sn.truck.loaded, clock: Sn.clock, endless: !!Lc.def.endless,
            depth: onIce ? Lc.depth[k] : 0, ring: onIce ? Lc.vc[k] : 0, under: Sn.under, v: Sn.truck.v, phase: Sn.phase, jolts: Sn.jolts,
          })
        }
      }
    }
    raf = requestAnimationFrame(loop)
    const onVis = () => { if (document.hidden && screenRef.current === 'play') go('paused') }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', onVis)
      window.clearTimeout(flashT.current)
      game.dispose()
      sfx.dispose()
      gameRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const begin = useCallback((m: Mode, i: number) => {
    sfxRef.current?.init()
    const def = m === 'daily' ? daily(daySeed(today())) : LEVELS[i]
    const L = compile(def)
    const S = start(L)
    LRef.current = L; SRef.current = S; demoRef.current = null
    modeRef.current = m; setMode(m); setLevelIx(i)
    miniBase.current = paintMini(L)
    gameRef.current?.load(L, S)
    setRes(null); setFlash(''); setTeach(def.teach)
    keys.current = { l: false, r: false, u: false, d: false }; touch.current = { l: false, r: false, u: false, d: false }
    go('play')
  }, [go])

  const brief = useCallback((i: number) => { sfxRef.current?.init(); sfxRef.current?.tick(); setLevelIx(i); go('brief') }, [go])
  const toTitle = useCallback(() => {
    const d = demoRef.current
    if (d) { const S = start(d.L); d.S = S; d.B = makeBot(0, rng(7)); LRef.current = d.L; SRef.current = S; gameRef.current?.load(d.L, S) }
    go('title')
  }, [go])
  const toggleMute = useCallback(() => {
    setMuted((m) => { const n = !m; sfxRef.current?.setMuted(n); write('muted', n); return n })
  }, [])

  // ---- keyboard ----
  useEffect(() => {
    const set = (e: KeyboardEvent, v: boolean) => {
      const k = e.key.toLowerCase()
      const map: Record<string, 'l' | 'r' | 'u' | 'd'> = { arrowleft: 'l', a: 'l', arrowright: 'r', d: 'r', arrowup: 'u', w: 'u', arrowdown: 'd', s: 'd', ' ': 'd' }
      const m = map[k]
      if (m && screenRef.current === 'play') { keys.current[m] = v; e.preventDefault() }
      return k
    }
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      const k = set(e, true)
      if (e.repeat) return
      if (k === 'm') toggleMute()
      else if (k === 'p' || k === 'escape') {
        if (screenRef.current === 'play') go('paused')
        else if (screenRef.current === 'paused') go('play')
      } else if (k === 'r' && (screenRef.current === 'play' || screenRef.current === 'paused' || screenRef.current === 'end')) begin(modeRef.current, levelIx)
      else if (k === 'enter' && screenRef.current === 'brief') begin('level', levelIx)
    }
    const up = (e: KeyboardEvent) => { set(e, false) }
    const blur = () => { keys.current = { l: false, r: false, u: false, d: false } }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur) }
  }, [begin, go, levelIx, toggleMute])

  const pad = (k: 'l' | 'r' | 'u' | 'd', label: string, cls: string) => (
    <button type="button" className={`${s.pad} ${cls}`} aria-label={label}
      onPointerDown={(e) => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); touch.current[k] = true }}
      onPointerUp={() => { touch.current[k] = false }} onPointerCancel={() => { touch.current[k] = false }} onPointerLeave={() => { touch.current[k] = false }}
      onContextMenu={(e) => e.preventDefault()}>
      <span>{label}</span>
    </button>
  )

  const unlocked = (i: number) => i === 0 || progress.stamps[i - 1] > 0
  const L = LEVELS[levelIx]
  const totalStamps = progress.stamps.reduce((a, b) => a + b, 0)
  const nextIx = levelIx + 1 < LEVELS.length ? levelIx + 1 : -1

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} />
      {failed3d && <p className={s.no3d}>This game needs WebGL, and this browser did not start it.</p>}

      {(screen === 'play' || screen === 'paused') && hud && (
        <div className={s.hud}>
          <div className={s.ticket}>
            <div className={s.cell}><p className={s.k}>{mode === 'daily' ? 'Daily haul' : `Road ${levelIx + 1}`}</p><p className={s.v}>{hud.name}</p></div>
            <div className={s.cell}><p className={s.k}>{hud.endless ? 'Loads in' : 'Leg'}</p><p className={s.v}>{hud.endless ? hud.leg : `${Math.min(hud.leg + 1, hud.legs)} / ${hud.legs}`}</p></div>
            <div className={s.cell}><p className={s.k}>Truck</p><p className={s.v}>{hud.loaded ? 'Loaded' : 'Empty'}</p></div>
            <div className={s.cell}><p className={s.k}>Shift left</p><p className={s.v} data-bad={hud.clock < 15 ? 1 : 0}>{mmss(hud.clock)}</p></div>
          </div>
          <div className={s.gauge}>
            <canvas ref={dialRef} className={s.dial} aria-label={`Speed ${Math.round(hud.v)} km/h${hud.ring ? `, ice rings at ${Math.round(hud.ring)}` : ''}`} role="img" />
            <dl className={s.read}>
              <div><dt>Rings at</dt><dd>{hud.ring ? `${Math.round(hud.ring)} km/h` : 'landing'}</dd></div>
              <div><dt>Depth</dt><dd>{hud.depth ? `${hud.depth.toFixed(1)} m` : '-'}</dd></div>
              <div><dt>Ice under you</dt><dd><span className={s.bar}><i style={{ width: `${Math.round(hud.under * 100)}%` }} data-bad={hud.under > 0.6 ? 1 : 0} /></span></dd></div>
            </dl>
          </div>
          <div className={s.mini}><canvas ref={miniRef} aria-label="Lake map" role="img" /></div>
          <div className={s.btns}>
            <button type="button" onClick={() => go(screen === 'paused' ? 'play' : 'paused')}>{screen === 'paused' ? 'Resume' : 'Pause'}<kbd>P</kbd></button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}<kbd>M</kbd></button>
          </div>
          {teach && hud.leg === 0 && hud.v < 1 && screen === 'play' && <p className={s.teach}>{teach}</p>}
          {flash && <p className={s.flash}>{flash}</p>}
          <div className={s.pads}>
            <div>{pad('l', 'Left', s.pl)}{pad('r', 'Right', s.pr)}</div>
            <div>{pad('d', 'Brake', s.pb)}{pad('u', 'Gas', s.pg)}</div>
          </div>
        </div>
      )}

      {screen === 'paused' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>Paused</p>
            <h2 className={s.h2}>{mode === 'daily' ? 'Daily haul' : L.name}</h2>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => go('play')}>Resume</button>
              <button type="button" onClick={() => begin(mode, levelIx)}>Restart<kbd>R</kbd></button>
              <button type="button" onClick={() => go('levels')}>Roads</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'title' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>Winter road permit · season 2026-27</p>
            <h1 className={s.title}>Winter Road</h1>
            <p className={s.lede}>Haul freight across frozen lakes. Every lake has a speed at which its ice rings and breaks under you.</p>
            <p className={s.how}>Arrows or WASD to drive (touch pads on a phone), P to pause. Keep the needle out of the red, and stop on the landing to unload.</p>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => { const i = progress.stamps.findIndex((n) => n === 0); brief(i < 0 ? 0 : i) }}>{totalStamps ? 'Continue' : 'Start'}</button>
              <button type="button" onClick={() => { sfxRef.current?.init(); go('levels') }}>Roads</button>
              <button type="button" onClick={() => begin('daily', 0)}>Daily haul</button>
              <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
            </div>
            <p className={s.foot}>{totalStamps} of {LEVELS.length * 3} stamps · daily best {dailyBest.date === today() ? dailyBest.today : 0} loads, all time {dailyBest.all}{dailyBest.streak > 1 ? `, ${dailyBest.streak} day streak` : ''}</p>
          </div>
        </div>
      )}

      {screen === 'levels' && (
        <div className={s.overlay}>
          <div className={`${s.sheet} ${s.wide}`}>
            <div className={s.listHead}><h2 className={s.h2}>Roads</h2><button type="button" onClick={toTitle}>Back</button></div>
            <table className={s.table}>
              <thead><tr><th>No.</th><th>Road</th><th className={s.hideS}>New</th><th>Loads</th><th>Best</th><th>Stamps</th></tr></thead>
              <tbody>
                {LEVELS.map((d, i) => (
                  <tr key={d.name}>
                    <td>{i + 1}</td>
                    <td><button type="button" className={s.rowBtn} disabled={!unlocked(i)} onClick={() => brief(i)}>{d.name}</button>{d.twist && <span className={s.twistS}>{d.twist}</span>}</td>
                    <td className={s.hideS}>{d.twist ?? ''}</td>
                    <td>{d.legs}</td>
                    <td>{progress.best[i] ? mmss(progress.best[i]) : '-'}</td>
                    <td className={s.marks}>{stampText(progress.stamps[i])}</td>
                  </tr>
                ))}
                <tr>
                  <td>D</td>
                  <td><button type="button" className={s.rowBtn} onClick={() => begin('daily', 0)}>Daily haul</button></td>
                  <td className={s.hideS}>New lake each day</td>
                  <td>-</td>
                  <td>{dailyBest.date === today() ? dailyBest.today : 0}</td>
                  <td>best {dailyBest.all}</td>
                </tr>
              </tbody>
            </table>
            <p className={s.foot}>Three stamps for beating the par time. A road opens when the one before it is done.</p>
          </div>
        </div>
      )}

      {screen === 'brief' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>Road {levelIx + 1} of {LEVELS.length}{L.twist ? ` · new: ${L.twist}` : ''}</p>
            <h2 className={s.h2}>{L.name}</h2>
            <p className={s.lede}>{L.teach}</p>
            <dl className={s.facts}>
              <div><dt>Loads</dt><dd>{L.legs === 1 ? 'one way' : `${L.legs} legs, out loaded and back empty`}</dd></div>
              <div><dt>Shift</dt><dd>{mmss(L.time)}</dd></div>
              <div><dt>Par</dt><dd>{mmss(L.par)}</dd></div>
              {L.convoy && <div><dt>Convoy</dt><dd>{L.convoy} s behind</dd></div>}
              {L.thaw && <div><dt>Thaw</dt><dd>{Math.round(L.thaw * 100)}% weaker per minute</dd></div>}
            </dl>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => begin('level', levelIx)}>Drive<kbd>Enter</kbd></button>
              <button type="button" onClick={() => go('levels')}>Roads</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'end' && res && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            {res.daily ? (
              <>
                <p className={s.kicker}>Daily haul · {today()}</p>
                <h2 className={s.h2}>{res.legs} {res.legs === 1 ? 'load' : 'loads'} in</h2>
                <p className={s.lede}>{res.why}</p>
                <p className={s.how}>{res.newBest ? 'Your best today.' : `Best today: ${dailyBest.today}.`} All time: {dailyBest.all}.</p>
              </>
            ) : res.ok ? (
              <>
                <p className={s.kicker}>Road {levelIx + 1} · delivered</p>
                <h2 className={s.h2}>{L.name}</h2>
                <p className={s.stamp} aria-label={`${res.stamps} of 3 stamps`}>{stampText(res.stamps)}</p>
                <p className={s.lede}>Time {mmss(res.time)}, par {mmss(L.par)}.{res.newBest ? ' New best.' : ''}</p>
              </>
            ) : (
              <>
                <p className={s.kicker}>Road {levelIx + 1} · not delivered</p>
                <h2 className={s.h2}>{L.name}</h2>
                <p className={s.lede}>{res.why}</p>
                <p className={s.how}>Loads in: {res.legs} of {L.legs}.</p>
              </>
            )}
            <div className={s.actions}>
              {!res.daily && res.ok && nextIx >= 0 && <button type="button" className={s.primary} onClick={() => brief(nextIx)}>Next road</button>}
              <button type="button" className={res.ok && !res.daily && nextIx >= 0 ? '' : s.primary} onClick={() => begin(mode, levelIx)}>Again<kbd>R</kbd></button>
              <button type="button" onClick={() => go('levels')}>Roads</button>
              <button type="button" onClick={toTitle}>Title</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
