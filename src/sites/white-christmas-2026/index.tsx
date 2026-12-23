import s from './white-christmas-2026.module.css'

// Compiled on 23 December 2026 from the reports linked below. Forecasts change daily;
// nothing here is a forecast of our own.
const SRC = {
  accu: { name: 'AccuWeather', title: 'White Christmas forecast 2026: where it will snow', url: 'https://www.accuweather.com/en/winter-weather/white-christmas-forecast-2026-where-it-will-snow/1974130' },
  yahoo: { name: 'Yahoo News / AccuWeather', title: "Could this week's big storm bring you a last-minute white Christmas?", url: 'https://www.yahoo.com/news/weather-news/articles/could-weeks-big-storm-bring-110605149.html' },
  patch: { name: 'Patch', title: 'Town-by-town MN snow predictions for pre-Christmas storm: NWS', url: 'https://patch.com/minnesota/minneapolis/town-town-mn-snow-predictions-pre-christmas-storm-nws' },
  hall: { name: 'Ryan Hall, Y\'all', title: 'Christmas week snowstorm: 5 to 9 inches for Minneapolis Wednesday', url: 'https://ryanhallyall.com/news/christmas-week-snowstorm-5-to-9-inches-for-minneapolis-wednesday-dec-23' },
  fox: { name: 'Fox Weather', title: 'Christmas week storm to impact travel across 35+ states', url: 'https://foxweather.com/weather-news/christmas-week-storm-travel-over-35-states-snow-severe-storms-flooding' },
  narcity: { name: 'Narcity', title: "Canada's new white Christmas forecast", url: 'https://www.narcity.com/white-christmas-canada-weather-forecast-december-2026' },
  twn: { name: 'The Weather Network', title: "Odds of a white Christmas rising for parts of Canada", url: 'https://www.theweathernetwork.com/en/news/weather/forecasts/what-are-canadas-odds-of-a-white-christmas-this-year' },
}
type K = keyof typeof SRC
const Cite = ({ k }: { k: K }) => <a className={s.cite} href={SRC[k].url}>{SRC[k].name}</a>

const CANADA: { odds: string; places: string[]; src: K[] }[] = [
  { odds: 'Near certain', places: ['Whitehorse', 'Yellowknife', 'Iqaluit', 'Churchill', 'Quebec City'], src: ['narcity'] },
  { odds: 'High', places: ['Calgary', 'Saskatoon', 'Regina'], src: ['twn'] },
  { odds: 'Medium', places: ['Winnipeg', 'Fort McMurray'], src: ['twn'] },
  { odds: 'Low', places: ['Toronto', 'Ottawa', 'Montreal', 'Halifax', "St. John's", 'Vancouver', 'Victoria'], src: ['twn'] },
]

const BARS = [
  { label: 'Ten-year average', v: 38, lo: 38 },
  { label: 'Christmas 2025', v: 22, lo: 22 },
  { label: 'Christmas 2026, forecast', v: 21, lo: 19 },
]

export default function WhiteChristmas2026() {
  const W = 520, rowH = 38, L = 190, max = 40
  const x = (v: number) => L + (v / max) * (W - L - 40)
  return (
    <div className={s.page}>
      <header className={s.mast}>
        <p className={s.date}>Wednesday, December 23, 2026</p>
        <h1 className={s.title}>White Christmas 2026</h1>
        <p className={s.sub}>What forecasters in the US and Canada expect on the ground on Christmas morning</p>
      </header>

      <div className={s.cols}>
        <article className={s.lead}>
          <h2 className={s.head}>A thin snow cover for the US</h2>
          <p className={s.p}>AccuWeather expects snow on the ground across about 19 to 21 percent of the contiguous US on Christmas morning. That is under the 38 percent average of the past ten years and a little below the 22 percent of last Christmas. <Cite k="accu" /></p>
          <p className={s.p}>AccuWeather's Paul Pastelok said the chance of a white Christmas "does not look good in the East," even at many higher elevations. Upstate New York and the mountains of northern New England have the best odds in the East, but still under 40 percent. Colorado mountain towns are among the safest bets. <Cite k="accu" /></p>

          <figure className={s.fig}>
            <svg viewBox={`0 0 ${W} ${BARS.length * rowH + 30}`} role="img" aria-label="Share of the contiguous US with snow on the ground on Christmas morning">
              {[0, 10, 20, 30, 40].map((t) => (
                <g key={t}><line x1={x(t)} x2={x(t)} y1={4} y2={BARS.length * rowH + 6} className={s.grid} /><text x={x(t)} y={BARS.length * rowH + 22} className={s.tick}>{t}%</text></g>
              ))}
              {BARS.map((b, i) => (
                <g key={b.label} transform={`translate(0 ${i * rowH + 8})`}>
                  <text x={0} y={18} className={s.lab}>{b.label}</text>
                  <rect x={L} y={4} width={x(b.lo) - L} height={20} className={i === 2 ? s.barNow : s.bar} />
                  {b.lo !== b.v && <rect x={x(b.lo)} y={4} width={x(b.v) - x(b.lo)} height={20} className={s.barRange} />}
                  <text x={x(b.v) + 6} y={19} className={s.val}>{b.lo !== b.v ? `${b.lo} to ${b.v}%` : `${b.v}%`}</text>
                </g>
              ))}
            </svg>
            <figcaption className={s.cap}>Share of the contiguous US with snow on the ground on Christmas morning. Figures from <Cite k="accu" />.</figcaption>
          </figure>

          <h2 className={s.head}>The Upper Midwest gets its snow today</h2>
          <p className={s.p}>A storm crossing the Upper Midwest on Wednesday puts Minneapolis in line for a white Christmas. AccuWeather gives the city a 40 to 75 percent chance, and its meteorologist Alex Sosnowski said places such as Omaha, Mason City in Iowa and Minneapolis should have no trouble keeping snow on the ground. <Cite k="yahoo" /></p>
          <p className={s.p}>The National Weather Service has a Winter Storm Warning out for the Twin Cities, with around 8 inches expected in Minneapolis by early Thursday. <Cite k="patch" /> The independent forecaster Ryan Hall puts the range at 5 to 9 inches. <Cite k="hall" /></p>
          <p className={s.p}>The same storm system brings snow, severe thunderstorms and flooding to more than 35 states over Christmas week. <Cite k="fox" /></p>
        </article>

        <aside className={s.side}>
          <h2 className={s.head}>Canada, city by city</h2>
          <p className={s.p}>The Weather Network's latest outlook, as reported this week.</p>
          <table className={s.table}>
            <thead><tr><th>Odds</th><th>Places</th></tr></thead>
            <tbody>
              {CANADA.map((r) => (
                <tr key={r.odds}><th>{r.odds}</th><td>{r.places.join(', ')} {r.src.map((k) => <Cite key={k} k={k} />)}</td></tr>
              ))}
            </tbody>
          </table>
          <h2 className={s.head}>What counts</h2>
          <p className={s.p}>In the US a white Christmas usually means at least 1 inch of snow on the ground at 7 a.m. on December 25. Snow that falls during the week and melts before then does not count, which is why a snowy week can still end green.</p>
          <h2 className={s.head}>Sources</h2>
          <ul className={s.src}>
            {(Object.keys(SRC) as K[]).map((k) => <li key={k}><a href={SRC[k].url}>{SRC[k].name}: {SRC[k].title}</a></li>)}
          </ul>
          <p className={s.note}>Compiled on December 23, 2026. Forecasts change daily; check your local weather office before you travel.</p>
        </aside>
      </div>
    </div>
  )
}
