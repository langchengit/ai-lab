import { useEffect, useMemo, useState } from 'react'
import { parse, describe, nextRuns, FIELDS, DAYS, MONTHS, type Parsed } from './cron.ts'
import s from './cron-reader.module.css'

const ZONES = ['UTC', 'America/Toronto', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Sao_Paulo', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Africa/Johannesburg', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Shanghai', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland']
const EXAMPLES = ['*/15 * * * *', '0 9 * * 1-5', '30 2 1 * *', '0 */6 * * *', '0 0 * * SUN', '5 4 1,15 * *', '0 22 * * 1,3,5', '0 12 13 * 5', '@daily']
const two = (n: number) => String(n).padStart(2, '0')

function ago(ms: number) {
  const m = Math.round(ms / 60000)
  if (m < 60) return `in ${m} min`
  const h = Math.round(m / 60)
  if (h < 48) return `in ${h} h`
  const d = Math.round(h / 24)
  if (d < 60) return `in ${d} days`
  return `in ${Math.round(d / 30.4)} months`
}

export default function CronReader() {
  const [expr, setExpr] = useState('0 9 * * 1-5')
  const [tz, setTz] = useState('UTC')
  const [now, setNow] = useState(0)
  const zones = useMemo(() => (ZONES.includes(tz) ? ZONES : [tz, ...ZONES]), [tz])

  useEffect(() => {
    try { setTz(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC') } catch { /* keep UTC */ }
    setNow(Date.now())
    const id = window.setInterval(() => setNow(Date.now()), 30000)
    return () => window.clearInterval(id)
  }, [])

  const res = useMemo((): { p: Parsed; text: string } | { err: string } => {
    try { const p = parse(expr); return { p, text: describe(p) } } catch (e) { return { err: (e as Error).message } }
  }, [expr])
  const runs = useMemo(() => ('p' in res && now ? nextRuns(res.p, now, tz, 12) : []), [res, now, tz])
  // one week from the next Monday, by hour: which hours have at least one run
  const week = useMemo(() => {
    if (!('p' in res) || !now) return null
    const grid = Array.from({ length: 7 }, () => new Array(24).fill(0))
    const rs = nextRuns(res.p, now, tz, 3000, 1)
    const limit = now + 7 * 86400000
    for (const r of rs) { if (r.utc > limit) break; grid[r.wall.dow][r.wall.h]++ }
    return grid
  }, [res, now, tz])

  return (
    <div className={s.page}>
      <div className={s.wrap}>
        <div className={s.top}>
          <h1 className={s.h1}>Cron Reader</h1>
          <p className={s.sub}>minute · hour · day · month · weekday</p>
        </div>
        <div className={s.entry}>
          <label htmlFor="cron">Cron expression</label>
          <input id="cron" className={s.input} value={expr} spellCheck={false} autoComplete="off" onChange={(e) => setExpr(e.target.value)} />
        </div>
        {'p' in res ? (
          <>
            <div className={s.fields}>
              {res.p.raw.map((r, i) => <div key={i}><b>{r}</b><span>{FIELDS[i].name}</span></div>)}
            </div>
            <p className={s.say}>{res.text}</p>
          </>
        ) : <p className={s.err}>{res.err}.</p>}
        <div className={s.examples} aria-label="Examples">
          {EXAMPLES.map((e) => <button key={e} onClick={() => setExpr(e)}>{e}</button>)}
        </div>

        <div className={s.cols}>
          <section>
            <h2 className={s.h2}>
              <span>Next runs</span>
              <select aria-label="Time zone" value={tz} onChange={(e) => setTz(e.target.value)}>
                {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
              </select>
            </h2>
            {'p' in res && (
              runs.length ? (
                <ol className={s.runs}>
                  {runs.map((r) => (
                    <li key={r.utc}>
                      <span>{DAYS[r.wall.dow].slice(0, 3)} {r.wall.d} {MONTHS[r.wall.mo - 1].slice(0, 3)}</span>
                      <b>{two(r.wall.h)}:{two(r.wall.mi)}</b>
                      <span className={s.in}>{r.wall.y !== new Date(now).getFullYear() ? r.wall.y + ', ' : ''}{ago(r.utc - now)}</span>
                    </li>
                  ))}
                </ol>
              ) : <p className={s.note}>{now ? 'No run in the next eight years. Check the day and month: 31 April never comes.' : 'Working out the times.'}</p>
            )}
            <p className={s.note}>Cron reads the clock of the machine it runs on. On days the clocks change, a time that is skipped does not run, and some cron versions run a repeated hour twice.</p>
          </section>
          <section>
            <h2 className={s.h2}><span>The next seven days</span></h2>
            {week && (
              <table className={s.week} aria-label="Hours with at least one run over the next seven days">
                <thead><tr><th />{Array.from({ length: 24 }, (_, h) => <th key={h}>{h % 6 === 0 ? two(h) : ''}</th>)}</tr></thead>
                <tbody>
                  {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                    <tr key={d}><th>{DAYS[d].slice(0, 3)}</th>{week[d].map((n, h) => <td key={h} data-on={n ? '1' : '0'} title={n ? `${n} run${n > 1 ? 's' : ''} at ${two(h)}h` : ''} />)}</tr>
                  ))}
                </tbody>
              </table>
            )}
            <h2 className={s.h2} style={{ marginTop: 20 }}><span>Syntax</span></h2>
            <table className={s.ref}>
              <tbody>
                <tr><td>*</td><td>Every value</td></tr>
                <tr><td>5</td><td>Only 5</td></tr>
                <tr><td>1,15</td><td>1 and 15</td></tr>
                <tr><td>1-5</td><td>1 to 5</td></tr>
                <tr><td>*/10</td><td>Every 10th value from the lowest</td></tr>
                <tr><td>MON-FRI</td><td>Names work for months and weekdays</td></tr>
                <tr><td>0 or 7</td><td>Both mean Sunday</td></tr>
                <tr><td>@daily</td><td>Same as 0 0 * * *. Also @hourly, @weekly, @monthly, @yearly</td></tr>
              </tbody>
            </table>
            <p className={s.note}>When both day of month and weekday are set, the job runs when either one matches. That is how the common Vixie and cronie versions behave, and it catches people out.</p>
          </section>
        </div>
      </div>
    </div>
  )
}
