// Floppy Hoops rules and physics. No three.js, no DOM: the solver plays whole matches with this.
// Side view. x runs along the court (-10..10), y is up. Team 0 shoots at the right hoop, team 1 at the left.

export const STEP = 1 / 120
export const HALF = 8.6
const BOARD_X = HALF - 0.7
export const rimFront = (m: Mods) => BOARD_X - Math.max(1.45, 2 * m.ballR + 0.55)
export { BOARD_X }

export interface Mods {
  ballR: number
  gravity: number
  armLen: number
  grip: number // how fast feet stop sliding, 1 = normal, ice ~ 0.08
  bounce: number // ball restitution
  throwSpeed: number
  rimY: number
  wind: number
  hoopMove: number // amplitude of hoop bob, metres
  size: number // player scale
  jump: number
  perTeam: number
}

export const BASE: Mods = { ballR: 0.33, gravity: 17, armLen: 0.95, grip: 1, bounce: 0.72, throwSpeed: 10.6, rimY: 3.05, wind: 0,
  hoopMove: 0, size: 1, jump: 8.2, perTeam: 2 }

export type ModKey = 'big-ball' | 'moon' | 'long-arms' | 'ice' | 'tall-hoops' | 'bouncy' | 'wind' | 'moving-hoops' | 'giants' | 'three' | 'heavy' | 'springs' | 'tiny-ball'
export const MOD_INFO: Record<ModKey, { label: string; apply: (m: Mods, r: () => number) => void }> = {
  'big-ball': { label: 'Big ball', apply: (m) => { m.ballR = 0.58; m.throwSpeed *= 0.96 } },
  'tiny-ball': { label: 'Tiny ball', apply: (m) => { m.ballR = 0.2 } },
  moon: { label: 'Moon gravity', apply: (m) => { m.gravity = 7.5; m.jump *= 0.72; m.throwSpeed *= 0.68 } },
  'long-arms': { label: 'Long arms', apply: (m) => { m.armLen = 1.6 } },
  ice: { label: 'Ice floor', apply: (m) => { m.grip = 0.07 } },
  'tall-hoops': { label: 'Tall hoops', apply: (m) => { m.rimY = 4.2; m.throwSpeed *= 1.15 } },
  bouncy: { label: 'Bouncy ball', apply: (m) => { m.bounce = 0.94 } },
  wind: { label: 'Wind', apply: (m, r) => { m.wind = (r() < 0.5 ? -1 : 1) * (3 + r() * 2) } },
  'moving-hoops': { label: 'Moving hoops', apply: (m) => { m.hoopMove = 0.85 } },
  giants: { label: 'Giants', apply: (m) => { m.size = 1.35; m.jump *= 1.08 } },
  three: { label: 'Three a side', apply: (m) => { m.perTeam = 3 } },
  heavy: { label: 'Heavy ball', apply: (m) => { m.bounce = 0.35; m.throwSpeed *= 0.9; m.ballR = 0.36 } },
  springs: { label: 'Spring legs', apply: (m) => { m.jump *= 1.45 } },
}
export const ALL_MODS = Object.keys(MOD_INFO) as ModKey[]

export function makeMods(keys: ModKey[], r: () => number): Mods {
  const m = { ...BASE }
  for (const k of keys) MOD_INFO[k].apply(m, r)
  return m
}

export interface Player {
  team: 0 | 1
  slot: number
  x: number; y: number; vx: number; vy: number
  th: number // lean, radians, positive leans toward +x
  w: number
  arm: number // 0 hanging, up to ARM_MAX
  armV: number
  grounded: boolean
  coyote: number
  fallen: number
  cd: number // can't grab until this runs out
  hx: number; hy: number // hand position
  hvx: number; hvy: number
  phase: number
  fresh: boolean // pressed since catching the ball, so letting go shoots
}

export interface Ball { x: number; y: number; vx: number; vy: number; spin: number; held: number; py: number; last: 0 | 1; air: number }

