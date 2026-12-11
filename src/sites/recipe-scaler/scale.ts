// Parsing, scaling and formatting of ingredient lines. No DOM here.
import { CUP, EGG_G, TBSP, TSP, findWeight, type Weight } from './weights.ts'

export type Unit =
  | 'tsp' | 'tbsp' | 'cup' | 'floz' | 'pint' | 'quart' | 'ml' | 'l'
  | 'g' | 'kg' | 'oz' | 'lb'
  | 'pinch' | 'dash' | 'clove' | 'stick' | 'egg' | ''

type Dim = 'vol' | 'mass' | 'count'

const ML: Partial<Record<Unit, number>> = { tsp: TSP, tbsp: TBSP, cup: CUP, floz: 29.5735, pint: 473.176, quart: 946.353, ml: 1, l: 1000 }
const G: Partial<Record<Unit, number>> = { g: 1, kg: 1000, oz: 28.3495, lb: 453.592 }
const STICK_ML = CUP / 2

export const dimOf = (u: Unit): Dim => (ML[u] ? 'vol' : G[u] ? 'mass' : 'count')

export type Line =
  | { kind: 'blank'; raw: string }
  | { kind: 'heading'; raw: string }
  | { kind: 'text'; raw: string }
  | Item

export type Item = { kind: 'item'; raw: string; lo: number; hi?: number; unit: Unit; word: string; mod: string; name: string; weight?: Weight; alt?: Item }

// ---------- numbers ----------
const VULGAR: Record<string, number> = { '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8, '⅕': 1 / 5, '⅖': 2 / 5, '⅗': 3 / 5, '⅘': 4 / 5, '⅙': 1 / 6, '⅚': 5 / 6 }
const V = '½¼¾⅓⅔⅛⅜⅝⅞⅕⅖⅗⅘⅙⅚'
const NUM = `(?:\\d+\\s+\\d+\\s*[/⁄]\\s*\\d+|\\d+\\s*[${V}]|\\d+\\s*[/⁄]\\s*\\d+|\\d*\\.\\d+|\\d+|[${V}])`
const LEAD = new RegExp(`^(${NUM})(?:\\s*(?:-|–|to)\\s*(${NUM}))?`)

export function readNumber(s: string): number {
  const t = s.trim().replace(/⁄/g, '/')
  let m = t.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/)
  if (m) return +m[1] + +m[2] / +m[3]
  m = t.match(new RegExp(`^(\\d+)\\s*([${V}])$`))
  if (m) return +m[1] + VULGAR[m[2]]
  m = t.match(/^(\d+)\s*\/\s*(\d+)$/)
  if (m) return +m[2] ? +m[1] / +m[2] : NaN
  if (VULGAR[t] !== undefined) return VULGAR[t]
  return /^(\d+|\d*\.\d+)$/.test(t) ? parseFloat(t) : NaN
}

// ---------- units ----------
const UNITS: [RegExp, Unit][] = [
  [/^(teaspoons?|tsps?\.?)(?=[\s.,]|$)/i, 'tsp'],
  [/^(tablespoons?|tbsps?\.?|tbs\.?|tbl\.?)(?=[\s.,]|$)/i, 'tbsp'],
  [/^(t)(?=[\s.,]|$)/, 'tsp'],
  [/^(T)(?=[\s.,]|$)/, 'tbsp'],
  [/^(fluid ounces?|fl\.?\s?oz\.?)(?=[\s.,]|$)/i, 'floz'],
  [/^(cups?|c\.?)(?=[\s.,]|$)/i, 'cup'],
  [/^(pints?|pts?\.?)(?=[\s.,]|$)/i, 'pint'],
  [/^(quarts?|qts?\.?)(?=[\s.,]|$)/i, 'quart'],
  [/^(millilit(?:er|re)s?|ml\.?)(?=[\s.,]|$)/i, 'ml'],
  [/^(lit(?:er|re)s?|l\.?)(?=[\s.,]|$)/i, 'l'],
  [/^(kilograms?|kilos?|kgs?\.?)(?=[\s.,]|$)/i, 'kg'],
  [/^(grams?|grammes?|gr?\.?)(?=[\s.,]|$)/i, 'g'],
  [/^(ounces?|oz\.?)(?=[\s.,]|$)/i, 'oz'],
  [/^(pounds?|lbs?\.?)(?=[\s.,]|$)/i, 'lb'],
  [/^(pinch(?:es)?)(?=[\s.,]|$)/i, 'pinch'],
  [/^(dash(?:es)?)(?=[\s.,]|$)/i, 'dash'],
  [/^(cloves?)(?=[\s.,]|$)/i, 'clove'],
  [/^(sticks?)(?=[\s.,]|$)/i, 'stick'],
  [/^((?:extra[- ]large|large|medium|small|jumbo)\s+eggs?|eggs?)(?=[\s.,]|$)(?!\s+(?:yolks?|whites?))/i, 'egg'],
]
const MOD = /^(heaping|heaped|scant|level|rounded|generous|good|full)\s+/i

