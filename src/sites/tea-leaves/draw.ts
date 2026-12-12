// Canvas drawing for Tea Leaves. Called only from effects.
import { BOTTOM, surfaceR, toCup, type Cup, type Match } from './engine.ts'

export const C = {
  paper: '#efe6d0',
  china: '#f8f5ec',
  wall: '#ebe4d4',
  blue: '#2b4b85',
  green: '#1f4a3a',
  rust: '#a1452a',
  tea: '122, 72, 26',
  leaf: '#2e1d10',
}

export interface Geo { s: number; cx: number; cy: number; R: number; Ri: number }

export function geo(s: number): Geo {
  const R = s * 0.355
  return { s, cx: s * 0.465, cy: s * 0.5, R, Ri: R * 0.89 }
}

/** cup units to canvas pixels */
export const px = (g: Geo, x: number, y: number): [number, number] => [g.cx + x * g.Ri, g.cy + y * g.Ri]
/** canvas pixels to cup units */
export const unit = (g: Geo, x: number, y: number): [number, number] => [(x - g.cx) / g.Ri, (y - g.cy) / g.Ri]

function ring(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2)
}

function saucer(ctx: CanvasRenderingContext2D, g: Geo) {
  const { cx, cy, s } = g
  const SR = s * 0.46
  ctx.fillStyle = 'rgba(70, 52, 30, 0.12)'
  ring(ctx, cx + s * 0.012, cy + s * 0.018, SR); ctx.fill()
  ctx.fillStyle = C.china
  ring(ctx, cx, cy, SR); ctx.fill()
  ctx.strokeStyle = C.blue
  ctx.lineWidth = Math.max(1, s * 0.003)
  ctx.stroke()
  // border band: two rules with a running scroll and dots between them
  const a = SR * 0.955, b = SR * 0.875
  ctx.lineWidth = Math.max(1, s * 0.0018)
  ring(ctx, cx, cy, a); ctx.stroke()
  ring(ctx, cx, cy, b); ctx.stroke()
  const n = 36, mid = (a + b) / 2, h = (a - b) * 0.34
  ctx.fillStyle = C.blue
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2
    const t2 = ((i + 0.5) / n) * Math.PI * 2
    // a small hooked scroll
    ctx.beginPath()
    ctx.arc(cx + mid * Math.cos(t), cy + mid * Math.sin(t), h, t + Math.PI * 0.2, t + Math.PI * 1.6)
    ctx.stroke()
    ring(ctx, cx + mid * Math.cos(t2), cy + mid * Math.sin(t2), h * 0.28); ctx.fill()
  }
  // well where the cup sits
  ctx.strokeStyle = 'rgba(43, 75, 133, 0.35)'
  ring(ctx, cx, cy, g.R * 1.1); ctx.stroke()
}

function handle(ctx: CanvasRenderingContext2D, g: Geo) {
  const { cx, cy, R, s } = g
  const hx = cx + R * 1.1, r = R * 0.2, w = R * 0.085
  ctx.lineCap = 'butt'
  ctx.strokeStyle = 'rgba(70, 52, 30, 0.13)'
  ctx.lineWidth = w
  ctx.beginPath(); ctx.arc(hx + s * 0.012, cy + s * 0.018, r, -Math.PI * 0.8, Math.PI * 0.8); ctx.stroke()
  ctx.strokeStyle = C.blue
  ctx.lineWidth = w + Math.max(2, s * 0.004)
  ctx.beginPath(); ctx.arc(hx, cy, r, -Math.PI * 0.8, Math.PI * 0.8); ctx.stroke()
  ctx.strokeStyle = C.china
  ctx.lineWidth = w
  ctx.beginPath(); ctx.arc(hx, cy, r, -Math.PI * 0.82, Math.PI * 0.82); ctx.stroke()
}

