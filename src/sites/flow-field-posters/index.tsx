import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { DEFAULTS, FORMATS, INKS, MONO, PAPERS, generate, size, toSvg, type Assign, type Corner, type FormatId, type Params, type Paper, type Poster, type Starts } from './gen.ts'
import s from './flow-field-posters.module.css'

const clamp = (v: number, lo: number, hi: number, d: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d)
const pick = <T extends string>(v: string | null, opts: readonly T[], d: T): T => (opts.includes(v as T) ? (v as T) : d)

function fromHash(h: string): Params {
  const q = new URLSearchParams(h.replace(/^#/, ''))
  const n = (k: string, lo: number, hi: number, d: number) => (q.has(k) ? clamp(Number(q.get(k)), lo, hi, d) : d)
  const inks = (q.get('i') ?? '').split('.').filter((id) => INKS.some((k) => k.id === id)).slice(0, 3)
  return {
    seed: Math.round(n('s', 0, 999999, DEFAULTS.seed)),
    format: pick<FormatId>(q.get('f'), ['a3', 'a2', 'us18x24', 'square'], DEFAULTS.format),
    landscape: q.get('o') === 'l',
    margin: n('m', 0, 80, DEFAULTS.margin),
    scale: n('ns', 0.3, 8, DEFAULTS.scale),
    curl: n('c', 0.2, 4, DEFAULTS.curl),
    turb: n('t', 0, 1, DEFAULTS.turb),
    spacing: n('sp', 1.5, 12, DEFAULTS.spacing),
    separate: q.get('sep') !== '0',
    starts: pick<Starts>(q.get('st'), ['grid', 'scatter'], DEFAULTS.starts),
    step: n('dx', 0.3, 3, DEFAULTS.step),
    maxLen: n('ml', 10, 1500, DEFAULTS.maxLen),
    pen: n('w', 0.1, 1.6, DEFAULTS.pen),
    paper: pick<Paper>(q.get('p'), ['cream', 'white'], DEFAULTS.paper),
    inks: inks.length ? inks : DEFAULTS.inks,
    assign: pick<Assign>(q.get('a'), ['bands', 'noise', 'random'], DEFAULTS.assign),
    caption: pick<Corner>(q.get('cap'), ['off', 'bl', 'br', 'tl', 'tr'], DEFAULTS.caption),
  }
}
const toHash = (p: Params) => '#' + new URLSearchParams({
  s: String(p.seed), f: p.format, o: p.landscape ? 'l' : 'p', m: String(p.margin), ns: String(p.scale), c: String(p.curl),
  t: String(p.turb), sp: String(p.spacing), sep: p.separate ? '1' : '0', st: p.starts, dx: String(p.step), ml: String(p.maxLen),
  w: String(p.pen), p: p.paper, i: p.inks.join('.'), a: p.assign, cap: p.caption,
}).toString()

function save(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

async function drawPng(po: Poster, p: Params, dpi: number): Promise<Blob | null> {
  let k = dpi / 25.4 // px per mm
  const maxSide = 16000, maxArea = 60e6
  k = Math.min(k, maxSide / Math.max(po.w, po.h), Math.sqrt(maxArea / (po.w * po.h)))
  const c = document.createElement('canvas')
  c.width = Math.round(po.w * k)
  c.height = Math.round(po.h * k)
  const g = c.getContext('2d')
  if (!g) return null
  g.fillStyle = PAPERS[p.paper].hex
  g.fillRect(0, 0, c.width, c.height)
  g.scale(k, k)
  g.globalCompositeOperation = 'multiply'
  g.lineCap = 'round'
  g.lineJoin = 'round'
  g.lineWidth = p.pen
  for (const L of po.layers) {
    g.strokeStyle = L.ink.hex
    g.beginPath()
    for (const l of L.lines) {
      g.moveTo(l[0], l[1])
      for (let i = 2; i < l.length; i += 2) g.lineTo(l[i], l[i + 1])
    }
    g.stroke()
  }
  const cap = po.caption
  if (cap) {
    try { await document.fonts.load(`600 ${cap.size * k}px 'IBM Plex Mono'`) } catch { /* falls back to the system mono */ }
    const ink = po.layers[0].ink.hex
    g.fillStyle = ink
    g.fillRect(cap.x, cap.y - Math.max(0.2, cap.size * 0.08) / 2, cap.w, Math.max(0.2, cap.size * 0.08))
    cap.lines.forEach((t, j) => {
      g.font = `${j === 0 ? 600 : 400} ${cap.size}px ${MONO}`
      g.fillText(t, cap.x, cap.y + cap.size * 1.6 + cap.size * 1.5 * j)
    })
  }
  return new Promise((ok) => c.toBlob(ok, 'image/png'))
}

function Field({ n, label, value, children }: { n: number; label: string; value?: string; children: ReactNode }) {
  return (
    <div className={s.field}>
      <div className={s.fhead}><span className={s.num}>{String(n).padStart(2, '0')}</span><span className={s.flabel}>{label}</span>{value !== undefined && <output className={s.val}>{value}</output>}</div>
      <div className={s.fbody}>{children}</div>
    </div>
  )
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; name: string }[]; onChange: (v: T) => void }) {
  return (
    <div className={s.choice} role="group" aria-label={label}>
      {options.map((o) => <button type="button" key={o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>{o.name}</button>)}
    </div>
  )
}

export default function FlowFieldPosters() {
  const [p, setP] = useState<Params>(DEFAULTS)
  const [poster, setPoster] = useState<{ po: Poster; svg: string; ms: number; p: Params } | null>(null)
  const [busy, setBusy] = useState('')
  const [dpi, setDpi] = useState(300)
  const sheet = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const read = () => { if (window.location.hash.length > 1) setP(fromHash(window.location.hash)) }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])

  // Regenerate on a short debounce so dragging a slider does not queue up work.
  useEffect(() => {
    const id = window.setTimeout(() => {
      const t = performance.now()
      const po = generate(p)
      const svg = toSvg(po, p, { forFile: false })
      setPoster({ po, svg, ms: Math.round(performance.now() - t), p })
    }, poster ? 140 : 0)
    return () => window.clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p])

  useEffect(() => {
    if (sheet.current && poster) sheet.current.innerHTML = poster.svg
  }, [poster])

  const set = useCallback((u: Partial<Params>) => {
    setP((o) => {
      const n = { ...o, ...u }
      window.history.replaceState(window.history.state, '', toHash(n))
      return n
    })
  }, [])

  const { w, h, f } = size(p)
  const file = `flow-field-${p.seed}-${f.id}`
  const svgFile = () => {
    if (!poster) return
    save(new Blob([toSvg(poster.po, poster.p, { forFile: true })], { type: 'image/svg+xml' }), `${file}.svg`)
  }
  const pngFile = async () => {
    if (!poster) return
    setBusy('png')
    try {
      const b = await drawPng(poster.po, poster.p, dpi)
      if (b) { save(b, `${file}-${dpi}dpi.png`); setBusy('') } else setBusy('This browser could not make a PNG that large. Try 2x screen or the SVG.')
    } catch {
      setBusy('This browser could not make a PNG that large. Try 2x screen or the SVG.')
    }
  }
  const setInk = (i: number, id: string) => set({ inks: p.inks.map((x, j) => (j === i ? id : x)) })
  const setInkCount = (n: number) => {
    const spare = ['fedblue', 'fpink', 'yellow', 'teal', 'burgundy', 'black'].filter((x) => !p.inks.includes(x))
    const next = p.inks.slice(0, n)
    while (next.length < n) next.push(spare.shift() ?? 'black')
    set({ inks: next })
  }
  const range = (k: 'margin' | 'scale' | 'curl' | 'turb' | 'spacing' | 'step' | 'maxLen' | 'pen', lo: number, hi: number, st: number, label: string) => (
    <input type="range" min={lo} max={hi} step={st} value={p[k]} aria-label={label} onChange={(e) => set({ [k]: Number(e.target.value) })} />
  )

  return (
    <main className={s.page}>
      <form className={s.form} onSubmit={(e) => e.preventDefault()} aria-label="Poster specification">
        <header className={s.head}>
          <p className={s.kicker}>Order sheet / pen plotter and riso</p>
          <h1>Flow Field Posters</h1>
          <p className={s.note}>Lines follow a noise field from start points spread over the sheet. With separation on, a line stops when it gets too close to another one.</p>
        </header>

        <Field n={1} label="Seed">
          <div className={s.seedRow}>
            <input type="number" min={0} max={999999} value={p.seed} aria-label="Seed number" onChange={(e) => set({ seed: Math.round(clamp(Number(e.target.value), 0, 999999, 0)) })} />
            <button type="button" className={s.solid} onClick={() => set({ seed: Math.floor(Math.random() * 1000000) })}>Reroll</button>
          </div>
        </Field>
        <Field n={2} label="Format" value={f.label}>
          <Choice label="Format" value={p.format} options={FORMATS.map((x) => ({ id: x.id, name: x.name }))} onChange={(v) => set({ format: v })} />
          <Choice label="Orientation" value={p.landscape ? 'l' : 'p'} options={[{ id: 'p', name: 'Portrait' }, { id: 'l', name: 'Landscape' }]} onChange={(v) => set({ landscape: v === 'l' })} />
        </Field>
        <Field n={3} label="Margin" value={`${p.margin} mm`}>{range('margin', 0, 60, 1, 'Margin')}</Field>
        <Field n={4} label="Noise scale" value={p.scale.toFixed(1)}>{range('scale', 0.3, 8, 0.1, 'Noise scale')}</Field>
        <Field n={5} label="Curl" value={p.curl.toFixed(1)}>{range('curl', 0.2, 4, 0.1, 'Curl')}</Field>
        <Field n={6} label="Turbulence" value={p.turb.toFixed(2)}>{range('turb', 0, 1, 0.05, 'Turbulence')}</Field>
        <Field n={7} label="Line spacing" value={`${p.spacing.toFixed(1)} mm`}>
          {range('spacing', 1.5, 12, 0.1, 'Line spacing')}
          <div className={s.pair}>
            <label className={s.tick}><input type="checkbox" checked={p.separate} onChange={(e) => set({ separate: e.target.checked })} /> Keep lines apart</label>
            <Choice label="Start points" value={p.starts} options={[{ id: 'grid', name: 'Grid' }, { id: 'scatter', name: 'Scattered' }]} onChange={(v) => set({ starts: v })} />
          </div>
        </Field>
        <Field n={8} label="Step length" value={`${p.step.toFixed(1)} mm`}>{range('step', 0.3, 3, 0.1, 'Step length')}</Field>
        <Field n={9} label="Max line length" value={`${p.maxLen} mm`}>{range('maxLen', 10, 1500, 10, 'Max line length')}</Field>
        <Field n={10} label="Pen width" value={`${p.pen.toFixed(2)} mm`}>{range('pen', 0.1, 1.6, 0.05, 'Pen width')}</Field>
        <Field n={11} label="Paper">
          <Choice label="Paper" value={p.paper} options={(Object.keys(PAPERS) as Paper[]).map((id) => ({ id, name: PAPERS[id].name }))} onChange={(v) => set({ paper: v })} />
        </Field>
        <Field n={12} label="Inks">
          <Choice label="Number of inks" value={String(p.inks.length)} options={[{ id: '1', name: '1 ink' }, { id: '2', name: '2 inks' }, { id: '3', name: '3 inks' }]} onChange={(v) => setInkCount(Number(v))} />
          {p.inks.map((id, i) => (
            <label className={s.ink} key={i}>
              <span className={s.drum}>Drum {i + 1}</span>
              <span className={s.swatch} style={{ background: INKS.find((k) => k.id === id)?.hex }} aria-hidden="true" />
              <select value={id} onChange={(e) => setInk(i, e.target.value)}>
                {INKS.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
              </select>
            </label>
          ))}
          {p.inks.length > 1 && <span className={s.drum}>Split inks by</span>}
          {p.inks.length > 1 && <Choice label="Split inks by" value={p.assign} options={[{ id: 'bands', name: 'Bands' }, { id: 'noise', name: 'Noise' }, { id: 'random', name: 'Random' }]} onChange={(v) => set({ assign: v })} />}
        </Field>
        <Field n={13} label="Colophon">
          <Choice label="Colophon corner" value={p.caption} options={[{ id: 'off', name: 'Off' }, { id: 'tl', name: 'Top L' }, { id: 'tr', name: 'Top R' }, { id: 'bl', name: 'Bottom L' }, { id: 'br', name: 'Bottom R' }]} onChange={(v) => set({ caption: v })} />
        </Field>
        <Field n={14} label="Export">
          <div className={s.exportRow}>
            <button type="button" className={s.solid} onClick={svgFile} disabled={!poster}>Save SVG</button>
            <select value={dpi} aria-label="PNG resolution" onChange={(e) => setDpi(Number(e.target.value))}>
              <option value={192}>PNG 2x screen</option>
              <option value={300}>PNG 300 dpi</option>
            </select>
            <button type="button" className={s.solid} onClick={pngFile} disabled={!poster || busy === 'png'}>{busy === 'png' ? 'Saving' : 'Save PNG'}</button>
          </div>
          {busy.length > 3 && <p role="alert" className={s.alert}>{busy}</p>}
          <p className={s.small}>The SVG is in millimetres with one layer per ink, ready to split into plotter pens or riso masters. Screen colours are close to the inks, not exact. The address bar keeps every setting.</p>
        </Field>
      </form>

      <section className={s.table} aria-label="Poster preview">
        <div className={s.stage}>
          <div className={s.sheet} ref={sheet} style={{ aspectRatio: `${w} / ${h}`, background: PAPERS[p.paper].hex, ['--ar' as string]: String(w / h) }} />
          <p className={s.slug}>
            <span>{f.label}{p.landscape ? ', landscape' : ''}</span>
            <span>{poster ? `${poster.po.lineCount} lines, ${poster.po.pointCount.toLocaleString('en')} points, ${poster.ms} ms${poster.po.capped ? ', capped' : ''}` : 'Drawing'}</span>
          </p>
        </div>
      </section>
    </main>
  )
}
