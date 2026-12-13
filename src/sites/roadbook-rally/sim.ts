// Car physics and the course-car driver. No three.js, no DOM: the solver runs this headless.
import { frame, locate, VERGE, type Track } from './track.ts'

export const STEP = 1 / 120
export const G = 9.81
const WHEELBASE = 2.6
const VMAX = 52

export interface Ctl { throttle: number; brake: number; steer: number; hand: boolean }

export interface Car {
  x: number; y: number; z: number
  vx: number; vy: number; vz: number
  h: number // heading
  r: number // yaw rate
  i: number // nearest track index
  lat: number
  s: number
  gyPrev: number
  air: boolean
  airT: number
  crashT: number
  crashes: number
  t: number
  split: number
  done: boolean
  slip: number
  vf: number
  zone: number // 0 road, 1 water, 2 ice, 3 verge
}

export type Ev =
  | { k: 'crash' }
  | { k: 'respawn' }
  | { k: 'land'; v: number }
  | { k: 'air' }
  | { k: 'split'; n: number; t: number }
  | { k: 'finish'; t: number }
  | { k: 'splash' }

export function newCar(t: Track): Car {
  return { x: t.px[4], y: t.py[4], z: t.pz[4], vx: 0, vy: 0, vz: 0, h: t.hd[4], r: 0, i: 4, lat: 0, s: t.s[4],
    gyPrev: t.py[4], air: false, airT: 0, crashT: 0, crashes: 0, t: 0, split: 0, done: false, slip: 0, vf: 0, zone: 0 }
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
export const steerMax = (vf: number) => 0.6 / (1 + Math.abs(vf) / 18)

function respawn(t: Track, c: Car) {
  const i = Math.max(4, c.i - 6)
  c.x = t.px[i]; c.z = t.pz[i]; c.y = t.py[i]; c.h = t.hd[i]; c.i = i
  c.vx = c.vz = c.vy = c.r = 0
  c.gyPrev = t.py[i]
  c.air = false
}

export function step(t: Track, c: Car, ctl: Ctl, dt: number, ev: Ev[]) {
  if (c.done) return
  c.t += dt
  if (c.crashT > 0) {
    c.crashT -= dt
    if (c.crashT <= 0) { respawn(t, c); ev.push({ k: 'respawn' }) }
    return
  }
  c.i = locate(t, c.x, c.z, c.i)
  const f = frame(t, c.x, c.z, c.i)
  c.lat = f.lat
  c.s = f.s
  const halfW = t.width[c.i] / 2
  const off = Math.abs(f.lat) - halfW

  // vertical: the car follows the road until the road falls away faster than gravity
  const vg = (f.y - c.gyPrev) / dt
  c.gyPrev = f.y
  c.vy -= G * dt
  c.y += c.vy * dt
  if (c.y <= f.y) {
    if (c.air) {
      const hit = vg - c.vy
      ev.push({ k: 'land', v: hit })
      c.air = false
      if (off > VERGE) { crash(c, ev); return }
    }
    c.y = f.y
    c.vy = vg
    c.airT = 0
  } else if (c.y > f.y + 0.06 && !c.air) {
    c.air = true
    ev.push({ k: 'air' })
  }
  if (c.air) c.airT += dt

  const fx = Math.cos(c.h), fz = Math.sin(c.h)
  const rx = -fz, rz = fx
  let vf = c.vx * fx + c.vz * fz
  let vl = c.vx * rx + c.vz * rz

  if (!c.air) {
    if (off > VERGE) { crash(c, ev); return }
    let mu = t.grip
    let drag = t.drag
    const z = t.zone[c.i]
    c.zone = 0
    if (off > 0) { mu *= 0.62; drag += 4.5; c.zone = 3 }
    else if (z === 2) { mu = 0.26; c.zone = 2 }
    else if (z === 1) { drag += 9; c.zone = 1; if (Math.abs(vf) > 4 && t.zone[Math.max(0, c.i - 1)] !== 1) ev.push({ k: 'splash' }) }

    const delta = ctl.steer * steerMax(vf)
    let rT = (vf * Math.tan(delta)) / WHEELBASE
    if (ctl.hand) rT *= 1.55
    const yawLim = 9 * mu
    c.r += clamp(rT - c.r, -yawLim * dt, yawLim * dt)

    const traction = mu * G * 0.85
    let a = Math.min(traction, ctl.throttle * 11 * Math.max(0, 1 - vf / VMAX))
    if (ctl.brake > 0) {
      if (vf > 0.5) a -= ctl.brake * mu * G * 0.95
      else if (vf > -9) a -= ctl.brake * 5
    }
    if (ctl.hand && Math.abs(vf) > 0.3) a -= Math.sign(vf) * mu * 3.5
    a -= 0.0011 * vf * Math.abs(vf)
    if (Math.abs(vf) > 0.15) a -= Math.sign(vf) * drag
    else if (ctl.throttle === 0 && ctl.brake === 0) vf *= 0.9
    vf += a * dt

    const latLim = mu * G * (ctl.hand ? 0.42 : 1)
    vl += clamp(-vl / dt, -latLim, latLim) * dt
    c.slip = Math.abs(vl)
  } else {
    c.r *= 0.995
    vf -= 0.0011 * vf * Math.abs(vf) * dt
    c.zone = 0
  }
  c.vf = vf
  c.vx = fx * vf + rx * vl
  c.vz = fz * vf + rz * vl
  c.h += c.r * dt
  c.x += c.vx * dt
  c.z += c.vz * dt

  while (c.split < t.splits.length && c.s >= t.splits[c.split]) {
    ev.push({ k: 'split', n: c.split, t: c.t })
    c.split++
  }
  if (c.s >= t.finishS) {
    c.done = true
    ev.push({ k: 'finish', t: c.t })
  }
}

function crash(c: Car, ev: Ev[]) {
  c.crashT = 1.6
  c.crashes++
  c.vx = c.vz = c.vy = c.r = 0
  ev.push({ k: 'crash' })
}

/** Speed the course car allows at index k (m/s). */
function limitAt(t: Track, k: number, margin: number) {
  const mu = t.zone[k] === 2 ? 0.26 : t.grip
  let v = 60
  const kap = Math.max(t.kap[k], t.kap[Math.max(0, k - 1)], t.kap[Math.min(t.n - 1, k + 1)])
  if (kap > 1e-4) v = Math.min(v, Math.sqrt((mu * G * margin) / kap))
  if (t.zone[k] === 1) v = Math.min(v, 14)
  if (t.width[k] < 5) v = Math.min(v, 24)
  return v
}

/** The course car: pure pursuit on the centreline with braking points planned from curvature. */
export function autopilot(t: Track, c: Car, margin = 0.8): Ctl {
  const vf = c.vf
  const i = c.i
  const Ld = 5 + Math.abs(vf) * 0.42
  let j = i
  while (j < t.n - 1 && t.s[j] - c.s < Ld) j++
  const dx = t.px[j] - c.x, dz = t.pz[j] - c.z
  const fx = Math.cos(c.h), fz = Math.sin(c.h)
  const along = dx * fx + dz * fz
  const side = -dx * fz + dz * fx
  const alpha = Math.atan2(side, along)
  const delta = Math.atan((2 * WHEELBASE * Math.sin(alpha)) / Ld)
  const steer = clamp(delta / steerMax(vf), -1, 1)

  // plan: the slowest corner ahead, reached with braking
  let allow = 60
  const decel = t.grip * G * 0.6
  const reach = (vf * vf) / (2 * decel) + 30
  for (let k = i; k < t.n && t.s[k] - c.s < reach; k++) {
    const d = Math.max(0, t.s[k] - c.s)
    const lk = limitAt(t, k, margin)
    allow = Math.min(allow, Math.sqrt(lk * lk + 2 * (t.zone[k] === 2 ? 0.26 * G * 0.5 : decel) * d))
    // don't take off over a crest when a corner follows within 50 m
    if (t.kv[k] < -0.006) {
      let turn = false
      for (let q = k; q < t.n && t.s[q] - t.s[k] < 50; q++) if (t.kap[q] > 0.012) { turn = true; break }
      if (turn) {
        const vc = Math.sqrt(G / -t.kv[k]) * 0.9
        allow = Math.min(allow, Math.sqrt(vc * vc + 2 * decel * d))
      }
    }
  }
  const throttle = vf < allow - 0.4 ? 1 : 0
  const brake = vf > allow + 0.6 ? clamp((vf - allow) / 3, 0.2, 1) : 0
  return { throttle, brake, steer, hand: false }
}

export interface Sample { x: number; y: number; z: number; h: number }

/** Drives the course car to the finish and returns its time and a trace for the ghost. */
export function runCourseCar(t: Track, margin = 0.8, limit = 400) {
  const c = newCar(t)
  const ev: Ev[] = []
  const trace: number[] = []
  let acc = 0
  while (!c.done && c.t < limit) {
    ev.length = 0
    step(t, c, autopilot(t, c, margin), STEP, ev)
    acc += STEP
    if (acc >= GHOST_DT - 1e-9) { acc -= GHOST_DT; trace.push(r1(c.x), r1(c.y), r1(c.z), r2(c.h)) }
  }
  return { time: c.done ? c.t : Infinity, crashes: c.crashes, trace }
}

export const GHOST_DT = 0.05
const r1 = (v: number) => Math.round(v * 10) / 10
const r2 = (v: number) => Math.round(v * 100) / 100
