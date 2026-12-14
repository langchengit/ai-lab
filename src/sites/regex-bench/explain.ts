// A small reader for JavaScript regex source. It turns a pattern into a flat
// list of rows, one per token, with a plain-English note for each. It is not a
// full ECMAScript parser: anything it does not know is reported as such.

export type RowKind = 'lit' | 'class' | 'esc' | 'anchor' | 'quant' | 'open' | 'close' | 'alt' | 'back' | 'bad'

export type Row = { src: string; text: string; depth: number; kind: RowKind }

type Flags = { i: boolean; m: boolean; s: boolean; u: boolean }

const META = new Set(['\\', '[', '(', ')', '|', '^', '$', '.', '*', '+', '?', '{'])
const QUANT_RE = /^\{(\d+)(,(\d*))?\}/

function q(c: string): string {
  if (c === ' ') return 'a space'
  if (c === '\t') return 'a tab'
  if (c === '\n') return 'a newline'
  return `"${c}"`
}

function hexChar(hex: string): string {
  const n = parseInt(hex, 16)
  const label = 'U+' + n.toString(16).toUpperCase().padStart(4, '0')
  if (n < 32 || n === 127) return `the control character ${label}`
  return `the character ${label} (${q(String.fromCodePoint(n))})`
}

/** Counts capturing groups so backreferences can be checked. */
export function countGroups(p: string): { count: number; names: string[] } {
  let count = 0
  const names: string[] = []
  let inClass = false
  for (let i = 0; i < p.length; i++) {
    const c = p[i]
    if (c === '\\') { i++; continue }
    if (inClass) { if (c === ']') inClass = false; continue }
    if (c === '[') { inClass = true; continue }
    if (c !== '(') continue
    if (p[i + 1] !== '?') { count++; continue }
    const named = /^\?<([A-Za-z_$][\w$]*)>/.exec(p.slice(i + 1))
    if (named) { count++; names.push(named[1]) }
  }
  return { count, names }
}

type Esc = { len: number; text: string; short: string; kind: RowKind }

