import { useEffect, useRef, useState } from 'react'
import s from './wiki-pulse.module.css'
import { Pulse, demoChange, type RawChange, type Rec, type Snapshot } from './stats'

const STREAM = 'https://stream.wikimedia.org/v2/stream/recentchange'
const DOCS = 'https://wikitech.wikimedia.org/wiki/Event_Platform/EventStreams_HTTP_Service'
const SILENCE_MS = 10_000

type Status = 'connecting' | 'live' | 'paused' | 'failed'

const n = (v: number) => v.toLocaleString('en-US')
const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : '0.0%')
const signed = (v: number) => (v > 0 ? `+${n(v)}` : v < 0 ? `−${n(-v)}` : '0')
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const ago = (now: number, t: number) => {
  const sec = Math.max(0, Math.round((now - t) / 1000))
  return sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m ${String(sec % 60).padStart(2, '0')}s`
}

function drawChart(cv: HTMLCanvasElement, snap: Snapshot) {
  const w = cv.clientWidth, h = cv.clientHeight
  if (!w || !h) return
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr)
    cv.height = Math.round(h * dpr)
  }
  const ctx = cv.getContext('2d')
  if (!ctx) return
  const css = getComputedStyle(cv)
  const ink = css.getPropertyValue('--ink').trim() || '#161411'
  const rule = css.getPropertyValue('--rule').trim() || '#bdb6a6'
  const dim = css.getPropertyValue('--dim').trim() || '#5d574c'
  const red = css.getPropertyValue('--red').trim() || '#b1241b'
  const font = css.getPropertyValue('--cond').trim() || 'sans-serif'
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)

  const L = 34, R = 6, T = 8, B = 20
  const pw = w - L - R, ph = h - T - B
  const vals = snap.perSec
  const max = Math.max(10, ...vals)
  const step = max <= 20 ? 5 : max <= 50 ? 10 : max <= 100 ? 20 : max <= 250 ? 50 : 100
  const top = Math.ceil(max / step) * step
  const y = (v: number) => T + ph - (v / top) * ph

  ctx.font = `11px ${font}`
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'right'
  ctx.lineWidth = 1
  for (let v = 0; v <= top; v += step) {
    const yy = Math.round(y(v)) + 0.5
    ctx.strokeStyle = v === 0 ? ink : rule
    ctx.beginPath(); ctx.moveTo(L, yy); ctx.lineTo(w - R, yy); ctx.stroke()
    ctx.fillStyle = dim
    ctx.fillText(String(v), L - 6, yy)
  }

  const bw = pw / vals.length
  ctx.fillStyle = ink
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i]
    if (v <= 0) continue
    const x = L + i * bw
    const top0 = y(v)
    ctx.fillRect(x, top0, Math.max(1, bw - (bw > 2.5 ? 0.6 : 0)), T + ph - top0)
  }
  // Seconds with no feed: hatched band so a gap is not read as zero edits.
  ctx.strokeStyle = rule
  for (let i = 0; i < vals.length; i++) {
    if (vals[i] !== -1) continue
    const x = L + i * bw
    ctx.save()
    ctx.beginPath(); ctx.rect(x, T, bw + 0.5, ph); ctx.clip()
    for (let k = -ph; k < bw + ph; k += 6) { ctx.beginPath(); ctx.moveTo(x + k, T + ph); ctx.lineTo(x + k + ph, T); ctx.stroke() }
    ctx.restore()
  }
  // 30 s moving average.
  ctx.strokeStyle = red
  ctx.lineWidth = 1.5
  ctx.beginPath()
  let started = false
  for (let i = 0; i < vals.length; i++) {
    const win = vals.slice(Math.max(0, i - 29), i + 1).filter((v) => v >= 0)
    if (win.length < 10 || vals[i] < 0) { started = false; continue }
    const avg = win.reduce((a, b) => a + b, 0) / win.length
    const xx = L + (i + 0.5) * bw
    if (!started) { ctx.moveTo(xx, y(avg)); started = true } else ctx.lineTo(xx, y(avg))
  }
  ctx.stroke()

  ctx.fillStyle = dim
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  for (let m = 5; m >= 0; m--) {
    const xx = L + pw - (m * 60) / vals.length * pw
    ctx.textAlign = m === 0 ? 'right' : m === 5 ? 'left' : 'center'
    ctx.fillText(m === 0 ? 'now' : `−${m} min`, xx, T + ph + 5)
  }
}

export default function WikiPulse() {
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [status, setStatus] = useState<Status>('connecting')
  const [failMsg, setFailMsg] = useState('')
  const [sel, setSel] = useState('enwiki')
  const [wikiList, setWikiList] = useState<string[]>(['enwiki'])
  const [demo, setDemo] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const pulseRef = useRef<Pulse | null>(null)
  const statusRef = useRef<Status>('connecting')
  const selRef = useRef(sel)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const snapRef = useRef<Snapshot | null>(null)

  const setStat = (v: Status) => { statusRef.current = v; setStatus(v) }

  // Snapshot once a second; counters live in the Pulse object.
  useEffect(() => {
    setDemo(window.location.hash === '#demo')
    if (!pulseRef.current) pulseRef.current = new Pulse(Date.now())
    const tick = () => {
      const p = pulseRef.current
      if (!p) return
      const now = Date.now()
      if (statusRef.current !== 'live') p.markDead(now - 1000)
      const sn = p.snapshot(selRef.current, now)
      snapRef.current = sn
      setSnap(sn)
      const known = p.knownWikis().slice(0, 60)
      if (!known.includes(selRef.current)) known.push(selRef.current)
      if (!known.includes('enwiki')) known.push('enwiki')
      setWikiList(known)
    }
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [])

  // The feed: real EventSource by default, synthetic events with #demo.
  useEffect(() => {
    if (status === 'paused' || status === 'failed') return
    const p = pulseRef.current
    if (!p) return
    let last = Date.now()
    let closed = false
    const onData = (c: RawChange) => {
      last = Date.now()
      if (statusRef.current !== 'live') setStat('live')
      p.ingest(c, last)
    }
    const fail = (msg: string) => {
      if (closed) return
      closed = true
      setFailMsg(msg)
      setStat('failed')
    }

    if (window.location.hash === '#demo') {
      let seed = 12345
      const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
      const id = window.setInterval(() => {
        const k = Math.floor(rnd() * 5) + (Math.sin(Date.now() / 20000) > 0 ? 2 : 0)
        for (let i = 0; i < k; i++) onData(demoChange(rnd))
        if (k === 0) last = Date.now()
      }, 100)
      return () => { closed = true; window.clearInterval(id) }
    }

    let es: EventSource | null = null
    try {
      es = new EventSource(STREAM)
    } catch {
      fail('This browser could not open the stream.')
      return
    }
    es.onmessage = (ev) => {
      try { onData(JSON.parse(ev.data) as RawChange) } catch { /* skip malformed message */ }
    }
    es.onerror = () => {
      if (es && es.readyState === EventSource.CLOSED) { fail('The connection to stream.wikimedia.org was refused or closed.'); es.close() }
      else if (statusRef.current === 'live') setStat('connecting')
    }
    const watch = window.setInterval(() => {
      if (Date.now() - last > SILENCE_MS) { fail('Nothing arrived from stream.wikimedia.org for 10 seconds.'); es?.close() }
    }, 1000)
    return () => { closed = true; window.clearInterval(watch); es?.close() }
    // status is read only to decide whether to run; transitions between connecting and live must not reconnect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status === 'paused' || status === 'failed', attempt])

  // Redraw on new data and on resize.
  useEffect(() => {
    const cv = canvasRef.current
    if (cv && snap) drawChart(cv, snap)
  }, [snap])
  useEffect(() => {
    const cv = canvasRef.current
    if (!cv) return
    const ro = new ResizeObserver(() => { if (snapRef.current) drawChart(cv, snapRef.current) })
    ro.observe(cv)
    return () => ro.disconnect()
  }, [])

  const choose = (w: string) => {
    setSel(w)
    selRef.current = w
    const p = pulseRef.current
    if (p) { const sn = p.snapshot(w, Date.now()); snapRef.current = sn; setSnap(sn) }
  }
  const togglePause = () => setStat(status === 'paused' ? 'connecting' : 'paused')
  const retry = () => { setFailMsg(''); setStat('connecting'); setAttempt((a) => a + 1) }

  const sn = snap
  const selRow = sn?.wikis.find((w) => w.wiki === sel)
  const statusWord = demo ? 'Demo data' : status === 'live' ? 'Live' : status === 'paused' ? 'Paused' : status === 'failed' ? 'No feed' : 'Connecting'

  return (
    <div className={s.page}>
      <header className={s.mast}>
        <div className={s.folio}>
          <span>Recent changes, all Wikimedia wikis</span>
          <span>{sn ? `Counting since ${clock(sn.since)}` : 'Counting since this page opened'}</span>
        </div>
        <h1 className={s.title}>Wiki Pulse</h1>
        <p className={s.lede}>
          Every edit to Wikipedia and its sister wikis, read from the public Wikimedia change stream as it happens.
          All counts start from the moment you opened this page and reset when you reload it.
        </p>
        <div className={s.bar}>
          <span className={`${s.status} ${status === 'live' ? s.on : ''} ${demo ? s.demoTag : ''}`} role="status">
            {statusWord}
          </span>
          <span className={s.barFig}><b>{sn ? n(sn.edits) : '0'}</b> edits</span>
          <span className={s.barFig}><b>{sn ? n(sn.events) : '0'}</b> events of all kinds</span>
          <span className={s.barFig}><b>{sn ? n(sn.wikiCount) : '0'}</b> wikis</span>
          <button type="button" className={s.btn} onClick={togglePause} disabled={status === 'failed'}>
            {status === 'paused' ? 'Resume' : 'Pause'}
          </button>
        </div>
        {demo && (
          <p className={s.demoNote}>
            Demo data: these events are generated in your browser for testing and are not real edits.
            Remove #demo from the address to read the live stream.
          </p>
        )}
        {status === 'failed' && (
          <div className={s.fail} role="alert">
            <p>
              <b>The live feed is not coming through.</b> {failMsg} A network filter, a browser extension or a
              Wikimedia outage can cause this. Counts so far are kept.
            </p>
            <button type="button" className={s.btn} onClick={retry}>Retry</button>
          </div>
        )}
      </header>

      <section className={s.rateBlock} aria-label="Edits per second">
        <div className={s.rateHead}>
          <h2 className={s.h2}>Edits per second, all wikis</h2>
          <p className={s.key}>
            <span className={s.keyBar} /> each second <span className={s.keyLine} /> 30 second average
            <span className={s.keyHatch} /> no feed
          </p>
        </div>
        <div className={s.rateRow}>
          <div className={s.bigFig}>
            <b>{sn ? sn.rate10.toFixed(1) : '0.0'}</b>
            <span>per second, last 10 s</span>
            <b className={s.bigSmall}>{sn ? pct(sn.bots, sn.edits) : '0.0%'}</b>
            <span>of edits by bot accounts</span>
          </div>
          <canvas ref={canvasRef} className={s.chart} role="img" aria-label="Bar chart of edits per second over the last five minutes" />
        </div>
      </section>

      <div className={s.cols}>
        <section className={s.col}>
          <h2 className={s.h2}>Most active wikis</h2>
          <p className={s.sub}>Edits and page creations since you opened the page.</p>
          <table className={s.table}>
            <thead>
              <tr><th className={s.l}>Wiki</th><th>Edits</th><th>Share</th><th>Bot</th></tr>
            </thead>
            <tbody>
              {sn && sn.wikis.length > 0 ? sn.wikis.map((w) => (
                <tr key={w.wiki} className={w.wiki === sel ? s.selRow : ''}>
                  <td className={s.l}>
                    <button type="button" className={s.linkBtn} onClick={() => choose(w.wiki)} title={w.server}>{w.wiki}</button>
                  </td>
                  <td>{n(w.edits)}</td>
                  <td>{pct(w.edits, sn.edits)}</td>
                  <td>{pct(w.bots, w.edits)}</td>
                </tr>
              )) : <tr><td colSpan={4} className={s.empty}>Waiting for edits.</td></tr>}
            </tbody>
          </table>
        </section>

        <section className={s.col}>
          <div className={s.selHead}>
            <h2 className={s.h2}>One wiki, last 10 minutes</h2>
            <label className={s.selLabel}>
              Wiki
              <select value={sel} onChange={(e) => choose(e.target.value)} className={s.select}>
                {wikiList.map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
            </label>
          </div>
          <p className={s.sub}>
            {sn ? n(sn.sel.edits10) : '0'} edits on {sel}{selRow ? ` (${selRow.server})` : ''} in the window. Articles only below.
          </p>

          <h3 className={s.h3}>Most edited articles</h3>
          <table className={s.table}>
            <thead><tr><th className={s.l}>Article</th><th>Edits</th><th>Net bytes</th></tr></thead>
            <tbody>
              {sn && sn.sel.pages.length > 0 ? sn.sel.pages.map((p) => (
                <tr key={p.title}>
                  <td className={s.l}><a href={p.url} target="_blank" rel="noreferrer">{p.title}</a></td>
                  <td>{p.edits}</td>
                  <td className={p.net > 0 ? s.add : p.net < 0 ? s.cut : ''}>{signed(p.net)}</td>
                </tr>
              )) : <tr><td colSpan={3} className={s.empty}>No article has more than one edit yet.</td></tr>}
            </tbody>
          </table>

          <h3 className={s.h3}>Largest additions</h3>
          <ChangeTable rows={sn?.sel.adds ?? []} now={sn?.now ?? 0} empty="None yet." />
          <h3 className={s.h3}>Largest removals</h3>
          <ChangeTable rows={sn?.sel.cuts ?? []} now={sn?.now ?? 0} empty="None yet." />

          <h3 className={s.h3}>New articles</h3>
          <table className={s.table}>
            <thead><tr><th className={s.l}>Article</th><th>Bytes</th><th>Ago</th></tr></thead>
            <tbody>
              {sn && sn.sel.created.length > 0 ? sn.sel.created.map((r, i) => (
                <tr key={`${r.t}-${i}`}>
                  <td className={s.l}><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a></td>
                  <td>{r.delta !== null ? n(r.delta) : ''}</td>
                  <td>{ago(sn.now, r.t)}</td>
                </tr>
              )) : <tr><td colSpan={3} className={s.empty}>No new articles yet.</td></tr>}
            </tbody>
          </table>
        </section>

        <section className={s.col}>
          <h2 className={s.h2}>Latest 20 edits</h2>
          <p className={s.sub}>All wikis. Links open the diff where there is one.</p>
          <ol className={s.ticker}>
            {sn && sn.ticker.length > 0 ? sn.ticker.map((r, i) => (
              <li key={`${r.t}-${i}`}>
                <span className={s.tWiki}>{r.wiki}</span>
                <a href={r.diff ?? r.url} target="_blank" rel="noreferrer" className={s.tTitle}>{r.title}</a>
                <span className={`${s.tDelta} ${r.delta && r.delta > 0 ? s.add : r.delta && r.delta < 0 ? s.cut : ''}`}>
                  {r.type === 'new' ? 'new' : r.delta !== null ? signed(r.delta) : ''}
                </span>
                {r.bot && <span className={s.tBot}>bot</span>}
              </li>
            )) : <li className={s.empty}>Waiting for edits.</li>}
          </ol>
        </section>
      </div>

      <footer className={s.foot}>
        <p>
          Source: <a href={DOCS} target="_blank" rel="noreferrer">Wikimedia EventStreams</a>, the public{' '}
          <code>recentchange</code> stream at <code>{STREAM}</code>. Edits counts both edits and page creations;
          log entries and category changes appear only in the events total. Byte changes are the difference in page
          length. Bot share uses the bot flag on each account. Nothing is stored; reloading starts the count again.
        </p>
      </footer>
    </div>
  )
}

function ChangeTable({ rows, now, empty }: { rows: Rec[]; now: number; empty: string }) {
  return (
    <table className={`${s.table} ${s.changes}`}>
      <thead><tr><th className={s.l}>Article</th><th>Bytes</th><th>Ago</th></tr></thead>
      <tbody>
        {rows.length > 0 ? rows.map((r, i) => (
          <tr key={`${r.t}-${i}`}>
            <td className={s.l}><a href={r.diff ?? r.url} target="_blank" rel="noreferrer">{r.title}</a></td>
            <td className={(r.delta ?? 0) > 0 ? s.add : s.cut}>{signed(r.delta ?? 0)}</td>
            <td>{ago(now, r.t)}</td>
          </tr>
        )) : <tr><td colSpan={3} className={s.empty}>{empty}</td></tr>}
      </tbody>
    </table>
  )
}
