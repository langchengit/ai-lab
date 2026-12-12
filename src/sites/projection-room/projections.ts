// Map projection math on a unit sphere (R = 1). Pure functions, no DOM or three.js.
// Every projection is written in its normal aspect, centred on (0, 0). Other centres are
// handled by rotating the sphere first (see toFrame), so oblique azimuthals come for free.
// Formulas follow J. P. Snyder, Map Projections: A Working Manual (USGS PP 1395, 1987).

export const D = Math.PI / 180
const HALF = Math.PI / 2

export type ProjId =
  | 'equirect' | 'mercator' | 'lambert' | 'sinusoidal' | 'mollweide'
  | 'robinson' | 'winkel' | 'aeqd' | 'ortho' | 'stereo'

export interface Proj {
  id: ProjId
  name: string
  family: string
  property: string
  oblique: boolean // centre latitude can move
  radius?: number // azimuthals: radius of the map edge, for the outline
  f: (l: number, p: number) => [number, number]
  visible: (l: number, p: number) => boolean
  facts: { preserves: string; origin?: string; use: string; note: string }
}

const always = () => true

// Robinson's table (Snyder 1987, table 32): every 5 degrees of latitude, X = parallel length, Y = distance from equator.
const ROB_X = [1, 0.9986, 0.9954, 0.99, 0.9822, 0.973, 0.96, 0.9427, 0.9216, 0.8962, 0.8679, 0.835, 0.7986, 0.7597, 0.7186, 0.6732, 0.6213, 0.5722, 0.5322]
const ROB_Y = [0, 0.062, 0.124, 0.186, 0.248, 0.31, 0.372, 0.434, 0.4958, 0.5571, 0.6176, 0.6769, 0.7346, 0.7903, 0.8435, 0.8936, 0.9394, 0.9761, 1]

// Catmull-Rom through the table so the derivatives used for distortion stay smooth.
function robInterp(tab: number[], deg: number, odd: boolean): number {
  const at = (i: number) => {
    if (i < 0) return odd ? -tab[-i] : tab[-i]
    if (i > 18) return 2 * tab[18] - tab[36 - i]
    return tab[i]
  }
  const u = Math.min(90, Math.max(0, deg)) / 5
  const i = Math.min(17, Math.floor(u))
  const s = u - i
  const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2)
  return 0.5 * (2 * p1 + (-p0 + p2) * s + (2 * p0 - 5 * p1 + 4 * p2 - p3) * s * s + (-p0 + 3 * p1 - 3 * p2 + p3) * s * s * s)
}

function mollTheta(p: number): number {
  if (Math.abs(p) > HALF - 1e-9) return Math.sign(p) * HALF
  let t = p
  const k = Math.PI * Math.sin(p)
  for (let i = 0; i < 40; i++) {
    const d = -(2 * t + Math.sin(2 * t) - k) / (2 + 2 * Math.cos(2 * t))
    t += d
    if (Math.abs(d) < 1e-12) break
  }
  return t
}

const STEREO_CLIP = 120 * D
const WINKEL_COS1 = 2 / Math.PI // cos of the standard parallel, 50 deg 28 min

