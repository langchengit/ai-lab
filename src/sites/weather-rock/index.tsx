import { useEffect, useRef, useState } from 'react'
import s from './weather-rock.module.css'

interface Now {
  temp: number; precip: number; rain: number; snow: number; code: number
  wind: number; gust: number; dir: number; day: boolean; cloud: number; time: string
}
interface Place { name: string; lat: number; lon: number }
const PLACES: Place[] = [
  { name: 'Toronto', lat: 43.65, lon: -79.38 },
  { name: 'St. John\'s', lat: 47.56, lon: -52.71 },
  { name: 'Vancouver', lat: 49.28, lon: -123.12 },
  { name: 'Reykjavík', lat: 64.15, lon: -21.94 },
  { name: 'London', lat: 51.51, lon: -0.13 },
  { name: 'Wellington', lat: -41.29, lon: 174.78 },
  { name: 'Dubai', lat: 25.2, lon: 55.27 },
  { name: 'Singapore', lat: 1.35, lon: 103.82 },
]

// The sign, in the order it is painted. Each line lights up when the readings say so.
const RULES = [
  { id: 'wet', sign: 'Rock is wet', means: 'raining', test: (n: Now) => n.rain > 0 || (n.precip > 0 && n.snow === 0) || [51, 53, 55, 61, 63, 65, 80, 81, 82].includes(n.code) },
  { id: 'white', sign: 'Rock is white', means: 'snowing', test: (n: Now) => n.snow > 0 || [71, 73, 75, 77, 85, 86].includes(n.code) },
  { id: 'swing', sign: 'Rock is swinging', means: 'windy', test: (n: Now) => n.wind >= 25 && n.gust < 75 },
  { id: 'gone', sign: 'Rock is sideways', means: 'gale', test: (n: Now) => n.gust >= 75 },
  { id: 'shadow', sign: 'Rock casts a shadow', means: 'sunny', test: (n: Now) => n.day && n.cloud < 40 },
  { id: 'hot', sign: 'Rock is hot', means: 'hot', test: (n: Now) => n.temp >= 30 },
  { id: 'frost', sign: 'Rock is frosty', means: 'freezing', test: (n: Now) => n.temp <= 0 && n.snow === 0 },
  { id: 'fog', sign: 'Can\'t see rock', means: 'fog', test: (n: Now) => n.code === 45 || n.code === 48 },
  { id: 'dark', sign: 'Can\'t see rock', means: 'night', test: (n: Now) => !n.day },
  { id: 'bang', sign: 'Rock is bouncing', means: 'hail', test: (n: Now) => n.code === 96 || n.code === 99 },
  { id: 'still', sign: 'Rock is just hanging there', means: 'nothing much', test: () => true },
]
const CODES: Record<number, string> = {
  0: 'clear sky', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'rime fog', 51: 'light drizzle', 53: 'drizzle',
  55: 'dense drizzle', 56: 'freezing drizzle', 57: 'freezing drizzle', 61: 'light rain', 63: 'rain', 65: 'heavy rain', 66: 'freezing rain',
  67: 'freezing rain', 71: 'light snow', 73: 'snow', 75: 'heavy snow', 77: 'snow grains', 80: 'rain showers', 81: 'rain showers',
  82: 'violent rain showers', 85: 'snow showers', 86: 'heavy snow showers', 95: 'thunderstorm', 96: 'thunderstorm with hail', 99: 'thunderstorm with hail',
}

function active(n: Now | null) {
  if (!n) return new Set<string>()
  const on = new Set(RULES.filter((r) => r.id !== 'still' && r.test(n)).map((r) => r.id))
  if (![...on].some((id) => id !== 'dark')) on.add('still')
  return on
}

// a lumpy rock outline
const ROCK = 'M-34,-6 L-27,-27 L-6,-36 L17,-31 L33,-14 L36,9 L24,30 L-2,37 L-25,29 L-37,11 Z'
const FACETS = ['M-6,-36 L17,-31 L8,-6 L-12,-12 Z', 'M17,-31 L33,-14 L36,9 L8,-6 Z', 'M-34,-6 L-12,-12 L-6,8 L-37,11 Z', 'M8,-6 L36,9 L24,30 L-6,8 Z']

