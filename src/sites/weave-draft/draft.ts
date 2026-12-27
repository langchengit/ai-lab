// A four-shaft weaving draft: threading (which shaft each warp end goes through), tie-up (which
// shafts each treadle lifts) and treadling (which treadle each weft pick uses). The drawdown follows.
export const N = 16 // ends and picks in one repeat
export interface Draft { threading: number[]; tieup: boolean[][]; treadling: number[] }

const straight = Array.from({ length: N }, (_, i) => i % 4)
const point = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0, 1, 2, 3]
const rose = [0, 1, 2, 3, 0, 3, 2, 1, 0, 1, 2, 3, 0, 3, 2, 1]
const T = (rows: string[]) => rows.map((r) => r.split('').map((c) => c === '1')) // rows = treadles, cols = shafts
const twill = T(['1100', '0110', '0011', '1001'])
export const PRESETS: { name: string; d: Draft }[] = [
  { name: 'Plain weave', d: { threading: straight, tieup: T(['1010', '0101', '1010', '0101']), treadling: Array.from({ length: N }, (_, i) => i % 2) } },
  { name: '2/2 twill', d: { threading: straight, tieup: twill, treadling: straight } },
  { name: 'Herringbone', d: { threading: point, tieup: twill, treadling: straight } },
  { name: 'Bird\'s eye', d: { threading: point, tieup: twill, treadling: point } },
  { name: 'Rosepath', d: { threading: rose, tieup: twill, treadling: rose } },
  { name: 'Basket weave', d: { threading: straight, tieup: T(['1100', '0011', '1100', '0011']), treadling: [0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1] } },
  { name: 'Crowfoot', d: { threading: straight, tieup: T(['1000', '0010', '0100', '0001']), treadling: [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3] } },
  { name: '3/1 twill', d: { threading: straight, tieup: T(['1110', '0111', '1011', '1101']), treadling: straight } },
]
export const copy = (d: Draft): Draft => ({ threading: d.threading.slice(), tieup: d.tieup.map((r) => r.slice()), treadling: d.treadling.slice() })
// is warp end i on top at pick j?
const m = (k: number) => ((k % N) + N) % N
export const up = (d: Draft, i: number, j: number) => d.tieup[d.treadling[m(j)]][d.threading[m(i)]]
// floats longer than this many threads snag; weavers keep them short
export function longestFloat(d: Draft) {
  let best = 0
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    for (const warp of [true, false]) {
      let k = 0
      if (warp) { while (k < N * 2 && up(d, i, j + k) === up(d, i, j)) k++ }
      else { while (k < N * 2 && up(d, i + k, j) === up(d, i, j)) k++ }
      best = Math.max(best, k)
    }
  }
  return best
}
