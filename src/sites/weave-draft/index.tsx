import { useEffect, useRef, useState } from 'react'
import { N, PRESETS, copy, up, longestFloat, type Draft } from './draft'
import { createCloth, type Cloth } from './cloth'
import s from './weave-draft.module.css'

const YARNS = [
  { name: 'Natural', c: '#e8dcc0' }, { name: 'Indigo', c: '#1b2a4a' }, { name: 'Madder', c: '#b3261e' },
  { name: 'Weld', c: '#d49a2a' }, { name: 'Walnut', c: '#6b4226' }, { name: 'Woad', c: '#3a7ca5' }, { name: 'Black', c: '#161616' },
]
const SH = [0, 1, 2, 3]

export default function WeaveDraft() {
  const host = useRef<HTMLDivElement>(null)
  const cloth = useRef<Cloth | null>(null)
  const [d, setD] = useState<Draft>(() => copy(PRESETS[2].d))
  const [warp, setWarp] = useState(YARNS[1].c)
  const [weft, setWeft] = useState(YARNS[0].c)
  const [no3d, setNo3d] = useState(false)

  useEffect(() => {
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    try { cloth.current = createCloth(host.current!, calm) } catch { setNo3d(true) }
    return () => { cloth.current?.dispose(); cloth.current = null }
  }, [])
  useEffect(() => { cloth.current?.set(d, warp, weft) }, [d, warp, weft, no3d])

  const setThread = (i: number, sh: number) => setD((p) => { const n = copy(p); n.threading[i] = sh; return n })
  const setTread = (j: number, t: number) => setD((p) => { const n = copy(p); n.treadling[j] = t; return n })
  const flipTie = (t: number, sh: number) => setD((p) => { const n = copy(p); n.tieup[t][sh] = !n.tieup[t][sh]; return n })
  const fl = longestFloat(d)
  const yarn = (c: string) => YARNS.find((y) => y.c === c)?.name ?? ''

  return (
    <main className={s.page}>
      <header className={s.head}>
        <h1 className={s.title}>Weave Draft</h1>
        <p className={s.lede}>A four-shaft loom draft. Click a square in the threading, tie-up or treadling, and the drawdown and the cloth change with it. Drag the cloth to turn it.</p>
      </header>
      <div className={s.layout}>
        <section className={s.draftBox} aria-label="Draft">
          <div className={s.presets}>
            {PRESETS.map((p) => <button key={p.name} type="button" onClick={() => setD(copy(p.d))}>{p.name}</button>)}
          </div>
          <div className={s.draft}>
            {/* threading: 4 shaft rows across 16 ends; shaft 4 at the top as weavers draw it */}
            <div className={s.threading} role="grid" aria-label="Threading">
              {[3, 2, 1, 0].map((sh) => d.threading.map((t, i) => (
                <button key={`${sh}-${i}`} type="button" className={s.cell} data-on={t === sh ? '1' : '0'} aria-label={`End ${i + 1} on shaft ${sh + 1}`} aria-pressed={t === sh} onClick={() => setThread(i, sh)} />
              )))}
            </div>
            <div className={s.tieup} role="grid" aria-label="Tie-up">
              {[3, 2, 1, 0].map((sh) => SH.map((t) => (
                <button key={`${sh}-${t}`} type="button" className={s.cell} data-on={d.tieup[t][sh] ? '1' : '0'} data-tie="1" aria-label={`Treadle ${t + 1} lifts shaft ${sh + 1}`} aria-pressed={d.tieup[t][sh]} onClick={() => flipTie(t, sh)} />
              )))}
            </div>
            <div className={s.drawdown} aria-label="Drawdown: dark where the warp is on top">
              {Array.from({ length: N }, (_, j) => Array.from({ length: N }, (_, i) => <i key={`${i}-${j}`} style={{ background: up(d, i, j) ? warp : weft }} />))}
            </div>
            <div className={s.treadling} role="grid" aria-label="Treadling">
              {Array.from({ length: N }, (_, j) => SH.map((t) => (
                <button key={`${j}-${t}`} type="button" className={s.cell} data-on={d.treadling[j] === t ? '1' : '0'} aria-label={`Pick ${j + 1} on treadle ${t + 1}`} aria-pressed={d.treadling[j] === t} onClick={() => setTread(j, t)} />
              )))}
            </div>
          </div>
          <p className={s.key}>Top: threading, four shafts by sixteen ends. Top right: tie-up. Right: treadling. Bottom left: drawdown of one repeat.</p>
          <div className={s.yarns}>
            <fieldset>
              <legend>Warp</legend>
              {YARNS.map((y) => <button key={y.c} type="button" aria-label={`Warp ${y.name}`} aria-pressed={warp === y.c} style={{ background: y.c }} onClick={() => setWarp(y.c)} />)}
              <span>{yarn(warp)}</span>
            </fieldset>
            <fieldset>
              <legend>Weft</legend>
              {YARNS.map((y) => <button key={y.c} type="button" aria-label={`Weft ${y.name}`} aria-pressed={weft === y.c} style={{ background: y.c }} onClick={() => setWeft(y.c)} />)}
              <span>{yarn(weft)}</span>
            </fieldset>
          </div>
          <p className={s.note} data-warn={fl > 5 ? '1' : '0'}>Longest float: {fl >= 32 ? 'unbounded, the threads never cross' : `${fl} threads`}.{fl > 5 && fl < 32 ? ' Floats past five threads snag in use.' : ''}{fl >= 32 ? ' The cloth would fall apart.' : ''}</p>
        </section>
        <section className={s.clothBox} aria-label="The cloth in 3D">
          <div ref={host} className={s.stage} />
          {no3d && <p className={s.no3d}>The 3D cloth needs WebGL, which is off in this browser. The drawdown shows the same pattern.</p>}
        </section>
      </div>
    </main>
  )
}
