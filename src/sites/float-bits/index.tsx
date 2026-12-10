import { Fragment, useMemo, useState } from 'react'
import { encode, exact, FORMATS, parts, step, width, type Format } from './float.ts'
import s from './float-bits.module.css'

const TRY: { t: string; f: Format['id']; note: string }[] = [
  { t: '0.1', f: 'single', note: 'One tenth repeats forever in binary, like 1/3 does in decimal. The stored number is the closest one that fits.' },
  { t: '16777217', f: 'single', note: 'This is 2²⁴ + 1. A float has 24 significant bits, so this whole number does not fit and becomes 16777216.' },
  { t: '0.30000000000000004', f: 'double', note: 'What 0.1 + 0.2 gives in doubles. It is the next double above the one closest to 0.3.' },
  { t: '1e-45', f: 'single', note: 'The smallest float above zero. The exponent is already at the bottom, so there is no hidden 1 in front of the fraction.' },
  { t: '3.4028235e38', f: 'single', note: 'The largest float. Turn on bit 23 and it becomes NaN, because the fraction is not zero.' },
  { t: 'Infinity', f: 'single', note: 'All exponent bits on, all fraction bits off. Turn on any fraction bit to get NaN.' },
  { t: '-0', f: 'single', note: 'Only the sign bit is on. It compares equal to 0, but 1 divided by it is minus infinity.' },
  { t: '65520', f: 'half', note: 'The largest half is 65504. From 65520 up, values round to infinity.' },
]
const short = (t: string) => (t.length <= 46 ? t : `${t.slice(0, 30)}… (${t.replace(/[-.]/g, '').replace(/^0+/, '').length} digits)`)