export type Ev =
  | { k: 'score'; team: 0 | 1; swish: boolean; x: number; y: number }
  | { k: 'grab'; p: number; steal: boolean }
  | { k: 'throw'; p: number }
  | { k: 'bounce'; v: number; x: number; y: number }
  | { k: 'rim'; v: number }
  | { k: 'board'; v: number }
  | { k: 'land'; v: number; p: number }
  | { k: 'bump'; v: number; x: number; y: number }
  | { k: 'fall'; p: number }
  | { k: 'stall' }
  | { k: 'touch'; p: number; v: number }

export interface World {
  m: Mods
  players: Player[]
  ball: Ball
  score: [number, number]
  t: number
  since: number // seconds since anyone held or touched the ball
  keys: [boolean, boolean]
  prev: [boolean, boolean]
  rng: () => number
  rimTouched: boolean
  /** per team: how well shots are judged (1 = always the right speed) and how much they scatter */
  touch: [number, number]
  scatter: [number, number]
}

export const ARM_MAX = 2.7
const SWAY = 0.4
const SWAY_W = 3.3
/** A holder's arm rises this fast (rad/s); let go once it passes MIN_SHOT to shoot. */
/** A loose ball nobody has touched for this long counts as stuck and gets dropped again at centre court. */
const STUCK = 10
export const HOLD_RAISE = 2.6
/** With the ball, the arm stops here: overhead and a little forward, never behind the head. */
export const HOLD_MAX = 1.5
function clamp(v: number, a: number, b: number) { return v < a ? a : v > b ? b : v }
export const MIN_SHOT = 0.5
/** Chance that an opponent's hand on the ball takes it; a miss leaves that hand out for STEAL_CD. */
const STEAL = 0.4
const STEAL_CD = 0.35
/** A player who just caught the ball can't lose it to a hand for this long. */
const SAFE = 0.45
/** Arc of a shot above the horizontal, from how far the arm got raised. About 1.05 rad drops in best. */
export const arcFor = (arm: number) => clamp(0.75 + 0.3 * arm, 0.85, 1.2)
const facing = (p: Player) => (p.team === 0 ? 1 : -1)

export function rng(seed: number) {
  let a = seed >>> 0 || 1
  return () => ((a = (a * 1664525 + 1013904223) >>> 0) / 4294967296)
}

export function hoopY(w: World, side: number) {
  return w.m.rimY + (w.m.hoopMove ? Math.sin(w.t * 1.15 + (side > 0 ? 0 : 1.9)) * w.m.hoopMove : 0)
}

export function makeWorld(m: Mods, seed: number): World {
  const w: World = { m, players: [], ball: { x: 0, y: 5, vx: 0, vy: 0, spin: 0, held: -1, py: 5, last: 0, air: 9 }, score: [0, 0], t: 0, since: 0,
    keys: [false, false], prev: [false, false], rng: rng(seed), rimTouched: false, touch: [1, 1], scatter: [0.015, 0.015] }
  resetPoint(w, m)
  return w
}

/** Lines everyone up for the next point and drops the ball at centre court. */
export function resetPoint(w: World, m: Mods) {
  w.m = m
  w.players = []
  const xs = m.perTeam === 3 ? [2, 4, 6] : [2.8, 5.4]
  for (const team of [0, 1] as const) {
    for (let s = 0; s < m.perTeam; s++) {
      const x = (team === 0 ? -1 : 1) * xs[s]
      w.players.push({ team, slot: s, x, y: 0.75 * m.size, vx: 0, vy: 0, th: (w.rng() - 0.5) * 0.1, w: 0, arm: 0, armV: 0, grounded: true,
        coyote: 0, fallen: 0, cd: 0, hx: x, hy: 0.5, hvx: 0, hvy: 0, phase: w.rng() * Math.PI * 2, fresh: false })
    }
  }
  const b = w.ball
  b.x = (w.rng() - 0.5) * 0.6
  b.y = 5.2
  b.py = b.y
  b.vx = (w.rng() - 0.5) * 1.2
  b.vy = 0
  b.spin = 0
  b.held = -1
  w.since = 0
  w.rimTouched = false
}

