// Cross Bearing: game rules. No three.js and no DOM here, so the solver can run it headless.
// The forest is a 40 x 40 km map sheet. x runs east, y runs north, heights in km.
// Bearings are degrees clockwise from north, as a fire finder reads them.

export const SIZE = 40
export const DT = 1 / 30
export const ACRES_PER_KM2 = 247.1
export const TOWN_R = 0.6
export const CATCH = 0.8 // a crew finds a fire if it stops within this of the fire's edge
export const CREW_SPEED = 0.62 // km per second of game time
export const KNOCK = 0.045 // km of radius a crew knocks down per second
export const R_MAX = 3.2
export const SPOT = 3 // km a crew on the ground can see smoke from
const EYE = 0.03 // a lookout's eye above the hill top

export interface TowerDef { name: string; x: number; y: number; err?: number; delay?: [number, number] }
export interface FireSpec { t: number; hide?: boolean; far?: boolean; near?: number; x?: number; y?: number }
export interface LevelDef {
  name: string
  twist?: string
  teach: string
  seed: number
  towers: TowerDef[] // towers[0] is yours
  towns: { name: string; x: number; y: number }[]
  crews: { x: number; y: number }[]
  fires: FireSpec[]
  wind?: { from: number; kmh: number; shiftAt?: number; to?: number }
  haze?: number // km you can see from your tower
  night?: boolean
  growth?: number // km of radius per second with no wind
  limit: number // acres
  stamps: [number, number] // acres for three and two stamps
  endless?: boolean
}

export interface Fire { id: number; x: number; y: number; r: number; rMax: number; born: number; crew: number; out: boolean; seenBy: number[]; reportAt: number[] }
export interface Crew { id: number; x: number; y: number; tx: number; ty: number; state: 'idle' | 'drive' | 'work'; fire: number; home: [number, number]; spotted: boolean }
export interface Line { id: number; tower: number; deg: number; t: number; fire: number; mine: boolean; dead: boolean }
export type Ev =
  | { k: 'start'; fire: number }
  | { k: 'radio'; tower: number; deg: number }
  | { k: 'bearing'; deg: number }
  | { k: 'dispatch'; crew: number }
  | { k: 'found'; crew: number; fire: number }
  | { k: 'empty'; crew: number }
  | { k: 'spot'; crew: number; deg: number; km: number }
  | { k: 'out'; fire: number }
  | { k: 'town'; town: number }
  | { k: 'shift' }
  | { k: 'over'; win: boolean }

export interface Level {
  def: LevelDef
  hmap: Float32Array // (N+1)^2 heights on a regular grid
  n: number
  towers: { name: string; x: number; y: number; z: number; err: number; delay: [number, number] }[]
  plan: { t: number; x: number; y: number }[]
}
export interface State {
  t: number
  fires: Fire[]
  crews: Crew[]
  lines: Line[]
  next: number // index into plan
  acres: number
  phase: 'play' | 'over'
  win: boolean
  why: string
  windFrom: number
  windKmh: number
  shifted: boolean
  events: Ev[]
  rand: () => number
  lineId: number
  out: number // fires put out
  spawnT: number // endless: when the next fire starts
}

export function rng(seed: number) {
  let s = (seed >>> 0) || 1
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 }
}

// ---------- terrain ----------
function valueNoise(seed: number) {
  const r = rng(seed)
  const G = 64
  const g = new Float32Array(G * G)
  for (let i = 0; i < g.length; i++) g[i] = r()
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y)
    const fx = x - xi, fy = y - yi
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
    const at = (a: number, b: number) => g[(((b % G) + G) % G) * G + (((a % G) + G) % G)]
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1)
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
  }
}

