// Flocking model with topological neighbours. No three.js, no DOM.
// Units are metres and seconds.

export type FalconMode = 'off' | 'auto' | 'steer'
export interface Params { sep: number; ali: number; coh: number; k: number; speed: number }
export interface Stats { birds: number; flocks: number; largest: number; stragglers: number; startled: number; passes: number; scatters: number }

export const DEFAULTS: Params = { sep: 1, ali: 1, coh: 1, k: 7, speed: 1 }
export const KMAX = 20
export const ROOST_Y = 34

const CELL = 1.8
const INV = 1 / CELL
const HB = 16
const HS = 1 << HB
const HM = HS - 1
const R_SEP = 2
const FLEE_R = 11
const LINK2 = 9
const MIN_FLOCK = 30
const R_ROOST = 20
const V_MIN = 8
const V_MAX = 13

function hash(ix: number, iy: number, iz: number) {
  return (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) & HM
}

export class Flock {
  n = 0
  pos = new Float32Array(0)
  vel = new Float32Array(0)
  alarm = new Float32Array(0)
  params: Params = { ...DEFAULTS }
  mode: FalconMode = 'auto'
  fp = new Float32Array(3)
  fv = new Float32Array(3)
  target = new Float32Array([0, ROOST_Y, 0])
  cx = 0
  cy = ROOST_Y
  cz = 0
  stats: Stats = { birds: 0, flocks: 1, largest: 0, stragglers: 0, startled: 0, passes: 0, scatters: 0 }

  private acc = new Float32Array(0)
  private next = new Float32Array(0)
  private cellOf = new Int32Array(0)
  private order = new Int32Array(0)
  private parent = new Int32Array(0)
  private size = new Int32Array(0)
  private start = new Int32Array(HS + 1)
  private cursor = new Int32Array(HS)
  private stamp = new Int32Array(HS)
  private stampN = 0
  private bd = new Float32Array(KMAX)
  private bj = new Int32Array(KMAX)
  private t = 0
  private fState = 0
  private fTimer = 0
  private fPrey = 0
  private fAngle = 0
  private lastContact = -99
  private touching = false
  private prevFlocks = 1
  private splitPass = 0

  constructor(n: number) { this.reset(n) }

  reset(n: number) {
    this.n = n
    this.pos = new Float32Array(n * 3)
    this.vel = new Float32Array(n * 3)
    this.alarm = new Float32Array(n)
    this.next = new Float32Array(n)
    this.acc = new Float32Array(n * 3)
    this.cellOf = new Int32Array(n)
    this.order = new Int32Array(n)
    this.parent = new Int32Array(n)
    this.size = new Int32Array(n)
    const head = Math.random() * Math.PI * 2
    for (let i = 0; i < n; i++) {
      // Points inside a flattened ellipsoid around the roost.
      let x = 0, y = 0, z = 0
      do { x = Math.random() * 2 - 1; y = Math.random() * 2 - 1; z = Math.random() * 2 - 1 } while (x * x + y * y + z * z > 1)
      this.pos[i * 3] = x * 24
      this.pos[i * 3 + 1] = ROOST_Y + y * 7
      this.pos[i * 3 + 2] = z * 24
      const a = head + (Math.random() - 0.5) * 0.6
      this.vel[i * 3] = Math.cos(a) * 10
      this.vel[i * 3 + 1] = (Math.random() - 0.5) * 1.5
      this.vel[i * 3 + 2] = Math.sin(a) * 10
    }
    this.fp.set([110, 70, -60])
    this.fv.set([-6, 0, 3])
    this.fState = 0
    this.fTimer = 0
    this.t = 0
    this.lastContact = -99
    this.touching = false
    this.prevFlocks = 1
    this.splitPass = 0
    this.stats = { birds: n, flocks: 1, largest: n, stragglers: 0, startled: 0, passes: 0, scatters: 0 }
    this.centroid()
  }

  private centroid() {
    let x = 0, y = 0, z = 0
    const p = this.pos
    for (let i = 0; i < this.n; i++) { x += p[i * 3]; y += p[i * 3 + 1]; z += p[i * 3 + 2] }
    const k = 1 / Math.max(1, this.n)
    this.cx = x * k; this.cy = y * k; this.cz = z * k
  }

  private buildGrid() {
    const { start, cursor, cellOf, order, pos } = this
    start.fill(0)
    for (let i = 0; i < this.n; i++) {
      const h = hash(Math.floor(pos[i * 3] * INV), Math.floor(pos[i * 3 + 1] * INV), Math.floor(pos[i * 3 + 2] * INV))
      cellOf[i] = h
      start[h + 1]++
    }
    for (let h = 0; h < HS; h++) start[h + 1] += start[h]
    cursor.set(start.subarray(0, HS))
    for (let i = 0; i < this.n; i++) order[cursor[cellOf[i]]++] = i
  }