function rim(ctx: CanvasRenderingContext2D, g: Geo) {
  const { cx, cy, R, Ri, s } = g
  ctx.fillStyle = 'rgba(70, 52, 30, 0.14)'
  ring(ctx, cx + s * 0.012, cy + s * 0.018, R); ctx.fill()
  ctx.fillStyle = C.china
  ring(ctx, cx, cy, R); ctx.fill()
  ctx.strokeStyle = C.blue
  ctx.lineWidth = Math.max(1.2, s * 0.003)
  ctx.stroke()
  // lip border: rules, lozenges and paired dots, with a scalloped inner edge
  const a = R * 0.975, b = Ri * 1.02
  ctx.lineWidth = Math.max(1, s * 0.0016)
  ring(ctx, cx, cy, a); ctx.stroke()
  const n = 30, mid = (a + b) / 2, h = (a - b) * 0.36
  ctx.fillStyle = C.blue
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2
    const ct = Math.cos(t), st = Math.sin(t)
    const x = cx + mid * ct, y = cy + mid * st
    // lozenge pointing along the rim
    ctx.beginPath()
    ctx.moveTo(x + ct * h, y + st * h)
    ctx.lineTo(x - st * h * 1.7, y + ct * h * 1.7)
    ctx.lineTo(x - ct * h, y - st * h)
    ctx.lineTo(x + st * h * 1.7, y - ct * h * 1.7)
    ctx.closePath(); ctx.fill()
    const t2 = ((i + 0.5) / n) * Math.PI * 2
    for (const k of [-1, 1]) {
      ring(ctx, cx + (mid + k * h * 0.9) * Math.cos(t2), cy + (mid + k * h * 0.9) * Math.sin(t2), h * 0.26); ctx.fill()
    }
    // scallop
    ctx.beginPath()
    ctx.arc(cx, cy, b, t, t + (Math.PI * 2) / n)
    ctx.stroke()
    ctx.beginPath()
    const tm = t + Math.PI / n
    ctx.arc(cx + b * Math.cos(tm), cy + b * Math.sin(tm), (b * Math.PI) / n, tm - Math.PI / 2, tm + Math.PI / 2, true)
    ctx.stroke()
  }
}

function interior(ctx: CanvasRenderingContext2D, g: Geo) {
  const { cx, cy, Ri } = g
  const grd = ctx.createRadialGradient(cx, cy, Ri * BOTTOM, cx, cy, Ri)
  grd.addColorStop(0, C.wall)
  grd.addColorStop(1, '#fbf9f3')
  ctx.fillStyle = grd
  ring(ctx, cx, cy, Ri); ctx.fill()
  // light from the upper left: the far wall on that side sits in shade
  ctx.save()
  ring(ctx, cx, cy, Ri); ctx.clip()
  ctx.fillStyle = 'rgba(60, 50, 40, 0.07)'
  ctx.beginPath()
  ctx.arc(cx, cy, Ri, 0, Math.PI * 2)
  ctx.arc(cx + Ri * 0.09, cy + Ri * 0.09, Ri * 0.97, 0, Math.PI * 2, true)
  ctx.fill('evenodd')
  ctx.restore()
  ctx.strokeStyle = 'rgba(43, 75, 133, 0.22)'
  ctx.lineWidth = 1
  ring(ctx, cx, cy, Ri * BOTTOM); ctx.stroke()
}

function leaf(ctx: CanvasRenderingContext2D, g: Geo, x: number, y: number, rot: number, size: number, color: string) {
  const [X, Y] = px(g, x, y)
  const L = g.Ri * 0.021 * size
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(X, Y, L, L * 0.42, rot, 0, Math.PI * 2)
  ctx.fill()
}

