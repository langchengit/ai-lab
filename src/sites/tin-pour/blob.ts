// Shape of one pour, as a list of metaballs in a -1..1 box.
// Cool, slow pours stay a lump. Hot, fast pours splash into branches and spikes.
export type Ball = [number, number, number, number] // x, y, z, radius

export function rng(seed: number) {
  let x = (seed >>> 0) || 1
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296 }
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const LIMIT = 0.8

export function splashOf(temp: number, speed: number) {
  const fluid = clamp((temp - 232) / 170)
  return clamp(0.08 + fluid * 0.5 + clamp(speed) * 0.5)
}

export function makeBlob(seed: number, temp: number, speed: number): Ball[] {
  const r = rng(seed * 7919 + 13)
  const fluid = clamp((temp - 232) / 170)
  const s = clamp(speed)
  const splash = splashOf(temp, speed)
  const balls: Ball[] = []
  const unit = () => {
    const z = r() * 2 - 1, a = r() * Math.PI * 2, q = Math.sqrt(1 - z * z)
    return [q * Math.cos(a), q * Math.sin(a), z]
  }
  const flat = 1 - splash * 0.45 // splashier pours spread out flatter

  // core lump
  const coreR = 0.3 - splash * 0.15
  const nCore = 1 + Math.floor(r() * 2 + splash * 2.5)
  const cores: Ball[] = []
  // about half the pours run out of the spoon as a stream and set long
  const stream = r() < 0.55
  if (stream) {
    const [ux, uy, uz] = unit()
    const len = 0.55 + r() * 0.75
    const n = 3 + Math.floor(len * 7)
    const thickEnd = r() < 0.5 ? 0 : 1
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), d = (t - 0.5) * len
      const taper = 0.45 + 0.55 * Math.abs(thickEnd - t) ** 0.7
      const b: Ball = [ux * d + (r() - 0.5) * 0.04, uy * d * flat, uz * d + (r() - 0.5) * 0.04, coreR * taper * 0.9]
      cores.push(b); balls.push(b)
    }
  }
  for (let i = 0; i < (stream ? 0 : nCore); i++) {
    const [ux, uy, uz] = unit()
    const d = i === 0 ? 0 : coreR * (0.5 + r() * 0.6)
    const b: Ball = [ux * d, uy * d * flat, uz * d, coreR * (0.65 + r() * 0.35)]
    cores.push(b); balls.push(b)
  }

  const walk = (x: number, y: number, z: number, dx: number, dy: number, dz: number, steps: number, rad: number, depth: number) => {
    for (let i = 0; i < steps; i++) {
      const [jx, jy, jz] = unit()
      const jit = 0.45 + splash * 0.4
      dx += jx * jit; dy += jy * jit * flat; dz += jz * jit
      const l = Math.hypot(dx, dy, dz) || 1
      dx /= l; dy /= l; dz /= l
      x += dx * rad * 1.15; y += dy * rad * 1.15; z += dz * rad * 1.15
      if (Math.hypot(x, y, z) > LIMIT) return
      balls.push([x, y, z, rad])
      rad = Math.max(0.024, rad * (0.9 + r() * 0.06))
      if (depth < 2 && r() < splash * 0.2) {
        const [bx, by, bz] = unit()
        walk(x, y, z, dx + bx, dy + by * flat, dz + bz, Math.floor(steps * 0.6), rad * 0.9, depth + 1)
      }
    }
    // tin tends to end in a small bead
    if (r() < 0.55) balls.push([x, y, z, rad * 1.35])
  }

  const nBranch = Math.floor(splash * splash * 11 + r() * 2.2)
  for (let i = 0; i < nBranch; i++) {
    const c = cores[Math.floor(r() * cores.length)]
    const [ux, uy, uz] = unit()
    const sx = c[0] + ux * c[3] * 0.8, sy = c[1] + uy * c[3] * 0.8 * flat, sz = c[2] + uz * c[3] * 0.8
    const steps = 3 + Math.floor(r() * (3 + splash * 10))
    const rad = 0.035 + 0.05 * (1 - splash) + r() * 0.025
    walk(sx, sy, sz, ux, uy * flat, uz, steps, rad, 0)
  }

  // a fast pour throws a crown of short spikes around the edge
  if (s > 0.55) {
    const n = 4 + Math.floor(r() * 5 + s * 4)
    const tilt = r() * Math.PI
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r() * 0.3
      const ux = Math.cos(a), uz = Math.sin(a), uy = Math.sin(a + tilt) * 0.25
      walk(ux * coreR * 0.7, uy * coreR, uz * coreR * 0.7, ux, uy, uz, 3 + Math.floor(r() * 4), 0.04 + r() * 0.02, 2)
    }
  }

  // hot metal meeting water boils it on the surface: blisters
  const nBub = Math.floor(fluid * (1 - s) * 26 + r() * 3)
  for (let i = 0; i < nBub; i++) {
    const c = cores[Math.floor(r() * cores.length)]
    const [ux, uy, uz] = unit()
    const rr = 0.025 + r() * 0.035
    balls.push([c[0] + ux * c[3], c[1] + uy * c[3] * flat, c[2] + uz * c[3], rr])
  }
  return balls
}