export function buildTerrain(def: LevelDef, n = 100) {
  const nz = valueNoise(def.seed * 7 + 3)
  const nz2 = valueNoise(def.seed * 13 + 11)
  const h = new Float32Array((n + 1) * (n + 1))
  const step = SIZE / n
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const x = i * step, y = j * step
      let v = 0, amp = 0.55, f = 1 / 9
      for (let o = 0; o < 3; o++) { v += (nz(x * f, y * f) - 0.5) * amp; amp *= 0.42; f *= 2.1 }
      // long ridges running roughly north-east
      const ridge = 1 - Math.abs(nz2(x / 14 + y / 22, y / 14 - x / 30) * 2 - 1)
      v += ridge * ridge * 0.42
      let hh = 0.32 + v
      for (const tw of def.towers) {
        const d2 = (x - tw.x) ** 2 + (y - tw.y) ** 2
        hh += 0.55 * Math.exp(-d2 / 5)
      }
      for (const tn of def.towns) {
        const d2 = (x - tn.x) ** 2 + (y - tn.y) ** 2
        const k = 0.7 * Math.exp(-d2 / 6)
        hh = hh * (1 - k) + 0.16 * k
      }
      h[j * (n + 1) + i] = Math.max(0.05, hh)
    }
  return { hmap: h, n }
}

export function heightAt(L: { hmap: Float32Array; n: number }, x: number, y: number) {
  const n = L.n, s = n / SIZE
  const gx = Math.min(n - 1e-6, Math.max(0, x * s)), gy = Math.min(n - 1e-6, Math.max(0, y * s))
  const i = Math.floor(gx), j = Math.floor(gy), fx = gx - i, fy = gy - j
  const at = (a: number, b: number) => L.hmap[b * (n + 1) + a]
  return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy
}

export function bearing(fx: number, fy: number, tx: number, ty: number) {
  return ((Math.atan2(tx - fx, ty - fy) * 180) / Math.PI + 360) % 360
}
export const angDiff = (a: number, b: number) => { const d = (((a - b) % 360) + 540) % 360 - 180; return d }

// smoke rises with the fire; at night only the glow on the ground shows
export const columnH = (r: number) => 0.25 + 1.1 * Math.min(1, r / 0.8)

export function sees(L: Level, ti: number, x: number, y: number, topH: number, haze: number) {
  const tw = L.towers[ti]
  const d = Math.hypot(x - tw.x, y - tw.y)
  if (d > haze) return false
  const ez = tw.z + EYE, gz = heightAt(L, x, y) + topH
  const steps = Math.max(8, Math.ceil(d / 0.3))
  for (let k = 1; k < steps; k++) {
    const f = k / steps
    const px = tw.x + (x - tw.x) * f, py = tw.y + (y - tw.y) * f
    if (heightAt(L, px, py) > ez + (gz - ez) * f) return false
  }
  return true
}
const hazeOf = (L: Level, ti: number) => (ti === 0 ? L.def.haze ?? 60 : 60)
export function visibleTop(L: Level, r: number) { return L.def.night ? 0.06 : columnH(r) }

// two towers that can see the spot, with lines that cross at a good angle
export function crossable(L: Level, x: number, y: number, top: number) {
  const bs: number[] = []
  for (let ti = 0; ti < L.towers.length; ti++) if (sees(L, ti, x, y, top, hazeOf(L, ti))) bs.push(bearing(L.towers[ti].x, L.towers[ti].y, x, y))
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) { const a = Math.abs(angDiff(bs[i], bs[j])); if (a > 30 && a < 150) return true }
  return false
}

// ---------- level build ----------
export function compile(def: LevelDef): Level {
  const { hmap, n } = buildTerrain(def)
  const base = { hmap, n }
  const towers = def.towers.map((t) => ({ name: t.name, x: t.x, y: t.y, z: heightAt(base, t.x, t.y), err: t.err ?? 0, delay: t.delay ?? [4, 9] as [number, number] }))
  const L: Level = { def, hmap, n, towers, plan: [] }
  const r = rng(def.seed * 101 + 17)
  for (const f of def.fires) {
    if (f.x !== undefined && f.y !== undefined) { L.plan.push({ t: f.t, x: f.x, y: f.y }); continue }
    let best: { x: number; y: number } | null = null
    for (let tries = 0; tries < 4000 && !best; tries++) {
      let x: number, y: number
      if (f.near !== undefined) {
        const tn = def.towns[f.near]
        const a = r() * Math.PI * 2, d = 4 + r() * 2.5
        x = tn.x + Math.sin(a) * d; y = tn.y + Math.cos(a) * d
      } else { x = 3 + r() * (SIZE - 6); y = 3 + r() * (SIZE - 6) }
      if (x < 2.5 || y < 2.5 || x > SIZE - 2.5 || y > SIZE - 2.5) continue
      if (L.towers.some((t) => Math.hypot(t.x - x, t.y - y) < 4)) continue
      if (def.towns.some((t) => Math.hypot(t.x - x, t.y - y) < 4)) continue
      if (L.plan.some((p) => Math.hypot(p.x - x, p.y - y) < 4)) continue
      const dMe = Math.hypot(x - L.towers[0].x, y - L.towers[0].y)
      if (f.far && dMe < (def.haze ?? 60) + 1.5) continue
      if (!f.far && def.haze && dMe > def.haze - 1) continue
      const top = def.night ? 0.06 : 1.4
      const meSees = sees(L, 0, x, y, def.night ? 0.06 : 0.25, hazeOf(L, 0))
      if (f.hide && (sees(L, 0, x, y, top, 60) || meSees)) continue
      if (!f.hide && !f.far && !meSees) continue
      // at least two towers must be able to see it, so it can always be crossed
      if (!crossable(L, x, y, def.night ? 0.06 : 0.25)) continue
      best = { x, y }
    }
    if (!best) best = { x: 8 + r() * 24, y: 8 + r() * 24 }
    L.plan.push({ t: f.t, ...best })
  }
  return L
}

