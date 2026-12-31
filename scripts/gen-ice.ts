// Generates Ice Harvest lake layouts: random lakes, solved with the game's own rules, kept when they are
// long and full of dead ends. Prints JSON rows to paste into levels.ts. Not part of the build.
// Run: node --experimental-strip-types scripts/gen-ice.ts <w> <h> <quota> <ice> <thin> <rock> <cakes> <minLen> <tries> <seed> [maxLen]
import { parse, solve, mapStates, type LevelDef } from '../src/sites/ice-harvest/rules.ts'

const [w, h, quota, ice, thin, rock, cakes, minLen, tries, seed0, maxLen0] = process.argv.slice(2).map(Number)
let s = (seed0 || 1) >>> 0
const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 }

let best: { rows: string[]; len: number; dead: number; score: number } | null = null
for (let t = 0; t < tries; t++) {
  const rows: string[] = []
  for (let y = 0; y < h - 1; y++) {
    let row = ''
    for (let x = 0; x < w; x++) {
      const v = r()
      row += v < rock ? 'R' : v < rock + thin ? 't' : v < rock + thin + 0.17 ? '~' : 's'
    }
    rows.push(row)
  }
  // exactly `ice` cells of clear ice, the only ice worth cutting
  for (let k = 0, g = 0; k < ice && g < 500; g++) {
    const y = Math.floor(r() * (h - 1)), x = Math.floor(r() * w)
    if (rows[y][x] === '.') continue
    rows[y] = rows[y].slice(0, x) + '.' + rows[y].slice(x + 1); k++
  }
  const cx = Math.floor(r() * w)
  let px = Math.floor(r() * w); if (px === cx) px = (px + 1 + Math.floor(r() * (w - 1))) % w
  let shore = ''
  for (let x = 0; x < w; x++) shore += x === cx ? 'C' : x === px ? '@' : r() < 0.15 ? 'R' : '='
  rows.push(shore)
  // a few cakes left floating from yesterday
  for (let c = 0; c < cakes; c++) {
    const y = Math.floor(r() * (h - 1)), x = Math.floor(r() * w)
    rows[y] = rows[y].slice(0, x) + 'b' + rows[y].slice(x + 1)
  }
  const def: LevelDef = { name: 'g', rows, quota, note: '' }
  let S
  try { S = parse(def) } catch { continue }
  const sol = solve(S, 250000)
  if (sol.len < minLen || sol.len > (maxLen0 || 999)) continue
  const m = mapStates(S, 250000)
  if (!m) continue
  let dead = 0
  for (let i = 0; i < m.dist.length; i++) if (m.dist[i] < 0) dead++
  const deadR = dead / m.dist.length
  const score = sol.len + 30 * deadR
  if (!best || score > best.score) best = { rows, len: sol.len, dead: deadR, score }
}
if (best) console.log(JSON.stringify(best.rows), 'len', best.len, 'dead', best.dead.toFixed(2))
else console.log('none')
