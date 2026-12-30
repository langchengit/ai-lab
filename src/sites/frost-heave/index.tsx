import { useEffect, useRef, useState } from 'react'
import s from './frost-heave.module.css'
import {
  BIN, DZ, NBIN, NCELL, POST_OUT, SOILS, airTemp, createSim, dateLabel, freezingIndexOf, heave, stepDay,
  type Params, type Sim, type SoilKey, type YearRecord,
} from './model'

const INK = '#1f1b16'
const PAPER = '#f2ede2'
const ICE = '#3a7ca5'
const RED = '#b3261e'
const TIMBER = '#b98c5a'
const FILL: Record<SoilKey, string> = { gravel: '#e2d6bd', sand: '#e9d9ad', silt: '#d9cbb0', clay: '#c9b499' }
const SHOW = 2.4 // m of soil drawn
const AIR = 0.6 // m of air drawn
const SPEEDS = [{ label: 'Slow', d: 12 }, { label: 'Fast', d: 45 }, { label: 'Very fast', d: 180 }]
const SOIL_ORDER: SoilKey[] = ['gravel', 'sand', 'silt', 'clay']

interface Readout { year: number; date: string; air: number; frost: number; heave: number; rise: number; left: number; lens: number; out: boolean; outYear: number; snow: number }

function makePattern(ctx: CanvasRenderingContext2D, soil: SoilKey) {
  const c = document.createElement('canvas')
  c.width = 24; c.height = 24
  const g = c.getContext('2d')
  if (!g) return null
  g.fillStyle = FILL[soil]
  g.fillRect(0, 0, 24, 24)
  g.strokeStyle = 'rgba(60,44,30,0.55)'
  g.fillStyle = 'rgba(60,44,30,0.6)'
  g.lineWidth = 1
  if (soil === 'gravel') {
    for (const [x, y, r] of [[5, 6, 3.2], [16, 4, 2.2], [13, 15, 3.6], [3, 18, 2], [21, 19, 2.6]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke() }
  } else if (soil === 'sand') {
    for (const [x, y] of [[3, 3], [11, 6], [19, 2], [7, 12], [16, 13], [2, 19], [12, 20], [21, 17]]) g.fillRect(x, y, 1.6, 1.6)
  } else if (soil === 'silt') {
    for (const [x, y] of [[2, 4], [14, 4], [8, 12], [20, 12], [2, 20], [14, 20]]) { g.beginPath(); g.moveTo(x, y + 0.5); g.lineTo(x + 6, y + 0.5); g.stroke() }
    for (const [x, y] of [[11, 8], [4, 16], [17, 16]]) g.fillRect(x, y, 1.4, 1.4)
  } else {
    g.beginPath()
    for (let k = -24; k < 48; k += 8) { g.moveTo(k, 24); g.lineTo(k + 24, 0) }
    g.stroke()
  }
  return ctx.createPattern(c, 'repeat')
}

function fitCanvas(cv: HTMLCanvasElement) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const w = cv.clientWidth, h = cv.clientHeight
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
  const ctx = cv.getContext('2d')
  ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
  return { ctx, w, h }
}

const sum = new Float64Array(NBIN + 1)

// a label on a paper patch so it stays legible over hatching
function tag(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, align: CanvasTextAlign = 'left') {
  ctx.font = '11px "IBM Plex Mono", monospace'
  const tw = ctx.measureText(text).width
  const x0 = align === 'right' ? x - tw : x
  ctx.fillStyle = PAPER
  ctx.fillRect(x0 - 3, y - 10, tw + 6, 14)
  ctx.fillStyle = color
  ctx.textAlign = 'left'
  ctx.fillText(text, x0, y)
}