export default function FloatBits() {
  const [fid, setFid] = useState<Format['id']>('single')
  const f = FORMATS.find((x) => x.id === fid) ?? FORMATS[1]
  const [bits, setBits] = useState(() => encode('0.1', FORMATS[1]) ?? 0n)
  const [text, setText] = useState('0.1')
  const [note, setNote] = useState(TRY[0].note)
  const [bad, setBad] = useState(false)
  const n = width(f), p = parts(bits, f), value = useMemo(() => exact(bits, f), [bits, f])
  const on = (i: number) => ((bits >> BigInt(i)) & 1n) === 1n

  const show = (b: bigint, g = f) => { setBits(b); setText(exact(b, g).length < 24 ? exact(b, g) : String(g.id === 'double' ? Number(exact(b, g)) : Number(Number(exact(b, g)).toPrecision(9)))); setBad(false); setNote('') }
  const type = (t: string) => {
    setText(t)
    const b = encode(t, f)
    setBad(b === null)
    setNote('')
    if (b !== null) setBits(b)
  }
  const load = (t: string, id: Format['id'], why: string) => {
    const g = FORMATS.find((x) => x.id === id) ?? f
    setFid(id)
    setBits(encode(t, g) ?? 0n)
    setText(t)
    setBad(false)
    setNote(why)
  }
  const change = (id: Format['id']) => {
    const g = FORMATS.find((x) => x.id === id) ?? f
    setFid(id)
    const b = encode(bad ? value : text, g)
    if (b !== null) setBits(b)
    setNote('')
  }
  const part = (i: number) => (i === n - 1 ? 'sign' : i >= f.man ? 'exp' : 'man')
  const rows = n === 64 ? [[63, 32], [31, 0]] : [[n - 1, 0]]
  const frac = p.m.toString(2).padStart(f.man, '0').replace(/0+$/, '') || '0'
  const finite = p.kind !== 'nan' && p.kind !== 'infinity'
  const gap = p.power - f.man

  return (
    <main className={s.page}>
      <header className={s.head}>
        <h1>Float Bits</h1>
        <div role="group" aria-label="Format">{FORMATS.map((x) => <button type="button" key={x.id} aria-pressed={x.id === fid} onClick={() => change(x.id)}>{x.name} <code>{x.c}</code></button>)}</div>
      </header>

      <section className={s.panel} aria-label="Bits">
        {rows.map(([hi, lo]) => (
          <div className={s.bank} key={hi} data-n={n}>
            {Array.from({ length: hi - lo + 1 }, (_, k) => hi - k).map((i) => (
              <button type="button" key={i} className={s.bit} data-part={part(i)} data-on={on(i) ? '1' : '0'} data-gap={i % 4 === 3 && i !== hi ? '1' : '0'} aria-pressed={on(i)}
                aria-label={`Bit ${i}, ${part(i) === 'sign' ? 'sign' : part(i) === 'exp' ? 'exponent' : 'fraction'}`} onClick={() => show(bits ^ (1n << BigInt(i)))}>
                <i /><b /><span>{i}</span>
              </button>
            ))}
          </div>
        ))}
        <p className={s.legend}><span data-part="sign">Sign, 1 bit</span><span data-part="exp">Exponent, {f.exp} bits</span><span data-part="man">Fraction, {f.man} bits</span></p>
      </section>

      <section className={s.io}>
        <div className={s.enter}>
          <label htmlFor="fb-in">Type a number</label>
          <div>
            <button type="button" aria-label="Next number down" onClick={() => show(step(bits, f, false))}>−</button>
            <input id="fb-in" value={text} spellCheck={false} autoComplete="off" aria-invalid={bad} onChange={(e) => type(e.target.value)} />
            <button type="button" aria-label="Next number up" onClick={() => show(step(bits, f, true))}>+</button>
          </div>
          <p>{bad ? 'Not a number this page can read. Try 0.1, -2.5e3, inf or nan.' : 'The − and + keys move to the next number this format can hold.'}</p>
        </div>
        <div className={s.out}>
          <h2>What is really stored</h2>
          <p className={s.value}>{value}</p>
          {note && <p className={s.why}>{note}</p>}
        </div>
      </section>

      <section className={s.work}>
        <h2>How the bits become a number</h2>
        {finite ? (
          <p className={s.sum}>
            <span data-part="sign">{p.sign ? '−1' : '+1'}</span> × <span data-part="man">{p.kind === 'normal' ? '1' : '0'}.{frac.length > 34 ? <Fragment>{frac.slice(0, 33)}<wbr />{frac.slice(33)}</Fragment> : frac}<sub>2</sub></span> × <span data-part="exp">2<sup>{p.power}</sup></span>
          </p>
        ) : <p className={s.sum}>{p.kind === 'nan' ? 'Not a number' : `${p.sign ? 'Minus' : 'Plus'} infinity`}</p>}
        <dl>
          <div><dt>Exponent</dt><dd>{p.kind === 'normal' ? `${p.e} stored, minus ${p.bias} = ${p.power}` : p.kind === 'nan' || p.kind === 'infinity' ? `${p.e}, all ones. Reserved for infinity and NaN.` : `0 stored. Treated as ${p.power}, with no hidden 1.`}</dd></div>
          <div><dt>Hex</dt><dd>0x{bits.toString(16).toUpperCase().padStart(n / 4, '0')}</dd></div>
          <div><dt>Gap to the next number</dt><dd>{finite ? <>2<sup>{gap}</sup>, about {(2 ** gap || 5e-324).toPrecision(3)}</> : 'None'}</dd></div>
          <div><dt>Neighbours</dt><dd>{p.kind === 'nan' ? 'None' : <>{short(exact(step(bits, f, false), f))}<br />{short(exact(step(bits, f, true), f))}</>}</dd></div>
        </dl>
      </section>

      <section className={s.tries}>
        <h2>Numbers worth a look</h2>
        <ul>{TRY.map((x) => <li key={x.t}><button type="button" onClick={() => load(x.t, x.f, x.note)}>{x.t}</button><span>{x.note}</span></li>)}</ul>
        <h2>The three formats</h2>
        <table>
          <thead><tr><th scope="col">Format</th><th scope="col">Decimal digits you can trust</th><th scope="col">Whole numbers exact up to</th><th scope="col">Largest</th></tr></thead>
          <tbody>
            <tr><th scope="row">Half</th><td>3</td><td>2,048</td><td>65,504</td></tr>
            <tr><th scope="row">Single</th><td>6</td><td>16,777,216</td><td>about 3.4 × 10³⁸</td></tr>
            <tr><th scope="row">Double</th><td>15</td><td>9,007,199,254,740,992</td><td>about 1.8 × 10³⁰⁸</td></tr>
          </tbody>
        </table>
        <p>These are the binary16, binary32 and binary64 formats of IEEE 754. Rounding here is to the nearest value, and ties go to the one with an even last bit.</p>
      </section>
    </main>
  )
}
