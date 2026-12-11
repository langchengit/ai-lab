import { useEffect, useMemo, useRef, useState } from 'react'
import { anchorFactor, anchorUnits, joinName, parse, readNumber, render, toText, type Item, type Mode, type Unit } from './scale.ts'
import type { Weight } from './weights.ts'
import s from './recipe-scaler.module.css'

const SAMPLE = `Oatmeal raisin cookies, 24 pieces:
1/2 cup (1 stick) unsalted butter, softened
3/4 cup packed brown sugar
1/4 cup granulated sugar
1 large egg
1 tsp vanilla extract
1 cup all-purpose flour
1/2 tsp baking soda
1/2 tsp table salt
a pinch of ground cinnamon
1 1/2 cups rolled oats
3/4 cup raisins
1/2 cup chopped walnuts
Flaky salt, for the tops`

type How = 'factor' | 'servings' | 'have'
type Settings = { how: How; factor: string; from: string; to: string; line: number; have: string; haveUnit: Unit; mode: Mode; grams: boolean }
const START: Settings = { how: 'factor', factor: '2', from: '24', to: '36', line: -1, have: '300', haveUnit: 'g', mode: 'original', grams: true }
const KEY = 'ai-lab:recipe-scaler:'
const SOURCE = 'https://www.kingarthurbaking.com/learn/ingredient-weight-chart'

const UNIT_NAME: Record<string, string> = { g: 'g', kg: 'kg', oz: 'oz', lb: 'lb', ml: 'ml', l: 'l', cup: 'cups', tbsp: 'tbsp', tsp: 'tsp', floz: 'fl oz', pint: 'pints', quart: 'quarts', egg: 'eggs', stick: 'sticks', clove: 'cloves', pinch: 'pinches', dash: 'dashes', '': 'pieces' }

const num = (t: string) => readNumber(t.replace(/^[x×]\s*/i, ''))
const nice = (f: number) => (Math.abs(f - Math.round(f * 100) / 100) < 1e-9 ? String(Math.round(f * 100) / 100) : f.toFixed(3).replace(/0+$/, ''))