function drawSection(cv: HTMLCanvasElement, sim: Sim, pat: CanvasPattern | null) {
  const { ctx, w, h } = fitCanvas(cv)
  if (!ctx) return
  const ax = 46 // depth axis
  const sc = (h - 12) / (SHOW + AIR)
  const Y = (z: number) => 6 + (AIR + z) * sc
  // suffix sums of lens ice: material at depth z is lifted by every lens below it
  sum[NBIN] = 0
  for (let b = NBIN - 1; b >= 0; b--) sum[b] = sum[b + 1] + sim.lens[b]
  const disp = (z: number) => z - sum[Math.max(0, Math.min(NBIN, Math.floor(z / BIN + 1e-9)))]
  const surf = disp(0)

  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, w, h)
  // soil body
  ctx.fillStyle = pat ?? FILL[sim.p.soil]
  ctx.fillRect(ax, Y(surf), w - ax, Y(SHOW) - Y(surf) + 10)

  // saturated soil below the water table
  const wt = sim.p.waterTable
  if (wt < SHOW) {
    ctx.fillStyle = 'rgba(58,124,165,0.13)'
    ctx.fillRect(ax, Y(disp(wt)), w - ax, Y(SHOW) - Y(disp(wt)) + 10)
  }
  // frozen soil, cell by cell
  for (let i = 0; i < NCELL; i++) {
    const z0 = i * DZ
    if (z0 > SHOW) break
    const f = sim.frac[i]
    if (f <= 0) continue
    ctx.fillStyle = `rgba(205,224,236,${0.2 + 0.45 * f})`
    const y0 = Y(disp(z0)), y1 = Y(disp(z0 + DZ))
    ctx.fillRect(ax, y0, w - ax, y1 - y0 + 0.5)
  }
  // ice lenses
  ctx.fillStyle = '#fbfdff'
  ctx.strokeStyle = '#2b5f80'
  ctx.lineWidth = 1
  let deepestLens = -1
  for (let b = 0; b < NBIN; b++) {
    const e = sim.lens[b]
    if (e < 2e-5) continue
    const zb = b * BIN
    if (zb > SHOW) break
    const yTop = Y(zb - sum[b]), yBot = Y(zb - sum[b + 1])
    const hh = Math.max(1.2, yBot - yTop)
    ctx.fillRect(ax, yBot - hh, w - ax, hh)
    ctx.beginPath()
    ctx.moveTo(ax, yBot - hh + 0.5); ctx.lineTo(w, yBot - hh + 0.5)
    ctx.moveTo(ax, yBot - 0.5); ctx.lineTo(w, yBot - 0.5)
    ctx.stroke()
    deepestLens = Math.max(deepestLens, zb)
  }

  // freezing front
  const ff = sim.frostDepth
  if (ff > 0.005 && ff < SHOW) {
    const y = Y(disp(ff))
    ctx.strokeStyle = RED
    ctx.lineWidth = 1.5
    ctx.setLineDash([7, 4])
    ctx.beginPath(); ctx.moveTo(ax, y); ctx.lineTo(w, y); ctx.stroke()
    ctx.setLineDash([])
  }

  // water table symbol
  if (wt < SHOW) {
    const y = Y(disp(wt))
    ctx.strokeStyle = ICE
    ctx.lineWidth = 1
    ctx.setLineDash([3, 3])
    ctx.beginPath(); ctx.moveTo(ax, y); ctx.lineTo(w, y); ctx.stroke()
    ctx.setLineDash([])
    const tx = w - 34
    ctx.fillStyle = PAPER
    ctx.beginPath(); ctx.moveTo(tx - 7, y - 11); ctx.lineTo(tx + 7, y - 11); ctx.lineTo(tx, y); ctx.closePath(); ctx.fill()
    ctx.stroke()
    ctx.beginPath(); ctx.moveTo(tx - 6, y + 4); ctx.lineTo(tx + 6, y + 4); ctx.moveTo(tx - 3, y + 7); ctx.lineTo(tx + 3, y + 7); ctx.stroke()
  }

  // water drawn up to the growing lens
  if (sim.growing && sim.lastLensDepth > 0) {
    const yA = Y(Math.min(SHOW, disp(wt)) - 0.02), yB = Y(disp(sim.lastLensDepth)) + 6
    if (yA - yB > 24) {
      ctx.strokeStyle = ICE
      ctx.fillStyle = ICE
      ctx.lineWidth = 1.5
      for (const fx of [0.7, 0.82]) {
        const x = ax + (w - ax) * fx
        ctx.beginPath(); ctx.moveTo(x, yA); ctx.lineTo(x, yB + 7); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(x - 4, yB + 8); ctx.lineTo(x + 4, yB + 8); ctx.lineTo(x, yB); ctx.closePath(); ctx.fill()
      }
    }
  }

  // air
  ctx.fillStyle = PAPER
  ctx.fillRect(ax, 0, w - ax, Y(surf))
  // original ground datum
  ctx.strokeStyle = 'rgba(31,27,22,0.55)'
  ctx.lineWidth = 1
  ctx.setLineDash([2, 3])
  ctx.beginPath(); ctx.moveTo(ax - 6, Y(0)); ctx.lineTo(w, Y(0)); ctx.stroke()
  ctx.setLineDash([])
  // snow
  if (sim.snowNow > 0.005) {
    const ys = Y(surf - sim.snowNow)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(ax, ys, w - ax, Y(surf) - ys)
    ctx.strokeStyle = INK
    ctx.beginPath(); ctx.moveTo(ax, ys + 0.5); ctx.lineTo(w, ys + 0.5); ctx.stroke()
    ctx.fillStyle = 'rgba(31,27,22,0.35)'
    for (let x = ax + 7; x < w; x += 17) for (let k = 0; k < 3; k++) {
      const yy = ys + ((x * 7 + k * 13) % Math.max(2, Y(surf) - ys - 2)) + 1
      if (yy < Y(surf) - 1) ctx.fillRect(x + k * 5, yy, 1.2, 1.2)
    }
  }
  // ground line with the usual surface ticks
  const yg = Y(surf)
  ctx.strokeStyle = INK
  ctx.lineWidth = 2
  ctx.beginPath(); ctx.moveTo(ax, yg); ctx.lineTo(w, yg); ctx.stroke()
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let x = ax + 4; x < w; x += 9) { ctx.moveTo(x, yg); ctx.lineTo(x + 5, yg + 6) }
  ctx.stroke()

  // post
  const pw = Math.max(16, 0.1 * sc)
  const px = ax + (w - ax) * 0.36
  const tip = sim.p.embed - sim.postRise
  const yTip = Y(disp(Math.max(0, tip)))
  // last winter's gap under the tip, and older gaps filled by slumped soil
  const oldTip = Y(sim.p.embed)
  const gapTop = yTip, gapBot = Y(Math.min(sim.p.embed, tip + sim.winterGain))
  if (oldTip > gapBot + 0.5) {
    ctx.fillStyle = '#efe6d3'
    ctx.fillRect(px, gapBot, pw, oldTip - gapBot)
    ctx.strokeStyle = 'rgba(60,44,30,0.6)'
    ctx.beginPath()
    for (let k = -pw; k < oldTip - gapBot; k += 5) { ctx.moveTo(px, gapBot + k); ctx.lineTo(px + pw, gapBot + k + pw) }
    ctx.save(); ctx.beginPath(); ctx.rect(px, gapBot, pw, oldTip - gapBot); ctx.clip()
    ctx.beginPath()
    for (let k = -pw; k < oldTip - gapBot + pw; k += 5) { ctx.moveTo(px, gapBot + k); ctx.lineTo(px + pw, gapBot + k - pw) }
    ctx.stroke(); ctx.restore()
    ctx.strokeStyle = INK
    ctx.setLineDash([2, 2])
    ctx.strokeRect(px + 0.5, gapBot, pw - 1, oldTip - gapBot)
    ctx.setLineDash([])
  }
  if (gapBot - gapTop > 0.8) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(px, gapTop, pw, gapBot - gapTop)
    ctx.strokeStyle = INK
    ctx.strokeRect(px + 0.5, gapTop, pw - 1, gapBot - gapTop)
  }
  if (!sim.postOut) {
    ctx.fillStyle = TIMBER
    ctx.fillRect(px, 0, pw, yTip)
    ctx.strokeStyle = 'rgba(70,45,20,0.55)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (const f of [0.3, 0.55, 0.78]) { ctx.moveTo(px + pw * f, 0); ctx.lineTo(px + pw * f, yTip) }
    ctx.stroke()
    ctx.strokeStyle = INK
    ctx.lineWidth = 1.5
    ctx.strokeRect(px + 0.75, -2, pw - 1.5, yTip + 1.25)
    // paint mark made at the original ground level when the post was set
    const ym = Y(-sim.postRise)
    ctx.fillStyle = RED
    ctx.fillRect(px, ym - 2, pw, 4)
  } else {
    // a jacked post that has fallen over
    ctx.save()
    ctx.translate(px, yg)
    const len = Math.min(w - px - 10, 1.4 * sc)
    ctx.fillStyle = TIMBER
    ctx.fillRect(0, -pw, len, pw)
    ctx.strokeStyle = INK
    ctx.lineWidth = 1.5
    ctx.strokeRect(0, -pw, len, pw)
    ctx.restore()
  }

  // depth axis
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, ax, h)
  ctx.strokeStyle = INK
  ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(ax - 0.5, Y(0)); ctx.lineTo(ax - 0.5, h); ctx.stroke()
  ctx.font = '11px "IBM Plex Mono", monospace'
  ctx.textAlign = 'right'
  ctx.fillStyle = INK
  for (let z = 0; z <= SHOW + 1e-6; z += 0.1) {
    const y = Y(z)
    const major = Math.round(z * 10) % 5 === 0
    ctx.beginPath(); ctx.moveTo(ax - (major ? 9 : 5), y); ctx.lineTo(ax, y); ctx.stroke()
    if (major && z > 0) ctx.fillText(z.toFixed(1), ax - 12, y + 4)
  }
  ctx.fillText('0', ax - 12, Y(0) + 4)
  ctx.textAlign = 'left'
  ctx.fillText('m', 6, Y(0.25))

  // labels
  const lx = px + pw + 10
  if (!sim.postOut) {
    const ym = Y(-sim.postRise)
    const ly = Math.max(16, Math.min(ym - 30, yg - 60))
    ctx.strokeStyle = INK
    ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(px + pw, ym); ctx.lineTo(lx - 2, ly + 8); ctx.stroke()
    tag(ctx, 'paint mark at', lx, ly - 4, INK)
    tag(ctx, 'original ground', lx, ly + 9, INK)
  }
  if (ff > 0.005 && ff < SHOW) tag(ctx, 'frost line 0 °C', w - 8, Y(disp(ff)) + 15, RED, 'right')
  if (deepestLens >= 0 && w > 330) tag(ctx, 'ice lenses', ax + 8, Y(disp(deepestLens)) + 16, '#2b5f80')
  if (wt < SHOW) tag(ctx, 'water table', w - 50, Y(disp(wt)) + 16, ICE, 'right')
  if (!sim.postOut && tip > 0.05) tag(ctx, gapBot - gapTop > 2 ? 'void under tip' : 'post tip', lx, yTip + 4, INK)
}

