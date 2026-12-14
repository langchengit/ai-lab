// Plumb Line rules. Pure TypeScript: no three.js, no DOM. The game and the solver both drive this.
//
// A wall is laid course by course. The crane carries one brick at a time along the wall at one brick
// length per beat and the player drops it on the beat. A brick lands where the crane was, and each
// course is bedded on the one below it, so timing errors add up into a lean. Playing early or late on
// purpose pulls a leaning wall back to plumb.

export type Kind = 'brick' | 'half' | 'window' | 'lintel'
export type Grade = 'true' | 'fair' | 'rough' | 'dropped' | 'blocked' | 'clear' | 'fell'

export interface LevelDef {
  name: string
  twist?: string // set on the level that introduces a twist
  tip?: string // one line shown before play
  bpm: number
  bpmEnd?: number // tempo ramps across the courses when set
  courses: number
  width: 6 | 7 | 8
  windows?: number // chance a full course gets a window
  halves?: boolean
  wind?: number // max crosswind, in brick lengths
  lintels?: boolean
  gable?: number // course where the gable starts narrowing
  tol: number // max final lean, in brick lengths
  maxMiss: number
  seed: number
}

export interface Note {
  id: number
  course: number
  kind: Kind
  x0: number // nominal left and right edge, brick lengths from the wall's left end
  x1: number
  beat: number // beat within the course (travel order)
  endBeat: number // same as beat except lintels
  t: number // seconds from song start
  tEnd: number
}

export interface Course {
  index: number
  dir: 1 | -1
  full: boolean // a course of whole bricks from the left end (the other kind is offset by half)
  notes: Note[]
  tStart: number
  bpm: number
  wind: number
}

export interface Chart {
  courses: Course[]
  notes: Note[]
  width: number
  lead: number // seconds of count-in before course 0
  end: number // last moment of the song
  beats: { t: number; course: number; beat: number }[] // every beat, for the music
}

export interface Placed {
  note: Note
  x0: number // actual edges after offset
  x1: number
  d: number // offset from plumb in brick lengths
  grade: Grade
  fell: boolean
}

export type Ev =
  | { type: 'place'; p: Placed; err: number }
  | { type: 'miss'; note: Note }
  | { type: 'window'; note: Note; blocked: boolean; p?: Placed }
  | { type: 'hold'; note: Note }
  | { type: 'course'; index: number; lean: number }
  | { type: 'collapse'; lean: number }
  | { type: 'end'; result: Result }

export interface Result {
  passed: boolean
  score: number
  accuracy: number // 0..1
  lean: number // final lean in brick lengths
  misses: number
  stars: number
  reason: string
  trace: number[] // lean after each course
}

export const COURSE_BEATS = 8
export const BRICK_MM = 215 // a standard brick, so lean can be shown in millimetres
export const WIN = { true: 0.045, fair: 0.09, rough: 0.14 } // seconds of equivalent timing error
export const ACCEPT = 0.22 // a press this close to a note counts for it
export const COLLAPSE = 0.5 // lean that brings the wall down mid-build
const POINTS: Record<Grade, number> = { true: 300, fair: 200, rough: 80, dropped: 0, blocked: 0, clear: 100, fell: 0 }

