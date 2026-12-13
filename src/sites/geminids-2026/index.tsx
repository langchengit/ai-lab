import { useMemo, useState } from 'react'
import { moonAt, moonLit, radiantAt, sunAt } from './sky'
import s from './geminids.module.css'

interface Place { name: string; lat: number; lng: number; tz?: string }
const PLACES: Place[] = [
  { name: 'Toronto', lat: 43.65, lng: -79.38, tz: 'America/Toronto' },
  { name: 'New York', lat: 40.71, lng: -74.01, tz: 'America/New_York' },
  { name: 'Los Angeles', lat: 34.05, lng: -118.24, tz: 'America/Los_Angeles' },
  { name: 'Mexico City', lat: 19.43, lng: -99.13, tz: 'America/Mexico_City' },
  { name: 'London', lat: 51.51, lng: -0.13, tz: 'Europe/London' },
  { name: 'Madrid', lat: 40.42, lng: -3.7, tz: 'Europe/Madrid' },
  { name: 'Mumbai', lat: 19.08, lng: 72.88, tz: 'Asia/Kolkata' },
  { name: 'Tokyo', lat: 35.68, lng: 139.69, tz: 'Asia/Tokyo' },
  { name: 'Sydney', lat: -33.87, lng: 151.21, tz: 'Australia/Sydney' },
]
const ZHR = 120 // EarthSky and Wikipedia
const PEAKS = [
  { label: 'EarthSky peak', ms: Date.UTC(2026, 11, 14, 5, 44) },
  { label: 'IMO peak', ms: Date.UTC(2026, 11, 14, 14, 0) },
]
const STEP = 10 * 60e3

// The night of 13 to 14 December, from 16:00 to 08:00 local solar time.
function night(p: Place) {
  const mid = Date.UTC(2026, 11, 14, 0) - (p.lng / 15) * 3600e3
  const start = mid - 8 * 3600e3, end = mid + 8 * 3600e3
  const rows = []
  for (let t = start; t <= end; t += STEP) {
    const r = radiantAt(t, p.lat, p.lng), m = moonAt(t, p.lat, p.lng), su = sunAt(t, p.lat, p.lng)
    const rate = su.alt < -12 && r.alt > 0 ? ZHR * Math.sin((r.alt * Math.PI) / 180) : 0
    rows.push({ t, r, m, su, rate })
  }
  return { start, end, rows }
}

const fmt = (ms: number, tz?: string, opts: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) =>
  new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: tz }).format(ms)
const dir = (az: number) => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(az / 45) % 8]

