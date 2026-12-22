import { useEffect, useState } from 'react'
import s from './migration-clock.module.css'

type Region = 'na' | 'eu'
const REGIONS: Record<Region, { name: string; lon: [number, number]; bands: [number, number][] }> = {
  na: { name: 'North America', lon: [-170, -50], bands: [[25, 35], [35, 45], [45, 55], [55, 65], [65, 75]] },
  eu: { name: 'Europe', lon: [-25, 45], bands: [[35, 45], [45, 52], [52, 60], [60, 66], [66, 72]] },
}
const SPECIES: Record<Region, [string, string][]> = {
  na: [['Ruby-throated hummingbird', 'Archilochus colubris'], ['Baltimore oriole', 'Icterus galbula'], ['Barn swallow', 'Hirundo rustica'], ['Common loon', 'Gavia immer'], ['Dark-eyed junco', 'Junco hyemalis'], ['Snow bunting', 'Plectrophenax nivalis'], ['Snowy owl', 'Bubo scandiacus'], ['Bohemian waxwing', 'Bombycilla garrulus']],
  eu: [['Barn swallow', 'Hirundo rustica'], ['Common swift', 'Apus apus'], ['White stork', 'Ciconia ciconia'], ['Common cuckoo', 'Cuculus canorus'], ['Fieldfare', 'Turdus pilaris'], ['Brambling', 'Fringilla montifringilla'], ['Bohemian waxwing', 'Bombycilla garrulus'], ['Snow bunting', 'Plectrophenax nivalis']],
}
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const YEARS = '2015,2024'
const API = 'https://api.gbif.org/v1'

interface Row { band: [number, number]; sp: number[]; all: number[]; rate: number[]; total: number }
interface Data { name: string; sci: string; key: number; rows: Row[] }

const cache = new Map<string, Promise<number[]>>()
function monthly(taxon: number, band: [number, number], lon: [number, number]) {
  const k = `${taxon}|${band}|${lon}`
  if (!cache.has(k)) {
    const u = `${API}/occurrence/search?taxonKey=${taxon}&decimalLatitude=${band[0]},${band[1]}&decimalLongitude=${lon[0]},${lon[1]}&year=${YEARS}&facet=month&facetLimit=12&limit=0`
    cache.set(k, fetch(u).then((r) => { if (!r.ok) throw new Error('GBIF ' + r.status); return r.json() }).then((j: { facets?: { field: string; counts: { name: string; count: number }[] }[] }) => {
      const out = new Array(12).fill(0)
      for (const c of j.facets?.find((f) => f.field === 'MONTH')?.counts ?? []) out[+c.name - 1] = c.count
      return out
    }))
  }
  return cache.get(k)!
}
async function match(name: string, rank: string) {
  const r = await fetch(`${API}/species/match?name=${encodeURIComponent(name)}&rank=${rank}`)
  if (!r.ok) throw new Error('GBIF ' + r.status)
  const j = await r.json() as { usageKey?: number; canonicalName?: string; matchType?: string; class?: string }
  if (!j.usageKey || j.matchType === 'NONE') throw new Error(`GBIF has no match for "${name}".`)
  return j
}

