// Forecast generator. Pure: no DOM. Seeded by date and the room list.

export const DEFAULT_ROOMS = ['Hallway', 'Kitchen', 'Landing', 'Back Bedroom', 'Bathroom', 'Airing Cupboard', 'Under The Stairs', 'Garden']

export type Line = { id: string; kind: 'head' | 'warn' | 'sub' | 'synopsis' | 'area' | 'station'; label?: string; text: string; rooms?: string[] }
export type Forecast = { lines: Line[]; warned: string[]; stations: { name: string; room: string }[]; issued: string }

function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const seedOf = (s: string) => hash(s)

type Profile = { test: RegExp; bias: number; weight: number; weather: string[]; places: string[]; seas: string[] }

const PROFILES: Profile[] = [
  { test: /under|cupboard under|cellar|basement|loft|attic/i, bias: -1.5, weight: 0.5,
    weather: ['dust', 'cobwebs', 'moth activity', 'a smell of old shoes', 'dust settling on the hoover'],
    places: ['behind the hoover', 'among the shoes', 'near the gas meter', 'behind the ironing board'],
    seas: ['in the mop bucket'] },
  { test: /airing|boiler|utility|laundry|linen/i, bias: -2, weight: 0.45,
    weather: ['warm and close', 'lint', 'a haze of fabric softener', 'steam from the immersion heater', 'ticking from the boiler'],
    places: ['by the boiler', 'behind the towels', 'near the immersion heater', 'on the top shelf'],
    seas: ['in the drip tray'] },
  { test: /kitchen|galley|scullery|pantry/i, bias: 0.5, weight: 1.3,
    weather: ['steam', 'smoke from the toaster', 'a fine mist of frying oil', 'flour showers', 'kettle fog', 'condensation on the window', 'crumbs, heavy at times', 'a smell of onions'],
    places: ['near the kettle', 'by the hob', 'over the toaster', 'behind the bread bin', 'under the extractor hood'],
    seas: ['in the sink', 'in the washing-up bowl', 'in the dog bowl'] },
  { test: /bath|shower|toilet|wc|loo|en ?suite|cloakroom/i, bias: 0, weight: 0.7,
    weather: ['steam', 'drizzle from the shower head', 'mist on the mirror', 'isolated splashes', 'talc squalls', 'condensation, dripping later'],
    places: ['near the mirror', 'around the plughole', 'behind the shower curtain', 'by the towel rail'],
    seas: ['in the bath', 'in the cistern', 'in the bath at bedtime'] },
  { test: /hall|porch|landing|stair|vestibule|entrance|lobby/i, bias: 2, weight: 0.8,
    weather: ['junk mail showers', 'wet umbrellas', 'leaves blown in', 'cold air from the letterbox', 'pine needles', 'grit from boots'],
    places: ['near the letterbox', 'at the foot of the stairs', 'by the coat hooks', 'under the front door', 'by the banister'],
    seas: ['on the doormat'] },
  { test: /garden|yard|patio|balcony|terrace|shed|allotment/i, bias: 2.5, weight: 1.4,
    weather: ['rain', 'drizzle', 'frost, clearing slowly', 'wintry showers', 'bird activity', 'smoke from next door'],
    places: ['by the shed', 'near the washing line', 'over the compost bin', 'behind the bins'],
    seas: ['in the water butt', 'in the birdbath', 'in the paddling pool'] },
  { test: /bed|nursery|guest|box ?room/i, bias: 0, weight: 1.15,
    weather: ['dust in the sunbeam', 'sock showers', 'static from the duvet', 'a warm front from the radiator', 'a cold front from the open window'],
    places: ['under the bed', 'behind the wardrobe', 'near the laundry chair', 'by the window latch'],
    seas: ['in the glass of water'] },
  { test: /living|lounge|sitting|front room|dining|study|office|den/i, bias: 0.5, weight: 1.25,
    weather: ['crumbs', 'cushion fluff', 'pine needles from the tree', 'static from the rug', 'smoke from the candle'],
    places: ['behind the sofa', 'near the television', 'by the radiator', 'under the coffee table'],
    seas: ['in the fish tank', 'in the mug of tea'] },
]
const GENERIC: Profile = { test: /.*/, bias: 0, weight: 1,
  weather: ['dust', 'static', 'fluff'], places: ['by the skirting board', 'near the light switch'], seas: ['in the vase'] }

const GENERIC_WEATHER = ['fair', 'fair', 'dust', 'static', 'isolated sneezes', 'a smell of toast drifting in', 'scattered hair grips', 'light falls of glitter',
  'drips', 'a draught from the keyhole', 'fluff', 'hum from the fridge', 'frost on the inside of the glass', 'a loose sock', 'cat hair, persistent']
