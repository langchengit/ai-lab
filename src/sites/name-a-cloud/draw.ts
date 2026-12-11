import { G, GH, GROUND, GW, GENERA, H, TERMS, W, abbrName, latinName, rng, yOf, type Mask, type Result, type Stroke } from './classify.ts'

export const SERIF = '"IM Fell English", Georgia, serif'
export const TYPE = '"Special Elite", "Courier New", monospace'
const INK = '#2f3b42'
const SEPIA = '#4e3d2c'
const RED = '#a5302a'

type Ctx = CanvasRenderingContext2D

/** Sky plate in logical units (W x H). Labels are optional so the certificate copy stays quiet. */
export function sky(ctx: Ctx, labels: boolean) {
  const g = ctx.createLinearGradient(0, 0, 0, GROUND)
  g.addColorStop(0, '#a9b6bb')
  g.addColorStop(0.7, '#c8cdc6')
  g.addColorStop(1, '#ddd8c6')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  // Overlap of the middle and high levels, 5 to 7 km.
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, yOf(7), W, yOf(5) - yOf(7))
  ctx.clip()
  ctx.strokeStyle = 'rgba(47,59,66,.1)'
  ctx.lineWidth = 1
  for (let x = -H; x < W; x += 9) { ctx.beginPath(); ctx.moveTo(x, yOf(5)); ctx.lineTo(x + 100, yOf(7)); ctx.stroke() }
  ctx.restore()
  // Level lines.
  ctx.strokeStyle = 'rgba(47,59,66,.45)'
  ctx.lineWidth = 1
  ctx.setLineDash([6, 6])
  for (const k of [2, 5, 7, 13]) { ctx.beginPath(); ctx.moveTo(44, yOf(k) + 0.5); ctx.lineTo(W, yOf(k) + 0.5); ctx.stroke() }
  ctx.setLineDash([])
  // Scale.
  ctx.strokeStyle = INK
  ctx.fillStyle = INK
  ctx.beginPath(); ctx.moveTo(40.5, yOf(13.4)); ctx.lineTo(40.5, GROUND); ctx.stroke()
  ctx.font = `15px ${TYPE}`
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (let k = 0; k <= 13; k++) {
    const y = Math.round(yOf(k)) + 0.5
    ctx.beginPath(); ctx.moveTo(k % 2 ? 34 : 30, y); ctx.lineTo(40, y); ctx.stroke()
    if (k % 2 === 0 && k > 0) ctx.fillText(String(k), 27, y)
  }
  ctx.textAlign = 'left'
  ctx.fillText('km', 8, yOf(13.25))
  if (labels) {
    ctx.font = `italic 19px ${SERIF}`
    ctx.textAlign = 'right'
    ctx.fillStyle = 'rgba(47,59,66,.85)'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText('High level, about 5 to 13 km', W - 14, yOf(13) + 24)
    ctx.fillText('Middle level, about 2 to 7 km', W - 14, yOf(5) + 24)
    ctx.fillText('Low level, surface to 2 km', W - 14, yOf(2) + 24)
  }
  // Ground: low hills in sepia.
  const r = rng(7)
  ctx.fillStyle = '#6a5843'
  ctx.beginPath()
  ctx.moveTo(0, H)
  for (let x = 0; x <= W; x += 20) ctx.lineTo(x, GROUND - 4 + Math.sin(x / 140) * 7 + Math.sin(x / 47 + 1) * 3 + r() * 2)
  ctx.lineTo(W, H)
  ctx.fill()
  ctx.fillStyle = '#4e3f2f'
  for (let x = 30; x < W; x += 40 + r() * 70) {
    const y = GROUND - 2 + Math.sin(x / 140) * 7
    ctx.beginPath(); ctx.moveTo(x - 5, y + 2); ctx.lineTo(x, y - 12 - r() * 8); ctx.lineTo(x + 5, y + 2); ctx.fill()
  }
}

export function ink(ctx: Ctx, strokes: Stroke[]) {
  ctx.strokeStyle = SEPIA
  ctx.fillStyle = SEPIA
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const s of strokes) {
    if (s.length === 1) { ctx.beginPath(); ctx.arc(s[0][0], s[0][1], 2.5, 0, Math.PI * 2); ctx.fill(); continue }
    ctx.beginPath()
    s.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.stroke()
  }
}

