// The clerk: word tables and templates that turn a handed-in article into a ledger entry.
// Pure module, no DOM and no three.js, so it can run anywhere.

export const COLS = 6
export const ROWS = 5
export const SLOTS = COLS * ROWS

export type Place = { id: string; label: string }

// Labels are written mid-sentence; capitalise for display.
export const PLACES: Place[] = [
  { id: 'tram11', label: 'tram 11, upper deck' },
  { id: 'tram4', label: 'tram 4, rear platform' },
  { id: 'plat4', label: 'platform 4' },
  { id: 'train742', label: 'the 7.42 to Riverside' },
  { id: 'bus23', label: 'bus 23, back seat' },
  { id: 'bench', label: 'the park bench by the pond' },
  { id: 'waiting', label: 'the waiting room at Central Station' },
  { id: 'ferry', label: 'the ferry to the island' },
  { id: 'escalator', label: 'the ticket hall escalator' },
  { id: 'funicular', label: 'the funicular, halfway up' },
  { id: 'nightbus', label: 'night bus N2' },
  { id: 'unclear', label: 'under a seat, route unclear' },
]

export type Kind =
  | 'umbrella' | 'glove' | 'hat' | 'keys' | 'book' | 'phone' | 'wallet' | 'bag' | 'shoe' | 'scarf'
  | 'glasses' | 'toy' | 'food' | 'animal' | 'abstract' | 'instrument' | 'person' | 'other'

export type StockKind = 'umbrella' | 'glove' | 'hat' | 'keys' | 'book' | 'flask' | 'shoe' | 'scarf'

// Other people's things already on the shelves. Slot = row * COLS + col, row 0 at the top.
export const STOCK: { slot: number; kind: StockKind }[] = [
  { slot: 0, kind: 'hat' }, { slot: 2, kind: 'umbrella' }, { slot: 3, kind: 'book' }, { slot: 5, kind: 'glove' },
  { slot: 7, kind: 'flask' }, { slot: 8, kind: 'scarf' }, { slot: 10, kind: 'keys' }, { slot: 12, kind: 'shoe' },
  { slot: 13, kind: 'umbrella' }, { slot: 15, kind: 'hat' }, { slot: 17, kind: 'book' }, { slot: 19, kind: 'glove' },
  { slot: 21, kind: 'flask' }, { slot: 24, kind: 'umbrella' }, { slot: 26, kind: 'scarf' }, { slot: 29, kind: 'shoe' },
]

export type Entry = {
  ref: string
  serial: number
  item: string
  placeId: string
  place: string
  kind: Kind
  condition: string
  remark: string
  shelf: string
  slot: number // 0..SLOTS-1 a pigeonhole, SLOTS+n the floor pile, -1 not shelved
  received: string // YYYY-MM-DD
  time: string // HH:MM
  hold: string // YYYY-MM-DD
  fee: string
}

const MATCH: [Kind, RegExp][] = [
  ['person', /\b(husband|wife|son|daughter|child|kid|baby|grand(ma|pa|mother|father|child)|mum|mom|dad|father|mother|uncle|aunt|auntie|cousin|brother|sister|friend|boyfriend|girlfriend|partner|colleague|boss|neighbou?r|myself)\b/],
  ['abstract', /\b(dignity|hope|mind|patience|faith|temper|time|way|voice|memory|memories|heart|nerve|sense|marbles|will|train of thought|youth|innocence|appetite|composure|cool|confidence|motivation|place|bearings|plot|religion|sanity|soul|wits|focus|keys? to my heart)\b/],
  ['umbrella', /\b(umbrella|brolly|parasol)s?\b/],
  ['glove', /\b(glove|mitten|mitt|gauntlet)s?\b/],
  ['hat', /\b(hat|cap|beret|bowler|fedora|beanie|bonnet|trilby|helmet|toque)s?\b/],
  ['keys', /\b(key|keys|keyring|key ring)\b/],
  ['book', /\b(book|novel|diary|notebook|paperback|journal|bible|dictionary|atlas|manuscript|homework|newspaper|magazine)s?\b/],
  ['phone', /\b(phone|mobile|smartphone|pager|walkman|radio|headphones|earphones|earbuds?|tablet|laptop)s?\b/],
  ['wallet', /\b(wallet|purse|money|coins?|cash|banknotes?|cheque|ticket|pass|passport)s?\b/],
  ['bag', /\b(bag|backpack|rucksack|suitcase|briefcase|satchel|handbag|holdall|trunk|parcel|box|basket|crate)s?\b/],
  ['shoe', /\b(shoe|boot|slipper|sandal|trainer|sneaker|clog|wellington|welly|loafer|galosh)(e?s)?\b/],
  ['scarf', /\b(scarf|scarves|shawl|tie|cardigan|jumper|sweater|coat|jacket|mac|raincoat|sock|socks|belt|dress|trousers)\b/],
  ['glasses', /\b(glasses|spectacles|specs|sunglasses|monocle|binoculars|contact lens(es)?)\b/],
  ['toy', /\b(toy|teddy|bear|doll|rabbit toy|plush|ball|kite|yo-?yo|robot|puppet|marble|lego|train set|action figure)s?\b/],
  ['food', /\b(sandwich|apple|banana|orange|cake|soup|lunch|pie|biscuits?|cookie|bun|pastry|sausage|cheese|egg|bread|loaf|thermos|flask|pickles?|jam|trifle|pudding|leek|cabbage|potato(es)?|turnip|fish supper)\b/],
  ['instrument', /\b(violin|viola|cello|trumpet|trombone|tuba|guitar|banjo|ukulele|flute|clarinet|oboe|saxophone|harmonica|accordion|drum|tambourine|triangle|bagpipes|recorder|harp)s?\b/],
  ['animal', /\b(cat|kitten|dog|puppy|parrot|budgie|tortoise|turtle|hamster|goldfish|fish|rabbit|ferret|snail|frog|lizard|pigeon|duck|goose|hen|chicken|mouse|rat|snake|bird)s?\b/],
]

