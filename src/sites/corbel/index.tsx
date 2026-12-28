import { useCallback, useEffect, useRef, useState } from 'react'
import { LEVELS, KIND_NAME, dailyDef } from './levels.ts'
import { start, drop, landing, available, kindById, crossing, walk, marksFor, stonesLeft, snap, weight, H, MAT_NAME, type LevelDef, type State } from './rules.ts'
import { Sfx } from './sfx.ts'
import { createGame, type Game } from './game.ts'
import s from './corbel.module.css'

const KEY = 'ai-lab:corbel:'
type Screen = 'title' | 'levels' | 'play' | 'paused' | 'end'
type Mode = 'level' | 'daily'
interface Daily { date: string; best: number; streak: number; last: string }
interface End { won: boolean; laid: number; marks: number; best: number; why: string }

function read<T>(k: string, fb: T): T { try { const r = localStorage.getItem(KEY + k); return r ? (JSON.parse(r) as T) : fb } catch { return fb } }
function write(k: string, v: unknown) { try { localStorage.setItem(KEY + k, JSON.stringify(v)) } catch { /* storage off */ } }
function today() { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date()) } catch { return new Date().toISOString().slice(0, 10) } }
const yesterday = (d: string) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10) }
const dots = (n: number) => '●'.repeat(n) + '○'.repeat(3 - n)