// Small deterministic PRNG so the same seed always builds the same wall.
export function rng(seed: number) {
  let a = seed >>> 0 || 1
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Proto { kind: Kind; x0: number; x1: number; beat: number }

function template(W: number, full: boolean, halves: boolean): Proto[] {
  // Elements in left-to-right order with their beat counted from the left end.
  // Full courses: W whole bricks on beats 0..W-1.
  // Offset courses: W-1 whole bricks on beats 1..W-1, plus half bricks on the off-beats at each end.
  const out: Proto[] = []
  if (full) {
    for (let j = 0; j < W; j++) out.push({ kind: 'brick', x0: j, x1: j + 1, beat: j })
  } else {
    if (halves) out.push({ kind: 'half', x0: 0, x1: 0.5, beat: 0.5 })
    for (let j = 1; j < W; j++) out.push({ kind: 'brick', x0: j - 0.5, x1: j + 0.5, beat: j })
    if (halves) out.push({ kind: 'half', x0: W - 0.5, x1: W, beat: W - 0.5 })
  }
  return out
}

export function buildChart(L: LevelDef): Chart {
  const r = rng(L.seed)
  const W = L.width
  const courses: Course[] = []
  const notes: Note[] = []
  const beats: Chart['beats'] = []
  const lead = 0.6 + (4 * 60) / L.bpm // one bar of count-in
  for (let b = 0; b < 4; b++) beats.push({ t: 0.6 + (b * 60) / L.bpm, course: -1, beat: b })
  let t = lead
  let wind = 0
  let lastWindowCourse = -9
  let pendingLintel: { from: number; to: number } | null = null
  for (let c = 0; c < L.courses; c++) {
    const bpm = L.bpmEnd ? L.bpm + ((L.bpmEnd - L.bpm) * c) / Math.max(1, L.courses - 1) : L.bpm
    const spb = 60 / bpm
    const dir: 1 | -1 = c % 2 === 0 ? 1 : -1
    const full = c % 2 === 0
    if (L.wind && c > 0 && c % 2 === 0) {
      const roll = r()
      wind = roll < 0.25 ? 0 : (r() < 0.5 ? -1 : 1) * L.wind * (0.5 + 0.5 * r())
      wind = Math.round(wind * 100) / 100
    }
    let protos = template(W, full, !!L.halves)
    // Gable: each course above the start trims half a brick from each end.
    if (L.gable !== undefined && c > L.gable) {
      const lo = 0.5 * (c - L.gable), hi = W - lo
      protos = protos.filter((p) => p.x0 >= lo - 1e-6 && p.x1 <= hi + 1e-6)
    }
    // Lintel over last course's wide opening.
    if (pendingLintel && !full) {
      const { from, to } = pendingLintel
      const covered = protos.filter((p) => p.x1 > from - 0.01 && p.x0 < to + 0.01)
      if (covered.length >= 2) {
        const x0 = Math.min(...covered.map((p) => p.x0)), x1 = Math.max(...covered.map((p) => p.x1))
        protos = protos.filter((p) => !covered.includes(p))
        protos.push({ kind: 'lintel', x0, x1, beat: 0 })
      }
    }
    pendingLintel = null
    // Windows: only in full courses, away from the ends, not in the first two or last two courses.
    const inner = protos.filter((p) => p.kind === 'brick' && p.x0 >= 1 && p.x1 <= W - 1)
    if (full && c >= 2 && c <= L.courses - 3 && c - lastWindowCourse >= 2 && inner.length >= 2) {
      const wantLintel = L.lintels && r() < 0.55 && inner.length >= 3
      if (wantLintel) {
        const k = Math.floor(r() * (inner.length - 1))
        const a = inner[k], b = inner[k + 1]
        a.kind = 'window'
        b.kind = 'window'
        pendingLintel = { from: a.x0, to: b.x1 }
        lastWindowCourse = c
      } else if (L.windows && r() < L.windows) {
        inner[Math.floor(r() * inner.length)].kind = 'window'
        lastWindowCourse = c
      }
    }
    // Travel order: courses alternate direction, so beat counts from whichever end the crane starts.
    const course: Course = { index: c, dir, full, notes: [], tStart: t, bpm, wind: L.wind ? wind : 0 }
    for (const p of protos) {
      const [beat, endBeat] = dir === 1 ? beatsOf(p, W, full) : beatsOf({ ...p, x0: W - p.x1, x1: W - p.x0 }, W, full)
      const n: Note = {
        id: notes.length,
        course: c,
        kind: p.kind,
        x0: p.x0,
        x1: p.x1,
        beat,
        endBeat,
        t: t + beat * spb,
        tEnd: t + endBeat * spb,
      }
      course.notes.push(n)
    }
    course.notes.sort((a, b) => a.beat - b.beat)
    for (const n of course.notes) {
      n.id = notes.length
      notes.push(n)
    }
    for (let b = 0; b < COURSE_BEATS; b++) beats.push({ t: t + b * spb, course: c, beat: b })
    courses.push(course)
    t += COURSE_BEATS * spb
  }
  return { courses, notes, width: W, lead, end: t + 0.4, beats }
}

// Beats of an element for a crane travelling left to right (mirror x first for the other way).
function beatsOf(p: Proto, W: number, full: boolean): [number, number] {
  if (p.kind === 'half') return p.x0 < 0.01 ? [0.5, 0.5] : [W - 0.5, W - 0.5]
  const first = full ? p.x0 : p.x0 + 0.5
  const last = full ? p.x1 - 1 : p.x1 - 0.5
  return p.kind === 'lintel' ? [first, last] : [first, first]
}

export function spbAt(chart: Chart, course: number) {
  const c = chart.courses[Math.max(0, Math.min(chart.courses.length - 1, course))]
  return 60 / c.bpm
}

export class Run {
  chart: Chart
  level: LevelDef
  placed: Placed[][] // by course
  lean = 0 // offset of the current course's bed from plumb, brick lengths
  trace: number[] = []
  score = 0
  combo = 0
  maxCombo = 0
  misses = 0
  earned = 0
  possible = 0
  next = 0 // index of the first unresolved note
  resolved: boolean[]
  holding: { note: Note; d0: number; err0: number } | null = null
  over = false
  result: Result | null = null
  events: Ev[] = []
  courseDone = -1

  constructor(level: LevelDef) {
    this.level = level
    this.chart = buildChart(level)
    this.placed = this.chart.courses.map(() => [])
    this.resolved = this.chart.notes.map(() => false)
  }

  // Where the crane drops a brick pressed at time t for this note, relative to plumb.
  offsetFor(note: Note, t: number) {
    const c = this.chart.courses[note.course]
    const bps = c.bpm / 60
    return this.lean + c.wind + (t - note.t) * bps * c.dir
  }
  // The same offset expressed as seconds of timing error, for grading.
  errSeconds(note: Note, d: number) {
    return Math.abs(d) / (this.chart.courses[note.course].bpm / 60)
  }

  grade(note: Note, d: number): Grade {
    const e = this.errSeconds(note, d)
    return e <= WIN.true ? 'true' : e <= WIN.fair ? 'fair' : e <= WIN.rough ? 'rough' : 'dropped'
  }

  private support(course: number, x0: number, x1: number) {
    if (course === 0) return x1 - x0
    let s = 0
    for (const p of this.placed[course - 1]) {
      if (p.fell) continue
      s += Math.max(0, Math.min(x1, p.x1) - Math.max(x0, p.x0))
    }
    return s
  }

  private settle(note: Note, d: number, grade: Grade, err: number) {
    const x0 = note.x0 + d, x1 = note.x1 + d
    const w = x1 - x0
    const need = Math.min(0.3, w * 0.45)
    let g = grade
    let fell = false
    if (g !== 'dropped' && g !== 'blocked' && this.support(note.course, x0, x1) < need) {
      g = 'fell'
      fell = true
    }
    if (g === 'dropped') fell = true
    const p: Placed = { note, x0, x1, d, grade: g, fell }
    this.placed[note.course].push(p)
    this.possible += POINTS.true * (note.kind === 'lintel' ? 2 : 1)
    if (fell || g === 'blocked') {
      this.misses++
      this.combo = 0
    } else {
      this.combo++
      this.maxCombo = Math.max(this.maxCombo, this.combo)
      const pts = POINTS[g] * (note.kind === 'lintel' ? 2 : 1)
      this.earned += pts
      this.score += Math.round(pts * (1 + Math.min(1, Math.floor(this.combo / 8) * 0.1)))
    }
    if (note.kind !== 'window') this.events.push({ type: 'place', p, err })
    return p
  }

  press(t: number) {
    if (this.over || this.holding) return
    // nearest unresolved note within the accept window
    let best = -1, bestDt = Infinity
    for (let i = this.next; i < this.chart.notes.length; i++) {
      const n = this.chart.notes[i]
      if (n.t - t > ACCEPT) break
      if (this.resolved[i]) continue
      const dt = Math.abs(t - n.t)
      if (dt <= ACCEPT && dt < bestDt) { best = i; bestDt = dt }
    }
    if (best < 0) {
      this.combo = 0
      return
    }
    const n = this.chart.notes[best]
    if (n.kind === 'window') {
      if (bestDt > 0.12) return // too far off to count as a mistake
      this.resolved[best] = true
      const d = this.offsetFor(n, t)
      this.possible += POINTS.clear
      const p: Placed = { note: n, x0: n.x0 + d, x1: n.x1 + d, d, grade: 'blocked', fell: false }
      this.placed[n.course].push(p)
      this.misses++
      this.combo = 0
      this.events.push({ type: 'window', note: n, blocked: true, p })
      this.advance()
      return
    }
    const d = this.offsetFor(n, t)
    if (n.kind === 'lintel') {
      this.resolved[best] = true
      this.holding = { note: n, d0: d, err0: t - n.t }
      this.events.push({ type: 'hold', note: n })
      return
    }
    this.resolved[best] = true
    this.settle(n, d, this.grade(n, d), t - n.t)
    this.advance()
  }

  release(t: number) {
    const h = this.holding
    if (!h || this.over) return
    this.holding = null
    const n = h.note
    const c = this.chart.courses[n.course]
    // The far end lands where the crane is on release; the lintel's offset is the mean of both ends.
    const d1 = this.lean + c.wind + (t - n.tEnd) * (c.bpm / 60) * c.dir
    const d = (h.d0 + d1) / 2
    const g0 = this.grade(n, h.d0), g1 = this.grade(n, d1)
    const order: Grade[] = ['true', 'fair', 'rough', 'dropped']
    const g = order[Math.max(order.indexOf(g0), order.indexOf(g1))]
    this.settle(n, d, g, t - n.tEnd)
    this.advance()
  }

  private advance() {
    while (this.next < this.chart.notes.length && this.resolved[this.next]) this.next++
  }

  private closeCourse(c: number) {
    // The next course is bedded on this one: its mean offset becomes the new lean.
    let sum = 0, wsum = 0
    for (const p of this.placed[c]) {
      if (p.fell || p.note.kind === 'window') continue
      const w = p.x1 - p.x0
      sum += p.d * w
      wsum += w
    }
    if (wsum > 0) this.lean = sum / wsum
    this.trace.push(this.lean)
    this.courseDone = c
    this.events.push({ type: 'course', index: c, lean: this.lean })
    if (Math.abs(this.lean) > COLLAPSE) {
      this.finish(false, 'The wall leaned too far and came down.')
      this.events.push({ type: 'collapse', lean: this.lean })
    }
  }

  update(t: number) {
    if (this.over) return
    const notes = this.chart.notes
    // a held lintel past its end drops on its own
    if (this.holding && t > this.holding.note.tEnd + ACCEPT) this.release(this.holding.note.tEnd + ACCEPT)
    for (let i = this.next; i < notes.length; i++) {
      const n = notes[i]
      if (n.t + ACCEPT >= t) break
      if (this.resolved[i]) continue
      if (this.holding && this.holding.note === n) continue
      this.resolved[i] = true
      if (n.kind === 'window') {
        const p: Placed = { note: n, x0: n.x0, x1: n.x1, d: 0, grade: 'clear', fell: false }
        this.placed[n.course].push(p)
        this.possible += POINTS.clear
        this.earned += POINTS.clear
        this.score += POINTS.clear
        this.events.push({ type: 'window', note: n, blocked: false })
      } else {
        this.possible += POINTS.true * (n.kind === 'lintel' ? 2 : 1)
        this.misses++
        this.combo = 0
        this.events.push({ type: 'miss', note: n })
      }
    }
    this.advance()
    // close finished courses
    const cs = this.chart.courses
    while (this.courseDone + 1 < cs.length && !this.over) {
      const c = cs[this.courseDone + 1]
      const last = c.notes[c.notes.length - 1]
      const lastId = last ? last.id : -1
      const doneNotes = lastId < 0 || (this.resolved[lastId] && !(this.holding && this.holding.note.course === c.index))
      const allResolved = c.notes.every((n) => this.resolved[n.id])
      if (doneNotes && allResolved && t > (last ? last.tEnd : c.tStart) + ACCEPT) this.closeCourse(c.index)
      else break
    }
    if (!this.over && this.courseDone === cs.length - 1) {
      const L = this.level
      if (this.misses > L.maxMiss) this.finish(false, `${this.misses} bricks missing. The inspector allows ${L.maxMiss}.`)
      else if (Math.abs(this.lean) > L.tol)
        this.finish(false, `It leans ${Math.round(Math.abs(this.lean) * BRICK_MM)} mm. The gust test allows ${Math.round(L.tol * BRICK_MM)} mm.`)
      else this.finish(true, 'The wall stands.')
    }
  }

  accuracy() {
    return this.possible > 0 ? this.earned / this.possible : 1
  }

  private finish(passed: boolean, reason: string) {
    this.over = true
    const acc = this.accuracy()
    const L = this.level
    let stars = 0
    if (passed) {
      stars = 1
      if (acc >= 0.82) stars = 2
      if (acc >= 0.92 && Math.abs(this.lean) <= L.tol / 2) stars = 3
    }
    this.result = { passed, score: this.score, accuracy: acc, lean: this.lean, misses: this.misses, stars, reason, trace: [...this.trace] }
    this.events.push({ type: 'end', result: this.result })
  }
}

// ---------- levels ----------
export const LEVELS: LevelDef[] = [
  { name: 'Garden wall', tip: 'Drop each brick as the crane passes over its mark.', bpm: 84, courses: 8, width: 6, tol: 0.16, maxMiss: 2, seed: 11 },
  { name: 'Coal shed', tip: 'Late bricks land past the mark, and the next course sits on them.', bpm: 92, courses: 10, width: 6, tol: 0.14, maxMiss: 2, seed: 12 },
  { name: 'Privy', twist: 'Windows', tip: 'A framed gap is a window. Let the crane pass it.', bpm: 96, courses: 10, width: 6, windows: 0.8, tol: 0.14, maxMiss: 2, seed: 13 },
  { name: 'Chapel side', bpm: 104, courses: 12, width: 7, windows: 0.7, tol: 0.13, maxMiss: 2, seed: 14 },
  { name: 'Corner shop', twist: 'Half bricks', tip: 'Offset courses start and end with a half brick on the off-beat.', bpm: 96, courses: 10, width: 6, halves: true, tol: 0.13, maxMiss: 2, seed: 15 },
  { name: 'Terrace', bpm: 108, courses: 12, width: 7, halves: true, windows: 0.6, tol: 0.12, maxMiss: 2, seed: 16 },
  { name: 'Sea wall', twist: 'Crosswind', tip: 'Wind pushes the brick. Watch the flag and drop early or late to land on the mark.', bpm: 96, courses: 10, width: 6, wind: 0.12, tol: 0.12, maxMiss: 2, seed: 17 },
  { name: 'Harbour office', bpm: 108, courses: 12, width: 7, wind: 0.12, halves: true, windows: 0.5, tol: 0.11, maxMiss: 2, seed: 18 },
  { name: 'Schoolhouse', twist: 'Lintels', tip: 'Over a wide window, hold to lower a lintel and let go on its last beat.', bpm: 100, courses: 12, width: 7, lintels: true, windows: 0.4, tol: 0.12, maxMiss: 2, seed: 19 },
  { name: 'Fire station', bpm: 112, courses: 12, width: 8, halves: true, wind: 0.1, lintels: true, windows: 0.4, tol: 0.11, maxMiss: 2, seed: 20 },
  { name: 'Night shift', twist: 'Foreman', tip: 'The foreman wants it done. The tempo rises every course.', bpm: 96, bpmEnd: 130, courses: 12, width: 6, halves: true, tol: 0.11, maxMiss: 2, seed: 21 },
  { name: 'Pump house', bpm: 100, bpmEnd: 132, courses: 12, width: 7, halves: true, wind: 0.12, windows: 0.5, tol: 0.1, maxMiss: 2, seed: 22 },
  { name: 'Barn end', twist: 'Gable', tip: 'The wall narrows to a point. Shorter courses start later.', bpm: 108, courses: 12, width: 8, halves: true, gable: 5, tol: 0.1, maxMiss: 2, seed: 23 },
  { name: 'Town hall', bpm: 108, bpmEnd: 136, courses: 13, width: 8, halves: true, wind: 0.12, lintels: true, windows: 0.5, gable: 6, tol: 0.1, maxMiss: 2, seed: 24 },
]

export function dailyLevel(dateKey: string): LevelDef {
  let h = 2166136261
  for (const ch of dateKey) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  const r = rng(h >>> 0)
  const bpm = 92 + Math.round(r() * 5) * 4
  const ramp = r() < 0.4
  return {
    name: 'Daily wall',
    bpm,
    bpmEnd: ramp ? bpm + 20 : undefined,
    courses: 12,
    width: 7,
    halves: r() < 0.7,
    windows: r() < 0.7 ? 0.5 : 0,
    wind: r() < 0.6 ? 0.1 : 0,
    lintels: r() < 0.5,
    tol: 0.12,
    maxMiss: 2,
    seed: h >>> 0,
  }
}

export const twistLevels = () => LEVELS.map((l, i) => (l.twist ? { i, twist: l.twist } : null)).filter(Boolean) as { i: number; twist: string }[]