function drawProfile(cv: HTMLCanvasElement, sim: Sim) {
  const { ctx, w, h } = fitCanvas(cv)
  if (!ctx) return
  const l = 36, r = w - 10, t = 26, b = h - 26
  const tMin = -20, tMax = 20
  const X = (T: number) => l + ((Math.max(tMin, Math.min(tMax, T)) - tMin) / (tMax - tMin)) * (r - l)
  const Y = (z: number) => t + (z / SHOW) * (b - t)
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = 'rgba(31,27,22,0.18)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let T = -20; T <= 20; T += 5) { ctx.moveTo(X(T) + 0.5, t); ctx.lineTo(X(T) + 0.5, b) }
  for (let z = 0; z <= SHOW + 1e-6; z += 0.5) { ctx.moveTo(l, Y(z) + 0.5); ctx.lineTo(r, Y(z) + 0.5) }
  ctx.stroke()
  // frozen band
  if (sim.frostDepth > 0.005) {
    ctx.fillStyle = 'rgba(58,124,165,0.12)'
    ctx.fillRect(l, Y(0), r - l, Y(Math.min(SHOW, sim.frostDepth)) - Y(0))
  }
  ctx.strokeStyle = RED
  ctx.lineWidth = 1
  ctx.beginPath(); ctx.moveTo(X(0) + 0.5, t); ctx.lineTo(X(0) + 0.5, b); ctx.stroke()
  // coldest so far this year
  ctx.strokeStyle = ICE
  ctx.setLineDash([4, 3])
  ctx.beginPath()
  let started = false
  for (let i = 0; i < NCELL; i++) {
    const z = (i + 0.5) * DZ
    if (z > SHOW) break
    if (sim.minT[i] > 90) continue
    if (!started) { ctx.moveTo(X(sim.minT[i]), Y(z)); started = true } else ctx.lineTo(X(sim.minT[i]), Y(z))
  }
  ctx.stroke()
  ctx.setLineDash([])
  // now
  const ta = airTemp(sim.p, sim.day % 365)
  ctx.strokeStyle = INK
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(X(sim.T[0]), Y(0))
  for (let i = 0; i < NCELL; i++) {
    const z = (i + 0.5) * DZ
    if (z > SHOW) break
    ctx.lineTo(X(sim.T[i]), Y(z))
  }
  ctx.stroke()
  // air temperature marker
  ctx.fillStyle = INK
  ctx.beginPath(); ctx.moveTo(X(ta), t - 2); ctx.lineTo(X(ta) - 5, t - 10); ctx.lineTo(X(ta) + 5, t - 10); ctx.closePath(); ctx.fill()
  ctx.font = '10px "IBM Plex Mono", monospace'
  ctx.textAlign = 'center'
  for (const T of [-20, -10, 0, 10, 20]) ctx.fillText(String(T), X(T), b + 14)
  ctx.fillText('°C', (l + r) / 2, b + 24)
  ctx.textAlign = 'right'
  for (let z = 0.5; z <= SHOW + 1e-6; z += 0.5) ctx.fillText(z.toFixed(1), l - 5, Y(z) + 3)
  const right = X(ta) > r - 40
  ctx.textAlign = right ? 'right' : 'left'
  ctx.fillText('air', right ? X(ta) - 8 : X(ta) + 8, t - 6)
}

