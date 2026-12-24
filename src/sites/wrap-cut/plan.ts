// Wrapping-paper layout. Pure math, no DOM.
// Standard wrap: the paper goes round the box once (girth plus an overlap) and sticks out past
// each end by a bit more than half the end's height, so the end flaps fold in and meet.
export interface Box { l: number; w: number; h: number }
export interface Opts { overlap: number; endExtra: number; roll: number }
export interface Layout {
  around: number // the box side the paper runs along (box length axis), the other two make the girth
  a: number; b: number // the two sides that make the girth
  sheetLong: number // girth direction: 2a + 2b + overlap
  sheetShort: number // along the box: run + b + 2*endExtra, where b is the side that folds over the ends
  run: number
  end: number // the end face's smaller side (sets the flap length)
  cut: number // length to cut off the roll
  across: number // how much of the roll's width the sheet uses
  trim: number // strip left over across the roll
  area: number
  waste: number // roll area used minus sheet area
  rotated: boolean // true when the girth runs across the roll
  fits: boolean
}

export function layouts(box: Box, o: Opts): Layout[] {
  const s = [box.l, box.w, box.h]
  const out: Layout[] = []
  for (let r = 0; r < 3; r++) {
    const run = s[r]
    const rest = s.filter((_, i) => i !== r)
    const a = Math.max(rest[0], rest[1]), b = Math.min(rest[0], rest[1])
    const long = 2 * (a + b) + o.overlap
    // each end flap must reach just past halfway across the end face's short side
    const short = run + b + 2 * o.endExtra
    for (const rotated of [false, true]) {
      const across = rotated ? long : short
      const cut = rotated ? short : long
      const fits = across <= o.roll + 1e-9
      out.push({ around: r, a, b, sheetLong: long, sheetShort: short, run, end: b, cut, across, trim: Math.max(0, o.roll - across), area: long * short, waste: fits ? o.roll * cut - long * short : Infinity, rotated, fits })
    }
  }
  return out
}

export function best(box: Box, o: Opts): Layout | null {
  const f = layouts(box, o).filter((x) => x.fits)
  if (!f.length) return null
  // least roll used first; on a tie, the one with less paper on the box
  f.sort((x, y) => x.cut - y.cut || x.area - y.area)
  return f[0]
}
