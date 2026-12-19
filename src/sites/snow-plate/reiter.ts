// Reiter's snow crystal model (Chaos, Solitons and Fractals 23, 2005) on a hexagonal grid.
// Each cell holds water s. A cell is receptive if it is ice (s >= 1) or touches ice.
// Every step, receptive cells gain gamma (vapour from outside) and keep their water; the rest
// share theirs by diffusion with strength alpha. beta is the background vapour level.

export interface Params { alpha: number; beta: number; gamma: number }
export interface Flake { n: number; s: Float32Array; ice: Uint8Array; steps: number; radius: number; done: boolean; p: Params }

export function makeFlake(n: number, p: Params): Flake {
  const s = new Float32Array(n * n).fill(p.beta)
  const ice = new Uint8Array(n * n)
  const c = (n >> 1) * n + (n >> 1)
  s[c] = 1
  ice[c] = 1
  return { n, s, ice, steps: 0, radius: 0, done: false, p }
}

// axial hex neighbours in a square array: (q±1, r), (q, r±1), (q+1, r-1), (q-1, r+1)
export function grow(f: Flake, steps: number) {
  const { n, p } = f
  const s = f.s
  const u = new Float32Array(n * n)
  const rec = new Uint8Array(n * n)
  const mid = n >> 1
  for (let k = 0; k < steps && !f.done; k++) {
    for (let r = 1; r < n - 1; r++) for (let q = 1; q < n - 1; q++) {
      const i = r * n + q
      rec[i] = f.ice[i] || f.ice[i - 1] || f.ice[i + 1] || f.ice[i - n] || f.ice[i + n] || f.ice[i - n + 1] || f.ice[i + n - 1] ? 1 : 0
    }
    for (let i = 0; i < n * n; i++) u[i] = rec[i] ? 0 : s[i]
    for (let r = 1; r < n - 1; r++) for (let q = 1; q < n - 1; q++) {
      const i = r * n + q
      const avg = (u[i - 1] + u[i + 1] + u[i - n] + u[i + n] + u[i - n + 1] + u[i + n - 1]) / 6
      const v = rec[i] ? s[i] + p.gamma : 0
      s[i] = u[i] + (p.alpha / 2) * (avg - u[i]) + v
      if (s[i] >= 1 && !f.ice[i]) {
        f.ice[i] = 1
        const dq = q - mid, dr = r - mid
        const dist = (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2
        if (dist > f.radius) f.radius = dist
      }
    }
    // the edge stays at background level
    for (let i = 0; i < n; i++) { s[i] = p.beta; s[(n - 1) * n + i] = p.beta; s[i * n] = p.beta; s[i * n + n - 1] = p.beta }
    f.steps++
    if (f.radius >= mid - 3 || f.steps > 4000) f.done = true
  }
}
