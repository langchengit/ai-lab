// Keplerian elements from E. M. Standish, "Approximate Positions of the Planets",
// JPL Solar System Dynamics, Table 1 (valid 1800 AD to 2050 AD), J2000 ecliptic and equinox.
// https://ssd.jpl.nasa.gov/planets/approx_pos.html
// Each row: a (au), e, I (deg), L (deg), long. peri (deg), long. node (deg), then the same six rates per Julian century.

export interface Body {
  id: string
  name: string
  el: [number, number, number, number, number, number]
  rate: [number, number, number, number, number, number]
}

export const BODIES: Body[] = [
  { id: 'mercury', name: 'Mercury',
    el: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593],
    rate: [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081] },
  { id: 'venus', name: 'Venus',
    el: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255],
    rate: [0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418] },
  { id: 'earth', name: 'Earth',
    el: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0],
    rate: [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0] },
  { id: 'mars', name: 'Mars',
    el: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
    rate: [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343] },
  { id: 'jupiter', name: 'Jupiter',
    el: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
    rate: [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106] },
  { id: 'saturn', name: 'Saturn',
    el: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
    rate: [-0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794] },
  { id: 'uranus', name: 'Uranus',
    el: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503],
    rate: [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589] },
  { id: 'neptune', name: 'Neptune',
    el: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574],
    rate: [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.01262724] },
  { id: 'pluto', name: 'Pluto',
    el: [39.48211675, 0.2488273, 17.14001206, 238.92903833, 224.06891629, 110.30393684],
    rate: [-0.00031596, 0.0000517, 0.00004818, 145.20780515, -0.04062942, -0.01183482] },
]

const D2R = Math.PI / 180

export const JD_J2000 = 2451545.0
export const jdFromMs = (ms: number) => ms / 86400000 + 2440587.5
export const msFromJd = (jd: number) => (jd - 2440587.5) * 86400000
export const JD_MIN = jdFromMs(Date.UTC(1800, 0, 1))
export const JD_MAX = jdFromMs(Date.UTC(2050, 11, 31))

export interface Elements { a: number; e: number; I: number; w: number; node: number; M: number }

/** Elements at Julian Date jd. Angles in radians, M wrapped to -pi..pi. */
export function elementsAt(b: Body, jd: number): Elements {
  const T = (jd - JD_J2000) / 36525
  const v = b.el.map((x, i) => x + b.rate[i] * T)
  const [a, e, I, L, peri, node] = v
  let M = (L - peri) % 360
  if (M > 180) M -= 360
  if (M < -180) M += 360
  return { a, e, I: I * D2R, w: (peri - node) * D2R, node: node * D2R, M: M * D2R }
}

/** Solves M = E - e sin E by Newton's method. */
export function solveKepler(M: number, e: number): number {
  let E = M + e * Math.sin(M)
  for (let k = 0; k < 12; k++) {
    const dE = (M - (E - e * Math.sin(E))) / (1 - e * Math.cos(E))
    E += dE
    if (Math.abs(dE) < 1e-12) break
  }
  return E
}

/** Heliocentric J2000 ecliptic position (au) for an eccentric anomaly E. */
export function positionFromE(el: Elements, E: number): [number, number, number] {
  const xp = el.a * (Math.cos(E) - el.e)
  const yp = el.a * Math.sqrt(1 - el.e * el.e) * Math.sin(E)
  const cw = Math.cos(el.w), sw = Math.sin(el.w)
  const cO = Math.cos(el.node), sO = Math.sin(el.node)
  const cI = Math.cos(el.I), sI = Math.sin(el.I)
  return [
    (cw * cO - sw * sO * cI) * xp + (-sw * cO - cw * sO * cI) * yp,
    (cw * sO + sw * cO * cI) * xp + (-sw * sO + cw * cO * cI) * yp,
    sw * sI * xp + cw * sI * yp,
  ]
}

export function positionAt(b: Body, jd: number): [number, number, number] {
  const el = elementsAt(b, jd)
  return positionFromE(el, solveKepler(el.M, el.e))
}