function matchUnit(rest: string): { unit: Unit; word: string; after: string; mod: string } | null {
  let mod = ''
  let r = rest
  const mm = r.match(MOD)
  if (mm) { mod = mm[1]; r = r.slice(mm[0].length) }
  for (const [re, unit] of UNITS) {
    const m = r.match(re)
    if (!m) continue
    let after = r.slice(m[0].length).replace(/^\.\s*/, ' ')
    if (unit === 'stick' && !/butter|margarine/i.test(after)) return null
    if (unit !== 'egg') after = after.replace(/^\s*of\b/i, '')
    return { unit, word: m[1], after: after.replace(/^\s+/, ''), mod }
  }
  return null
}

// ---------- parsing ----------
export function parseLine(raw: string): Line {
  const s = raw.trim().replace(/^([-*•·]|\d+\.)\s+(?=\S)/, '')
  if (!s) return { kind: 'blank', raw }
  const lead = s.match(LEAD)
  if (lead) {
    const lo = readNumber(lead[1])
    const hi = lead[2] ? readNumber(lead[2]) : undefined
    if (!isFinite(lo) || lo <= 0 || (hi !== undefined && !isFinite(hi))) return { kind: 'text', raw }
    const rest = s.slice(lead[0].length).replace(/^\s*x\s+/i, ' ').trim()
    const u = matchUnit(rest)
    if (u) return item(raw, lo, hi, u.unit, u.word, u.mod, u.after)
    if (!rest) return { kind: 'text', raw }
    return item(raw, lo, hi, '', '', '', rest)
  }
  const article = s.match(/^(a|an|one)\s+/i)
  if (article) {
    const u = matchUnit(s.slice(article[0].length))
    if (u) return item(raw, 1, undefined, u.unit, u.word, u.mod, u.after)
  }
  if (/:\s*$/.test(s) || (/^[^a-z\d]+$/.test(s) && /[A-Z]{3}/.test(s))) return { kind: 'heading', raw }
  return { kind: 'text', raw }
}

function item(raw: string, lo: number, hi: number | undefined, unit: Unit, word: string, mod: string, name: string): Line {
  // "1 cup (2 sticks) butter": the bracket is the same amount in other units, so it scales with the line.
  let alt: Item | undefined
  const br = name.match(/^\(([^)]+)\)\s*/)
  if (br && dimOf(unit) !== 'count') {
    const inner = parseLine(br[1] + ' ' + name.slice(br[0].length))
    if (inner.kind === 'item' && inner.unit) { alt = inner; name = name.slice(br[0].length) }
  }
  const look = unit === 'egg' ? 'egg' : unit === 'stick' ? 'butter' : name
  const weight = unit === 'egg' ? undefined : findWeight(look)
  return { kind: 'item', raw, lo, hi, unit, word, mod, name, weight, alt }
}

export const parse = (text: string) => text.split(/\r?\n/).map(parseLine)

// ---------- conversions ----------
/** Grams for an amount, when the chart lets us know it. */
export function gramsOf(q: number, unit: Unit, weight?: Weight): number | undefined {
  if (G[unit]) return q * G[unit]!
  if (unit === 'egg') return q * EGG_G
  const ml = unit === 'stick' ? q * STICK_ML : ML[unit] ? q * ML[unit]! : undefined
  if (ml !== undefined && weight) return (ml * weight.g) / weight.ml
  return undefined
}
export function mlOf(q: number, unit: Unit, weight?: Weight): number | undefined {
  if (ML[unit]) return q * ML[unit]!
  if (unit === 'stick') return q * STICK_ML
  if (G[unit] && weight) return (q * G[unit]! * weight.ml) / weight.g
  return undefined
}

/** Ratio "have / line amount", or undefined when the two units cannot be compared. */
export function anchorFactor(line: Item, have: number, haveUnit: Unit): number | undefined {
  if (!(have > 0)) return undefined
  if (haveUnit === line.unit) return have / line.lo
  const a = gramsOf(line.lo, line.unit, line.weight), b = gramsOf(have, haveUnit, line.weight)
  if (a && b) return b / a
  const c = mlOf(line.lo, line.unit, line.weight), d = mlOf(have, haveUnit, line.weight)
  if (c && d) return d / c
  return undefined
}

