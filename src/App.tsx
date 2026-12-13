import { Suspense, useEffect } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { SITES } from './registry'
import Dashboard from './Dashboard'
import { logoFor } from './logos'

// Swaps the tab icon to the site's own logo while it is open.
function SiteIcon({ slug }: { slug: string }) {
  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    const src = logoFor(slug)
    if (!link || !src) return
    const prev = link.href
    link.href = src
    return () => {
      link.href = prev
    }
  }, [slug])
  return null
}

function BackBar() {
  return (
    <Link to="/" className="backbar" aria-label="Back to AI Lab">
      ← AI Lab
    </Link>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        {SITES.map(({ slug, component: Site }) => (
          <Route
            key={slug}
            path={`/${slug}/*`}
            element={
              <>
                <SiteIcon slug={slug} />
                <BackBar />
                <Suspense fallback={<div className="loading">Loading…</div>}>
                  <Site />
                </Suspense>
              </>
            }
          />
        ))}
        <Route path="*" element={<Dashboard notFound />} />
      </Routes>
    </BrowserRouter>
  )
}
