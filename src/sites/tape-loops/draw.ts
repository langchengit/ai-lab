// Canvas drawing for one reel-to-reel deck. Called from an animation frame only.
import { PEAK_BINS, type Snap } from './engine.ts'

export const C = {
  plate: '#6d7072', line: '#8b8e90', white: '#f2f1ec', black: '#151515', pack: '#4a2e1b',
  hub: '#c3c5c5', dark: '#262728', amber: '#f2a31b', face: '#e8dfc3', faceInk: '#24221d',
}

function reel(g: CanvasRenderingContext2D, x: number, y: number, r: number, ang: number, packR: number) {
  g.save()
  g.translate(x, y)
  g.rotate(ang)
  g.fillStyle = C.black
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill()
  // three windows through the flange show the tape pack
  for (let k = 0; k < 3; k++) {
    const a0 = (k * Math.PI * 2) / 3 + 0.32, a1 = a0 + 1.45
    g.beginPath()
    g.arc(0, 0, r * 0.88, a0, a1)
    g.arc(0, 0, r * 0.36, a1, a0, true)
    g.closePath()
    g.save()
    g.clip()
    g.fillStyle = C.plate
    g.fillRect(-r, -r, r * 2, r * 2)
    g.fillStyle = C.pack
    g.beginPath(); g.arc(0, 0, packR, 0, Math.PI * 2); g.fill()
    g.restore()
  }
  g.fillStyle = C.hub
  g.beginPath(); g.arc(0, 0, r * 0.24, 0, Math.PI * 2); g.fill()
  g.fillStyle = C.dark
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3
    g.save(); g.rotate(a); g.fillRect(-r * 0.03, -r * 0.24, r * 0.06, r * 0.09); g.restore()
  }
  g.beginPath(); g.arc(0, 0, r * 0.07, 0, Math.PI * 2); g.fill()
  // splice mark on the rim: one full turn per pass of the loop
  g.fillStyle = C.white
  g.fillRect(-r * 0.02, -r * 0.99, r * 0.04, r * 0.1)
  g.restore()
}

function vu(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rms: number, font: string) {
  g.fillStyle = C.face
  g.fillRect(x, y, w, h)
  g.save()
  g.beginPath(); g.rect(x, y, w, h); g.clip()
  const px = x + w / 2, py = y + h * 1.18, R = h * 1.0
  const span = 0.9
  const lin = (db: number) => Math.pow(10, db / 20)
  const posOf = (db: number) => (lin(db) - lin(-20)) / (lin(3) - lin(-20))
  const angOf = (p: number) => -Math.PI / 2 - span / 2 + span * p
  g.lineWidth = Math.max(1, h * 0.03)
  g.strokeStyle = C.faceInk
  g.beginPath(); g.arc(px, py, R * 0.86, angOf(0), angOf(posOf(0))); g.stroke()
  g.strokeStyle = C.amber
  g.lineWidth = Math.max(2, h * 0.07)
  g.beginPath(); g.arc(px, py, R * 0.86 + g.lineWidth / 2, angOf(posOf(0)), angOf(1)); g.stroke()
  g.strokeStyle = C.faceInk
  g.lineWidth = 1
  for (const db of [-20, -10, -7, -5, -3, -1, 0, 1, 2, 3]) {
    const a = angOf(posOf(db))
    const r0 = R * 0.86, r1 = R * (db === 0 || db === -20 || db === -10 || db === 3 ? 0.97 : 0.93)
    g.beginPath(); g.moveTo(px + Math.cos(a) * r0, py + Math.sin(a) * r0); g.lineTo(px + Math.cos(a) * r1, py + Math.sin(a) * r1); g.stroke()
  }
  g.fillStyle = C.faceInk
  g.font = font
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('VU', px, y + h * 0.72)
  // 0 VU sits at about -12 dBFS RMS
  const db = rms > 1e-6 ? 20 * Math.log10(rms / 0.25) : -40
  const p = Math.max(-0.04, Math.min(1.05, posOf(Math.max(-26, db))))
  const a = angOf(p)
  g.strokeStyle = C.black
  g.lineWidth = Math.max(1, h * 0.025)
  g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * R * 1.0, py + Math.sin(a) * R * 1.0); g.stroke()
  g.restore()
}