export default function Corbel() {
  const hostRef = useRef<HTMLDivElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const SRef = useRef<State | null>(null)
  const defRef = useRef<LevelDef>(LEVELS[0])
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [mode, setMode] = useState<Mode>('level')
  const modeRef = useRef<Mode>('level')
  const [levelIx, setLevelIx] = useState(0)
  const levelRef = useRef(0)
  const [marks, setMarks] = useState<number[]>(() => LEVELS.map(() => 0))
  const [bests, setBests] = useState<number[]>(() => LEVELS.map(() => 0))
  const [daily, setDaily] = useState<Daily>({ date: '', best: 0, streak: 0, last: '' })
  const [muted, setMuted] = useState(false)
  const [failed3d, setFailed3d] = useState(false)
  const [tick, setTick] = useState(0) // re-render the HUD after a move
  const [kind, setKind] = useState('')
  const kindRef = useRef('')
  const xRef = useRef(-1)
  const [msg, setMsg] = useState('')
  const [end, setEnd] = useState<End | null>(null)
  const walkingRef = useRef(false)
  const [walking, setWalking] = useState(false)
  const coarse = useRef(false)

  const go = useCallback((sc: Screen) => { screenRef.current = sc; setScreen(sc) }, [])
  const bump = useCallback(() => setTick((t) => t + 1), [])

  // ---------- setup ----------
  useEffect(() => {
    setMarks(read('marks', LEVELS.map(() => 0)))
    setBests(read('bests', LEVELS.map(() => 0)))
    setDaily(read('daily', { date: '', best: 0, streak: 0, last: '' }))
    const m = read('muted', false)
    setMuted(m)
    coarse.current = window.matchMedia('(pointer: coarse)').matches
    const sfx = new Sfx()
    sfx.muted = m
    sfxRef.current = sfx
    const host = hostRef.current!
    let game: Game
    try {
      game = createGame(host, {
        land: (_st, big) => sfx.thud(big),
        splash: () => sfx.splash(),
        step: () => sfx.step(),
        creak: () => sfx.creak(),
      })
    } catch {
      setFailed3d(true)
      return () => sfx.dispose()
    }
    gameRef.current = game
    // the title screen shows a finished bridge
    const S = start(LEVELS[1])
    for (const [k, x] of [['long', -1.2], ['long', -1], ['long', 2.8], ['long', 2.6], ['lintel', 0.4]] as const) drop(S, k, x)
    defRef.current = LEVELS[1]
    game.build(LEVELS[1])
    game.sync(S.stones, null)
    let raf = 0, last = performance.now()
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      if (screenRef.current === 'paused') return
      game.frame(dt)
    }
    raf = requestAnimationFrame(loop)
    const ro = new ResizeObserver(() => game.resize())
    ro.observe(host)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); game.dispose(); gameRef.current = null; sfx.dispose() }
  }, [])

  // ---------- the ghost ----------
  const updateGhost = useCallback(() => {
    const S = SRef.current, g = gameRef.current
    if (!g) return
    if (!S || screenRef.current !== 'play' || walkingRef.current || !kindRef.current || !available(S).includes(kindRef.current)) { g.setGhost(null, 0, null); return }
    const k = kindById(S.def, kindRef.current)
    const x = snap(xRef.current - k.len / 2)
    g.setGhost(k, x, landing(S, k.len, x))
  }, [])

  const pickKind = useCallback((id: string) => { kindRef.current = id; setKind(id); updateGhost() }, [updateGhost])
  const firstKind = (S: State) => { const a = available(S); return a.includes(kindRef.current) ? kindRef.current : a[0] ?? '' }

  const load = useCallback((def: LevelDef) => {
    defRef.current = def
    const S = start(def)
    SRef.current = S
    walkingRef.current = false; setWalking(false)
    xRef.current = def.gap / 2
    gameRef.current?.build(def)
    gameRef.current?.sync([], null)
    kindRef.current = ''
    pickKind(firstKind(S))
    setMsg(def.note)
    setEnd(null)
    bump()
  }, [bump, pickKind])

  const openLevel = useCallback((i: number) => {
    sfxRef.current?.init(); sfxRef.current?.click()
    modeRef.current = 'level'; setMode('level')
    levelRef.current = i; setLevelIx(i)
    load(LEVELS[i])
    go('play')
    updateGhost()
  }, [load, go, updateGhost])
  const openDaily = useCallback(() => {
    sfxRef.current?.init(); sfxRef.current?.click()
    modeRef.current = 'daily'; setMode('daily')
    load(dailyDef(Number(today().replace(/-/g, ''))))
    go('play')
    updateGhost()
  }, [load, go, updateGhost])
  const restart = useCallback(() => {
    sfxRef.current?.click()
    load(defRef.current)
    go('play')
    updateGhost()
  }, [load, go, updateGhost])

  // ---------- the end ----------
  const finish = useCallback((won: boolean, why: string) => {
    const S = SRef.current!
    if (won) sfxRef.current?.win(); else sfxRef.current?.lose()
    if (modeRef.current === 'level') {
      const i = levelRef.current
      const m = won ? marksFor(S.def, S.laid) : 0
      let best = 0
      if (won) {
        setMarks((p) => { const n = [...p]; n[i] = Math.max(n[i], m); write('marks', n); return n })
        setBests((p) => { const n = [...p]; n[i] = p[i] ? Math.min(p[i], S.laid) : S.laid; best = n[i]; write('bests', n); return n })
      }
      setEnd({ won, laid: S.laid, marks: m, best: best || S.laid, why })
    } else {
      const d = today()
      setDaily((p) => {
        if (!won) { setEnd({ won, laid: S.laid, marks: 0, best: p.date === d ? p.best : 0, why }); return p }
        const streak = p.last === d ? p.streak : p.last === yesterday(d) ? p.streak + 1 : 1
        const best = p.date === d && p.best ? Math.min(p.best, S.laid) : S.laid
        const n = { date: d, best, streak, last: d }
        write('daily', n)
        setEnd({ won, laid: S.laid, marks: 0, best, why })
        return n
      })
    }
    go('end')
  }, [go])

  const checkOut = useCallback(() => {
    const S = SRef.current!
    if (!stonesLeft(S) && !crossing(S)) {
      window.setTimeout(() => { if (screenRef.current === 'play' && !walkingRef.current) finish(false, 'Out of stone. The gorge is still open.') }, 1400)
    }
  }, [finish])

  // ---------- laying a stone ----------
  const lay = useCallback(() => {
    const S = SRef.current, g = gameRef.current
    if (!S || !g || screenRef.current !== 'play' || walkingRef.current) return
    if (g.busy()) return
    const k = kindRef.current
    if (!k || !available(S).includes(k)) { sfxRef.current?.nope(); return }
    const len = kindById(S.def, k).len
    const x = snap(xRef.current - len / 2)
    const before = S.stones.slice()
    const r = drop(S, k, x)
    if (!r.ok) {
      sfxRef.current?.nope()
      setMsg(r.why === 'river' ? 'Nothing under it there. It would go in the river.' : r.why === 'high' ? 'Too high to lift.' : 'None of that stone left.')
      return
    }
    g.sync([...before, r.stone], r.stone.id)
    if (r.falls) {
      g.fall(r.falls, [...before, r.stone])
      const n = r.falls.ids.length
      setMsg(n === 1 ? 'It tipped. One stone lost.' : `It tipped and took ${n - 1} more with it. ${n} stones lost.`)
    } else {
      const p = crossing(S)
      setMsg(p ? 'The banks are joined. Lay more, or send the mason over.' : '')
    }
    pickKind(firstKind(S))
    bump()
    checkOut()
  }, [bump, pickKind, checkOut])

  const sendMason = useCallback(() => {
    const S = SRef.current, g = gameRef.current
    if (!S || !g || walkingRef.current || g.busy()) return
    const path = crossing(S)
    if (!path) return
    sfxRef.current?.click()
    const res = walk(S, path)
    const byId = new Map(S.stones.map((q) => [q.id, q]))
    const first = byId.get(path[0])!, lastSt = byId.get(path[path.length - 1])!
    const x0 = Math.min(first.x + 0.2, -0.6), x1 = Math.max(lastSt.x + lastSt.kind.len - 0.2, S.def.gap + 0.6)
    const pts = [
      { x: x0 - 0.6, y: landing(S, 0.1, x0 - 0.65) ?? 0 },
      ...path.map((id) => { const q = byId.get(id)!; return { x: q.x + q.kind.len / 2, y: q.y + H } }),
      { x: x1 + 0.6, y: landing(S, 0.1, x1 + 0.55) ?? 0 },
    ]
    walkingRef.current = true; setWalking(true)
    updateGhost()
    setMsg('The mason is crossing.')
    const all = S.stones.slice()
    if (res.fail >= 0 && res.fall) {
      const f = res.fall
      const gone = new Set(f.ids)
      S.stones = S.stones.filter((q) => !gone.has(q.id))
      S.lost += gone.size
      g.walk(pts, res.fail, () => {
        walkingRef.current = false; setWalking(false)
        setMsg('It gave way under him. He swam out. Shore it up and try again.')
        pickKind(firstKind(S))
        bump()
        updateGhost()
        if (!stonesLeft(S)) finish(false, 'The bridge gave way and there is no stone left.')
      })
      // the stones go when he reaches that stone
      window.setTimeout(() => g.fall(f, all), ((res.fail + 1) / 1.6) * 1000)
    } else {
      g.walk(pts, -1, () => { walkingRef.current = false; setWalking(false); finish(true, 'He got across.') })
    }
  }, [bump, finish, pickKind, updateGhost])

  const toggleMute = () => {
    setMuted((m) => { const n = !m; sfxRef.current?.setMuted(n); write('muted', n); return n })
  }

  // ---------- input ----------
  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    const move = (e: PointerEvent) => {
      const x = gameRef.current?.pick(e.clientX, e.clientY)
      if (x === null || x === undefined) return
      xRef.current = x
      updateGhost()
    }
    const down = (e: PointerEvent) => {
      if (screenRef.current !== 'play') return
      move(e)
      if (e.pointerType === 'mouse' && e.button === 0) lay()
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerdown', down)
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerdown', down) }
  }, [lay, updateGhost])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const sc = screenRef.current
      if (e.key === 'm' || e.key === 'M') { toggleMute(); return }
      if ((e.key === 'p' || e.key === 'P' || e.key === 'Escape') && (sc === 'play' || sc === 'paused')) { e.preventDefault(); go(sc === 'play' ? 'paused' : 'play'); updateGhost(); return }
      if (sc !== 'play') return
      const S = SRef.current
      if (!S) return
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { e.preventDefault(); xRef.current -= e.shiftKey ? 0.25 : 0.05; updateGhost() }
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { e.preventDefault(); xRef.current += e.shiftKey ? 0.25 : 0.05; updateGhost() }
      else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); lay() }
      else if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') { e.preventDefault(); sendMason() }
      else if (e.key === 'r' || e.key === 'R') restart()
      else if (/^[1-6]$/.test(e.key)) { const k = S.def.stones[Number(e.key) - 1]; if (k && available(S).includes(k.kind.id)) pickKind(k.kind.id) }
      else if (e.key === 'q' || e.key === 'Q' || e.key === 'e' || e.key === 'E' || e.key === 'Tab') {
        e.preventDefault()
        const a = available(S); if (!a.length) return
        const i = a.indexOf(kindRef.current)
        pickKind(a[(i + (e.key === 'q' || e.key === 'Q' || e.shiftKey ? a.length - 1 : 1)) % a.length])
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })


  // ---------- render ----------
  const S = SRef.current
  void tick
  const def = S?.def ?? defRef.current
  const joined = !!(S && crossing(S))
  const nextLevel = mode === 'level' && levelIx < LEVELS.length - 1

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} aria-label="Gorge, side view" />
      {failed3d && <p className={s.fail3d}>This game needs WebGL, and this browser could not start it.</p>}

      <button className={s.mute} onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>

      {screen === 'title' && (
        <section className={s.card} aria-labelledby="cb-title">
          <p className={s.kicker}>A game about dry stone</p>
          <h1 id="cb-title" className={s.title}>Corbel</h1>
          <p className={s.lede}>Bridge a gorge with stone and no mortar. Every stone you push out over the drop has to be held down by stones behind it, then the mason walks across.</p>
          <div className={s.row}>
            <button className={s.primary} onClick={() => openLevel(Math.max(0, Math.min(LEVELS.length - 1, marks.findIndex((m) => m === 0) < 0 ? 0 : marks.findIndex((m) => m === 0))))}>Play</button>
            <button onClick={() => { sfxRef.current?.init(); go('levels') }}>Gorges</button>
            <button onClick={openDaily}>Daily gorge</button>
          </div>
          <p className={s.small}>Mouse: move and click to drop. Keys: ← → move, 1 to 6 pick stone, Space drop, W send the mason, P pause, M sound.</p>
          {daily.streak > 0 && <p className={s.small}>Daily streak {daily.streak}. Best today {daily.date === today() ? daily.best + ' stones' : 'not set'}.</p>}
        </section>
      )}

      {screen === 'levels' && (
        <section className={s.card} aria-labelledby="cb-levels">
          <h2 id="cb-levels" className={s.h2}>Gorges</h2>
          <ol className={s.ledger}>
            {LEVELS.map((L, i) => (
              <li key={L.name}>
                <button onClick={() => openLevel(i)} disabled={i > 0 && marks[i - 1] === 0 && marks[i] === 0}>
                  <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
                  <span className={s.lname}>{L.name}{L.twist && <em>New: {L.twist.toLowerCase()}</em>}</span>
                  <span className={s.lgap}>{L.gap.toFixed(1)} m</span>
                  <span className={s.lmarks} aria-label={`${marks[i]} of 3 marks`}>{dots(marks[i])}</span>
                  <span className={s.lbest}>{bests[i] ? `${bests[i]} / par ${L.par}` : `par ${L.par}`}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className={s.row}>
            <button onClick={openDaily}>Daily gorge{daily.date === today() && daily.best ? `, best ${daily.best}` : ''}</button>
            <button onClick={() => go('title')}>Back</button>
          </div>
        </section>
      )}

      {(screen === 'play' || screen === 'paused') && S && (
        <>
          <header className={s.hud}>
            <div>
              <p className={s.hudName}>{mode === 'daily' ? `Daily gorge, ${today()}` : `${levelIx + 1}. ${def.name}`}</p>
              <p className={s.hudStat}>Gap {def.gap.toFixed(1)} m · laid {S.laid}{def.par ? ` · par ${def.par}` : ''} · lost {S.lost} · mason {def.mason.toFixed(1)}</p>
            </div>
            <div className={s.hudBtns}>
              <button onClick={() => { go(screen === 'play' ? 'paused' : 'play'); updateGhost() }}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
              <button onClick={restart}>Restart</button>
            </div>
          </header>
          <aside className={s.bill} aria-label="Stone">
            <p className={s.billHead}>{def.order ? 'Next from the quarry' : 'Stone in the yard'}</p>
            <ul>
              {def.stones.map((st, i) => {
                const n = def.order ? S.queue.filter((q) => q === st.kind.id).length : S.left[st.kind.id]
                const can = available(S).includes(st.kind.id)
                return (
                  <li key={st.kind.id}>
                    <button aria-pressed={kind === st.kind.id} disabled={!can} onClick={() => { sfxRef.current?.click(); pickKind(st.kind.id) }}>
                      <span className={s.swatch} data-mat={st.kind.mat} style={{ width: `${st.kind.len * 22}px` }} />
                      <span className={s.kname}><kbd>{i + 1}</kbd> {KIND_NAME[st.kind.id]}</span>
                      <span className={s.kmeta}>{st.kind.len.toFixed(1)} m · {MAT_NAME[st.kind.mat].toLowerCase()} · {weight(st.kind).toFixed(1)} t</span>
                      <span className={s.kn}>×{n}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <button className={s.mason} disabled={!joined || walking} onClick={sendMason}>Send the mason over</button>
          </aside>
          <p className={s.msg} role="status">{msg}</p>
          <div className={s.touch}>
            <button onClick={() => { xRef.current -= 0.05; updateGhost() }} aria-label="Move left">◀</button>
            <button className={s.drop} onClick={lay}>Drop</button>
            <button onClick={() => { xRef.current += 0.05; updateGhost() }} aria-label="Move right">▶</button>
          </div>
          {screen === 'paused' && (
            <section className={s.card} aria-label="Paused">
              <h2 className={s.h2}>Paused</h2>
              <div className={s.row}>
                <button className={s.primary} onClick={() => { go('play'); updateGhost() }}>Resume</button>
                <button onClick={restart}>Restart</button>
                <button onClick={() => go('levels')}>Gorges</button>
              </div>
            </section>
          )}
        </>
      )}

      {screen === 'end' && end && (
        <section className={s.card} aria-labelledby="cb-end">
          <p className={s.kicker}>{mode === 'daily' ? `Daily gorge, ${today()}` : `${levelIx + 1}. ${def.name}`}</p>
          <h2 id="cb-end" className={s.title2}>{end.won ? 'Across' : 'No bridge'}</h2>
          <p className={s.lede}>{end.why}</p>
          {end.won && (
            <table className={s.sheet}>
              <tbody>
                <tr><th>Stones laid</th><td>{end.laid}</td></tr>
                {mode === 'level' && <tr><th>Par</th><td>{def.par}</td></tr>}
                {mode === 'level' && <tr><th>Marks</th><td>{dots(end.marks)}</td></tr>}
                <tr><th>{mode === 'daily' ? 'Best today' : 'Best'}</th><td>{end.best}</td></tr>
                {mode === 'daily' && <tr><th>Streak</th><td>{daily.streak} days</td></tr>}
              </tbody>
            </table>
          )}
          <div className={s.row}>
            {end.won && nextLevel && <button className={s.primary} onClick={() => openLevel(levelIx + 1)}>Next gorge</button>}
            <button className={end.won && nextLevel ? '' : s.primary} onClick={restart}>Build it again</button>
            <button onClick={() => go('levels')}>Gorges</button>
          </div>
        </section>
      )}
    </div>
  )
}
