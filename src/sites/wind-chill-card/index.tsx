import { useMemo, useState } from 'react'
import s from './wind-chill-card.module.css'

// The wind chill index used by Environment and Climate Change Canada and the US National Weather Service
// since 2001. T in °C (air), V in km/h (wind at 10 m). Defined for T at or below 10 °C and V of at least 4.8 km/h.
export const windChill = (t: number, v: number) => (v < 4.8 || t > 10 ? t : 13.12 + 0.6215 * t - 11.37 * v ** 0.16 + 0.3965 * t * v ** 0.16)

// Risk bands as Environment and Climate Change Canada publishes them (wind chill in °C).
const BANDS = [
  { lo: -9, name: 'Low', exposure: 'Slight increase in discomfort.', freeze: '' },
  { lo: -27, name: 'Moderate', exposure: 'Uncomfortable. Risk of hypothermia and frostbite if outside a long time without protection.', freeze: '' },
  { lo: -39, name: 'High', exposure: 'Check face and fingers for numbness or whitening. Dress in layers, cover exposed skin.', freeze: 'Exposed skin can freeze in 10 to 30 minutes.' },
  { lo: -47, name: 'Very high', exposure: 'Check face and extremities often. Keep outings short.', freeze: 'Exposed skin can freeze in 5 to 10 minutes.' },
  { lo: -54, name: 'Severe', exposure: 'Be ready to cut outdoor activities short. Stay indoors if you can.', freeze: 'Exposed skin can freeze in 2 to 5 minutes.' },
  { lo: -Infinity, name: 'Extreme', exposure: 'Stay indoors. Outdoor conditions are dangerous.', freeze: 'Exposed skin can freeze in 2 minutes or less.' },
]
const bandOf = (w: number) => BANDS.findIndex((b) => Math.round(w) >= b.lo)

const TEMPS = [5, 0, -5, -10, -15, -20, -25, -30, -35, -40, -45, -50]
const WINDS = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80]
const toF = (c: number) => (c * 9) / 5 + 32
const toMph = (k: number) => k / 1.609344

export default function WindChillCard() {
  const [t, setT] = useState(-15)
  const [v, setV] = useState(30)
  const [imp, setImp] = useState(false)
  const w = windChill(t, v)
  const b = bandOf(w)
  const tShow = (c: number) => (imp ? Math.round(toF(c)) : Math.round(c))
  const vShow = (k: number) => (imp ? Math.round(toMph(k)) : k)
  const near = useMemo(() => ({ ti: TEMPS.reduce((a, x, i) => (Math.abs(x - t) < Math.abs(TEMPS[a] - t) ? i : a), 0), vi: WINDS.reduce((a, x, i) => (Math.abs(x - v) < Math.abs(WINDS[a] - v) ? i : a), 0) }), [t, v])
  const U = imp ? '°F' : '°C', S = imp ? 'mph' : 'km/h'

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Pocket card · cold weather</p>
        <h1 className={s.title}>Wind chill</h1>
        <p className={s.lede}>Wind takes heat from bare skin faster than still air does. The wind chill index gives the still-air temperature that would cool your face at the same rate. It is a feel, not a reading: nothing outside actually gets colder than the air.</p>
      </header>

      <section className={s.calc} aria-labelledby="calc-h">
        <h2 id="calc-h" className={s.h2}>Your conditions</h2>
        <div className={s.inputs}>
          <label className={s.field}>
            <span>Air temperature <b>{tShow(t)} {U}</b></span>
            <input type="range" min={-50} max={10} step={1} value={t} onChange={(e) => setT(Number(e.target.value))} />
          </label>
          <label className={s.field}>
            <span>Wind speed <b>{vShow(v)} {S}</b></span>
            <input type="range" min={0} max={90} step={1} value={v} onChange={(e) => setV(Number(e.target.value))} />
          </label>
          <div className={s.units} role="group" aria-label="Units">
            <button type="button" aria-pressed={!imp} onClick={() => setImp(false)}>°C, km/h</button>
            <button type="button" aria-pressed={imp} onClick={() => setImp(true)}>°F, mph</button>
          </div>
        </div>
        <div className={s.result} data-band={b}>
          <p className={s.big}>{tShow(w)}<span>{imp ? '°F' : ''}</span></p>
          <div>
            <p className={s.band}>{BANDS[b].name} risk</p>
            <p className={s.note}>{BANDS[b].freeze} {BANDS[b].exposure}</p>
            {v < 4.8 && <p className={s.note}>Below 5 km/h the index is not defined; the air temperature stands.</p>}
          </div>
        </div>
      </section>

      <section aria-labelledby="chart-h">
        <h2 id="chart-h" className={s.h2}>The chart</h2>
        <p className={s.small}>Air temperature across the top, wind speed down the side. The cell nearest your conditions is outlined.</p>
        <div className={s.scroll}>
          <table className={s.chart}>
            <thead>
              <tr><th scope="col">{S}</th>{TEMPS.map((x) => <th scope="col" key={x}>{tShow(x)}</th>)}</tr>
            </thead>
            <tbody>
              {WINDS.map((k, vi) => (
                <tr key={k}>
                  <th scope="row">{vShow(k)}</th>
                  {TEMPS.map((x, ti) => {
                    const ww = windChill(x, k)
                    return <td key={x} data-band={bandOf(ww)} data-here={vi === near.vi && ti === near.ti ? '1' : '0'}>{tShow(ww)}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={s.cols} aria-labelledby="bands-h">
        <div>
          <h2 id="bands-h" className={s.h2}>Risk bands</h2>
          <table className={s.bands}>
            <tbody>
              {BANDS.map((x, i) => (
                <tr key={x.name}>
                  <td><i data-band={i} /></td>
                  <th scope="row">{x.name}</th>
                  <td className={s.range}>{i === 0 ? '0 to -9' : i === BANDS.length - 1 ? '-55 and colder' : `${BANDS[i - 1].lo - 1} to ${x.lo}`}</td>
                  <td>{x.freeze || x.exposure}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={s.small}>Bands are in wind chill degrees Celsius.</p>
        </div>
        <div>
          <h2 className={s.h2}>How it is worked out</h2>
          <p className={s.formula}>W = 13.12 + 0.6215 T − 11.37 V<sup>0.16</sup> + 0.3965 T V<sup>0.16</sup></p>
          <p className={s.small}>T is the air temperature in °C and V the wind speed in km/h measured 10 m up. The formula models heat lost from a face walking into the wind at about 5 km/h, in the dark, with clothing on the rest of the body. Sunshine can make it feel up to about 10 degrees milder.</p>
          <p className={s.small}>Canada and the United States adopted this index together in 2001. Canada reports it without a degree sign, as a number like −32.</p>
        </div>
      </section>

      <footer className={s.foot}>
        Sources: <a href="https://www.canada.ca/en/services/environment/weather/severeweather/wind-chill-index.html">Environment and Climate Change Canada, Wind chill and the Wind Chill Index</a>; <a href="https://www.weather.gov/media/owlie/wind-chill-brochure.pdf">US National Weather Service, Wind chill brochure</a>. This card is a reference, not a forecast.
      </footer>
    </main>
  )
}
