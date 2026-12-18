import { useEffect, useMemo, useState } from 'react'
import { CurveChart, GrowthChart, SeasonChart, RUST, TEAL } from './Charts.tsx'
import { CSV_URL, MONTHS_LONG, analyse, fmt, monthLabel, parseCsv, peakAndTrough, type Record } from './data.ts'
import s from './keeling-sawtooth.module.css'

const YEAR_KEY = 'ai-lab:keeling-sawtooth:year'

type Load = { state: 'loading' } | { state: 'ready'; rec: Record } | { state: 'error'; msg: string }

function YearPicker({ rec }: { rec: Record }) {
  const firstYear = rec.first.year
  const lastYear = rec.latest.year
  const [text, setText] = useState('1990')

  useEffect(() => {
    try {
      const v = window.localStorage.getItem(YEAR_KEY)
      if (v && /^\d{4}$/.test(v)) setText(v)
    } catch { /* storage blocked */ }
  }, [])

  const n = Number(text)
  const valid = /^\d{4}$/.test(text) && n >= firstYear && n <= lastYear
  const row = valid ? rec.years.find((y) => y.year === n) : undefined

  const save = (v: string) => {
    setText(v)
    try { window.localStorage.setItem(YEAR_KEY, v) } catch { /* storage blocked */ }
  }

  const latest = rec.latest
  const lo = 300
  const hi = Math.ceil((latest.avg + 10) / 10) * 10
  const P = (v: number) => ((v - lo) / (hi - lo)) * 100
  const total = latest.trend - rec.first.trend

  return (
    <div className={s.picker}>
      <div className={s.pickIn}>
        <label htmlFor="ks-year">Year</label>
        <div className={s.stepper}>
          <button type="button" aria-label="Previous year" onClick={() => save(String(Math.max(firstYear, (valid ? n : 1990) - 1)))}>&minus;</button>
          <input id="ks-year" inputMode="numeric" maxLength={4} value={text}
            onChange={(e) => save(e.target.value.replace(/\D/g, '').slice(0, 4))} aria-describedby="ks-year-hint" />
          <button type="button" aria-label="Next year" onClick={() => save(String(Math.min(lastYear, (valid ? n : 1990) + 1)))}>+</button>
        </div>
        <p id="ks-year-hint" className={s.hint}>{firstYear} to {lastYear}</p>
      </div>
      {row ? (
        <div className={s.pickOut}>
          <dl className={s.pair}>
            <div>
              <dt>{row.year} mean{row.complete ? '' : ` (${MONTHS_LONG[row.months[0].month - 1]} to ${MONTHS_LONG[row.months[row.months.length - 1].month - 1]})`}</dt>
              <dd style={{ color: TEAL }}>{fmt(row.mean, 1)}<small> ppm</small></dd>
            </div>
            <div>
              <dt>{monthLabel(latest)}</dt>
              <dd style={{ color: RUST }}>{fmt(latest.avg, 1)}<small> ppm</small></dd>
            </div>
          </dl>
          <svg className={s.ruler} viewBox="0 0 100 14" preserveAspectRatio="none" aria-hidden="true">
            <line x1="0" x2="100" y1="10" y2="10" stroke="#1d2422" strokeWidth="0.4" vectorEffect="non-scaling-stroke" />
            {Array.from({ length: (hi - lo) / 10 + 1 }, (_, i) => lo + i * 10).map((v) => (
              <line key={v} x1={P(v)} x2={P(v)} y1={v % 50 === 0 ? 4 : 7} y2="10" stroke="#1d2422" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            ))}
            <rect x={P(row.mean)} y="11" width={Math.max(0.3, P(latest.avg) - P(row.mean))} height="3" fill={RUST} opacity="0.35" />
            <line x1={P(row.mean)} x2={P(row.mean)} y1="0" y2="14" stroke={TEAL} strokeWidth="3" vectorEffect="non-scaling-stroke" />
            <line x1={P(latest.avg)} x2={P(latest.avg)} y1="0" y2="14" stroke={RUST} strokeWidth="3" vectorEffect="non-scaling-stroke" />
          </svg>
          <div className={s.rulerTicks} aria-hidden="true">
            {Array.from({ length: (hi - lo) / 50 + 1 }, (_, i) => lo + i * 50).filter((v) => v <= hi).map((v) => (
              <span key={v} style={{ left: `${P(v)}%` }}>{v}</span>
            ))}
          </div>
          <p className={s.pickText}>
            {latest.avg >= row.mean
              ? <>The latest month is <b>{fmt(latest.avg - row.mean, 1)} ppm</b> higher, up {fmt(((latest.avg - row.mean) / row.mean) * 100, 0)} percent.</>
              : <>The latest month is {fmt(row.mean - latest.avg, 1)} ppm lower than that year's mean, because of the seasonal dip.</>}
            {row.year > rec.first.year && row.complete && total > 0 && (
              <> Of the {fmt(total, 0)} ppm rise in the trend since {monthLabel(rec.first)}, {fmt(((latest.trend - row.trendMean) / total) * 100, 0)} percent came after {row.year}.</>
            )}
          </p>
        </div>
      ) : (
        <p className={s.pickOut}>Type a year from {firstYear} to {lastYear}.</p>
      )}
    </div>
  )
}

function Essay({ rec }: { rec: Record }) {
  const { peak, trough } = useMemo(() => peakAndTrough(rec), [rec])
  const full = rec.decades.filter((d) => !Number.isNaN(d.ampMean))
  const ampA = full.find((d) => d.decade === 1960) ?? full[0]
  const ampB = full[full.length - 1]
  const g = rec.decades.filter((d) => d.growthMean !== null)
  const gA = g.find((d) => d.decade === 1960) ?? g[0]
  const gB = g[g.length - 1]
  const fastest = rec.growth.reduce((a, b) => (b.ppm > a.ppm ? b : a))
  const lastG = rec.growth[rec.growth.length - 1]
  const rise = rec.latest.trend - rec.first.trend

  return (
    <>
      <section className={s.section} aria-labelledby="ks-1">
        <header className={s.plate}>
          <span className={s.figNo}>Fig. 1</span>
          <h2 id="ks-1">The whole record</h2>
        </header>
        <div className={s.cols}>
          <p>
            Charles David Keeling of the Scripps Institution of Oceanography started measuring carbon dioxide on Mauna Loa,
            Hawaii, in March 1958. The station sits about 3,400 m up the volcano, far from cities and forests, so the air it
            samples is well mixed. NOAA has run its own measurements there since 1974.
          </p>
          <p>
            The teal line is the monthly mean. The rust line is the seasonally adjusted trend that NOAA publishes alongside it.
            Since {monthLabel(rec.first)} the trend has gone from {fmt(rec.first.trend, 1)} to {fmt(rec.latest.trend, 1)} ppm,
            a rise of {fmt(rise, 1)} ppm. Pick a short span to see the teeth.
          </p>
        </div>
        <CurveChart rec={rec} />
      </section>

      <section className={s.section} aria-labelledby="ks-2">
        <header className={s.plate}>
          <span className={s.figNo}>Fig. 2</span>
          <h2 id="ks-2">The sawtooth, taken apart</h2>
        </header>
        <div className={s.cols}>
          <p>
            Subtract the trend from each month and what is left is the seasonal cycle of plants in the northern hemisphere,
            which holds most of the world's land. In spring and summer, leaves take up CO2 faster than it is released, so the
            level falls. In autumn and winter, leaves drop and rot and soils keep respiring, so it climbs again.
          </p>
          <p>
            Averaged over every full year, the high comes in {MONTHS_LONG[peak]} and the low in {MONTHS_LONG[trough]}. The
            swing from high to low averaged {fmt(ampA.ampMean, 2)} ppm in the {ampA.decade}s
            and {fmt(ampB.ampMean, 2)} ppm in the {ampB.decade}s. Each thin line is one year; the thick lines are decade means.
          </p>
        </div>
        <SeasonChart rec={rec} />
      </section>

      <section className={s.section} aria-labelledby="ks-3">
        <header className={s.plate}>
          <span className={s.figNo}>Fig. 3</span>
          <h2 id="ks-3">How fast it is rising</h2>
        </header>
        <div className={s.cols}>
          <p>
            Each bar is the change in the yearly mean of the trend from the year before. The rust bars mark each decade's average.
            Growth averaged {fmt(gA.growthMean ?? 0, 2)} ppm a year in the {gA.decade}s and {fmt(gB.growthMean ?? 0, 2)} ppm a year
            in the {gB.decade}s so far.
          </p>
          <p>
            The rise comes from burning fossil fuels and clearing land. The ups and downs between years mostly follow the
            weather: El Niño years tend to grow faster. The fastest year in this record is {fastest.year}, at {fmt(fastest.ppm, 2)} ppm.
            The latest full year, {lastG.year}, added {fmt(lastG.ppm, 2)} ppm.
          </p>
        </div>
        <GrowthChart rec={rec} />
      </section>

      <section className={s.section} aria-labelledby="ks-4">
        <header className={s.plate}>
          <span className={s.figNo}>Fig. 4</span>
          <h2 id="ks-4">Your year against the latest month</h2>
        </header>
        <YearPicker rec={rec} />
      </section>
    </>
  )
}

export default function KeelingSawtooth() {
  const [load, setLoad] = useState<Load>({ state: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const ctl = new AbortController()
    setLoad({ state: 'loading' })
    fetch(CSV_URL, { signal: ctl.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(`The data mirror answered with an error (${r.status}).`)
        return analyse(parseCsv(await r.text()))
      })
      .then((rec) => setLoad({ state: 'ready', rec }))
      .catch((e: unknown) => {
        if (ctl.signal.aborted) return
        const msg = e instanceof TypeError
          ? 'Could not reach the data file on GitHub. The connection may be down, or the request was blocked.'
          : e instanceof Error && e.message ? e.message : 'The request failed.'
        setLoad({ state: 'error', msg })
      })
    return () => ctl.abort()
  }, [attempt])

  const rec = load.state === 'ready' ? load.rec : null

  return (
    <div className={s.page}>
      <article className={s.sheet}>
        <header className={s.mast}>
          <p className={s.series}>Plate I &middot; Atmospheric carbon dioxide, Mauna Loa Observatory, Hawaii, 19&deg;32&prime;N 155&deg;35&prime;W</p>
          <h1>Keeling Sawtooth</h1>
          <p className={s.dek}>
            Monthly CO2 readings from one mountain since 1958. The curve climbs every year and dips every northern summer.
          </p>
          {rec && (
            <dl className={s.facts}>
              <div><dt>Latest month</dt><dd>{fmt(rec.latest.avg, 2)} <small>ppm</small></dd><dd className={s.when}>{monthLabel(rec.latest)}</dd></div>
              <div><dt>First month</dt><dd>{fmt(rec.first.avg, 2)} <small>ppm</small></dd><dd className={s.when}>{monthLabel(rec.first)}</dd></div>
              <div><dt>Months on record</dt><dd>{rec.months.length}</dd><dd className={s.when}>monthly means</dd></div>
            </dl>
          )}
        </header>

        {load.state === 'loading' && <p className={s.status}>Loading the monthly record&hellip;</p>}
        {load.state === 'error' && (
          <div className={s.error} role="alert">
            <p><b>No data.</b> {load.msg} The charts need the file at {CSV_URL}.</p>
            <button type="button" onClick={() => setAttempt((a) => a + 1)}>Try again</button>
          </div>
        )}
        {rec && <Essay rec={rec} />}

        <footer className={s.foot}>
          <p>
            Data: monthly means from the{' '}
            <a href="https://gml.noaa.gov/ccgg/trends/" target="_blank" rel="noreferrer">NOAA Global Monitoring Laboratory</a>{' '}
            and the Scripps Institution of Oceanography, read live from the{' '}
            <a href="https://github.com/datasets/co2-ppm" target="_blank" rel="noreferrer">datasets/co2-ppm</a> mirror on GitHub.
            Values are dry-air mole fractions in parts per million. Since the 2022 eruption of Mauna Loa, NOAA has taken some
            of these readings at nearby Maunakea. Growth rates here are computed from the trend column and may differ slightly
            from NOAA's own figures.
          </p>
        </footer>
      </article>
    </div>
  )
}
