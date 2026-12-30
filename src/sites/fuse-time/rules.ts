// Fuse Time rules. Pure TypeScript: no three.js, no DOM. The game and the solver both drive this.
//
// A show is a score of bursts, each one on a beat. Every shell climbs for its own time before it
// opens (two thirds of a second per inch of calibre), so to hit a beat you fire that long before it.
// One key per rack; each rack holds one calibre. Pressing a rack fires its armed cue, and the burst
// is judged by how far it lands from its beat.

export type Cal = 0 | 3 | 4 | 5 | 6 | 8 // 0 is a ground mine: no climb at all
export type Fx = 'peony' | 'chrys' | 'willow' | 'ring' | 'crossette' | 'strobe' | 'mine' | 'salute'
export type Grade = 'perfect' | 'good' | 'fair' | 'off' | 'miss'

export interface ShowDef {
  name: string
  twist?: string // set on the show that introduces a twist
  tip: string // one line shown on pause and before play
  seed: number
  bpm: number
  tempo?: { bar: number; bpm: number }[] // tempo changes, by bar
  bars: number // bars of bursts after the two-bar count-in
  racks: Cal[] // left to right, one key each
  density: number // roughly, the chance of a burst on a given beat
  half?: boolean // bursts on the and-of-the-beat too
  salvo?: number // chance a burst gets partners on the same beat
  chains?: number // chance a cue on the chain rack is a chain of three
  wind?: number // 0..1, how hard the gusts get
  sleepers?: number // shells that will not lift and need a spare
  chord?: boolean // ends with every rack on the last beat
  pass: number // score fraction to pass
  three: number // score fraction for three stars
}

export interface Cue {
  id: number
  rack: number
  cal: Cal
  T: number // burst time, on a beat (seconds from song start)
  beat: number // index into chart.beats (half beats are x.5)
  fx: Fx
  color: number // index into the palette
  chain: number // shells in the chain, 1 for a single
  gap: number // seconds between chained bursts
  sleeper: boolean
  spare: boolean
  chord: boolean
}

export interface Beat { t: number; bar: number; k: number; bpm: number }

export interface Chart {
  def: ShowDef
  cues: Cue[]
  beats: Beat[]
  end: number // last moment of the song
  first: number // time of the first burst
  shells: number // shells in the score (chains count each shell)
}

export interface Shot { cue: Cue; at: number; burst: number; err: number; grade: Grade }
export interface Burst { cue: Cue; at: number; i: number; shot: Shot; done: boolean }

export type Ev =
  | { type: 'fire'; shot: Shot }
  | { type: 'dry'; rack: number }
  | { type: 'misfire'; cue: Cue; spare: Cue | null }
  | { type: 'burst'; b: Burst; points: number }
  | { type: 'miss'; cue: Cue }
  | { type: 'salvo'; n: number; T: number; bonus: number }
  | { type: 'fail' }
  | { type: 'end' }

export interface State {
  chart: Chart
  cues: Cue[] // the score plus any spares added during play
  fired: Set<number>
  missed: Set<number>
  shots: Shot[]
  bursts: Burst[]
  groups: Map<string, { ids: number[]; left: number; ok: boolean }>
  t: number
  score: number
  max: number
  crowd: number
  combo: number
  bestCombo: number
  counts: Record<Grade, number>
  errs: Map<number, number> // cue id to burst error, for the ghost
  ev: Ev[]
  lo: number // every cue before this index is resolved; cues stay sorted by burst time
  over: boolean
  failed: boolean
  nextId: number
}

// ---------- tuning ----------
export const PERFECT = 0.045
export const GOOD = 0.1
export const FAIR = 0.18
export const ARM = 0.35 // a rack is armed this long either side of its fire time
export const POINTS: Record<Grade, number> = { perfect: 300, good: 200, fair: 100, off: 25, miss: 0 }
const CROWD: Record<Grade, number> = { perfect: 2.5, good: 1, fair: -1.5, off: -4, miss: -7 }
export const SALVO_BONUS = 150 // per shell in a clean salvo
const CROWD_START = 55
const COUNT_IN = 2 // bars of drums before the first burst
const RACK_GAP = 0.8 // seconds between two fire times on one rack
const MINE_GAP = 0.45
const FLAM = 0.15 // two fire times on different racks are either together or this far apart

export const rise = (cal: Cal) => (cal * 2) / 3
const LOOKAHEAD = 7 // no shell climbs longer than this, even in a gale
export const height = (cal: Cal) => (cal === 0 ? 7 : 10 + cal * 5)

