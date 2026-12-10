import { Suspense } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { SITES } from './registry'
import Dashboard from './Dashboard'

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
