import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LEVELS } from './levels'
import {
  compile, start, clone, preview, place, park, pump, canPark, pumpOk, hydro, voyage, unload, finish, stuck, legalStacks,
  openStart, openSail, openScore, rng, PORTS, PORT_CODE, LEVEL_SHARE, bayOf, rowOf,
  type Level, type State, type Result, type Why, type Box, type Open, type Voyage,
} from './rules'
import { decide, apply } from './bot'
import { Sfx } from './sfx'
import { createGame, type Game } from './game'
import s from './even-keel.module.css'

const KEY = 'ai-lab:even-keel:'
type Screen = 'title' | 'levels' | 'brief' | 'play' | 'paused' | 'sail' | 'end'
type Mode = 'level' | 'open'
interface Progress { stars: number[]; best: number[] }
interface OpenBest { date: string; today: number; all: number; streak: number; last: string }

function read<T>(k: string, fallback: T): T {
  try { const raw = localStorage.getItem(KEY + k); return raw ? (JSON.parse(raw) as T) : fallback } catch { return fallback }
}
function write(k: string, v: unknown) { try { localStorage.setItem(KEY + k, JSON.stringify(v)) } catch { /* storage off */ } }
function today() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date()) } catch { return new Date().toISOString().slice(0, 10) }
}
const daySeed = (d: string) => { let h = 2166136261; for (const c of d) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0 }
const marks = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)
const side = (deg: number) => (Math.abs(deg) < 0.05 ? 'upright' : `${Math.abs(deg).toFixed(1)}° ${deg > 0 ? 'stbd' : 'port'}`)
const trimText = (m: number) => (Math.abs(m) < 0.005 ? 'even' : `${Math.abs(m).toFixed(2)} m by the ${m > 0 ? 'head' : 'stern'}`)
const PORT_CSS = ['#c2410c', '#2856a3', '#d49a2a', '#1f6f4a']
const WHY: Record<Exclude<Why, null>, string> = {
  full: 'That stack is full.', plug: 'Reefers need a stack with power.', haz: 'It would touch another hazard box.',
  heel: 'She would heel past the limit.', trim: 'She would trim past the limit.', gm: 'She would be too tender (GM too low).',
}

function Chip({ b, big }: { b: Box | null; big?: boolean }) {
  if (!b) return <span className={s.chipEmpty} aria-label="empty">·</span>
  return (
    <span className={big ? s.chipBig : s.chip} style={{ background: PORT_CSS[b.port] }} title={`${b.w} t to ${PORTS[b.port]}${b.kind !== 'dry' ? ', ' + b.kind : ''}`}>
      <span>{b.w}</span>
      {b.kind === 'reefer' && <i className={s.reef} aria-label="reefer" />}
      {b.kind === 'haz' && <i className={s.haz} aria-label="hazard" />}
    </span>
  )
}