const GENERIC_PLACES = ['by the skirting board', 'near the light switch', 'under the door', 'by the radiator valve', 'behind the curtains', 'near the plug socket']

const DIRS = ['northerly', 'northeasterly', 'easterly', 'southeasterly', 'southerly', 'southwesterly', 'westerly', 'northwesterly']
const DIRS_SHORT = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest']
const VIS = ['good', 'moderate', 'poor', 'very poor']
const TEND = ['rising slowly', 'rising', 'rising more slowly', 'steady', 'falling slowly', 'falling', 'falling more slowly', 'now rising', 'now falling', 'rising quickly']
const SYN_OBJ = ['the laundry basket', 'the boiler', 'the hob', 'the fridge', 'the bread bin', 'the radiator under the window', 'the tumble dryer', 'the shoe rack',
  'the kettle', 'the ironing pile', 'the recycling', 'the coat hooks', 'the fruit bowl', 'the hot water bottle']
const MOVE = ['moving slowly', 'moving steadily', 'moving little', 'drifting', 'moving quickly', 'moving erratically']
const TIMES = ['midnight', '0600 tomorrow', 'teatime', '1800', 'bedtime', 'the school run']
export const STATIONS = ['The fridge', 'The window sill', 'The letterbox', 'The cat flap', 'The bread bin', 'The thermostat', 'The cistern', 'The coat hooks', 'The back step', 'The fruit bowl']
const ST_WX = ['fair', 'steam', 'crumbs', 'frost on the glass', 'drips', 'hum', 'light showers of post', 'fog', 'cloudy', 'dust', 'condensation', 'a moth']
const ISSUE = ['0048', '0520', '1201', '1754']

const profileOf = (room: string) => PROFILES.find((p) => p.test.test(room)) ?? GENERIC
export const weightOf = (room: string) => profileOf(room).weight

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const force = (n: number) => (n >= 10 ? 'storm 10' : n === 9 ? 'severe gale 9' : n === 8 ? 'gale 8' : String(n))

export function joinNames(a: string[]) {
  return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]
}

