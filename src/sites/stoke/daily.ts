// The daily firing: a chart drawn from the date, the same for everyone that day.
import { rng, type LevelDef } from './rules.ts'

function hash(str: string) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

const GLAZES: [string, number, number][] = [
  ['Temmoku', 0x2e1a12, 0x8a6a50], ['Ash glaze', 0x8a8f5a, 0xb5ab90], ['Shino', 0xe3c7a6, 0xcfc0ab], ['Kaki', 0x9c4a1c, 0xa88a6c],
  ['Celadon', 0x9fb89a, 0xb8b6a0], ['Chun blue', 0x7d93b0, 0xa9aab0], ['Iron red', 0x8a3218, 0xa07a62],
]

export function dailyChart(day: string): LevelDef {
  const r = rng(hash('stoke:' + day))
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]
  const peak = 1150 + Math.round(r() * 12) * 10
  const twists = ['wet', 'wind', 'reduce', 'cones', 'cool'].sort(() => r() - 0.5).slice(0, 2)
  const s: [number, number][] = [[0, 280], [10, 300], [40, 500], [80, 640]]
  let t = 80
  if (twists.includes('reduce')) { t += 40; s.push([t, 1080]); t += 40; s.push([t, 1080]) }
  t += Math.round((peak - (twists.includes('reduce') ? 1080 : 640)) / 7)
  s.push([t, peak])
  t += 30 + Math.round(r() * 20)
  s.push([t, peak])
  if (twists.includes('cool')) { t += 20; s.push([t, peak - 160]); t += 30; s.push([t, peak - 160]) }
  const [glaze, color, poor] = pick(GLAZES)
  return {
    name: 'Daily firing', glaze, color, poor, seed: hash(day) % 100000, quartz: true, potsNeeded: 5,
    tip: `Today's chart peaks at ${peak} with ${twists.map((x) => ({ wet: 'wet wood', wind: 'wind', reduce: 'a reduction window', cones: 'a cone pack', cool: 'a slow cool' })[x]).join(' and ')}.`,
    sched: s, tol: 34, tau: 12 + Math.round(r() * 4), mass: 1 + Math.round(r() * 3) / 10,
    stock: [14, 44, 16],
    wet: twists.includes('wet') ? 0.4 : 0, wind: twists.includes('wind') ? 0.3 : 0,
    reduce: twists.includes('reduce') ? [s[4][0] + 5, s[5][0] - 5] : undefined, redColor: 0x9e1b1b,
    cones: twists.includes('cones'),
  }
}