export function start(L: Level, seed: number): State {
  const d = L.def
  return {
    t: 0, fires: [], crews: d.crews.map((c, i) => ({ id: i, x: c.x, y: c.y, tx: c.x, ty: c.y, state: 'idle', fire: -1, home: [c.x, c.y], spotted: false })),
    lines: [], next: 0, acres: 0, phase: 'play', win: false, why: '', windFrom: d.wind?.from ?? 0, windKmh: d.wind?.kmh ?? 0, shifted: false,
    events: [], rand: rng(seed), lineId: 1, out: 0, spawnT: 12,
  }
}

function ignite(L: Level, S: State, x: number, y: number) {
  const id = S.fires.length
  const nt = L.towers.length
  S.fires.push({ id, x, y, r: 0.02, rMax: 0.02, born: S.t, crew: -1, out: false, seenBy: Array(nt).fill(0), reportAt: Array(nt).fill(-1) })
  S.events.push({ k: 'start', fire: id })
}

// endless: pick a place a fire can be crossed from two towers
function endlessSpot(L: Level, S: State) {
  for (let tries = 0; tries < 600; tries++) {
    const x = 3 + S.rand() * (SIZE - 6), y = 3 + S.rand() * (SIZE - 6)
    if (L.towers.some((t) => Math.hypot(t.x - x, t.y - y) < 4)) continue
    if (L.def.towns.some((t) => Math.hypot(t.x - x, t.y - y) < 4.5)) continue
    if (S.fires.some((f) => !f.out && Math.hypot(f.x - x, f.y - y) < 4)) continue
    if (crossable(L, x, y, 0.25)) return { x, y }
  }
  return { x: 20 + (S.rand() - 0.5) * 20, y: 20 + (S.rand() - 0.5) * 20 }
}

export function windVec(S: State) {
  // wind blows toward from + 180
  const to = ((S.windFrom + 180) * Math.PI) / 180
  return { x: Math.sin(to), y: Math.cos(to), kmh: S.windKmh }
}

