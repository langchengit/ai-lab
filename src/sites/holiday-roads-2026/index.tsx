import { useState } from 'react'
import s from './holiday-roads.module.css'

// AAA year-end holiday forecast, published 9 December 2026, with INRIX's drive-time guidance.
// Hours are local time in each metro area. worst = [from, to) in 24h clock, best = leave before.
interface Day { id: string; label: string; worst: [number, number] | null; best: number | null; note?: string }
const DAYS: Day[] = [
  { id: '2026-12-23', label: 'Wed 23', worst: [11, 20], best: 10, note: 'One of the busiest days of the period. INRIX expects traffic in metros such as New York could be about twice as bad as normal.' },
  { id: '2026-12-24', label: 'Thu 24', worst: [14, 17], best: 12 },
  { id: '2026-12-25', label: 'Fri 25', worst: null, best: null, note: 'Christmas Day. INRIX expects minimal traffic impact.' },
  { id: '2026-12-26', label: 'Sat 26', worst: [11, 20], best: 10 },
  { id: '2026-12-27', label: 'Sun 27', worst: [12, 18], best: 11 },
  { id: '2026-12-28', label: 'Mon 28', worst: [12, 18], best: 11 },
  { id: '2026-12-29', label: 'Tue 29', worst: [12, 18], best: 11 },
  { id: '2026-12-30', label: 'Wed 30', worst: [12, 20], best: 11 },
  { id: '2026-12-31', label: 'Thu 31', worst: [14, 17], best: 13 },
  { id: '2027-01-01', label: 'Fri 1', worst: null, best: null, note: "New Year's Day. INRIX expects minimal traffic impact." },
  { id: '2027-01-02', label: 'Sat 2', worst: [14, 20], best: 13 },
  { id: '2027-01-03', label: 'Sun 3', worst: [14, 20], best: 12 },
]
const hr = (h: number) => (h === 12 ? 'noon' : h < 12 ? `${h} a.m.` : `${h - 12} p.m.`)

const SOURCES = [
  ['AAA Newsroom: Nearly 121.5 million Americans expected to travel for year-end holidays', 'https://newsroom.aaa.com/2026/12/aaa-year-end-holiday-travel-forecast-2/'],
  ['WRNJ Radio: AAA forecast with the INRIX best and worst times to drive', 'https://wrnjradio.com/aaa-nearly-121-5-million-americans-expected-to-travel-during-year-end-holidays/'],
  ['Edit USA: The best and worst times to drive, Dec. 23 to Jan. 3', 'https://www.editusa.com/life/aaa-holiday-travel-forecast-2026-best-worst-times-to-drive'],
  ['Travel Market Report: 121.5 million holiday travelers expected even as airfares climb 14%', 'https://www.travelmarketreport.com/destinations/articles/121-5-million-holiday-travelers-expected-even-as-airfares-climb-14'],
  ['AAA Oregon: Holiday travel is down a smidge but close to last year\'s record', 'https://info.oregon.aaa.com/aaa-holiday-travel-is-down-a-smidge-but-close-to-last-years-record/'],
]