export default function WeatherRock() {
  const [place, setPlace] = useState<Place>(PLACES[0])
  const [now, setNow] = useState<Now | null>(null)
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading')
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Place[] | null>(null)
  const swingRef = useRef<SVGGElement>(null)

  useEffect(() => {
    let dead = false
    const ac = new AbortController()
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}` +
      '&current=temperature_2m,precipitation,rain,snowfall,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,is_day,cloud_cover&wind_speed_unit=kmh&timezone=auto'
    Promise.resolve().then(() => { if (!dead) setStatus('loading') })
    fetch(url, { signal: ac.signal })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then((j) => {
        if (dead) return
        const c = j.current
        setNow({ temp: c.temperature_2m, precip: c.precipitation, rain: c.rain, snow: c.snowfall, code: c.weather_code, wind: c.wind_speed_10m,
          gust: c.wind_gusts_10m, dir: c.wind_direction_10m, day: c.is_day === 1, cloud: c.cloud_cover, time: c.time })
        setStatus('ok')
      })
      .catch(() => { if (!dead) setStatus('error') })
    return () => { dead = true; ac.abort() }
  }, [place])

  const on = active(now)

  // the swing: a pendulum whose push comes from the wind
  useEffect(() => {
    const g = swingRef.current
    if (!g) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const wind = now?.wind ?? 0, gust = now?.gust ?? 0
    const sideways = gust >= 75
    const lean = Math.min(1, wind / 60) * 18 * (now && now.dir > 180 ? -1 : 1)
    const amp = Math.min(26, wind * 0.55)
    if (reduced || sideways) {
      g.setAttribute('transform', `rotate(${sideways ? (now!.dir > 180 ? -78 : 78) : lean})`)
      return
    }
    let raf = 0, t = 0, last = performance.now()
    const tick = (ms: number) => {
      raf = requestAnimationFrame(tick)
      const dt = Math.min(1 / 30, (ms - last) / 1000)
      last = ms
      t += dt
      const gustWob = gust > wind ? Math.sin(t * 0.7) * (gust - wind) * 0.25 : 0
      const a = lean + Math.sin(t * 2.2) * (amp + gustWob) + (on.has('bang') ? Math.sin(t * 31) * 3 : 0)
      g.setAttribute('transform', `rotate(${a.toFixed(2)})`)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [now, on])

  const search = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!query.trim()) return
    try {
      const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query.trim())}&count=5&language=en`)
      const j = await r.json()
      setFound((j.results ?? []).map((x: { name: string; country?: string; admin1?: string; latitude: number; longitude: number }) =>
        ({ name: [x.name, x.admin1, x.country].filter(Boolean).join(', '), lat: x.latitude, lon: x.longitude })))
    } catch {
      setFound([])
    }
  }
  const locate = () => {
    navigator.geolocation?.getCurrentPosition(
      (p) => setPlace({ name: 'Where you are', lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2) }),
      () => setFound([]),
    )
  }

  const wet = on.has('wet'), white = on.has('white'), hidden = on.has('fog') || on.has('dark')
  const rockFill = white ? '#f4f2ea' : wet ? '#5b5d5c' : on.has('hot') ? '#9a6a52' : '#8d8a80'

  return (
    <main className={s.page}>
      <div className={s.layout}>
        <section className={s.yard} aria-label="The weather rock">
          <svg viewBox="0 0 400 440" className={s.svg} role="img"
            aria-label={now ? `Rock for ${place.name}: ${RULES.filter((r) => on.has(r.id)).map((r) => r.sign.toLowerCase()).join(', ')}` : 'Rock'}>
            <rect width="400" height="440" fill={on.has('dark') ? '#2c3340' : '#e9e2cf'} />
            <rect y="380" width="400" height="60" fill={on.has('dark') ? '#20252e' : '#b8a882'} />
            {on.has('shadow') && <ellipse cx="226" cy="392" rx="50" ry="9" fill="#00000033" />}
            {/* frame */}
            <g stroke="#3b2a1a" strokeWidth="12" strokeLinecap="square" fill="none">
              <line x1="70" y1="390" x2="120" y2="60" />
              <line x1="330" y1="390" x2="280" y2="60" />
              <line x1="100" y1="64" x2="300" y2="64" />
            </g>
            <g transform="translate(200 70)">
              <g ref={swingRef}>
                <line x1="0" y1="0" x2="0" y2="200" stroke="#2a2018" strokeWidth="2" />
                <g transform="translate(0 236)" opacity={hidden ? 0.12 : 1}>
                  <path d={ROCK} fill={rockFill} stroke="#2a2018" strokeWidth="3" strokeLinejoin="bevel" />
                  {FACETS.map((d, i) => <path key={i} d={d} fill={i % 2 ? '#ffffff22' : '#00000022'} />)}
                  {white && <path d="M-27,-27 L-6,-36 L17,-31 L33,-14 L20,-16 L4,-22 L-14,-18 Z" fill="#ffffff" stroke="#2a2018" strokeWidth="2" />}
                  {on.has('frost') && <path d="M-30,-10 l6,-4 M-10,-30 l4,5 M20,-25 l-3,6 M30,0 l-6,2" stroke="#ffffff" strokeWidth="3" />}
                  {wet && [[-14, 8], [6, 18], [20, -4], [-4, -14]].map(([x, y], i) => <path key={i} d={`M${x},${y} q4,7 0,10 q-4,-3 0,-10`} fill="#cfe1ea" />)}
                </g>
              </g>
            </g>
            {wet && <g className={s.rain}>{Array.from({ length: 28 }, (_, i) => <line key={i} x1={(i * 53) % 400} y1={(i * 97) % 360} x2={(i * 53) % 400 - 6} y2={(i * 97) % 360 + 16} />)}</g>}
            {white && <g fill="#ffffff">{Array.from({ length: 34 }, (_, i) => <circle key={i} cx={(i * 71) % 400} cy={(i * 43) % 380} r={2.5} />)}</g>}
            {on.has('fog') && <rect width="400" height="440" fill="#e9e2cf" opacity="0.75" />}
            {on.has('hot') && <g stroke="#b3542e" strokeWidth="2" fill="none"><path d="M180,250 q6,-8 0,-16 q-6,-8 0,-16" /><path d="M220,250 q6,-8 0,-16 q-6,-8 0,-16" /></g>}
          </svg>
          <p className={s.where}>{place.name} · {now ? `${now.time.replace('T', ' ')} local` : '…'}</p>
        </section>

        <section className={s.board} aria-label="Weather rock key">
          <h1 className={s.h1}>Weather Rock</h1>
          <p className={s.sub}>Forecasting station. Accurate to the minute.</p>
          <ul className={s.rules}>
            {RULES.map((r) => (
              <li key={r.id} data-on={on.has(r.id) ? '1' : '0'}>
                <span>{r.sign}</span><span className={s.means}>{r.means}</span>
              </li>
            ))}
          </ul>
          {status === 'error' && <p className={s.err}>The weather service did not answer. The rock is still there; we just can't see it from here. Try again in a minute.</p>}
          {status === 'loading' && <p className={s.sub}>Checking the rock…</p>}
        </section>
      </div>

      <section className={s.panel}>
        <div className={s.places}>
          {PLACES.map((p) => (
            <button type="button" key={p.name} aria-pressed={place.name === p.name} onClick={() => { setFound(null); setPlace(p) }}>{p.name}</button>
          ))}
          <button type="button" onClick={locate}>My location</button>
        </div>
        <form className={s.search} onSubmit={search}>
          <label htmlFor="wr-q" className={s.label}>Another place</label>
          <input id="wr-q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Town or city" />
          <button type="submit">Find</button>
        </form>
        {found && (
          <ul className={s.found}>
            {found.length === 0 && <li>Nothing found.</li>}
            {found.map((p) => <li key={`${p.lat},${p.lon}`}><button type="button" onClick={() => { setPlace(p); setFound(null) }}>{p.name}</button></li>)}
          </ul>
        )}
        {now && (
          <dl className={s.readings}>
            <div><dt>Air</dt><dd>{now.temp.toFixed(1)} °C</dd></div>
            <div><dt>Wind</dt><dd>{Math.round(now.wind)} km/h, gusts {Math.round(now.gust)}</dd></div>
            <div><dt>Rain / snow</dt><dd>{now.rain.toFixed(1)} mm / {now.snow.toFixed(1)} cm</dd></div>
            <div><dt>Cloud</dt><dd>{now.cloud}%</dd></div>
            <div><dt>Sky</dt><dd>{CODES[now.code] ?? `code ${now.code}`}</dd></div>
          </dl>
        )}
        <p className={s.small}>
          The rock reads current conditions from <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0): rain or drizzle wets it,
          snow whitens it, wind over 25 km/h swings it and gusts over 75 km/h hold it sideways, sun with under 40% cloud gives it a
          shadow, 30 °C makes it hot, frost below 0 °C, fog or night hides it. Place search uses the Open-Meteo geocoder.
        </p>
      </section>
    </main>
  )
}