function Gauge({ heel, ghost, limit, wind }: { heel: number; ghost: number | null; limit: number; wind: number }) {
  // an inclinometer: 0 at the top, ±6 degrees across the arc
  const R = 54, span = 6
  const ang = (d: number) => (Math.max(-span, Math.min(span, d)) / span) * 70
  const pt = (d: number, r: number) => { const a = ((ang(d) - 90) * Math.PI) / 180; return [Math.cos(a) * r, Math.sin(a) * r + 64] }
  const ticks = []
  for (let d = -span; d <= span; d++) {
    const [x1, y1] = pt(d, R), [x2, y2] = pt(d, d % 2 === 0 ? R - 8 : R - 4)
    ticks.push(<line key={d} x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeWidth={d === 0 ? 1.6 : 0.8} />)
  }
  const lim = [-limit, limit].map((d) => { const [x1, y1] = pt(d, R + 2), [x2, y2] = pt(d, R - 12); return <line key={d} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#b3261e" strokeWidth={2.4} /> })
  const needle = (d: number, dash?: boolean) => { const [x, y] = pt(d, R - 3); return <line x1={0} y1={64} x2={x} y2={y} stroke={dash ? '#1b2a4a' : 'currentColor'} strokeWidth={dash ? 1.4 : 2.2} strokeDasharray={dash ? '3 2' : undefined} /> }
  const [wx, wy] = pt(wind, R + 8)
  return (
    <svg viewBox="-66 0 132 72" className={s.gauge} role="img" aria-label={`Heel ${side(heel)}, limit ${limit} degrees`}>
      <path d={`M ${pt(-span, R).join(' ')} A ${R} ${R} 0 0 1 ${pt(span, R).join(' ')}`} fill="none" stroke="currentColor" strokeWidth={0.8} />
      {ticks}{lim}
      {wind !== 0 && <polygon points={`${wx},${wy} ${wx - 3},${wy - 5} ${wx + 3},${wy - 5}`} fill="#1b2a4a" />}
      {ghost !== null && needle(ghost, true)}
      {needle(heel)}
      <circle cx={0} cy={64} r={3} fill="currentColor" />
      <text x={-60} y={70} fontSize={7} fill="currentColor">P</text>
      <text x={55} y={70} fontSize={7} fill="currentColor">S</text>
    </svg>
  )
}

export default function EvenKeel() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [mode, setMode] = useState<Mode>('level')
  const modeRef = useRef<Mode>('level')
  const [levelIx, setLevelIx] = useState(0)
  const LRef = useRef<Level | null>(null)
  const stRef = useRef<State | null>(null)
  const histRef = useRef<State[]>([])
  const openRef = useRef<Open | null>(null)
  // a snapshot of the mutable game objects for rendering; bump() refreshes it after every change
  const [snap, setSnap] = useState<{ L: Level | null; st: State | null; open: Open | null; hist: number; n: number }>({ L: null, st: null, open: null, hist: 0, n: 0 })
  const bump = useCallback(() => setSnap((p) => ({ L: LRef.current, st: stRef.current, open: openRef.current, hist: histRef.current.length, n: p.n + 1 })), [])
  const [cursor, setCursor] = useState(0)
  const cursorRef = useRef(0)
  const [hover, setHover] = useState<number | null>(null)
  const armedRef = useRef<number | null>(null)
  const [msg, setMsg] = useState<string>('')
  const [progress, setProgress] = useState<Progress>({ stars: LEVELS.map(() => 0), best: LEVELS.map(() => 0) })
  const [openBest, setOpenBest] = useState<OpenBest>({ date: '', today: 0, all: 0, streak: 0, last: '' })
  const [muted, setMuted] = useState(false)
  const [failed3d, setFailed3d] = useState(false)
  const [result, setResult] = useState<(Result & { newBest: boolean }) | null>(null)
  const [openEnd, setOpenEnd] = useState<{ score: number; calls: number; delivered: number; restows: number; why: string; newBest: boolean } | null>(null)
  const [sailLeg, setSailLeg] = useState<{ text: string; bad: boolean } | null>(null)
  const timers = useRef<number[]>([])
  const demoRef = useRef<{ L: Level; st: State; r: () => number } | null>(null)

  const go = useCallback((sc: Screen) => { screenRef.current = sc; setScreen(sc) }, [])
  const clearTimers = () => { for (const t of timers.current) window.clearTimeout(t); timers.current = [] }
  const later = (ms: number, f: () => void) => { timers.current.push(window.setTimeout(f, ms)) }

  // ---- drawing ----
  const draw = useCallback(() => {
    const g = gameRef.current, L = LRef.current, st = stRef.current
    if (!g || !L || !st) return
    const c = cursorRef.current
    const pv = st.cur ? preview(L, st, c) : null
    const playing = screenRef.current === 'play' || screenRef.current === 'title' || screenRef.current === 'paused'
    g.sync(st, c, !pv || !pv.why, !!st.cur && playing)
    if (screenRef.current !== 'sail') {
      const h = hydro(L, st.stacks, st.ballast, false)
      g.setAngles(h.heel, h.trim)
    }
  }, [])

  // ---- setup ----
  useEffect(() => {
    setProgress((p) => {
      const r = read<Progress>('progress', p)
      return { stars: LEVELS.map((_, i) => r.stars?.[i] ?? 0), best: LEVELS.map((_, i) => r.best?.[i] ?? 0) }
    })
    setOpenBest((o) => read<OpenBest>('open', o))
    const m = read<boolean>('muted', false)
    setMuted(m)
    const sfx = new Sfx()
    sfx.muted = m
    sfxRef.current = sfx
    const host = hostRef.current
    if (!host) return
    let game: Game
    try {
      game = createGame(host, {
        onPick: (stack) => pickStack(stack, true),
        onHover: (stack) => { if (stack !== null && screenRef.current === 'play') moveCursor(stack) },
      })
    } catch {
      setFailed3d(true)
      return
    }
    gameRef.current = game
    // title demo: the bot loads the Coastal run in the background
    const L = compile(LEVELS[5])
    demoRef.current = { L, st: start(L), r: rng(5) }
    LRef.current = L
    stRef.current = demoRef.current.st
    game.load(L)
    draw()
    const id = window.setInterval(() => {
      const d = demoRef.current
      if (!d || (screenRef.current !== 'title' && screenRef.current !== 'levels')) return
      if (LRef.current !== d.L) return
      if (!d.st.cur || stuck(d.L, d.st)) { d.st = start(d.L); stRef.current = d.st; draw(); return }
      const a = decide(d.L, d.st, 0.05, d.r)
      if (a) {
        if (a.t === 'place') { cursorRef.current = a.s; draw(); window.setTimeout(() => { if (LRef.current === d.L && stRef.current === d.st) { apply(d.L, d.st, a); draw() } }, 350) }
        else { apply(d.L, d.st, a); draw() }
      }
    }, 1100)
    return () => {
      window.clearInterval(id)
      clearTimers()
      game.dispose()
      gameRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const moveCursor = useCallback((c: number) => {
    if (cursorRef.current === c) return
    cursorRef.current = c
    setCursor(c)
    armedRef.current = null
    sfxRef.current?.move()
    draw()
  }, [draw])

  // ---- starting things ----
  const beginLevel = useCallback((i: number) => {
    clearTimers()
    sfxRef.current?.init()
    const L = compile(LEVELS[i])
    LRef.current = L
    stRef.current = start(L)
    histRef.current = []
    openRef.current = null
    modeRef.current = 'level'; setMode('level')
    setLevelIx(i)
    cursorRef.current = Math.floor(L.def.rows / 2); setCursor(cursorRef.current)
    setMsg(''); setResult(null); setSailLeg(null)
    gameRef.current?.setSea(false)
    gameRef.current?.load(L)
    go('play')
    draw(); bump()
  }, [bump, draw, go])

  const beginOpen = useCallback(() => {
    clearTimers()
    sfxRef.current?.init()
    const o = openStart(daySeed(today()))
    openRef.current = o
    LRef.current = o.L
    stRef.current = o.st
    histRef.current = []
    modeRef.current = 'open'; setMode('open')
    cursorRef.current = 1; setCursor(1)
    setMsg(''); setOpenEnd(null); setSailLeg(null)
    gameRef.current?.setSea(false)
    gameRef.current?.load(o.L)
    go('play')
    draw(); bump()
  }, [bump, draw, go])

  // ---- sailing ----
  const sailLevel = useCallback(() => {
    const L = LRef.current!, st = stRef.current!
    const v: Voyage = voyage(L, st.stacks, st.ballast)
    const res = finish(L, st)
    const sfx = sfxRef.current, g = gameRef.current
    go('sail')
    draw()
    sfx?.horn()
    g?.setSea(true)
    let stacks = st.stacks
    v.legs.forEach((leg, p) => {
      later(400 + p * 2300, () => {
        g?.setAngles(leg.h.heel, leg.h.trim)
        const parts = [`heel ${side(leg.h.heel)}`]
        if (L.trimOn) parts.push(`trim ${trimText(leg.h.trim)}`)
        if (L.def.stability) parts.push(`GM ${leg.h.gm.toFixed(2)} m`)
        setSailLeg({ text: `Passage to ${PORTS[p]}: ${parts.join(', ')}`, bad: !!leg.why })
        if (leg.h.heel !== 0 && Math.abs(leg.h.heel) > L.def.heel * 0.6) sfx?.creak()
      })
      if (v.failLeg >= 0 && p >= v.failLeg) return
      later(400 + p * 2300 + 1500, () => {
        const u = unload(stacks, p)
        stacks = u.stacks
        g?.sync({ ...st, stacks, cur: null }, cursorRef.current, true, false)
        sfx?.lift()
      })
    })
    const n = v.failLeg >= 0 ? v.failLeg + 1 : v.legs.length
    later(400 + n * 2300 - (v.failLeg >= 0 ? 700 : 300), () => {
      g?.setSea(false)
      const i = LEVELS.indexOf(L.def)
      let newBest = false
      if (res.pass && i >= 0) {
        setProgress((pr) => {
          const nx = { stars: pr.stars.slice(), best: pr.best.slice() }
          if (res.stars > nx.stars[i]) nx.stars[i] = res.stars
          if (res.score > nx.best[i]) { nx.best[i] = res.score; newBest = true }
          write('progress', nx)
          return nx
        })
        sfx?.pass()
      } else { sfx?.fail(); g?.shake(0.4) }
      setResult({ ...res, newBest })
      go('end')
    })
  }, [draw, go])

  const sailOpen = useCallback(() => {
    const o = openRef.current!
    const g = gameRef.current, sfx = sfxRef.current
    const before = clone(o.st)
    go('sail')
    draw()
    sfx?.horn()
    g?.setSea(true)
    const out = openSail(o)
    g?.setAngles(out.h.heel, out.h.trim)
    setSailLeg({ text: `Passage to ${PORTS[out.why ? (o.port + 1) % 4 : o.port]}: heel ${side(out.h.heel)}, trim ${trimText(out.h.trim)}, GM ${out.h.gm.toFixed(2)} m`, bad: !!out.why })
    // keep drawing the old cargo until we arrive
    g?.sync(before, cursorRef.current, true, false)
    later(1900, () => {
      g?.setSea(false)
      if (o.over) {
        sfx?.fail(); g?.shake(0.4)
        endOpen(o.over)
        return
      }
      sfx?.lift()
      setSailLeg(null)
      setMsg(`Called at ${PORTS[o.port]}: ${out.off} boxes off${out.restows ? `, ${out.restows} restowed` : ''}.`)
      go('play')
      draw(); bump()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bump, draw, go])

  const endOpen = useCallback((why: string) => {
    const o = openRef.current!
    const score = openScore(o)
    const d = today()
    let newBest = false
    setOpenBest((ob) => {
      const nx = { ...ob }
      if (nx.date !== d) { nx.date = d; nx.today = 0 }
      if (score > nx.today) { nx.today = score; newBest = true }
      if (score > nx.all) nx.all = score
      if (nx.last !== d) {
        const y = new Date(Date.parse(d + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10)
        nx.streak = nx.last === y ? nx.streak + 1 : 1
        nx.last = d
      }
      write('open', nx)
      return nx
    })
    setOpenEnd({ score, calls: o.call, delivered: o.delivered, restows: o.restows, why, newBest })
    go('end')
  }, [go])

  // ---- moves ----
  const afterMove = useCallback(() => {
    const L = LRef.current!, st = stRef.current!
    draw(); bump()
    if (!st.cur) {
      if (modeRef.current === 'level') later(500, sailLevel)
      else later(500, sailOpen)
      return
    }
    if (stuck(L, st)) {
      if (modeRef.current === 'open') { later(600, () => endOpen('No legal slot for the box on the hook.')); return }
      setMsg('No stack will take this box. Undo (Z) and plan again.')
    }
  }, [bump, draw, endOpen, sailLevel, sailOpen])

  const pushHist = () => { if (stRef.current && modeRef.current === 'level') histRef.current.push(clone(stRef.current)) }

  const drop = useCallback((stack: number) => {
    const L = LRef.current, st = stRef.current
    if (!L || !st || !st.cur || screenRef.current !== 'play') return
    const pv = preview(L, st, stack)
    if (pv.why) {
      setMsg(WHY[pv.why] + (pv.why === 'heel' ? ` (${side(pv.h.heel)}, limit ${L.def.heel}°)` : ''))
      sfxRef.current?.deny()
      return
    }
    const w = st.cur.w
    pushHist()
    place(L, st, stack)
    setMsg('')
    sfxRef.current?.land(w)
    gameRef.current?.shake(0.05 + w / 200)
    afterMove()
  }, [afterMove])

  const pickStack = useCallback((stack: number, fromTouch: boolean) => {
    if (screenRef.current !== 'play') return
    if (fromTouch && cursorRef.current !== stack && armedRef.current !== stack) {
      moveCursor(stack)
      armedRef.current = stack
      // a mouse click drops at once; a tap first aims, then drops on the second tap
      if (!matchMedia('(pointer: coarse)').matches) drop(stack)
      return
    }
    drop(stack)
  }, [drop, moveCursor])

  const doPark = useCallback(() => {
    const L = LRef.current, st = stRef.current
    if (!L || !st || screenRef.current !== 'play' || !canPark(L, st)) return
    pushHist(); park(L, st); sfxRef.current?.park(); setMsg(''); afterMove()
  }, [afterMove])

  const doPump = useCallback((d: 1 | -1) => {
    const L = LRef.current, st = stRef.current
    if (!L || !st || screenRef.current !== 'play') return
    if (!pumpOk(L, st, d)) { sfxRef.current?.deny(); setMsg(st.pumps ? 'That pump would heel her past the limit.' : 'No pumps left.'); return }
    pushHist(); pump(L, st, d); sfxRef.current?.pump(); setMsg(''); afterMove()
  }, [afterMove])

  const doUndo = useCallback(() => {
    if (modeRef.current !== 'level') return
    const prev = histRef.current.pop()
    if (!prev) return
    clearTimers()
    const undos = (stRef.current?.undos ?? 0) + 1
    stRef.current = { ...prev, undos }
    sfxRef.current?.undo()
    setMsg(''); setResult(null); setSailLeg(null)
    gameRef.current?.setSea(false)
    go('play')
    draw(); bump()
  }, [bump, draw, go])

  const togglePause = useCallback(() => {
    if (screenRef.current === 'play') { go('paused'); gameRef.current?.pause(true) }
    else if (screenRef.current === 'paused') { go('play'); gameRef.current?.pause(false) }
  }, [go])

  const toggleMute = useCallback(() => {
    setMuted((m) => { const n = !m; sfxRef.current?.setMuted(n); write('muted', n); return n })
  }, [])

  const restart = useCallback(() => {
    if (modeRef.current === 'level') beginLevel(LEVELS.indexOf(LRef.current?.def ?? LEVELS[0]))
    else beginOpen()
  }, [beginLevel, beginOpen])

  // ---- keys ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      const sc = screenRef.current
      const k = e.key
      if (k === 'm' || k === 'M') { toggleMute(); return }
      if (sc === 'play' || sc === 'paused') {
        if (k === 'p' || k === 'P' || k === 'Escape') { e.preventDefault(); togglePause(); return }
      }
      if (sc === 'end' || sc === 'sail') {
        if ((k === 'z' || k === 'Z') && modeRef.current === 'level') { e.preventDefault(); doUndo() }
        if ((k === 'r' || k === 'R') && sc === 'end') { e.preventDefault(); restart() }
        return
      }
      if (sc !== 'play') return
      const L = LRef.current
      if (!L) return
      const c = cursorRef.current
      const b = bayOf(L, c), r = rowOf(L, c)
      const to = (bb: number, rr: number) => moveCursor(Math.max(0, Math.min(L.def.bays - 1, bb)) * L.def.rows + Math.max(0, Math.min(L.def.rows - 1, rr)))
      if (k === 'ArrowLeft') { e.preventDefault(); to(b - 1, r) }
      else if (k === 'ArrowRight') { e.preventDefault(); to(b + 1, r) }
      else if (k === 'ArrowUp') { e.preventDefault(); to(b, r - 1) }
      else if (k === 'ArrowDown') { e.preventDefault(); to(b, r + 1) }
      else if (k === 'Enter' || k === ' ') { e.preventDefault(); drop(c) }
      else if (k === 'q' || k === 'Q') doPark()
      else if (k === '[') doPump(-1)
      else if (k === ']') doPump(1)
      else if (k === 'z' || k === 'Z') doUndo()
      else if (k === 'r' || k === 'R') restart()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [doPark, doPump, doUndo, drop, moveCursor, restart, toggleMute, togglePause])

  // ---- derived for the HUD ----
  const { L, st } = snap
  const inGame = screen === 'play' || screen === 'paused' || screen === 'sail' || screen === 'end'
  const view = useMemo(() => {
    if (!L || !st) return null
    const h = hydro(L, st.stacks, st.ballast, false)
    const c = hover ?? cursor
    const pv = st.cur ? preview(L, st, c) : null
    let legs = voyage(L, st.stacks, st.ballast)
    let ghost: number | null = null
    if (pv && !pv.why && st.cur) {
      st.stacks[c].push(st.cur)
      legs = voyage(L, st.stacks, st.ballast)
      st.stacks[c].pop()
      ghost = pv.h.heel
    }
    return { h, pv, legs, ghost, c, legal: st.cur ? legalStacks(L, st).length : 0 }
  }, [L, st, snap.n, cursor, hover])

  const unlocked = (i: number) => i === 0 || progress.stars[i - 1] > 0
  const def = L?.def
  const open = mode === 'open' ? snap.open : null
  const legsShown = mode === 'open' ? (view ? view.legs.legs.slice(0, 1) : []) : view?.legs.legs ?? []
  const openNext = open ? (open.port + 1) % 4 : 0

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} />
      {failed3d && <p className={s.no3d}>This game needs WebGL, which this browser has turned off.</p>}

      {inGame && def && st && view && (
        <div className={s.hud}>
          <div className={s.card}>
            <div className={s.cell}>
              <p className={s.k}>{mode === 'open' ? `Open voyage · call ${(open?.call ?? 0) + 1}` : `Level ${levelIx + 1} of ${LEVELS.length}`}</p>
              <p className={s.v}>{mode === 'open' ? `At ${PORTS[open?.port ?? 0]}` : def.name}</p>
            </div>
            <div className={s.cell}>
              <p className={s.k}>On the hook</p>
              <p className={s.v}><Chip b={st.cur} big />{st.cur && <span className={s.small}>{PORT_CODE[st.cur.port]}</span>}</p>
            </div>
            <div className={s.cell}>
              <p className={s.k}>Next · {st.queue.length} left</p>
              <p className={s.v}>{st.queue.slice(0, 5).map((b) => <Chip key={b.id} b={b} />)}{st.queue.length === 0 && <span className={s.small}>none</span>}</p>
            </div>
            {def.park && (
              <div className={s.cell}>
                <p className={s.k}>Quay slot</p>
                <p className={s.v}><Chip b={st.parked} /></p>
              </div>
            )}
            {(def.pumps ?? 0) > 0 && (
              <div className={s.cell}>
                <p className={s.k}>Pumps</p>
                <p className={s.v}>{st.pumps} <span className={s.small}>ballast {st.ballast > 0 ? `${st.ballast} stbd` : st.ballast < 0 ? `${-st.ballast} port` : 'even'}</span></p>
              </div>
            )}
            {mode === 'open' && open && (
              <div className={s.cell}>
                <p className={s.k}>Delivered · score</p>
                <p className={s.v}>{open.delivered} · {openScore(open)}</p>
              </div>
            )}
          </div>

          <div className={s.side}>
            <Gauge heel={view.h.heel} ghost={view.ghost} limit={def.heel} wind={def.wind ?? 0} />
            <dl className={s.read}>
              <div><dt>Heel</dt><dd data-bad={Math.abs(view.h.heel) > def.heel ? '1' : '0'}>{side(view.h.heel)}</dd></div>
              <div><dt>Limit</dt><dd>{def.heel.toFixed(1)}°</dd></div>
              {L.trimOn && <div><dt>Trim</dt><dd data-bad={Math.abs(view.h.trim) > (def.trim ?? 9) ? '1' : '0'}>{trimText(view.h.trim)}</dd></div>}
              {def.stability && <div><dt>GM</dt><dd data-bad={view.h.gm < (def.gmMin ?? 0) ? '1' : '0'}>{view.h.gm.toFixed(2)} m <small>min {def.gmMin}</small></dd></div>}
              {def.wind ? <div><dt>Wind</dt><dd>{Math.abs(def.wind)}° {def.wind > 0 ? 'stbd' : 'port'} at sea</dd></div> : null}
            </dl>
            <div className={s.legs}>
              <p className={s.k}>{mode === 'open' ? 'Next passage' : 'Passages'}{view.ghost !== null ? ', with this box' : ''}</p>
              {legsShown.map((leg, i) => {
                const p = mode === 'open' ? openNext : leg.port
                return (
                  <p key={i} className={s.leg} data-bad={leg.why ? '1' : '0'}>
                    <span className={s.dot} style={{ background: PORT_CSS[p] }} />
                    <span>{PORT_CODE[p]}</span>
                    <span>{side(leg.h.heel)}</span>
                    <span className={s.hideS}>{L.trimOn ? `${leg.h.trim >= 0 ? '+' : '−'}${Math.abs(leg.h.trim).toFixed(2)}m` : ''}</span>
                    <span className={s.hideS}>{def.stability ? leg.h.gm.toFixed(2) : ''}</span>
                  </p>
                )
              })}
              {mode === 'level' && <p className={s.small}>Restows so far: {view.legs.restows} of {def.par} allowed</p>}
            </div>
          </div>

          <div className={s.deck}>
            <div className={s.plan} style={{ gridTemplateColumns: `repeat(${def.bays}, auto)` }} aria-label="Bay plan, bow to the right, port side at the top">
              {Array.from({ length: def.rows }, (_, r) => r).flatMap((r) =>
                Array.from({ length: def.bays }, (_, b) => {
                  const sI = b * def.rows + r
                  const stack = st.stacks[sI]
                  const pv = st.cur ? preview(L, st, sI) : null
                  return (
                    <button key={sI} type="button" className={s.slot}
                      data-cur={sI === cursor ? '1' : '0'} data-bad={pv && pv.why ? '1' : '0'} data-plug={L.plug.has(sI) ? '1' : '0'}
                      onPointerEnter={(e) => { if (e.pointerType === 'mouse') { setHover(sI); moveCursor(sI) } }}
                      onPointerLeave={() => setHover(null)}
                      onClick={(e) => { e.currentTarget.blur(); pickStack(sI, true) }}
                      aria-label={`Bay ${b + 1}, row ${r + 1}: ${stack.length} of ${def.tiers}${L.plug.has(sI) ? ', reefer power' : ''}`}>
                      <span className={s.tiers}>
                        {Array.from({ length: def.tiers }, (_, y) => {
                          const bx = stack[y]
                          return <i key={y} style={bx ? { background: PORT_CSS[bx.port] } : undefined} data-k={bx?.kind ?? ''} />
                        })}
                      </span>
                    </button>
                  )
                }),
              )}
            </div>
            <div className={s.tools}>
              <p className={s.msg} aria-live="polite">{msg || (view.pv?.why ? WHY[view.pv.why] : st.cur ? `Drop ${st.cur.w} t for ${PORTS[st.cur.port]} here: heel ${side(view.pv?.h.heel ?? 0)}` : '')}</p>
              <div className={s.btnRow}>
                <button type="button" onClick={() => drop(cursor)} disabled={screen !== 'play' || !st.cur}>Drop <kbd>Space</kbd></button>
                {def.park && <button type="button" onClick={doPark} disabled={screen !== 'play' || !canPark(L, st)}>Quay <kbd>Q</kbd></button>}
                {(def.pumps ?? 0) > 0 && <button type="button" onClick={() => doPump(-1)} disabled={screen !== 'play' || !st.pumps}>Pump P <kbd>[</kbd></button>}
                {(def.pumps ?? 0) > 0 && <button type="button" onClick={() => doPump(1)} disabled={screen !== 'play' || !st.pumps}>Pump S <kbd>]</kbd></button>}
                {mode === 'level' && <button type="button" onClick={doUndo} disabled={!snap.hist || screen === 'sail'}>Undo <kbd>Z</kbd></button>}
              </div>
            </div>
          </div>

          <div className={s.btns}>
            <button type="button" onClick={togglePause} disabled={screen !== 'play' && screen !== 'paused'}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
          </div>

          {sailLeg && screen === 'sail' && <p className={s.banner} data-bad={sailLeg.bad ? '1' : '0'}>{sailLeg.text}</p>}
        </div>
      )}

      {screen === 'title' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>Stowage plan · feeder service HFX BOS ORF SAV</p>
            <h1 className={s.title}>Even Keel</h1>
            <p className={s.lede}>Load a small container ship box by box. Every box leans her, and every port you unload at leans her again.</p>
            <p className={s.how}>Pick a stack on the bay plan or the ship and drop. Keep the heel inside the red marks at the quay and on every passage.</p>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => { sfxRef.current?.init(); go('levels') }}>Levels</button>
              <button type="button" onClick={beginOpen}>Open voyage (today&apos;s cargo)</button>
              <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
            </div>
            <p className={s.small}>
              {progress.stars.filter((x) => x > 0).length} of {LEVELS.length} levels sailed · open voyage best today {openBest.date === today() ? openBest.today : 0}, all time {openBest.all}
              {openBest.streak > 1 ? ` · ${openBest.streak} days in a row` : ''}
            </p>
          </div>
        </div>
      )}

      {screen === 'levels' && (
        <div className={s.overlay}>
          <div className={`${s.sheet} ${s.wide}`}>
            <div className={s.listHead}>
              <h2 className={s.h2}>Sailing list</h2>
              <button type="button" onClick={() => go('title')}>Back</button>
            </div>
            <table className={s.table}>
              <thead><tr><th>No.</th><th>Voyage</th><th className={s.hideS}>New rule</th><th className={s.hideS}>Hold</th><th>Marks</th></tr></thead>
              <tbody>
                {LEVELS.map((d, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>
                      <button type="button" className={s.rowBtn} disabled={!unlocked(i)} onClick={() => beginLevel(i)}>{d.name}</button>
                      {d.twist && <span className={s.twistS}>new: {d.twist}</span>}
                    </td>
                    <td className={s.hideS}>{d.twist ?? ''}</td>
                    <td className={s.hideS}>{d.bays}×{d.rows}×{d.tiers} · {d.boxes} boxes · {d.ports} port{d.ports > 1 ? 's' : ''}</td>
                    <td className={s.marks}>{unlocked(i) ? marks(progress.stars[i]) : 'locked'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className={s.foot}>Marks: sailed within limits; every passage under half the heel limit ({LEVEL_SHARE * 100}%); no undos.</p>
          </div>
        </div>
      )}

      {screen === 'paused' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <h2 className={s.h2}>Paused</h2>
            <p className={s.how}>{def?.teach}</p>
            <p className={s.small}>Arrows move the crane. Space drops. Q uses the quay slot. [ and ] pump ballast. Z undoes. M mutes.</p>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={togglePause}>Resume</button>
              <button type="button" onClick={restart}>Restart</button>
              <button type="button" onClick={() => { gameRef.current?.pause(false); go('levels') }}>Sailing list</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'play' && st && st.moves === 0 && mode === 'level' && def && (
        <p className={s.teach}><b>{def.twist ? `New: ${def.twist}. ` : ''}</b>{def.teach}</p>
      )}
      {screen === 'play' && st && st.moves === 0 && mode === 'open' && (
        <p className={s.teach}>{L?.def.teach} The passage is checked when the last box is aboard.</p>
      )}

      {screen === 'end' && mode === 'level' && result && def && (
        <div className={`${s.overlay} ${s.endOverlay}`}>
          <div className={`${s.sheet} ${s.endSheet}`}>
            <p className={s.kicker}>Level {levelIx + 1} · {def.name}</p>
            <h2 className={s.h2}>{result.pass ? 'Sailed' : result.failLeg >= 0 ? `Stopped before ${PORTS[result.failLeg]}` : 'Too many restows'}</h2>
            {result.pass ? (
              <p className={s.stubBig}>{marks(result.stars)}</p>
            ) : (
              <p className={s.how}>{result.failLeg >= 0 ? `On the passage to ${PORTS[result.failLeg]} she was out of limits: ${side(result.legs[result.failLeg].h.heel)}.` : `${result.restows} restows, the line allows ${def.par}.`}</p>
            )}
            <dl className={s.read}>
              <div><dt>Restows</dt><dd>{result.restows} of {def.par}</dd></div>
              <div><dt>Undos</dt><dd>{result.undos}</dd></div>
              <div><dt>Worst passage</dt><dd>{side(result.legs.reduce((a, l) => (Math.abs(l.h.heel) > Math.abs(a) ? l.h.heel : a), 0))}</dd></div>
              {result.pass && <div><dt>Score</dt><dd>{result.score}{result.newBest ? ' · best' : ''}</dd></div>}
            </dl>
            <div className={s.actions}>
              {result.pass && levelIx + 1 < LEVELS.length && <button type="button" className={s.primary} onClick={() => beginLevel(levelIx + 1)}>Next level</button>}
              {!result.pass && <button type="button" className={s.primary} onClick={doUndo}>Undo last box <kbd>Z</kbd></button>}
              <button type="button" onClick={restart}>Restart <kbd>R</kbd></button>
              <button type="button" onClick={() => go('levels')}>Sailing list</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'end' && mode === 'open' && openEnd && (
        <div className={`${s.overlay} ${s.endOverlay}`}>
          <div className={`${s.sheet} ${s.endSheet}`}>
            <p className={s.kicker}>Open voyage · {today()}</p>
            <h2 className={s.h2}>Laid up after {openEnd.calls} call{openEnd.calls === 1 ? '' : 's'}</h2>
            <p className={s.how}>{openEnd.why}</p>
            <dl className={s.read}>
              <div><dt>Delivered</dt><dd>{openEnd.delivered} boxes</dd></div>
              <div><dt>Restows</dt><dd>{openEnd.restows}</dd></div>
              <div><dt>Score</dt><dd>{openEnd.score}{openEnd.newBest ? ' · best today' : ''}</dd></div>
              <div><dt>Best</dt><dd>today {openBest.today}, all time {openBest.all}</dd></div>
            </dl>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={beginOpen}>Sail again <kbd>R</kbd></button>
              <button type="button" onClick={() => go('title')}>Title</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
