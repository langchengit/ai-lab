import { useCallback, useEffect, useMemo, useState } from 'react'
import { draw, type Coast, type Options } from './chart.ts'
import s from './sea-chart.module.css'

const COASTS: { id: Coast; name: string; land: number }[] = [
  { id: 'isles', name: 'Islands', land: 27 },
  { id: 'mainland', name: 'Mainland', land: 42 },
  { id: 'fjords', name: 'Fjords', land: 48 },
  { id: 'atoll', name: 'Atolls', land: 7 },
]
const FIRST: Options = { seed: '1847', coast: 'isles', land: 27, soundings: true, names: true, rhumb: false, metres: false }
const FONTS = 'https://fonts.googleapis.com/css2?family=Libre+Caslon+Text:ital,wght@0,400;0,700;1,400&family=Libre+Franklin:ital,wght@0,400;1,400&display=swap'

function fromHash(h: string): Options {
  const p = new URLSearchParams(h.replace(/^#/, ''))
  const c = COASTS.find((x) => x.id === p.get('coast')) ?? COASTS[0]
  const land = Number(p.get('land'))
  return {
    seed: (p.get('n') ?? FIRST.seed).slice(0, 24), coast: c.id, land: land >= 3 && land <= 70 ? land : c.land,
    soundings: p.get('s') !== '0', names: p.get('names') !== '0', rhumb: p.get('r') === '1', metres: p.get('m') === '1',
  }
}
const toHash = (o: Options) => '#' + new URLSearchParams({
  n: o.seed, coast: o.coast, land: String(o.land), ...(o.soundings ? {} : { s: '0' }), ...(o.names ? {} : { names: '0' }), ...(o.rhumb ? { r: '1' } : {}), ...(o.metres ? { m: '1' } : {}),
}).toString()

/** Puts the two typefaces inside the file so it looks the same everywhere. If they cannot be fetched, the file falls back to Georgia and Arial. */
async function withFonts(svg: string): Promise<string> {
  try {
    const css = await (await fetch(FONTS)).text()
    const blocks = css.split('/*').filter((b) => b.trim().startsWith('latin */')).map((b) => b.slice(b.indexOf('@')))
    const done = await Promise.all(blocks.map(async (b) => {
      const url = b.match(/url\(([^)]+)\)/)?.[1]
      if (!url) return ''
      const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer())
      let bin = ''
      for (const x of bytes) bin += String.fromCharCode(x)
      return b.replace(url, `data:font/woff2;base64,${btoa(bin)}`)
    }))
    return svg.replace('<rect', `<style>${done.join('')}</style><rect`)
  } catch {
    return svg
  }
}
function save(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

export default function SeaChart() {
  const [o, setO] = useState<Options>(FIRST)
  const [busy, setBusy] = useState('')
  const [zoom, setZoom] = useState(false)
  const chart = useMemo(() => draw(o), [o])

  useEffect(() => {
    const read = () => { if (window.location.hash.length > 1) setO(fromHash(window.location.hash)) }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])

  const set = useCallback((p: Partial<Options>) => {
    const n = { ...o, ...p }
    setO(n)
    window.history.replaceState(window.history.state, '', toHash(n))
  }, [o])

  const file = chart.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  const svgFile = async () => {
    setBusy('svg')
    save(new Blob([await withFonts(chart.svg)], { type: 'image/svg+xml' }), `${file}.svg`)
    setBusy('')
  }
  const pngFile = async () => {
    setBusy('png')
    const url = URL.createObjectURL(new Blob([(await withFonts(chart.svg)).replace('<svg ', `<svg width="${chart.w * 3}" height="${chart.h * 3}" `)], { type: 'image/svg+xml' }))
    const img = new Image()
    img.src = url
    try {
      await img.decode()
      const c = document.createElement('canvas')
      c.width = chart.w * 3
      c.height = chart.h * 3
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height)
      const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
      if (b) save(b, `${file}.png`)
      setBusy('')
    } catch {
      setBusy('This browser could not make the PNG. Try the SVG.')
    }
    URL.revokeObjectURL(url)
  }
  const tick = (id: 'soundings' | 'names' | 'rhumb' | 'metres', label: string) => (
    <label className={s.tick}><input type="checkbox" checked={o[id]} onChange={(e) => set({ [id]: e.target.checked })} /> {label}</label>
  )

  return (
    <main className={s.page}>
      <header className={s.bar}>
        <h1>Sea Chart</h1>
        <div className={s.group} role="group" aria-label="Coast">
          {COASTS.map((c) => <button type="button" key={c.id} aria-pressed={o.coast === c.id} onClick={() => set({ coast: c.id, land: c.land })}>{c.name}</button>)}
        </div>
        <label className={s.range}><span>Land {o.land}%</span><input type="range" min={3} max={70} value={o.land} onChange={(e) => set({ land: Number(e.target.value) })} /></label>
        <div className={s.ticks}>{tick('soundings', 'Depths')}{tick('names', 'Names')}{tick('rhumb', 'Compass lines')}{tick('metres', 'Metric')}</div>
        <label className={s.seed}><span>Chart no.</span><input value={o.seed} maxLength={24} onChange={(e) => set({ seed: e.target.value })} /></label>
        <button type="button" className={s.new} onClick={() => set({ seed: String(1000 + Math.floor(Math.random() * 9000)) })}>New chart</button>
      </header>
      <div className={s.table} data-zoom={zoom ? '1' : '0'}>
        <div className={s.sheet} dangerouslySetInnerHTML={{ __html: chart.svg }} />
      </div>
      <footer className={s.foot}>
        <p>{chart.title}. Every coast, depth and name is made up from the chart number, so the same number always draws the same sea. The address bar holds a link to this one.</p>
        <div>
          <button type="button" onClick={() => setZoom(!zoom)} aria-pressed={zoom}>{zoom ? 'Fit to screen' : 'Full size'}</button>
          <button type="button" onClick={svgFile} disabled={busy === 'svg'}>Save SVG</button>
          <button type="button" onClick={pngFile} disabled={busy === 'png'}>{busy === 'png' ? 'Saving' : 'Save PNG'}</button>
        </div>
        {busy.length > 3 && <p role="alert">{busy}</p>}
      </footer>
    </main>
  )
}
