import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import s from './pace-sheet.module.css'
import { KM, MI, clock, parseClock, parseNum, planSplits, trimNum } from './math'

type Sport = 'run' | 'ride'
type Unit = 'km' | 'mi'
type Solve = 'time' | 'pace' | 'distance'

const PRESETS = [
  { id: '5k', label: '5K', m: 5000 },
  { id: '10k', label: '10K', m: 10000 },
  { id: 'half', label: 'Half marathon', m: 21097.5 },
  { id: 'full', label: 'Marathon', m: 42195 },
  { id: 'mile', label: 'Mile', m: MI },
  { id: 'custom', label: 'Custom', m: 0 },
]

interface Inputs {
  sport: Sport
  unit: Unit
  solve: Solve
  preset: string
  dist: string // custom distance, in the current unit
  time: string
  pace: string // per current unit
  speed: string // per hour, current unit
  faster: number // percent
}

const DEFAULTS: Inputs = {
  sport: 'run',
  unit: 'km',
  solve: 'pace',
  preset: 'full',
  dist: '42.195',
  time: '3:30:00',
  pace: '4:58',
  speed: '30',
  faster: 2,
}

const KEY = 'ai-lab:pace-sheet:inputs'
const unitM = (u: Unit) => (u === 'km' ? KM : MI)

