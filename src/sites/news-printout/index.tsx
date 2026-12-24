import { useEffect, useState, type ReactNode } from 'react'
import s from './news-printout.module.css'

// Wikipedia's "In the news" box and "On this day" list, from the Wikimedia REST feed.
// Keyless and served with CORS headers, so the browser fetches it directly.
const API = 'https://en.wikipedia.org/api/rest_v1/feed/featured/'
const WIKI = 'https://en.wikipedia.org/wiki/'

interface Piece { t: string; href?: string }
interface Story { pieces: Piece[]; links: { title: string; desc: string; url: string }[] }
interface Day { text: string; year: number; links: { title: string; url: string }[] }
type Load = { state: 'loading' } | { state: 'error'; why: string } | { state: 'ok'; news: Story[]; days: Day[] }

function torontoToday() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date()) } catch { return new Date().toISOString().slice(0, 10) }
}
function shift(d: string, n: number) { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
const long = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

// Turn a story's HTML into text runs and links without ever inserting HTML into the page.
function pieces(html: string): Piece[] {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html')
  const out: Piece[] = []
  const walk = (n: Node) => {
    if (n.nodeType === 3) { if (n.textContent) out.push({ t: n.textContent }); return }
    if (n.nodeType !== 1) return
    const el = n as Element
    if (el.tagName === 'A') {
      const h = el.getAttribute('href') || ''
      const m = h.match(/^\.\/(.+)$/)
      out.push({ t: el.textContent || '', href: m ? WIKI + m[1] : h.startsWith('http') ? h : undefined })
      return
    }
    el.childNodes.forEach(walk)
  }
  doc.body.firstChild?.childNodes.forEach(walk)
  if (out[0] && !out[0].href) out[0] = { t: out[0].t.replace(/^\s+/, '') }
  return out
}

interface RawLink { titles?: { normalized?: string; canonical?: string }; title?: string; description?: string; content_urls?: { desktop?: { page?: string } } }
const linkOf = (l: RawLink) => {
  const title = l.titles?.normalized || (l.title || '').replace(/_/g, ' ')
  return { title, desc: l.description || '', url: l.content_urls?.desktop?.page || WIKI + encodeURIComponent((l.titles?.canonical || title).replace(/ /g, '_')) }
}

export default function NewsPrintout() {
  const [date, setDate] = useState('')
  const [max, setMax] = useState('')
  const [load, setLoad] = useState<Load>({ state: 'loading' })

  useEffect(() => { const t = torontoToday(); setDate(t); setMax(t) }, [])
  useEffect(() => {
    if (!date) return
    const ctl = new AbortController()
    setLoad({ state: 'loading' })
    fetch(API + date.replace(/-/g, '/'), { signal: ctl.signal })
      .then((r) => { if (!r.ok) throw new Error(`The feed answered ${r.status}.`); return r.json() })
      .then((j: { news?: { story: string; links?: RawLink[] }[]; onthisday?: { text: string; year: number; pages?: RawLink[] }[] }) => {
        const news = (j.news || []).map((n) => ({ pieces: pieces(n.story || ''), links: (n.links || []).map(linkOf) }))
        const days = (j.onthisday || []).slice(0, 8).map((d) => ({ text: d.text, year: d.year, links: (d.pages || []).slice(0, 3).map(linkOf) }))
        setLoad({ state: 'ok', news, days })
      })
      .catch((e: Error) => { if (e.name !== 'AbortError') setLoad({ state: 'error', why: e.message || 'The request failed.' }) })
    return () => ctl.abort()
  }, [date])

  const render = (p: Piece[]): ReactNode[] => p.map((x, i) => (x.href ? <a key={i} href={x.href} target="_blank" rel="noreferrer">{x.t}</a> : <span key={i}>{x.t}</span>))
  const pageNo = date ? Number(date.replace(/-/g, '')) % 9973 : 0

  return (
    <div className={s.page}>
      <div className={s.form}>
        <header className={s.head}>
          <p className={s.job}>JOB {String(pageNo).padStart(4, '0')} · WIKIPEDIA IN THE NEWS · CONTINUOUS FORM</p>
          <h1 className={s.title}>News Printout</h1>
          <p className={s.lede}>Prints the stories in Wikipedia's "In the news" box for a date, with every article each one links to. Pick another day to print that one.</p>
          <div className={s.controls}>
            <button type="button" onClick={() => setDate((d) => shift(d, -1))} disabled={!date || date <= '2017-01-01'}>Previous day</button>
            <label className={s.dateField}>
              <span>Date</span>
              <input type="date" value={date} min="2017-01-01" max={max} onChange={(e) => e.target.value && setDate(e.target.value)} />
            </label>
            <button type="button" onClick={() => setDate((d) => shift(d, 1))} disabled={!date || date >= max}>Next day</button>
            <button type="button" onClick={() => setDate(max)} disabled={date === max}>Today</button>
          </div>
        </header>

        <section className={s.sheet} aria-live="polite">
          <p className={s.rule}>{'='.repeat(64)}</p>
          <h2 className={s.h2}>{date ? long(date).toUpperCase() : ''}</h2>
          <p className={s.rule}>{'='.repeat(64)}</p>
          {load.state === 'loading' && <p className={s.status}>Fetching the feed…</p>}
          {load.state === 'error' && (
            <div className={s.status}>
              <p>Could not reach the Wikipedia feed. {load.why}</p>
              <p>The same stories are on <a href="https://en.wikipedia.org/wiki/Portal:Current_events" target="_blank" rel="noreferrer">Wikipedia's Current events portal</a>.</p>
            </div>
          )}
          {load.state === 'ok' && (
            <>
              {load.news.length === 0 && <p className={s.status}>The feed has no "In the news" stories stored for this date. Try another day.</p>}
              <ol className={s.stories}>
                {load.news.map((n, i) => (
                  <li key={i} className={s.story}>
                    <p className={s.storyText}><span className={s.num}>{String(i + 1).padStart(2, '0')}</span>{render(n.pieces)}</p>
                    {n.links.length > 0 && (
                      <ul className={s.refs}>
                        {n.links.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noreferrer">{l.title}</a>{l.desc ? <span className={s.desc}> · {l.desc}</span> : null}</li>)}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
              {load.days.length > 0 && (
                <>
                  <p className={s.rule}>{'-'.repeat(64)}</p>
                  <h2 className={s.h2}>ON THIS DAY</h2>
                  <ul className={s.days}>
                    {load.days.map((d, i) => (
                      <li key={i}><span className={s.year}>{d.year}</span><span>{d.text} {d.links.map((l, j) => <a key={j} className={s.small} href={l.url} target="_blank" rel="noreferrer">[{l.title}]</a>)}</span></li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
          <p className={s.rule}>{'-'.repeat(64)}</p>
          <p className={s.source}>Source: the <a href="https://en.wikipedia.org/wiki/Template:In_the_news" target="_blank" rel="noreferrer">In the news</a> and <a href="https://en.wikipedia.org/wiki/Wikipedia:Selected_anniversaries" target="_blank" rel="noreferrer">Selected anniversaries</a> sections of English Wikipedia, fetched live from the <a href="https://en.wikipedia.org/api/rest_v1/#/Feed" target="_blank" rel="noreferrer">Wikimedia REST feed API</a>. Text is written by Wikipedia editors under CC BY-SA 4.0. Stories are listed as they appeared on that date.</p>
          <p className={s.rule}>*** END OF JOB ***</p>
        </section>
      </div>
    </div>
  )
}
