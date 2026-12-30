import { rng, type Cal, type ShowDef } from './rules.ts'

export const SHOWS: ShowDef[] = [
  { name: 'Harbour lights', twist: 'Firing ahead', seed: 1, bpm: 90, bars: 16, racks: [3], density: 0.42, pass: 0.65, three: 0.82,
    tip: 'A 3 inch shell climbs for two seconds. Fire as its mark crosses the red line and it opens on the beat.' },
  { name: 'Two sizes', twist: 'Four inch', seed: 2, bpm: 90, bars: 20, racks: [3, 4], density: 0.5, pass: 0.64, three: 0.8,
    tip: 'At 90 bpm a shell climbs one beat per inch. The 4 inch goes up a beat before the 3 inch.' },
  { name: 'Two bars ahead', twist: 'Six inch', seed: 3, bpm: 120, bars: 20, racks: [3, 6], density: 0.48, pass: 0.64, three: 0.8,
    tip: 'A 6 inch shell takes four seconds. At this tempo that is two whole bars.' },
  { name: 'Salvo', twist: 'Salvos', seed: 4, bpm: 104, bars: 24, racks: [3, 4, 6], density: 0.42, salvo: 0.4, pass: 0.555, three: 0.765,
    tip: 'Shells of different sizes on one beat. Land them all clean for the salvo bonus.' },
  { name: 'Closing chord', twist: 'Four racks, one beat', seed: 5, bpm: 96, bars: 24, racks: [3, 4, 5, 6], density: 0.48, salvo: 0.2, chord: true, pass: 0.56, three: 0.755,
    tip: 'The show ends with every rack on the last beat: fire 6, 5, 4 and 3 in turn.' },
  { name: 'Ground mines', twist: 'Mines', seed: 6, bpm: 112, bars: 24, racks: [0, 3, 4, 6], density: 0.5, half: true, chord: true, pass: 0.58, three: 0.76,
    tip: 'Mines fire from the deck with no climb. Their red line sits on the beat.' },
  { name: 'Chains', twist: 'Chains', seed: 7, bpm: 100, bars: 28, racks: [3, 4, 5, 6], density: 0.5, chains: 0.4, salvo: 0.15, chord: true, pass: 0.57, three: 0.75,
    tip: 'A chain is three shells on one fuse. One press, three bursts, all early or late together.' },
  { name: 'Harbour wind', twist: 'Wind', seed: 8, bpm: 108, bars: 28, racks: [3, 4, 5, 6], density: 0.5, wind: 0.6, salvo: 0.15, chord: true, pass: 0.54, three: 0.72,
    tip: 'Wind leans the shells and they climb slower. Watch the red lines slide with the gusts.' },
  { name: 'Change of time', twist: 'Tempo changes', seed: 9, bpm: 90, tempo: [{ bar: 8, bpm: 120 }, { bar: 16, bpm: 90 }], bars: 32, racks: [3, 4, 6], density: 0.5, salvo: 0.25, chord: true, pass: 0.59, three: 0.78,
    tip: 'The band speeds up and slows down. Shells still climb in seconds, so fire across the change.' },
  { name: 'Sleepers', twist: 'Misfires', seed: 10, bpm: 104, bars: 32, racks: [3, 4, 5, 6], density: 0.5, sleepers: 3, salvo: 0.2, chord: true, pass: 0.57, three: 0.76,
    tip: 'Some shells will not lift. A spare is loaded on the smallest rack: fire it when it comes up.' },
  { name: 'Eight inch', twist: 'Eight inch', seed: 11, bpm: 112, bars: 32, racks: [3, 4, 6, 8], density: 0.5, salvo: 0.25, chord: true, pass: 0.575, three: 0.76,
    tip: 'An 8 inch shell climbs for over five seconds. Fire it while the last phrase is still playing.' },
  { name: 'Gale', seed: 12, bpm: 116, bars: 36, racks: [0, 3, 5, 6], density: 0.52, half: true, wind: 0.8, chains: 0.3, chord: true, pass: 0.57, three: 0.735,
    tip: 'Mines, chains and wind together. The mines do not care about the wind.' },
  { name: 'Rubato', seed: 13, bpm: 96, tempo: [{ bar: 8, bpm: 126 }, { bar: 16, bpm: 104 }, { bar: 22, bpm: 132 }], bars: 36, racks: [3, 4, 6, 8], density: 0.5, sleepers: 2, salvo: 0.3, chord: true, pass: 0.555, three: 0.75,
    tip: 'Four tempos, two misfires and the 8 inch rack. Count in seconds, not beats.' },
  { name: 'Grand finale', seed: 14, bpm: 124, tempo: [{ bar: 20, bpm: 132 }], bars: 44, racks: [0, 4, 6, 8], density: 0.56, half: true, wind: 0.6, chains: 0.3, sleepers: 2, salvo: 0.35, chord: true, pass: 0.54, three: 0.72,
    tip: 'Everything at once, and a closing chord across all four racks.' },
]

// the daily show: same for everyone on a date
export function dailyShow(date: string): ShowDef {
  let h = 2166136261
  for (const ch of date) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  const r = rng(h >>> 0)
  const sets: Cal[][] = [[3, 4, 5, 6], [3, 4, 6, 8], [0, 3, 4, 6], [0, 3, 5, 8], [3, 5, 6, 8], [0, 4, 5, 6]]
  const racks = sets[Math.floor(r() * sets.length)]
  const bpm = 92 + Math.floor(r() * 9) * 4
  const tempo = r() < 0.4 ? [{ bar: 12, bpm: bpm + 16 + Math.floor(r() * 3) * 4 }] : undefined
  return {
    name: 'Daily show', seed: (h >>> 0) % 100000, bpm, tempo, bars: 24, racks, density: 0.48 + r() * 0.06,
    half: racks[0] === 0 && r() < 0.6, wind: r() < 0.5 ? 0.4 + r() * 0.5 : 0, chains: r() < 0.5 ? 0.3 : 0,
    sleepers: r() < 0.4 ? 2 : 0, salvo: 0.15 + r() * 0.2, chord: true, pass: 0.55, three: 0.76,
    tip: 'A new show every day, the same for everyone.',
  }
}