export function drawCup(ctx: CanvasRenderingContext2D, g: Geo, cup: Cup, matches: Match[] | null, motion: boolean) {
  ctx.fillStyle = C.paper
  ctx.fillRect(0, 0, g.s, g.s)
  saucer(ctx, g)
  handle(ctx, g)
  rim(ctx, g)
  interior(ctx, g)

  const { cx, cy, Ri } = g
  const sR = surfaceR(cup.level)
  const wet = cup.level > 0.001
  if (!wet) {
    ctx.fillStyle = `rgba(${C.tea}, 0.14)`
    ring(ctx, cx, cy, Ri * BOTTOM * 1.04); ctx.fill()
  }
  for (const l of cup.leaves) if (!l.float && l.stuck !== 1) leaf(ctx, g, l.x, l.y, l.rot, l.size, C.leaf)

  if (wet) {
    const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, Ri * sR)
    grd.addColorStop(0, `rgba(${C.tea}, 0.86)`)
    grd.addColorStop(1, `rgba(${C.tea}, 0.7)`)
    ctx.fillStyle = grd
    ring(ctx, cx, cy, Ri * sR); ctx.fill()
    ctx.strokeStyle = `rgba(${C.tea}, 0.9)`
    ctx.lineWidth = Math.max(1, g.s * 0.002)
    ctx.stroke()
    // surface streaks show the swirl
    const spin = Math.min(1, Math.abs(cup.omega) / 6)
    if (spin > 0.02 && motion) {
      ctx.strokeStyle = `rgba(255, 240, 210, ${0.08 + 0.22 * spin})`
      ctx.lineWidth = Math.max(1, g.s * 0.0025)
      for (let k = 0; k < 5; k++) {
        const r = Ri * sR * (0.3 + k * 0.14)
        const a0 = cup.angle * (1 - 0.3 * k * 0.14) + k * 1.9
        ctx.beginPath()
        ctx.arc(cx, cy, r, a0, a0 + 0.5 + spin * 0.9 * Math.sign(cup.omega || 1), cup.omega < 0)
        ctx.stroke()
      }
    }
    // window reflection
    ctx.fillStyle = 'rgba(255, 246, 228, 0.16)'
    ctx.beginPath()
    ctx.ellipse(cx - Ri * sR * 0.35, cy - Ri * sR * 0.42, Ri * sR * 0.3, Ri * sR * 0.1, -0.6, 0, Math.PI * 2)
    ctx.fill()
  }
  for (const l of cup.leaves) if (l.float || l.stuck === 1) leaf(ctx, g, l.x, l.y, l.rot, l.size, l.stuck ? '#3b2615' : '#24160b')

  if (matches) drawMatches(ctx, g, matches)
}

function drawMatches(ctx: CanvasRenderingContext2D, g: Geo, matches: Match[]) {
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  matches.forEach((m, i) => {
    ctx.strokeStyle = C.rust
    ctx.lineWidth = Math.max(1.5, g.s * 0.0035)
    if (m.sym.lines.length) {
      for (const line of m.sym.lines) {
        ctx.beginPath()
        line.forEach((p, k) => {
          const [x, y] = toCup(m, p)
          const [X, Y] = px(g, x, y)
          if (k) ctx.lineTo(X, Y); else ctx.moveTo(X, Y)
        })
        ctx.stroke()
      }
    } else {
      ctx.setLineDash([g.s * 0.006, g.s * 0.008])
      const [X, Y] = px(g, m.cx, m.cy)
      ring(ctx, X, Y, Math.max(g.s * 0.02, m.spread * g.Ri * 1.7)); ctx.stroke()
      ctx.setLineDash([])
    }
    // numbered tag beside the sign
    const [X, Y] = px(g, m.cx, m.cy)
    const off = Math.max(g.s * 0.035, m.spread * g.Ri * 1.9)
    const ang = Math.atan2(m.cy, m.cx) || -Math.PI / 2
    const tx = X + Math.cos(ang + 0.9) * off, ty = Y + Math.sin(ang + 0.9) * off
    const tr = g.s * 0.02
    ctx.fillStyle = C.green
    ring(ctx, tx, ty, tr); ctx.fill()
    ctx.fillStyle = C.china
    ctx.font = `${Math.round(tr * 1.25)}px Limelight, Georgia, serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(i + 1), tx, ty + tr * 0.06)
  })
}
