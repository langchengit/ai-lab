import { useMemo, useState } from 'react'
import s from './compass-points.module.css'

const ABBR = [
  'N', 'NbE', 'NNE', 'NEbN', 'NE', 'NEbE', 'ENE', 'EbN', 'E', 'EbS', 'ESE', 'SEbE', 'SE', 'SEbS', 'SSE', 'SbE',
  'S', 'SbW', 'SSW', 'SWbS', 'SW', 'SWbW', 'WSW', 'WbS', 'W', 'WbN', 'WNW', 'NWbW', 'NW', 'NWbN', 'NNW', 'NbW',
]
const WORD: Record<string, string> = { N: 'north', E: 'east', S: 'south', W: 'west' }
function spell(a: string) {
  const part = (p: string) => (p.length === 1 ? WORD[p] : p.length === 2 ? WORD[p[0]] + WORD[p[1]] : WORD[p[0]] + '-' + WORD[p[1]] + WORD[p[2]])
  const [x, y] = a.split('b')
  const t = y ? `${part(x)} by ${WORD[y]}` : part(x)
  return t[0].toUpperCase() + t.slice(1)
}
const show = (a: string) => a.replace('b', ' by ')
const STEP = 11.25
const POINTS = ABBR.map((a, i) => ({ i, abbr: a, name: spell(a), deg: i * STEP, rank: i % 8 === 0 ? 'cardinal' : i % 4 === 0 ? 'intercardinal' : i % 2 === 0 ? 'half-wind' : 'quarter-wind' }))
const RANK_NOTE: Record<string, string> = {
  cardinal: 'One of the four cardinal points.',
  intercardinal: 'An intercardinal point, halfway between two cardinals.',
  'half-wind': 'A half-wind, halfway between a cardinal and an intercardinal.',
  'quarter-wind': 'A by-point, one point off its neighbour toward the named direction.',
}
const ORDER: Record<string, number> = { 'quarter-wind': 0, 'half-wind': 1, intercardinal: 2, cardinal: 3 }
const fmtDeg = (d: number) => (Math.round(d * 100) / 100).toString().replace(/\.0+$/, '') + '°'
const nearest = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / STEP) % 32]

