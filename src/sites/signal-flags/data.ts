// Single-flag meanings follow the International Code of Signals (1969 edition),
// as published by the US NGA in Pub 102. Designs follow the same book.

export type FlagKind = 'letter' | 'numeral' | 'answer' | 'sub'

export interface Signal {
  id: string // 'A'..'Z', '0'..'9', 'ANS', 'S1'..'S3'
  kind: FlagKind
  name: string // phonetic word or proper name
  meaning: string
  note?: string
  design: string // plain description of the design, used as alt text
}

export const LETTERS: Signal[] = [
  { id: 'A', kind: 'letter', name: 'Alfa', meaning: 'I have a diver down; keep well clear at slow speed.', design: 'Swallowtail, white at the hoist, blue at the fly' },
  { id: 'B', kind: 'letter', name: 'Bravo', meaning: 'I am taking in, or discharging, or carrying dangerous goods.', design: 'Red swallowtail' },
  { id: 'C', kind: 'letter', name: 'Charlie', meaning: 'Yes (affirmative, or "the significance of the previous group should be read in the affirmative").', design: 'Five horizontal stripes: blue, white, red, white, blue' },
  { id: 'D', kind: 'letter', name: 'Delta', meaning: 'Keep clear of me; I am maneuvering with difficulty.', design: 'Yellow, blue, yellow horizontal bands, the blue band twice as deep' },
  { id: 'E', kind: 'letter', name: 'Echo', meaning: 'I am altering my course to starboard.', design: 'Blue over red' },
  { id: 'F', kind: 'letter', name: 'Foxtrot', meaning: 'I am disabled; communicate with me.', design: 'White with a red diamond touching the edges' },
  { id: 'G', kind: 'letter', name: 'Golf', meaning: 'I require a pilot.', note: 'Made by fishing vessels working close together on the fishing grounds: "I am hauling nets."', design: 'Six vertical stripes, yellow and blue, yellow at the hoist' },
  { id: 'H', kind: 'letter', name: 'Hotel', meaning: 'I have a pilot on board.', design: 'White at the hoist, red at the fly' },
  { id: 'I', kind: 'letter', name: 'India', meaning: 'I am altering my course to port.', design: 'Yellow with a black disc' },
  { id: 'J', kind: 'letter', name: 'Juliett', meaning: 'I am on fire and have dangerous cargo on board: keep well clear of me, or I am leaking dangerous cargo.', design: 'Blue, white, blue horizontal bands' },
  { id: 'K', kind: 'letter', name: 'Kilo', meaning: 'I wish to communicate with you.', design: 'Yellow at the hoist, blue at the fly' },
  { id: 'L', kind: 'letter', name: 'Lima', meaning: 'You should stop your vessel instantly.', design: 'Quartered yellow and black, yellow in the upper hoist' },
  { id: 'M', kind: 'letter', name: 'Mike', meaning: 'My vessel is stopped and making no way through the water.', design: 'Blue with a white diagonal cross' },
  { id: 'N', kind: 'letter', name: 'November', meaning: 'No (negative, or "the significance of the previous group should be read in the negative").', note: 'Given only visually or by sound. By voice or radio the signal is "NO".', design: 'Blue and white chequers, four by four' },
  { id: 'O', kind: 'letter', name: 'Oscar', meaning: 'Man overboard.', design: 'Divided diagonally, red in the upper fly, yellow in the lower hoist' },
  { id: 'P', kind: 'letter', name: 'Papa', meaning: 'In harbour: all persons should report on board as the vessel is about to proceed to sea.', note: 'At sea, fishing vessels may use it to mean: "My nets have come fast upon an obstruction."', design: 'Blue with a white square in the centre' },
  { id: 'Q', kind: 'letter', name: 'Quebec', meaning: 'My vessel is "healthy" and I request free pratique.', design: 'Plain yellow' },
  { id: 'R', kind: 'letter', name: 'Romeo', meaning: 'No meaning as a single flag in the 1969 code.', design: 'Red with a yellow upright cross' },
  { id: 'S', kind: 'letter', name: 'Sierra', meaning: 'I am operating astern propulsion.', design: 'White with a blue square in the centre' },
  { id: 'T', kind: 'letter', name: 'Tango', meaning: 'Keep clear of me; I am engaged in pair trawling.', design: 'Red, white, blue vertical bands, red at the hoist' },
  { id: 'U', kind: 'letter', name: 'Uniform', meaning: 'You are running into danger.', design: 'Quartered red and white, red in the upper hoist' },
  { id: 'V', kind: 'letter', name: 'Victor', meaning: 'I require assistance.', design: 'White with a red diagonal cross' },
  { id: 'W', kind: 'letter', name: 'Whiskey', meaning: 'I require medical assistance.', design: 'Blue border, white square, red centre' },
  { id: 'X', kind: 'letter', name: 'X-ray', meaning: 'Stop carrying out your intentions and watch for my signals.', design: 'White with a blue upright cross' },
  { id: 'Y', kind: 'letter', name: 'Yankee', meaning: 'I am dragging my anchor.', design: 'Diagonal yellow and red stripes' },
  { id: 'Z', kind: 'letter', name: 'Zulu', meaning: 'I require a tug.', note: 'Made by fishing vessels working close together on the fishing grounds: "I am shooting nets."', design: 'Four triangles: yellow top, blue fly, red bottom, black hoist' },
]

