import { useEffect, useId, useMemo, useRef, useState } from 'react'
import s from './righting-arm.module.css'
import { HULLS, analyse, curveFacts, equilibrium, float, gzAt, netArm, rot, type Pt } from './hydro.ts'

const G = 9.81
const TIME_SCALE = 4 // the roll runs four times faster than life
const ZETA = 0.12 // roll damping ratio

const fmt = (v: number, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '-')
const side = (deg: number) => (Math.abs(deg) < 0.05 ? 'upright' : deg > 0 ? 'starboard' : 'port')

export default function RightingArm() {
  const [hullId, setHullId] = useState('box')
  const hull = HULLS.find((h) => h.id === hullId)!
  const [T, setT] = useState(hull.tDef)
  const [KG, setKG] = useState(hull.kgDef)
  const [loadPct, setLoadPct] = useState(4)
  const [y, setY] = useState(2.5)
  const [slack, setSlack] = useState(false)
  const [tankB, setTankB] = useState(5)
  const [hold, setHold] = useState(false)
  const [holdDeg, setHoldDeg] = useState(20)
  const [live, setLive] = useState({ deg: 0, capsized: false })
  const [narrow, setNarrow] = useState(false)
  const CW = narrow ? 440 : 720
  const chartX = (d: number) => CL + (d / 90) * (CW - CL - CR)

  const pickHull = (id: string) => {
    const h = HULLS.find((x) => x.id === id)!
    setHullId(id)
    setT(h.tDef)
    setKG(h.kgDef)
    setY((v) => Math.max(-4.5, Math.min(4.5, v)))
    setTankB((v) => Math.min(v, h.tank.maxB))
  }

  const tB = Math.min(tankB, hull.tank.maxB)
  const an = useMemo(
    () => analyse({ hull, T, KG, load: loadPct / 100, y, slack, tankB: tB }),
    [hull, T, KG, loadPct, y, slack, tB],
  )
  const facts = useMemo(() => curveFacts(an.table), [an])
  const eq = useMemo(() => equilibrium(an.table, an.tcg, an.GM), [an])

  const cvRef = useRef<HTMLCanvasElement>(null)
  const markRef = useRef<SVGLineElement>(null)
  const kick = useRef(0)
  const resetReq = useRef(0)
  const cfg = useRef({ an, eq, hull, hold, holdDeg, tB, slack, y, loadPct, chartX })
  useEffect(() => { cfg.current = { an, eq, hull, hold, holdDeg, tB, slack, y, loadPct, chartX } })

  useEffect(() => {
    const mq = matchMedia('(max-width: 600px)')
    const on = () => setNarrow(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  // ---------- section canvas and roll dynamics ----------
  useEffect(() => {
    const cv = cvRef.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const mq = matchMedia('(prefers-reduced-motion: reduce)')
    let reduce = mq.matches
    const onMq = () => { reduce = mq.matches }
    mq.addEventListener('change', onMq)

    let W = 0, H = 0, dpr = 1
    const size = () => {
      const r = cv.getBoundingClientRect()
      dpr = Math.min(2, window.devicePixelRatio || 1)
      W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height))
      cv.width = W * dpr; cv.height = H * dpr
    }
    size()
    const ro = new ResizeObserver(size)
    ro.observe(cv)

    let phi = 0 // degrees
    let om = 0 // deg/s
    let raf = 0, last = performance.now(), lastUi = 0
    let seenKick = kick.current, seenReset = resetReq.current

    const css = getComputedStyle(cv)
    const col = (n: string, f: string) => css.getPropertyValue(n).trim() || f
    const INK = col('--ink', '#171717'), PAPER = col('--paper', '#f3efe4'), NAVY = col('--navy', '#1b2a4a')
    const RED = col('--red', '#b3261e'), RULE = col('--rule', '#d8d1c0')

    const step = (dt: number) => {
      const c = cfg.current
      const k = 0.38 * 10.4 // radius of gyration, m
      const gmEff = Math.max(0.3, Math.abs(c.an.GM))
      const wn = Math.sqrt(G * gmEff) / k
      const net = netArm(c.an.table, c.an.tcg, phi)
      const acc = (G * net) / (k * k) * (180 / Math.PI) * -1 - 2 * ZETA * wn * om
      // net > 0 rights the ship back toward port, so it acts against positive heel
      om += acc * dt
      phi += om * dt
      if (phi > 180) phi -= 360
      if (phi < -180) phi += 360
    }

    const draw = () => {
      const c = cfg.current
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.fillStyle = PAPER
      ctx.fillRect(0, 0, W, H)
      const rad = (phi * Math.PI) / 180
      const f = float(c.hull.poly, c.an.A, rad)
      const sc = Math.min(W / 17, H / 13.2)
      const ox = W / 2, oy = H * 0.52
      const P = ([x, yy]: Pt): [number, number] => [ox + x * sc, oy - (yy - f.h) * sc]

      // graph paper, 1 m squares
      ctx.lineWidth = 1
      ctx.strokeStyle = RULE
      ctx.beginPath()
      for (let gx = ox % sc; gx < W; gx += sc) { ctx.moveTo(Math.round(gx) + 0.5, 0); ctx.lineTo(Math.round(gx) + 0.5, H) }
      for (let gy = oy % sc; gy < H; gy += sc) { ctx.moveTo(0, Math.round(gy) + 0.5); ctx.lineTo(W, Math.round(gy) + 0.5) }
      ctx.stroke()

      // water
      ctx.fillStyle = 'rgba(27,42,74,0.10)'
      ctx.fillRect(0, oy, W, H - oy)
      ctx.strokeStyle = 'rgba(27,42,74,0.35)'
      ctx.beginPath()
      for (let yy = oy + 8; yy < H; yy += 8) { ctx.moveTo(0, yy + 0.5); ctx.lineTo(W, yy + 0.5) }
      ctx.stroke()

      const path = (pts: Pt[]) => {
        ctx.beginPath()
        pts.forEach((p, i) => { const [a, b] = P(p); if (i) ctx.lineTo(a, b); else ctx.moveTo(a, b) })
        ctx.closePath()
      }
      // hull
      path(f.world)
      ctx.fillStyle = PAPER
      ctx.fill()
      // immersed part: diagonal hatch
      ctx.save()
      path(f.sub)
      ctx.clip()
      ctx.fillStyle = 'rgba(27,42,74,0.16)'
      ctx.fillRect(0, 0, W, H)
      ctx.strokeStyle = NAVY
      ctx.globalAlpha = 0.45
      ctx.beginPath()
      for (let d = -H; d < W; d += 7) { ctx.moveTo(d, H); ctx.lineTo(d + H, 0) }
      ctx.stroke()
      ctx.restore()

      // slack tank
      if (c.slack) {
        const tk = c.hull.tank, hb = c.tB / 2
        const tank: Pt[] = [[-hb, tk.y0], [hb, tk.y0], [hb, tk.y1], [-hb, tk.y1]]
        const tw = tank.map((p) => rot(p, rad))
        const liq = float(tank, c.tB * (tk.y1 - tk.y0) * 0.5, rad)
        path(liq.sub)
        ctx.fillStyle = 'rgba(178,38,30,0.22)'
        ctx.fill()
        path(tw)
        ctx.strokeStyle = RED
        ctx.lineWidth = 1
        ctx.setLineDash([4, 3])
        ctx.stroke()
        ctx.setLineDash([])
      }

      path(f.world)
      ctx.strokeStyle = INK
      ctx.lineWidth = 2
      ctx.stroke()

      // deck load
      const deckY = c.hull.depth
      if (c.loadPct > 0) {
        const bw = 0.5 + c.loadPct * 0.08, bh = 0.4 + c.loadPct * 0.05
        path([[c.y - bw / 2, deckY], [c.y + bw / 2, deckY], [c.y + bw / 2, deckY + bh], [c.y - bw / 2, deckY + bh]].map((p) => rot(p as Pt, rad)))
        ctx.fillStyle = INK
        ctx.fill()
      }

      // waterline
      ctx.strokeStyle = NAVY
      ctx.lineWidth = 1.5
      ctx.beginPath(); ctx.moveTo(0, oy + 0.5); ctx.lineTo(W, oy + 0.5); ctx.stroke()
      ctx.font = `11px "IBM Plex Mono", monospace`
      ctx.fillStyle = NAVY
      ctx.textBaseline = 'bottom'
      ctx.textAlign = 'right'
      ctx.fillText('WL', W - 8, oy - 3)

      // centreline (dash-dot)
      const cl0 = P(rot([0, -0.6], rad)), cl1 = P(rot([0, deckY + 2.4], rad))
      ctx.strokeStyle = INK
      ctx.lineWidth = 1
      ctx.setLineDash([10, 3, 2, 3])
      ctx.beginPath(); ctx.moveTo(...cl0); ctx.lineTo(...cl1); ctx.stroke()
      ctx.setLineDash([])

      // G (with the load's offset) and B
      const gBody: Pt = [c.an.tcg, c.an.KGf]
      const gW = rot(gBody, rad)
      const [gx, gy] = P(gW)
      const [bx, by] = P([f.bx, f.by])
      const [, zTop] = P([f.bx, f.h + 9])
      // buoyancy line, vertical through B
      ctx.strokeStyle = NAVY
      ctx.lineWidth = 1
      ctx.setLineDash([3, 3])
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, zTop); ctx.stroke()
      ctx.setLineDash([])
      // weight line, vertical through G
      ctx.strokeStyle = RED
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx, gy + 1.6 * sc); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(gx - 4, gy + 1.6 * sc - 7); ctx.lineTo(gx, gy + 1.6 * sc); ctx.lineTo(gx + 4, gy + 1.6 * sc - 7); ctx.stroke()
      // GZ
      ctx.lineWidth = 3
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(bx, gy); ctx.stroke()
      ctx.lineWidth = 1

      // M: upright metacentre on the centreline
      if (Number.isFinite(c.an.KM) && c.an.KM < 30) {
        const [mx, my] = P(rot([0, c.an.KM], rad))
        ctx.strokeStyle = INK
        ctx.beginPath(); ctx.moveTo(mx - 5, my); ctx.lineTo(mx + 5, my); ctx.stroke()
        ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
        ctx.fillText('M', mx + 8, my)
      }
      // K
      const [kx, ky] = P(rot([0, 0], rad))
      ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'top'
      ctx.fillText('K', kx + 4, ky + 2)

      ctx.fillStyle = NAVY
      ctx.beginPath(); ctx.arc(bx, by, 4.5, 0, Math.PI * 2); ctx.fill()
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle'
      ctx.fillText('B', bx + 8, by)

      // centre of gravity symbol: quartered circle
      const r = 6
      ctx.fillStyle = PAPER
      ctx.beginPath(); ctx.arc(gx, gy, r, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = INK
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.arc(gx, gy, r, -Math.PI / 2, 0); ctx.closePath(); ctx.fill()
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.arc(gx, gy, r, Math.PI / 2, Math.PI); ctx.closePath(); ctx.fill()
      ctx.strokeStyle = INK
      ctx.beginPath(); ctx.arc(gx, gy, r, 0, Math.PI * 2); ctx.stroke()
      ctx.textAlign = 'right'
      ctx.fillText('G', gx - 10, gy)

      const gzV = f.bx - gW[0]
      ctx.fillStyle = RED
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'
      if (Math.abs(gzV) * sc > 24) ctx.fillText(`GZ ${gzV.toFixed(2)} m`, (gx + bx) / 2, gy - 8)

      // heel readout
      ctx.font = `13px "IBM Plex Mono", monospace`
      ctx.fillStyle = INK
      ctx.textAlign = 'right'; ctx.textBaseline = 'top'
      ctx.fillText(`heel ${Math.abs(phi).toFixed(1)}\u00b0 ${side(phi)}`, W - 8, 8)
      if (Math.abs(phi) > 90) {
        ctx.font = `bold 15px "IBM Plex Mono", monospace`
        ctx.fillStyle = RED
        ctx.fillText('CAPSIZED', W - 8, 28)
      }
    }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const c = cfg.current
      const dt = Math.min(1 / 30, (now - last) / 1000) * TIME_SCALE
      last = now
      if (resetReq.current !== seenReset) { seenReset = resetReq.current; phi = 0; om = 0 }
      if (kick.current !== seenKick) { seenKick = kick.current; om += 22 * (phi >= 0 ? 1 : -1) }
      if (c.hold) {
        phi = c.holdDeg; om = 0
      } else if (reduce) {
        phi = c.eq ?? (c.an.tcg >= 0 ? 180 : -180); om = 0
      } else {
        const n = 8
        for (let i = 0; i < n; i++) step(dt / n)
      }
      draw()
      if (markRef.current) {
        const a = Math.abs(phi)
        markRef.current.style.display = a <= 90 ? '' : 'none'
        markRef.current.setAttribute('x1', String(c.chartX(Math.min(90, a))))
        markRef.current.setAttribute('x2', String(c.chartX(Math.min(90, a))))
      }
      if (now - lastUi > 150) {
        lastUi = now
        setLive((p) => (Math.abs(p.deg - phi) > 0.05 || p.capsized !== Math.abs(phi) > 90 ? { deg: phi, capsized: Math.abs(phi) > 90 } : p))
      }
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      mq.removeEventListener('change', onMq)
    }
  }, [])

  // ---------- GZ curve ----------
  const lean = an.tcg < 0 || (an.tcg === 0 && (eq ?? 0) < 0) ? -1 : 1
  const pts: { d: number; gz: number; ha: number }[] = []
  for (let d = 0; d <= 90; d++) pts.push({ d, gz: lean * gzAt(an.table, lean * d), ha: Math.abs(an.tcg) * Math.cos((d * Math.PI) / 180) })
  const yMax = Math.max(0.2, ...pts.map((p) => Math.max(p.gz, p.ha))) * 1.15
  const yMin = Math.max(facts.maxGz > 0.05 ? -0.45 * yMax : -Infinity, Math.min(-0.1 * yMax, ...pts.map((p) => p.gz)) * 1.1)
  const tickStep = niceStep((yMax - yMin) / 5)
  const ticks: number[] = []
  for (let v = Math.ceil(yMin / tickStep) * tickStep; v <= yMax; v += tickStep) ticks.push(+v.toFixed(6))
  const Y = (v: number) => CT + ((yMax - v) / (yMax - yMin)) * (CH - CT - CB)
  const line = (key: 'gz' | 'ha') => pts.map((p, i) => `${i ? 'L' : 'M'}${chartX(p.d).toFixed(1)} ${Y(p[key]).toFixed(1)}`).join(' ')
  const gmEnd = Math.min(yMax, Math.max(yMin, an.GM))
  const gmDeg = an.GM !== 0 ? Math.min(90, (gmEnd / an.GM) * 57.3) : 0
  const eqAbs = eq === null ? null : Math.abs(eq)
  const clipId = 'gzclip' + useId().replace(/[^a-zA-Z0-9]/g, '')

  const crit = [
    { name: 'GM upright', need: '0.15 m', val: an.GM, ok: an.GM >= 0.15, unit: 'm' },
    { name: 'Area under GZ, 0 to 30\u00b0', need: '0.055 m rad', val: facts.a30, ok: facts.a30 >= 0.055, unit: 'm rad' },
    { name: 'Area under GZ, 0 to 40\u00b0', need: '0.090 m rad', val: facts.a40, ok: facts.a40 >= 0.09, unit: 'm rad' },
    { name: 'Area under GZ, 30 to 40\u00b0', need: '0.030 m rad', val: facts.a3040, ok: facts.a3040 >= 0.03, unit: 'm rad' },
    { name: 'GZ at 30\u00b0', need: '0.20 m', val: gzAt(an.table, 30), ok: gzAt(an.table, 30) >= 0.2, unit: 'm' },
    { name: 'Angle of max GZ', need: '25\u00b0', val: facts.maxAt, ok: facts.maxAt >= 25, unit: '\u00b0' },
  ]

  const status = hold
    ? `Held at ${Math.abs(holdDeg).toFixed(0)}\u00b0 ${side(holdDeg)}. Net arm ${fmt(netArm(an.table, an.tcg, holdDeg))} m ${netArm(an.table, an.tcg, holdDeg) * Math.sign(holdDeg || 1) > 0 ? 'pulls her back' : 'pushes her over'}.`
    : eq === null
      ? 'No equilibrium before 90\u00b0. She capsizes.'
      : an.GM < 0 && Math.abs(an.tcg) < 1e-9
        ? `Negative GM. She lolls to ${fmt(Math.abs(eq), 1)}\u00b0 and rests there, to either side.`
        : `Static equilibrium at ${fmt(Math.abs(eq), 1)}\u00b0 ${side(eq)}.`

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Plate 7 &middot; Transverse stability of a ship section</p>
        <h1 className={s.title}>Righting Arm</h1>
        <p className={s.lede}>
          A hull section floats in still water. Set its draught, raise its centre of gravity, move a load across the deck, and
          watch the lever between weight and buoyancy that keeps it upright, or fails to.
        </p>
      </header>

      <main className={s.main}>
        <figure className={s.fig}>
          <canvas ref={cvRef} className={s.cv} role="img" aria-label={`Section of a ${hull.name.toLowerCase()} heeled ${Math.abs(live.deg).toFixed(0)} degrees to ${side(live.deg)}`} />
          <figcaption className={s.cap}>
            <span><svg className={s.key} viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5" fill="var(--paper)" stroke="var(--ink)" /><path d="M6 6V1A5 5 0 0 1 11 6ZM6 6V11A5 5 0 0 1 1 6Z" fill="var(--ink)" /></svg> G, centre of gravity</span>
            <span><i className={s.keyB} aria-hidden="true" /> B, centre of buoyancy</span>
            <span><i className={s.keyZ} aria-hidden="true" /> GZ, righting arm</span>
            <span>M, upright metacentre</span>
          </figcaption>
          <p className={s.status} aria-live="polite">{status}</p>
        </figure>

        <div className={s.panel}>
          <fieldset className={s.hulls}>
            <legend>Hull</legend>
            {HULLS.map((h) => (
              <label key={h.id}>
                <input type="radio" name="hull" checked={hullId === h.id} onChange={() => pickHull(h.id)} />
                {h.name}
              </label>
            ))}
            <p className={s.hint}>{hull.note}</p>
          </fieldset>

          <Slider label="Draught T" unit="m" min={hull.tMin} max={hull.tMax} step={0.1} value={T} onChange={setT} />
          <Slider label="Centre of gravity KG" unit="m" min={0.5} max={hull.depth + 2} step={0.05} value={KG} onChange={setKG} />
          <Slider label="Deck load" unit="% of displacement" min={0} max={15} step={0.5} value={loadPct} onChange={setLoadPct} digits={1} />
          <Slider label="Load position" unit="m from centreline" min={-4.5} max={4.5} step={0.1} value={y} onChange={setY} digits={1} />

          <div className={s.row}>
            <label className={s.check}>
              <input type="checkbox" checked={slack} onChange={(e) => setSlack(e.target.checked)} />
              Half-full slack tank
            </label>
          </div>
          {slack && (
            <Slider label="Tank breadth" unit="m" min={1} max={hull.tank.maxB} step={0.1} value={tB} onChange={setTankB} digits={1} />
          )}

          <div className={s.row}>
            <label className={s.check}>
              <input type="checkbox" checked={hold} onChange={(e) => setHold(e.target.checked)} />
              Hold her at an angle
            </label>
          </div>
          {hold && <Slider label="Held heel" unit="degrees, starboard +" min={-90} max={90} step={1} value={holdDeg} onChange={setHoldDeg} digits={0} />}

          <div className={s.btns}>
            <button type="button" onClick={() => { setHold(false); kick.current++ }}>Push her</button>
            <button type="button" onClick={() => { setHold(false); resetReq.current++ }}>Set upright</button>
          </div>
        </div>
      </main>

      <section className={s.data} aria-label="Hydrostatics">
        <dl className={s.readout}>
          <div><dt>Displacement</dt><dd>{fmt(an.disp, 1)} <small>t/m</small></dd></div>
          <div><dt>KB</dt><dd>{fmt(an.KB)} <small>m</small></dd></div>
          <div><dt>BM = I/V</dt><dd>{fmt(an.BM)} <small>m</small></dd></div>
          <div><dt>KM</dt><dd>{fmt(an.KM)} <small>m</small></dd></div>
          <div><dt>{slack ? 'KG fluid' : 'KG'}</dt><dd>{fmt(an.KGf)} <small>m</small></dd></div>
          <div className={an.GM < 0 ? s.bad : ''}><dt>GM</dt><dd>{fmt(an.GM)} <small>m</small></dd></div>
          <div><dt>Max GZ</dt><dd>{facts.maxGz > 0 ? <>{fmt(facts.maxGz)} <small>m at {facts.maxAt}&deg;</small></> : 'none'}</dd></div>
          <div><dt>Vanishing angle</dt><dd>{facts.avs === null ? 'none' : fmt(facts.avs, 1)} <small>{facts.avs === null ? '' : 'deg'}</small></dd></div>
        </dl>
      </section>

      <section className={s.chartBox}>
        <h2 className={s.h2}>Curve of statical stability</h2>
        <p className={s.small}>
          GZ against heel to {lean > 0 ? 'starboard' : 'port'}, with G on the centreline. The red curve is the heeling arm of the
          shifted load, {fmt(Math.abs(an.tcg), 3)} m &times; cos&nbsp;&phi;. Where they cross, the ship rests.
        </p>
        <svg className={s.chart} viewBox={`0 0 ${CW} ${CH}`} role="img" aria-label={`GZ curve. Maximum ${fmt(facts.maxGz)} metres at ${facts.maxAt} degrees.`}>
          {ticks.map((v) => (
            <g key={v}>
              <line className={v === 0 ? s.axis : s.gridl} x1={CL} x2={CW - CR} y1={Y(v)} y2={Y(v)} />
              <text className={s.tickE} x={CL - 6} y={Y(v) + 4}>{fmtTick(v, tickStep)}</text>
            </g>
          ))}
          {(narrow ? [0, 15, 30, 45, 60, 75, 90] : [0, 10, 20, 30, 40, 50, 60, 70, 80, 90]).map((d) => (
            <g key={d}>
              <line className={s.gridl} x1={chartX(d)} x2={chartX(d)} y1={CT} y2={CH - CB} />
              <text className={s.tickM} x={chartX(d)} y={CH - CB + 16}>{d}&deg;</text>
            </g>
          ))}
          <line className={s.axis} x1={CL} x2={CL} y1={CT} y2={CH - CB} />
          <text className={s.tick} x={CL} y={CT - 8}>GZ, m</text>
          <text className={s.tickE} x={CW - CR} y={CH - 4}>heel &phi;</text>
          {/* GM tangent, reaching GM at one radian */}
          <line className={s.tan} x1={chartX(0)} y1={Y(0)} x2={chartX(gmDeg)} y2={Y(gmEnd)} />
          {an.GM > 0 && an.GM < yMax && (
            <>
              <line className={s.gridl} x1={chartX(57.3)} x2={chartX(57.3)} y1={Y(an.GM)} y2={Y(0)} strokeDasharray="2 3" />
              <text className={s.tick} x={chartX(57.3) + 4} y={Y(an.GM) - 4}>GM at 1 rad</text>
            </>
          )}
          <defs><clipPath id={clipId}><rect x={CL} y={CT - 4} width={CW - CL - CR} height={CH - CB - CT + 4} /></clipPath></defs>
          <g clipPath={`url(#${clipId})`}>
            {an.tcg !== 0 && <path className={s.ha} d={line('ha')} />}
            <path className={s.gz} d={line('gz')} />
          </g>
          {facts.maxGz > 0 && (
            <g>
              <line className={s.maxL} x1={chartX(facts.maxAt)} x2={chartX(facts.maxAt)} y1={Y(facts.maxGz)} y2={Y(0)} />
              <text className={s.tickM} x={chartX(facts.maxAt)} y={Y(facts.maxGz) - 8}>max {fmt(facts.maxGz)}</text>
            </g>
          )}
          {facts.avs !== null && facts.avs <= 90 && (
            <g>
              <circle className={s.dotO} cx={chartX(facts.avs)} cy={Y(0)} r={4} />
              <text className={s.tickM} x={chartX(facts.avs)} y={Y(0) + 18}>vanishing {fmt(facts.avs, 1)}&deg;</text>
            </g>
          )}
          {eqAbs !== null && (
            <g>
              <circle className={s.dotR} cx={chartX(eqAbs)} cy={Y(lean * gzAt(an.table, lean * eqAbs))} r={4.5} />
              <text className={s.tickR} x={chartX(eqAbs) + 8} y={Y(lean * gzAt(an.table, lean * eqAbs)) - 8}>rests {fmt(eqAbs, 1)}&deg;</text>
            </g>
          )}
          <line ref={markRef} className={s.now} x1={CL} x2={CL} y1={CT} y2={CH - CB} />
        </svg>
        {facts.avs !== null && facts.avs > 90 && <p className={s.small}>The curve stays positive past 90&deg;; it vanishes at {fmt(facts.avs, 1)}&deg;.</p>}
        <p className={s.small}>
          Check: GM from the slope of the curve at 0.25&deg; is {fmt(an.gmSlope, 3)} m; KM &minus; KG gives {fmt(an.GM, 3)} m.
        </p>
      </section>

      <section className={s.foot}>
        <h2 className={s.h2}>Intact stability criteria</h2>
        <p className={s.small}>
          The IMO 2008 Intact Stability Code limits for cargo ships, applied to this section as a rough guide. Real ships are
          checked on the whole hull, with the flooding angle as a cut-off.
        </p>
        <table className={s.table}>
          <thead><tr><th scope="col">Criterion</th><th scope="col">Minimum</th><th scope="col">This section</th><th scope="col">Result</th></tr></thead>
          <tbody>
            {crit.map((c) => (
              <tr key={c.name}>
                <td>{c.name}</td>
                <td>{c.need}</td>
                <td>{c.unit === '\u00b0' ? `${c.val}\u00b0` : `${fmt(c.val, 3)} ${c.unit}`}</td>
                <td className={c.ok ? s.pass : s.fail}>{c.ok ? 'pass' : 'fail'}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2 className={s.h2}>The model</h2>
        <ul className={s.notes}>
          <li>A 2D section, one metre of a long ship, rigid and watertight, in still sea water of 1.025 t/m&sup3;.</li>
          <li>
            At each heel angle the waterline height is found by bisection so the clipped, immersed polygon keeps the upright
            area. B is that polygon&rsquo;s centroid. GZ is the horizontal distance from G to the vertical through B.
          </li>
          <li>BM is the waterplane&rsquo;s second moment divided by the immersed area. GM = KB + BM &minus; KG.</li>
          <li>
            Moving a load of w across the deck by y shifts G sideways by w&middot;y/&Delta;, a heeling arm that falls with cos&nbsp;&phi;.
          </li>
          <li>
            A half-full slack tank of breadth b holding oil of 0.85 t/m&sup3; acts as a rise in G of 0.85&middot;b&sup3;/12 over the
            displacement. Its liquid is drawn level, but the correction is the usual small-angle one.
          </li>
          <li>The roll is a damped pendulum driven by GZ, with a radius of gyration of 0.38 of the beam, run at four times real speed.</li>
        </ul>
      </section>
    </div>
  )
}

// chart geometry; the width shrinks on phones so the labels stay readable
const CH = 340, CL = 52, CR = 14, CT = 26, CB = 30
function niceStep(raw: number) {
  const p = 10 ** Math.floor(Math.log10(raw))
  const m = raw / p
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p
}
const fmtTick = (v: number, st: number) => v.toFixed(Math.max(0, -Math.floor(Math.log10(st))))

function Slider(props: { label: string; unit: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; digits?: number }) {
  const { label, unit, min, max, step, value, onChange, digits = 2 } = props
  return (
    <label className={s.slider}>
      <span>
        {label} <em>{unit}</em>
        <b>{value.toFixed(digits)}</b>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}