export function bodyPoints(p: Player, s: number) {
  const ax = Math.sin(p.th), ay = Math.cos(p.th)
  return {
    ax, ay,
    footX: p.x - ax * 0.75 * s, footY: p.y - ay * 0.75 * s,
    torsoX: p.x + ax * 0.3 * s, torsoY: p.y + ay * 0.3 * s, torsoR: 0.4 * s,
    headX: p.x + ax * 1.05 * s, headY: p.y + ay * 1.05 * s, headR: 0.32 * s,
    shX: p.x + ax * 0.7 * s, shY: p.y + ay * 0.7 * s,
  }
}

function handOf(p: Player, m: Mods) {
  const b = bodyPoints(p, m.size)
  const f = facing(p)
  const a = f * p.arm
  // hanging straight down along the body, swung forward by `arm`
  const dx = -b.ax, dy = -b.ay
  const L = m.armLen * m.size
  return { x: b.shX + (dx * Math.cos(a) - dy * Math.sin(a)) * L, y: b.shY + (dx * Math.sin(a) + dy * Math.cos(a)) * L }
}


export function step(w: World, dt: number, ev: Ev[]) {
  const m = w.m
  w.t += dt
  w.since += dt
  const evStart = ev.length
  const s = m.size
  const pressed: [boolean, boolean] = [w.keys[0] && !w.prev[0], w.keys[1] && !w.prev[1]]

  for (let i = 0; i < w.players.length; i++) {
    const p = w.players[i]
    const f = facing(p)
    const key = w.keys[p.team]
    p.cd = Math.max(0, p.cd - dt)
    if (p.fallen > 0) p.fallen -= dt

    // jump
    if (pressed[p.team] && (p.grounded || p.coyote > 0) && p.fallen <= 0) {
      const J = m.jump * (0.94 + w.rng() * 0.12)
      p.vx = Math.sin(p.th) * J * 1.1 + f * 1.2
      p.vy = Math.cos(p.th) * J
      p.w += f * (0.55 + w.rng() * 0.45)
      p.grounded = false
      p.coyote = 0
    }
    // arms swing up while the key is held and drop when it's let go
    const holding = w.ball.held === i
    if (holding && pressed[p.team]) p.fresh = true
    p.armV = key && p.fallen <= 0 ? (holding ? HOLD_RAISE : 10) : -7
    p.arm = clamp(p.arm + p.armV * dt, 0, holding ? HOLD_MAX : ARM_MAX)
    if ((p.arm === 0 && p.armV < 0) || (p.arm === ARM_MAX && p.armV > 0)) p.armV = 0

    p.vy -= m.gravity * dt
    p.vx *= 1 - 0.15 * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.th += p.w * dt

    const b = bodyPoints(p, s)
    const wasGrounded = p.grounded
    if (b.footY <= 0) {
      p.y -= b.footY
      if (!wasGrounded && p.vy < -4) ev.push({ k: 'land', v: -p.vy, p: i })
      if (p.vy < 0) p.vy = 0
      p.grounded = true
      p.coyote = 0.08
      // feet grab the floor; on ice they barely do
      p.vx *= Math.exp(-dt * 7 * m.grip)
      // legs pull the body upright, with overshoot, so the player wobbles
      // standing players sway back and forth; time the press to the sway to pick a direction
      const sway = p.fallen > 0 ? 0 : SWAY * Math.sin(w.t * SWAY_W + p.phase)
      const K = p.fallen > 0 ? 30 : 46, C = p.fallen > 0 ? 7 : 3.2
      p.w += (-K * (p.th - sway) - C * p.w + Math.sin(p.th) * 4) * dt
      if (Math.abs(p.th) > 1.45 && p.fallen <= 0) {
        p.fallen = 0.5
        ev.push({ k: 'fall', p: i })
      }
      if (p.fallen > 0) p.th = clamp(p.th, -1.45, 1.45)
    } else {
      p.grounded = false
      p.coyote = Math.max(0, p.coyote - dt)
      // in the air they try to get their feet back under them, not always in time
      p.w += (-10 * p.th - 1.6 * p.w) * dt
    }
    const lim = HALF - 0.45 * s
    if (p.x < -lim) { p.x = -lim; p.vx = Math.abs(p.vx) * 0.3 }
    if (p.x > lim) { p.x = lim; p.vx = -Math.abs(p.vx) * 0.3 }

    const h = handOf(p, m)
    p.hvx = (h.x - p.hx) / dt
    p.hvy = (h.y - p.hy) / dt
    p.hx = h.x
    p.hy = h.y
  }

  // bodies push each other apart and knock each other over
  for (let i = 0; i < w.players.length; i++)
    for (let j = i + 1; j < w.players.length; j++) {
      const A = w.players[i], B = w.players[j]
      if (Math.abs(A.x - B.x) > 3 * s) continue
      const a = bodyPoints(A, s), b = bodyPoints(B, s)
      for (const [ax, ay, ar, isHeadA] of [[a.torsoX, a.torsoY, a.torsoR, 0], [a.headX, a.headY, a.headR, 1]] as const)
        for (const [bx, by, br, isHeadB] of [[b.torsoX, b.torsoY, b.torsoR, 0], [b.headX, b.headY, b.headR, 1]] as const) {
          const dx = bx - ax, dy = by - ay
          const d = Math.hypot(dx, dy)
          const ov = ar + br - d
          if (ov <= 0 || d < 1e-6) continue
          const nx = dx / d, ny = dy / d
          A.x -= nx * ov * 0.5; A.y -= ny * ov * 0.25
          B.x += nx * ov * 0.5; B.y += ny * ov * 0.25
          // whoever is on top can jump off the one underneath
          if (ny > 0.5) { B.coyote = 0.12; if (B.vy < 0) B.vy *= 0.5 }
          else if (ny < -0.5) { A.coyote = 0.12; if (A.vy < 0) A.vy *= 0.5 }
          const rv = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny
          if (rv < 0) {
            const jimp = -rv * 0.65
            A.vx -= nx * jimp; A.vy -= ny * jimp * 0.5
            B.vx += nx * jimp; B.vy += ny * jimp * 0.5
            // a hit high on the body tips it over
            A.w -= nx * jimp * (isHeadA ? 0.9 : 0.35)
            B.w += nx * jimp * (isHeadB ? 0.9 : 0.35)
            if (jimp > 2.5) ev.push({ k: 'bump', v: jimp, x: (ax + bx) / 2, y: (ay + by) / 2 })
            const bh = w.ball.held
            if (jimp > 3 && A.team !== B.team && w.ball.air > SAFE && (bh === i || bh === j)) {
              const hit = bh === i ? -1 : 1
              w.ball.held = -1
              w.ball.air = 0.3
              w.ball.last = (bh === i ? B : A).team
              w.ball.vx = hit * nx * 3 + (w.rng() - 0.5)
              w.ball.vy = 3.5
              w.players[bh].cd = 0.4
              ev.push({ k: 'grab', p: bh === i ? j : i, steal: true })
            }
          }
        }
    }

  ballStep(w, dt, ev)
  w.prev[0] = w.keys[0]
  w.prev[1] = w.keys[1]
  // play only restarts when the ball is stuck: loose and untouched for a long time
  if (w.ball.held >= 0) w.since = 0
  else for (let k = evStart; k < ev.length; k++) { const e = ev[k]; if (e.k === 'grab' || e.k === 'throw' || e.k === 'touch') w.since = 0 }
  if (w.since > STUCK) { ev.push({ k: 'stall' }); resetPoint(w, w.m) }
}