export function step(L: Level, S: State, dt: number) {
  if (S.phase !== 'play') return
  const d = L.def
  S.t += dt
  if (d.wind?.shiftAt !== undefined && !S.shifted && S.t >= d.wind.shiftAt) {
    S.shifted = true; S.windFrom = d.wind.to ?? (S.windFrom + 120) % 360; S.events.push({ k: 'shift' })
  }
  // new fires
  if (d.endless) {
    if (S.t >= S.spawnT) {
      const p = endlessSpot(L, S)
      ignite(L, S, p.x, p.y)
      const gap = Math.max(9, 34 - S.fires.length * 1.6)
      S.spawnT = S.t + gap * (0.75 + S.rand() * 0.5)
      if (S.fires.length % 6 === 0) { S.windFrom = (S.windFrom + 60 + S.rand() * 120) % 360; S.windKmh = Math.min(45, S.windKmh + 6); S.events.push({ k: 'shift' }) }
    }
  } else {
    while (S.next < L.plan.length && L.plan[S.next].t <= S.t) { const p = L.plan[S.next++]; ignite(L, S, p.x, p.y) }
  }
  const w = windVec(S)
  const g0 = d.growth ?? 0.0075
  const grow = g0 * (1 + w.kmh / 28)
  // fires
  for (const f of S.fires) {
    if (f.out) continue
    const working = S.crews.some((c) => c.state === 'work' && c.fire === f.id)
    if (working) {
      f.r -= KNOCK * dt
      if (f.r <= 0.02) {
        f.out = true; f.r = 0; S.out++
        S.events.push({ k: 'out', fire: f.id })
        for (const c of S.crews) if (c.fire === f.id) { c.state = 'idle'; c.fire = -1 }
        for (const ln of S.lines) if (ln.fire === f.id) ln.dead = true
        continue
      }
    } else if (f.r < R_MAX) {
      f.r = Math.min(R_MAX, f.r + grow * dt * (f.r < 0.15 ? 0.8 : 1))
      // the head of the fire runs downwind
      const run = grow * 0.55 * (w.kmh / 30) * dt
      f.x = Math.min(SIZE - 0.5, Math.max(0.5, f.x + w.x * run)); f.y = Math.min(SIZE - 0.5, Math.max(0.5, f.y + w.y * run))
    }
    f.rMax = Math.max(f.rMax, f.r)
    // other towers see it and call it in after a pause
    for (let ti = 1; ti < L.towers.length; ti++) {
      if (f.reportAt[ti] === -2) continue
      if (f.reportAt[ti] === -1) {
        if (sees(L, ti, f.x, f.y, visibleTop(L, f.r), hazeOf(L, ti))) {
          const [a, b] = L.towers[ti].delay
          f.reportAt[ti] = S.t + a + S.rand() * (b - a)
        }
      } else if (S.t >= f.reportAt[ti]) {
        f.reportAt[ti] = -2
        const tw = L.towers[ti]
        const e = tw.err ? (S.rand() * 2 - 1) * tw.err : 0
        const deg = Math.round(((bearing(tw.x, tw.y, f.x, f.y) + e) % 360 + 360) % 360)
        S.lines.push({ id: S.lineId++, tower: ti, deg, t: S.t, fire: f.id, mine: false, dead: false })
        S.events.push({ k: 'radio', tower: ti, deg })
      }
    }
    // towns
    for (let k = 0; k < d.towns.length; k++) {
      const tn = d.towns[k]
      if (Math.hypot(tn.x - f.x, tn.y - f.y) < f.r + TOWN_R) {
        S.events.push({ k: 'town', town: k })
        end(S, false, `The fire reached ${tn.name}.`)
        return
      }
    }
  }
  // crews
  for (const c of S.crews) {
    if (c.state !== 'drive') continue
    const dx = c.tx - c.x, dy = c.ty - c.y, dd = Math.hypot(dx, dy)
    const v = CREW_SPEED * dt
    if (dd <= v) {
      c.x = c.tx; c.y = c.ty
      let found: Fire | null = null, bestD = Infinity
      for (const f of S.fires) {
        if (f.out) continue
        const e = Math.hypot(f.x - c.x, f.y - c.y) - f.r
        if (e < CATCH && e < bestD) { bestD = e; found = f }
      }
      if (found) { c.state = 'work'; c.fire = found.id; found.crew = c.id; S.events.push({ k: 'found', crew: c.id, fire: found.id }) }
      else {
        // nothing here, but a crew on the ground can see smoke a few km off and go to it
        let near: Fire | null = null, nd = SPOT
        for (const f of S.fires) { if (f.out) continue; const e = Math.hypot(f.x - c.x, f.y - c.y) - f.r; if (e < nd) { nd = e; near = f } }
        if (near && !c.spotted) { c.spotted = true; c.tx = near.x; c.ty = near.y; S.events.push({ k: 'spot', crew: c.id, deg: Math.round(bearing(c.x, c.y, near.x, near.y)), km: Math.max(0.5, Math.round(Math.hypot(near.x - c.x, near.y - c.y) * 2) / 2) }) }
        else { c.state = 'idle'; S.events.push({ k: 'empty', crew: c.id }) }
      }
    } else { c.x += (dx / dd) * v; c.y += (dy / dd) * v }
  }
  // stray lines of your own fade after a while
  for (const ln of S.lines) if (ln.fire < 0 && !ln.dead && S.t - ln.t > 40) ln.dead = true
  S.acres = S.fires.reduce((a, f) => a + Math.PI * f.rMax * f.rMax * ACRES_PER_KM2, 0)
  if (S.acres > d.limit) { end(S, false, `More than ${d.limit.toLocaleString('en-US')} acres burned.`); return }
  if (!d.endless && S.next >= L.plan.length && S.fires.every((f) => f.out)) end(S, true, 'Every fire is out.')
}

