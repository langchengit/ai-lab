import { useEffect, useState } from 'react'
import s from './world-juniors-2027.module.css'

// Alberta stopped changing its clocks on 1 November 2026 and now keeps UTC-6 all year (Alberta Time).
// Times below are the published local start times in Alberta.
const AB = (d: number, h: number, m = 0) => Date.UTC(d < 10 ? 2027 : 2026, d < 10 ? 0 : 11, d, h + 6, m)
const GROUPS = [
  { name: 'Group A', city: 'Red Deer', teams: ['United States', 'Sweden', 'Finland', 'Slovakia', 'Germany'] },
  { name: 'Group B', city: 'Edmonton', teams: ['Canada', 'Switzerland', 'Czechia', 'Norway', 'Latvia'] },
]
const OPENING = [
  { t: AB(26, 12), game: 'Czechia vs Norway', grp: 'B', where: 'Edmonton, Rogers Place' },
  { t: AB(26, 14, 30), game: 'Sweden vs Finland', grp: 'A', where: 'Red Deer' },
  { t: AB(26, 17), game: 'Canada vs Switzerland', grp: 'B', where: 'Edmonton, Rogers Place' },
]
const CANADA = [
  { t: AB(26, 17), game: 'Canada vs Switzerland', note: 'Opening night' },
  { t: AB(28, 17), game: 'Canada vs Latvia', note: '' },
  { t: AB(29, 17), game: 'Norway vs Canada', note: 'Back to back' },
  { t: AB(31, 17), game: 'Czechia vs Canada', note: 'New Year\'s Eve' },
]
const LATER = [
  { day: 'Saturday 2 January', what: 'Quarterfinals, in both Edmonton and Red Deer' },
  { day: 'After the quarterfinals', what: 'Everything moves to Rogers Place, Edmonton: semifinals and medal games' },
  { day: 'Tuesday 5 January', what: 'Gold and bronze medal games' },
]
const SOURCES: [string, string][] = [
  ['Hockey Canada: schedule and ticket information', 'https://www.hockeycanada.ca/en-ca/news/world-juniors-schedule-out-2027-wjc'],
  ['IIHF: World Junior Championship 2027', 'https://www.iihf.com/en/events/2027/wm20/static/76012/tickets'],
  ['Daily Faceoff: schedule unveiled for Edmonton and Red Deer', 'https://www.dailyfaceoff.com/news/schedule-unveiled-2027-iihf-world-juniors-wjc-edmonton-red-deer-canada-usa-sweden-finland-czechia-norway-switzerland-germany-latvia-slovakia'],
  ['Hockey Schedules: every game, times and TV', 'https://hockeyschedules.net/2026/11/26/2027-world-juniors-schedule/'],
  ['The Win Column: schedule and how to watch', 'https://thewincolumn.ca/2026/11/02/2027-world-juniors-schedule-and-how-to-watch/'],
  ['Government of Alberta: Alberta\'s new time system', 'https://www.alberta.ca/albertas-new-time-system'],
]

function Rink() {
  return (
    <svg viewBox="0 0 200 85" className={s.rink} aria-hidden="true">
      <path d="M28 2 H172 A26 26 0 0 1 198 28 V57 A26 26 0 0 1 172 83 H28 A26 26 0 0 1 2 57 V28 A26 26 0 0 1 28 2 Z" className={s.boards} />
      <line x1="100" y1="2" x2="100" y2="83" className={s.red} />
      <line x1="75" y1="2" x2="75" y2="83" className={s.blue} />
      <line x1="125" y1="2" x2="125" y2="83" className={s.blue} />
      <line x1="11" y1="5" x2="11" y2="80" className={s.redThin} />
      <line x1="189" y1="5" x2="189" y2="80" className={s.redThin} />
      <circle cx="100" cy="42.5" r="15" className={s.circle} />
      {[[40, 22], [40, 63], [160, 22], [160, 63]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="15" className={s.circle} />)}
    </svg>
  )
}

