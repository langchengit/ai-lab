import { buildTrack, overlaps, rng, type Surface } from './track.ts'
import { runCourseCar } from './sim.ts'

export interface StageDef {
  name: string
  tag?: string // the twist this stage introduces
  note: string
  surface: Surface
  night?: boolean
  fog?: boolean
  rain?: boolean
  seed: number
  route: string
}

export const STAGES: StageDef[] = [
  { name: 'Kettle Wood', surface: 'gravel', seed: 11, note: 'Read the notes ahead. Lower numbers are slower corners.',
    route: 'S60 R5 S80 L4 S50 R4 S40 L5 S90 R3 S40 L3 S70 R5 S60 L4 S100 R4 S60 L5 S80' },
  { name: 'Sawmill Bends', tag: 'hairpins', surface: 'gravel', seed: 23, note: 'Space pulls the handbrake. Use it to swing the tail round a hairpin.',
    route: 'S70 L4 S60 R1 S60 L1 S70 R3 S40 L2 S90 R4 S60 L1 S60 R1 S80 L4 S90' },
  { name: 'Brow Hill', tag: 'crests', surface: 'gravel', seed: 37, note: 'Over a crest the wheels leave the ground. No grip, no steering until you land.',
    route: 'S80 C S60 R4 S50 C3.5 S30 L3 S90 C4 S40 R4 S70 C S40 L5 S60 C3 S30 R3 S90' },
  { name: 'Harbour Road', tag: 'tarmac', surface: 'tarmac', seed: 41, note: 'Tarmac grips hard and the car carries more speed. Brake earlier.',
    route: 'S120 R5 S100 L3 S70 R4 S140 L6 S80 R2 S70 L4 S150 R5 S90 L3 S110 R4- S60' },
  { name: 'Quarry Leap', tag: 'jumps', surface: 'gravel', seed: 53, note: 'Hit a jump straight. Turning in the air does nothing.',
    route: 'S80 J S70 R4 S80 L4 S50 J S60 R3 S80 J2 S70 L5 S60 R2 S90 J S90 L4 S70' },
  { name: 'Lamp Wood', tag: 'night', surface: 'gravel', seed: 67, night: true, note: 'Your lights reach about 60 m. Trust the notes more than your eyes.',
    route: 'S70 L5 S60 R3 S50 L4 S90 R2 S50 L3 S70 C S40 R5 S80 L2 S60 R4 S90 L3 S70' },
  { name: 'White Pass', tag: 'snow', surface: 'snow', seed: 79, note: 'Snow has half the grip of tarmac. Lift early and let the car settle.',
    route: 'S80 R4 S60 L3 S70 R2 S80 L4 S50 R5 S90 L2 S60 R3 S70 L5 S80 R4 S70' },
  { name: 'Fordwater', tag: 'splashes', surface: 'gravel', seed: 83, note: 'Water drags the car down hard. Hit a splash slow and straight.',
    route: 'S70 R4 S60 W S50 L3 S80 R5 S40 W S60 L4 S70 R2 S50 W S70 L5 S60 R3 S80' },
  { name: 'Grey Moor', tag: 'fog', surface: 'gravel', seed: 97, fog: true, note: 'Fog shuts the view down to 40 m. The notes are all you have.',
    route: 'S70 L4 S50 R3 S70 L5 S60 C S40 R4 S60 L2 S80 R5 S50 L3 S70 R4 S60 L4 S80' },
  { name: 'Frost Coast', tag: 'black ice', surface: 'tarmac', seed: 101, note: 'Black ice has almost no grip. Brake before it, coast across it.',
    route: 'S100 R5 S80 I S40 L4 S90 R3 S70 L5 S60 I S30 R4 S100 L2 S80 R5 S70 I S20 L4 S90' },
  { name: 'Old Town', tag: 'narrows, rain', surface: 'tarmac', seed: 113, rain: true, note: 'Wet tarmac grips less, and the road pinches to one lane in the narrows.',
    route: 'S90 L4 S60 N S50 R3 S70 L2 S80 N S40 R4 S90 L5 S60 R2 S70 N S40 L3 S90' },
  { name: 'Bog Line', tag: 'mud', surface: 'mud', seed: 127, note: 'Mud is slow and loose. Keep the throttle in and the steering small.',
    route: 'S70 R4 S60 L3 S80 R5 S50 W S50 L2 S70 R4 S60 L4 S80 R3 S60 L5 S70' },
  { name: 'Midnight Snow', surface: 'snow', seed: 131, night: true, note: 'Snow, crests and the dark together.',
    route: 'S70 C S50 L4 S60 R3 S70 C3 S30 L2 S80 R5 S60 L3 S70 J S70 R4 S50 C S40 L4 S80' },
  { name: 'The Long One', surface: 'gravel', seed: 139, fog: true, note: 'Every hazard on one long stage in the fog.',
    route: 'S80 R4 S60 J S70 L3 S60 W S50 R5 S60 C S40 L2 S80 N S40 R4 S70 I S30 L5 S60 R3 S80 C3 S30 L4 S70 W S60 R2 S90 J S80 L5 S70' },
]

const SURF: Surface[] = ['gravel', 'gravel', 'tarmac', 'snow', 'mud']
const DAILY_NAMES = ['Daily stage']

/** A seeded stage for free play: the same one for everyone on a given day. */
export function dailyStage(date: string): StageDef {
  let h = 2166136261
  for (const ch of date) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0
  // try layouts until one doesn't fold onto itself and the course car gets round clean
  for (let salt = 0; salt < 40; salt++) {
    const d = dailyDraft((h + salt * 7919) >>> 0)
    const t = buildTrack(d.route, d.surface, d.seed, d.rain)
    if (overlaps(t).length) continue
    if (runCourseCar(t).crashes === 0) return d
  }
  return { ...STAGES[0], name: DAILY_NAMES[0] }
}

function dailyDraft(h: number): StageDef {
  const r = rng(h)
  const surface = SURF[Math.floor(r() * SURF.length)]
  const toks: string[] = []
  let lastDir = ''
  for (let k = 0; k < 22; k++) {
    toks.push('S' + (40 + Math.round(r() * 7) * 10))
    const roll = r()
    if (roll < 0.1) toks.push('C')
    else if (roll < 0.17) toks.push('J')
    else if (roll < 0.22 && surface !== 'snow') toks.push('W')
    else if (roll < 0.26) toks.push('N')
    else {
      // alternate directions most of the time so the road doesn't curl into itself
      const dir = lastDir === 'L' ? (r() < 0.8 ? 'R' : 'L') : lastDir === 'R' ? (r() < 0.8 ? 'L' : 'R') : r() < 0.5 ? 'L' : 'R'
      lastDir = dir
      toks.push(dir + (2 + Math.floor(r() * 5)))
    }
  }
  toks.push('S80')
  return { name: DAILY_NAMES[0], surface, seed: h % 1000, route: toks.join(' '), night: r() < 0.2, fog: r() < 0.2,
    rain: surface === 'tarmac' && r() < 0.5, note: `Today's stage, ${surface}. Same road for everyone until midnight.` }
}