export function anchorUnits(line: Item): Unit[] {
  const all: Unit[] = ['g', 'kg', 'oz', 'lb', 'ml', 'l', 'cup', 'tbsp', 'tsp']
  if (dimOf(line.unit) === 'count' && line.unit !== 'egg' && line.unit !== 'stick') return [line.unit]
  const ok = all.filter((u) => anchorFactor(line, 1, u) !== undefined)
  return ok.includes(line.unit) ? ok : [line.unit, ...ok]
}

// ---------- formatting ----------
const near = (x: number, step: number) => Math.round(x / step) * step

/** 1.375 with step 1/8 -> "1 3/8". */
export function frac(x: number, denom = 8): string {
  const n = Math.round(x * denom)
  if (n === 0) return '0'
  const whole = Math.floor(n / denom)
  let num = n % denom, den = denom
  while (num && num % 2 === 0 && den % 2 === 0) { num /= 2; den /= 2 }
  if (!num) return String(whole)
  return whole ? `${whole} ${num}/${den}` : `${num}/${den}`
}
const thirds = (x: number) => {
  const n = Math.round(x * 3), w = Math.floor(n / 3), r = n % 3
  return r ? (w ? `${w} ${r}/3` : `${r}/3`) : String(w)
}
const plural = (q: number, one: string, many: string) => (q > 1 ? many : one)

function spoons(ml: number): string {
  const t = near(ml / TSP, 1 / 8)
  if (t === 0) return 'pinch'
  if (t < 3) return `${frac(t)} tsp`
  const tb = Math.floor(t / 3 + 1e-9), rem = t - tb * 3
  if (rem === 0) return `${tb} tbsp`
  if (Math.abs(rem - 1.5) < 1e-9) return `${frac(tb + 0.5, 2)} tbsp`
  return `${tb} tbsp + ${frac(rem)} tsp`
}

/** US volume: spoons below 1/4 cup, then quarter or third cups with a tablespoon remainder. */
export function usVolume(ml: number): string {
  const c = ml / CUP
  if (ml < CUP / 4 - TBSP / 2) return spoons(ml)
  const th = Math.round(c * 3)
  if (th % 3 !== 0 && Math.abs(c * 3 - th) < 0.04) return `${thirds(c)} ${plural(th / 3, 'cup', 'cups')}`
  const q = near(c, 1 / 4)
  if (Math.abs(c - q) * CUP < TBSP / 2) return `${frac(q, 4)} ${plural(q, 'cup', 'cups')}`
  const base = Math.floor(c * 4 + 1e-9) / 4
  let tb = near(((c - base) * CUP) / TBSP, 1 / 2)
  let cups = base
  if (tb >= 4) { cups += 0.25; tb = 0 }
  const cs = `${frac(cups, 4)} ${plural(cups, 'cup', 'cups')}`
  return tb ? `${cs} + ${frac(tb, 2)} tbsp` : cs
}

export function grams(g: number): string {
  if (g >= 2000) return `${(near(g, 10) / 1000).toFixed(2).replace(/0$/, '').replace(/\.0$/, '')} kg`
  if (g >= 100) return `${near(g, 5)} g`
  if (g >= 5) return `${Math.round(g)} g`
  const h = near(g, 0.5)
  return `${h === 0 ? 0.5 : h} g`
}
function millilitres(ml: number): string {
  if (ml < 15 - 0.5) return spoons(ml)
  if (ml >= 1000) return `${(near(ml, 50) / 1000).toFixed(2).replace(/0$/, '').replace(/\.0$/, '')} l`
  return `${ml < 100 ? near(ml, 5) : near(ml, 10)} ml`
}
function ounces(g: number): string {
  const oz = g / G.oz!
  if (oz >= 16) {
    const lb = Math.floor(oz / 16 + 1e-9), r = near(oz - lb * 16, 1 / 2)
    if (r >= 16) return `${lb + 1} lb`
    return r ? `${lb} lb ${frac(r, 2)} oz` : `${lb} lb`
  }
  const q = near(oz, 1 / 4)
  return `${q === 0 ? '1/8' : frac(q, 4)} oz`
}

export type Mode = 'original' | 'metric' | 'us'