/** Draws a deck in CSS pixels; the caller has already scaled for the device pixel ratio. */
export function drawDeck(g: CanvasRenderingContext2D, W: number, H: number, s: Snap) {
  const u = W
  g.fillStyle = C.plate
  g.fillRect(0, 0, W, H)
  const r = 0.165 * u, cy = 0.2 * u
  const xl = 0.23 * u, xr = 0.77 * u
  const phase = s.len > 0 ? s.pos / s.len : 0
  const ang = phase * Math.PI * 2
  const packR = r * 0.7

  // tape path: supply pack, left roller, across the head, right roller, take-up pack
  const ry = 0.43 * u, rr = 0.022 * u, rxl = 0.35 * u, rxr = 0.65 * u
  g.strokeStyle = C.pack
  g.lineWidth = Math.max(2, u * 0.008)
  g.beginPath()
  g.moveTo(xl - packR * 0.55, cy + packR * 0.83)
  g.lineTo(rxl - rr, ry)
  g.arc(rxl, ry, rr, Math.PI, Math.PI / 2, true)
  g.lineTo(rxr, ry + rr)
  g.arc(rxr, ry, rr, Math.PI / 2, 0, true)
  g.lineTo(xr + packR * 0.55, cy + packR * 0.83)
  g.stroke()
  for (const x of [rxl, rxr]) {
    g.fillStyle = C.hub
    g.beginPath(); g.arc(x, ry, rr * 0.8, 0, Math.PI * 2); g.fill()
    g.fillStyle = C.dark
    g.beginPath(); g.arc(x, ry, rr * 0.3, 0, Math.PI * 2); g.fill()
  }
  // head block
  g.fillStyle = C.dark
  g.fillRect(0.44 * u, ry + rr + 1, 0.12 * u, 0.05 * u)
  g.fillStyle = C.hub
  g.fillRect(0.485 * u, ry + rr + 1, 0.03 * u, 0.012 * u)
  const lit = s.playing && s.on
  g.fillStyle = lit ? C.amber : '#4b4d4f'
  g.beginPath(); g.arc(0.5 * u, ry + rr + 0.035 * u, 0.008 * u, 0, Math.PI * 2); g.fill()

  reel(g, xl, cy, r, ang, packR)
  reel(g, xr, cy, r, ang, packR)

  // waveform strip with playhead
  const by = 0.535 * u, bh = 0.13 * u, bx = 0.04 * u, bw = 0.6 * u
  const fs = Math.max(10, Math.round(u * 0.032))
  g.font = `500 ${fs}px "IBM Plex Mono", monospace`
  g.fillStyle = C.white
  g.textBaseline = 'alphabetic'
  g.textAlign = 'left'
  g.fillText(`PASS ${String(Math.floor(s.passes)).padStart(3, '0')}`, bx, by - u * 0.012)
  g.textAlign = 'right'
  g.fillText(`WEAR ${s.wearPct}%`, bx + bw, by - u * 0.012)
  g.fillStyle = '#1d1e1f'
  g.fillRect(bx, by, bw, bh)
  if (s.peaks) {
    const mid = by + bh / 2
    const step = bw / PEAK_BINS
    g.fillStyle = s.on ? C.hub : '#707274'
    for (let b = 0; b < PEAK_BINS; b++) {
      const lo = s.peaks[b * 2], hi = s.peaks[b * 2 + 1]
      const y0 = mid - hi * bh * 0.46, y1 = mid - lo * bh * 0.46
      g.fillRect(bx + b * step, y0, Math.max(1, step * 0.7), Math.max(1, y1 - y0))
    }
  } else {
    g.strokeStyle = '#4b4d4f'
    g.lineWidth = 1
    g.beginPath(); g.moveTo(bx, by + bh / 2); g.lineTo(bx + bw, by + bh / 2); g.stroke()
  }
  if (s.playing) {
    g.fillStyle = C.amber
    g.fillRect(bx + phase * bw - 1, by, 2, bh)
  }
  vu(g, 0.68 * u, by - 0.045 * u, 0.28 * u, bh + 0.045 * u, s.vu, `600 ${fs}px "Barlow Condensed", sans-serif`)
}