export default function RecipeScaler() {
  const [text, setText] = useState(SAMPLE)
  const [o, setO] = useState<Settings>(START)
  const [copied, setCopied] = useState('')
  const loaded = useRef(false)
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setO((p) => ({ ...p, [k]: v }))

  useEffect(() => {
    try {
      const t = localStorage.getItem(KEY + 'recipe')
      const j = localStorage.getItem(KEY + 'settings')
      if (t !== null) setText(t)
      if (j) setO({ ...START, ...JSON.parse(j) })
    } catch { /* storage unavailable */ }
    loaded.current = true
  }, [])
  useEffect(() => {
    if (!loaded.current) return
    try {
      localStorage.setItem(KEY + 'recipe', text)
      localStorage.setItem(KEY + 'settings', JSON.stringify(o))
    } catch { /* storage unavailable */ }
  }, [text, o])

  const lines = useMemo(() => parse(text), [text])
  const items = useMemo(() => lines.map((l, i) => ({ l, i })).filter((x): x is { l: Item; i: number } => x.l.kind === 'item'), [lines])
  const anchor = items.find((x) => x.i === o.line) ?? items.find((x) => x.l.weight) ?? items[0]
  const units = anchor ? anchorUnits(anchor.l) : []
  const haveUnit = units.includes(o.haveUnit) ? o.haveUnit : units[0]

  let factor: number | undefined
  let problem = ''
  if (o.how === 'factor') {
    factor = num(o.factor)
    if (!(factor > 0)) problem = 'Enter a number such as 2, 1.5 or 1/2.'
  } else if (o.how === 'servings') {
    const a = num(o.from), b = num(o.to)
    factor = b / a
    if (!(a > 0 && b > 0)) problem = 'Enter both serving counts.'
  } else if (!anchor) {
    problem = 'No line has an amount to compare with.'
  } else {
    factor = anchorFactor(anchor.l, num(o.have), haveUnit)
    if (factor === undefined) problem = 'Enter the amount you have.'
  }
  const f = !problem && factor && isFinite(factor) ? factor : 1

  const outs = useMemo(() => lines.map((l) => render(l, f, o.mode, o.grams)), [lines, f, o.mode, o.grams])
  const used = useMemo(() => {
    const seen = new Map<string, Weight>()
    for (const x of outs) if (x.kind === 'item' && x.weight && (x.grams || o.mode === 'metric' || o.mode === 'us')) seen.set(x.weight.label, x.weight)
    return [...seen.values()]
  }, [outs, o.mode])
  const missed = lines.filter((l) => l.kind === 'text').length

  const copy = async () => {
    const out = toText(outs)
    try {
      await navigator.clipboard.writeText(out)
      setCopied('Copied')
    } catch {
      setCopied('Copy failed. Select the text and copy it by hand.')
    }
    window.setTimeout(() => setCopied(''), 2200)
  }

  return (
    <div className={s.page}>
      <header className={s.head}>
        <h1>Recipe Scaler</h1>
        <p>Paste an ingredient list, one item per line. Pick how to scale it and which units to show.</p>
      </header>

      <section className={s.controls} aria-label="Scaling">
        <fieldset className={s.tabs}>
          <legend>Scale by</legend>
          {([['factor', 'Factor'], ['servings', 'Servings'], ['have', 'What I have']] as const).map(([v, t]) => (
            <label key={v} className={s.tab}>
              <input type="radio" name="how" value={v} checked={o.how === v} onChange={() => set('how', v)} />
              <span>{t}</span>
            </label>
          ))}
        </fieldset>

        <div className={s.how}>
          {o.how === 'factor' && (
            <div className={s.row}>
              <label>
                <span>Multiply by</span>
                <input className={s.short} inputMode="decimal" value={o.factor} onChange={(e) => set('factor', e.target.value)} />
              </label>
              <div className={s.quick} role="group" aria-label="Common factors">
                {['1/2', '1 1/2', '2', '3'].map((q) => (
                  <button key={q} type="button" aria-pressed={o.factor === q} onClick={() => set('factor', q)}>{q}</button>
                ))}
              </div>
            </div>
          )}
          {o.how === 'servings' && (
            <div className={s.row}>
              <label><span>Recipe serves</span><input className={s.short} inputMode="decimal" value={o.from} onChange={(e) => set('from', e.target.value)} /></label>
              <label><span>I need</span><input className={s.short} inputMode="decimal" value={o.to} onChange={(e) => set('to', e.target.value)} /></label>
            </div>
          )}
          {o.how === 'have' && (
            <div className={s.row}>
              <label className={s.grow}>
                <span>Ingredient</span>
                <select value={anchor?.i ?? -1} onChange={(e) => set('line', Number(e.target.value))}>
                  {items.map((x) => <option key={x.i} value={x.i}>{x.l.raw.trim().slice(0, 48)}</option>)}
                </select>
              </label>
              <label>
                <span>I have</span>
                <input className={s.short} inputMode="decimal" value={o.have} onChange={(e) => set('have', e.target.value)} />
              </label>
              <label>
                <span>Unit</span>
                <select value={haveUnit} onChange={(e) => set('haveUnit', e.target.value as Unit)}>
                  {units.map((u) => <option key={u} value={u}>{UNIT_NAME[u]}</option>)}
                </select>
              </label>
            </div>
          )}
          <p className={s.factor} aria-live="polite">{problem || `Factor ${nice(f)}`}</p>
        </div>

        <fieldset className={s.tabs}>
          <legend>Show amounts in</legend>
          {([['original', 'As written'], ['metric', 'Metric'], ['us', 'US cups']] as const).map(([v, t]) => (
            <label key={v} className={s.tab}>
              <input type="radio" name="mode" value={v} checked={o.mode === v} onChange={() => set('mode', v)} />
              <span>{t}</span>
            </label>
          ))}
        </fieldset>
        <label className={s.check}>
          <input type="checkbox" checked={o.grams} onChange={(e) => set('grams', e.target.checked)} disabled={o.mode === 'metric'} />
          <span>Add grams to cup and spoon amounts</span>
        </label>
      </section>

      <main className={s.cards}>
        <div className={s.card}>
          <div className={s.cardHead}>
            <label htmlFor="rs-in">Recipe</label>
            <button type="button" className={s.small} onClick={() => setText(SAMPLE)}>Load sample</button>
          </div>
          <textarea id="rs-in" className={s.input} value={text} spellCheck={false} onChange={(e) => setText(e.target.value)} rows={Math.max(14, lines.length + 2)} />
        </div>

        <div className={s.card}>
          <div className={s.cardHead}>
            <h2>Scaled{f !== 1 ? ` × ${nice(f)}` : ''}</h2>
            <button type="button" className={s.small} onClick={copy}>Copy</button>
          </div>
          <ul className={s.out}>
            {outs.map((x, i) =>
              x.kind === 'item' ? (
                <li key={i}>
                  <span className={s.text}><b>{x.qty}</b>{joinName(x.name)}</span>
                  {x.grams && <span className={s.grams}>{x.grams}</span>}
                </li>
              ) : x.kind === 'text' ? (
                <li key={i} className={s.missed} title="No amount found. Kept as written.">
                  <span className={s.mark} aria-hidden="true">?</span>
                  <span className={s.text}>{x.text}</span>
                  <span className={s.sr}> (kept as written)</span>
                </li>
              ) : (
                <li key={i} className={x.kind === 'heading' ? s.heading : s.blank}>{x.text}</li>
              ),
            )}
          </ul>
          <p className={s.status} aria-live="polite">
            {copied || (missed ? `? ${missed} ${missed === 1 ? 'line has' : 'lines have'} no amount and ${missed === 1 ? 'is' : 'are'} kept as written.` : '')}
          </p>
        </div>
      </main>

      <footer className={s.foot}>
        <div>
          <h2>Weights used</h2>
          {used.length ? (
            <ul>{used.map((w) => <li key={w.label}>{w.label}: {w.per} = {w.g} g</li>)}</ul>
          ) : (
            <p>None of these lines needed a volume-to-weight conversion.</p>
          )}
        </div>
        <p>
          Volume-to-weight figures come from the{' '}
          <a href={SOURCE} target="_blank" rel="noreferrer">King Arthur Baking ingredient weight chart</a>. A large egg counts as 50 g. Ingredients not on
          the chart stay in volume. Grams are rounded to 1 g below 100 g and to 5 g above. The kosher salt figure is for Diamond Crystal; Morton kosher salt packs more salt into a spoon.
        </p>
      </footer>
    </div>
  )
}