export default function WorldJuniors2027() {
  const [tz, setTz] = useState<string | null>(null)
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    try { setTz(Intl.DateTimeFormat().resolvedOptions().timeZone) } catch { setTz('UTC') }
    setNow(Date.now())
    const id = window.setInterval(() => setNow(Date.now()), 60000)
    return () => window.clearInterval(id)
  }, [])
  const fmt = (t: number, zone: string) => {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: zone, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(t)) } catch { return '' }
  }
  const ab = (t: number) => fmt(t, 'Etc/GMT+6') // fixed UTC-6, so older browser time zone data still shows Alberta time
  const et = (t: number) => fmt(t, 'America/Toronto')
  const yours = (t: number) => (tz ? fmt(t, tz) : '')
  const left = now === null ? null : OPENING[0].t - now
  const days = left !== null ? Math.max(0, Math.floor(left / 864e5)) : null

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <p className={s.kicker}>Preview · written Sunday 20 December 2026</p>
          <h1 className={s.title}>World Juniors 2027</h1>
          <p className={s.lede}>The under-20 world hockey championship starts on Boxing Day in Edmonton and Red Deer, Alberta, and ends with the gold medal game on 5 January. Here is who plays where, and when that is where you live.</p>
        </div>
        <div className={s.count}>
          <Rink />
          <p><b>{days === null ? '' : left !== null && left <= 0 ? 'Under way' : `${days} day${days === 1 ? '' : 's'}`}</b>{left !== null && left > 0 ? ' to the first puck drop' : ''}</p>
        </div>
      </header>

      <section className={s.groups}>
        {GROUPS.map((g) => (
          <div key={g.name} className={s.group}>
            <h2 className={s.h2}>{g.name} <span>{g.city}</span></h2>
            <ol>{g.teams.map((t) => <li key={t}>{t}</li>)}</ol>
          </div>
        ))}
      </section>

      <section className={s.block}>
        <h2 className={s.h2}>Opening day, Saturday 26 December</h2>
        <table className={s.table}>
          <thead><tr><th>Game</th><th>Arena</th><th>Alberta</th><th>Eastern</th>{tz && <th>Yours ({tz})</th>}</tr></thead>
          <tbody>{OPENING.map((g) => <tr key={g.game}><td><b>{g.game}</b> <small>Group {g.grp}</small></td><td>{g.where}</td><td>{ab(g.t)}</td><td>{et(g.t)}</td>{tz && <td>{yours(g.t)}</td>}</tr>)}</tbody>
        </table>
      </section>

      <section className={s.block}>
        <h2 className={s.h2}>Canada&apos;s group games, all in Edmonton</h2>
        <table className={s.table}>
          <thead><tr><th>Game</th><th>Alberta</th><th>Eastern</th>{tz && <th>Yours</th>}<th></th></tr></thead>
          <tbody>{CANADA.map((g) => <tr key={g.game}><td><b>{g.game}</b></td><td>{ab(g.t)}</td><td>{et(g.t)}</td>{tz && <td>{yours(g.t)}</td>}<td><small>{g.note}</small></td></tr>)}</tbody>
        </table>
        <p className={s.note}>Canada&apos;s games start at 5 p.m. in Edmonton. Several listings convert that to 7 p.m. Eastern, using the old two-hour gap. Alberta stopped changing its clocks on 1 November 2026 and is now one hour behind Ontario in winter, so it is 6 p.m. Eastern, which is what Daily Faceoff lists. Check your broadcaster on the day. In Canada every game is on TSN, with French coverage on RDS.</p>
      </section>

      <section className={s.block}>
        <h2 className={s.h2}>After the group stage</h2>
        <dl className={s.later}>{LATER.map((l) => <div key={l.day}><dt>{l.day}</dt><dd>{l.what}</dd></div>)}</dl>
      </section>

      <footer className={s.foot}>
        <h2 className={s.h3}>Sources</h2>
        <ul>{SOURCES.map(([n, u]) => <li key={u}><a href={u}>{n}</a></li>)}</ul>
        <p>Compiled from the pages above on 20 December 2026. Only games with a confirmed time and matchup are listed. Schedules can change; the IIHF site is the final word.</p>
      </footer>
    </div>
  )
}
