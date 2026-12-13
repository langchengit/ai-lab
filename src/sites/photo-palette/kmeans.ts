// k-means in CIELAB, so clusters follow how different colours look rather than raw RGB distance.
export type RGB = [number, number, number]

const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
export function toLab([r, g, b]: RGB): RGB {
  const R = lin(r), G = lin(g), B = lin(b)
  const x = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047
  const y = 0.2126 * R + 0.7152 * G + 0.0722 * B
  const z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883
  const fx = f(x), fy = f(y), fz = f(z)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

export interface Cluster { rgb: RGB; lab: RGB; share: number }

export function kmeans(px: Uint8ClampedArray, k: number, seed = 1): { clusters: Cluster[]; assign: Int16Array } {
  const n = px.length / 4
  const lab = new Float32Array(n * 3)
  const ok = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    if (px[i * 4 + 3] < 128) continue
    ok[i] = 1
    const L = toLab([px[i * 4], px[i * 4 + 1], px[i * 4 + 2]])
    lab[i * 3] = L[0]; lab[i * 3 + 1] = L[1]; lab[i * 3 + 2] = L[2]
  }
  let s = seed >>> 0
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }
  const idx: number[] = []
  for (let i = 0; i < n; i++) if (ok[i]) idx.push(i)
  if (!idx.length) return { clusters: [], assign: new Int16Array(n).fill(-1) }
  // k-means++ seeding on a sample
  const sample = idx.length > 6000 ? Array.from({ length: 6000 }, () => idx[Math.floor(rnd() * idx.length)]) : idx
  const C: number[][] = [[...lab.subarray(sample[0] * 3, sample[0] * 3 + 3)]]
  const d2 = new Float32Array(sample.length).fill(Infinity)
  while (C.length < k) {
    const c = C[C.length - 1]
    let sum = 0
    sample.forEach((p, j) => {
      const d = (lab[p * 3] - c[0]) ** 2 + (lab[p * 3 + 1] - c[1]) ** 2 + (lab[p * 3 + 2] - c[2]) ** 2
      if (d < d2[j]) d2[j] = d
      sum += d2[j]
    })
    if (sum === 0) break
    let r = rnd() * sum, j = 0
    for (; j < sample.length - 1; j++) { r -= d2[j]; if (r <= 0) break }
    C.push([...lab.subarray(sample[j] * 3, sample[j] * 3 + 3)])
  }
  const assign = new Int16Array(n).fill(-1)
  for (let it = 0; it < 14; it++) {
    const sums = C.map(() => [0, 0, 0, 0])
    for (const i of idx) {
      let best = 0, bd = Infinity
      for (let c = 0; c < C.length; c++) {
        const d = (lab[i * 3] - C[c][0]) ** 2 + (lab[i * 3 + 1] - C[c][1]) ** 2 + (lab[i * 3 + 2] - C[c][2]) ** 2
        if (d < bd) { bd = d; best = c }
      }
      assign[i] = best
      const sm = sums[best]
      sm[0] += lab[i * 3]; sm[1] += lab[i * 3 + 1]; sm[2] += lab[i * 3 + 2]; sm[3]++
    }
    sums.forEach((sm, c) => { if (sm[3]) C[c] = [sm[0] / sm[3], sm[1] / sm[3], sm[2] / sm[3]] })
  }
  // report each cluster as the mean RGB of its pixels (so the swatch is a colour that is really in the photo's range)
  const rgbSum = C.map(() => [0, 0, 0, 0])
  for (const i of idx) { const a = rgbSum[assign[i]]; a[0] += px[i * 4]; a[1] += px[i * 4 + 1]; a[2] += px[i * 4 + 2]; a[3]++ }
  const clusters = C.map((c, j) => {
    const a = rgbSum[j]
    const rgb: RGB = a[3] ? [Math.round(a[0] / a[3]), Math.round(a[1] / a[3]), Math.round(a[2] / a[3])] : [0, 0, 0]
    return { rgb, lab: c as RGB, share: a[3] / idx.length }
  })
  return { clusters, assign }
}

export const hex = ([r, g, b]: RGB) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
export function hsl([r, g, b]: RGB): RGB {
  r /= 255; g /= 255; b /= 255
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2
  if (mx === mn) return [0, 0, Math.round(l * 100)]
  const d = mx - mn
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn)
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)]
}
const relLum = ([r, g, b]: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
export function contrast(a: RGB, b: RGB) {
  const x = relLum(a), y = relLum(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
