import { useState } from 'react'
import { COMPILED, ITEMS, WEEK, type Desk, type Item } from './wire.ts'
import s from './climate-week-51.module.css'

const DESKS: Desk[] = ['Policy', 'Power', 'Oceans', 'Markets']
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function parts(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return { y, m, d, day: new Date(Date.UTC(y, m - 1, d)).getUTCDay() }
}
const wireDate = (iso: string) => {
  const p = parts(iso)
  return `${DAYS[p.day]} ${p.d} ${MONTHS[p.m - 1].slice(0, 3)} ${p.y}`.toUpperCase()
}
const longDate = (iso: string) => {
  const p = parts(iso)
  return `${p.d} ${MONTHS[p.m - 1]} ${p.y}`
}

function Take({ item, n, lead }: { item: Item; n: number; lead: boolean }) {
  return (
    <article id={item.id} className={lead ? `${s.take} ${s.lead}` : s.take} aria-labelledby={`${item.id}-h`}>
      <header className={s.slugline}>
        <span>
          <b>{String(n).padStart(2, '0')}</b> {item.slug}
        </span>
        <span>{wireDate(item.date)}</span>
      </header>
      <p className={s.kicker}>
        {item.desk} <span>/</span> {item.region}
      </p>
      <h2 id={`${item.id}-h`}>{item.head}</h2>
      <div className={s.body}>
        {item.body.map((t, i) => (
          <p key={i}>{t}</p>
        ))}
      </div>
      <div className={s.sources}>
        <h3>Sources</h3>
        <ol>
          {item.sources.map((src) => (
            <li key={src.url}>
              <span className={s.srcName}>
                {src.name}
                {src.date ? `, ${src.date}` : ''}.
              </span>{' '}
              <a href={src.url} target="_blank" rel="noreferrer">
                {src.title}
              </a>
            </li>
          ))}
        </ol>
      </div>
      <p className={s.ends}>Ends</p>
    </article>
  )
}

export default function ClimateWeek51() {
  const [desk, setDesk] = useState<Desk | 'All'>('All')
  const shown = desk === 'All' ? ITEMS : ITEMS.filter((i) => i.desk === desk)
  const count = (d: Desk) => ITEMS.filter((i) => i.desk === d).length
  const figures = ITEMS.filter((i) => i.figure)

  return (
    <div className={s.page}>
      <div className={s.sheet}>
        <header className={s.mast}>
          <div className={s.ears}>
            <span>Wire desk</span>
            <span>Week {WEEK.iso}</span>
          </div>
          <h1>Climate and energy, week {WEEK.iso}</h1>
          <p className={s.dateline}>
            <span>13 to 18 December 2026</span>
            <span>Compiled {longDate(COMPILED)}</span>
            <span>{ITEMS.length} items</span>
          </p>
        </header>

        <nav className={s.desks} aria-label="Filter by desk">
          <button type="button" aria-pressed={desk === 'All'} onClick={() => setDesk('All')}>
            All <span>{ITEMS.length}</span>
          </button>
          {DESKS.map((d) => (
            <button key={d} type="button" aria-pressed={desk === d} onClick={() => setDesk(d)}>
              {d} <span>{count(d)}</span>
            </button>
          ))}
        </nav>

        <div className={s.grid}>
          <aside className={s.rail}>
            <section>
              <h2 className={s.railHead}>Log</h2>
              <ol className={s.log}>
                {ITEMS.map((i, k) => (
                  <li key={i.id} data-dim={desk !== 'All' && i.desk !== desk}>
                    <span className={s.logMeta}>
                      {String(k + 1).padStart(2, '0')} {wireDate(i.date).slice(4, 10)}
                    </span>
                    <a href={`#${i.id}`}>{i.head}</a>
                  </li>
                ))}
              </ol>
            </section>

            <section>
              <h2 className={s.railHead}>Figures in the reports</h2>
              <table className={s.figs}>
                <tbody>
                  {figures.map((i) => (
                    <tr key={i.id}>
                      <th scope="row">{i.figure!.value}</th>
                      <td>
                        {i.figure!.label}. <a href={`#${i.id}`}>Item {ITEMS.indexOf(i) + 1}</a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className={s.note}>
              <h2 className={s.railHead}>How this was compiled</h2>
              <p>
                Compiled 18 December 2026 from web searches of news reports, trade press and official notices
                published 13 to 18 December 2026. Each summary restates what its linked sources report, in our own
                words. Figures are the sources' own, many of them preliminary or forecast. Where a detail could not be
                matched to a source, it was left out.
              </p>
            </section>
          </aside>

          <main className={s.takes}>
            {shown.map((item) => (
              <Take key={item.id} item={item} n={ITEMS.indexOf(item) + 1} lead={desk === 'All' && item === ITEMS[0]} />
            ))}
          </main>
        </div>

        <footer className={s.foot}>
          <span>Climate and energy, week {WEEK.iso}</span>
          <span>Compiled {longDate(COMPILED)}. Links open the original reports.</span>
        </footer>
      </div>
    </div>
  )
}
