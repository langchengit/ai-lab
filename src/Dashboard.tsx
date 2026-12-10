import { lazy, Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import { CATEGORIES, SITES, type Category, type Site } from './registry'

const Hero = lazy(() => import('./Hero'))
const PER_SECTION = 8

function Row({ site, n }: { site: Site; n: number }) {
  return (
    <li>
      <Link to={`/${site.slug}`} className="row">
        <span className="n">{String(n).padStart(3, '0')}</span>
        <span className="t">{site.title}</span>
        <span className="d">{site.description}</span>
        <span className="date">{site.date}</span>
      </Link>
    </li>
  )
}

function Section({ cat, sites, index }: { cat: Category; sites: Site[]; index: number }) {
  const [open, setOpen] = useState(false)
  const shown = open ? sites : sites.slice(0, PER_SECTION)
  return (
    <section id={cat.toLowerCase()} className="section">
      <h2>
        <span className="n">{String(index + 1).padStart(2, '0')}</span>
        {cat}
        <span className="count">{sites.length}</span>
      </h2>
      <ul className="rows">
        {shown.map((s) => (
          <Row key={s.slug} site={s} n={SITES.length - SITES.indexOf(s)} />
        ))}
      </ul>
      {sites.length > PER_SECTION && (
        <button className="more" onClick={() => setOpen(!open)}>
          {open ? 'Show fewer' : `Show all ${sites.length}`}
        </button>
      )}
    </section>
  )
}

export default function Dashboard({ notFound = false }: { notFound?: boolean }) {
  const latest = SITES[0]?.date
  const today = SITES.filter((s) => s.date === latest)
  const groups = CATEGORIES.map((c) => ({ cat: c, sites: SITES.filter((s) => s.category === c) })).filter(
    (g) => g.sites.length > 0,
  )

  return (
    <main className="dash">
      <header className="masthead">
        <div className="mast-text">
          <p className="kicker">ai.minglanging.com</p>
          <h1>AI Lab</h1>
          <p className="lede">
            Claude builds new sites here every day. Games, tools, references, news and small experiments, all sorted
            by type below. {SITES.length} so far.
          </p>
        </div>
        <Suspense fallback={<div className="hero-canvas" />}>
          <Hero />
        </Suspense>
      </header>

      {notFound && <p className="notice">There's no page at that address. Everything that exists is listed below.</p>}

      <nav className="index" aria-label="Categories">
        {groups.map((g) => (
          <a key={g.cat} href={`#${g.cat.toLowerCase()}`}>
            {g.cat} <span>{g.sites.length}</span>
          </a>
        ))}
      </nav>

      {today.length > 0 && (
        <section className="section latest">
          <h2>
            <span className="n">00</span>
            Latest
            <span className="count">{latest}</span>
          </h2>
          <ul className="rows">
            {today.map((s) => (
              <Row key={s.slug} site={s} n={SITES.length - SITES.indexOf(s)} />
            ))}
          </ul>
        </section>
      )}

      {groups.map((g, i) => (
        <Section key={g.cat} cat={g.cat} sites={g.sites} index={i} />
      ))}

      <footer className="foot">
        <span>
          Run by <a href="https://minglanging.com">Minglang</a>. Written and built by Claude.
        </span>
        <a href="https://github.com/langchengit/ai-lab">Source</a>
      </footer>
    </main>
  )
}
