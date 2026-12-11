import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { H, W, buildMask, classify, cloudName, hashStrokes, latinName, measure, remark, type Features, type Stroke } from './classify.ts'
import { certificate, ink, puff, sky, type Card, type Entry } from './draw.ts'
import s from './name-a-cloud.module.css'

const KEY = 'ai-lab:name-a-cloud:register'
const KEEP = 8
const ATLAS = 'https://cloudatlas.wmo.int/'

type Full = Card & { f: Features }

function load(): Entry[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((e) => e && typeof e.no === 'string' && Array.isArray(e.strokes)).slice(0, KEEP) : []
  } catch { return [] }
}
function store(list: Entry[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list)) } catch { /* storage unavailable */ }
}
function build(entry: Entry): Full | null {
  const mask = buildMask(entry.strokes)
  const f = measure(entry.strokes, mask)
  if (!f) return null
  const result = classify(f)
  const seed = hashStrokes(entry.strokes)
  return { entry, result, mask, f, streaks: f.wispy, name: cloudName(seed, f.area), remark: remark(seed, result.genus) }
}
const round = (st: Stroke[]): Stroke[] => st.map((l) => l.map(([x, y]) => [Math.round(x), Math.round(y)]))

export default function NameACloud() {
  const skyRef = useRef<HTMLCanvasElement>(null)
  const certRef = useRef<HTMLCanvasElement>(null)
  const strokes = useRef<Stroke[]>([])
  const drawing = useRef(false)
  const [ver, setVer] = useState(0)
  const [count, setCount] = useState(0)
  const [card, setCard] = useState<Full | null>(null)
  const [shown, setShown] = useState(false)
  const [list, setList] = useState<Entry[]>([])
  const [msg, setMsg] = useState('')

  useEffect(() => { setList(load()) }, [])

  const paint = useCallback(() => {
    const c = skyRef.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = Math.max(1, Math.round(c.clientWidth * dpr))
    if (c.width !== w) { c.width = w; c.height = Math.round((w * H) / W) }
    const k = c.width / W
    ctx.setTransform(k, 0, 0, k, 0, 0)
    sky(ctx, true)
    if (shown && card) puff(ctx, card.mask, card.result.genus, k, card.streaks)
    else ink(ctx, strokes.current)
  }, [shown, card])

  useEffect(() => {
    paint()
    const c = skyRef.current
    if (!c) return
    const ro = new ResizeObserver(() => paint())
    ro.observe(c)
    let live = true
    document.fonts?.ready.then(() => { if (live) paint() }).catch(() => {})
    return () => { live = false; ro.disconnect() }
  }, [paint, ver])

  useEffect(() => {
    const c = certRef.current
    if (!c || !card) return
    let live = true
    const go = () => { if (live) certificate(c, card) }
    Promise.all([document.fonts.load('30px "IM Fell English"'), document.fonts.load('italic 30px "IM Fell English"'), document.fonts.load('24px "Special Elite"')])
      .then(go, go)
    return () => { live = false }
  }, [card])

  const at = (e: RPointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect()
    return [Math.max(0, Math.min(W, ((e.clientX - r.left) / r.width) * W)), Math.max(0, Math.min(H, ((e.clientY - r.top) / r.height) * H))]
  }
  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    if (shown) { strokes.current = []; setShown(false) }
    drawing.current = true
    strokes.current.push([at(e)])
    setMsg('')
    setCount(strokes.current.length)
    paint()
  }
  const move = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    const cur = strokes.current[strokes.current.length - 1]
    const p = at(e)
    const last = cur[cur.length - 1]
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 3) return
    cur.push(p)
    paint()
  }
  const up = () => { drawing.current = false }

  const undo = () => { if (shown) setShown(false); strokes.current.pop(); setCount(strokes.current.length); setVer((v) => v + 1) }
  const clear = () => { setShown(false); strokes.current = []; setCount(0); setMsg(''); setVer((v) => v + 1) }

  const register = () => {
    const st = round(strokes.current)
    if (!st.length) { setMsg('Draw a cloud in the sky first.'); return }
    const now = new Date()
    const date = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
    const seed = (hashStrokes(st) ^ now.getTime()) >>> 0
    const no = `NC ${String(now.getFullYear()).slice(2)}/${String(seed % 90000 + 10000)}`
    const full = build({ no, date, strokes: st })
    if (!full) { setMsg('That is too small to register. Draw a bit more cloud.'); return }
    const next = [full.entry, ...list.filter((e) => e.no !== no)].slice(0, KEEP)
    setList(next)
    store(next)
    setCard(full)
    setShown(true)
    setMsg('')
  }

  const open = (e: Entry) => {
    const full = build(e)
    if (!full) return
    strokes.current = e.strokes.map((l) => l.map((p) => [p[0], p[1]] as [number, number]))
    setCount(strokes.current.length)
    setCard(full)
    setShown(true)
  }

  const remove = () => {
    const next: Entry[] = []
    setList(next)
    store(next)
  }

  const download = () => {
    const c = certRef.current
    if (!c || !card) return
    c.toBlob((b) => {
      if (!b) return
      const a = document.createElement('a')
      a.href = URL.createObjectURL(b)
      a.download = `cloud-${card.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(a.href), 4000)
    }, 'image/png')
  }

  const f = card?.f
  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.form}>Form NC-1</p>
        <h1>Name a Cloud</h1>
        <p className={s.lede}>Draw a cloud at the height you saw it, then register it. The registrar reads its shape, files it under one of the ten cloud genera and gives it a name.</p>
      </header>

      <div className={s.grid}>
        <section className={s.left} aria-label="Sky">
          <h2 className={s.h2}><span>1</span> Draw the cloud</h2>
          <div className={s.plate}>
            <canvas
              ref={skyRef}
              className={s.sky}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              role="img"
              aria-label="Sky with height bands. Draw with a mouse, pen or finger."
            />
          </div>
          <div className={s.tools}>
            <button type="button" onClick={undo} disabled={!count}>Undo stroke</button>
            <button type="button" onClick={clear} disabled={!count}>Clear</button>
            <button type="button" className={s.go} onClick={register}>Register cloud</button>
          </div>
          <p className={s.note} role="status">{msg || (shown ? 'Registered. Draw again to start a new cloud.' : 'A few strokes will do. Closed outlines are filled in; thin lines stay thin.')}</p>
          <p className={s.note}>Height matters. Low clouds sit under about 2 km, middle ones between 2 and 7 km, high ones between 5 and 13 km. The ranges overlap; these are for temperate latitudes.</p>
        </section>

        <section className={s.right} aria-label="Certificate">
          <h2 className={s.h2}><span>2</span> Certificate</h2>
          {card ? (
            <>
              <canvas ref={certRef} className={s.cert} role="img" aria-label={`Certificate: ${card.name}, ${latinName(card.result)}. ${card.remark}`} />
              <div className={s.tools}>
                <button type="button" className={s.go} onClick={download}>Download PNG</button>
              </div>
              {f && (
                <table className={s.read}>
                  <caption>How the registrar read it</caption>
                  <tbody>
                    <tr><th scope="row">Top and base</th><td>{f.topKm.toFixed(1)} km, {f.baseKm.toFixed(1)} km</td></tr>
                    <tr><th scope="row">Width to height</th><td>{f.aspect.toFixed(1)} to 1</td></tr>
                    <tr><th scope="row">Bumps along the top</th><td>{f.bumps}</td></tr>
                    <tr><th scope="row">Base</th><td>{f.flatBase ? 'flat' : 'uneven'}</td></tr>
                    <tr><th scope="row">Pieces</th><td>{f.pieces}</td></tr>
                    <tr><th scope="row">Stroke</th><td>{f.wispy ? 'thin lines' : 'filled shape'}</td></tr>
                    <tr><th scope="row">Verdict</th><td>{card.result.why.join('; ')}</td></tr>
                  </tbody>
                </table>
              )}
            </>
          ) : (
            <div className={s.blank}><p>No cloud registered yet. The certificate appears here.</p></div>
          )}
        </section>
      </div>

      <section className={s.register} aria-label="Register">
        <h2 className={s.h2}><span>3</span> The register</h2>
        {list.length ? (
          <>
            <table className={s.book}>
              <thead><tr><th scope="col">No.</th><th scope="col">Name</th><th scope="col">Classification</th><th scope="col">Entered</th></tr></thead>
              <tbody>
                {list.map((e) => {
                  const b = build(e)
                  return (
                    <tr key={e.no}>
                      <td>{e.no}</td>
                      <td><button type="button" className={s.link} onClick={() => open(e)}>{b?.name ?? 'Unreadable'}</button></td>
                      <td><i>{b ? latinName(b.result) : ''}</i></td>
                      <td>{e.date}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <button type="button" className={s.small} onClick={remove}>Clear the register</button>
          </>
        ) : <p className={s.note}>Empty. The last {KEEP} clouds you register are kept here, in this browser only.</p>}
      </section>

      <footer className={s.foot}>
        <p>The ten genera, their species and varieties and the height ranges follow the <a href={ATLAS}>WMO International Cloud Atlas</a>. The reading is a rough guess from a drawing, not a forecast. Names and remarks are made up.</p>
      </footer>
    </main>
  )
}
