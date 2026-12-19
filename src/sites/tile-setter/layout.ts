// Lays tiles over a room and counts them. Pure functions, no DOM.
// All lengths are in millimetres. The room is a rectangle with an optional notch cut from one corner (an L).

export type Pattern = 'grid' | 'half' | 'third' | 'diagonal'
export interface Room { w: number; l: number; notchW: number; notchL: number }
export interface Spec { tw: number; tl: number; joint: number; pattern: Pattern; fromCentre: boolean }
export interface Tile { pts: [number, number][]; state: 'full' | 'cut' }
export interface Count { tiles: Tile[]; full: number; cut: number; area: number }

export function roomPoly(r: Room): [number, number][] {
  const nw = Math.min(r.notchW, r.w - 1), nl = Math.min(r.notchL, r.l - 1)
  if (nw <= 0 || nl <= 0) return [[0, 0], [r.w, 0], [r.w, r.l], [0, r.l]]
  return [[0, 0], [r.w, 0], [r.w, r.l - nl], [r.w - nw, r.l - nl], [r.w - nw, r.l], [0, r.l]]
}

export function roomArea(r: Room) {
  const nw = Math.min(r.notchW, r.w - 1), nl = Math.min(r.notchL, r.l - 1)
  return r.w * r.l - (nw > 0 && nl > 0 ? nw * nl : 0)
}

function inside(poly: [number, number][], x: number, y: number) {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

// Each tile is tested at a 6 by 6 grid of points: all inside means a full tile, some means a cut.
export function lay(r: Room, s: Spec, limit = 6000): Count | null {
  const poly = roomPoly(r)
  const pw = s.tw + s.joint, pl = s.tl + s.joint
  const diag = s.pattern === 'diagonal'
  const ang = diag ? Math.PI / 4 : 0
  const ca = Math.cos(ang), sa = Math.sin(ang)
  const cx = s.fromCentre ? r.w / 2 : 0, cy = s.fromCentre ? r.l / 2 : 0
  const R = Math.hypot(r.w, r.l) + Math.max(pw, pl) * 2
  const shift = s.pattern === 'half' ? 0.5 : s.pattern === 'third' ? 1 / 3 : 0
  const rows = Math.ceil((diag ? R : Math.max(cy, r.l - cy) + pl) / pl)
  const cols = Math.ceil((diag ? R : Math.max(cx, r.w - cx) + pw) / pw) + 1
  if ((rows * 2 + 1) * (cols * 2 + 1) > limit * 6) return null
  const tiles: Tile[] = []
  let full = 0, cut = 0
  const off = s.fromCentre ? -0.5 : 0 // from the centre, a tile sits centred on the middle line
  for (let j = -rows; j <= rows; j++) {
    const rowShift = shift ? ((((j * shift) % 1) + 1) % 1) * pw : 0
    for (let i = -cols; i <= cols; i++) {
      const x0 = (i + off) * pw + rowShift, y0 = (j + off) * pl
      const corners: [number, number][] = [[x0, y0], [x0 + s.tw, y0], [x0 + s.tw, y0 + s.tl], [x0, y0 + s.tl]]
      const pts = corners.map(([x, y]) => [cx + x * ca - y * sa, cy + x * sa + y * ca] as [number, number])
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
      if (Math.max(...xs) < 0 || Math.min(...xs) > r.w || Math.max(...ys) < 0 || Math.min(...ys) > r.l) continue
      let n = 0
      const N = 6
      for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
        const u = x0 + ((a + 0.5) / N) * s.tw, v = y0 + ((b + 0.5) / N) * s.tl
        if (inside(poly, cx + u * ca - v * sa, cy + u * sa + v * ca)) n++
      }
      // corners count too, so a tile with only a sliver inside is still a cut
      let edge = 0
      for (const [x, y] of pts) if (inside(poly, x, y)) edge++
      if (n === 0 && edge === 0) continue
      const state = n === N * N && edge === 4 ? 'full' : 'cut'
      if (state === 'full') full++
      else cut++
      tiles.push({ pts, state })
      if (tiles.length > limit) return null
    }
  }
  return { tiles, full, cut, area: roomArea(r) }
}

// Grout for a square metre of tiling, in kilograms: joint volume times a dry density of 1.7 kg/L.
export function groutKgPerM2(s: Spec, depth: number) {
  const perM2 = ((s.tw + s.tl) / (s.tw * s.tl)) * s.joint * depth // litres per m2 (mm-based formula)
  return perM2 * 1.7
}
