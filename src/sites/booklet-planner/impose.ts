export interface Side { left: number; right: number } // page numbers, 0 for a blank added at the end
export interface Sheet { section: number; front: Side; back: Side }
export interface Plan { sheets: Sheet[]; total: number; blanks: number; sections: number[] }

/** Two pages a side, folded once. Sections are folded separately and stacked. */
export function plan(pages: number, perSection: number, rtl: boolean): Plan {
  const total = Math.ceil(pages / 4) * 4, count = total / 4
  const sections: number[] = []
  if (!perSection || count <= perSection) sections.push(count)
  else {
    // share the sheets out evenly so no section ends up as a single sheet
    const n = Math.ceil(count / perSection), base = Math.floor(count / n), extra = count % n
    for (let i = 0; i < n; i++) sections.push(base + (i < extra ? 1 : 0))
  }
  const num = (p: number) => (p <= pages ? p : 0)
  const side = (l: number, r: number): Side => (rtl ? { left: num(r), right: num(l) } : { left: num(l), right: num(r) })
  const sheets: Sheet[] = []
  let first = 1
  sections.forEach((s, k) => {
    const last = first + s * 4 - 1
    for (let i = 0; i < s; i++) sheets.push({ section: k, front: side(last - 2 * i, first + 2 * i), back: side(first + 2 * i + 1, last - 2 * i - 1) })
    first = last + 1
  })
  return { sheets, total, blanks: total - pages, sections }
}
export const order = (sides: Side[]) => sides.flatMap((s) => [s.left, s.right])
/** How far the innermost sheet sticks out past the cover, in millimetres. */
export const creep = (sheets: number, thick: number) => Math.max(0, sheets - 1) * thick