function ballStep(w: World, dt: number, ev: Ev[]) {
  const m = w.m
  const b = w.ball
  const r = m.ballR
  b.py = b.y
  b.air += dt

  if (b.held >= 0) {
    const p = w.players[b.held]
    const f = facing(p)
    b.x = p.hx + f * r * 0.4
    b.y = p.hy
    b.vx = p.hvx; b.vy = p.hvy
    b.spin = 0
    // letting go of the button with the arm raised shoots, always toward the basket being attacked.
    // How long the button was held sets the arc; leaning or a bad arc costs accuracy.
    const key = w.keys[p.team]
    if (!key && p.fresh && p.arm >= MIN_SHOT && p.fallen <= 0) {
      const arc = arcFor(p.arm) + (w.rng() - 0.5) * 0.12 * (1 + Math.abs(p.th))
      const tx = f * Math.cos(arc), ty = Math.sin(arc)
      const ux = p.vx * 0.3, uy = p.vy * 0.3
      const ideal = aimSpeed(w, b.x, b.y, tx, ty, ux, uy, f)
      const judged = m.throwSpeed + (ideal - m.throwSpeed) * w.touch[p.team]
      const err = w.scatter[p.team] + 0.05 * Math.abs(p.th) + 0.08 * Math.abs(arcFor(p.arm) - 1.05)
      const sp = judged * (1 + (w.rng() - 0.5) * 2 * err)
      b.vx = tx * sp + ux
      b.vy = ty * sp + uy
      b.spin = -f * 9
      b.held = -1
      b.last = p.team
      b.air = 0
      p.cd = 0.35
      ev.push({ k: 'throw', p: w.players.indexOf(p) })
    } else {
      // an opponent's hand on the ball can rip it away; their body barging in can too
      for (let i = 0; b.air > SAFE && i < w.players.length; i++) {
        const q = w.players[i]
        if (q.team === p.team || q.cd > 0 || q.fallen > 0) continue
        const reach = r + (q.arm > 0.6 ? 0.42 : 0.3) * m.size
        if (Math.hypot(q.hx - b.x, q.hy - b.y) < reach) {
          if (w.rng() > STEAL) { q.cd = STEAL_CD; continue }
          b.held = i
          b.air = 0
          q.fresh = w.keys[q.team]
          if (q.arm > HOLD_MAX) q.arm = HOLD_MAX
          b.last = q.team
          p.cd = 0.5
          ev.push({ k: 'grab', p: i, steal: true })
          break
        }
      }
    }
    return
  }

  b.vy -= m.gravity * dt
  b.vx += m.wind * dt * (b.y > 1 ? 1 : 0.3)
  b.vx *= 1 - 0.05 * dt
  b.x += b.vx * dt
  b.y += b.vy * dt
  b.spin *= 1 - 0.5 * dt

  // floor, walls, ceiling
  if (b.y < r) {
    b.y = r
    if (b.vy < 0) {
      if (b.vy < -2) ev.push({ k: 'bounce', v: -b.vy, x: b.x, y: 0 })
      b.vy = -b.vy * m.bounce
      b.vx = b.vx * 0.86 + b.spin * r * 0.05
      b.spin = -b.vx / r
    }
  }
  if (b.x < -HALF + r) { b.x = -HALF + r; b.vx = Math.abs(b.vx) * 0.7 }
  if (b.x > HALF - r) { b.x = HALF - r; b.vx = -Math.abs(b.vx) * 0.7 }
  if (b.y > 14 - r) { b.y = 14 - r; b.vy = -Math.abs(b.vy) * 0.6 }

  // hoops: a backboard segment and a rim point at each end
  for (const side of [-1, 1]) {
    const ry = hoopY(w, side)
    const bx = side * BOARD_X
    if (b.y > ry - 0.2 && b.y < ry + 1.15 && Math.abs(b.x - bx) < r) {
      const v = Math.abs(b.vx)
      b.x = bx - side * r
      if (b.vx * side > 0) { b.vx = -b.vx * 0.62; if (v > 1.5) ev.push({ k: 'board', v }) }
    } else {
      const cy = clamp(b.y, ry - 0.2, ry + 1.15)
      const dx = b.x - bx, dy = b.y - cy
      const d = Math.hypot(dx, dy)
      if (d < r && d > 1e-6) collidePoint(b, bx, cy, r, 0.6, ev, 'board')
    }
    const rf = rimFront(m)
    // a forgiving rim: a ball dropping just over the opening drifts toward the middle
    const mid = side * (BOARD_X + rf) / 2
    if (b.vy < 0 && b.y > ry && b.y < ry + 0.9 && Math.abs(b.x - mid) < (BOARD_X - rf) / 2 + 0.5) b.vx += (mid - b.x) * 14 * dt
    if (collidePoint(b, side * rf, ry, r + 0.05, 0.55, ev, 'rim')) w.rimTouched = true

    // basket: the centre passes down through the rim between the front and the board
    const lo = Math.min(side * rf, side * BOARD_X), hi = Math.max(side * rf, side * BOARD_X)
    if (b.py >= ry && b.y < ry && b.vy < 0 && b.x > lo + 0.05 && b.x < hi - 0.05) {
      const team = side > 0 ? 0 : 1
      ev.push({ k: 'score', team, swish: !w.rimTouched, x: b.x, y: ry })
      w.score[team]++
      w.since = 0
      // slow the ball through the net
      b.vx *= 0.25
      b.vy *= 0.5
    }
  }

  // bodies
  for (let i = 0; i < w.players.length; i++) {
    const p = w.players[i]
    // a fresh shot clears the crowd around the shooter, and never hits the shooter's own side
    if (b.air < 0.06 || (b.air < 0.5 && b.last === p.team)) continue
    const bp = bodyPoints(p, m.size)
    for (const [cx, cy, cr] of [[bp.torsoX, bp.torsoY, bp.torsoR], [bp.headX, bp.headY, bp.headR]]) {
      const dx = b.x - cx, dy = b.y - cy
      const d = Math.hypot(dx, dy)
      if (d < cr + r && d > 1e-6) {
        const nx = dx / d, ny = dy / d
        b.x = cx + nx * (cr + r)
        b.y = cy + ny * (cr + r)
        const rvx = b.vx - p.vx, rvy = b.vy - p.vy
        const vn = rvx * nx + rvy * ny
        if (vn < 0) {
          b.vx -= (1 + 0.5) * vn * nx
          b.vy -= (1 + 0.5) * vn * ny
          p.w -= nx * vn * 0.08
          if (-vn > 1.5) ev.push({ k: 'touch', p: i, v: -vn })
        }
      }
    }
  }

  // hands catch a loose ball
  let best = -1, bd = Infinity
  for (let i = 0; i < w.players.length; i++) {
    const p = w.players[i]
    if (p.cd > 0 || p.fallen > 0) continue
    if (b.air < 0.3 && p.team === b.last) continue
    const d = Math.hypot(p.hx - b.x, p.hy - b.y)
    const reach = r + (p.arm > 0.6 && p.team !== b.last ? 0.45 : 0.3) * m.size
    if (d < reach && d < bd) { bd = d; best = i }
    // a slow ball near the floor gets scooped up by anyone standing on it or hopping low over it
    else if (b.y < 1.2 && Math.hypot(b.vx, b.vy) < 4 && Math.abs(p.x - b.x) < 0.5 * m.size + r && bodyPoints(p, m.size).footY < b.y + r + 0.5 && d + 1 < bd) { bd = d + 1; best = i }
  }
  if (best >= 0) {
    b.held = best
    b.air = 0
    w.players[best].fresh = w.keys[w.players[best].team]
    if (w.players[best].arm > HOLD_MAX) w.players[best].arm = HOLD_MAX
    b.last = w.players[best].team
    w.rimTouched = false
    ev.push({ k: 'grab', p: best, steal: false })
  }
}