// Code words for figures, from the ICS phonetic table.
export const NUMERALS: Signal[] = [
  { id: '1', kind: 'numeral', name: 'Unaone', meaning: 'Numeral 1', design: 'White pennant with a red disc' },
  { id: '2', kind: 'numeral', name: 'Bissotwo', meaning: 'Numeral 2', design: 'Blue pennant with a white disc' },
  { id: '3', kind: 'numeral', name: 'Terrathree', meaning: 'Numeral 3', design: 'Red, white, blue vertical bands' },
  { id: '4', kind: 'numeral', name: 'Kartefour', meaning: 'Numeral 4', design: 'Red pennant with a white upright cross' },
  { id: '5', kind: 'numeral', name: 'Pantafive', meaning: 'Numeral 5', design: 'Yellow at the hoist, blue at the fly' },
  { id: '6', kind: 'numeral', name: 'Soxisix', meaning: 'Numeral 6', design: 'Black over white' },
  { id: '7', kind: 'numeral', name: 'Setteseven', meaning: 'Numeral 7', design: 'Yellow over red' },
  { id: '8', kind: 'numeral', name: 'Oktoeight', meaning: 'Numeral 8', design: 'White pennant with a red upright cross' },
  { id: '9', kind: 'numeral', name: 'Novenine', meaning: 'Numeral 9', design: 'Quartered white, black, red and yellow' },
  { id: '0', kind: 'numeral', name: 'Nadazero', meaning: 'Numeral 0', design: 'Yellow, red, yellow vertical bands' },
]

export const ANSWER: Signal = {
  id: 'ANS', kind: 'answer', name: 'Answering pennant',
  meaning: 'Hoisted by the receiving ship to answer a signal: at the dip while it reads the hoist, close up once it is understood.',
  note: 'Also flown as the code pennant to show a signal is from the International Code, and between numeral pennants as a decimal point.',
  design: 'Pennant of red and white vertical stripes',
}

export const SUBS: Signal[] = [
  { id: 'S1', kind: 'sub', name: 'First substitute', meaning: 'Repeats the first flag of the class just above it.', design: 'Yellow triangle with a blue border' },
  { id: 'S2', kind: 'sub', name: 'Second substitute', meaning: 'Repeats the second flag of the class just above it.', design: 'Triangle, blue at the hoist, white at the fly' },
  { id: 'S3', kind: 'sub', name: 'Third substitute', meaning: 'Repeats the third flag of the class just above it.', design: 'White triangle with a black horizontal band' },
]

export const ALL: Signal[] = [...LETTERS, ...NUMERALS, ANSWER, ...SUBS]
export const byId = (id: string): Signal => ALL.find((s) => s.id === id) ?? LETTERS[0]

// Drawing sizes in flag units: square letter flags, tapered pennants, triangular substitutes.
export function flagSize(id: string): [number, number] {
  const k = byId(id).kind
  if (k === 'letter') return [60, 60]
  if (k === 'sub') return [90, 57]
  return [90, 50]
}

// ---- Hoist builder ----------------------------------------------------------

export interface HoistItem {
  flag: string // signal id actually flown
  stands: string // character it stands for
  repeats?: number // 1..3 when a substitute is used
  extra?: boolean // a repeat no substitute can cover: needs a second flag of this kind
}

const classOf = (c: string): 'L' | 'N' => (/[A-Z]/.test(c) ? 'L' : 'N')

// Builds one group (one hoist) following the ICS substitute rule: a substitute
// repeats the 1st, 2nd or 3rd flag (counted from the top) of the class of flags
// immediately above it, and each substitute is used at most once per group.
export function buildGroup(text: string): HoistItem[] {
  const out: HoistItem[] = []
  const used = new Set<number>()
  // The current run of same-class flags, top first. The answering pennant used
  // as a decimal point sits between numerals and does not break the run.
  let run: string[] = []
  for (const c of text) {
    if (c === '.') { out.push({ flag: 'ANS', stands: '.' }); continue }
    if (run.length && classOf(run[0]) !== classOf(c)) run = []
    const k = run.indexOf(c)
    run.push(c)
    if (k === -1) { out.push({ flag: c, stands: c }); continue }
    if (k < 3 && !used.has(k + 1)) {
      used.add(k + 1)
      out.push({ flag: `S${k + 1}`, stands: c, repeats: k + 1 })
    } else {
      out.push({ flag: c, stands: c, extra: true })
    }
  }
  return out
}

export function cleanInput(raw: string): string[] {
  return raw.toUpperCase().replace(/[^A-Z0-9. ]/g, '').split(/\s+/).filter(Boolean)
}
