// The snow fort bot. It reads the same State a player sees and returns the same Input a player sends.
import { feet, height, landing, snowInReach, rand, BALL, CROUCH_H, STAND_H, HALF_W, R, G, NO_INPUT, type BotSkill, type Input, type LevelDef, type Side, type State, type Kid, type Ball } from './rules.ts'

export interface Bot { side: Side; skill: BotSkill; wait: number; want: number; home: number; homeT: number; waited: number; ducking: number }
export function makeBot(side: Side, skill: BotSkill): Bot {
  return { side, skill, wait: skill.think, want: -1, home: NaN, homeT: 0, waited: 0, ducking: 0 }
}

// would this ball hit a kid standing where they are now, and how soon?
function threat(S: State, k: Kid, b: Ball, h: number) {
  let x = b.x, y = b.y, vx = b.vx, vy = b.vy
  const f = feet(S, k), dt = 1 / 60
  for (let t = 0; t < 2; t += dt) {
    vy -= G * dt; vx += S.wind * dt; x += vx * dt; y += vy * dt
    if (x > k.x - HALF_W - R - 0.05 && x < k.x + HALF_W + R + 0.05 && y > f - R && y < f + h + R) return t
    if (vy < 0 && y < f - 0.3) return -1
  }
  return -1
}

function aim(S: State, side: Side, foe: Kid): number {
  const yT = feet(S, foe) + (foe.crouch ? CROUCH_H * 0.6 : STAND_H * 0.62)
  const want = foe.x
  // landing x grows with charge toward the foe: bisect for the charge that meets them
  const dir = S.kids[side].dir
  let lo = 0, hi = 1
  for (let n = 0; n < 18; n++) {
    const m = (lo + hi) / 2
    const x = landing(S, side, m, yT)
    if ((x - want) * dir < 0) lo = m; else hi = m
  }
  return (lo + hi) / 2
}

function gauss(S: State) { return (rand(S) + rand(S) + rand(S) - 1.5) * 1.41 }

export function decide(L: LevelDef, S: State, B: Bot, dt: number): Input {
  const me = S.kids[B.side], foe = S.kids[(1 - B.side) as Side]
  const sk = B.skill
  if (me.stun > 0) { B.want = -1; B.wait = sk.think * (0.6 + rand(S) * 0.6); return NO_INPUT }
  const inp: Input = { left: false, right: false, crouch: false, throw: false }
  const sgn = me.dir // +1 for the left fort
  const wallIn = -sgn * L.wallX, wallOut = -sgn * (L.wallX + L.wallW) // wall's faces in world x
  if (Number.isNaN(B.home)) B.home = wallOut - sgn * 0.32

  // incoming: duck if it would hit us standing
  let danger = -1
  for (const b of S.balls) {
    if (!b.live || b.owner === B.side || b.age < sk.react) continue
    const t = threat(S, me, b, STAND_H)
    if (t >= 0 && (danger < 0 || t < danger)) danger = t
  }
  if (danger >= 0) B.ducking = 0.35
  B.ducking = Math.max(0, B.ducking - dt)
  if (B.ducking > 0) {
    inp.crouch = true
    // still in the way while crouched: shuffle along
    for (const b of S.balls) if (b.live && b.owner !== B.side && b.age >= sk.react && threat(S, me, b, CROUCH_H) >= 0) {
      const away = b.vx * sgn < 0 ? sgn : -sgn
      if (away > 0) inp.right = true; else inp.left = true
      inp.crouch = false
    }
    B.want = -1
    return inp
  }

  // out of snowballs: get some
  if (!me.balls.length || (me.crouch && me.balls.length < (sk.smart ? 3 : 2) && foe.charging === false && B.waited < sk.patience)) {
    if (!me.balls.length) B.waited = 0
    // smart bots look for loose snow first so they do not eat their own wall
    let spot = B.home
    if (sk.smart && snowInReach(S, me) < BALL) {
      let best = Infinity
      for (let x = B.home; Math.abs(x - B.home) < 3.2; x -= sgn * 0.2) {
        const probe: Kid = { ...me, x }
        if (snowInReach(S, probe) >= BALL * 1.5) { const d = Math.abs(x - me.x); if (d < best) { best = d; spot = x } }
      }
    }
    if (Math.abs(spot - me.x) > 0.12) { if (spot > me.x) inp.right = true; else inp.left = true; return inp }
    inp.crouch = true
    B.waited += dt
    return inp
  }

  // pack one hard if the foe is hiding and we have a full hand
  if (L.ice && me.balls.length === 3 && !me.balls.includes(true) && foe.crouch && sk.smart) { inp.crouch = true; return inp }

  // walk home if pushed off it
  B.homeT -= dt
  if (B.homeT <= 0) { B.homeT = 2 + rand(S) * 3; B.home = wallOut - sgn * (0.28 + rand(S) * (sk.smart ? 0.5 : 1.4)) }
  void wallIn
  if (!me.charging && Math.abs(B.home - me.x) > 0.15) { if (B.home > me.x) inp.right = true; else inp.left = true; return inp }

  // throw: wait a moment, and a patient bot waits for the foe to stand up
  if (!me.charging) {
    B.wait -= dt
    const exposed = !foe.crouch || foe.stun > 0
    B.waited += dt
    if (B.wait > 0 || (!exposed && B.waited < sk.patience)) { inp.crouch = true; return inp }
    B.want = Math.max(0, Math.min(1, aim(S, B.side, foe) + gauss(S) * sk.noise))
    B.wait = sk.think * (0.6 + rand(S) * 0.8)
    B.waited = 0
    inp.throw = true
    return inp
  }
  // winding up: let go at the charge we want
  inp.throw = me.charge < B.want
  void height
  return inp
}
