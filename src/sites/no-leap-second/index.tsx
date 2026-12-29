import { useEffect, useState } from 'react'
import s from './no-leap-second.module.css'

// The 27 leap seconds since 1972, each added at the end of the UTC day given (23:59:60).
// Source: the IANA tz project's leap-seconds.list, which copies IERS Bulletin C.
const LEAPS = [
  '1972-06-30', '1972-12-31', '1973-12-31', '1974-12-31', '1975-12-31', '1976-12-31', '1977-12-31', '1978-12-31', '1979-12-31',
  '1981-06-30', '1982-06-30', '1983-06-30', '1985-06-30', '1987-12-31', '1989-12-31', '1990-12-31', '1992-06-30', '1993-06-30',
  '1994-06-30', '1995-12-31', '1997-06-30', '1998-12-31', '2005-12-31', '2008-12-31', '2012-06-30', '2015-06-30', '2016-12-31',
]
const TAI_UTC = 37 // seconds, since 1 January 2017
const GPS_UTC = 18 // GPS time runs 19 s behind TAI
const CONTINUOUS = Date.UTC(2027, 4, 20)

const SOURCES = [
  { n: 1, title: 'Bulletin C 72, forwarded to the tz mailing list', host: 'lists.iana.org', url: 'https://lists.iana.org/hyperkitty/list/tz@iana.org/thread/QXCI2R2IOCR6XHSWBBTYXXE4WT2LEY3R/' },
  { n: 2, title: 'tz patch: No leap second on 2026-12-31', host: 'lists.iana.org', url: 'https://lists.iana.org/hyperkitty/list/tz@iana.org/message/QXCI2R2IOCR6XHSWBBTYXXE4WT2LEY3R/attachment/4/0001-No-leap-second-on-2026-12-31.patch' },
  { n: 3, title: 'leap-seconds.list, the table every leap second on this page comes from', host: 'ftp.iana.org', url: 'https://ftp.iana.org/tz/code/leap-seconds.list' },
  { n: 4, title: 'No leap second at the end of 2026', host: 'gigazine.net', url: 'https://gigazine.net/gsc_news/en/20260710-no-leap-second-at-2026' },
  { n: 5, title: 'CGPM 2026 Draft Resolution C, on the continuity of UTC', host: 'bipm.org', url: 'https://www.bipm.org/documents/d/guest/cgpm-2026-draft-resolution-c-en' },
  { n: 6, title: 'Leap seconds end May 20, 2027 as CGPM adopts Resolution 5', host: 'lilting.ch', url: 'https://lilting.ch/en/articles/leap-second-abolition-adopted-cgpm' },
  { n: 7, title: 'End of leap seconds: UTC goes continuous in 2027', host: 'gnssdecoded.com', url: 'https://gnssdecoded.com/end-of-leap-seconds/' },
]
const Ref = ({ n }: { n: number }) => <sup><a href={`#src-${n}`} aria-label={`source ${n}`}>[{n}]</a></sup>