/** Soft cloud from overlapping circles, darker underneath. Drawn at `scale` px per logical unit into ctx at the current transform. */
export function puff(ctx: Ctx, mask: Mask, genus: string, scale: number, streaks = false) {
  const m = streaks ? { fill: mask.ink, dist: mask.dist } : mask
  const off = document.createElement('canvas')
  off.width = Math.ceil(W * scale)
  off.height = Math.ceil(H * scale)
  const o = off.getContext('2d')
  if (!o) return
  o.scale(scale, scale)
  const thin = streaks || genus === 'Ci' || genus === 'Cs' || genus === 'As'
  const dark = genus === 'Ns' || genus === 'Cb' || genus === 'St'
  // Vertical extent of each column, for shading by height within the cloud.
  let y0 = GH, y1 = 0
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) if (m.fill[y * GW + x]) { y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const span = Math.max(1, y1 - y0) * (streaks ? 4 : 1)
  const hi = dark ? [196, 199, 197] : [250, 247, 238]
  const lo = dark ? [72, 82, 90] : thin ? [176, 184, 188] : [128, 140, 148]
  const tone = (t: number, a = 1) => {
    const c = hi.map((h, i) => Math.round(h + (lo[i] - h) * Math.min(1, Math.max(0, t))))
    return `rgba(${c[0]},${c[1]},${c[2]},${a})`
  }
  const jit = (x: number, y: number) => ((((x * 73856093) ^ (y * 19349663)) >>> 0) % 1000) / 1000
  const top: [number, number, number][] = []
  const inner: [number, number, number][] = []
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < GW && y < GH && m.fill[y * GW + x] === 1
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    if (!on(x, y)) continue
    const d = m.dist[y * GW + x]
    const j = jit(x, y)
    const edge = !on(x, y - 2) || ((!on(x - 2, y) || !on(x + 2, y)) && on(x, y + 2))
    if (streaks) continue
    if (edge && (x * 7 + y) % 3 === 0 && j < 0.8) {
      // Upper edge: puffs make the outline lumpy.
      top.push([(x + 0.5) * G, (y + 0.5) * G + (thin ? 0 : 6), thin ? 4 + j * 4 : 9 + j * 13])
    } else if (d > 2.5 && x % 8 === 0 && y % 8 === 0) {
      inner.push([(x + 0.5) * G + (j - 0.5) * 14, (y + 0.5) * G, Math.min(60, d * G * 0.8) * (0.8 + j * 0.4)])
    }
  }
  // Flat body.
  for (let y = 0; y < GH; y++) {
    const t = (y - y0) / span
    o.fillStyle = tone(0.2 + t * 0.75)
    o.beginPath()
    for (let x = 0; x < GW; x++) if (m.fill[y * GW + x]) { o.moveTo((x + 0.5) * G + G, (y + 0.5) * G); o.arc((x + 0.5) * G, (y + 0.5) * G, G, 0, Math.PI * 2) }
    o.fill()
  }
  const blob = (x: number, y: number, r: number, a: number, b: number, alpha: number) => {
    const t = (y / G - y0) / span
    const g = o.createRadialGradient(x - r * 0.25, y - r * 0.4, r * 0.05, x, y, r)
    g.addColorStop(0, tone(t * 0.6 + a, alpha))
    g.addColorStop(0.7, tone(t * 0.75 + b, alpha * 0.7))
    g.addColorStop(1, tone(t * 0.8 + b, 0))
    o.fillStyle = g
    o.beginPath()
    o.arc(x, y, r, 0, Math.PI * 2)
    o.fill()
  }
  inner.sort((p, q) => p[1] - q[1])
  for (const [x, y, r] of inner) blob(x, y, r, -0.25, 0.1, 0.55)
  top.sort((p, q) => p[1] - q[1])
  for (const [x, y, r] of top) {
    // A solid disc for the lumpy edge, then a soft highlight on it.
    const t = (y / G - y0) / span
    o.fillStyle = tone(0.15 + t * 0.7)
    o.beginPath(); o.arc(x, y, r, 0, Math.PI * 2); o.fill()
    blob(x, y, r, -0.35, 0.05, 0.8)
  }
  ctx.save()
  ctx.globalAlpha = thin ? 0.75 : 0.97
  ctx.filter = `blur(${streaks ? 4 : thin ? 3 : 1.6}px)`
  ctx.drawImage(off, 0, 0, W, H)
  ctx.filter = 'none'
  ctx.restore()
}

export interface Entry { no: string; date: string; strokes: Stroke[] }
export interface Card { entry: Entry; result: Result; name: string; remark: string; mask: Mask; streaks: boolean }

const CW = 1200
const CH = 860

