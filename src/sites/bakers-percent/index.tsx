import { useEffect, useMemo, useRef, useState } from 'react'
import { bulkMinutes, clock, grams, hm, num, round, schedule, solve, type Kind, type Mode, type Row, type State } from './calc.ts'
import { PRESETS, START } from './presets.ts'
import s from './bakers-percent.module.css'

const KEY = 'ai-lab:bakers-percent:state'
const KINDS: Kind[] = ['flour', 'water', 'salt', 'levain', 'yeast', 'extra']
const MAX_FLOURS = 3
const MAX_EXTRAS = 3

function clean(raw: unknown): State | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Partial<State>
  if (!Array.isArray(o.rows)) return null
  const rows: Row[] = o.rows
    .filter((r): r is Row => !!r && typeof r === 'object' && KINDS.includes((r as Row).kind))
    .map((r, i) => ({ id: String(r.id ?? `r${i}`), kind: r.kind, name: String(r.name ?? ''), pct: String(r.pct ?? ''), g: String(r.g ?? '') }))
  for (const k of ['water', 'salt', 'levain', 'yeast'] as Kind[]) if (!rows.some((r) => r.kind === k)) return null
  if (!rows.some((r) => r.kind === 'flour')) return null
  const str = (v: unknown, d: string) => (typeof v === 'string' ? v.slice(0, 40) : d)
  return {
    ...START,
    mode: o.mode === 'g' ? 'g' : 'pct',
    size: o.size === 'loaves' ? 'loaves' : 'total',
    proof: o.proof === 'room' ? 'room' : 'cold',
    total: str(o.total, START.total), loaves: str(o.loaves, START.loaves), loafWeight: str(o.loafWeight, START.loafWeight),
    levainHyd: str(o.levainHyd, START.levainHyd), start: str(o.start, START.start), temp: str(o.temp, START.temp),
    autolyse: str(o.autolyse, START.autolyse), folds: str(o.folds, START.folds), coldHours: str(o.coldHours, START.coldHours), bake: str(o.bake, START.bake),
    rows,
  }
}

const pctText = (v: number) => (v === 0 ? '0' : v < 10 ? round(v, 2).toString() : round(v, 1).toString())