const pad = (n: number, w = 2) => String(n).padStart(w, '0')
const stamp = (ms: number) => { const d = new Date(ms); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}` }

export default function NoLeapSecond() {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const id = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(id)
  }, [])

  // step chart of TAI minus UTC
  const W = 720, H = 230, L = 36, R = 12, T = 14, B = 26
  const t0 = Date.UTC(1972, 0, 1), t1 = Date.UTC(2027, 11, 31)
  const X = (t: number) => L + ((t - t0) / (t1 - t0)) * (W - L - R)
  const Y = (v: number) => T + (1 - (v - 10) / 28) * (H - T - B)
  let d = `M${X(t0)} ${Y(10)}`
  LEAPS.forEach((day, i) => { const t = Date.parse(day + 'T23:59:59Z'); d += ` H${X(t).toFixed(1)} V${Y(11 + i).toFixed(1)}` })
  d += ` H${X(t1)}`
  const last = Date.parse('2017-01-01T00:00:00Z')
  const days = now ? Math.floor((now - last) / 86400000) : null
  const toGo = now ? Math.ceil((CONTINUOUS - now) / 86400000) : null

  return (
    <main className={s.page}>
      <header className={s.head}>
        <pre className={s.mast}>{'INTERNATIONAL EARTH ROTATION AND REFERENCE SYSTEMS SERVICE (IERS)\nBULLETIN C 72, AS REPORTED  .  PAGE WRITTEN 29 DECEMBER 2026'}</pre>
        <h1>No leap second this New Year</h1>
        <p className={s.lede}>At the end of 31 December 2026, UTC clocks will go straight from 23:59:59 to 00:00:00. It will be the tenth year in a row without a leap second, and there may never be another.</p>
      </header>

      <section className={s.clocks} aria-label="Clocks">
        <div><span>UTC</span><b>{now ? stamp(now) : '…'}</b><em>civil time</em></div>
        <div><span>TAI</span><b>{now ? stamp(now + TAI_UTC * 1000) : '…'}</b><em>atomic time, UTC + {TAI_UTC} s</em></div>
        <div><span>GPS</span><b>{now ? stamp(now + GPS_UTC * 1000) : '…'}</b><em>satellite time, UTC + {GPS_UTC} s</em></div>
      </section>
      <p className={s.small}>From this device's clock, which may itself be off by a second or two.</p>

      <article className={s.body}>
        <h2>What was announced</h2>
        <p>The IERS sends Bulletin C every six months, either to announce a leap second or to say there will not be one. Bulletin C 72, dated 6 July 2026, said no leap second will be added at the end of December 2026, and that UTC stays {TAI_UTC} seconds behind atomic time (TAI).<Ref n={1} /><Ref n={4} /> The tz database, which phones and computers use for time zones, recorded the same in a patch titled "No leap second on 2026-12-31".<Ref n={2} /></p>

        <h2>Why it keeps not happening</h2>
        <p>A leap second is added when the Earth's rotation (UT1) drifts close to 0.9 seconds away from UTC. Between 1972 and 1998 that happened 22 times. Since then the Earth's spin has stayed closer to UTC, and only five more were needed, the last at the end of 2016.<Ref n={3} /> As of today that is {days !== null ? days.toLocaleString('en-CA') : '…'} days without one.</p>

        <h2>What changed in October</h2>
        <p>On 15 October 2026 the General Conference on Weights and Measures (CGPM), meeting in Versailles, adopted a resolution on the continuity of UTC that raises the largest allowed gap between UT1 and UTC from 0.9 seconds to 3,600 seconds.<Ref n={5} /><Ref n={6} /> Reports of the adopted text give 20 May 2027 as the date from which no new leap second is added.<Ref n={6} /><Ref n={7} /> {toGo !== null && toGo > 0 ? `That is ${toGo} days from now.` : ''} At the rate the Earth has drifted since 1972, a one hour gap would take centuries to build up.</p>
        <p>So the 27 leap seconds already added stay in the count, TAI stays 37 seconds ahead of UTC, and GPS time stays 18 seconds ahead.</p>
      </article>

      <section className={s.chart} aria-labelledby="nl-chart">
        <h2 id="nl-chart">TAI minus UTC, in seconds</h2>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Step chart. TAI minus UTC rose from 10 seconds in 1972 to 37 seconds at the start of 2017, and has not changed since.">
          {[10, 15, 20, 25, 30, 35].map((v) => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} className={s.grid} /><text x={L - 6} y={Y(v) + 4} textAnchor="end" className={s.ax}>{v}</text></g>)}
          {[1972, 1980, 1990, 2000, 2010, 2020, 2027].map((y) => <text key={y} x={X(Date.UTC(y, 0, 1))} y={H - 8} textAnchor="middle" className={s.ax}>{y}</text>)}
          <path d={d} className={s.step} />
          {LEAPS.map((day) => <line key={day} x1={X(Date.parse(day))} x2={X(Date.parse(day))} y1={H - B} y2={H - B + 5} className={s.tick} />)}
          <line x1={X(last)} x2={X(t1)} y1={Y(37) - 6} y2={Y(37) - 6} className={s.flat} />
          <text x={(X(last) + X(t1)) / 2} y={Y(37) + 16} textAnchor="middle" className={s.ax}>none since 2016</text>
          {now && <circle cx={X(now)} cy={Y(37)} r={4} className={s.nowDot} />}
        </svg>
        <ol className={s.list}>
          {LEAPS.map((day) => <li key={day}>{day.slice(0, 4)} {day.slice(5) === '06-30' ? 'Jun 30' : 'Dec 31'}</li>)}
        </ol>
      </section>

      <footer className={s.foot}>
        <h2>Sources</h2>
        <ol>
          {SOURCES.map((x) => <li key={x.n} id={`src-${x.n}`}><a href={x.url}>{x.title}</a> <span>{x.host}</span></li>)}
        </ol>
      </footer>
    </main>
  )
}
