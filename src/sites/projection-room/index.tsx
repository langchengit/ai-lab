import { useEffect, useRef, useState } from 'react'
import { PROJECTIONS, byId, distortion, toFrame, D, type ProjId } from './projections.ts'
import { createScene, type Hit, type Scene } from './scene.ts'
import s from './projection-room.module.css'

const SNYDER = 'https://pubs.usgs.gov/publication/pp1395'

const wrapDeg = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180
const fmt = (x: number, d = 2) => x.toFixed(d)
const deg = (r: number, pos: string, neg: string) => `${Math.abs(r / D).toFixed(1)}° ${r >= 0 ? pos : neg}`
const pct = (x: number) => { const v = Math.round((x - 1) * 100); return v === 0 ? '0%' : `${v > 0 ? '+' : ''}${v}%` }

export default function ProjectionRoom() {
  const [projId, setProjId] = useState<ProjId>('mercator')
  const [t, setT] = useState(1)
  const [lon0, setLon0] = useState(0)
  const [lat0, setLat0] = useState(0)
  const [tissot, setTissot] = useState(true)
  const [hit, setHit] = useState<Hit | null>(null)
  const [failed, setFailed] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const scene = useRef<Scene | null>(null)
  const anim = useRef(false)
  const proj = byId(projId)

  useEffect(() => {
    if (!host.current) return
    let made: Scene | null = null
    try {
      made = createScene(
        host.current,
        (h) => setHit(h),
        (dl, dp) => {
          setLon0((x) => wrapDeg(x + dl))
          setLat0((x) => Math.max(-90, Math.min(90, x + dp)))
        },
      )
    } catch {
      setFailed(true)
    }
    scene.current = made
    return () => { made?.dispose(); scene.current = null }
  }, [])

  useEffect(() => {
    const animate = anim.current
    anim.current = false
    scene.current?.set({ proj, t, lon0: Math.round(lon0), lat0: Math.round(lat0), tissot }, animate)
  }, [proj, t, lon0, lat0, tissot])

  const choose = (id: ProjId) => { anim.current = true; setProjId(id) }
  const goTo = (v: number) => { anim.current = true; setT(v) }
  const resetCentre = () => { anim.current = true; setLon0(0); setLat0(0) }

  const effLat0 = proj.oblique ? Math.round(lat0) : 0
  let read = null
  if (hit) {
    const [l, p] = toFrame(hit.lon, hit.lat, Math.round(lon0) * D, effLat0 * D)
    read = { d: distortion(proj, l, p), lon: hit.lon, lat: hit.lat }
  }

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Map projections, a working sheet</p>
        <h1>Projection Room</h1>
        <p className={s.lede}>
          Ten ways to flatten a sphere. Pick one, unroll the globe into it, and watch the red circles: each is the same size on the globe, so how a map
          stretches them shows what it gets wrong.
        </p>
      </header>

      <div className={s.layout}>
        <section className={s.plateCol} aria-label="Globe and map">
          <div className={s.plate}>
            <div ref={host} className={s.canvas} />
            {failed && <p className={s.fail}>This page needs WebGL to draw the globe. The facts and tables below still work.</p>}
            <p className={s.plateTag} aria-hidden="true">
              <span>Fig. {PROJECTIONS.indexOf(proj) + 1}</span> {proj.name}
            </p>
            <p className={s.plateNote}>Drag to move the centre. Point at the map to measure it.</p>
          </div>

          <div className={s.controls}>
            <div className={s.seg} role="group" aria-label="View">
              <button type="button" aria-pressed={t === 0} onClick={() => goTo(0)}>Globe</button>
              <button type="button" aria-pressed={t === 1} onClick={() => goTo(1)}>Map</button>
            </div>
            <label className={s.range}>
              <span>Unroll <b>{Math.round(t * 100)}%</b></span>
              <input type="range" min={0} max={100} value={Math.round(t * 100)} onChange={(e) => setT(Number(e.target.value) / 100)} />
            </label>
            <label className={s.range}>
              <span>Centre longitude <b>{Math.round(lon0)}&deg;</b></span>
              <input type="range" min={-180} max={180} value={Math.round(lon0)} onChange={(e) => setLon0(Number(e.target.value))} />
            </label>
            <label className={s.range}>
              <span>Centre latitude <b>{proj.oblique ? `${Math.round(lat0)}°` : 'azimuthal only'}</b></span>
              <input type="range" min={-90} max={90} value={Math.round(lat0)} disabled={!proj.oblique} onChange={(e) => setLat0(Number(e.target.value))} />
            </label>
            <div className={s.row}>
              <label className={s.check}>
                <input type="checkbox" checked={tissot} onChange={(e) => setTissot(e.target.checked)} /> Tissot circles
              </label>
              <button type="button" className={s.plain} onClick={resetCentre}>Reset centre</button>
            </div>
          </div>
          <section className={s.readout} aria-labelledby="pr-read">
            <h2 id="pr-read" className={s.label}>At the pointer</h2>
            {!read && <p className={s.empty}>Point at the globe or map to read the distortion of this projection there.</p>}
            {read && !read.d && <p className={s.empty}>{deg(read.lat, 'N', 'S')}, {deg(read.lon, 'E', 'W')}. Outside this map, or at a point where the scale is undefined.</p>}
            {read && read.d && (
              <div className={s.readGrid}>
                <Ellipse J={read.d.J} a={read.d.a} />
                <table>
                  <tbody>
                    <tr><th scope="row">Position</th><td>{deg(read.lat, 'N', 'S')}<br />{deg(read.lon, 'E', 'W')}</td></tr>
                    <tr><th scope="row">Largest scale</th><td>{fmt(read.d.a)}&times;</td></tr>
                    <tr><th scope="row">Smallest scale</th><td>{fmt(read.d.b)}&times;</td></tr>
                    <tr><th scope="row">Area</th><td>{fmt(read.d.area)}&times; <span className={s.dim}>{pct(read.d.area)}</span></td></tr>
                    <tr><th scope="row">Largest angle error</th><td>{fmt(read.d.omega / D, 1)}&deg;</td></tr>
                  </tbody>
                </table>
              </div>
            )}
            {t < 1 && read && <p className={s.dim}>Values are for the finished map, not the half-unrolled shape.</p>}
          </section>
        </section>

        <aside className={s.side}>
          <section aria-labelledby="pr-list">
            <h2 id="pr-list" className={s.label}>Projections</h2>
            <ol className={s.list}>
              {PROJECTIONS.map((p, i) => (
                <li key={p.id}>
                  <button type="button" aria-pressed={p.id === projId} onClick={() => choose(p.id)}>
                    <span className={s.no}>{i + 1}</span>
                    <span className={s.nm}>{p.name}</span>
                    <span className={s.pr}>{p.property}</span>
                  </button>
                </li>
              ))}
            </ol>
          </section>

          <section className={s.card} aria-labelledby="pr-card">
            <h2 id="pr-card">{proj.name}</h2>
            <p className={s.fam}>{proj.family} &middot; {proj.property}</p>
            <dl>
              <dt>Preserves</dt><dd>{proj.facts.preserves}</dd>
              {proj.facts.origin && <><dt>Introduced</dt><dd>{proj.facts.origin}</dd></>}
              <dt>Used for</dt><dd>{proj.facts.use}</dd>
              <dt>Note</dt><dd>{proj.facts.note}</dd>
            </dl>
          </section>

        </aside>
      </div>

      <section className={s.notes}>
        <div>
          <h2 className={s.label}>Reading the red circles</h2>
          <p>
            Each red disc is a circle 10&deg; of arc across on the globe, about 1,110 km. These are Tissot&apos;s indicatrices, named after the French
            mathematician Nicolas Auguste Tissot. A conformal map keeps them round but changes their size. An equal-area map keeps their area but
            squashes them. A compromise map lets both drift a little.
          </p>
          <p>
            The readout measures the same thing exactly at one point: the largest and smallest scale (1 means true scale), their product, which is the
            area scale, and the most any angle there is bent. A map of the whole sphere cannot keep every value at 1 everywhere.
          </p>
        </div>
        <div className={s.tableWrap}>
          <h2 className={s.label}>Compared at one point</h2>
          <table className={s.compare}>
            <caption>Distortion 60&deg; east and 45&deg; north of each map&apos;s centre, computed on this page</caption>
            <thead>
              <tr><th scope="col">Projection</th><th scope="col">Kind</th><th scope="col">Area</th><th scope="col">Angle error</th></tr>
            </thead>
            <tbody>
              {PROJECTIONS.map((p) => {
                const d = distortion(p, 60 * D, 45 * D)
                return (
                  <tr key={p.id} className={p.id === projId ? s.on : undefined}>
                    <th scope="row">{p.name}</th>
                    <td>{p.property}</td>
                    <td>{d ? `${fmt(d.area)}×` : 'n/a'}</td>
                    <td>{d ? `${fmt(d.omega / D, 1)}°` : 'n/a'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <footer className={s.foot}>
        Formulas from John P. Snyder, <a href={SNYDER} target="_blank" rel="noreferrer"><i>Map Projections: A Working Manual</i></a>, USGS Professional
        Paper 1395 (1987), including the Robinson table. Sphere only, no ellipsoid. The globe has no coastlines; the graticule and the circles are
        enough to show the distortion.
      </footer>
    </main>
  )
}

function Ellipse({ J, a }: { J: [number, number, number, number]; a: number }) {
  const R = 22
  const k = a > 2.4 ? 2.4 / a : 1
  const pts: string[] = []
  for (let i = 0; i < 64; i++) {
    const th = (2 * Math.PI * i) / 64
    const x = (J[0] * Math.cos(th) + J[1] * Math.sin(th)) * R * k
    const y = -(J[2] * Math.cos(th) + J[3] * Math.sin(th)) * R * k
    pts.push(`${x.toFixed(2)},${y.toFixed(2)}`)
  }
  return (
    <figure className={s.ell}>
      <svg viewBox="-66 -66 132 132" role="img" aria-label="Tissot ellipse at the pointer">
        <circle cx={0} cy={0} r={R * k} className={s.ref} />
        <polygon points={pts.join(' ')} className={s.ellFill} />
      </svg>
      <figcaption>{k < 1 ? `Drawn at ${Math.round(k * 100)}% size. ` : ''}Dashed: the circle on the globe.</figcaption>
    </figure>
  )
}