export const PROJECTIONS: Proj[] = [
  {
    id: 'equirect', name: 'Equirectangular', family: 'Cylindrical', property: 'Equidistant', oblique: false,
    f: (l, p) => [l, p],
    visible: always,
    facts: {
      preserves: 'Distance along every meridian and along the equator. Neither conformal nor equal-area.',
      origin: 'Often credited to Marinus of Tyre, about AD 100.',
      use: 'Storing global raster data and textures, since each pixel is a fixed step of longitude and latitude.',
      note: 'Parallels are stretched east to west by 1/cos(latitude), so the poles become lines as long as the equator.',
    },
  },
  {
    id: 'mercator', name: 'Mercator', family: 'Cylindrical', property: 'Conformal', oblique: false,
    f: (l, p) => {
      const c = Math.max(-85 * D, Math.min(85 * D, p))
      return [l, Math.log(Math.tan(Math.PI / 4 + c / 2))]
    },
    visible: (_l, p) => Math.abs(p) <= 85 * D + 1e-9,
    facts: {
      preserves: 'Angles and local shape. A line of constant compass bearing is a straight line.',
      origin: 'Gerardus Mercator, 1569.',
      use: 'Sea navigation. A spherical form of it, Web Mercator, is used by most online street maps.',
      note: 'Scale grows by 1/cos(latitude), so area at 60 degrees is shown four times too large. The poles are at infinity; this map stops at 85 degrees.',
    },
  },
  {
    id: 'lambert', name: 'Lambert cylindrical equal-area', family: 'Cylindrical', property: 'Equal-area', oblique: false,
    f: (l, p) => [l, Math.sin(p)],
    visible: always,
    facts: {
      preserves: 'Area everywhere. Scale is true along the equator.',
      origin: 'Johann Heinrich Lambert, 1772.',
      use: 'The parent of other cylindrical equal-area maps, such as Gall-Peters, which moves the true-scale lines to 45 degrees.',
      note: 'Parallels crowd together toward the poles exactly as much as they are stretched sideways, so shapes flatten badly at high latitude.',
    },
  },
  {
    id: 'sinusoidal', name: 'Sinusoidal', family: 'Pseudocylindrical', property: 'Equal-area', oblique: false,
    f: (l, p) => [l * Math.cos(p), p],
    visible: always,
    facts: {
      preserves: 'Area everywhere. Scale is true along every parallel and along the central meridian.',
      origin: 'In use since the 16th century; also called Sanson-Flamsteed.',
      use: 'The tile grid of NASA MODIS land products.',
      note: 'Shapes are good near the centre and shear heavily toward the outer meridians.',
    },
  },
  {
    id: 'mollweide', name: 'Mollweide', family: 'Pseudocylindrical', property: 'Equal-area', oblique: false,
    f: (l, p) => {
      const t = mollTheta(p)
      return [(2 * Math.SQRT2 / Math.PI) * l * Math.cos(t), Math.SQRT2 * Math.sin(t)]
    },
    visible: always,
    facts: {
      preserves: 'Area everywhere. Scale is true only along the parallels at 40 degrees 44 minutes north and south.',
      origin: 'Karl Brandan Mollweide, 1805.',
      use: 'World maps of distributions, and maps of the whole sky in astronomy.',
      note: 'The world fits in a 2:1 ellipse. Meridians are half-ellipses, so shapes shear near the edges.',
    },
  },
  {
    id: 'robinson', name: 'Robinson', family: 'Pseudocylindrical', property: 'Compromise', oblique: false,
    f: (l, p) => {
      const deg = Math.abs(p) / D
      return [0.8487 * robInterp(ROB_X, deg, false) * l, 1.3523 * robInterp(ROB_Y, deg, true) * Math.sign(p)]
    },
    visible: always,
    facts: {
      preserves: 'Nothing exactly. It trades a little error in area, angle and distance for a balanced look.',
      origin: 'Arthur H. Robinson, 1963.',
      use: 'General world maps. National Geographic used it from 1988 to 1998.',
      note: 'Defined by a table of parallel lengths and spacings every 5 degrees, not a closed formula. This page interpolates the published table.',
    },
  },
  {
    id: 'winkel', name: 'Winkel tripel', family: 'Modified azimuthal', property: 'Compromise', oblique: false,
    f: (l, p) => {
      const a = Math.acos(Math.max(-1, Math.min(1, Math.cos(p) * Math.cos(l / 2))))
      const sinc = a < 1e-9 ? 1 : Math.sin(a) / a
      return [0.5 * (l * WINKEL_COS1 + (2 * Math.cos(p) * Math.sin(l / 2)) / sinc), 0.5 * (p + Math.sin(p) / sinc)]
    },
    visible: always,
    facts: {
      preserves: 'Nothing exactly. It aims to keep area, angle and distance errors all low at once.',
      origin: 'Oswald Winkel, 1921.',
      use: 'General world maps. National Geographic adopted it in 1998.',
      note: 'The average of an equirectangular map (true scale at 50 degrees 28 minutes) and the Aitoff projection.',
    },
  },
  {
    id: 'aeqd', name: 'Azimuthal equidistant', family: 'Azimuthal', property: 'Equidistant', oblique: true, radius: Math.PI,
    f: (l, p) => {
      const cc = Math.max(-1, Math.min(1, Math.cos(p) * Math.cos(l)))
      const c = Math.acos(cc)
      const k = c < 1e-9 ? 1 : c / Math.sin(c)
      if (Math.PI - c < 1e-6) return [Math.PI * Math.sign(Math.sin(l) || 1), 0]
      return [k * Math.cos(p) * Math.sin(l), k * Math.sin(p)]
    },
    visible: always,
    facts: {
      preserves: 'Distance and direction from the centre point to every other point.',
      use: 'Range rings for radio, flights and earthquakes measured from one place. The United Nations emblem uses its polar aspect.',
      note: 'The whole sphere fits in a circle. The point opposite the centre is stretched into the entire outer edge.',
    },
  },
  {
    id: 'ortho', name: 'Orthographic', family: 'Azimuthal', property: 'Perspective', oblique: true, radius: 1,
    f: (l, p) => [Math.cos(p) * Math.sin(l), Math.sin(p)],
    visible: (l, p) => Math.cos(p) * Math.cos(l) >= -1e-9,
    facts: {
      preserves: 'Nothing on the map itself. It is the view of a globe from very far away.',
      origin: 'Known to Greek astronomers by the 2nd century BC.',
      use: 'Pictures of the Earth as a globe.',
      note: 'Shows one hemisphere only. Scale toward the edge falls to zero, so the outer ring is squeezed into a thin rim.',
    },
  },
  {
    id: 'stereo', name: 'Stereographic', family: 'Azimuthal', property: 'Conformal', oblique: true, radius: 2 * Math.tan(STEREO_CLIP / 2),
    f: (l, p) => {
      const cc = Math.max(-1, Math.min(1, Math.cos(p) * Math.cos(l)))
      const c = Math.min(Math.acos(cc), STEREO_CLIP)
      const dx = Math.cos(p) * Math.sin(l), dy = Math.sin(p)
      const n = Math.hypot(dx, dy)
      if (n < 1e-12) return [0, 0]
      const r = 2 * Math.tan(c / 2)
      return [(dx / n) * r, (dy / n) * r]
    },
    visible: (l, p) => Math.cos(p) * Math.cos(l) >= Math.cos(STEREO_CLIP) - 1e-9,
    facts: {
      preserves: 'Angles and local shape. Every circle on the globe is drawn as a circle or a straight line.',
      origin: 'Hipparchus is usually credited, 2nd century BC.',
      use: 'Polar maps (the Universal Polar Stereographic grid) and stereonets in geology and crystallography.',
      note: 'Scale is 2 at 90 degrees from the centre and infinite at the opposite point. This map stops 120 degrees from the centre.',
    },
  },
]

