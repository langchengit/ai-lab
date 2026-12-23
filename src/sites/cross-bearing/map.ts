// Contour lines for the map sheet, by marching squares over the level's height grid. Pure math.
import { SIZE, type Level } from './rules.ts'

export function contours(L: Level, levels: number[]) {
  const n = L.n, h = L.hmap, s = SIZE / n
  const at = (i: number, j: number) => h[j * (n + 1) + i]
  return levels.map((lv) => {
    let d = ''
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), e = at(i, j + 1)
        const code = (a > lv ? 1 : 0) | (b > lv ? 2 : 0) | (c > lv ? 4 : 0) | (e > lv ? 8 : 0)
        if (code === 0 || code === 15) continue
        const x0 = i * s, y0 = j * s
        const lerp = (p: number, q: number) => (lv - p) / (q - p)
        const B = () => [x0 + lerp(a, b) * s, y0] as const // bottom edge (a-b)
        const R = () => [x0 + s, y0 + lerp(b, c) * s] as const
        const T = () => [x0 + lerp(e, c) * s, y0 + s] as const
        const Lf = () => [x0, y0 + lerp(a, e) * s] as const
        const seg = (p: readonly [number, number], q: readonly [number, number]) => {
          d += `M${p[0].toFixed(2)} ${(SIZE - p[1]).toFixed(2)}L${q[0].toFixed(2)} ${(SIZE - q[1]).toFixed(2)}`
        }
        switch (code) {
          case 1: case 14: seg(Lf(), B()); break
          case 2: case 13: seg(B(), R()); break
          case 3: case 12: seg(Lf(), R()); break
          case 4: case 11: seg(R(), T()); break
          case 5: seg(Lf(), T()); seg(B(), R()); break
          case 6: case 9: seg(B(), T()); break
          case 7: case 8: seg(Lf(), T()); break
          case 10: seg(Lf(), B()); seg(R(), T()); break
        }
      }
    return { level: lv, d }
  })
}
