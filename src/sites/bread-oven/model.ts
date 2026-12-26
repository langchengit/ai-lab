// A masonry bread oven as two slabs of cells: the dome wall and the hearth floor.
// Each slab is firebrick on the inside and insulation outside; heat moves cell to cell by conduction.

export const SIGMA = 5.67e-8
const R = 0.5 // inner radius of the dome, m
export const A_DOME = 2 * Math.PI * R * R
export const A_FLOOR = Math.PI * R * R
const BRICK = { k: 1.0, rc: 2000 * 1000 } // firebrick: W/mK, J/m3K
const INSUL = { k: 0.09, rc: 350 * 1000 } // perlite or ceramic blanket
const DX = 0.01
const H_IN = 15 // inner surface to air, W/m2K
const H_OUT = 10 // outer skin to the yard, W/m2K
const WOOD_J = 15e6 // J per kg of dry hardwood
export const AMBIENT = 5 // a December yard, C

export interface Slab { T: number[]; k: number[]; c: number[]; brick: number }
export interface Loaf { in: number; core: number; brown: number; out: number | null }
export interface Oven {
  t: number; dome: Slab; floor: Slab; air: number
  fire: boolean; door: boolean; wood: number; burnt: number
  loaves: Loaf[]; done: Loaf[]
}

function slab(brickM: number, insulM: number): Slab {
  const nb = Math.max(1, Math.round(brickM / DX)), ni = Math.round(insulM / DX)
  const k: number[] = [], c: number[] = []
  for (let i = 0; i < nb; i++) { k.push(BRICK.k); c.push(BRICK.rc * DX) }
  for (let i = 0; i < ni; i++) { k.push(INSUL.k); c.push(INSUL.rc * DX) }
  return { T: k.map(() => AMBIENT), k, c, brick: nb }
}

export function makeOven(brickCm: number, insulCm: number): Oven {
  return {
    t: 0, dome: slab(brickCm / 100, insulCm / 100), floor: slab(0.06, 0.1), air: AMBIENT,
    fire: false, door: true, wood: 5, burnt: 0, loaves: [], done: [],
  }
}

// one slab step: q0 is the heat flux into the inner face (W/m2)
function stepSlab(s: Slab, q0: number, dt: number) {
  const n = s.T.length
  const flux: number[] = new Array(n + 1)
  flux[0] = q0
  for (let i = 1; i < n; i++) {
    const kk = 2 / (DX / s.k[i - 1] + DX / s.k[i])
    flux[i] = kk * (s.T[i - 1] - s.T[i])
  }
  // outer skin: half a cell of resistance, then convection and radiation to the yard
  const To = s.T[n - 1]
  const tk = To + 273.15, ta = AMBIENT + 273.15
  const hOut = H_OUT + 0.9 * SIGMA * (tk * tk + ta * ta) * (tk + ta)
  flux[n] = (To - AMBIENT) / (DX / 2 / s.k[n - 1] + 1 / hOut)
  for (let i = 0; i < n; i++) s.T[i] += ((flux[i] - flux[i + 1]) * dt) / s.c[i]
}

export function skin(s: Slab) {
  const n = s.T.length, To = s.T[n - 1]
  const tk = To + 273.15, ta = AMBIENT + 273.15
  const hOut = H_OUT + 0.9 * SIGMA * (tk * tk + ta * ta) * (tk + ta)
  const q = (To - AMBIENT) / (DX / 2 / s.k[n - 1] + 1 / hOut)
  return AMBIENT + q / hOut
}

// what a loaf on the floor feels: dome above, hearth below, air around
export const bakeTemp = (o: Oven) => 0.45 * o.dome.T[0] + 0.35 * o.floor.T[0] + 0.2 * o.air

export function step(o: Oven, dt: number) {
  const Td = o.dome.T[0], Tf = o.floor.T[0]
  const P = o.fire ? (o.wood * WOOD_J) / 3600 : 0 // W released by the fire
  if (o.fire) o.burnt += (o.wood * dt) / 3600
  // air: a small mass that sits between the walls and whatever comes through the door
  const G = o.door ? 25 : 2.5 // W/K of air swapped with the yard
  const hA = H_IN * (A_DOME + A_FLOOR)
  o.air = (H_IN * A_DOME * Td + H_IN * A_FLOOR * Tf + G * AMBIENT + 0.25 * P) / (hA + G)
  // radiation between dome and floor (the floor sees only the dome)
  const td = Td + 273.15, tf = Tf + 273.15
  const rad = 0.85 * SIGMA * (td ** 4 - tf ** 4) * A_FLOOR
  // flames lick the dome; the coals sit on the floor; the rest goes up the flue
  const qDome = (0.5 * P - H_IN * A_DOME * (Td - o.air) - rad) / A_DOME
  const qFloor = (0.15 * P - H_IN * A_FLOOR * (Tf - o.air) + rad) / A_FLOOR
  stepSlab(o.dome, qDome, dt)
  stepSlab(o.floor, qFloor, dt)
  // loaves: the core warms toward the oven, the crust browns faster the hotter it is
  const Tb = bakeTemp(o)
  for (const l of o.loaves) {
    l.core += ((Tb - l.core) * dt) / (87 * 60)
    if (Tb > 120) l.brown += (Math.exp((Tb - 240) / 25) * dt) / (35 * 60)
    if (l.core >= 96) l.out = o.t
  }
  const out = o.loaves.filter((l) => l.out !== null)
  if (out.length) { o.done.push(...out); o.loaves = o.loaves.filter((l) => l.out === null) }
  o.t += dt
}

export const crust = (b: number) => (b < 0.45 ? 'pale' : b < 1.3 ? 'golden' : b < 2.2 ? 'dark' : 'burnt')
