// Floor-plan layout: a slice-and-dice split of the house, garden rooms in a strip outside.
import { rng, seedOf, weightOf } from './forecast'

export type Rect = { name: string; x: number; y: number; w: number; h: number; outside: boolean }
export const W = 640
export const H = 460
const OUT = /garden|yard|patio|balcony|terrace|shed|allotment/i

function split(names: string[], x: number, y: number, w: number, h: number, out: Rect[], outside: boolean) {
  if (!names.length) return
  if (names.length === 1) { out.push({ name: names[0], x, y, w, h, outside }); return }
  const k = Math.ceil(names.length / 2)
  const A = names.slice(0, k); const B = names.slice(k)
  const wa = A.reduce((s, n) => s + weightOf(n), 0); const wb = B.reduce((s, n) => s + weightOf(n), 0)
  const f = wa / (wa + wb)
  if (w >= h) { const ww = Math.round(w * f); split(A, x, y, ww, h, out, outside); split(B, x + ww, y, w - ww, h, out, outside) }
  else { const hh = Math.round(h * f); split(A, x, y, w, hh, out, outside); split(B, x, y + hh, w, h - hh, out, outside) }
}

export function layout(rooms: string[]) {
  const inside = rooms.filter((r) => !OUT.test(r))
  const outside = rooms.filter((r) => OUT.test(r))
  const rects: Rect[] = []
  const m = 30
  const gardenH = outside.length ? 104 : 0
  const house = { x: m, y: m, w: W - m * 2 - 64, h: H - m * 2 - gardenH - (outside.length ? 14 : 0) }
  split(inside, house.x, house.y, house.w, house.h, rects, false)
  if (outside.length) split(outside, m, H - m - gardenH, W - m * 2, gardenH, rects, true)
  // soundings: small depth figures scattered in each area, fixed per room name
  const sound = rects.flatMap((rc) => {
    const r = rng(seedOf('s' + rc.name))
    const n = Math.max(1, Math.round((rc.w * rc.h) / 9000))
    const pts: { x: number; y: number; v: string }[] = []
    for (let t = 0; t < n * 6 && pts.length < n; t++) {
      const x = rc.x + 12 + r() * (rc.w - 24); const y = rc.y + 14 + r() * (rc.h - 20)
      const v = String(1 + Math.floor(r() * 9)) + (r() < 0.4 ? String(Math.floor(r() * 10)) : '')
      if (Math.abs(y - (rc.y + rc.h / 2)) < 30 && Math.abs(x - (rc.x + rc.w / 2)) < rc.w * 0.42) continue
      if (x < rc.x + 70 && y > rc.y + rc.h - 60) continue
      pts.push({ x, y, v })
    }
    return pts
  })
  return { rects, house, sound, hasOutside: outside.length > 0 }
}
