// Beaufort wind force scale as published by the Met Office and in the WMO table
// (WMO-No. 558, Manual on Marine Meteorological Services). Wave heights are for the open sea, in metres.
// Speed columns are [low, high]; high is null for the open-ended top row.

export type Force = {
  n: number
  name: string
  kn: [number, number | null]
  ms: [number, number | null]
  kmh: [number, number | null]
  mph: [number, number | null]
  wave: number | null
  waveMax: number | null
  sea: string
  land: string
}

export const SCALE: Force[] = [
  { n: 0, name: 'Calm', kn: [0, 0], ms: [0, 0.2], kmh: [0, 0], mph: [0, 0], wave: null, waveMax: null,
    sea: 'Sea like a mirror.', land: 'Calm; smoke rises vertically.' },
  { n: 1, name: 'Light air', kn: [1, 3], ms: [0.3, 1.5], kmh: [1, 5], mph: [1, 3], wave: 0.1, waveMax: 0.1,
    sea: 'Ripples with the appearance of scales are formed, but without foam crests.', land: 'Direction of wind shown by smoke drift, but not by wind vanes.' },
  { n: 2, name: 'Light breeze', kn: [4, 6], ms: [1.6, 3.3], kmh: [6, 11], mph: [4, 7], wave: 0.2, waveMax: 0.3,
    sea: 'Small wavelets, still short but more pronounced. Crests have a glassy appearance and do not break.', land: 'Wind felt on face; leaves rustle; ordinary vane moved by wind.' },
  { n: 3, name: 'Gentle breeze', kn: [7, 10], ms: [3.4, 5.4], kmh: [12, 19], mph: [8, 12], wave: 0.6, waveMax: 1,
    sea: 'Large wavelets. Crests begin to break. Foam of glassy appearance. Perhaps scattered white horses.', land: 'Leaves and small twigs in constant motion; wind extends light flag.' },
  { n: 4, name: 'Moderate breeze', kn: [11, 16], ms: [5.5, 7.9], kmh: [20, 28], mph: [13, 18], wave: 1, waveMax: 1.5,
    sea: 'Small waves, becoming larger; fairly frequent white horses.', land: 'Raises dust and loose paper; small branches are moved.' },
  { n: 5, name: 'Fresh breeze', kn: [17, 21], ms: [8, 10.7], kmh: [29, 38], mph: [19, 24], wave: 2, waveMax: 2.5,
    sea: 'Moderate waves, taking a more pronounced long form; many white horses are formed. Chance of some spray.', land: 'Small trees in leaf begin to sway; crested wavelets form on inland waters.' },
  { n: 6, name: 'Strong breeze', kn: [22, 27], ms: [10.8, 13.8], kmh: [39, 49], mph: [25, 31], wave: 3, waveMax: 4,
    sea: 'Large waves begin to form; the white foam crests are more extensive everywhere. Probably some spray.', land: 'Large branches in motion; whistling heard in telegraph wires; umbrellas used with difficulty.' },
  { n: 7, name: 'Near gale', kn: [28, 33], ms: [13.9, 17.1], kmh: [50, 61], mph: [32, 38], wave: 4, waveMax: 5.5,
    sea: 'Sea heaps up and white foam from breaking waves begins to be blown in streaks along the direction of the wind.', land: 'Whole trees in motion; inconvenience felt when walking against the wind.' },
  { n: 8, name: 'Gale', kn: [34, 40], ms: [17.2, 20.7], kmh: [62, 74], mph: [39, 46], wave: 5.5, waveMax: 7.5,
    sea: 'Moderately high waves of greater length; edges of crests begin to break into spindrift. The foam is blown in well-marked streaks along the direction of the wind.', land: 'Breaks twigs off trees; generally impedes progress.' },
  { n: 9, name: 'Strong gale', kn: [41, 47], ms: [20.8, 24.4], kmh: [75, 88], mph: [47, 54], wave: 7, waveMax: 10,
    sea: 'High waves. Dense streaks of foam along the direction of the wind. Crests of waves begin to topple, tumble and roll over. Spray may affect visibility.', land: 'Slight structural damage occurs (chimney pots and slates removed).' },
  { n: 10, name: 'Storm', kn: [48, 55], ms: [24.5, 28.4], kmh: [89, 102], mph: [55, 63], wave: 9, waveMax: 12.5,
    sea: 'Very high waves with long overhanging crests. The resulting foam, in great patches, is blown in dense white streaks along the direction of the wind. On the whole the surface of the sea takes on a white appearance. The tumbling of the sea becomes heavy and shock-like. Visibility affected.', land: 'Seldom experienced inland; trees uprooted; considerable structural damage occurs.' },
  { n: 11, name: 'Violent storm', kn: [56, 63], ms: [28.5, 32.6], kmh: [103, 117], mph: [64, 72], wave: 11.5, waveMax: 16,
    sea: 'Exceptionally high waves (small and medium-sized ships might be for a time lost to view behind the waves). The sea is completely covered with long white patches of foam lying along the direction of the wind. Everywhere the edges of the wave crests are blown into froth. Visibility affected.', land: 'Very rarely experienced; accompanied by widespread damage.' },
  { n: 12, name: 'Hurricane force', kn: [64, null], ms: [32.7, null], kmh: [118, null], mph: [73, null], wave: 14, waveMax: null,
    sea: 'The air is filled with foam and spray. Sea completely white with driving spray; visibility very seriously affected.', land: 'No land description is given for this force.' },
]

export type Unit = 'kn' | 'kmh' | 'ms' | 'mph'
export const UNITS: { id: Unit; label: string; long: string }[] = [
  { id: 'kn', label: 'kn', long: 'knots' },
  { id: 'kmh', label: 'km/h', long: 'kilometres per hour' },
  { id: 'ms', label: 'm/s', long: 'metres per second' },
  { id: 'mph', label: 'mph', long: 'miles per hour' },
]

// How many of each unit make one knot.
export const PER_KNOT: Record<Unit, number> = { kn: 1, kmh: 1.852, ms: 0.514444, mph: 1.150779 }

export function range([lo, hi]: [number, number | null], unit: Unit): string {
  if (hi === null) return `${lo}+`
  if (unit !== 'ms' && hi === 0) return '<1'
  return lo === hi ? String(lo) : `${lo}–${hi}`
}

/** Force for a speed, read from that unit's own column. A value that falls between two rows goes to the lower one. */
export function forceFor(value: number, unit: Unit): number {
  if (!(value >= 0)) return -1
  let f = 0
  for (const r of SCALE) if (value >= r[unit][0]) f = r.n
  return f
}

export const metres = (m: number | null) => (m === null ? '–' : String(m))