export default function BakersPercent() {
  const [st, setSt] = useState<State>(START)
  const [msg, setMsg] = useState('')
  const loaded = useRef(false)
  const nextId = useRef(0)

  useEffect(() => {
    let got: State | null = null
    try {
      const m = /[#&]f=([^&]+)/.exec(window.location.hash)
      if (m) got = clean(JSON.parse(decodeURIComponent(m[1])))
    } catch { /* bad link */ }
    if (!got) {
      try {
        const j = localStorage.getItem(KEY)
        if (j) got = clean(JSON.parse(j))
      } catch { /* storage unavailable */ }
    }
    if (got) setSt(got)
    loaded.current = true
  }, [])
  useEffect(() => {
    if (!loaded.current) return
    try { localStorage.setItem(KEY, JSON.stringify(st)) } catch { /* storage unavailable */ }
  }, [st])

  const r = useMemo(() => solve(st), [st])
  const plan = useMemo(() => schedule(st, r), [st, r])

  const set = <K extends keyof State>(k: K, v: State[K]) => setSt((p) => ({ ...p, [k]: v }))
  const setRow = (id: string, patch: Partial<Row>) => setSt((p) => ({ ...p, rows: p.rows.map((x) => (x.id === id ? { ...x, ...patch } : x)) }))
  const removeRow = (id: string) => setSt((p) => ({ ...p, rows: p.rows.filter((x) => x.id !== id) }))
  const addRow = (kind: Kind, name: string) => setSt((p) => {
    const row: Row = { id: `n${Date.now().toString(36)}${nextId.current++}`, kind, name, pct: '0', g: '0' }
    const last = p.rows.map((x) => x.kind).lastIndexOf(kind)
    const rows = [...p.rows]
    rows.splice(last >= 0 ? last + 1 : rows.length, 0, row)
    return { ...p, rows }
  })

  const switchMode = (m: Mode) => {
    if (m === st.mode) return
    const cur = solve(st)
    if (m === 'g') {
      setSt({ ...st, mode: 'g', rows: st.rows.map((row, i) => ({ ...row, g: grams(cur.lines[i].g) })) })
    } else {
      setSt({ ...st, mode: 'pct', size: 'total', total: String(Math.round(cur.dough)), rows: st.rows.map((row, i) => ({ ...row, pct: pctText(cur.lines[i].pct) })) })
    }
  }

  const loadPreset = (i: number) => {
    const p = PRESETS[i]
    if (p) setSt({ ...p.state, rows: p.state.rows.map((x) => ({ ...x })) })
  }

  const copyLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}#f=${encodeURIComponent(JSON.stringify(st))}`
    try {
      await navigator.clipboard.writeText(url)
      setMsg('Link copied.')
    } catch {
      window.location.hash = `f=${encodeURIComponent(JSON.stringify(st))}`
      setMsg('Link is in the address bar.')
    }
  }

  const flours = st.rows.filter((x) => x.kind === 'flour').length
  const extras = st.rows.filter((x) => x.kind === 'extra').length
  const loaves = st.mode === 'pct' && st.size === 'loaves' ? num(st.loaves) : 0
  const pctMode = st.mode === 'pct'

  const cellPct = (line: { row: Row; pct: number }) =>
    pctMode ? (
      <input className={s.num} inputMode="decimal" value={line.row.pct} onChange={(e) => setRow(line.row.id, { pct: e.target.value })} aria-label={`${line.row.name || 'Ingredient'}, baker's percent`} />
    ) : (
      <span className={s.calc}>{pctText(line.pct)}</span>
    )
  const cellG = (line: { row: Row; g: number }) =>
    pctMode ? (
      <span className={s.calc}>{grams(line.g)}</span>
    ) : (
      <input className={s.num} inputMode="decimal" value={line.row.g} onChange={(e) => setRow(line.row.id, { g: e.target.value })} aria-label={`${line.row.name || 'Ingredient'}, grams`} />
    )

  const nameCell = (row: Row, removable: boolean, placeholder: string) => (
    <div className={s.nameCell}>
      <input className={s.name} value={row.name} placeholder={placeholder} onChange={(e) => setRow(row.id, { name: e.target.value })} aria-label="Ingredient name" />
      {removable && <button type="button" className={s.x} onClick={() => removeRow(row.id)} aria-label={`Remove ${row.name || placeholder}`}>Remove</button>}
    </div>
  )

  const label: Record<Kind, string> = { flour: 'Flour', water: 'Water', salt: 'Salt', levain: 'Levain', yeast: 'Yeast', extra: 'Add-in' }

  const sum = r.lines.reduce((a, l) => a + l.pct, 0)
  const tempC = num(st.temp) || 24
  const cool = plan.steps.find((x) => x.label === 'Cool')
  const out = cool ? clock(st.start, cool.at) : null

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div className={s.title}>
          <p className={s.kicker}>Production sheet</p>
          <h1>Baker’s Percent</h1>
          <p className={s.lede}>Every ingredient is a percentage of the flour weight. Flour is always 100%.</p>
        </div>
        <div className={s.tools}>
          <label className={s.preset}>
            <span>Start from</span>
            <select value="" onChange={(e) => { loadPreset(+e.target.value); e.target.value = '' }}>
              <option value="" disabled>Choose a formula</option>
              {PRESETS.map((p, i) => <option key={p.name} value={i}>{p.name}</option>)}
            </select>
          </label>
          <button type="button" className={s.btn} onClick={() => window.print()}>Print sheet</button>
          <button type="button" className={s.btn} onClick={copyLink}>Copy link</button>
          <span className={s.msg} role="status">{msg}</span>
        </div>
      </header>

      <main className={s.grid}>
        <section className={s.formula} aria-labelledby="bp-formula">
          <h2 id="bp-formula"><span className={s.num1}>1</span> Formula</h2>

          <fieldset className={s.tabs}>
            <legend>Work out</legend>
            <label className={s.tab}><input type="radio" name="bp-mode" checked={pctMode} onChange={() => switchMode('pct')} /><span>Grams from percentages</span></label>
            <label className={s.tab}><input type="radio" name="bp-mode" checked={!pctMode} onChange={() => switchMode('g')} /><span>Percentages from grams</span></label>
          </fieldset>

          {pctMode && (
            <div className={s.size}>
              <fieldset className={s.tabs}>
                <legend>Batch size</legend>
                <label className={s.tab}><input type="radio" name="bp-size" checked={st.size === 'total'} onChange={() => set('size', 'total')} /><span>Total dough</span></label>
                <label className={s.tab}><input type="radio" name="bp-size" checked={st.size === 'loaves'} onChange={() => set('size', 'loaves')} /><span>Loaves</span></label>
              </fieldset>
              {st.size === 'total' ? (
                <label className={s.field}><span>Dough weight, g</span><input className={s.num} inputMode="decimal" value={st.total} onChange={(e) => set('total', e.target.value)} /></label>
              ) : (
                <div className={s.loafRow}>
                  <label className={s.field}><span>Loaves</span><input className={s.num} inputMode="numeric" value={st.loaves} onChange={(e) => set('loaves', e.target.value)} /></label>
                  <span className={s.times} aria-hidden="true">×</span>
                  <label className={s.field}><span>Each, g</span><input className={s.num} inputMode="decimal" value={st.loafWeight} onChange={(e) => set('loafWeight', e.target.value)} /></label>
                </div>
              )}
            </div>
          )}

          <table className={s.table}>
            <caption className={s.sr}>Ingredients with baker’s percent and grams</caption>
            <thead>
              <tr><th scope="col">Ingredient</th><th scope="col" className={s.r}>%</th><th scope="col" className={s.r}>Grams</th></tr>
            </thead>
            <tbody>
              {r.lines.map((line) => {
                const { row } = line
                const isFlour = row.kind === 'flour'
                const isExtra = row.kind === 'extra'
                return (
                  <tr key={row.id} className={isFlour ? s.flourRow : undefined}>
                    <th scope="row">
                      <span className={s.kind}>{label[row.kind]}</span>
                      {isFlour || isExtra ? nameCell(row, isExtra || flours > 1, isFlour ? 'Flour' : 'Add-in') : (
                        <span className={s.fixed}>{row.kind === 'levain' ? 'Levain or starter' : row.kind === 'yeast' ? 'Instant yeast' : row.name}</span>
                      )}
                      {row.kind === 'levain' && (
                        <span className={s.sub}>
                          <label>Levain hydration <input className={s.tiny} inputMode="decimal" value={st.levainHyd} onChange={(e) => set('levainHyd', e.target.value)} /> %</label>
                          <span>{grams(r.levainFlour)} g flour and {grams(r.levainWater)} g water</span>
                        </span>
                      )}
                    </th>
                    <td className={s.r}>{cellPct(line)}</td>
                    <td className={s.r}>{cellG(line)}</td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Dough{loaves > 0 ? `, ${loaves} × ${grams(r.dough / loaves)} g` : ''}</th>
                <td className={s.r}>{pctText(sum)}</td>
                <td className={s.r}><b>{grams(r.dough)}</b></td>
              </tr>
            </tfoot>
          </table>

          <div className={s.adders}>
            <button type="button" className={s.btn} disabled={flours >= MAX_FLOURS} onClick={() => addRow('flour', flours === 1 ? 'Whole wheat flour' : 'Rye flour')}>Add a flour</button>
            <button type="button" className={s.btn} disabled={extras >= MAX_EXTRAS} onClick={() => addRow('extra', '')}>Add an add-in</button>
          </div>
          <p className={s.problem} role="alert">{r.problem}</p>
          <p className={s.note}>In this sheet the levain is a percentage of the flour in the final mix, as most recipes write it. Its own flour and water count in the totals below. Add-ins such as oil, milk or seeds do not count toward hydration.</p>
        </section>

        <section className={s.totals} aria-labelledby="bp-totals">
          <h2 id="bp-totals"><span className={s.num1}>2</span> Overall dough</h2>
          <table className={s.table}>
            <caption className={s.sr}>Totals including the levain</caption>
            <tbody>
              <tr><th scope="row">Total flour</th><td className={s.r}>{grams(r.totalFlour)} g</td></tr>
              <tr><th scope="row">Total water</th><td className={s.r}>{grams(r.totalWater)} g</td></tr>
              <tr className={s.key}><th scope="row">Total hydration</th><td className={s.r}>{round(r.hydration, 1)}%</td></tr>
              <tr><th scope="row">Prefermented flour</th><td className={s.r}>{round(r.preferment, 1)}%</td></tr>
              <tr><th scope="row">Salt</th><td className={s.r}>{round(r.salt, 2)}%</td></tr>
              <tr><th scope="row">Yeast</th><td className={s.r}>{round(r.yeast, 2)}%</td></tr>
              <tr><th scope="row">Dough weight</th><td className={s.r}>{grams(r.dough)} g</td></tr>
            </tbody>
          </table>
          <p className={s.note}>Percentages here are of all the flour, levain included. Salt usually sits between 1.8% and 2.2%.</p>
        </section>

        <section className={s.sched} aria-labelledby="bp-sched">
          <h2 id="bp-sched"><span className={s.num1}>3</span> Schedule</h2>
          <div className={s.inputs}>
            <label className={s.field}><span>Start</span><input type="time" className={s.num} value={st.start} onChange={(e) => set('start', e.target.value)} /></label>
            <label className={s.field}><span>Dough temp, °C</span><input className={s.num} inputMode="decimal" value={st.temp} onChange={(e) => set('temp', e.target.value)} /></label>
            <label className={s.field}><span>Autolyse, min</span><input className={s.num} inputMode="numeric" value={st.autolyse} onChange={(e) => set('autolyse', e.target.value)} /></label>
            <label className={s.field}><span>Folds</span><input className={s.num} inputMode="numeric" value={st.folds} onChange={(e) => set('folds', e.target.value)} /></label>
            <label className={s.field}><span>Proof</span>
              <select className={s.num} value={st.proof} onChange={(e) => set('proof', e.target.value === 'room' ? 'room' : 'cold')}>
                <option value="cold">In the fridge</option>
                <option value="room">At room temp</option>
              </select>
            </label>
            {st.proof === 'cold' && <label className={s.field}><span>Fridge, hours</span><input className={s.num} inputMode="decimal" value={st.coldHours} onChange={(e) => set('coldHours', e.target.value)} /></label>}
            <label className={s.field}><span>Bake, min</span><input className={s.num} inputMode="numeric" value={st.bake} onChange={(e) => set('bake', e.target.value)} /></label>
          </div>

          <div className={s.scroll}>
            <table className={`${s.table} ${s.steps}`}>
              <caption className={s.sr}>Timed schedule</caption>
              <thead>
                <tr><th scope="col">Day</th><th scope="col">Time</th><th scope="col">Step</th><th scope="col">Length</th><th scope="col" className={s.notesCol}>Notes</th><th scope="col" className={s.tick}>Done</th></tr>
              </thead>
              <tbody>
                {plan.steps.map((step, i) => {
                  const c = clock(st.start, step.at)
                  return (
                    <tr key={i} className={step.key ? s.key : undefined}>
                      <td>{c.day}</td>
                      <td className={s.time}>{c.time}</td>
                      <th scope="row">{step.label}</th>
                      <td>{step.dur ? hm(step.dur) : ''}</td>
                      <td className={s.notesCol}>{step.note}</td>
                      <td className={s.tick}><span className={s.box} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {out && <p className={s.finish}>Out of the oven on day {out.day} at {out.time}.</p>}

          <aside className={s.rule}>
            <h3>How bulk time is set</h3>
            <p>Approximate. A rule of thumb, not a measurement. Fermentation runs about twice as fast for every 8 °C warmer. A sourdough with 10% prefermented flour takes about 5 hours at 24 °C, and more levain shortens it. Dough with 1% instant yeast takes about 1.5 hours at 24 °C.</p>
            <p className={s.examples}>
              With this formula: {[20, 24, 28].map((t) => `${hm(bulkMinutes(t, r.preferment, r.yeast))} at ${t} °C`).join(', ')}.
              {tempC < 16 || tempC > 32 ? ' Dough temperatures below 16 °C or above 32 °C are treated as 16 or 32.' : ''}
            </p>
            <p>Watch the dough, not the clock. Bulk is done when the dough has grown by about half, has a domed edge and shows bubbles on the sides.</p>
          </aside>
        </section>
      </main>
    </div>
  )
}
