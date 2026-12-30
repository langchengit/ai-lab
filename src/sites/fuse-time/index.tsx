import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { dailyShow, SHOWS } from './levels'
import { COLOR_NAME, FX_NAME, rise, starsFor, type Cal, type ShowDef } from './rules'
import { Sfx } from './sfx'
import { createGame, KEYS, PAL, type Game, type GameEvent, type Result, type ScriptRow } from './game'
import s from './fuse-time.module.css'

const KEY = 'ai-lab:fuse-time:'
const DAILY = -1
type Screen = 'title' | 'play' | 'paused' | 'done'
interface Progress { best: number[]; score: number[]; stars: number[] }

const read = (k: string) => { try { return localStorage.getItem(KEY + k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(KEY + k, v) } catch { /* storage off */ } }
function loadProgress(): Progress {
  const blank = { best: SHOWS.map(() => 0), score: SHOWS.map(() => 0), stars: SHOWS.map(() => 0) }
  try {
    const p = JSON.parse(read('progress') ?? '{}') as Partial<Progress>
    return { best: SHOWS.map((_, i) => p.best?.[i] ?? 0), score: SHOWS.map((_, i) => p.score?.[i] ?? 0), stars: SHOWS.map((_, i) => p.stars?.[i] ?? 0) }
  } catch {
    return blank
  }
}
function loadGhost(k: string): Map<number, number> | null {
  try {
    const v = read(k)
    if (!v) return null
    return new Map((JSON.parse(v) as [number, number][]).map(([id, ms]) => [id, ms / 1000]))
  } catch {
    return null
  }
}
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const marks = (n: number) => '■'.repeat(n) + '□'.repeat(3 - n)
const pct = (f: number) => `${Math.round(f * 100)}%`
const fmtT = (t: number) => { const m = Math.floor(t / 60); return `${m}:${(t - m * 60).toFixed(2).padStart(5, '0')}` }
const calName = (c: Cal) => (c ? `${c} in` : 'mine')
const rackList = (r: Cal[]) => r.map(calName).join(', ')
const CODES = [['KeyA', 'KeyS', 'KeyD', 'KeyF'], ['KeyJ', 'KeyK', 'KeyL', 'Semicolon']]
const gradeText: Record<string, string> = { perfect: 'perfect', good: 'good', fair: 'fair', off: 'off', miss: 'miss', misfire: 'misfire', air: 'climbing' }

export default function FuseTime() {
  const hostRef = useRef<HTMLDivElement>(null)
  const strip0 = useRef<HTMLCanvasElement>(null)
  const strip1 = useRef<HTMLCanvasElement>(null)
  const score0 = useRef<HTMLSpanElement>(null)
  const score1 = useRef<HTMLSpanElement>(null)
  const crowd0 = useRef<HTMLSpanElement>(null)
  const crowd1 = useRef<HTMLSpanElement>(null)
  const comboRef = useRef<HTMLSpanElement>(null)
  const windRef = useRef<HTMLSpanElement>(null)
  const bpmRef = useRef<HTMLSpanElement>(null)
  const clockRef = useRef<HTMLSpanElement>(null)
  const gameRef = useRef<Game | null>(null)
  const sfxRef = useRef<Sfx | null>(null)
  const [screen, setScreen] = useState<Screen>('title')
  const screenRef = useRef<Screen>('title')
  const [level, setLevel] = useState(0)
  const levelRef = useRef(0)
  const [duel, setDuel] = useState(false)
  const duelRef = useRef(false)
  const [players, setPlayers] = useState(1)
  const [progress, setProgress] = useState<Progress>(loadProgress)
  const progressRef = useRef(progress)
  const [muted, setMuted] = useState(() => read('muted') === '1')
  const [rows, setRows] = useState<ScriptRow[]>([])
  const [stamp, setStamp] = useState<{ text: string; n: number } | null>(null)
  const [result, setResult] = useState<{ r: Result[]; best: boolean; prev: number; stars: number } | null>(null)
  const date = useMemo(() => today(), [])
  const daily = useMemo(() => dailyShow(date), [date])
  const [dailyBest, setDailyBest] = useState(() => Number(read('daily:' + date)) || 0)

  const showOf = useCallback((i: number): ShowDef => (i === DAILY ? daily : SHOWS[i]), [daily])
  const D = showOf(level)
  const go = useCallback((sc: Screen) => { screenRef.current = sc; setScreen(sc) }, [])

  const onEvent = useCallback((e: GameEvent) => {
    if (e.type === 'script') setRows(e.rows)
    else if (e.type === 'stamp') setStamp((p) => ({ text: e.text, n: (p?.n ?? 0) + 1 }))
    else if (e.type === 'end') {
      const i = levelRef.current
      const def = i === DAILY ? daily : SHOWS[i]
      const r0 = e.results[0]
      const st = starsFor(def, r0.frac, r0.failed)
      if (duelRef.current) {
        setResult({ r: e.results, best: false, prev: 0, stars: st })
      } else if (i === DAILY) {
        const prev = Number(read('daily:' + date)) || 0
        const best = !r0.failed && r0.score > prev
        if (best) { write('daily:' + date, String(r0.score)); write('dghost:' + date, JSON.stringify(r0.errs)); setDailyBest(r0.score) }
        setResult({ r: e.results, best, prev, stars: st })
      } else {
        const p = progressRef.current
        const prev = p.score[i]
        const best = !r0.failed && r0.score > prev
        const next: Progress = {
          best: p.best.map((b, k) => (k === i && best ? r0.frac : b)),
          score: p.score.map((b, k) => (k === i && best ? r0.score : b)),
          stars: p.stars.map((b, k) => (k === i ? Math.max(b, st) : b)),
        }
        progressRef.current = next
        setProgress(next)
        write('progress', JSON.stringify(next))
        if (best) write('ghost:' + i, JSON.stringify(r0.errs))
        setResult({ r: e.results, best, prev, stars: st })
      }
      sfxRef.current?.fanfare(st > 0 || duelRef.current)
      go('done')
    }
  }, [daily, date, go])
  const onEventRef = useRef(onEvent)
  useEffect(() => { onEventRef.current = onEvent }, [onEvent])

  useEffect(() => {
    if (!stamp) return
    const id = window.setTimeout(() => setStamp(null), 1300)
    return () => window.clearTimeout(id)
  }, [stamp])

  useEffect(() => {
    const host = hostRef.current
    if (!host || !strip0.current || !strip1.current || !score0.current || !score1.current || !crowd0.current || !crowd1.current ||
      !comboRef.current || !windRef.current || !bpmRef.current || !clockRef.current) return
    const sfx = new Sfx()
    sfx.muted = read('muted') === '1'
    sfxRef.current = sfx
    const game = createGame(host, [strip0.current, strip1.current], sfx,
      { score: [score0.current, score1.current], crowd: [crowd0.current, crowd1.current], combo: comboRef.current, wind: windRef.current, bpm: bpmRef.current, clock: clockRef.current },
      (e) => onEventRef.current(e))
    gameRef.current = game
    // a hook for the headless playtest, only in the dev server
    if (import.meta.env.DEV) (window as unknown as { __fuseTime: unknown }).__fuseTime = { now: () => sfx.now(), state: () => game.state() }
    return () => { game.dispose(); sfx.dispose(); gameRef.current = null; sfxRef.current = null }
  }, [])

  const start = useCallback((i: number, two = duelRef.current) => {
    sfxRef.current?.init()
    sfxRef.current?.click()
    levelRef.current = i
    setLevel(i)
    duelRef.current = two
    setDuel(two)
    setRows([])
    setStamp(null)
    setResult(null)
    const ghost = two ? null : loadGhost(i === DAILY ? 'dghost:' + date : 'ghost:' + i)
    go('play')
    gameRef.current?.play(showOf(i), i === DAILY ? 20 : i, two, ghost)
  }, [date, go, showOf])

  const pause = useCallback((p: boolean) => {
    if (p && screenRef.current !== 'play') return
    if (!p && screenRef.current !== 'paused') return
    gameRef.current?.setPaused(p)
    go(p ? 'paused' : 'play')
  }, [go])

  const toTitle = useCallback(() => {
    gameRef.current?.setPaused(false)
    gameRef.current?.demo()
    go('title')
  }, [go])

  const toggleMute = useCallback(() => {
    setMuted((m) => { const n = !m; sfxRef.current?.setMuted(n); write('muted', n ? '1' : '0'); return n })
  }, [])

  useEffect(() => {
    const lane = (code: string, two: boolean): [number, number] | null => {
      for (let p = 0; p < 2; p++) {
        const k = CODES[p].indexOf(code)
        if (k >= 0) return two ? [p, k] : [0, k]
      }
      const d = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(code)
      return d >= 0 && !two ? [0, d] : null
    }
    const down = (e: KeyboardEvent) => {
      const sc = screenRef.current
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (sc === 'play') {
        const l = lane(e.code, duelRef.current)
        if (l) { e.preventDefault(); if (!e.repeat) gameRef.current?.fire(l[0], l[1], e.timeStamp); return }
      }
      if (e.repeat) return
      if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { if (sc === 'play') pause(true); else if (sc === 'paused') pause(false) }
      else if (e.key === 'r' || e.key === 'R') { if (sc !== 'title') { gameRef.current?.setPaused(false); start(levelRef.current) } }
      else if (e.key === 'm' || e.key === 'M') toggleMute()
      else if (e.key === 'Enter' && sc === 'done') {
        const n = levelRef.current + 1
        if (levelRef.current !== DAILY && !duelRef.current && n < SHOWS.length && progressRef.current.stars[levelRef.current] > 0) start(n)
      }
    }
    const blur = () => { if (screenRef.current === 'play') pause(true) }
    const vis = () => { if (document.hidden) blur() }
    window.addEventListener('keydown', down)
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', vis)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('blur', blur)
      document.removeEventListener('visibilitychange', vis)
    }
  }, [pause, start, toggleMute])

  const unlocked = (i: number) => i === 0 || progress.stars[i - 1] > 0
  const total = progress.stars.reduce((a, b) => a + b, 0)
  const isDaily = level === DAILY
  const last = level === SHOWS.length - 1
  const playing = screen === 'play' || screen === 'paused'
  const racks = D.racks
  const r0 = result?.r[0]

  const rackBtn = (p: number, i: number, cal: Cal) => (
    <button
      key={`${p}${i}`}
      type="button"
      className={s.rack}
      aria-label={`Fire the ${calName(cal)} rack`}
      onPointerDown={(e) => { e.preventDefault(); gameRef.current?.fire(p, i, e.timeStamp) }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') e.preventDefault() }}
    >
      <span className={s.rk}>{KEYS[p][i]}</span>
      <span className={s.rc}>{calName(cal)}</span>
      <span className={s.rr}>{cal ? `${rise(cal).toFixed(1)} s` : 'no climb'}</span>
    </button>
  )

  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} aria-label="The harbour and the barge" />

      <div className={s.hud} data-show={playing ? '1' : '0'} data-duel={duel ? '1' : '0'}>
        <div className={s.top}>
          <div className={`${s.cell} ${s.name}`}><span className={s.k}>{isDaily ? `Daily · ${date}` : `Show ${level + 1}`}</span><span className={s.v}>{D.name}</span></div>
          <div className={s.cell}><span className={s.k}>{duel ? 'P1 score' : 'Score'}</span><span className={s.v} ref={score0}>0</span></div>
          <div className={`${s.cell} ${s.crowdCell}`}><span className={s.k}>{duel ? 'P1 crowd' : 'Crowd'}</span><span className={s.meter}><span ref={crowd0} /></span></div>
          <div className={s.cell} data-duelonly="1"><span className={s.k}>P2 score</span><span className={s.v} ref={score1}>0</span></div>
          <div className={`${s.cell} ${s.crowdCell}`} data-duelonly="1"><span className={s.k}>P2 crowd</span><span className={s.meter}><span ref={crowd1} /></span></div>
          <div className={`${s.cell} ${s.narrowHide}`} data-soloonly="1"><span className={s.k}>Run</span><span className={s.v} ref={comboRef}>0</span></div>
          <div className={`${s.cell} ${s.narrowHide}`}><span className={s.k}>Wind</span><span className={s.v} ref={windRef}>calm</span></div>
          <div className={`${s.cell} ${s.narrowHide}`}><span className={s.k}>Tempo</span><span className={s.v} ref={bpmRef}>0</span></div>
          <div className={`${s.cell} ${s.narrowHide}`}><span className={s.k}>Time</span><span className={s.v} ref={clockRef}>0:00.0</span></div>
          <div className={s.btns}>
            <button type="button" onClick={() => pause(screen === 'play')}>{screen === 'paused' ? 'Resume' : 'Pause'}</button>
            <button type="button" onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
          </div>
        </div>

        {!duel && (
          <section className={s.script} aria-label="Firing script">
            <header><span>Firing script</span><span>{rackList(racks)}</span></header>
            <table>
              <thead><tr><th>Cue</th><th>Burst</th><th>Rack</th><th>Shell</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} data-next={r.next ? '1' : '0'} data-done={r.grade ? '1' : '0'}>
                    <td>{String(r.no).padStart(3, '0')}</td>
                    <td>{fmtT(r.T)}</td>
                    <td>{KEYS[0][r.rack]}</td>
                    <td>
                      <i style={{ background: PAL[r.color] }} aria-hidden="true" />
                      {r.spare ? 'spare ' : ''}{r.cal ? `${r.cal}"` : ''} {r.chain > 1 ? `chain of ${r.chain}` : FX_NAME[r.fx].toLowerCase()}, {COLOR_NAME[r.color]}
                    </td>
                    <td>{r.grade && <b data-g={r.grade}>{gradeText[r.grade]}</b>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        {stamp && <div key={stamp.n} className={s.stamp} role="status">{stamp.text}</div>}

        <div className={s.board}>
          <canvas ref={strip0} className={s.strip} data-lanes={racks.length} aria-label="Fuse board: each cue must be fired as it crosses its red line" />
          <div className={s.racks} data-n={racks.length}>{racks.map((c, i) => rackBtn(0, i, c))}</div>
          <canvas ref={strip1} className={`${s.strip} ${s.strip2}`} data-lanes={racks.length} aria-label="Fuse board for player two" />
          {duel && <div className={s.racks} data-n={racks.length}>{racks.map((c, i) => rackBtn(1, i, c))}</div>}
        </div>
      </div>

      {screen === 'title' && (
        <div className={`${s.overlay} ${s.titleOverlay}`}>
          <div className={`${s.sheet} ${s.wide}`}>
            <p className={s.kicker}>Firing script · {SHOWS.length} shows · harbour barge</p>
            <h1 className={s.title}>Fuse Time</h1>
            <p className={s.how}>
              Every shell climbs for its own time before it bursts, two thirds of a second per inch. Fire each rack (A S D F, or tap) as its cue
              crosses the red line and the burst lands on the beat.
            </p>
            <div className={s.mode} role="group" aria-label="Players">
              <button type="button" aria-pressed={players === 1} onClick={() => setPlayers(1)}>One shooter</button>
              <button type="button" aria-pressed={players === 2} onClick={() => setPlayers(2)} className={s.duelBtn}>Two barges</button>
              <span className={s.dim}>{players === 2 ? 'P1 fires A S D F, P2 fires J K L ;. Same show, side by side.' : 'Clear a show to open the next.'}</span>
            </div>
            <button type="button" className={s.freeBtn} onClick={() => start(DAILY, players === 2)}>
              <span>Daily show</span>
              <span className={s.dim}>{rackList(daily.racks)} · {daily.bpm} bpm{daily.wind ? ', wind' : ''}{daily.sleepers ? ', misfires' : ''} · same show for everyone today · best {dailyBest || 'none'}</span>
            </button>
            <ol className={s.shows}>
              {SHOWS.map((sh, i) => (
                <li key={sh.name}>
                  <button type="button" disabled={!unlocked(i)} onClick={() => start(i, players === 2)}>
                    <span className={s.num}>{String(i + 1).padStart(2, '0')}</span>
                    <span className={s.sname}>{sh.name}{sh.twist && <span className={s.tag}>new: {sh.twist}</span>}</span>
                    <span className={s.marks}>{unlocked(i) ? marks(progress.stars[i]) : 'locked'}</span>
                    <span className={s.best}>{progress.best[i] ? pct(progress.best[i]) : sh.racks.map((c) => (c ? `${c}"` : 'M')).join(' ')}</span>
                  </button>
                </li>
              ))}
            </ol>
            <div className={s.row}>
              <span className={s.dim}>{total} of {SHOWS.length * 3} marks · P pause · R restart · M sound</span>
              <button type="button" className={s.link} onClick={toggleMute} aria-pressed={muted}>{muted ? 'Sound off' : 'Sound on'}</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'paused' && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>{isDaily ? `Daily show · ${date}` : `Show ${level + 1} · ${D.name}`}</p>
            <h2 className={s.h2}>Paused</h2>
            <p className={s.how}>{D.tip}</p>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => pause(false)}>Resume</button>
              <button type="button" onClick={() => { gameRef.current?.setPaused(false); start(level) }}>Restart show</button>
              <button type="button" onClick={toTitle}>All shows</button>
            </div>
          </div>
        </div>
      )}

      {screen === 'done' && result && r0 && (
        <div className={s.overlay}>
          <div className={s.sheet}>
            <p className={s.kicker}>{isDaily ? `Daily show · ${date}` : `Show ${level + 1} · ${D.name}`}</p>
            {duel ? (
              <>
                <h2 className={s.h2}>{result.r[0].score === result.r[1].score ? 'A draw' : result.r[0].score > result.r[1].score ? 'Player 1 wins' : 'Player 2 wins'}</h2>
                <dl className={`${s.stats} ${s.stats2}`}>
                  {result.r.map((r, p) => (
                    <div key={p}><dt>Player {p + 1}</dt><dd>{r.score}</dd><dd className={s.small}>{pct(r.frac)} · {r.counts.perfect} perfect · {r.counts.miss} missed</dd></div>
                  ))}
                </dl>
              </>
            ) : (
              <>
                <h2 className={s.h2}>{r0.failed ? 'The crowd went home' : `${r0.score} points`}</h2>
                <dl className={s.stats}>
                  <div><dt>Of the score</dt><dd>{pct(r0.frac)}</dd></div>
                  <div><dt>{result.best ? 'Previous best' : 'Your best'}</dt><dd>{result.best ? (result.prev || 'none') : (isDaily ? dailyBest : progress.score[level]) || 'none'}</dd></div>
                  <div><dt>Longest run</dt><dd>{r0.bestCombo}</dd></div>
                  <div><dt>Marks</dt><dd className={s.big}>{marks(result.stars)}</dd></div>
                </dl>
                <p className={s.tally}>
                  {(['perfect', 'good', 'fair', 'off', 'miss'] as const).map((g) => <span key={g}><b>{r0.counts[g]}</b> {g}</span>)}
                </p>
                <p className={s.how}>
                  {r0.failed
                    ? 'Too many shells off the beat and the quay emptied. Restart and the script is the same.'
                    : result.stars === 0
                      ? `One mark needs ${pct(D.pass)} of the ${r0.max} points.`
                      : result.stars < 3
                        ? `Three marks need ${pct(D.three)}.`
                        : 'Three marks.'}
                  {result.best && ' Your timings are saved as the ghost ticks for next time.'}
                </p>
              </>
            )}
            <div className={s.actions}>
              {!isDaily && !last && !duel && result.stars > 0 && <button type="button" className={s.primary} onClick={() => start(level + 1)}>Next show</button>}
              <button type="button" className={isDaily || last || duel || result.stars === 0 ? s.primary : undefined} onClick={() => start(level)}>Fire it again</button>
              <button type="button" onClick={toTitle}>All shows</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