export function classify(item: string): Kind {
  const t = item.toLowerCase()
  for (const [k, re] of MATCH) if (re.test(t)) return k
  return 'other'
}

// Tidy what the reader typed: drop leading articles and possessives, trim, lower the first letter.
export function tidy(raw: string): string {
  let t = raw.replace(/\s+/g, ' ').trim().slice(0, 48)
  t = t.replace(/^(a|an|the|my|our|his|her|their|your|one|some)\s+/i, '')
  t = t.replace(/[.!?]+$/, '')
  if (t.length > 1 && t[1] !== t[1].toUpperCase()) t = t[0].toLowerCase() + t.slice(1)
  return t
}

export function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s
}

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

function rng(seed: number) {
  let a = seed || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const CONDITION: Record<Kind, string[]> = {
  umbrella: ['Furled. Has seen weather.', 'One spoke bent. An old injury.', 'Bone dry, which suggests it was never opened.', 'Damp. Left to drip on form LP-2.'],
  glove: ['Left hand only.', 'Right hand only. All five fingers present.', 'Worn at the thumb. Otherwise sound.', 'Still slightly warm on arrival.'],
  hat: ['Brim in fair order. Band a little tired.', 'Dented on one side. Pushed back out by the clerk.', 'Good condition. Smells of hair oil.'],
  keys: ['Ring intact. Keys accounted for.', 'Seven keys, one of which opens nothing we own.', 'Jingles. Kept in a drawer so it stops.'],
  book: ['Spine cracked. Some underlining in pencil.', 'Corner of page 40 turned down.', 'Fair copy. Slight tea ring on the cover.'],
  phone: ['Screen intact. Buzzes now and then.', 'Battery low and getting lower.', 'Working, as far as the clerk can tell.'],
  wallet: ['Contents counted and sealed in envelope 4.', 'Contents sealed. Count witnessed by two clerks.', 'Leather worn soft. Contents sealed.'],
  bag: ['Not opened.', 'Closed. Heavier than it looks.', 'Handle repaired at some point with string.'],
  shoe: ['Left foot. Worn at the heel.', 'Right foot. Lace knotted twice.', 'Polished recently, which makes it sadder.'],
  scarf: ['Knitted. Unravelling slightly at one end.', 'Folded in thirds per regulations.', 'Long. Very long.'],
  glasses: ['Lenses smudged. Arms folded.', 'One arm loose. Wrapped in a handkerchief.', 'Strong prescription. The clerk tried them on and regrets it.'],
  toy: ['Well loved. One ear more loved than the other.', 'Missing a button eye. Still looking.', 'Clean, apart from some jam.'],
  food: ['Wrapped. Still, for the moment, edible.', 'Partly eaten. Logged at current weight.', 'Fresh, as of this entry.'],
  animal: ['Alert. Has opinions.', 'Calm. Has been given water.', 'Healthy. Unimpressed with the office.'],
  abstract: ['Not visible. Logged on trust.', 'Cannot be weighed. Entered as nil grams.', 'Condition unknown. Box appears empty.'],
  instrument: ['Case closed. In tune, probably.', 'Case scuffed. Contents not tested.', 'One string loose. Not our department.'],
  person: ['Calm. Has had a biscuit.', 'In good spirits. Has read the notices twice.', 'Slightly cross. Has had a biscuit.'],
  other: ['Fair condition.', 'Good condition, considering.', 'Condition as found. Slightly dusty.', 'Intact. Odd, but intact.', 'Unremarkable, in the clerk\'s opinion.'],
}

const REMARK: Record<Kind, string[]> = {
  umbrella: [
    'Umbrellas are most of the business at this window. Nobody knows why people let go of them, but they do.',
    'Shelved with the other umbrellas. They will not talk to it at first.',
    'Will be issued to the clerk if it rains before the owner calls.',
    'Fourth umbrella from {place} this week. The clerk has stopped being surprised and started keeping a tally.',
  ],
  glove: [
    'We hold several hundred single gloves. None of them match. This one does not match either.',
    'The other glove has not been handed in, and may never be.',
    'Placed in the glove drawer, which is full, so placed on top of the glove drawer.',
  ],
  hat: [
    'Tried on by nobody. Office policy.',
    'Shelved brim to the front, as per regulations.',
    'A hat this good is usually missed by teatime. We will see.',
  ],
  keys: [
    'Keys to something. The clerk tried them in the stationery cupboard and they are not to that.',
    'The number of keys will be asked of whoever claims them, as a test.',
    'Somewhere a door is not being opened because of this.',
  ],
  book: [
    'Bookmark found at page 112. The clerk has not read on and would like that recorded.',
    'Probably due back at a library. That is between the owner and the library.',
    'The ending has not been looked at. The clerk is a professional.',
  ],
  phone: [
    'It has rung four times. The clerk did not answer, not being the owner.',
    'We do not charge things. We are a lost property office.',
    'A message came in saying "where are you". The clerk did not reply.',
  ],
  wallet: [
    'Contents counted by two clerks, in silence, and sealed.',
    'A photograph inside of a dog. The dog looks well.',
    'Finder asked about a reward. There is a form for that. It is long.',
  ],
  bag: [
    'Not opened, as a courtesy. The clerk would like credit for this.',
    'Placed on a low shelf for safety. It was heavier than the clerk had hoped.',
    'Ticking was checked for. None was heard.',
  ],
  shoe: [
    'One shoe only. How someone gets home with one shoe is not our business, but we wonder.',
    'The other shoe was not found. The clerk is waiting for it to drop.',
    'Laced. Which raises questions.',
  ],
  scarf: [
    'Measured with the office ruler three times, to be sure.',
    'Knitted by someone who meant it. Kept somewhere warm.',
    'Clerk would like it noted that it is cold in here and the scarf is staying on the shelf.',
  ],
  glasses: [
    'The owner may have trouble finding this office. We will listen out for them.',
    'Owner will be asked to read the claim form aloud, if they can.',
  ],
  toy: [
    'Given a pigeonhole facing the window so it can see out.',
    'Logged as a passenger in error, then corrected.',
    'Someone small is missing this a great deal. Priority shelf.',
  ],
  food: [
    'Perishable. Held for the regulation 24 hours, after which the clerk will have to make a decision.',
    'Not eaten. The clerk wants that on the record.',
    'Entered under Provisions. The night clerk has been told.',
  ],
  animal: [
    'Not property in the usual sense, but it was handed in, so here we are.',
    'The night clerk has given it a name. The night clerk has been asked not to do that.',
    'Fed, watered and logged. Has settled in better than the last clerk did.',
  ],
  abstract: [
    'Intangible. Filed under Sundries, which is where we put things we cannot pick up.',
    'People come in looking for this most days. Few find it here, but we keep the box.',
    'Box looks empty. The clerk has been told this is normal for the category.',
    'Not usually handed in from {place}, but anything is possible there.',
  ],
  instrument: [
    'Not to be played in the office. This has been tried.',
    'Owner may be asked to play a few bars as proof of ownership.',
  ],
  person: [
    'Persons are not property. They have been given a cup of tea and a chair in the waiting room until collected.',
    'Signed in as a visitor, not an article. Seemed relieved.',
  ],
  other: [],
}

const GENERIC = [
  'Logged without comment.',
  'Handed in by a member of the public who would not give a name and walked off quickly.',
  'The finder asked whether there is a reward. There is not.',
  'Placed on the shelf with the others. It seemed happier there.',
  'The clerk has looked at it for some time and has nothing further to add.',
  'Owner may claim between 9 and 4, except Wednesdays, when the clerk is at the dentist.',
  'Not the strangest thing handed in today. That was earlier.',
  'Entered in ink. This cannot now be undone.',
  'If unclaimed after 90 days it goes to auction, where it will fetch very little.',
  'The finder described it as "just sitting there". Noted.',
  'The clerk had one like it once. The clerk did not get it back.',
  'Second copy of this entry sent to Head Office, who will file it.',
  'Smells faintly of {place}.',
  'Rule 14(b) applies. Nobody here knows what Rule 14(b) says.',
  '{Place}. That is where these things usually turn up.',
  'The conductor says it rode the route all week and seemed to know the stops.',
  'A gentleman came in an hour later describing something similar. It was not this.',
  'Form LP-3 completed in triplicate. The third copy is pink and goes nowhere.',
  'Tag tied with the regulation knot.',
  'No name inside. There never is.',
  'The clerk\'s tea went cold while logging this. Noted for the record.',
  'Not to be lent out while in our care. There was an incident in 1951.',
  'Shelved. Dusted. Shelved again, slightly to the left.',
  'Handled with gloves, from the glove drawer, which do not match.',
]

const FEES = ['10 cents', '10 cents', '15 cents', '25 cents', '5 cents (reduced, small article)']

function pick<T>(r: () => number, xs: T[]): T {
  return xs[Math.floor(r() * xs.length) % xs.length]
}

function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function shelfName(slot: number): string {
  if (slot < 0) return 'Waiting room, chair 2'
  if (slot >= SLOTS) return `Floor, by the radiator, pile ${Math.floor((slot - SLOTS) / 4) + 1}`
  const col = 'ABCDEF'[slot % COLS]
  const row = Math.floor(slot / COLS) + 1
  return `Pigeonhole ${col}${row}`
}

/** Next free shelf position, given the slots readers already use. */
export function nextSlot(used: number[], r: () => number): number {
  const taken = new Set([...STOCK.map((s) => s.slot), ...used])
  const free: number[] = []
  for (let i = 0; i < SLOTS; i++) if (!taken.has(i)) free.push(i)
  if (free.length) return free[Math.floor(r() * free.length) % free.length]
  let n = SLOTS
  while (taken.has(n)) n++
  return n
}

/** Log one article. `serial` is the reader's running count; `now` is passed in so this stays pure. */
export function logArticle(raw: string, placeId: string, serial: number, used: number[], now: Date): Entry {
  const item = tidy(raw) || 'unidentified article'
  const place = PLACES.find((p) => p.id === placeId) ?? PLACES[0]
  const kind = classify(item)
  const r = rng(hash(`${item}|${place.id}|${serial}|${now.getTime()}`))
  const fill = (s: string) => s.replaceAll('{Place}', cap(place.label)).replaceAll('{place}', place.label).replaceAll('{item}', item)

  const own = REMARK[kind]
  const remark = fill(own.length && r() < 0.7 ? pick(r, own) : pick(r, GENERIC))
  const condition = pick(r, CONDITION[kind])
  const slot = kind === 'person' ? -1 : nextSlot(used, r)
  let shelf = shelfName(slot)
  if (kind === 'abstract' && slot >= 0) shelf += ' (intangibles)'
  if (kind === 'animal' && slot >= 0) shelf += ', with air holes'

  const yy = String(now.getFullYear()).slice(2)
  const num = 4000 + serial * 17 + Math.floor(r() * 13)
  const hold = new Date(now.getTime() + 90 * 864e5)
  const p = (n: number) => String(n).padStart(2, '0')

  return {
    ref: `LP ${yy}/${String(num).padStart(5, '0')}`,
    serial,
    item,
    placeId: place.id,
    place: place.label,
    kind,
    condition,
    remark,
    shelf,
    slot,
    received: ymd(now),
    time: `${p(now.getHours())}:${p(now.getMinutes())}`,
    hold: kind === 'food' ? ymd(new Date(now.getTime() + 864e5)) : ymd(hold),
    fee: kind === 'person' ? 'None' : kind === 'abstract' ? 'Waived' : pick(r, FEES),
  }
}

export const SAMPLES = [
  'one brown leather glove', 'a black umbrella with a duck handle', 'a bowler hat', 'a set of keys on a red ring',
  'a library copy of Moby Dick', 'my dignity', 'a tortoise called Gerald', 'half a cheese sandwich', 'a trombone',
  'a single tartan slipper', 'reading glasses', 'a teddy bear with one ear', 'a jar of pickled onions',
  'my train of thought', 'a briefcase full of crosswords', 'a scarf, very long', 'a wedding cake (top tier)',
  'a cabbage', 'a small brass bell', 'my husband',
]