/**
 * Shot speed. A throw that leaves pointing at the basket gets a speed that carries it to the rim,
 * the way a player judges distance. A throw pointing anywhere else goes at plain arm speed.
 */
function aimSpeed(w: World, x0: number, y0: number, tx: number, ty: number, ux: number, uy: number, f: number) {
  const m = w.m
  const base = m.throwSpeed
  const hx = f * (BOARD_X + rimFront(m)) / 2
  const hy = hoopY(w, f) + 0.15
  const dx = hx - x0, dy = hy - y0
  if (tx * f < 0.15 || ty < 0.05 || Math.abs(dx) > 11) return base
  const heightAt = (v: number) => {
    const vx = tx * v + ux, vy = ty * v + uy
    if (vx * f <= 0.2) return -99
    const T = dx / vx
    return vy * T - 0.5 * m.gravity * T * T
  }
  let lo = base * 0.45, hi = base * 1.35
  if (heightAt(hi) < dy) return hi // can't reach: give it everything
  for (let k = 0; k < 22; k++) {
    const mid = (lo + hi) / 2
    if (heightAt(mid) < dy) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

function collidePoint(b: Ball, px: number, py: number, rr: number, e: number, ev: Ev[], kind: 'rim' | 'board') {
  const dx = b.x - px, dy = b.y - py
  const d = Math.hypot(dx, dy)
  if (d >= rr || d < 1e-6) return false
  const nx = dx / d, ny = dy / d
  b.x = px + nx * rr
  b.y = py + ny * rr
  const vn = b.vx * nx + b.vy * ny
  if (vn < 0) {
    b.vx -= (1 + e) * vn * nx
    b.vy -= (1 + e) * vn * ny
    if (-vn > 1) ev.push({ k: kind, v: -vn })
  }
  return true
}

// ---------- computer player ----------

export interface Skill { react: number; miss: number; aim: number; touch: number; scatter: number }
export const SKILLS: Skill[] = [
  { react: 0.8, miss: 0.35, aim: 0.5, touch: 0.45, scatter: 0.12 },
  { react: 0.6, miss: 0.25, aim: 0.65, touch: 0.6, scatter: 0.09 },
  { react: 0.45, miss: 0.16, aim: 0.75, touch: 0.72, scatter: 0.065 },
  { react: 0.32, miss: 0.1, aim: 0.85, touch: 0.84, scatter: 0.045 },
  { react: 0.26, miss: 0.08, aim: 0.88, touch: 0.88, scatter: 0.04 },
]
/** Stands in for a good human in the solver: decent timing and the full shot judgement every player gets. */
export const BOT: Skill = { react: 0.25, miss: 0.05, aim: 0.95, touch: 1, scatter: 0.015 }
export const HUMAN = { touch: 1, scatter: 0.015 }
export interface Brain { hold: number; wait: number; had: number }
export const newBrain = (): Brain => ({ hold: 0, wait: 0, had: 0 })

/** Decides whether a team's single button is held this step. */
export function think(w: World, team: 0 | 1, sk: Skill, br: Brain, dt: number): boolean {
  const own = w.ball.held >= 0 && w.players[w.ball.held].team === team
  br.had = own ? br.had + dt : 0
  if (br.hold > 0) { br.hold -= dt; return true }
  if (br.wait > 0) { br.wait -= dt; return false }
  const f = team === 0 ? 1 : -1
  const mine = w.players.filter((p) => p.team === team)
  const b = w.ball
  const ready = mine.some((p) => p.grounded && p.fallen <= 0)
  const r = w.rng
  let go = false
  let hold = 0.16 + r() * 0.12
  const holder = b.held >= 0 ? w.players[b.held] : null
  if (holder && holder.team === team) {
    // hop toward the basket with short taps, then hold and let go to shoot
    const dist = Math.abs(f * (BOARD_X - 0.6) - holder.x)
    const lean = holder.th * f
    const pressure = w.players.some((q) => q.team !== team && Math.abs(q.x - holder.x) < 1.4)
    const range = w.m.rimY > 4 ? 6.4 : 7.6
    if (holder.fallen > 0) return false
    if ((dist > 1.6 && dist < range && Math.abs(lean) < 0.35) || (pressure && dist > 1.2 && dist < range + 0.8) || br.had > 3) {
      go = r() < sk.aim || pressure
      // arm angle at release sets the arc (see arcFor); about 1.0 rad drops in best, worse players spray it
      const want = (dist < 3.5 ? 1.1 : 1.0) + (r() - 0.5) * (1 - sk.aim) * 1.4
      hold = Math.max(MIN_SHOT + 0.02, want) / HOLD_RAISE
    } else if (holder.grounded && (dist <= 1.6 ? lean < 0.12 : lean > -0.12)) {
      // too close: hop back out; otherwise hop in
      go = true
      hold = 0.06
    }
  } else {
    if (!ready) return false
    const target = holder ? holder.x : b.x + b.vx * 0.25
    let near = mine[0]
    for (const p of mine) if (Math.abs(p.x - target) < Math.abs(near.x - target)) near = p
    const dx = target - near.x
    const close = Math.abs(dx) < 1.6 && b.y < 4.2
    if (close) go = true
    else if (Math.sign(dx) === f) go = near.th * f > -0.25
    else go = near.th * f < -0.18 // wait for a backward wobble to hop back
    if (!holder && b.y > 2.4 && Math.abs(dx) < 2.2 && b.vy < 0) go = true
  }
  if (go && r() < sk.miss) go = false
  if (!go) { br.wait = 0.05; return false }
  br.hold = hold
  br.wait = sk.react * (0.7 + r() * 0.6)
  return true
}