function wrap(ctx: Ctx, text: string, x: number, y: number, w: number, lh: number): number {
  let line = ''
  for (const word of text.split(' ')) {
    const t = line ? `${line} ${word}` : word
    if (ctx.measureText(t).width > w && line) { ctx.fillText(line, x, y); y += lh; line = word } else line = t
  }
  if (line) ctx.fillText(line, x, y)
  return y + lh
}

function field(ctx: Ctx, label: string, value: string, x: number, y: number, w: number, italic = false) {
  ctx.fillStyle = INK
  ctx.font = `15px ${SERIF}`
  ctx.letterSpacing = '1.5px'
  ctx.fillText(label.toUpperCase(), x, y)
  ctx.letterSpacing = '0px'
  ctx.strokeStyle = 'rgba(47,59,66,.5)'
  ctx.setLineDash([2, 3])
  ctx.beginPath(); ctx.moveTo(x, y + 34.5); ctx.lineTo(x + w, y + 34.5); ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = SEPIA
  let size = italic ? 30 : 24
  const face = (n: number) => (italic ? `italic ${n}px ${SERIF}` : `${n}px ${TYPE}`)
  ctx.font = face(size)
  while (size > 12 && ctx.measureText(value).width > w - 4) ctx.font = face(--size)
  ctx.fillText(value, x + 2, y + 29)
}

export function certificate(canvas: HTMLCanvasElement, c: Card) {
  const S = 1.5
  canvas.width = CW * S
  canvas.height = CH * S
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(S, 0, 0, S, 0, 0)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  // Paper with a little foxing.
  ctx.fillStyle = '#f1e9d4'
  ctx.fillRect(0, 0, CW, CH)
  const r = rng(c.entry.strokes.length * 131 + 9)
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = `rgba(150,110,60,${0.03 + r() * 0.05})`
    ctx.beginPath(); ctx.arc(r() * CW, r() * CH, 1 + r() * 4, 0, Math.PI * 2); ctx.fill()
  }
  ctx.strokeStyle = INK
  ctx.lineWidth = 3
  ctx.strokeRect(22, 22, CW - 44, CH - 44)
  ctx.lineWidth = 1
  ctx.strokeRect(30.5, 30.5, CW - 61, CH - 61)

  // Head.
  ctx.fillStyle = INK
  ctx.font = `16px ${SERIF}`
  ctx.letterSpacing = '4px'
  ctx.fillText('REGISTER OF NAMED CLOUDS', 64, 82)
  ctx.letterSpacing = '0px'
  ctx.font = `italic 50px ${SERIF}`
  ctx.fillText('Certificate of registration', 62, 132)
  ctx.textAlign = 'right'
  ctx.font = `15px ${SERIF}`
  ctx.letterSpacing = '1.5px'
  ctx.fillText('FORM NC-1', CW - 64, 82)
  ctx.letterSpacing = '0px'
  ctx.fillStyle = SEPIA
  ctx.font = `26px ${TYPE}`
  ctx.fillText(`No. ${c.entry.no}`, CW - 64, 122)
  ctx.textAlign = 'left'
  ctx.fillStyle = INK
  ctx.fillRect(64, 152, CW - 128, 1)

  // Plate.
  const px = 64, py = 182, pw = 540, ph = (540 * H) / W
  ctx.save()
  ctx.translate(px, py)
  ctx.scale(pw / W, ph / H)
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip()
  sky(ctx, false)
  puff(ctx, c.mask, c.result.genus, S * (pw / W), c.streaks)
  ctx.restore()
  ctx.strokeStyle = INK
  ctx.lineWidth = 1
  ctx.strokeRect(px - 0.5, py - 0.5, pw + 1, ph + 1)
  ctx.strokeRect(px - 6.5, py - 6.5, pw + 13, ph + 13)
  ctx.fillStyle = INK
  ctx.font = `italic 17px ${SERIF}`
  ctx.fillText(`Plate I. ${latinName(c.result)}, as drawn by the applicant. Heights in km.`, px - 6, py + ph + 32)

  // Particulars.
  const fx = 650, fw = CW - 64 - fx
  const g = GENERA[c.result.genus]
  field(ctx, 'Registered name', c.name, fx, 196, fw)
  field(ctx, 'Classification', latinName(c.result), fx, 270, fw, true)
  field(ctx, 'Abbreviation', abbrName(c.result), fx, 344, fw * 0.36)
  field(ctx, 'Level', g.etage, fx + fw * 0.4, 344, fw * 0.6)
  ctx.fillStyle = INK
  ctx.font = `15px ${SERIF}`
  ctx.letterSpacing = '1.5px'
  ctx.fillText('DESCRIPTION', fx, 426)
  ctx.letterSpacing = '0px'
  ctx.font = `19px ${SERIF}`
  let y = wrap(ctx, g.line, fx, 452, fw, 24)
  const terms = [c.result.species, c.result.variety].filter((t): t is string => !!t)
  ctx.font = `italic 18px ${SERIF}`
  for (const t of terms) y = wrap(ctx, `${t[0].toUpperCase()}${t.slice(1)}: ${TERMS[t].line}.`, fx, y, fw, 23)
  if (c.result.genus === 'Ns') y = wrap(ctx, 'Nimbostratus has no species or varieties.', fx, y, fw, 23)
  y += 8
  ctx.font = `15px ${SERIF}`
  ctx.letterSpacing = '1.5px'
  ctx.fillText('REMARKS OF THE REGISTRAR', fx, y + 4)
  ctx.letterSpacing = '0px'
  ctx.fillStyle = SEPIA
  ctx.font = `20px ${TYPE}`
  wrap(ctx, c.remark, fx, y + 32, fw, 26)

  // Foot.
  ctx.fillStyle = INK
  ctx.fillRect(64, 700, CW - 128, 1)
  ctx.font = `15px ${SERIF}`
  ctx.letterSpacing = '1.5px'
  ctx.fillText('DATE OF ENTRY', 64, 734)
  ctx.fillText('REGISTRAR', 430, 734)
  ctx.letterSpacing = '0px'
  ctx.fillStyle = SEPIA
  ctx.font = `24px ${TYPE}`
  ctx.fillText(c.entry.date, 64, 768)
  // Signature: a loose scribble.
  const sr = rng(c.entry.no.length * 977 + c.entry.strokes.length)
  ctx.strokeStyle = '#26323a'
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(432, 768)
  for (let i = 0; i < 9; i++) ctx.quadraticCurveTo(450 + i * 20, 742 + sr() * 30, 460 + i * 20, 770 - sr() * 12)
  ctx.stroke()
  ctx.fillStyle = INK
  ctx.font = `italic 14px ${SERIF}`
  ctx.fillText('Genera, species and varieties after the WMO International Cloud Atlas. Not an official document of any kind.', 64, 812)

  stamp(ctx, c.entry.date, 1010, 720, r)
}