export function forecast(dateKey: string, rooms: string[], longDate: string): Forecast {
  const r = rng(seedOf(dateKey + '|' + rooms.map((x) => x.toLowerCase()).join('|')))
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]
  const lines: Line[] = []
  const issued = pick(ISSUE)

  // group consecutive rooms that share a forecast
  const groups: string[][] = []
  for (const room of rooms) {
    const last = groups[groups.length - 1]
    if (last && last.length < (r() < 0.3 ? 3 : 2) && r() < 0.32) last.push(room)
    else groups.push([room])
  }

  const warned: string[] = []
  const areaLines: Line[] = []
  groups.forEach((g, gi) => {
    const p = profileOf(g[0])
    const weatherBank = [...p.weather, ...p.weather, ...GENERIC_WEATHER]
    const places = [...p.places, ...p.places, ...GENERIC_PLACES]
    const dayBias = (r() - 0.35) * 3
    const a = Math.max(1, Math.min(9, Math.round(2 + p.bias + dayBias + r() * 2.5)))
    const b = Math.min(10, a + (r() < 0.6 ? 1 : 2))
    const d = Math.floor(r() * 8)
    let max = b
    const variable = a <= 2 && r() < 0.4
    let wind = variable ? `Variable draught ${a} or ${b}` : `${cap(DIRS[d])} draught ${force(a)} ${b - a === 1 ? 'or' : 'to'} ${force(b)}`
    const m = r()
    if (m < 0.2) { const c = Math.min(10, b + 1); max = c; wind += `, occasionally ${force(c)} later` }
    else if (m < 0.38) { const c = Math.max(1, Math.min(10, b + Math.round(r() * 2 - 0.6))); max = Math.max(max, c); wind += `, veering ${DIRS[(d + 1 + Math.floor(r() * 2)) % 8]} ${force(c)} later` }
    else if (m < 0.54) { const c = Math.max(1, Math.min(10, a + Math.round(r() * 2 - 1))); max = Math.max(max, c); wind += `, backing ${DIRS[(d + 7 - Math.floor(r() * 2)) % 8]} ${force(c)} for a time` }
    else if (m < 0.64) wind += `, becoming variable ${Math.min(3, a)} later`
    else if (m < 0.72) { const c = Math.min(10, b + 2); max = Math.max(max, c); wind += `, increasing ${force(c)} ${pick(places)}` }
    else if (m < 0.77) wind += `, becoming cyclonic ${force(b)} for a time near the washing machine`
    if (max >= 8) warned.push(...g)

    const seaIdx = (n: number) => (n <= 2 ? 0 : n <= 3 ? 1 : n <= 4 ? 2 : n <= 5 ? 3 : n <= 6 ? 4 : n <= 7 ? 5 : 6)
    const SEA = ['smooth', 'smooth or slight', 'slight', 'slight or moderate', 'moderate', 'moderate or rough', 'rough']
    let sea = cap(SEA[seaIdx(b)])
    if (seaIdx(b) < 6 && r() < 0.55) sea += `, ${SEA[Math.min(6, seaIdx(b) + 2 + Math.floor(r() * 2))]} ${pick([...p.seas, ...GENERIC.seas.slice(0, r() < 0.2 ? 1 : 0)])}`

    const w1 = pick(weatherBank)
    let w2 = pick(weatherBank)
    if (w2 === w1) w2 = 'fair'
    const wp = r()
    const weather = w1 === 'fair' ? (r() < 0.5 ? 'Fair' : `Fair, ${w2} later`)
      : wp < 0.3 ? `${cap(w1)}, then ${w2}` : wp < 0.5 ? `${cap(w1)} later` : wp < 0.65 && !/^(a|an) /.test(w1) ? `Occasional ${w1}` : wp < 0.8 ? `${cap(w1)}, then fair` : cap(w1)

    let v = r() < 0.5 ? 0 : r() < 0.7 ? 1 : 2
    if (/steam|fog|mist|smoke|haze|condensation/.test(weather)) v = Math.min(3, v + 1)
    let vis = v > 0 && r() < 0.6 ? `${cap(VIS[v])} or ${VIS[v - 1]}` : cap(VIS[v])
    if (r() < 0.6) vis += `, occasionally ${VIS[Math.min(3, v + 1 + (r() < 0.3 ? 1 : 0))]} ${pick(places)}`

    areaLines.push({ id: 'a' + gi, kind: 'area', label: g.join(', '), rooms: g, text: `${wind}. ${sea}. ${weather}. ${vis}.` })
  })

  lines.push({ id: 'h', kind: 'head', text: `And now the forecast for home waters, issued by the Household Weather Office at ${issued} on ${longDate}.` })
  lines.push({ id: 'w', kind: 'warn', rooms: warned, text: warned.length ? `There are warnings of draughts in ${joinNames(warned)}.` : 'There are no warnings of draughts in force.' })

  const press = 990 + Math.floor(r() * 36)
  const low = r() < 0.6
  const to = Math.max(978, Math.min(1036, press + (low ? 1 : -1) * (4 + Math.floor(r() * 9))))
  const there = r() < 0.5 ? pick(rooms) : pick(SYN_OBJ)
  const syn = `${low ? 'Low' : 'High'}, ${pick(SYN_OBJ)}, ${press}, ${pick(MOVE)} ${pick(DIRS_SHORT)}, expected ${there} ${to} by ${pick(TIMES)}.`
  const syn2 = r() < 0.5 ? ` ${r() < 0.5 ? 'New low' : 'Ridge of high pressure'} expected ${pick(SYN_OBJ)} ${980 + Math.floor(r() * 50)} by ${pick(TIMES)}.` : ''
  lines.push({ id: 's', kind: 'synopsis', label: 'The general synopsis at ' + issued, text: syn + syn2 })
  lines.push({ id: 'x', kind: 'sub', text: 'The area forecasts for the next 24 hours.' })
  lines.push(...areaLines)

  lines.push({ id: 'y', kind: 'sub', text: `Reports from coastal stations at ${issued}.` })
  const pool = [...STATIONS]
  const stations: { name: string; room: string }[] = []
  for (let i = 0; i < 5; i++) {
    const name = pool.splice(Math.floor(r() * pool.length), 1)[0]
    const room = pick(rooms)
    stations.push({ name, room })
    const n = Math.floor(r() * 7)
    const dir = n === 0 ? 'Calm' : `${cap(pick(DIRS_SHORT))} ${n}`
    const feet = r() < 0.15 ? 'less than 1 foot' : `${1 + Math.floor(r() * 14)} feet`
    lines.push({ id: 'st' + i, kind: 'station', label: name, rooms: [room],
      text: `${dir}, ${pick(ST_WX)}, ${feet}, ${995 + Math.floor(r() * 30)}, ${pick(TEND)}.` })
  }
  lines.push({ id: 'z', kind: 'sub', text: 'That completes the forecast for home waters.' })
  return { lines, warned, stations, issued }
}