export default function PaceSheet() {
  const [inp, setInp] = useState<Inputs>(DEFAULTS)
  const loaded = useRef(false)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY)
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Inputs>
        setInp((d) => ({ ...d, ...saved }))
      }
    } catch {
      /* storage blocked: keep defaults */
    }
    loaded.current = true
  }, [])

  useEffect(() => {
    if (!loaded.current) return
    try {
      localStorage.setItem(KEY, JSON.stringify(inp))
    } catch {
      /* ignore */
    }
  }, [inp])

  const set = <K extends keyof Inputs>(k: K, v: Inputs[K]) => setInp((p) => ({ ...p, [k]: v }))
  const U = unitM(inp.unit)
  const preset = PRESETS.find((p) => p.id === inp.preset) ?? PRESETS[5]

  // ---- read the two given values, solve the third ----
  const given = useMemo(() => {
    const distM = preset.id === 'custom' ? (parseNum(inp.dist) ?? NaN) * U : preset.m
    const time = parseClock(inp.time) ?? NaN
    let secPerM = NaN
    if (inp.sport === 'run') {
      const p = parseClock(inp.pace)
      if (p) secPerM = p / U
    } else {
      const v = parseNum(inp.speed)
      if (v) secPerM = 3600 / (v * U)
    }
    return { distM, time, secPerM }
  }, [inp, preset, U])

  const result = useMemo(() => {
    let { distM, time, secPerM } = given
    let err = ''
    if (inp.solve === 'time') {
      if (!(distM > 0)) err = 'Enter a distance.'
      else if (!(secPerM > 0)) err = inp.sport === 'run' ? 'Enter a pace like 4:45.' : 'Enter a speed like 28.5.'
      else time = distM * secPerM
    } else if (inp.solve === 'pace') {
      if (!(distM > 0)) err = 'Enter a distance.'
      else if (!(time > 0)) err = 'Enter a time like 1:45:00.'
      else secPerM = time / distM
    } else {
      if (!(time > 0)) err = 'Enter a time like 1:45:00.'
      else if (!(secPerM > 0)) err = inp.sport === 'run' ? 'Enter a pace like 4:45.' : 'Enter a speed like 28.5.'
      else distM = time / secPerM
    }
    if (!err && distM > 2_000_000) err = 'That distance is over 2000 km.'
    return err ? { err } : { err: '', distM, time, secPerM }
  }, [given, inp.solve, inp.sport])

  const ok = !result.err && result.distM !== undefined
  const distM = ok ? result.distM! : NaN
  const time = ok ? result.time! : NaN
  const secPerM = ok ? result.secPerM! : NaN

  const plan = useMemo(
    () => (ok ? planSplits(distM, time, U, inp.faster, 400) : null),
    [ok, distM, time, U, inp.faster],
  )

  // ---- unit and preset changes convert the typed values ----
  const changeUnit = (u: Unit) => {
    if (u === inp.unit) return
    const from = unitM(inp.unit)
    const to = unitM(u)
    setInp((p) => {
      const next = { ...p, unit: u }
      const d = parseNum(p.dist)
      if (d) next.dist = trimNum((d * from) / to, 3)
      const pc = parseClock(p.pace)
      if (pc) next.pace = clock((pc / from) * to)
      const sp = parseNum(p.speed)
      if (sp) next.speed = trimNum((sp * from) / to, 2)
      return next
    })
  }

  const pickPreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id)
    if (!p) return
    setInp((prev) => ({
      ...prev,
      preset: id,
      dist: id === 'custom' ? prev.dist : trimNum(p.m / unitM(prev.unit), 4),
      solve: prev.solve === 'distance' && id !== 'custom' ? 'pace' : prev.solve,
    }))
  }

  const u = inp.unit
  const solvedValue = (f: Solve) => {
    if (inp.solve !== f) return null
    if (!ok) return '-'
    if (f === 'time') return clock(time, true)
    if (f === 'distance') return `${trimNum(distM / U, 3)} ${u}`
    return inp.sport === 'run' ? `${clock(secPerM * U)} /${u}` : `${trimNum(3600 / (secPerM * U), 2)} ${u}/h`
  }

  const distShown = preset.id === 'custom' ? inp.dist : trimNum(preset.m / U, 4)
  const bandTitle = preset.id !== 'custom' && inp.solve !== 'distance' ? preset.label : ok ? `${trimNum(distM / U, 2)} ${u}` : ''

  return (
    <div className={s.page}>
      <div className={s.sheet}>
        <header className={s.bib}>
          <span className={`${s.pin} ${s.pinTL}`} aria-hidden="true" />
          <span className={`${s.pin} ${s.pinTR}`} aria-hidden="true" />
          <span className={`${s.pin} ${s.pinBL}`} aria-hidden="true" />
          <span className={`${s.pin} ${s.pinBR}`} aria-hidden="true" />
          <div className={s.bibTop}>
            <span>Timing sheet</span>
            <span>Run / ride</span>
          </div>
          <h1 className={s.title}>Pace Sheet</h1>
          <p className={s.sub}>Give it two of distance, time and pace. It works out the third and the splits.</p>
        </header>

        <section className={s.entry} aria-labelledby="entry-h">
          <h2 id="entry-h" className={s.h2}>
            <span>01</span> Entry
          </h2>

          <div className={s.toggles}>
            <fieldset className={s.seg}>
              <legend>Sport</legend>
              {(['run', 'ride'] as Sport[]).map((v) => (
                <label key={v} className={inp.sport === v ? s.on : ''}>
                  <input type="radio" name="sport" checked={inp.sport === v} onChange={() => set('sport', v)} />
                  {v === 'run' ? 'Run (pace)' : 'Ride (speed)'}
                </label>
              ))}
            </fieldset>
            <fieldset className={s.seg}>
              <legend>Units</legend>
              {(['km', 'mi'] as Unit[]).map((v) => (
                <label key={v} className={u === v ? s.on : ''}>
                  <input type="radio" name="unit" checked={u === v} onChange={() => changeUnit(v)} />
                  {v === 'km' ? 'Kilometres' : 'Miles'}
                </label>
              ))}
            </fieldset>
            <fieldset className={s.seg}>
              <legend>Solve for</legend>
              {(['time', 'pace', 'distance'] as Solve[]).map((v) => (
                <label key={v} className={inp.solve === v ? s.on : ''}>
                  <input type="radio" name="solve" checked={inp.solve === v} onChange={() => set('solve', v)} />
                  {v === 'pace' ? (inp.sport === 'run' ? 'Pace' : 'Speed') : v === 'time' ? 'Time' : 'Distance'}
                </label>
              ))}
            </fieldset>
          </div>

          <div className={s.presets} role="group" aria-label="Distance presets">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={inp.preset === p.id ? s.presetOn : s.preset}
                aria-pressed={inp.preset === p.id}
                onClick={() => pickPreset(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className={s.fields}>
            <Field label={`Distance (${u})`} id="f-dist" solved={solvedValue('distance')}>
              <input
                id="f-dist"
                inputMode="decimal"
                value={distShown}
                onChange={(e) => setInp((p) => ({ ...p, preset: 'custom', dist: e.target.value }))}
              />
            </Field>
            <Field label="Time (h:mm:ss)" id="f-time" solved={solvedValue('time')}>
              <input id="f-time" inputMode="numeric" value={inp.time} onChange={(e) => set('time', e.target.value)} />
            </Field>
            {inp.sport === 'run' ? (
              <Field label={`Pace (min/${u})`} id="f-pace" solved={solvedValue('pace')}>
                <input id="f-pace" inputMode="numeric" value={inp.pace} onChange={(e) => set('pace', e.target.value)} />
              </Field>
            ) : (
              <Field label={`Speed (${u}/h)`} id="f-speed" solved={solvedValue('pace')}>
                <input id="f-speed" inputMode="decimal" value={inp.speed} onChange={(e) => set('speed', e.target.value)} />
              </Field>
            )}
          </div>
          <p className={s.err} role="status">
            {result.err}
          </p>
        </section>

        <section className={s.readout} aria-labelledby="read-h">
          <h2 id="read-h" className={s.h2}>
            <span>02</span> Readout
          </h2>
          <dl className={s.grid}>
            <div>
              <dt>Finish</dt>
              <dd>{ok ? clock(time, true) : '-'}</dd>
            </div>
            <div>
              <dt>Distance</dt>
              <dd>{ok ? `${trimNum(distM / KM, 3)} km` : '-'}</dd>
              <dd className={s.small}>{ok ? `${trimNum(distM / MI, 3)} mi` : ''}</dd>
            </div>
            <div>
              <dt>Pace /km</dt>
              <dd>{ok ? clock(secPerM * KM) : '-'}</dd>
            </div>
            <div>
              <dt>Pace /mi</dt>
              <dd>{ok ? clock(secPerM * MI) : '-'}</dd>
            </div>
            <div>
              <dt>km/h</dt>
              <dd>{ok ? (3600 / (secPerM * KM)).toFixed(2) : '-'}</dd>
            </div>
            <div>
              <dt>mph</dt>
              <dd>{ok ? (3600 / (secPerM * MI)).toFixed(2) : '-'}</dd>
            </div>
          </dl>
        </section>

        <section className={s.splitsSec} aria-labelledby="split-h">
          <h2 id="split-h" className={s.h2}>
            <span>03</span> Splits per {u === 'km' ? 'kilometre' : 'mile'}
          </h2>

          <div className={s.planner}>
            <label htmlFor="f-neg" className={s.sliderLabel}>
              Second half faster by <b>{inp.faster.toFixed(1)}%</b>
            </label>
            <input
              id="f-neg"
              type="range"
              min={0}
              max={5}
              step={0.5}
              value={inp.faster}
              onChange={(e) => set('faster', Number(e.target.value))}
            />
            <p className={s.note}>
              Pace changes in a straight line from start to finish. At 0% every split is even.
            </p>
          </div>

          {ok && !plan && <p className={s.err}>Too many splits to list. Try a shorter distance.</p>}
          {plan && (
            <>
              <div className={s.summary}>
                <div>
                  <span>First half</span>
                  <b>{clock(plan.firstHalf, true)}</b>
                </div>
                <div>
                  <span>Second half</span>
                  <b>{clock(plan.secondHalf, true)}</b>
                </div>
                <div>
                  <span>Start pace</span>
                  <b>{paceText(plan.startPace, U, inp.sport, u)}</b>
                </div>
                <div>
                  <span>Finish pace</span>
                  <b>{paceText(plan.endPace, U, inp.sport, u)}</b>
                </div>
              </div>

              <div className={s.tableWrap}>
                <table className={s.table}>
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">To ({u})</th>
                      <th scope="col">Split</th>
                      <th scope="col">{inp.sport === 'run' ? `Pace /${u}` : `${u}/h`}</th>
                      <th scope="col">Elapsed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plan.splits.map((sp) => (
                      <tr key={sp.index}>
                        <td>{sp.index}</td>
                        <td>{trimNum(sp.to / U, 2)}</td>
                        <td>{clock(sp.time)}</td>
                        <td>{paceText(sp.exact / (sp.to - sp.from), U, inp.sport, u, false)}</td>
                        <td className={s.cum}>{clock(sp.cum, true)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={2}>Sum of splits</td>
                      <td>{clock(plan.sum, true)}</td>
                      <td colSpan={2} className={plan.sum === plan.target ? s.match : s.miss}>
                        {plan.sum === plan.target ? `= target ${clock(plan.target, true)}` : `target ${clock(plan.target, true)}`}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <p className={s.note}>
                Split times are the gaps between rounded elapsed times, so they always add up to the finish time to the
                second.
              </p>
            </>
          )}
        </section>

        {plan && (
          <section className={s.bandSec} aria-labelledby="band-h">
            <div className={s.bandHead}>
              <h2 id="band-h" className={s.h2}>
                <span>04</span> Wristband
              </h2>
              <button type="button" className={s.print} onClick={() => window.print()}>
                Print band
              </button>
            </div>
            <p className={s.note}>Prints only the strip below. Cut along the outer rule and tape it round your wrist.</p>
            <div className={s.band} aria-label="Wristband preview">
              <div className={s.bandLead}>
                <b>{bandTitle}</b>
                <span>{clock(plan.target, true)}</span>
                <span>{inp.faster > 0 ? `neg ${inp.faster.toFixed(1)}%` : 'even'}</span>
              </div>
              {plan.splits.map((sp) => (
                <div key={sp.index} className={s.bandCell}>
                  <span>
                    {u} {trimNum(sp.to / U, 1)}
                  </span>
                  <b>{clock(sp.cum)}</b>
                </div>
              ))}
            </div>
          </section>
        )}

        <footer className={s.foot}>Half marathon 21.0975 km. Marathon 42.195 km. Mile 1.609344 km. Inputs are saved in this browser.</footer>
      </div>
    </div>
  )
}

function paceText(secPerM: number, U: number, sport: Sport, u: Unit, withUnit = true) {
  if (sport === 'run') return withUnit ? `${clock(secPerM * U)} /${u}` : clock(secPerM * U)
  const v = (3600 / (secPerM * U)).toFixed(1)
  return withUnit ? `${v} ${u}/h` : v
}

function Field({ label, id, solved, children }: { label: string; id: string; solved: string | null; children: ReactNode }) {
  return (
    <div className={solved !== null ? `${s.field} ${s.solved}` : s.field}>
      {solved !== null ? (
        <>
          <span className={s.flabel} id={`${id}-l`}>
            {label} <em>solved</em>
          </span>
          <output className={s.out} aria-labelledby={`${id}-l`}>
            {solved}
          </output>
        </>
      ) : (
        <>
          <label className={s.flabel} htmlFor={id}>
            {label}
          </label>
          {children}
        </>
      )}
    </div>
  )
}