function amount(q: number, l: Item, mode: Mode): string {
  const u = l.unit, w = l.weight
  const d = dimOf(u)
  if (d === 'vol') {
    const ml = q * ML[u]!
    if (mode === 'metric') return w ? grams((ml * w.g) / w.ml) : millilitres(ml)
    if (mode === 'us') return usVolume(ml)
    if (u === 'ml' || u === 'l') return u === 'l' && ml >= 1000 ? `${frac(q, 4).replace(/^(\d+) (\d)/, '$1 $2')} l` : millilitres(ml)
    if (u === 'floz') return `${frac(q, 4)} fl oz`
    if (u === 'pint' || u === 'quart') return `${frac(q, 4)} ${u === 'pint' ? plural(q, 'pint', 'pints') : plural(q, 'quart', 'quarts')}`
    return usVolume(ml)
  }
  if (d === 'mass') {
    const g = q * G[u]!
    if (mode === 'metric') return grams(g)
    if (mode === 'us') return w ? usVolume((g * w.ml) / w.g) : ounces(g)
    if (u === 'g') return grams(g)
    if (u === 'kg') return g >= 1000 ? `${near(q, 0.05).toFixed(2).replace(/0$/, '').replace(/\.0$/, '')} kg` : grams(g)
    if (u === 'oz') return ounces(g)
    return q >= 0.5 ? `${frac(q, 8)} lb` : ounces(g)
  }
  if (u === 'stick') {
    if (mode === 'metric') return grams(gramsOf(q, u, w) ?? q * 113)
    const s = near(q, 1 / 4)
    if (s >= 0.5) return `${frac(s, 4)} ${plural(s, 'stick', 'sticks')}`
    return usVolume(q * STICK_ML)
  }
  const n = near(q, 1 / 4) || 1 / 4
  const fn = u === 'egg' ? frac(near(q, 1 / 2) || 1 / 2, 2) : frac(n, 4)
  const word = l.word
  if (u === 'egg') {
    const base = word.replace(/s$/i, '')
    return `${fn} ${near(q, 1 / 2) > 1 ? base + 's' : base}`
  }
  if (u === 'pinch') return `${fn} ${plural(n, 'pinch', 'pinches')}`
  if (u === 'dash') return `${fn} ${plural(n, 'dash', 'dashes')}`
  if (u === 'clove') return `${fn} ${plural(n, 'clove', 'cloves')}`
  return fn
}

export type Out =
  | { kind: 'blank' | 'heading' | 'text'; text: string }
  | { kind: 'item'; qty: string; name: string; grams?: string; weight?: Weight }

export function render(l: Line, f: number, mode: Mode, showGrams: boolean): Out {
  if (l.kind !== 'item') return { kind: l.kind, text: l.raw.trim() }
  const one = (q: number) => amount(q * f, l, mode)
  let qty = one(l.lo)
  if (l.hi !== undefined) {
    const hiS = one(l.hi)
    // share the unit when both ends use the same plain unit: "2 to 3 cups"
    const a = qty.match(/^([\d /]+) ([a-z ]+)$/i), b = hiS.match(/^([\d /]+) ([a-z ]+)$/i)
    qty = a && b && a[2].replace(/s$/, '') === b[2].replace(/s$/, '') ? `${a[1]} to ${hiS}` : `${qty} to ${hiS}`
  }
  if (l.mod && /tsp|tbsp|cup|pinch/.test(qty)) qty = qty.replace(/^([\d/]+(?: [\d/]+)?)/, `$1 ${l.mod.toLowerCase()}`)
  if (l.alt && mode === 'original') qty += ` (${amount(l.alt.lo * f, l.alt, 'original')})`
  const isCount = dimOf(l.unit) === 'count' && l.unit !== 'egg' && l.unit !== 'stick'
  let gramText: string | undefined
  const metricShown = mode === 'metric' && (dimOf(l.unit) === 'mass' || l.weight || l.unit === 'stick')
  if (showGrams && !metricShown && !isCount) {
    const lo = gramsOf(l.lo * f, l.unit, l.weight), hi = l.hi !== undefined ? gramsOf(l.hi * f, l.unit, l.weight) : undefined
    if (lo !== undefined && dimOf(l.unit) !== 'mass') gramText = hi !== undefined ? `${grams(lo).replace(/ g$/, '')} to ${grams(hi)}` : grams(lo)
  }
  return { kind: 'item', qty, name: l.name, grams: gramText, weight: l.weight }
}

export function toText(outs: Out[]): string {
  return outs.map((o) => (o.kind === 'item' ? `${o.qty}${joinName(o.name)}${o.grams ? ` (${o.grams})` : ''}` : o.text)).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

export const joinName = (n: string) => (!n ? '' : /^[,;:)]/.test(n) ? n : ' ' + n)
