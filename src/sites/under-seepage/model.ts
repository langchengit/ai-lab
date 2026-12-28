// Steady seepage under a flood wall: Laplace's equation for hydraulic head on a grid, solved by over-relaxation.
// No DOM here. x runs across (metres), z is depth below the ground (metres, positive down).
export const WIDTH = 60
export const WALL = 30
export const DX = 0.5
export const BASE = 1.5 // half the width of the wall's footing, which water cannot pass through

export interface Params { H: number; depth: number; pile: number; k: number }
export interface Field { nx: number; nz: number; h: Float64Array; pileCells: number; wallI: number }

export function makeField(p: Params): Field {
  const nx = Math.round(WIDTH / DX) + 1
  const nz = Math.round(p.depth / DX) + 1
  return { nx, nz, h: new Float64Array(nx * nz).fill(p.H / 2), pileCells: Math.round(p.pile / DX), wallI: Math.round(WALL / DX) }
}

// one sweep of SOR; returns the largest change
export function sweep(f: Field, p: Params, w = 1.85): number {
  const { nx, nz, h, pileCells, wallI } = f
  let maxd = 0
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const id = j * nx + i
      const under = Math.abs(i - wallI - 0.5) * DX < BASE
      if (j === 0 && !under) { h[id] = i <= wallI ? p.H : 0; continue }
      let sum = 0, n = 0
      // the sheet pile sits between column wallI and wallI + 1, from the surface down pileCells rows
      const blockedR = i === wallI && j <= pileCells
      const blockedL = i === wallI + 1 && j <= pileCells
      if (i > 0 && !blockedL) { sum += h[id - 1]; n++ }
      if (i < nx - 1 && !blockedR) { sum += h[id + 1]; n++ }
      if (j > 0) { sum += h[id - nx]; n++ }
      if (j < nz - 1) { sum += h[id + nx]; n++ }
      const nv = h[id] + w * (sum / n - h[id])
      const d = Math.abs(nv - h[id])
      if (d > maxd) maxd = d
      h[id] = nv
    }
  }
  return maxd
}

export function solve(f: Field, p: Params, maxIter = 4000, tol = 1e-5) {
  for (let k = 0; k < maxIter; k++) if (sweep(f, p) < tol) return k
  return maxIter
}

export const at = (f: Field, i: number, j: number) => f.h[Math.max(0, Math.min(f.nz - 1, j)) * f.nx + Math.max(0, Math.min(f.nx - 1, i))]

// head gradient (dh/dx, dh/dz) at a point in metres, bilinear, respecting the pile
export function grad(f: Field, x: number, z: number): [number, number] {
  const gi = x / DX, gj = z / DX
  const i = Math.floor(gi), j = Math.floor(gj)
  const i0 = Math.max(0, Math.min(f.nx - 2, i)), j0 = Math.max(0, Math.min(f.nz - 2, j))
  const fx = gi - i0, fz = gj - j0
  const h00 = at(f, i0, j0), h10 = at(f, i0 + 1, j0), h01 = at(f, i0, j0 + 1), h11 = at(f, i0 + 1, j0 + 1)
  let gx = ((h10 - h00) * (1 - fz) + (h11 - h01) * fz) / DX
  const gz = ((h01 - h00) * (1 - fx) + (h11 - h10) * fx) / DX
  if (i0 === f.wallI && j0 < f.pileCells) gx = 0
  return [gx, gz]
}

export interface Result { exit: number; exitAt: number; q: number; boils: number[] }
// Exit gradient: upward gradient in the top cell on the land side. Flow: Darcy flux out through the land-side surface.
export function results(f: Field, p: Params, ic: number): Result {
  let exit = 0, exitAt = WALL, q = 0
  const boils: number[] = []
  for (let i = f.wallI + 1 + Math.round(BASE / DX); i < f.nx; i++) {
    const g = (at(f, i, 1) - at(f, i, 0)) / DX
    q += Math.max(0, g) * p.k * DX
    if (g > exit) { exit = g; exitAt = i * DX }
    if (g > ic) boils.push(i * DX)
  }
  return { exit, exitAt, q, boils }
}