  // k nearest birds to i, from the 27 cells around it, widening to 125 cells if too few.
  private knn(i: number, k: number) {
    const { pos, start, order, stamp, bd, bj } = this
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]
    const ix = Math.floor(x * INV), iy = Math.floor(y * INV), iz = Math.floor(z * INV)
    const sn = ++this.stampN
    let cnt = 0
    for (let r = 1; r <= 2; r++) {
      for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) for (let dz = -r; dz <= r; dz++) {
        if (r === 2 && dx > -2 && dx < 2 && dy > -2 && dy < 2 && dz > -2 && dz < 2) continue
        const h = hash(ix + dx, iy + dy, iz + dz)
        if (stamp[h] === sn) continue
        stamp[h] = sn
        for (let a = start[h], e = start[h + 1]; a < e; a++) {
          const j = order[a]
          if (j === i) continue
          const ex = pos[j * 3] - x, ey = pos[j * 3 + 1] - y, ez = pos[j * 3 + 2] - z
          const d2 = ex * ex + ey * ey + ez * ez
          if (cnt === k && d2 >= bd[k - 1]) continue
          let m = cnt < k ? cnt : k - 1
          while (m > 0 && bd[m - 1] > d2) { bd[m] = bd[m - 1]; bj[m] = bj[m - 1]; m-- }
          bd[m] = d2; bj[m] = j
          if (cnt < k) cnt++
        }
      }
      if (cnt >= k) break
    }
    return cnt
  }

  private falcon(dt: number) {
    const fp = this.fp, fv = this.fv
    let tx = 0, ty = 0, tz = 0, speed = 14, gain = 2
    if (this.mode === 'off') {
      tx = 260; ty = 90; tz = -260; speed = 20
    } else if (this.mode === 'steer') {
      tx = this.target[0]; ty = this.target[1]; tz = this.target[2]
      const d = Math.hypot(tx - fp[0], ty - fp[1], tz - fp[2])
      speed = 26 * Math.min(1, d / 8) + 2; gain = 3.5
    } else {
      this.fTimer += dt
      if (this.fState === 0) {
        this.fAngle += dt * 0.22
        tx = this.cx + Math.cos(this.fAngle) * 80; ty = this.cy + 26; tz = this.cz + Math.sin(this.fAngle) * 80
        if (this.fTimer > 6) {
          this.fState = 1; this.fTimer = 0
          this.fPrey = Math.floor(Math.random() * this.n)
        }
      } else if (this.fState === 1) {
        const q = this.fPrey * 3
        tx = this.pos[q] + this.vel[q] * 0.4; ty = this.pos[q + 1] + this.vel[q + 1] * 0.4; tz = this.pos[q + 2] + this.vel[q + 2] * 0.4
        speed = 30; gain = 4
        const d = Math.hypot(tx - fp[0], ty - fp[1], tz - fp[2])
        if (d < 2.5 || this.fTimer > 6) { this.fState = 2; this.fTimer = 0 }
      } else {
        const s = 1 / Math.max(0.01, Math.hypot(fv[0], fv[2]))
        tx = fp[0] + fv[0] * s * 40; ty = fp[1] + 14; tz = fp[2] + fv[2] * s * 40
        speed = 20
        if (this.fTimer > 3) { this.fState = 0; this.fTimer = 0; this.fAngle = Math.atan2(fp[2] - this.cz, fp[0] - this.cx) }
      }
    }
    let dx = tx - fp[0], dy = ty - fp[1], dz = tz - fp[2]
    const d = Math.hypot(dx, dy, dz) || 1
    dx = dx / d * speed; dy = dy / d * speed; dz = dz / d * speed
    fv[0] += (dx - fv[0]) * gain * dt; fv[1] += (dy - fv[1]) * gain * dt; fv[2] += (dz - fv[2]) * gain * dt
    fp[0] += fv[0] * dt; fp[1] += fv[1] * dt; fp[2] += fv[2] * dt
    if (fp[1] < 2) { fp[1] = 2; if (fv[1] < 0) fv[1] = 0 }
  }

  step(dt: number) {
    this.t += dt
    this.buildGrid()
    this.centroid()
    this.falcon(dt)
    const { pos, vel, alarm, next, acc, bd, bj } = this
    const { sep, ali, coh, speed } = this.params
    const k = Math.max(1, Math.min(KMAX, Math.round(this.params.k)))
    const hunt = this.mode !== 'off'
    const fx = this.fp[0], fy = this.fp[1], fz = this.fp[2]
    const decay = Math.pow(0.12, dt)
    const hop = 0.86
    let touched = 0, startled = 0

    for (let i = 0; i < this.n; i++) {
      const q = i * 3
      const x = pos[q], y = pos[q + 1], z = pos[q + 2]
      const vx = vel[q], vy = vel[q + 1], vz = vel[q + 2]
      let ax = 0, ay = 0, az = 0
      let na = alarm[i] * decay
      const cnt = this.knn(i, k)
      if (cnt > 0) {
        let sx = 0, sy = 0, sz = 0, mx = 0, my = 0, mz = 0, ux = 0, uy = 0, uz = 0, top = 0
        for (let m = 0; m < cnt; m++) {
          const j = bj[m], r = j * 3
          mx += pos[r]; my += pos[r + 1]; mz += pos[r + 2]
          ux += vel[r]; uy += vel[r + 1]; uz += vel[r + 2]
          if (alarm[j] > top) top = alarm[j]
          const dd = Math.sqrt(bd[m])
          if (dd < R_SEP && dd > 1e-4) {
            const s = (R_SEP - dd) / (R_SEP * dd)
            sx += (x - pos[r]) * s; sy += (y - pos[r + 1]) * s; sz += (z - pos[r + 2]) * s
          }
        }
        const c = 1 / cnt
        ax += ali * 1.6 * (ux * c - vx) + coh * 0.9 * (mx * c - x) + sep * 24 * sx
        ay += ali * 1.6 * (uy * c - vy) + coh * 0.9 * (my * c - y) + sep * 24 * sy
        az += ali * 1.6 * (uz * c - vz) + coh * 0.9 * (mz * c - z) + sep * 24 * sz
        if (top * hop > na) na = top * hop
      }
      if (cnt < k) {
        // Lost birds head back towards the middle of the flock.
        ax += (this.cx - x) * 0.08; ay += (this.cy - y) * 0.08; az += (this.cz - z) * 0.08
      }
      if (hunt) {
        const ex = x - fx, ey = y - fy, ez = z - fz
        const d = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1
        if (d < FLEE_R) {
          const f = (1 - d / FLEE_R) * 70 / d
          ax += ex * f; ay += ey * f; az += ez * f
          na = 1
          touched++
        } else if (na > 0.3) {
          const f = na * 9 / d
          ax += ex * f; ay += ey * f * 0.5; az += ez * f
        }
      }
      if (na > 0.5) startled++
      next[i] = na
      // Roost: a soft pull back over the field and a height band.
      const hx = x, hz = z
      const hd = Math.sqrt(hx * hx + hz * hz)
      if (hd > R_ROOST) { const s = (hd - R_ROOST) * 0.22 / hd; ax -= hx * s; az -= hz * s }
      if (y < 16) ay += (16 - y) * 0.9
      else if (y > 66) ay -= (y - 66) * 0.5
      ay -= vy * 0.25
      ax += (Math.random() - 0.5) * 2; ay += (Math.random() - 0.5) * 1; az += (Math.random() - 0.5) * 2
      acc[q] = ax; acc[q + 1] = ay; acc[q + 2] = az
    }

    for (let i = 0; i < this.n; i++) {
      const q = i * 3
      let vx = vel[q] + acc[q] * dt, vy = vel[q + 1] + acc[q + 1] * dt, vz = vel[q + 2] + acc[q + 2] * dt
      const s = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1
      const lo = V_MIN * speed, hi = V_MAX * speed * (1 + 0.5 * next[i])
      const c = s < lo ? lo / s : s > hi ? hi / s : 1
      vx *= c; vy *= c; vz *= c
      vel[q] = vx; vel[q + 1] = vy; vel[q + 2] = vz
      pos[q] += vx * dt; pos[q + 1] += vy * dt; pos[q + 2] += vz * dt
      if (pos[q + 1] < 1) pos[q + 1] = 1
    }
    this.alarm.set(next)

    if (touched > 0) {
      if (!this.touching && this.t - this.lastContact > 1.5) this.stats.passes++
      this.touching = true
      this.lastContact = this.t
    } else this.touching = false
    this.stats.startled = startled
  }

  // Counts groups: birds within 3 m of each other share a group.
  census() {
    const { pos, start, order, stamp, parent, size } = this
    const n = this.n
    for (let i = 0; i < n; i++) parent[i] = i
    const find = (a: number) => {
      while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a] }
      return a
    }
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]
      const ix = Math.floor(x * INV), iy = Math.floor(y * INV), iz = Math.floor(z * INV)
      const sn = ++this.stampN
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) {
        const h = hash(ix + dx, iy + dy, iz + dz)
        if (stamp[h] === sn) continue
        stamp[h] = sn
        for (let a = start[h], e = start[h + 1]; a < e; a++) {
          const j = order[a]
          if (j <= i) continue
          const ex = pos[j * 3] - x, ey = pos[j * 3 + 1] - y, ez = pos[j * 3 + 2] - z
          if (ex * ex + ey * ey + ez * ez < LINK2) {
            const ra = find(i), rb = find(j)
            if (ra !== rb) parent[ra] = rb
          }
        }
      }
    }
    size.fill(0)
    for (let i = 0; i < n; i++) size[find(i)]++
    let flocks = 0, largest = 0, inFlocks = 0
    for (let i = 0; i < n; i++) {
      const s = size[i]
      if (s >= MIN_FLOCK) { flocks++; inFlocks += s }
      if (s > largest) largest = s
    }
    if (flocks > this.prevFlocks && this.t - this.lastContact < 3 && this.splitPass !== this.stats.passes) {
      // At most one scatter per falcon pass.
      this.stats.scatters++
      this.splitPass = this.stats.passes
    }
    this.prevFlocks = flocks
    Object.assign(this.stats, { birds: n, flocks, largest, stragglers: n - inFlocks })
    return this.stats
  }
}