export default function Geminids() {
  const [place, setPlaceRaw] = useState<Place>(PLACES[0])
  const [geoMsg, setGeoMsg] = useState('')
  const [pick, setPick] = useState(-1)
  const setPlace = (p: Place) => { setPlaceRaw(p); setPick(-1) }
  const n = useMemo(() => night(place), [place])
  const best = useMemo(() => n.rows.reduce((a, b) => (b.rate > a.rate ? b : a), n.rows[0]), [n])
  const dark = n.rows.filter((r) => r.rate > best.rate * 0.75)
  const moonUp = n.rows.filter((r) => r.su.alt < -12 && r.m.alt > 0)
  const cur = pick >= 0 ? n.rows[pick] : best
  const lit = moonLit(best.t)

  const locate = () => {
    if (!('geolocation' in navigator)) { setGeoMsg('This browser has no location access.'); return }
    setGeoMsg('Finding you…')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPlace({ name: 'Your location', lat: +pos.coords.latitude.toFixed(2), lng: +pos.coords.longitude.toFixed(2) })
        setGeoMsg('')
      },
      () => setGeoMsg('Location was refused. Pick a city instead.'),
      { timeout: 10000 },
    )
  }

  // chart geometry
  const W = 640, H = 260, L = 38, R = 12, T = 14, B = 30
  const x = (t: number) => L + ((t - n.start) / (n.end - n.start)) * (W - L - R)
  const y = (alt: number) => T + (1 - (alt + 10) / 100) * (H - T - B)
  const yr = (rate: number) => T + (1 - rate / ZHR) * (H - T - B)
  const line = (f: (r: (typeof n.rows)[number]) => number) => n.rows.map((r, i) => `${i ? 'L' : 'M'}${x(r.t).toFixed(1)},${f(r).toFixed(1)}`).join('')
  const hours = n.rows.filter((r) => fmt(r.t, place.tz, { minute: '2-digit' }) === '00')
  const bands = n.rows.map((r, i) => {
    const shade = r.su.alt > -6 ? '#e9e1cc' : r.su.alt > -18 ? '#cfc6b0' : '#b5ab93'
    return <rect key={i} x={x(r.t)} y={T} width={x(r.t + STEP) - x(r.t) + 0.5} height={H - T - B} fill={shade} />
  })

  return (
    <main className={s.page}>
      <article className={s.sheet}>
        <header className={s.mast}>
          <p className={s.kicker}>Bulletin · Sunday 13 December 2026</p>
          <h1 className={s.h1}>The Geminids peak tonight</h1>
          <p className={s.stamp}>Night of 13–14 Dec</p>
        </header>

        <section className={s.facts} aria-label="What the sources say">
          <p>
            The Geminid meteor shower reaches its maximum during the night of 13 to 14 December. The Moon is a thin
            waxing crescent that sets early in the evening, so the sky will be dark for the best hours
            [<a href="#src-nasa">NASA</a>].
          </p>
          <table className={s.table}>
            <thead>
              <tr><th scope="col">Item</th><th scope="col">Figure</th><th scope="col">Source</th></tr>
            </thead>
            <tbody>
              <tr><td>Predicted maximum</td><td>05:44 UTC, 14 Dec</td><td><a href="#src-earthsky">EarthSky</a></td></tr>
              <tr><td>Predicted maximum</td><td>about 14:00 UTC, 14 Dec, a broad peak of some 12 hours</td><td><a href="#src-ign">IGN</a>, <a href="#src-starwalk">Star Walk</a> (citing the IMO)</td></tr>
              <tr><td>Zenithal hourly rate</td><td>120</td><td><a href="#src-earthsky">EarthSky</a>, <a href="#src-wiki">Wikipedia</a></td></tr>
              <tr><td>Zenithal hourly rate</td><td>about 150, from 03:00 to 14:00 UTC on the 14th</td><td><a href="#src-ut">Universe Today</a></td></tr>
              <tr><td>What a viewer sees</td><td>about 50 an hour under clear, dark skies</td><td><a href="#src-nasa">NASA</a></td></tr>
              <tr><td>Best local time</td><td>around 3 a.m.</td><td><a href="#src-nasa">NASA</a></td></tr>
              <tr><td>Moon</td><td>waxing crescent, 21% lit, below the horizon around 9 p.m.</td><td><a href="#src-ut">Universe Today</a>, <a href="#src-nasa">NASA</a></td></tr>
              <tr><td>Radiant</td><td>in Gemini near Castor, RA 07h 28m, Dec +32°</td><td><a href="#src-wiki">Wikipedia</a></td></tr>
              <tr><td>Entry speed</td><td>35 km/s</td><td><a href="#src-wiki">Wikipedia</a></td></tr>
              <tr><td>Parent body</td><td>asteroid 3200 Phaethon, which orbits the Sun every 1.4 years</td><td><a href="#src-wiki">Wikipedia</a></td></tr>
            </tbody>
          </table>
          <p className={s.small}>
            The two predicted peak times are nine hours apart. Both fall inside a long plateau, so the practical advice is
            the same: watch after midnight, when the radiant is high. The zenithal hourly rate assumes the radiant overhead
            and a perfectly dark sky; real counts are lower [<a href="#src-ut">Universe Today</a>].
          </p>
        </section>

        <section className={s.planner} aria-labelledby="plan">
          <h2 id="plan" className={s.h2}>When to look from where you are</h2>
          <div className={s.controls}>
            <label className={s.label}>
              City
              <select value={PLACES.includes(place) ? place.name : ''} onChange={(e) => setPlace(PLACES.find((p) => p.name === e.target.value) ?? PLACES[0])}>
                {!PLACES.includes(place) && <option value="">{place.name} ({place.lat}, {place.lng})</option>}
                {PLACES.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
              </select>
            </label>
            <button type="button" className={s.btn} onClick={locate}>Use my location</button>
            {geoMsg && <span className={s.small}>{geoMsg}</span>}
          </div>

          <p className={s.verdict}>
            {best.rate > 0 ? (
              <>
                From {place.name}, the radiant is highest at <b>{fmt(best.t, place.tz)}</b>, {Math.round(best.r.alt)}° up
                in the {dir(best.r.az)}. In a perfectly dark sky that would mean up to {Math.round(best.rate)} meteors an
                hour. The rate stays within a quarter of that from {fmt(dark[0].t, place.tz)} to {fmt(dark[dark.length - 1].t, place.tz)}.
                {moonUp.length ? ` The Moon (${Math.round(lit * 100)}% lit) is up in the dark from ${fmt(moonUp[0].t, place.tz)} to ${fmt(moonUp[moonUp.length - 1].t, place.tz)}.` : ` The Moon (${Math.round(lit * 100)}% lit) is down for the whole dark night.`}
              </>
            ) : (
              <>From {place.name} the radiant stays too low in a dark sky to see much this year.</>
            )}
          </p>

          <figure className={s.fig}>
            <svg viewBox={`0 0 ${W} ${H}`} className={s.chart} role="img"
              aria-label={`Radiant height, Moon height and possible meteor rate from ${place.name} through the night`}
              onPointerMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                const px = ((e.clientX - r.left) / r.width) * W
                const i = Math.round(((px - L) / (W - L - R)) * (n.rows.length - 1))
                setPick(Math.max(0, Math.min(n.rows.length - 1, i)))
              }}>
              {bands}
              {[0, 30, 60, 90].map((a) => (
                <g key={a}>
                  <line x1={L} x2={W - R} y1={y(a)} y2={y(a)} stroke="#1b1a17" strokeWidth={a === 0 ? 1 : 0.4} />
                  <text x={L - 4} y={y(a) + 3} textAnchor="end" className={s.tick}>{a}°</text>
                </g>
              ))}
              {hours.filter((_, i) => i % 2 === 0).map((h) => (
                <text key={h.t} x={x(h.t)} y={H - 10} textAnchor="middle" className={s.tick}>{fmt(h.t, place.tz, { hour: '2-digit', hourCycle: 'h23' })}</text>
              ))}
              {PEAKS.filter((p) => p.ms > n.start && p.ms < n.end).map((p) => (
                <g key={p.label}>
                  <line x1={x(p.ms)} x2={x(p.ms)} y1={T} y2={H - B} stroke="#b3261e" strokeDasharray="3 3" />
                  <text x={x(p.ms) + 4} y={T + 10} className={s.tickRed}>{p.label}</text>
                </g>
              ))}
              <path d={line((r) => yr(r.rate))} fill="none" stroke="#b3261e" strokeWidth={2} />
              <path d={line((r) => y(Math.max(-10, r.m.alt)))} fill="none" stroke="#1b1a17" strokeWidth={1.2} strokeDasharray="5 3" />
              <path d={line((r) => y(Math.max(-10, r.r.alt)))} fill="none" stroke="#1b1a17" strokeWidth={2} />
              <line x1={x(cur.t)} x2={x(cur.t)} y1={T} y2={H - B} stroke="#1b1a17" strokeWidth={0.6} />
            </svg>
            <figcaption className={s.legend}>
              <span><i className={s.kSolid} /> radiant height</span>
              <span><i className={s.kDash} /> Moon height</span>
              <span><i className={s.kRed} /> possible rate (0 to {ZHR} an hour)</span>
              <span><i className={s.kBand} /> darker bands: twilight, then full dark</span>
            </figcaption>
          </figure>

          <div className={s.readout} aria-live="polite">
            <div><span>Time</span><b>{fmt(cur.t, place.tz)}{place.tz ? '' : ' (your clock)'}</b></div>
            <div><span>Radiant</span><b>{Math.round(cur.r.alt)}° up, {dir(cur.r.az)}</b></div>
            <div><span>Moon</span><b>{cur.m.alt > 0 ? `${Math.round(cur.m.alt)}° up` : 'below horizon'}</b></div>
            <div><span>Sun</span><b>{cur.su.alt > -6 ? 'light' : cur.su.alt > -18 ? 'twilight' : 'dark'}</b></div>
            <div><span>Possible rate</span><b>{Math.round(cur.rate)} an hour</b></div>
          </div>
          <p className={s.small}>
            How this is worked out: the Sun, Moon and radiant positions use the low-precision formulas from Jean Meeus as
            used in the SunCalc library, accurate to about a degree. The possible rate is the zenithal hourly rate of {ZHR} times the sine
            of the radiant's height, counted only when the Sun is more than 12° below the horizon. Light pollution and
            haze cut it further. Times are in the city's own time zone, or your device's for your location.
          </p>
        </section>

        <section className={s.sources} aria-labelledby="src">
          <h2 id="src" className={s.h2}>Sources</h2>
          <ol>
            <li id="src-nasa"><a href="https://www.nasa.gov/blogs/watch-the-skies/2026/12/08/dark-skies-dazzling-streaks-your-guide-to-the-2026-geminids/">NASA Watch the Skies: Dark skies, dazzling streaks, your guide to the 2026 Geminids</a> (8 Dec 2026)</li>
            <li id="src-earthsky"><a href="https://earthsky.org/astronomy-essentials/everything-you-need-to-know-geminid-meteor-shower/">EarthSky: Everything you need to know about the Geminid meteor shower</a></li>
            <li id="src-ign"><a href="https://astronomia.ign.es/en/web/guest/geminidas">Instituto Geográfico Nacional (Spain): Geminids</a></li>
            <li id="src-starwalk"><a href="https://starwalk.space/en/news/geminid-meteor-shower">Star Walk: Geminids 2026, where to see December's best meteor shower</a></li>
            <li id="src-ut"><a href="https://www.universetoday.com/articles/from-frost-to-fire-catching-the-december-2026-geminid-meteors">Universe Today: From frost to fire, catching the December 2026 Geminid meteors</a></li>
            <li id="src-wiki"><a href="https://en.wikipedia.org/wiki/Geminids">Wikipedia: Geminids</a></li>
          </ol>
          <p className={s.small}>Compiled 13 December 2026. The planner runs in your browser and sends your location nowhere.</p>
        </section>
      </article>
    </main>
  )
}