function Chart({ hist, embed, width }: { hist: YearRecord[]; embed: number; width: number }) {
  const W = Math.max(300, width), H = 220, l = 44, r = 12, t = 14, b = 34
  const shown = hist.slice(-30)
  const n = Math.max(10, shown.length)
  const maxV = Math.max(10, ...shown.map((h) => h.postRise * 100), ...shown.map((h) => h.maxHeave * 100))
  const top = Math.ceil(maxV / 5) * 5
  const X = (i: number) => l + ((i + 0.5) / n) * (W - l - r)
  const Y = (v: number) => H - b - (v / top) * (H - t - b)
  const bw = Math.max(3, ((W - l - r) / n) * 0.55)
  const ticks: number[] = []
  const stepV = top > 40 ? 10 : 5
  for (let v = 0; v <= top; v += stepV) ticks.push(v)
  const outLine = (embed - POST_OUT) * 100
  return (
    <svg className={s.chart} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Post rise by year, ${shown.length} years so far`}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={l} x2={W - r} y1={Y(v)} y2={Y(v)} stroke={INK} strokeOpacity={v === 0 ? 1 : 0.15} />
          <text x={l - 6} y={Y(v) + 4} textAnchor="end" className={s.tick}>{v}</text>
        </g>
      ))}
      <text x={6} y={t + 4} className={s.tick}>cm</text>
      {outLine <= top && <g><line x1={l} x2={W - r} y1={Y(outLine)} y2={Y(outLine)} stroke={RED} strokeDasharray="5 4" /><text x={W - r} y={Y(outLine) - 5} textAnchor="end" className={s.tickRed}>post falls over</text></g>}
      {shown.map((h, i) => (
        <g key={h.year}>
          <rect x={X(i) - bw / 2} y={Y(Math.max(0, h.postRise * 100))} width={bw} height={Math.max(0, Y(0) - Y(Math.max(0, h.postRise * 100)))} fill="#6b4226" />
          <line x1={X(i) - bw / 2 - 2} x2={X(i) + bw / 2 + 2} y1={Y(h.maxHeave * 100)} y2={Y(h.maxHeave * 100)} stroke={ICE} strokeWidth={2} />
          {(n <= 15 || h.year % 5 === 0) && <text x={X(i)} y={H - b + 16} textAnchor="middle" className={s.tick}>{h.year}</text>}
        </g>
      ))}
      {shown.length === 0 && <text x={(l + W - r) / 2} y={t + 34} textAnchor="middle" className={s.tick}>The first bar comes at the end of year 1.</text>}
      <text x={(l + W - r) / 2} y={H - 4} textAnchor="middle" className={s.tick}>year</text>
    </svg>
  )
}

export default function FrostHeave() {
  const [soil, setSoil] = useState<SoilKey>('silt')
  const [waterTable, setWaterTable] = useState(1.5)
  const [coldMonth, setColdMonth] = useState(-10)
  const [snow, setSnow] = useState(0.1)
  const [embed, setEmbed] = useState(1.2)
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [resetN, setResetN] = useState(0)
  const [hist, setHist] = useState<YearRecord[]>([])
  const [ro, setRo] = useState<Readout | null>(null)
  const [chartW, setChartW] = useState(800)
  const chartRef = useRef<HTMLElement>(null)

  const secRef = useRef<HTMLCanvasElement>(null)
  const profRef = useRef<HTMLCanvasElement>(null)
  const simRef = useRef<Sim | null>(null)
  const live = useRef({ playing, speed, waterTable, coldMonth, snow })
  useEffect(() => { live.current = { playing, speed, waterTable, coldMonth, snow } }, [playing, speed, waterTable, coldMonth, snow])

  useEffect(() => {
    const el = chartRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setChartW(Math.round(el.clientWidth)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setPlaying(false)
  }, [])

  // a new soil, post depth or a reset starts a new column
  useEffect(() => {
    const L = live.current
    const p: Params = { soil, embed, waterTable: L.waterTable, coldMonth: L.coldMonth, snow: L.snow }
    simRef.current = createSim(p)
    setHist([])
  }, [soil, embed, resetN])

  useEffect(() => {
    const sec = secRef.current, prof = profRef.current
    if (!sec || !prof) return
    const ctx = sec.getContext('2d')
    let pat: CanvasPattern | null = null
    let patSoil: SoilKey | null = null
    let raf = 0, last = performance.now(), acc = 0, lastRo = 0, lastYears = -1
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const sim = simRef.current
      if (!sim || !ctx) return
      const dt = Math.min(1 / 30, (now - last) / 1000)
      last = now
      const L = live.current
      sim.p.waterTable = L.waterTable
      sim.p.coldMonth = L.coldMonth
      sim.p.snow = L.snow
      if (L.playing) {
        acc += dt * SPEEDS[L.speed].d
        let n = 0
        while (acc >= 1 && n < 8) { stepDay(sim); acc -= 1; n++ }
        if (n === 8) acc = 0
      }
      if (patSoil !== sim.p.soil) { pat = makePattern(ctx, sim.p.soil); patSoil = sim.p.soil }
      drawSection(sec, sim, pat)
      drawProfile(prof, sim)
      if (now - lastRo > 120) {
        lastRo = now
        setRo({
          year: sim.year, date: dateLabel(sim.day), air: airTemp(sim.p, sim.day % 365), frost: sim.frostDepth, heave: heave(sim),
          rise: sim.postRise, left: sim.p.embed - sim.postRise, lens: sim.growing ? sim.lastLensDepth : -1, out: sim.postOut, outYear: sim.outYear, snow: sim.snowNow,
        })
      }
      if (sim.history.length !== lastYears) { lastYears = sim.history.length; setHist(sim.history.slice()) }
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  const fi = freezingIndexOf({ soil, waterTable, coldMonth, snow, embed })
  const cm = (m: number) => `${(m * 100).toFixed(1)} cm`
  const sl = SOILS[soil]
  const status = !ro ? '' : ro.out ? `The post has heaved out of the ground in year ${ro.outYear}. Press Reset to set a new one.`
    : ro.lens >= 0 ? `Ice lens growing at ${(ro.lens * 100).toFixed(0)} cm, fed by water from the water table.`
    : ro.frost > 0.005 ? (ro.air > 0 ? 'Thawing. Melted lens water drains away and the ground settles.' : 'Ground frozen. No lens growth right now.')
    : 'Ground unfrozen.'

  return (
    <div className={s.page}>
      <div className={s.wrap}>
        <header className={s.head}>
          <p className={s.kicker}>Plate 7 &middot; Seasonal frost in a soil column</p>
          <h1 className={s.h1}>Frost Heave</h1>
          <p className={s.lede}>
            A fence post set in wet ground, run through winter after winter. As the cold goes down, water is pulled up to the freezing front and
            freezes into lenses of clean ice that push the ground up. The frozen soil grips the post and takes it along. In spring the ground settles
            but the post stays a little higher, so it climbs year by year.
          </p>
        </header>

        <div className={s.grid}>
          <section className={s.controls} aria-label="Settings">
            <fieldset className={s.field}>
              <legend>Soil</legend>
              <div className={s.seg}>
                {SOIL_ORDER.map((k) => (
                  <button key={k} type="button" aria-pressed={soil === k} onClick={() => setSoil(k)}>{SOILS[k].name}</button>
                ))}
              </div>
              <p className={s.note}>Corps of Engineers frost group <b>{sl.group}</b>. {soil === 'gravel' ? 'Clean gravel drains and does not heave.' : soil === 'silt' ? 'Silt pulls water fast and far: the worst case.' : soil === 'clay' ? 'Clay pulls hard but lets water through slowly.' : 'A little silt in the sand gives a little heave.'}</p>
            </fieldset>
            <div className={s.ctl}>
              <label htmlFor="fh-cold">Coldest month, mean air <output>{coldMonth} °C</output></label>
              <input id="fh-cold" type="range" min={-15} max={-2} step={1} value={coldMonth} onChange={(e) => setColdMonth(+e.target.value)} />
              <span className={s.note}>Freezing index about {Math.round(fi)} °C·days</span>
            </div>
            <div className={s.ctl}>
              <label htmlFor="fh-snow">Snow cover <output>{Math.round(snow * 100)} cm</output></label>
              <input id="fh-snow" type="range" min={0} max={0.6} step={0.05} value={snow} onChange={(e) => setSnow(+e.target.value)} />
            </div>
            <div className={s.ctl}>
              <label htmlFor="fh-wt">Water table depth <output>{waterTable.toFixed(1)} m</output></label>
              <input id="fh-wt" type="range" min={0.5} max={4} step={0.1} value={waterTable} onChange={(e) => setWaterTable(+e.target.value)} />
            </div>
            <div className={s.ctl}>
              <label htmlFor="fh-embed">Post set in the ground <output>{embed.toFixed(1)} m</output></label>
              <input id="fh-embed" type="range" min={0.6} max={2} step={0.1} value={embed} onChange={(e) => setEmbed(+e.target.value)} />
              <span className={s.note}>Changing soil or post depth starts over.</span>
            </div>
            <div className={s.run}>
              <button type="button" className={s.primary} onClick={() => setPlaying((v) => !v)}>{playing ? 'Pause' : 'Run'}</button>
              <button type="button" onClick={() => setResetN((n) => n + 1)}>Reset</button>
            </div>
            <div className={s.seg} role="group" aria-label="Speed">
              {SPEEDS.map((sp, i) => <button key={sp.label} type="button" aria-pressed={speed === i} onClick={() => setSpeed(i)}>{sp.label}</button>)}
            </div>
          </section>

          <figure className={s.fig}>
            <canvas ref={secRef} className={s.section} aria-label="Cut-away section of the soil column with the post, frozen ground and ice lenses" role="img" />
            <figcaption><b>Fig. 1</b> Section through the column, depth in metres. Pale tint: frozen soil. White bands: ice lenses, drawn to scale. Red line on the post: where the ground was when it was set.</figcaption>
          </figure>

          <aside className={s.side}>
            <dl className={s.read}>
              <div><dt>Year</dt><dd>{ro?.year ?? 1}</dd></div>
              <div><dt>Date</dt><dd>{ro?.date ?? '1 Aug'}</dd></div>
              <div><dt>Air</dt><dd>{ro ? ro.air.toFixed(1) : '0'} °C</dd></div>
              <div><dt>Snow</dt><dd>{ro ? Math.round(ro.snow * 100) : 0} cm</dd></div>
              <div><dt>Frost depth</dt><dd>{ro ? cm(ro.frost) : '0 cm'}</dd></div>
              <div><dt>Ground heave</dt><dd>{ro ? cm(ro.heave) : '0 cm'}</dd></div>
              <div><dt>Post raised</dt><dd className={s.big}>{ro ? cm(ro.rise) : '0 cm'}</dd></div>
              <div><dt>Still buried</dt><dd>{ro ? (ro.out ? 'none' : `${ro.left.toFixed(2)} m`) : ''}</dd></div>
            </dl>
            <p className={s.status} aria-live="polite">{status}</p>
            <figure className={s.profFig}>
              <canvas ref={profRef} className={s.profile} role="img" aria-label="Ground temperature against depth" />
              <figcaption><b>Fig. 2</b> Temperature against depth. Solid: now. Dashed: coldest so far this year. Arrow: air.</figcaption>
            </figure>
          </aside>
        </div>

        <figure className={s.chartFig} ref={chartRef}>
          <Chart hist={hist} embed={embed} width={chartW} />
          <figcaption><b>Fig. 3</b> Brown bars: how far the post has risen at the end of each year. Blue ticks: the largest ground heave that winter.</figcaption>
        </figure>

        <section className={s.notes}>
          <div>
            <h2>The model</h2>
            <ul>
              <li>The column is 4 m of soil in 5 cm cells. Heat flows by conduction, ten-minute steps, and freezing pore water gives up its latent heat, so the cold front slows as it goes down.</li>
              <li>Air follows a yearly cosine from +20 °C in July to the coldest-month mean you set. Snow sits on top as an insulating layer from the first weeks of frost until the air warms.</li>
              <li>At the freezing front, water is drawn up at a rate set by the soil's segregation potential times the temperature gradient in the frozen layer, capped by how fast the soil can bring water up from the water table. That water freezes into a lens and its latent heat holds the front back, which is why lenses grow thickest where the front stalls.</li>
              <li>When frozen soil grips more of the post than the unfrozen soil below can hold, the post rises with the ground. Soil slumps into the gap under the tip, so after thaw it keeps 85% of that winter's lift.</li>
            </ul>
          </div>
          <div>
            <h2>What it leaves out</h2>
            <ul>
              <li>Soil values (conductivity, water content, segregation potential, grip) are typical textbook magnitudes picked by hand, not measured for any site.</li>
              <li>No unfrozen water below 0 °C, no overburden pressure on the lenses, no drainage or rain, and the same weather every year.</li>
              <li>The frost groups are a loose match: the Corps of Engineers classes soils by the share of grains finer than 0.02 mm, from NFS (not frost susceptible) through F1 to F4, with silts in F4, the worst group.</li>
            </ul>
            <p className={s.src}>
              Sources: US Army Corps of Engineers frost design groups, in <a href="https://www.wbdg.org/FFC/DOD/UFC/ufc_3_250_01_2016.pdf" target="_blank" rel="noreferrer">UFC 3-250-01, Pavement design for roads and parking areas</a>;
              Konrad and Morgenstern, <a href="https://doi.org/10.1139/t81-059" target="_blank" rel="noreferrer">The segregation potential of a freezing soil</a>, Canadian Geotechnical Journal, 1981;{' '}
              <a href="https://en.wikipedia.org/wiki/Frost_heaving" target="_blank" rel="noreferrer">Frost heaving</a> on Wikipedia.
            </p>
          </div>
        </section>
      </div>
    </div>
  )
}
