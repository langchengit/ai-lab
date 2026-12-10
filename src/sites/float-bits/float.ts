// Floating point taken apart with BigInt, so every decimal shown is exact.
export interface Format { id: 'half' | 'single' | 'double'; name: string; c: string; exp: number; man: number }
export const FORMATS: Format[] = [
  { id: 'half', name: 'Half, 16 bits', c: '_Float16', exp: 5, man: 10 },
  { id: 'single', name: 'Single, 32 bits', c: 'float', exp: 8, man: 23 },
  { id: 'double', name: 'Double, 64 bits', c: 'double', exp: 11, man: 52 },
]
export const width = (f: Format) => 1 + f.exp + f.man
const one = 1n

export interface Parts { sign: number; e: number; m: bigint; bias: number; kind: 'zero' | 'subnormal' | 'normal' | 'infinity' | 'nan'; power: number }
export function parts(bits: bigint, f: Format): Parts {
  const m = bits & ((one << BigInt(f.man)) - one), e = Number((bits >> BigInt(f.man)) & ((one << BigInt(f.exp)) - one)), sign = Number(bits >> BigInt(f.man + f.exp))
  const bias = 2 ** (f.exp - 1) - 1, top = 2 ** f.exp - 1
  const kind = e === top ? (m ? 'nan' : 'infinity') : e === 0 ? (m ? 'subnormal' : 'zero') : 'normal'
  return { sign, e, m, bias, kind, power: (e || 1) - bias }
}
/** The value as whole * 2^shift. */
function scaled(bits: bigint, f: Format): { n: bigint; shift: number } {
  const p = parts(bits, f)
  return { n: p.kind === 'normal' ? p.m | (one << BigInt(f.man)) : p.m, shift: p.power - f.man }
}
export function exact(bits: bigint, f: Format): string {
  const p = parts(bits, f), s = p.sign ? '-' : ''
  if (p.kind === 'nan') return 'NaN'
  if (p.kind === 'infinity') return s + 'Infinity'
  if (p.kind === 'zero') return s + '0'
  let { n, shift } = scaled(bits, f)
  while (shift < 0 && !(n & one)) { n >>= one; shift++ }
  if (shift >= 0) return s + (n << BigInt(shift)).toString()
  const d = (n * 5n ** BigInt(-shift)).toString().padStart(-shift + 1, '0')
  return `${s}${d.slice(0, d.length + shift)}.${d.slice(d.length + shift)}`
}

/** Nearest float to a decimal string, ties to even. Returns null if the text is not a number. */
export function encode(text: string, f: Format): bigint | null {
  const t = text.trim().toLowerCase()
  const top = BigInt(2 ** f.exp - 1), signBit = one << BigInt(f.exp + f.man)
  if (t === 'nan') return (top << BigInt(f.man)) | (one << BigInt(f.man - 1))
  const inf = t.match(/^([+-]?)inf(inity)?$/)
  if (inf) return (top << BigInt(f.man)) | (inf[1] === '-' ? signBit : 0n)
  const q = t.match(/^([+-]?)(\d*)\.?(\d*)(?:e([+-]?\d{1,4}))?$/)
  if (!q || !(q[2] + q[3])) return null
  const sign = q[1] === '-' ? signBit : 0n, ten = Number(q[4] ?? 0) - q[3].length
  let num = BigInt(q[2] + q[3]), den = one
  if (ten >= 0) num *= 10n ** BigInt(ten)
  else den = 10n ** BigInt(-ten)
  if (!num) return sign
  // find the power of two with 2^p <= num/den < 2^(p+1)
  let p = num.toString(2).length - den.toString(2).length
  const ge = (k: number) => (k >= 0 ? num >= den << BigInt(k) : num << BigInt(-k) >= den)
  if (!ge(p)) p--
  const bias = 2 ** (f.exp - 1) - 1, low = 1 - bias
  const shift = Math.max(p, low) - f.man
  const a = shift < 0 ? num << BigInt(-shift) : num, b = shift > 0 ? den << BigInt(shift) : den
  let n = a / b
  const r = (a % b) * 2n
  if (r > b || (r === b && n & one)) n += one
  // adding the exponent field this way lets a carry roll into it correctly
  const e = Math.max(p, low) + bias - 1
  const out = (BigInt(e) << BigInt(f.man)) + n
  return (out >= top << BigInt(f.man) ? top << BigInt(f.man) : out) | sign
}

/** One step up or down the number line. Skips from -0 to +0 as a single zero. */
export function step(bits: bigint, f: Format, up: boolean): bigint {
  const signBit = one << BigInt(f.exp + f.man), p = parts(bits, f)
  if (p.kind === 'nan') return bits
  const mag = bits & (signBit - one), neg = !!p.sign
  if (mag === 0n) return up ? one : signBit | one
  if (p.kind === 'infinity' && up !== neg) return bits
  return (up !== neg ? mag + one : mag - one) | (neg && !(up && mag === one) ? signBit : 0n)
}