export default function CompassPoints() {
  const [sel, setSel] = useState(2)
  const [input, setInput] = useState('200')
  const [quiz, setQuiz] = useState<{ q: number; pick: number | null; score: number; tries: number; streak: number }>({ q: 13, pick: null, score: 0, tries: 0, streak: 0 })
  const p = POINTS[sel]
  const typed = Number(input)
  const hit = Number.isFinite(typed) && input.trim() !== '' ? nearest(typed) : null
  const choices = useMemo(() => {
    const q = quiz.q
    const set = new Set([q, (q + 1) % 32, (q + 31) % 32, (q + 16) % 32])
    const arr = [...set]
    // fixed shuffle from the question number so the order does not jump on re-render
    return arr.sort((a, b) => ((a * 7 + q * 3) % 11) - ((b * 7 + q * 3) % 11))
  }, [quiz.q])
  const answer = (i: number) => {
    if (quiz.pick !== null) return
    const ok = i === quiz.q
    setQuiz((z) => ({ ...z, pick: i, score: z.score + (ok ? 1 : 0), tries: z.tries + 1, streak: ok ? z.streak + 1 : 0 }))
  }
  const nextQ = () => setQuiz((z) => ({ ...z, q: (z.q + 7 + Math.floor(Math.random() * 17)) % 32, pick: null }))

  const R = 150
  const ray = (deg: number, r: number) => { const a = (deg * Math.PI) / 180; return [Math.sin(a) * r, -Math.cos(a) * r] }

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>A reference card</p>
        <h1 className={s.title}>Compass Points</h1>
        <p className={s.lede}>The 32 points of the mariner's compass, each 11¼° apart, with their names, bearings and the order sailors recite them in.</p>
      </header>

      <div className={s.grid}>
        <figure className={s.cardWrap}>
          <svg className={s.card} viewBox="-180 -180 360 360" role="img" aria-label="Compass card with 32 points">
            <circle r={172} className={s.ring} />
            <circle r={158} className={s.ring2} />
            {Array.from({ length: 360 }, (_, d) => d).filter((d) => d % 5 === 0).map((d) => {
              const [x1, y1] = ray(d, d % 10 === 0 ? 158 : 163), [x2, y2] = ray(d, 172)
              return <line key={d} x1={x1} y1={y1} x2={x2} y2={y2} className={s.tick} />
            })}
            {[...POINTS].sort((a, b) => ORDER[a.rank] - ORDER[b.rank]).map((q) => {
              const len = q.rank === 'cardinal' ? R : q.rank === 'intercardinal' ? R * 0.74 : q.rank === 'half-wind' ? R * 0.6 : R * 0.48
              const w = q.rank === 'cardinal' ? 16 : q.rank === 'intercardinal' ? 12 : q.rank === 'half-wind' ? 8 : 5
              const [tx, ty] = ray(q.deg, len)
              const [lx, ly] = ray(q.deg - 90, w), [rx, ry] = ray(q.deg + 90, w)
              const dark = q.i % 2 === 0
              return (
                <g key={q.i} className={s.pt} data-on={q.i === sel ? '1' : '0'} onClick={() => setSel(q.i)} role="button" tabIndex={0} aria-label={q.name}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSel(q.i) } }}>
                  <polygon points={`${tx},${ty} ${lx},${ly} 0,0`} className={dark ? s.dark : s.light} />
                  <polygon points={`${tx},${ty} ${rx},${ry} 0,0`} className={dark ? s.light : s.dark} />
                </g>
              )
            })}
            {(['N', 'E', 'S', 'W'] as const).map((c, k) => { const [x, y] = ray(k * 90, 132); return <text key={c} x={x} y={y + 7} className={s.cardinal}>{c}</text> })}
            <circle r={6} className={s.pin} />
            {(() => { const [x, y] = ray(p.deg, 168); return <circle cx={x} cy={y} r={5} className={s.mark} /> })()}
          </svg>
          <figcaption className={s.caption}>Click a point, or use the list.</figcaption>
        </figure>

        <section className={s.detail} aria-live="polite">
          <p className={s.k}>Point {sel + 1} of 32 · {p.rank}</p>
          <h2 className={s.name}>{p.name}</h2>
          <p className={s.abbr}>{show(p.abbr)}</p>
          <dl className={s.facts}>
            <div><dt>Bearing</dt><dd>{fmtDeg(p.deg)}</dd></div>
            <div><dt>Covers</dt><dd>{fmtDeg((p.deg - 5.625 + 360) % 360)} to {fmtDeg(p.deg + 5.625)}</dd></div>
            <div><dt>Opposite</dt><dd>{show(POINTS[(sel + 16) % 32].abbr)}</dd></div>
          </dl>
          <p className={s.note}>{RANK_NOTE[p.rank]}</p>
          <div className={s.stepper}>
            <button type="button" onClick={() => setSel((sel + 31) % 32)}>Previous point</button>
            <button type="button" onClick={() => setSel((sel + 1) % 32)}>Next point</button>
          </div>

          <label className={s.lookup}>
            <span>Degrees to point</span>
            <input inputMode="decimal" value={input} onChange={(e) => setInput(e.target.value)} aria-describedby="lookup-out" />
          </label>
          <p id="lookup-out" className={s.out}>{hit ? <>{fmtDeg(((typed % 360) + 360) % 360)} is <b>{hit.name}</b> ({show(hit.abbr)}), {fmtDeg(Math.abs(((((typed - hit.deg) % 360) + 540) % 360) - 180))} off its centre.</> : 'Type a bearing from 0 to 360.'}</p>
        </section>
      </div>

      <section className={s.section}>
        <h2 className={s.h2}>Boxing the compass</h2>
        <p className={s.body}>Reciting all 32 points in order, clockwise from north. Apprentice sailors were expected to do it from memory.</p>
        <ol className={s.box}>
          {POINTS.map((q) => (
            <li key={q.i}><button type="button" data-on={q.i === sel ? '1' : '0'} onClick={() => setSel(q.i)}><span className={s.num}>{fmtDeg(q.deg)}</span><span>{q.name}</span></button></li>
          ))}
        </ol>
      </section>

      <section className={s.section}>
        <h2 className={s.h2}>How the names are built</h2>
        <ol className={s.rules}>
          <li><b>4 cardinals.</b> North, east, south, west, 90° apart.</li>
          <li><b>4 intercardinals.</b> Halfway between: northeast, southeast, southwest, northwest.</li>
          <li><b>8 half-winds.</b> Halfway again, named with the cardinal first: north-northeast, east-northeast and so on.</li>
          <li><b>16 by-points.</b> One point (11¼°) from a main point toward a cardinal: north by east is one point east of north.</li>
          <li><b>Quarter points.</b> Each point can be split in four, 2.8125° each, giving 128 divisions, written like "N¼E".</li>
        </ol>
      </section>

      <section className={s.section}>
        <h2 className={s.h2}>Drill</h2>
        <p className={s.body}>Which point is <b className={s.big}>{fmtDeg(POINTS[quiz.q].deg)}</b>?</p>
        <div className={s.choices}>
          {choices.map((i) => (
            <button key={i} type="button" onClick={() => answer(i)} disabled={quiz.pick !== null}
              data-state={quiz.pick === null ? '' : i === quiz.q ? 'right' : i === quiz.pick ? 'wrong' : ''}>{POINTS[i].name}</button>
          ))}
        </div>
        <p className={s.score}>
          {quiz.pick !== null && (quiz.pick === quiz.q ? 'Right. ' : `No, that is ${fmtDeg(POINTS[quiz.pick].deg)}. `)}
          {quiz.score} of {quiz.tries} right{quiz.streak > 1 ? `, ${quiz.streak} in a row` : ''}.
          {quiz.pick !== null && <button type="button" className={s.next} onClick={nextQ} autoFocus>Next</button>}
        </p>
      </section>
    </div>
  )
}