function end(S: State, win: boolean, why: string) {
  S.phase = 'over'; S.win = win; S.why = why
  S.events.push({ k: 'over', win })
}

// you read a bearing off the fire finder
export function takeBearing(L: Level, S: State, deg: number) {
  if (S.phase !== 'play') return
  deg = Math.round(((deg % 360) + 360) % 360)
  const me = L.towers[0]
  // tie it to the fire it points at, if any, so it clears when that fire is out
  let fire = -1, best = 2.5
  for (const f of S.fires) {
    if (f.out) continue
    const a = Math.abs(angDiff(bearing(me.x, me.y, f.x, f.y), deg))
    const tol = Math.max(1.2, (Math.atan2(f.r, Math.hypot(f.x - me.x, f.y - me.y)) * 180) / Math.PI + 1)
    if (a < Math.min(best, tol)) { best = a; fire = f.id }
  }
  S.lines.push({ id: S.lineId++, tower: 0, deg, t: S.t, fire, mine: true, dead: false })
  S.events.push({ k: 'bearing', deg })
}

export function clearLine(S: State, id: number) { const ln = S.lines.find((l) => l.id === id); if (ln) ln.dead = true }

// send the nearest crew that is free; if none is, retask the nearest one still driving
export function dispatch(_L: Level, S: State, x: number, y: number) {
  if (S.phase !== 'play') return -1
  x = Math.min(SIZE, Math.max(0, x)); y = Math.min(SIZE, Math.max(0, y))
  let pick: Crew | null = null, bd = Infinity
  for (const c of S.crews) if (c.state === 'idle') { const d = Math.hypot(c.x - x, c.y - y); if (d < bd) { bd = d; pick = c } }
  if (!pick) for (const c of S.crews) if (c.state === 'drive') { const d = Math.hypot(c.x - x, c.y - y); if (d < bd) { bd = d; pick = c } }
  if (!pick) return -1
  pick.tx = x; pick.ty = y; pick.state = 'drive'; pick.fire = -1; pick.spotted = false
  S.events.push({ k: 'dispatch', crew: pick.id })
  return pick.id
}

export function stamps(L: Level, S: State) {
  if (!S.win) return 0
  return S.acres <= L.def.stamps[0] ? 3 : S.acres <= L.def.stamps[1] ? 2 : 1
}

// end point of a bearing line from a tower to the map edge
export function lineEnd(tx: number, ty: number, deg: number) {
  const a = (deg * Math.PI) / 180, dx = Math.sin(a), dy = Math.cos(a)
  let t = 80
  if (dx > 1e-6) t = Math.min(t, (SIZE - tx) / dx); else if (dx < -1e-6) t = Math.min(t, -tx / dx)
  if (dy > 1e-6) t = Math.min(t, (SIZE - ty) / dy); else if (dy < -1e-6) t = Math.min(t, -ty / dy)
  return { x: tx + dx * t, y: ty + dy * t }
}

export function intersect(ax: number, ay: number, ad: number, bx: number, by: number, bd: number) {
  const a = (ad * Math.PI) / 180, b = (bd * Math.PI) / 180
  const ux = Math.sin(a), uy = Math.cos(a), vx = Math.sin(b), vy = Math.cos(b)
  const den = ux * vy - uy * vx
  if (Math.abs(den) < 0.05) return null
  const t = ((bx - ax) * vy - (by - ay) * vx) / den
  const s = ((bx - ax) * uy - (by - ay) * ux) / den
  if (t < 0.3 || s < 0.3) return null
  const x = ax + ux * t, y = ay + uy * t
  if (x < 0 || y < 0 || x > SIZE || y > SIZE) return null
  return { x, y }
}