function stamp(ctx: Ctx, date: string, cx: number, cy: number, r: () => number) {
  const off = document.createElement('canvas')
  off.width = 420
  off.height = 420
  const o = off.getContext('2d')
  if (!o) return
  o.translate(210, 210)
  o.strokeStyle = RED
  o.fillStyle = RED
  o.lineWidth = 6
  o.beginPath(); o.arc(0, 0, 118, 0, Math.PI * 2); o.stroke()
  o.lineWidth = 2.5
  o.beginPath(); o.arc(0, 0, 104, 0, Math.PI * 2); o.stroke()
  o.beginPath(); o.arc(0, 0, 66, 0, Math.PI * 2); o.stroke()
  o.font = `bold 19px ${TYPE}`
  o.textAlign = 'center'
  o.textBaseline = 'middle'
  const ring = (text: string, start: number, dir: number) => {
    const step = 0.155
    const a0 = start - (dir * (text.length - 1) * step) / 2
    for (let i = 0; i < text.length; i++) {
      const a = a0 + dir * i * step
      o.save(); o.rotate(a); o.translate(0, -dir * 86); o.fillText(text[i], 0, 0); o.restore()
    }
  }
  ring('REGISTER OF', 0, 1)
  ring('NAMED CLOUDS', 0, -1)
  o.font = `bold 22px ${TYPE}`
  o.fillText('ENTERED', 0, -16)
  o.font = `14px ${TYPE}`
  o.fillText(date.split(' ').slice(0, 2).join(' ').toUpperCase(), 0, 10)
  o.fillText(date.split(' ')[2] ?? '', 0, 28)
  // Uneven inking.
  o.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 900; i++) {
    o.fillStyle = `rgba(0,0,0,${0.3 + r() * 0.7})`
    o.beginPath(); o.arc((r() - 0.5) * 260, (r() - 0.5) * 260, 0.5 + r() * 2.2, 0, Math.PI * 2); o.fill()
  }
  o.fillStyle = 'rgba(0,0,0,.35)'
  o.beginPath(); o.ellipse(70, 60, 90, 40, 0.6, 0, Math.PI * 2); o.fill()
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(-0.21)
  ctx.globalAlpha = 0.85
  ctx.globalCompositeOperation = 'multiply'
  ctx.drawImage(off, -165, -165, 330, 330)
  ctx.restore()
}
