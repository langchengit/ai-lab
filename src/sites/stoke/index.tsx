import { useCallback, useEffect, useRef, useState } from 'react'
import { LEVELS } from './levels'
import { dailyChart } from './daily'
import { FUEL, POTS, QUARTZ_RATE, type Kind, type LevelDef, type Result } from './rules'
import { Sfx } from './sfx'
import { createGame, type Game, type Status } from './game'
import s from './stoke.module.css'

const KEY = 'ai-lab:stoke:'
type Screen = 'title' | 'brief' | 'play' | 'paused' | 'end'
type Mode = 'level' | 'daily'
interface Progress { stars: number[]; best: number[]; ghosts: (number[] | null)[] }
interface Daily { date: string; best: number; ghost: number[] | null; streak: number; lastDay: string; allBest: number }

function read<T>(k: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(KEY + k)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}
function write(k: string, v: unknown) {
  try { localStorage.setItem(KEY + k, JSON.stringify(v)) } catch { /* storage off */ }
}
function today() {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}
const emptyProgress = (): Progress => ({ stars: LEVELS.map(() => 0), best: LEVELS.map(() => 0), ghosts: LEVELS.map(() => null) })
const marks = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`
const DAMPER = ['Shut', '1/4', '1/2', '3/4', 'Open']
const emptyDaily: Daily = { date: '', best: 0, ghost: null, streak: 0, lastDay: '', allBest: 0 }

function Cone({ bend }: { bend: number }) {
  const a = Math.min(1, bend) * 80
  return (
    <svg viewBox="-8 -2 16 22" width="14" height="19" aria-hidden="true">
      <rect x="-6" y="17" width="12" height="3" fill="currentColor" />
      <g transform={`translate(0 17) rotate(${a})`}>
        <polygon points="-2.2,0 2.2,0 0.4,-15 -0.4,-15" fill={bend >= 1 ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1" />
      </g>
    </svg>
  )
}

export default function Stoke() {
  const hostRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<HTMLCanvasElement | null>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [mode, setMode] = useState<Mode>('level')
  const modeRef = useRef<Mode>('level')
  const [level, setLevel] = useState(0)
  const levelRef = useRef(0)
  const [progress, setProgress] = useState<Progress>(emptyProgress)
  const progressRef = useRef(progress)
  const [daily, setDaily] = useState<Daily>(emptyDaily)
  const dailyRef = useRef(daily)
  const [muted, setMuted] = useState(false)
  const [status, setStatus] = useState<Status | null>(null)
  const [result, setResult] = useState<(Result & { best: boolean }) | null>(null)
  const [failed3d, setFailed3d] = useState(false)
  const [endReady, setEndReady] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)

  const go = useCallback((sc: Screen) => {
    screenRef.current = sc
    setScreen(sc)
  }, [])

  useEffect(() => {
    if (screen !== 'end') return
    const id = window.setTimeout(() => {
      setEndReady(true)
      endRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    }, 900)
    return () => { window.clearTimeout(id); setEndReady(false) }
  }, [screen])

  useEffect(() => {
    const p = read<Partial<Progress>>('progress', {})
    const e = emptyProgress()
    const prog = { stars: e.stars.map((_, i) => p.stars?.[i] ?? 0), best: e.best.map((_, i) => p.best?.[i] ?? 0), ghosts: e.ghosts.map((_, i) => p.ghosts?.[i] ?? null) }
    progressRef.current = prog
    const d0 = read<Daily>('daily', emptyDaily)
    const t = today()
    const d = d0.date === t ? d0 : { ...d0, date: t, best: 0, ghost: null }
    dailyRef.current = d
    const m = read<boolean>('muted', false)
    queueMicrotask(() => { setProgress(prog); setDaily(d); setMuted(m) })
  }, [])

  const defFor = (m: Mode, i: number): LevelDef => (m === 'level' ? LEVELS[i] : dailyChart(dailyRef.current.date || today()))

  const onEnd = useCallback((r: Result) => {
    let best = false
    if (modeRef.current === 'level') {
      const i = levelRef.current
      const p = progressRef.current
      const next: Progress = { stars: [...p.stars], best: [...p.best], ghosts: [...p.ghosts] }
      if (r.pass) next.stars[i] = Math.max(next.stars[i], r.stars)
      if (r.score > next.best[i]) { next.best[i] = r.score; next.ghosts[i] = r.trace; best = true }
      progressRef.current = next
      setProgress(next)
      write('progress', next)
    } else {
      const d = { ...dailyRef.current }
      if (r.score > d.best) { d.best = r.score; d.ghost = r.trace; best = true }
      if (r.score > d.allBest) d.allBest = r.score
      if (r.pass && d.lastDay !== d.date) {
        const y = new Date(d.date + 'T12:00:00Z')
        y.setUTCDate(y.getUTCDate() - 1)
        d.streak = d.lastDay === y.toISOString().slice(0, 10) ? d.streak + 1 : 1
        d.lastDay = d.date
      }
      dailyRef.current = d
      setDaily(d)
      write('daily', d)
    }
    setResult({ ...r, best })
    go('end')
  }, [go])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const sfx = new Sfx()
    sfxRef.current = sfx
    let game: Game | null = null
    try {
      game = createGame(host, sfx, { onStatus: (st) => setStatus(st), onEnd: (r) => onEnd(r) })
      game.demo(LEVELS[4])
    } catch {
      queueMicrotask(() => setFailed3d(true))
    }
    gameRef.current = game
    return () => {
      game?.dispose()
      sfx.dispose()
      gameRef.current = null
      sfxRef.current = null
    }
  }, [onEnd])

  const setChart = useCallback((el: HTMLCanvasElement | null) => {
    chartRef.current = el
    gameRef.current?.setChart(el)
  }, [])

  const start = useCallback((m: Mode, i: number) => {
    const sfx = sfxRef.current, game = gameRef.current
    if (!sfx || !game) return
    sfx.init()
    sfx.setMuted(muted)
    modeRef.current = m; setMode(m)
    levelRef.current = i; setLevel(i)
    setResult(null)
    setStatus(null)
    const ghost = m === 'level' ? progressRef.current.ghosts[i] : dailyRef.current.ghost
    game.setChart(chartRef.current)
    game.start(defFor(m, i), { ghost })
    go('play')
  }, [muted, go])

  const brief = (m: Mode, i: number) => {
    sfxRef.current?.init()
    sfxRef.current?.ui()
    modeRef.current = m; setMode(m)
    levelRef.current = i; setLevel(i)
    go('brief')
  }

  const togglePause = useCallback(() => {
    const g = gameRef.current
    if (!g) return
    if (screenRef.current === 'play') { g.pause(true); go('paused') }
    else if (screenRef.current === 'paused') { g.pause(false); go('play') }
  }, [go])

  const toTitle = useCallback(() => {
    const g = gameRef.current
    g?.pause(false)
    g?.demo(LEVELS[4])
    go('title')
  }, [go])

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const n = !m
      sfxRef.current?.setMuted(n)
      write('muted', n)
      return n
    })
  }, [])

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT')) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (screenRef.current === 'play' || screenRef.current === 'paused') { togglePause(); e.preventDefault() }
        return
      }
      if (e.key === 'm' || e.key === 'M') { toggleMute(); return }
      if (screenRef.current !== 'play' || e.repeat) return
      const g = gameRef.current
      if (e.key === '1' || e.key === 'j' || e.key === 'J') { g?.stoke(0); e.preventDefault() }
      else if (e.key === '2' || e.key === 'k' || e.key === 'K') { g?.stoke(1); e.preventDefault() }
      else if (e.key === '3' || e.key === 'l' || e.key === 'L') { g?.stoke(2); e.preventDefault() }
      else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === ']') { g?.damper(1); e.preventDefault() }
      else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S' || e.key === '[') { g?.damper(-1); e.preventDefault() }
    }
    const blur = () => { if (screenRef.current === 'play') togglePause() }
    window.addEventListener('keydown', down)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('blur', blur)
    }
  }, [togglePause, toggleMute])

  const L = mode === 'level' ? LEVELS[level] : dailyChart(daily.date || today())
  const unlocked = (i: number) => i === 0 || progress.stars[i - 1] > 0 || progress.stars[i] > 0
  const totalStars = progress.stars.reduce((a, b) => a + b, 0)
  const playing = screen === 'play' || screen === 'paused'
  const st = status
  const left = st ? Math.max(0, st.end - st.t) : 0
  const climbBad = !!st && st.quartz && Math.abs(st.climb) > QUARTZ_RATE * 0.8
  const pots = st ? POTS - st.cracked : POTS

  return (
    <main className={s.page}>
      <div ref={hostRef} className={s.stage} aria-hidden="true" />
      {failed3d && <p className={s.no3d}>This game needs WebGL, which this browser has turned off.</p>}

      <div className={s.hud} hidden={!playing && screen !== 'end'}>
        {playing && st && (
          <>
            <div className={s.card}>
              <div className={s.cell}><span className={s.k}>Firing</span><span className={s.v}>{mode === 'level' ? `${level + 1}. ${L.name}` : 'Daily'}</span></div>
              <div className={s.cell}><span className={s.k}>Left</span><span className={s.v}>{clock(left)}</span></div>
              <div className={s.cell}><span className={s.k}>On chart</span><span className={s.v} data-bad={st.band < 0.6 ? '1' : '0'}>{Math.round(st.band * 100)}%</span></div>
              <div className={s.cell}>
                <span className={s.k}>Pots</span>
                <span className={s.v} aria-label={`${pots} of ${POTS} pots whole`}>
                  {Array.from({ length: POTS }, (_, i) => <span key={i} className={s.pot} data-on={i < pots ? '1' : '0'} />)}
                </span>
              </div>
              <div className={s.cell}><span className={s.k}>Pen</span><span className={s.v} data-bad={st.inBand ? '0' : '1'}>{Math.round(st.tw)}°</span></div>
              <div className={s.cell}>
                <span className={s.k}>{st.quartz ? 'Climb · quartz' : 'Climb'}</span>
                <span className={s.v} data-bad={climbBad ? '1' : '0'}>{st.climb >= 0 ? '+' : ''}{st.climb.toFixed(1)}°/s</span>
              </div>
              <div className={s.cell}>
                <span className={s.k}>{st.reduce ? (st.inWindow ? 'Smoke now' : 'Smoke') : 'Air'}</span>
                <span className={s.v} data-bad={st.inWindow && st.smoke < 0.15 ? '1' : '0'}>
                  {st.smoke >= 0.15 ? 'Smoky' : 'Clean'}{st.redShare !== null ? ` · ${Math.round(Math.min(1, st.redShare) * 100)}%` : ''}
                </span>
              </div>
              {st.wind && (
                <div className={s.cell}>
                  <span className={s.k}>Wind</span>
                  <span className={s.v}>
                    <svg viewBox="0 0 40 16" width="40" height="16" aria-hidden="true">
                      <line x1="1" y1="1" x2="1" y2="16" stroke="currentColor" strokeWidth="1.5" />
                      <polygon points={`2,2 ${2 + 30 * Math.min(1.3, st.draft) / 1.3},${4 + (1.3 - st.draft) * 6} ${2 + 30 * Math.min(1.3, st.draft) / 1.3},${7 + (1.3 - st.draft) * 6} 2,9`} fill="#c2410c" />
                    </svg>
                    {st.draft > 1.12 ? 'Gust' : st.draft < 0.88 ? 'Lull' : 'Steady'}
                  </span>
                </div>
              )}
              {st.cones && (
                <div className={s.cell}>
                  <span className={s.k}>Cones</span>
                  <span className={s.v} aria-label="guide, firing and guard cones">{st.cones.map((b, i) => <Cone key={i} bend={b} />)}</span>
                </div>
              )}
            </div>
            <div className={s.btns}>
              <button type="button" onClick={togglePause}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
              <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
            </div>
          </>
        )}
        <div className={s.deck} data-show={playing || screen === 'end' ? '1' : '0'}>
          <canvas ref={setChart} className={s.chart} aria-label="Firing chart: the red band is the target, the black line is the pen" />
          {playing && st && (
            <div className={s.controls}>
              {FUEL.map((f, k) => (
                <button
                  key={f.name}
                  type="button"
                  className={s.fuel}
                  disabled={st.stock[k] <= 0}
                  data-wet={k === 1 && st.wet ? '1' : '0'}
                  onPointerDown={(e) => { e.preventDefault(); gameRef.current?.stoke(k as Kind) }}
                  onClick={(e) => { if (e.detail === 0) gameRef.current?.stoke(k as Kind) }}
                >
                  <span className={s.fk}>{k + 1}</span>
                  <span className={s.fn}>{f.short}{k === 1 && st.wet ? ' · wet' : ''}</span>
                  <span className={s.fc}>{st.stock[k]}</span>
                </button>
              ))}
              <div className={s.damper} role="group" aria-label="Damper">
                <button type="button" aria-label="Close the damper" onPointerDown={(e) => { e.preventDefault(); gameRef.current?.damper(-1) }} onClick={(e) => { if (e.detail === 0) gameRef.current?.damper(-1) }}>−</button>
                <span className={s.dv}>
                  <span className={s.k}>Damper</span>
                  <span className={s.dbar}>{[0, 1, 2, 3, 4].map((i) => <span key={i} data-on={i <= st.step ? '1' : '0'} />)}</span>
                  <span className={s.dn}>{DAMPER[st.step]}</span>
                </span>
                <button type="button" aria-label="Open the damper" onPointerDown={(e) => { e.preventDefault(); gameRef.current?.damper(1) }} onClick={(e) => { if (e.detail === 0) gameRef.current?.damper(1) }}>+</button>
              </div>
            </div>
          )}
        </div>
      </div>

      {screen === 'title' && (
        <div className={s.overlay}>
          <section className={`${s.sheet} ${s.wide}`}>
            <div className={s.head}>
              <div className={s.headMain}>
                <p className={s.kicker}>Wood kiln · firing log</p>
                <h1 className={s.title}>Stoke</h1>
                <p className={s.how}>Fire a wood kiln by its chart. Wood takes a while to catch and the pots a while longer to warm, so you feed the fire for the line ahead of the pen, not the one under it.</p>
                <dl className={s.keys}>
                  <div><dt>Feed</dt><dd>1 kindling · 2 split · 3 round</dd></div>
                  <div><dt>Damper</dt><dd>↑ open · ↓ close</dd></div>
                  <div><dt>Pause</dt><dd>Esc or P</dd></div>
                  <div><dt>Sound</dt><dd>M</dd></div>
                </dl>
              </div>
              <div className={s.stub}>
                <p className={s.k}>Daily firing</p>
                <p className={s.stubBig}>{daily.date || today()}</p>
                <p className={s.dim}>{dailyChart(daily.date || today()).tip} Same chart for everyone today.</p>
                <p className={s.dim}>Today's best {daily.best || 'none yet'}{daily.streak > 1 ? ` · ${daily.streak} day streak` : ''}{daily.allBest ? ` · all-time ${daily.allBest}` : ''}</p>
                <button type="button" className={s.primary} onClick={() => brief('daily', 0)}>Fire today's chart</button>
              </div>
            </div>
            <ol className={s.levels}>
              {LEVELS.map((lv, i) => (
                <li key={lv.name}>
                  <button type="button" disabled={!unlocked(i)} onClick={() => brief('level', i)}>
                    <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
                    <span className={s.lname}>{lv.name}{lv.twist && <span className={s.tag}>New: {lv.twist}</span>}</span>
                    <span className={s.marks} aria-label={`${progress.stars[i]} of 3 marks`}>{marks(progress.stars[i])}</span>
                    <span className={s.best}>{progress.best[i] ? progress.best[i] : unlocked(i) ? '' : 'locked'}</span>
                  </button>
                </li>
              ))}
            </ol>
            <p className={s.foot}>{totalStars}/{LEVELS.length * 3} marks. One for a firing that passes, two for 75% on the chart, three for 87% with every pot whole.</p>
          </section>
        </div>
      )}

      {screen === 'brief' && (
        <div className={s.overlay}>
          <section className={s.sheet}>
            <p className={s.kicker}>{mode === 'level' ? `Firing ${level + 1} of ${LEVELS.length} · ${L.glaze}` : `Daily firing · ${daily.date || today()} · ${L.glaze}`}</p>
            <h2 className={s.h2}>{mode === 'level' ? L.name : 'Today\'s chart'}</h2>
            <p className={s.how}>{L.tip}</p>
            <dl className={s.stats}>
              <div><dt>Peak</dt><dd>{Math.max(...L.sched.map((p) => p[1]))}°</dd></div>
              <div><dt>Band</dt><dd>±{L.tol}°</dd></div>
              <div><dt>Length</dt><dd>{clock(L.sched[L.sched.length - 1][0])}</dd></div>
              <div><dt>Wood</dt><dd>{L.stock.join(' / ')}</dd></div>
            </dl>
            {(mode === 'level' ? progress.ghosts[level] : daily.ghost) && <p className={s.dim}>The grey pencil line on the chart is your best firing.</p>}
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => start(mode, level)} autoFocus>Light the kiln</button>
              <button type="button" onClick={() => go('title')}>Back</button>
            </div>
          </section>
        </div>
      )}

      {screen === 'paused' && (
        <div className={s.overlay}>
          <section className={s.sheet}>
            <p className={s.kicker}>Paused</p>
            <h2 className={s.h2}>The fire waits</h2>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={togglePause} autoFocus>Resume</button>
              <button type="button" onClick={() => start(mode, level)}>Restart</button>
              <button type="button" onClick={toTitle}>Firings</button>
            </div>
          </section>
        </div>
      )}

      {screen === 'end' && result && (
        <div className={`${s.overlay} ${s.endOverlay}`}>
          <section className={`${s.sheet} ${s.endSheet}`}>
            <p className={s.kicker} data-bad={result.pass ? '0' : '1'}>{result.pass ? `Unloaded · ${L.glaze}` : 'Failed firing'}</p>
            <h2 className={s.h2}>{result.score} points{result.best ? (mode === 'daily' ? ', today\'s best' : ', a new best') : ''}</h2>
            <p className={s.how}>{result.cause}</p>
            <dl className={s.stats}>
              <div><dt>On chart</dt><dd>{Math.round(result.band * 100)}%</dd></div>
              <div><dt>Pots whole</dt><dd>{result.pots}/{POTS}</dd></div>
              {result.reduced !== null && <div><dt>Smoky</dt><dd>{Math.round(Math.min(1, result.reduced) * 100)}%</dd></div>}
              {result.cones && <div><dt>Cones</dt><dd>{result.cones.filter(Boolean).length} of 3 down</dd></div>}
              {mode === 'level' && <div><dt>Marks</dt><dd className={s.big}>{marks(result.stars)}</dd></div>}
            </dl>
            <div className={s.actions} ref={endRef}>
              {mode === 'level' && result.pass && level < LEVELS.length - 1 && (
                <button type="button" className={s.primary} onClick={() => brief('level', level + 1)} disabled={!endReady}>Next firing</button>
              )}
              <button type="button" className={!result.pass || mode === 'daily' || level === LEVELS.length - 1 ? s.primary : ''} onClick={() => start(mode, level)} disabled={!endReady}>Fire again</button>
              <button type="button" onClick={toTitle} disabled={!endReady}>Firings</button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}
