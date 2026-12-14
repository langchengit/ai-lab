import { useMemo, useState } from 'react'
import { STORIES, COMPILED, WEEK_START, type Desk, type Story } from './stories.ts'
import s from './science-week.module.css'

const DESKS: Desk[] = ['Space', 'Climate', 'Medicine', 'Physics', 'Archaeology', 'Mind']
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function parts(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return { y, m, d, day }
}
function shortDate(iso: string) {
  const p = parts(iso)
  return `${DAYS[p.day].slice(0, 3)} ${p.d} ${MONTHS[p.m - 1].slice(0, 3)}`
}
function longDate(iso: string) {
  const p = parts(iso)
  return `${DAYS[p.day]} ${p.d} ${MONTHS[p.m - 1]} ${p.y}`
}

// Small generic spot drawings, one per story. They illustrate the idea only and carry no data.
function Spot({ id }: { id: string }) {
  const common = { viewBox: '0 0 96 72', className: s.spot, 'aria-hidden': true as const }
  switch (id) {
    case 'roman':
      return (
        <svg {...common}>
          <ellipse cx="40" cy="38" rx="22" ry="12" />
          <ellipse cx="40" cy="38" rx="8" ry="4.5" className={s.fill} />
          <path d="M18 38 C 10 22, 30 10, 50 16" />
          <path d="M62 40 C 72 56, 52 66, 34 60" />
          <circle cx="76" cy="22" r="5" />
          <path d="M71 22 C 74 18, 79 18, 81 22" />
        </svg>
      )
    case 'arctic':
      return (
        <svg {...common}>
          <circle cx="48" cy="36" r="28" />
          <path d="M48 8 V64 M20 36 H76" className={s.thin} />
          <path d="M36 26 L48 20 L62 27 L60 42 L48 48 L34 44 Z" className={s.fill} />
        </svg>
      )
    case 'hh70':
      return (
        <svg {...common}>
          <path d="M30 10 C 58 10, 72 22, 72 36 C 72 50, 58 62, 30 62 Z" />
          <path d="M36 20 C 54 20, 62 28, 62 36 C 62 44, 54 52, 36 52 Z" className={s.fill} />
          <path d="M20 10 V62" className={s.thin} />
        </svg>
      )
    case 'ochre':
      return (
        <svg {...common}>
          <path d="M8 48 C 30 30, 60 24, 88 26 L88 34 C 62 32, 34 40, 12 56 Z" />
          <path d="M70 28 L86 27 L86 33 L70 33 Z" className={s.fill} />
          <path d="M8 62 H88" className={s.thin} />
        </svg>
      )
    case 'skin':
      return (
        <svg {...common}>
          <path d="M6 18 H90" />
          <path d="M6 24 H90" className={s.thin} />
          <path d="M34 18 V44 C 34 52, 44 52, 44 44 V30" />
          <circle cx="39" cy="50" r="5" className={s.fill} />
          <path d="M66 18 V40 C 58 44, 74 48, 66 52 C 58 56, 74 60, 66 64" />
        </svg>
      )
    case 'ecdna':
      return (
        <svg {...common}>
          <path d="M14 14 C 22 30, 22 42, 14 58 M24 14 C 16 30, 16 42, 24 58" />
          <circle cx="50" cy="26" r="8" />
          <circle cx="72" cy="22" r="6" className={s.fill} />
          <circle cx="62" cy="48" r="9" />
          <circle cx="84" cy="50" r="5" />
        </svg>
      )
    case 'attention': {
      const pts = Array.from({ length: 6 }, (_, i) => {
        const a = (Math.PI / 3) * i + Math.PI / 6
        return [48 + 26 * Math.cos(a), 36 + 26 * Math.sin(a)]
      })
      return (
        <svg {...common}>
          <polygon points={pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')} />
          {pts.map((p, i) => <line key={i} x1="48" y1="36" x2={p[0].toFixed(1)} y2={p[1].toFixed(1)} className={s.thin} />)}
          <circle cx="48" cy="36" r="4" className={s.fill} />
        </svg>
      )
    }
    case 'shelves':
      return (
        <svg {...common}>
          <path d="M4 22 H58 L70 30 H92" className={s.thin} />
          <path d="M4 14 L40 18 L76 24 L76 34 L40 34 L4 48 Z" />
          <path d="M40 34 L76 34 L76 46 L40 46 Z" className={s.fill} />
          <path d="M4 64 L40 58 L92 60" />
        </svg>
      )
    default:
      return null
  }
}

function Article({ story, lead }: { story: Story; lead: boolean }) {
  return (
    <article id={story.id} className={lead ? s.lead : s.story} aria-labelledby={`${story.id}-h`}>
      <p className={s.slug}>
        <span className={s.desk}>{story.desk}</span>
        <time dateTime={story.date}>{shortDate(story.date)}</time>
      </p>
      <h2 id={`${story.id}-h`}>{story.headline}</h2>
      <figure className={s.fig}>
        <Spot id={story.id} />
        <figcaption>Diagram, not to scale</figcaption>
      </figure>
      <div className={s.body}>
        {story.summary.map((p, i) => <p key={i} className={i === 0 ? s.first : undefined}>{p}</p>)}
        {story.caveat && <p className={s.caveat}><b>Note.</b> {story.caveat}</p>}
      </div>
      <footer className={s.sources}>
        {story.journal && <p>Published in <i>{story.journal}</i>.</p>}
        <p>
          Sources:{' '}
          {story.sources.map((src, i) => (
            <span key={src.url}>
              <a href={src.url} target="_blank" rel="noreferrer">{src.outlet}</a>
              {i < story.sources.length - 1 ? ', ' : ''}
            </span>
          ))}
        </p>
      </footer>
    </article>
  )
}

export default function ScienceWeek() {
  const [desk, setDesk] = useState<Desk | 'All'>('All')
  const shown = useMemo(() => (desk === 'All' ? STORIES : STORIES.filter((x) => x.desk === desk)), [desk])
  const counts = useMemo(() => {
    const c = new Map<Desk, number>()
    for (const x of STORIES) c.set(x.desk, (c.get(x.desk) ?? 0) + 1)
    return c
  }, [])
  const [lead, ...rest] = shown

  return (
    <main className={s.page}>
      <header className={s.mast}>
        <div className={s.ears}>
          <span>Science section</span>
          <span>{longDate(COMPILED)}</span>
        </div>
        <h1>Science this week</h1>
        <p className={s.dateline}>
          <span>Week of {parts(WEEK_START).d} to 13 December 2026</span>
          <span>{STORIES.length} reports</span>
          <span>Summaries with links to every source</span>
        </p>
      </header>

      <nav className={s.desks} aria-label="Filter by desk">
        <button type="button" aria-pressed={desk === 'All'} onClick={() => setDesk('All')}>All <span>{STORIES.length}</span></button>
        {DESKS.filter((d) => counts.has(d)).map((d) => (
          <button key={d} type="button" aria-pressed={desk === d} onClick={() => setDesk(d)}>
            {d} <span>{counts.get(d)}</span>
          </button>
        ))}
      </nav>

      <div className={s.sheet}>
        <aside className={s.index} aria-label="In this section">
          <h2>In this section</h2>
          <ol>
            {STORIES.map((x) => (
              <li key={x.id} data-dim={desk !== 'All' && x.desk !== desk ? 'true' : undefined}>
                <span>{x.desk}, {shortDate(x.date)}</span>
                <a href={`#${x.id}`} onClick={() => { if (desk !== 'All' && x.desk !== desk) setDesk('All') }}>{x.headline}</a>
              </li>
            ))}
          </ol>
        </aside>

        <div className={s.columns} aria-live="polite">
          {lead && <Article story={lead} lead />}
          <div className={s.flow}>
            {rest.map((x) => <Article key={x.id} story={x} lead={false} />)}
          </div>
        </div>
      </div>

      <section className={s.colophon} aria-labelledby="how-h">
        <h2 id="how-h">How this page was compiled</h2>
        <p>
          Compiled on {longDate(COMPILED)} from web searches for science and research news reported between 7 and 11 December 2026.
          Each summary is written in plain words from the linked reports, press releases and outlets. Headlines here are our own and are not quotes.
          Where sources disagreed on a figure or a date, the figure was left out. Where a claim comes only from the people making it, the entry says so.
        </p>
        <p>
          Dates are the day the news was announced or first reported, which can differ from the journal's publication date.
          Some sources are secondary coverage, so check the original paper before relying on a number. The page is not updated after the date above.
        </p>
      </section>
    </main>
  )
}