export const byId = (id: ProjId) => PROJECTIONS.find((p) => p.id === id) ?? PROJECTIONS[0]

const wrap = (x: number) => {
  let v = x
  while (v > Math.PI) v -= 2 * Math.PI
  while (v < -Math.PI) v += 2 * Math.PI
  return v
}

// Geographic (radians) to the projection frame, whose (0, 0) is the chosen centre.
export function toFrame(lam: number, phi: number, lon0: number, lat0: number): [number, number] {
  const lr = lam - lon0
  const x = Math.cos(phi) * Math.cos(lr), y = Math.cos(phi) * Math.sin(lr), z = Math.sin(phi)
  const s0 = Math.sin(lat0), c0 = Math.cos(lat0)
  const x2 = x * c0 + z * s0, z2 = -x * s0 + z * c0
  let l = Math.atan2(y, x2)
  if (Math.abs(l) > Math.PI - 1e-9) l = Math.PI
  return [l, Math.asin(Math.max(-1, Math.min(1, z2)))]
}

export function fromFrame(l: number, p: number, lon0: number, lat0: number): [number, number] {
  const x2 = Math.cos(p) * Math.cos(l), y = Math.cos(p) * Math.sin(l), z2 = Math.sin(p)
  const s0 = Math.sin(lat0), c0 = Math.cos(lat0)
  const x = x2 * c0 - z2 * s0, z = x2 * s0 + z2 * c0
  return [wrap(Math.atan2(y, x) + lon0), Math.asin(Math.max(-1, Math.min(1, z)))]
}

export interface Distortion {
  a: number // largest scale factor
  b: number // smallest scale factor
  area: number // a * b
  omega: number // largest angle error, radians
  J: [number, number, number, number] // map derivatives: [dx/east, dx/north, dy/east, dy/north]
}

// Tissot indicatrix at a frame point, from numerical derivatives of the projection.
export function distortion(proj: Proj, l0: number, p0: number): Distortion | null {
  const e = 1e-5
  const l = Math.max(-Math.PI + 2 * e, Math.min(Math.PI - 2 * e, l0))
  const p = Math.max(-HALF + 2 * e, Math.min(HALF - 2 * e, p0))
  const c = Math.cos(p)
  if (c < 1e-4 || !proj.visible(l, p)) return null
  const [x1, y1] = proj.f(l + e, p), [x0, y0] = proj.f(l - e, p)
  const [x3, y3] = proj.f(l, p + e), [x2, y2] = proj.f(l, p - e)
  const a11 = (x1 - x0) / (2 * e) / c, a21 = (y1 - y0) / (2 * e) / c
  const a12 = (x3 - x2) / (2 * e), a22 = (y3 - y2) / (2 * e)
  const sq = a11 * a11 + a21 * a21 + a12 * a12 + a22 * a22
  const area = Math.abs(a11 * a22 - a12 * a21)
  if (!Number.isFinite(sq) || area < 1e-9) return null
  const sum = Math.sqrt(sq + 2 * area), dif = Math.sqrt(Math.max(0, sq - 2 * area))
  return {
    a: (sum + dif) / 2,
    b: (sum - dif) / 2,
    area,
    omega: 2 * Math.asin(Math.min(1, dif / sum)),
    J: [a11, a12, a21, a22],
  }
}