function readEscape(cs: string[], i: number, inClass: boolean, f: Flags, groups: number): Esc {
  const c = cs[i + 1]
  if (c === undefined) return { len: 1, text: 'Unrecognised: a lone backslash at the end of the pattern.', short: 'a lone backslash', kind: 'bad' }
  const simple: Record<string, [string, string]> = {
    d: ['A digit, 0 to 9.', 'a digit'],
    D: ['Any character that is not a digit.', 'a non-digit'],
    w: ['A word character: a letter A to Z or a to z, a digit, or an underscore.', 'a word character'],
    W: ['Any character that is not a word character.', 'a non-word character'],
    s: ['One whitespace character: space, tab, newline or another Unicode space.', 'whitespace'],
    S: ['Any character that is not whitespace.', 'a non-space'],
    t: ['A tab.', 'a tab'],
    n: ['A newline (line feed).', 'a newline'],
    r: ['A carriage return.', 'a carriage return'],
    f: ['A form feed.', 'a form feed'],
    v: ['A vertical tab.', 'a vertical tab'],
  }
  if (c in simple) return { len: 2, text: simple[c][0], short: simple[c][1], kind: 'esc' }
  if (c === 'b') {
    if (inClass) return { len: 2, text: 'A backspace character.', short: 'a backspace', kind: 'esc' }
    return { len: 2, text: 'A word boundary: the point between a word character and a non-word character, or the edge of the text.', short: 'a word boundary', kind: 'anchor' }
  }
  if (c === 'B') return { len: 2, text: 'A position that is not a word boundary.', short: 'not a word boundary', kind: 'anchor' }
  if (c === '0' && !/[0-9]/.test(cs[i + 2] ?? '')) return { len: 2, text: 'The NUL character, U+0000.', short: 'NUL', kind: 'esc' }
  if (c === 'x') {
    const h = cs.slice(i + 2, i + 4).join('')
    if (/^[0-9a-fA-F]{2}$/.test(h)) { const t = hexChar(h); return { len: 4, text: t[0].toUpperCase() + t.slice(1) + '.', short: t, kind: 'esc' } }
    return { len: 2, text: 'The letter "x". Unrecognised as a hex escape because two hex digits do not follow.', short: '"x"', kind: 'bad' }
  }
  if (c === 'u') {
    const rest = cs.slice(i + 2, i + 12).join('')
    const braced = /^\{([0-9a-fA-F]{1,6})\}/.exec(rest)
    if (braced && f.u) { const t = hexChar(braced[1]); return { len: 2 + braced[0].length, text: t[0].toUpperCase() + t.slice(1) + '.', short: t, kind: 'esc' } }
    const four = /^[0-9a-fA-F]{4}/.exec(rest)
    if (four) { const t = hexChar(four[0]); return { len: 6, text: t[0].toUpperCase() + t.slice(1) + '.', short: t, kind: 'esc' } }
    return { len: 2, text: 'The letter "u". Unrecognised as a Unicode escape.', short: '"u"', kind: 'bad' }
  }
  if (c === 'c') {
    const l = cs[i + 2] ?? ''
    if (/^[A-Za-z]$/.test(l)) return { len: 3, text: `The control character Ctrl+${l.toUpperCase()}.`, short: `Ctrl+${l.toUpperCase()}`, kind: 'esc' }
    return { len: 1, text: 'Unrecognised: \\c needs a letter after it. Browsers read it as a literal backslash.', short: 'a backslash', kind: 'bad' }
  }
  if (c === 'p' || c === 'P') {
    const prop = /^\{([^}]*)\}/.exec(cs.slice(i + 2, i + 60).join(''))
    if (f.u && prop) {
      const not = c === 'P' ? 'not ' : ''
      return { len: 2 + prop[0].length, text: `One character ${not}having the Unicode property ${prop[1]}.`, short: `${not}${prop[1]}`, kind: 'esc' }
    }
    if (!f.u) return { len: 2, text: `The letter "${c}". \\${c}{...} only means a Unicode property with the u flag on.`, short: `"${c}"`, kind: 'bad' }
    return { len: 2, text: `Unrecognised property escape \\${c}.`, short: `\\${c}`, kind: 'bad' }
  }
  if (c === 'k' && !inClass) {
    const named = /^<([^>]+)>/.exec(cs.slice(i + 2, i + 80).join(''))
    if (named) return { len: 3 + named[1].length + 1, text: `The same text that the group named "${named[1]}" matched.`, short: `group ${named[1]}`, kind: 'back' }
  }
  if (/[1-9]/.test(c) && !inClass) {
    let j = i + 1
    while (j < cs.length && /[0-9]/.test(cs[j])) j++
    const n = Number(cs.slice(i + 1, j).join(''))
    if (n <= groups) return { len: j - i, text: `The same text that capture group ${n} matched.`, short: `group ${n}`, kind: 'back' }
    return { len: j - i, text: `Unrecognised: there is no group ${n}, so browsers may read this as an octal escape.`, short: `\\${n}`, kind: 'bad' }
  }
  if (/[\^$\\.*+?()[\]{}|/-]/.test(c)) return { len: 2, text: `The character ${q(c)}, escaped so it is taken literally.`, short: q(c), kind: 'lit' }
  if (/[A-Za-z0-9]/.test(c)) return { len: 2, text: `The character ${q(c)}. The backslash is not needed (and is an error with the u flag).`, short: q(c), kind: 'bad' }
  return { len: 2, text: `The character ${q(c)}.`, short: q(c), kind: 'lit' }
}