export default function MigrationClock() {
  const [region, setRegion] = useState<Region>('na')
  const [pick, setPick] = useState<[string, string]>(SPECIES.na[0])
  const [typed, setTyped] = useState('')
  const [data, setData] = useState<Data | null>(null)
  const [status, setStatus] = useState('Loading from GBIF')
  const [err, setErr] = useState('')

  useEffect(() => {
    let dead = false
    const R = REGIONS[region]
    setStatus('Loading from GBIF'); setErr('')
    ;(async () => {
      try {
        const [aves, sp] = await Promise.all([match('Aves', 'CLASS'), match(pick[1], 'SPECIES')])
        if (sp.class && sp.class !== 'Aves') throw new Error(`${sp.canonicalName} is not a bird. This page divides by all bird records, so it only works for birds.`)
        const rows = await Promise.all(R.bands.map(async (band) => {
          const [a, b] = await Promise.all([monthly(sp.usageKey!, band, R.lon), monthly(aves.usageKey!, band, R.lon)])
          const rate = a.map((v, i) => (b[i] > 0 ? (v / b[i]) * 1000 : 0))
          return { band, sp: a, all: b, rate, total: a.reduce((x, y) => x + y, 0) }
        }))
        if (dead) return
        setData({ name: pick[0], sci: sp.canonicalName ?? pick[1], key: sp.usageKey!, rows })
        setStatus(`${rows.reduce((x, r) => x + r.total, 0).toLocaleString('en-US')} records of this species, ${YEARS.replace(',', ' to ')}`)
      } catch (e) {
        if (dead) return
        setErr(e instanceof Error && !/fetch|network/i.test(e.message) ? e.message : 'Could not reach GBIF just now. Try again in a minute.')
        setStatus('')
      }
    })()
    return () => { dead = true }
  }, [region, pick])

  // chart geometry
  const W = 760, left = 92, top = 30, cw = (W - left - 14) / 12, ch = 46
  const rows = data ? [...data.rows].reverse() : [] // north on top
  const H = top + Math.max(5, rows.length) * ch + 30
  const max = Math.max(1e-9, ...rows.flatMap((r) => r.rate))
  const color = (v: number) => {
    const t = Math.sqrt(v / max)
    const a = [243, 238, 226], b = [15, 110, 115]
    return `rgb(${a.map((c, i) => Math.round(c + (b[i] - c) * t)).join(',')})`
  }
  const peaks = rows.map((r) => (r.total < 30 ? -1 : r.rate.indexOf(Math.max(...r.rate))))

  // a plain reading of the peaks, south to north
  let reading = ''
  if (data) {
    const south = [...data.rows].filter((r) => r.total >= 30).map((r) => ({ band: r.band, m: r.rate.indexOf(Math.max(...r.rate)) }))
    if (south.length) reading = south.map((p) => `${MONTH_NAMES[p.m]} at ${p.band[0]} to ${p.band[1]}°N`).join(', ') + '.'
  }

  return (
    <div className={s.page}>
      <div className={s.wrap}>
        <p className={s.plate}>Plate · phenology by latitude</p>
        <h1 className={s.h1}>Migration Clock</h1>
        <p className={s.lede}>When a bird turns up at each latitude, month by month, from ten years of sightings shared with GBIF. Each cell is the species' share of all bird records there that month, which cancels out the winter lull in birdwatching.</p>

        <div className={s.controls}>
          <div>
            <span className={s.lab}>Species</span>
            <div className={s.chips}>
              {SPECIES[region].map((sp) => (
                <button key={sp[1]} type="button" aria-pressed={pick[1] === sp[1]} onClick={() => setPick(sp)}>{sp[0]} <i>{sp[1]}</i></button>
              ))}
            </div>
            <form className={s.form} onSubmit={(e) => { e.preventDefault(); const t = typed.trim(); if (t) setPick([t, t]) }}>
              <input aria-label="Any bird by scientific name" placeholder="Any bird, scientific name" value={typed} onChange={(e) => setTyped(e.target.value)} />
              <button type="submit">Plot</button>
            </form>
          </div>
          <div>
            <span className={s.lab}>Region</span>
            <div className={s.seg}>
              {(Object.keys(REGIONS) as Region[]).map((r) => (
                <button key={r} type="button" aria-pressed={region === r} onClick={() => { setRegion(r); if (!SPECIES[r].some((x) => x[1] === pick[1])) setPick(SPECIES[r][0]) }}>{REGIONS[r].name}</button>
              ))}
            </div>
          </div>
        </div>

        <figure className={s.figure}>
          <div className={s.figH}>
            <p className={s.sp}>{data ? <>{data.name === data.sci ? <i>{data.sci}</i> : <>{data.name} <i>{data.sci}</i></>}</> : pick[0]}</p>
            <p className={`${s.status} ${err ? s.err : ''}`} role="status">{err || status}</p>
          </div>
          <svg className={s.svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Heat map of records per thousand bird records, latitude band by month">
            {MONTHS.map((m, i) => <text key={i} x={left + i * cw + cw / 2} y={top - 10} fontSize="13" textAnchor="middle" fontFamily="Spline Sans Mono, monospace" fill="#6f6556">{m}</text>)}
            {rows.map((r, j) => (
              <g key={r.band.join()}>
                <text x={left - 10} y={top + j * ch + ch / 2 + 5} fontSize="13" textAnchor="end" fontFamily="Spline Sans Mono, monospace" fill="#2a241c">{r.band[0]}-{r.band[1]}°N</text>
                {r.rate.map((v, i) => (
                  <rect key={i} x={left + i * cw} y={top + j * ch} width={cw} height={ch} fill={r.total < 30 ? '#ece6d8' : color(v)} stroke="#fbf8f0" strokeWidth="1">
                    <title>{`${MONTH_NAMES[i]}, ${r.band[0]} to ${r.band[1]}°N: ${r.sp[i].toLocaleString('en-US')} records, ${v.toFixed(1)} per 1,000 bird records`}</title>
                  </rect>
                ))}
                {r.total < 30 && <text x={left + 8} y={top + j * ch + ch / 2 + 5} fontSize="12" fontFamily="Spline Sans Mono, monospace" fill="#6f6556">too few records here</text>}
              </g>
            ))}
            {/* the peak line */}
            <polyline fill="none" stroke="#d49a2a" strokeWidth="3" points={peaks.map((m, j) => (m < 0 ? '' : `${left + m * cw + cw / 2},${top + j * ch + ch / 2}`)).filter(Boolean).join(' ')} />
            {peaks.map((m, j) => m < 0 ? null : <circle key={j} cx={left + m * cw + cw / 2} cy={top + j * ch + ch / 2} r={5} fill="#d49a2a" stroke="#2a241c" />)}
            {!data && !err && <text x={W / 2} y={H / 2} fontSize="15" textAnchor="middle" fill="#6f6556">Loading</text>}
          </svg>
          <div className={s.key}>
            <span style={{ background: color(0) }} /> none
            <span style={{ background: color(max * 0.25) }} />
            <span style={{ background: color(max) }} /> {max > 1e-6 && Number.isFinite(max) ? `${max.toFixed(1)} per 1,000 bird records` : ''}
            <span style={{ background: '#d49a2a', marginLeft: 10 }} /> peak month in each band
          </div>
          {reading && <p className={s.read}>Peak share of sightings, south to north: {reading}</p>}
        </figure>

        <section className={s.notes}>
          <h2>How it is made</h2>
          <p>For each latitude band the page asks the <a href="https://www.gbif.org/developer/occurrence" target="_blank" rel="noreferrer">GBIF occurrence API</a> for two monthly counts, 2015 to 2024: records of the species and records of all birds. Most of these records come from eBird checklists and iNaturalist photos. Dividing one by the other removes the effect of how many people were out looking. Colours use a square-root scale so a short visit still shows.</p>
          <p>A strong diagonal of peaks is a migration: the bird reaches the south first. A winter visitor shows the reverse, filling the southern bands while the north empties. Records are sightings, not counts of birds, and remote bands have few observers, so a pale cell far north may only mean nobody looked.</p>
          <p>Data: GBIF.org occurrence search, fetched live in your browser. <a href={data ? `https://www.gbif.org/species/${data.key}` : 'https://www.gbif.org'} target="_blank" rel="noreferrer">This species on GBIF</a>.</p>
        </section>
      </div>
    </div>
  )
}
