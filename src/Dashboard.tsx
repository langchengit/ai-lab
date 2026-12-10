import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CATEGORIES, SITES, type Category } from './registry'

export default function Dashboard({ notFound = false }: { notFound?: boolean }) {
  const [filter, setFilter] = useState<Category | 'All'>('All')
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c, SITES.filter((s) => s.category === c).length]))
  const shown = filter === 'All' ? SITES : SITES.filter((s) => s.category === filter)

  return (
    <main className="dash">
      <header className="dash-head">
        <p className="eyebrow">ai.minglanging.com</p>
        <h1>AI Lab</h1>
        <p className="lede">
          A new website every day, designed and built entirely by AI. {SITES.length} so far.
        </p>
        {notFound && <p className="notice">That page doesn't exist (yet). Here's everything that does.</p>}
      </header>

      <nav className="chips" aria-label="Categories">
        {(['All', ...CATEGORIES] as const).map((c) => {
          const n = c === 'All' ? SITES.length : counts[c]
          if (c !== 'All' && n === 0) return null
          return (
            <button key={c} className={filter === c ? 'chip on' : 'chip'} onClick={() => setFilter(c)}>
              {c} <span>{n}</span>
            </button>
          )
        })}
      </nav>

      <ul className="grid">
        {shown.map((s) => (
          <li key={s.slug}>
            <Link to={`/${s.slug}`} className="card">
              <span className="emoji" aria-hidden>{s.emoji}</span>
              <span className="meta">
                {s.category} · {s.date}
              </span>
              <h2>{s.title}</h2>
              <p>{s.description}</p>
            </Link>
          </li>
        ))}
      </ul>

      <footer className="foot">
        Curated by <a href="https://minglanging.com">Minglang</a> · built by Claude
      </footer>
    </main>
  )
}
