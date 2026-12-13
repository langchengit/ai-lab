import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CATEGORIES, SITES, type Category, type Site } from './registry'
import { logoFor } from './logos'

const Hero = lazy(() => import('./Hero'))
const PER_SECTION = 8
const num = (s: Site) => SITES.length - SITES.indexOf(s)
const toCat = (v: string | null) => CATEGORIES.find((c) => c.toLowerCase() === v?.toLowerCase())

function matches(s: Site, q: string) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const hay = `${s.title} ${s.description} ${s.category} ${s.slug}`.toLowerCase()
  return words.every((w) => hay.includes(w))
}

function Row({ site }: { site: Site }) {
  return (
    <li>
      <Link to={`/${site.slug}`} className="row">
        <span className="n">{String(num(site)).padStart(3, '0')}</span>
        <img className="logo" src={logoFor(site.slug)} alt="" width={32} height={32} />
        <span className="t">{site.title}</span>
        <span className="d">{site.description}</span>
        <span className="date">
          <span className="cat">{site.category}</span> {site.date}
        </span>
      </Link>
    </li>
  )
}

function Rows({ sites, limit }: { sites: Site[]; limit?: number }) {
  const [open, setOpen] = useState(false)
  const shown = limit && !open ? sites.slice(0, limit) : sites
  return (
    <>
      <ul className="rows">
        {shown.map((s) => (
          <Row key={s.slug} site={s} />
        ))}
      </ul>
      {limit && sites.length > limit && (
        <button className="more" onClick={() => setOpen(!open)}>
          {open ? 'Show fewer' : `Show all ${sites.length}`}
        </button>
      )}
    </>
  )
}

function SectionHead({ n, label, right, onOpen }: { n: string; label: string; right: string; onOpen?: () => void }) {
  return (
    <h2>
      <span className="n">{n}</span>
      {onOpen ? (
        <button className="h-link" onClick={onOpen}>
          {label}
        </button>
      ) : (
        label
      )}
      <span className="count">{right}</span>
    </h2>
  )
}

const ComingSoon = () => <p className="soon">Coming soon.</p>

export default function Dashboard({ notFound = false }: { notFound?: boolean }) {
  const [params, setParams] = useSearchParams()
  const cat = toCat(params.get('c'))
  const q = params.get('q') ?? ''
  const search = useRef<HTMLInputElement>(null)

  const set = (next: { c?: Category | null; q?: string }) => {
    const p = new URLSearchParams(params)
    if (next.c !== undefined) next.c ? p.set('c', next.c.toLowerCase()) : p.delete('c')
    if (next.q !== undefined) next.q ? p.set('q', next.q) : p.delete('q')
    setParams(p, { replace: next.q !== undefined })
    if (next.c !== undefined) window.scrollTo(0, 0)
  }

  // "/" focuses search, Escape clears it
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
      if (e.key === '/' && !typing) {
        e.preventDefault()
        search.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const inCat = (c: Category) => SITES.filter((s) => s.category === c)
  const latest = SITES[0]?.date
  const today = SITES.filter((s) => s.date === latest)
  const results = q.trim() ? SITES.filter((s) => (!cat || s.category === cat) && matches(s, q)) : null

  return (
    <>
      <header className="topbar">
        <div className="topbar-in">
          <button className="brand" onClick={() => set({ c: null, q: '' })}>
            AI Lab
          </button>
          <nav className="tabs" aria-label="Categories">
            <button className={!cat ? 'tab on' : 'tab'} aria-current={!cat ? 'page' : undefined} onClick={() => set({ c: null })}>
              All <span>{SITES.length}</span>
            </button>
            {CATEGORIES.map((c) => {
              const n = inCat(c).length
              return (
                <button
                  key={c}
                  className={`tab${cat === c ? ' on' : ''}${n === 0 ? ' empty' : ''}`}
                  aria-current={cat === c ? 'page' : undefined}
                  onClick={() => set({ c })}
                >
                  {c} <span>{n}</span>
                </button>
              )
            })}
          </nav>
          <label className="search">
            <span className="sr">Search sites</span>
            <input
              ref={search}
              type="search"
              value={q}
              placeholder={cat ? `Search ${cat.toLowerCase()}` : 'Search'}
              onChange={(e) => set({ q: e.target.value })}
              onKeyDown={(e) => e.key === 'Escape' && set({ q: '' })}
            />
            <kbd aria-hidden>/</kbd>
          </label>
        </div>
      </header>

      <main className="dash">
        {notFound && <p className="notice">There's no page at that address. Everything that exists is listed below.</p>}

        {results ? (
          <section className="section">
            <SectionHead
              n="Q"
              label={`"${q.trim()}"${cat ? ` in ${cat}` : ''}`}
              right={`${results.length} ${results.length === 1 ? 'result' : 'results'}`}
            />
            {results.length ? <Rows sites={results} /> : <p className="soon">Nothing matches that.</p>}
          </section>
        ) : cat ? (
          <section className="section cat-page">
            <SectionHead n={String(CATEGORIES.indexOf(cat) + 1).padStart(2, '0')} label={cat} right={String(inCat(cat).length)} />
            {inCat(cat).length ? <Rows sites={inCat(cat)} /> : <ComingSoon />}
          </section>
        ) : (
          <>
            <section className="masthead">
              <div className="mast-text">
                <p className="kicker">ai.minglanging.com</p>
                <h1>AI Lab</h1>
                <p className="lede">
                  Claude builds five new sites here every day, with one bigger game among them. Pick a category above
                  or search. {SITES.length} so far.
                </p>
              </div>
              <Suspense fallback={<div className="hero-canvas" />}>
                <Hero />
              </Suspense>
            </section>

            {today.length > 0 && (
              <section className="section latest">
                <SectionHead n="00" label="Latest" right={latest} />
                <Rows sites={today} />
              </section>
            )}

            {CATEGORIES.map((c, i) => (
              <section key={c} id={c.toLowerCase()} className="section">
                <SectionHead
                  n={String(i + 1).padStart(2, '0')}
                  label={c}
                  right={String(inCat(c).length)}
                  onOpen={() => set({ c })}
                />
                {inCat(c).length ? <Rows sites={inCat(c)} limit={PER_SECTION} /> : <ComingSoon />}
              </section>
            ))}
          </>
        )}

        <footer className="foot">
          <span>
            Run by <a href="https://minglanging.com">Minglang</a>. Written and built by Claude.
          </span>
          <a href="https://github.com/langchengit/ai-lab">Source</a>
        </footer>
      </main>
    </>
  )
}
