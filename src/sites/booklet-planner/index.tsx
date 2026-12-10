import { useMemo, useState } from 'react'
import { creep, order, plan, type Side } from './impose.ts'
import s from './booklet-planner.module.css'

const PAPER = [
  { id: 'letter', name: 'Letter', w: 279.4, h: 215.9 },
  { id: 'legal', name: 'Legal', w: 355.6, h: 215.9 },
  { id: 'tabloid', name: 'Tabloid', w: 431.8, h: 279.4 },
  { id: 'a4', name: 'A4', w: 297, h: 210 },
  { id: 'a3', name: 'A3', w: 420, h: 297 },
]
const STOCK = [
  { id: 'copy', name: 'Copy paper, 0.10 mm', t: 0.1 },
  { id: 'text', name: 'Heavy text, 0.13 mm', t: 0.13 },
  { id: 'card', name: 'Light card, 0.22 mm', t: 0.22 },
]
const mm = (v: number) => `${Math.round(v)} mm`
const inch = (v: number) => `${(v / 25.4).toFixed(2).replace(/\.?0+$/, '')} in`

function Face({ side, label, ratio, flip }: { side: Side; label: string; ratio: number; flip?: boolean }) {
  const page = (n: number) => <span className={s.pg} data-blank={n ? '0' : '1'}>{n || 'blank'}</span>
  return (
    <figure className={s.face}>
      <div className={s.paper} style={{ aspectRatio: ratio }} data-flip={flip ? '1' : '0'}>{page(side.left)}{page(side.right)}</div>
      <figcaption>{label}</figcaption>
    </figure>
  )
}

export default function BookletPlanner() {
  const [raw, setRaw] = useState('22')
  const [paper, setPaper] = useState('letter')
  const [stock, setStock] = useState('copy')
  const [per, setPer] = useState(0)
  const [rtl, setRtl] = useState(false)
  const [duplex, setDuplex] = useState<'short' | 'long' | 'hand'>('short')
  const [copied, setCopied] = useState('')

  const pages = Math.max(1, Math.min(400, Math.round(Number(raw)) || 1))
  const P = PAPER.find((p) => p.id === paper) ?? PAPER[0], T = STOCK.find((x) => x.id === stock) ?? STOCK[0]
  const r = useMemo(() => plan(pages, per, rtl), [pages, per, rtl])
  const thickest = Math.max(...r.sections), out = creep(thickest, T.t)
  const list = (n: number[]) => n.map((x) => x || 'blank').join(', ')
  const lists = duplex === 'hand'
    ? [{ id: 'f', name: 'First pass, fronts', n: order(r.sheets.map((x) => x.front)) }, { id: 'b', name: 'Second pass, backs', n: order(r.sheets.map((x) => x.back)) }]
    : [{ id: 'a', name: 'All pages, two to a side', n: order(r.sheets.flatMap((x) => [x.front, x.back])) }]
  const copy = async (id: string, text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(id) } catch { setCopied('') }
    window.setTimeout(() => setCopied(''), 1600)
  }

  return (
    <main className={s.page}>
      <div className={s.plan}>
        <header><h1>Booklet Planner</h1><p>Works out which pages go on which sheet, so a stack you fold in half reads in order.</p></header>

        <form className={s.form} onSubmit={(e) => e.preventDefault()}>
          <label><span>Pages in your document</span><input type="number" inputMode="numeric" min={1} max={400} value={raw} onChange={(e) => setRaw(e.target.value)} /></label>
          <label><span>Sheet</span><select value={paper} onChange={(e) => setPaper(e.target.value)}>{PAPER.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label><span>Paper</span><select value={stock} onChange={(e) => setStock(e.target.value)}>{STOCK.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className={s.wide}><span>Binding</span><select value={per} onChange={(e) => setPer(Number(e.target.value))}><option value={0}>One stack, stapled</option><option value={4}>Sections of up to 4 sheets, sewn</option><option value={5}>Sections of up to 5 sheets, sewn</option><option value={8}>Sections of up to 8 sheets, sewn</option></select></label>
          <label className={s.wide}><span>Printer</span><select value={duplex} onChange={(e) => setDuplex(e.target.value as 'short' | 'long' | 'hand')}><option value="short">Two-sided, flips on short edge</option><option value="long">Two-sided, flips on long edge</option><option value="hand">One side at a time</option></select></label>
          <label><span>Reading direction</span><select value={rtl ? 'r' : 'l'} onChange={(e) => setRtl(e.target.value === 'r')}><option value="l">Left to right</option><option value="r">Right to left</option></select></label>
        </form>

        <dl className={s.sum}>
          <div><dt>Sheets</dt><dd>{r.sheets.length}</dd></div>
          <div><dt>Blank pages at the end</dt><dd>{r.blanks}</dd></div>
          <div><dt>Folded size</dt><dd>{paper.startsWith('a') ? `${mm(P.w / 2)} × ${mm(P.h)}` : `${inch(P.w / 2)} × ${inch(P.h)}`}</dd></div>
          <div><dt>{r.sections.length > 1 ? 'Sections' : 'Inner sheet sticks out by'}</dt><dd>{r.sections.length > 1 ? r.sections.join(' + ') : `${out.toFixed(1)} mm`}</dd></div>
        </dl>

        <section className={s.advice}>
          {r.sections.length === 1 && out >= 1.5 && <p><b>This is thick for one fold.</b> Trim the open edge after folding, keep text at least {Math.ceil(out + 8)} mm from it, or choose sections.</p>}
          {duplex === 'short' && <p>Print landscape, two-sided, with “flip on short edge”. Keep the sheets in order, fold the {r.sections.length > 1 ? 'sections one at a time' : 'whole stack'}, and sheet 1 is the outside.</p>}
          {duplex === 'long' && <p>With “flip on long edge” the back of a landscape sheet comes out upside down. The backs below are drawn rotated to match. Rotate those pages by 180° in your file, or switch the printer to short edge.</p>}
          {duplex === 'hand' && <p>Print the fronts. Turn the stack over sideways, like the page of a book, put it back in, and print the backs. Try two sheets first, because printers feed differently.</p>}
        </section>

        {lists.map((l) => (
          <section className={s.order} key={l.id}>
            <h2>{l.name}</h2>
            <p>{list(l.n)}</p>
            <button type="button" onClick={() => copy(l.id, list(l.n).replace(/blank/g, '0').replace(/ /g, ''))}>{copied === l.id ? 'Copied' : 'Copy page order'}</button>
          </section>
        ))}
        {r.blanks > 0 && <p className={s.tip}>Most print dialogs cannot print a blank on request. Add {r.blanks} empty {r.blanks === 1 ? 'page' : 'pages'} to the end of your document, then use {pages + 1}{r.blanks > 1 ? ` to ${r.total}` : ''} in place of the blanks.</p>}
        <button type="button" className={s.print} onClick={() => window.print()}>Print this plan</button>
      </div>

      <ol className={s.sheets}>
        {r.sheets.map((x, i) => (
          <li key={i}>
            <h3>{r.sections.length > 1 && (i === 0 || r.sheets[i - 1].section !== x.section) ? `Section ${x.section + 1}, sheet ${i + 1}` : `Sheet ${i + 1}`}</h3>
            <Face side={x.front} label="Front" ratio={P.w / P.h} />
            <Face side={x.back} label="Back" ratio={P.w / P.h} flip={duplex === 'long'} />
          </li>
        ))}
      </ol>
    </main>
  )
}
