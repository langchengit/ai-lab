// The pour, without three.js. A square pyramid of coupes: each glass rests on four below and spills
// over its rim into all four equally. The bottom row spills onto the tablecloth.
export const CAP = 180 // ml in a coupe filled to the rim
export const BOTTLE = 750

export interface Tower { tiers: number; level: Float64Array[]; table: number; poured: number }
export function makeTower(tiers: number): Tower {
  return { tiers, level: Array.from({ length: tiers }, (_, k) => new Float64Array((k + 1) * (k + 1))), table: 0, poured: 0 }
}
export function pour(t: Tower, ml: number) {
  t.poured += ml
  let inflow = [ml]
  for (let k = 0; k < t.tiers; k++) {
    const n = k + 1
    const next = new Array((n + 1) * (n + 1)).fill(0)
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const id = i * n + j
      const L = t.level[k]
      L[id] += inflow[id] ?? 0
      if (L[id] > CAP) {
        const ex = L[id] - CAP
        L[id] = CAP
        if (k === t.tiers - 1) t.table += ex
        else { const m = n + 1; next[i * m + j] += ex / 4; next[(i + 1) * m + j] += ex / 4; next[i * m + j + 1] += ex / 4; next[(i + 1) * m + j + 1] += ex / 4 }
      }
    }
    inflow = next
  }
}
export const glasses = (tiers: number) => (tiers * (tiers + 1) * (2 * tiers + 1)) / 6
export function full(t: Tower) { for (const L of t.level) for (const v of L) if (v < CAP - 0.5) return false; return true }
export function inGlasses(t: Tower) { let s = 0; for (const L of t.level) for (const v of L) s += v; return s }

// How much it takes to fill every glass, poured slowly into the top
export function toFill(tiers: number) {
  const t = makeTower(tiers)
  let guard = 0
  while (!full(t) && guard++ < 1e6) pour(t, 5)
  return { poured: t.poured, table: t.table }
}