function readClass(cs: string[], i: number, f: Flags, groups: number): { len: number; row: Omit<Row, 'depth'> } {
  let j = i + 1
  const neg = cs[j] === '^'
  if (neg) j++
  const items: string[] = []
  let bad = false
  let closed = false
  while (j < cs.length) {
    const c = cs[j]
    if (c === ']') { closed = true; j++; break }
    let item: string
    let lo: string | null = null
    if (c === '\\') {
      const e = readEscape(cs, j, true, f, groups)
      if (e.kind === 'bad') bad = true
      item = e.short
      if (e.kind === 'lit' || (e.kind === 'esc' && e.len === 2 && 'tnrfv0'.includes(cs[j + 1]))) lo = item
      j += e.len
    } else { item = q(c); lo = c; j++ }
    if (lo !== null && cs[j] === '-' && cs[j + 1] !== undefined && cs[j + 1] !== ']') {
      let hiText: string
      if (cs[j + 1] === '\\') { const e = readEscape(cs, j + 1, true, f, groups); hiText = e.short; j += 1 + e.len }
      else { hiText = q(cs[j + 1]); j += 2 }
      const range = `${item} to ${hiText}`.replace(/"/g, '')
      items.push(range === '0 to 9' ? 'digits 0 to 9' : range)
      continue
    }
    items.push(item)
  }
  const src = cs.slice(i, j).join('')
  if (!closed) return { len: j - i, row: { src, text: 'Unrecognised: this character class has no closing "]".', kind: 'bad' } }
  if (items.length === 0) {
    return { len: j - i, row: { src, text: neg ? 'Any single character, including newlines.' : 'Nothing. An empty class never matches.', kind: 'class' } }
  }
  const list = items.join(', ')
  const text = neg ? `One character that is not any of: ${list}.` : items.length === 1 ? `One character: ${list}.` : `One character from: ${list}.`
  return { len: j - i, row: { src, text: text + (f.i ? ' Case is ignored.' : '') + (bad ? ' Part of it is unrecognised.' : ''), kind: bad ? 'bad' : 'class' } }
}

function quantAt(cs: string[], i: number): { len: number; text: string } | null {
  const c = cs[i]
  let len: number
  let text: string
  let exact = false
  if (c === '*') { len = 1; text = '0 or more times' }
  else if (c === '+') { len = 1; text = '1 or more times' }
  else if (c === '?') { len = 1; text = '0 or 1 times (optional)' }
  else if (c === '{') {
    const m = QUANT_RE.exec(cs.slice(i, i + 24).join(''))
    if (!m) return null
    len = m[0].length
    const a = m[1]
    if (m[2] === undefined) { text = `exactly ${a} time${a === '1' ? '' : 's'}`; exact = true }
    else if (m[3] === '') text = `${a} or more times`
    else text = `between ${a} and ${m[3]} times`
  } else return null
  if (cs[i + len] === '?') return { len: len + 1, text: exact ? text : `${text}, as few as possible (lazy)` }
  return { len, text: exact ? text : `${text}, as many as possible (greedy)` }
}

export function explain(pattern: string, flags: string): Row[] {
  const f: Flags = { i: flags.includes('i'), m: flags.includes('m'), s: flags.includes('s'), u: flags.includes('u') || flags.includes('v') }
  const cs = Array.from(pattern)
  const { count: groups } = countGroups(pattern)
  const rows: Row[] = []
  const stack: string[] = []
  let canRepeat = false
  let afterGroup = false
  let groupNo = 0
  let i = 0
  const push = (src: string, text: string, kind: RowKind, depth = stack.length) => rows.push({ src, text, kind, depth })

  while (i < cs.length) {
    const c = cs[i]
    const quant = quantAt(cs, i)
    const wasGroup = afterGroup
    afterGroup = false
    if (quant) {
      const src = cs.slice(i, i + quant.len).join('')
      if (!canRepeat) push(src, 'Unrecognised: there is nothing before this to repeat.', 'bad')
      else push(src, `Repeat the ${wasGroup ? 'whole group' : 'item'} above ${quant.text}.`, 'quant')
      canRepeat = false
      i += quant.len
      continue
    }
    if (c === '\\') {
      const e = readEscape(cs, i, false, f, groups)
      push(cs.slice(i, i + e.len).join(''), e.text, e.kind)
      canRepeat = e.kind !== 'anchor'
      i += e.len
      continue
    }
    if (c === '[') {
      const r = readClass(cs, i, f, groups)
      push(r.row.src, r.row.text, r.row.kind)
      canRepeat = true
      i += r.len
      continue
    }
    if (c === '(') {
      const rest = cs.slice(i, i + 80).join('')
      let src = '('
      let text: string
      let label: string
      let kind: RowKind = 'open'
      const named = /^\(\?<([A-Za-z_$][\w$]*)>/.exec(rest)
      const mods = /^\(\?([ims]*)(?:-([ims]+))?:/.exec(rest)
      if (rest.startsWith('(?:')) { src = '(?:'; text = 'Start a group that does not capture. It only bundles the parts inside.'; label = 'the non-capturing group' }
      else if (rest.startsWith('(?=')) { src = '(?='; text = 'Lookahead: the part inside must match next, but is not consumed.'; label = 'the lookahead' }
      else if (rest.startsWith('(?!')) { src = '(?!'; text = 'Negative lookahead: the part inside must not match next.'; label = 'the negative lookahead' }
      else if (rest.startsWith('(?<=')) { src = '(?<='; text = 'Lookbehind: the part inside must match just before this point.'; label = 'the lookbehind' }
      else if (rest.startsWith('(?<!')) { src = '(?<!'; text = 'Negative lookbehind: the part inside must not match just before this point.'; label = 'the negative lookbehind' }
      else if (named) { groupNo++; src = named[0]; text = `Start capture group ${groupNo}, named "${named[1]}".`; label = `group ${groupNo} (${named[1]})` }
      else if (mods && (mods[1] || mods[2])) {
        src = mods[0]
        const on = mods[1] ? `turns on ${mods[1].split('').join(', ')}` : ''
        const off = mods[2] ? `turns off ${mods[2].split('').join(', ')}` : ''
        text = `Start a group that ${[on, off].filter(Boolean).join(' and ')} inside it. This is a newer syntax that older browsers reject.`
        label = 'the flag group'
      }
      else if (rest.startsWith('(?')) { src = '(?'; text = 'Unrecognised group type.'; label = 'the unrecognised group'; kind = 'bad' }
      else { groupNo++; text = `Start capture group ${groupNo}.`; label = `group ${groupNo}` }
      push(src, text, kind)
      stack.push(label)
      canRepeat = false
      i += Array.from(src).length
      continue
    }
    if (c === ')') {
      const label = stack.pop()
      if (label === undefined) push(')', 'Unrecognised: this ")" has no matching "(".', 'bad')
      else push(')', `End of ${label}.`, 'close')
      canRepeat = true
      afterGroup = true
      i++
      continue
    }
    if (c === '|') {
      push('|', stack.length ? 'Or: the group can match the next alternative instead.' : 'Or: the whole pattern can match the next alternative instead.', 'alt')
      canRepeat = false
      i++
      continue
    }
    if (c === '^') {
      push('^', f.m ? 'Start of a line (m flag on).' : 'Start of the text.', 'anchor')
      canRepeat = false
      i++
      continue
    }
    if (c === '$') {
      push('$', f.m ? 'End of a line (m flag on).' : 'End of the text.', 'anchor')
      canRepeat = false
      i++
      continue
    }
    if (c === '.') {
      push('.', f.s ? 'Any single character, including newlines (s flag on).' : 'Any single character except a line break.', 'class')
      canRepeat = true
      i++
      continue
    }
    // A run of plain characters. The last one is kept apart when a quantifier follows it.
    let j = i
    while (j < cs.length && (!META.has(cs[j]) || (cs[j] === '{' && !quantAt(cs, j)))) {
      if (j > i && quantAt(cs, j + 1)) break
      j++
      if (quantAt(cs, j)) break
    }
    if (j === i) j = i + 1
    const run = cs.slice(i, j).join('')
    const ic = f.i && /[a-z]/i.test(run) ? ', in any case' : ''
    push(run, run.length === 1 || Array.from(run).length === 1 ? `The character ${q(run)}${ic}.` : `The text "${run}"${ic}.`, 'lit')
    canRepeat = true
    i = j
  }
  while (stack.length) {
    const label = stack.pop()
    push('', `Unrecognised: ${label} is never closed.`, 'bad', stack.length)
  }
  return rows
}