// wind, 0..1, from the show's seed. Slow gusts built from three sines.
export function windAt(def: ShowDef, t: number) {
  const a = def.wind ?? 0
  if (!a) return 0
  const s = def.seed * 1.7
  const w = 0.5 + 0.28 * Math.sin(t * 0.37 + s) + 0.16 * Math.sin(t * 0.83 + s * 2.1) + 0.06 * Math.sin(t * 1.9 + s * 0.4)
  return a * Math.max(0, Math.min(1, w))
}
// a shell's climb, in this wind. Wind leans it and it takes longer to reach its height.
export const riseNow = (def: ShowDef, cal: Cal, t: number) => rise(cal) * (1 + 0.12 * windAt(def, t))
// when this cue should be fired if fired now
export const fireAt = (def: ShowDef, c: Cue, t: number) => c.T - riseNow(def, c.cal, t)

export function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let x = s
    x = Math.imul(x ^ (x >>> 15), x | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

const FX_BY_CAL: Record<Cal, Fx[]> = {
  0: ['mine'],
  3: ['peony', 'strobe', 'peony'],
  4: ['chrys', 'ring', 'peony'],
  5: ['crossette', 'ring', 'chrys'],
  6: ['willow', 'chrys', 'crossette'],
  8: ['willow', 'peony', 'chrys'],
}
export const FX_NAME: Record<Fx, string> = {
  peony: 'Peony', chrys: 'Chrys.', willow: 'Willow', ring: 'Ring', crossette: 'Crossette', strobe: 'Strobe',
  mine: 'Mine', salute: 'Salute',
}
export const COLOR_NAME = ['white', 'red', 'gold', 'green', 'pink', 'blue']

function bpmAt(def: ShowDef, bar: number) {
  let b = def.bpm
  for (const c of def.tempo ?? []) if (bar >= c.bar) b = c.bpm
  return b
}

export function buildBeats(def: ShowDef): Beat[] {
  const beats: Beat[] = []
  let t = 0
  const bars = COUNT_IN + def.bars + 3
  for (let bar = 0; bar < bars; bar++) {
    const bpm = bpmAt(def, bar - COUNT_IN)
    for (let k = 0; k < 4; k++) {
      beats.push({ t, bar, k, bpm })
      t += 60 / bpm
    }
  }
  return beats
}

export function buildChart(def: ShowDef): Chart {
  const r = rng(def.seed * 7919 + 13)
  const beats = buildBeats(def)
  const timeOf = (b: number) => {
    const i = Math.floor(b)
    const f = b - i
    return beats[i].t + (f ? f * (beats[i + 1].t - beats[i].t) : 0)
  }
  const cues: Cue[] = []
  const nR = def.racks.length
  const fires: number[][] = def.racks.map(() => [])
  const busyT = new Set<number>() // beat positions that already have a burst on some rack (x2 to keep integers)
  const minFire = 2.2
  let id = 0

  const fits = (rack: number, T: number, fire: number, ignore?: Set<number>) => {
    if (fire < minFire) return false
    const gap = def.racks[rack] === 0 ? MINE_GAP : RACK_GAP
    for (const f of fires[rack]) if (Math.abs(f - fire) < gap) return false
    for (const c of cues) {
      if (ignore?.has(c.id)) continue
      if (c.rack === rack) {
        if (Math.abs(c.T - T) < 0.3) return false
        // a chain keeps its rack busy until its last burst
        if (c.chain > 1 && T > c.T - 0.1 && T < c.T + c.gap * (c.chain - 1) + 0.4) return false
        continue
      }
      const df = Math.abs(c.T - rise(c.cal) - fire)
      if (df > 0.02 && df < FLAM) return false
    }
    return true
  }
  const add = (rack: number, b: number, extra: Partial<Cue> = {}) => {
    const cal = def.racks[rack]
    const T = timeOf(b)
    const fxs = FX_BY_CAL[cal]
    const c: Cue = {
      id: id++, rack, cal, T, beat: b, fx: fxs[Math.floor(r() * fxs.length)], color: Math.floor(r() * COLOR_NAME.length),
      chain: 1, gap: 0, sleeper: false, spare: false, chord: false, ...extra,
    }
    cues.push(c)
    fires[rack].push(T - rise(cal))
    busyT.add(Math.round(b * 2))
    return c
  }
  // the rack that carries chains: the middle calibre that is not a mine
  const shellRacks = def.racks.map((c, i) => (c ? i : -1)).filter((i) => i >= 0)
  const chainRack = shellRacks[Math.floor(shellRacks.length / 2)] ?? -1

  const first = COUNT_IN * 4
  const lastBar = COUNT_IN + def.bars - 1
  const order = def.racks.map((c, i) => ({ c, i })).sort((a, b) => a.c - b.c)
  for (let bar = COUNT_IN; bar <= lastBar; bar++) {
    const phrase = (bar - COUNT_IN) % 8
    const calm = phrase === 7 ? 0.5 : 1
    const end = def.chord && bar >= lastBar - 1 // room for the closing chord
    for (let k = 0; k < 4; k++) {
      for (const h of def.half ? [0, 0.5] : [0]) {
        const b = bar * 4 + k + h
        if (b < first) continue
        if (end && bar === lastBar && k >= 2) continue
        let p = h ? def.density * 0.35 : k === 0 ? 0.25 + def.density * 0.8 : k === 2 ? def.density : def.density * 0.7
        p *= calm
        if (r() > Math.min(0.97, p)) continue
        // big shells open phrases, small ones fill the off beats
        const big = k === 0 && phrase % 4 === 0
        const cand = order.map((o) => o.i).filter((i) => !(h && def.racks[i] >= 6))
        const w = cand.map((i) => {
          const c = def.racks[i]
          if (big) return c >= 5 ? 4 : 1
          if (h) return c === 0 ? 4 : c <= 4 ? 2 : 0.4
          return k % 2 ? (c <= 4 ? 2 : 1) : 1.4
        })
        const tried = new Set<number>()
        let placed: Cue | null = null
        for (let attempt = 0; attempt < cand.length && !placed; attempt++) {
          let sum = 0
          cand.forEach((i, j) => { if (!tried.has(i)) sum += w[j] })
          let x = r() * sum
          let pick = -1
          for (let j = 0; j < cand.length; j++) {
            if (tried.has(cand[j])) continue
            x -= w[j]
            if (x <= 0) { pick = cand[j]; break }
          }
          if (pick < 0) break
          tried.add(pick)
          const T = timeOf(b)
          if (!fits(pick, T, T - rise(def.racks[pick]))) continue
          const chain = pick === chainRack && def.chains && !h && r() < def.chains && !end
          if (chain) {
            const gapBeats = beats[Math.floor(b)].bpm > 110 ? 1 : 0.5
            const g = timeOf(b + gapBeats) - T
            const last = b + gapBeats * 2
            if (last >= (lastBar + 1) * 4 || busyT.has(Math.round((b + gapBeats) * 2)) || busyT.has(Math.round(last * 2))) {
              placed = add(pick, b)
            } else {
              placed = add(pick, b, { chain: 3, gap: g, fx: 'peony' })
              busyT.add(Math.round((b + gapBeats) * 2))
              busyT.add(Math.round(last * 2))
            }
          } else placed = add(pick, b)
        }
        // salvo: partners on the same beat
        if (placed && def.salvo && !h && placed.chain === 1 && r() < def.salvo) {
          const n = r() < 0.3 && nR > 2 ? 2 : 1
          let got = 0
          // shuffle with the show's own generator, so every browser builds the same script
          const pool = order.slice()
          for (let a = pool.length - 1; a > 0; a--) { const b2 = Math.floor(r() * (a + 1)); [pool[a], pool[b2]] = [pool[b2], pool[a]] }
          for (const o of pool) {
            if (got >= n) break
            if (o.i === placed.rack || o.c === 0) continue
            const T = placed.T
            if (fits(o.i, T, T - rise(o.c))) { add(o.i, b, { color: placed.color }); got++ }
          }
        }
      }
    }
  }
  // the closing chord: every rack on the downbeat after the last bar
  if (def.chord) {
    const b = (lastBar + 1) * 4
    const T = timeOf(b)
    for (let i = 0; i < nR; i++) {
      const cal = def.racks[i]
      const fire = T - rise(cal)
      // clear anything in the way
      for (let tries = 0; tries < 20 && !fits(i, T, fire); tries++) {
        const gap = cal === 0 ? MINE_GAP : RACK_GAP
        const k = cues.findIndex((c) => (c.rack === i && (Math.abs(c.T - rise(c.cal) - fire) < gap || (c.chain > 1 && c.T + c.gap * 2 > T - 0.4))) ||
          (c.rack !== i && Math.abs(Math.abs(c.T - rise(c.cal) - fire) - 0.08) < 0.07))
        if (k < 0) break
        const [gone] = cues.splice(k, 1)
        const fr = fires[gone.rack]
        fr.splice(fr.indexOf(gone.T - rise(gone.cal)), 1)
      }
      add(i, b, { chord: true, fx: cal === 0 ? 'mine' : cal >= 6 ? 'chrys' : 'salute', color: 0 })
    }
  }
  cues.sort((a, b) => a.T - b.T || a.rack - b.rack)
  cues.forEach((c, i) => (c.id = i))
  // sleepers: shells that will not lift, after the first few bars
  if (def.sleepers) {
    const pool = cues.filter((c) => !c.chord && c.chain === 1 && c.cal > 0 && c.T > timeOf(first + 16) && c.T < cues[cues.length - 1].T - 6)
    for (let k = 0; k < def.sleepers && pool.length; k++) {
      const j = Math.floor(r() * pool.length)
      pool[j].sleeper = true
      pool.splice(Math.max(0, j - 3), 7)
    }
  }
  const lastT = cues.reduce((m, c) => Math.max(m, c.T + c.gap * (c.chain - 1)), 0)
  const shells = cues.reduce((s, c) => s + c.chain, 0)
  return { def, cues, beats, end: lastT + 2.5, first: cues[0]?.T ?? 0, shells }
}

export function maxScore(ch: Chart) {
  let m = ch.shells * POINTS.perfect
  const g = new Map<number, number>()
  for (const c of ch.cues) if (!c.sleeper) g.set(Math.round(c.T * 1000), (g.get(Math.round(c.T * 1000)) ?? 0) + 1)
  for (const n of g.values()) if (n >= 2) m += SALVO_BONUS * n
  return m
}

export function start(chart: Chart): State {
  const groups = new Map<string, { ids: number[]; left: number; ok: boolean }>()
  for (const c of chart.cues) {
    const k = String(Math.round(c.T * 1000))
    const g = groups.get(k) ?? { ids: [], left: 0, ok: true }
    g.ids.push(c.id)
    g.left++
    groups.set(k, g)
  }
  return {
    chart, cues: chart.cues.slice(), fired: new Set(), missed: new Set(), shots: [], bursts: [], groups,
    t: 0, score: 0, max: maxScore(chart), crowd: CROWD_START, combo: 0, bestCombo: 0,
    counts: { perfect: 0, good: 0, fair: 0, off: 0, miss: 0 }, errs: new Map(), ev: [], lo: 0, over: false, failed: false,
    nextId: chart.cues.length,
  }
}

export const gradeOf = (err: number): Grade => {
  const a = Math.abs(err)
  return a <= PERFECT ? 'perfect' : a <= GOOD ? 'good' : a <= FAIR ? 'fair' : 'off'
}

/** The armed cue a press on this rack would fire now, if any. */
export function armed(S: State, rack: number, t: number): Cue | null {
  let best: Cue | null = null
  let bd = Infinity
  for (let i = S.lo; i < S.cues.length; i++) {
    const c = S.cues[i]
    if (c.T > t + LOOKAHEAD) break
    if (c.rack !== rack || S.fired.has(c.id) || S.missed.has(c.id)) continue
    const d = Math.abs(t - fireAt(S.chart.def, c, t))
    if (d <= ARM && d < bd) { bd = d; best = c }
  }
  return best
}

function crowd(S: State, d: number) {
  S.crowd = Math.max(0, Math.min(100, S.crowd + d))
  if (S.crowd <= 0 && !S.failed) { S.failed = true; S.over = true; S.ev.push({ type: 'fail' }) }
}

function resolveGroup(S: State, c: Cue, ok: boolean) {
  if (c.spare) return
  const g = S.groups.get(String(Math.round(c.T * 1000)))
  if (!g) return
  g.left--
  if (!ok) g.ok = false
  if (g.left === 0 && g.ok && g.ids.length >= 2) {
    const bonus = SALVO_BONUS * g.ids.length
    S.score += bonus
    crowd(S, 3)
    S.ev.push({ type: 'salvo', n: g.ids.length, T: c.T, bonus })
  }
}

// a spare for a sleeper goes on the smallest shell rack, on the first beat it can still make
function spareFor(S: State, c: Cue, t: number): Cue | null {
  const def = S.chart.def
  let rack = -1
  def.racks.forEach((cal, i) => { if (cal > 0 && (rack < 0 || cal < def.racks[rack])) rack = i })
  if (rack < 0) return null
  const cal = def.racks[rack]
  const beats = S.chart.beats
  for (let i = 0; i < beats.length; i++) {
    const T = beats[i].t
    const fire = T - rise(cal)
    if (fire < t + 1.0) continue
    if (T > S.chart.end - 1) return null
    let ok = true
    for (const o of S.cues) {
      if (S.fired.has(o.id) || S.missed.has(o.id)) continue
      if (o.rack === rack && (Math.abs(o.T - rise(o.cal) - fire) < RACK_GAP || Math.abs(o.T - T) < 0.3)) { ok = false; break }
      if (o.rack !== rack) {
        const df = Math.abs(o.T - rise(o.cal) - fire)
        if (df > 0.02 && df < FLAM) { ok = false; break }
      }
    }
    if (!ok) continue
    const sp: Cue = { ...c, id: S.nextId++, rack, cal, T, beat: i, sleeper: false, spare: true, fx: c.fx === 'willow' ? 'chrys' : c.fx }
    if (!FX_BY_CAL[cal].includes(sp.fx)) sp.fx = FX_BY_CAL[cal][0]
    let at = S.cues.findIndex((o) => o.T > T)
    if (at < 0) at = S.cues.length
    S.cues.splice(Math.max(at, S.lo), 0, sp)
    return sp
  }
  return null
}

/** Fire a rack at song time t. Returns the shot, if a cue was armed. */
export function press(S: State, rack: number, t: number): Shot | null {
  if (S.over) return null
  const c = armed(S, rack, t)
  if (!c) { S.ev.push({ type: 'dry', rack }); return null }
  S.fired.add(c.id)
  if (c.sleeper) {
    const sp = spareFor(S, c, t)
    S.ev.push({ type: 'misfire', cue: c, spare: sp })
    // the sleeper's place in a salvo goes with it, so a misfire never spoils the bonus
    const g = S.groups.get(String(Math.round(c.T * 1000)))
    if (g) { g.left--; g.ids = g.ids.filter((x) => x !== c.id) }
    return null
  }
  const burst = t + riseNow(S.chart.def, c.cal, t)
  const err = burst - c.T
  const shot: Shot = { cue: c, at: t, burst, err, grade: gradeOf(err) }
  S.shots.push(shot)
  for (let i = 0; i < c.chain; i++) S.bursts.push({ cue: c, at: burst + c.gap * i, i, shot, done: false })
  S.errs.set(c.id, err)
  S.ev.push({ type: 'fire', shot })
  return shot
}

/** Advance the show to song time t. */
export function step(S: State, t: number) {
  if (S.over) return
  S.t = t
  const def = S.chart.def
  while (S.lo < S.cues.length && (S.fired.has(S.cues[S.lo].id) || S.missed.has(S.cues[S.lo].id))) S.lo++
  for (let i = S.lo; i < S.cues.length; i++) {
    const c = S.cues[i]
    if (c.T > t + LOOKAHEAD) break
    if (S.fired.has(c.id) || S.missed.has(c.id)) continue
    if (t > fireAt(def, c, t) + ARM) {
      S.missed.add(c.id)
      S.counts.miss += c.chain
      S.combo = 0
      S.ev.push({ type: 'miss', cue: c })
      crowd(S, CROWD.miss)
      resolveGroup(S, c, false)
      if (S.over) return
    }
  }
  for (const b of S.bursts) {
    if (b.done || b.at > t) continue
    if (S.over) return
    b.done = true
    const g = b.shot.grade
    const pts = POINTS[g]
    S.score += pts
    S.counts[g]++
    if (g === 'perfect' || g === 'good') { S.combo++; S.bestCombo = Math.max(S.bestCombo, S.combo) } else S.combo = 0
    S.ev.push({ type: 'burst', b, points: pts })
    if (b.i === 0) {
      crowd(S, CROWD[g] * (b.cue.chain > 1 ? 1.5 : 1))
      resolveGroup(S, b.cue, g === 'perfect' || g === 'good')
    }
    if (S.over) return
  }
  if (t >= S.chart.end) {
    const open = S.lo < S.cues.length || S.bursts.some((b) => !b.done)
    if (!open) { S.over = true; S.ev.push({ type: 'end' }) }
  }
}

export const frac = (S: State) => (S.max ? S.score / S.max : 0)
export function starsFor(def: ShowDef, f: number, failed: boolean) {
  if (failed || f < def.pass) return 0
  const two = (def.pass + def.three) / 2
  return f >= def.three ? 3 : f >= two ? 2 : 1
}