export default function HolidayRoads() {
  const [pick, setPick] = useState(0)
  const d = DAYS[pick]
  // chart geometry: 6 a.m. to 10 p.m.
  const H0 = 6, H1 = 22, W = 760, rowH = 26, top = 26, left = 64
  const X = (h: number) => left + ((h - H0) / (H1 - H0)) * (W - left - 10)
  const H = top + DAYS.length * rowH + 8

  return (
    <div className={s.page}>
      <div className={s.wrap}>
        <header className={s.sign}>
          <p className={s.kick}>Travel advisory · 22 December 2026</p>
          <h1 className={s.h1}>Holiday Roads 2026</h1>
          <p className={s.dek}>AAA expects 121.46 million Americans to travel 50 miles or more between Wednesday 23 December and Sunday 3 January, just under last year's record.</p>
        </header>

        <div className={s.stats}>
          <div className={s.stat}><p className={s.num}>121.46M</p><p className={s.lab}>travelers, 23 Dec to 3 Jan</p></div>
          <div className={s.stat}><p className={s.num}>121.52M</p><p className={s.lab}>last year, the record</p></div>
          <div className={s.stat}><p className={s.num}>108.4M</p><p className={s.lab}>by car, down 0.1% on last year</p></div>
          <div className={s.stat}><p className={s.num}>7.94M</p><p className={s.lab}>on domestic flights</p></div>
        </div>
        <p className={s.p}>That leaves about 5.1 million by bus, train or cruise, by subtraction. The total is a plateau rather than a drop, and it follows a Thanksgiving forecast of 81.5 million, also a touch below 2025's 81.6 million. Travel Market Report notes domestic airfares are up 14% on last year.</p>

        <h2 className={s.h2}>When to drive</h2>
        <p className={s.p}>INRIX, the traffic data firm AAA works with, gives a worst window and a best time to leave for each day. Pick a day.</p>
        <div className={s.chartWrap}>
          <svg className={s.bars} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Worst driving hours by day, 23 December to 3 January">
            {Array.from({ length: (H1 - H0) / 2 + 1 }, (_, i) => H0 + i * 2).map((h) => (
              <g key={h}>
                <line x1={X(h)} x2={X(h)} y1={top - 6} y2={H - 6} stroke="#c9c6bb" />
                <text x={X(h)} y={14} fontSize="11" textAnchor="middle" fontFamily="Overpass Mono, monospace" fill="#5a5f5a">{h === 12 ? '12p' : h < 12 ? `${h}a` : `${h - 12}p`}</text>
              </g>
            ))}
            {DAYS.map((dy, i) => {
              const y = top + i * rowH
              const on = i === pick
              return (
                <g key={dy.id} onClick={() => setPick(i)} style={{ cursor: 'pointer' }}>
                  <rect x={0} y={y} width={W} height={rowH} fill={on ? '#eae7dc' : 'transparent'} />
                  <text x={6} y={y + 17} fontSize="13" fontWeight={on ? 900 : 400} fontFamily="Overpass, sans-serif" fill="#151a17">{dy.label}</text>
                  {dy.best !== null && <rect x={X(H0)} y={y + 6} width={X(dy.best) - X(H0)} height={rowH - 12} fill="#1f6f4a" />}
                  {dy.worst && <rect x={X(dy.worst[0])} y={y + 4} width={X(dy.worst[1]) - X(dy.worst[0])} height={rowH - 8} fill="#d49a2a" stroke="#151a17" />}
                  {!dy.worst && <text x={X(H0) + 6} y={y + 17} fontSize="12" fontFamily="Overpass Mono, monospace" fill="#5a5f5a">minimal impact expected</text>}
                </g>
              )
            })}
          </svg>
          <p className={s.legend}>Green: best before this hour. Amber: worst window. Local time in each metro area.</p>
        </div>
        <div className={s.days} role="group" aria-label="Day">
          {DAYS.map((dy, i) => <button key={dy.id} type="button" aria-pressed={i === pick} onClick={() => setPick(i)}>{dy.label}</button>)}
        </div>
        <div className={s.advice}>
          <div><p className={s.kick}>Best</p><p className={s.adv}>{d.best !== null ? `Leave before ${hr(d.best)}` : 'Any time'}</p></div>
          <div><p className={s.kick}>Worst</p><p className={s.adv}>{d.worst ? `${hr(d.worst[0])} to ${hr(d.worst[1])}` : 'No worst window given'}</p></div>
        </div>
        {d.note && <p className={s.p}>{d.note}</p>}

        <h2 className={s.h2}>Sources</h2>
        <ol className={s.sources}>
          {SOURCES.map(([t, u]) => <li key={u}><a href={u} target="_blank" rel="noreferrer">{t}</a></li>)}
        </ol>
        <p className={s.note}>The syndicated copies of the forecast differ by an hour on a few of the best times. The AAA release is the one to trust.</p>
      </div>
    </div>
  )
}
