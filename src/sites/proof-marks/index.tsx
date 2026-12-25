import { useState, type ReactNode } from 'react'
import s from './proof-marks.module.css'

// Marks follow the common US set (Chicago Manual of Style, 18th ed., figure 2.6 and 2.7).
type Kind = 'insert' | 'dele' | 'close' | 'deleclose' | 'space' | 'tr' | 'stet' | 'cap' | 'sc' | 'ital' | 'bf' | 'lc' | 'rom' | 'para' | 'runin' | 'left' | 'right' | 'center' | 'comma' | 'period' | 'apos' | 'hyphen' | 'endash' | 'emdash' | 'sp' | 'query' | 'eqsp' | 'super'

// A margin mark, drawn as it would be in red pencil.
function Glyph({ k, ch }: { k: Kind; ch?: string }) {
  const word = (t: string) => <text x="22" y="21" className={s.gw}>{t}</text>
  const body: Record<Kind, ReactNode> = {
    insert: <><text x="14" y="18" className={s.gw}>{ch ?? 'a'}</text><path d="M26 22 L31 12 L36 22" className={s.gs} /></>,
    dele: <path d="M8 22 C 14 4, 26 4, 24 14 C 22 22, 14 20, 18 14 C 22 8, 34 6, 36 20" className={s.gs} />,
    close: <><path d="M10 12 C 16 4, 28 4, 34 12" className={s.gs} /><path d="M10 20 C 16 28, 28 28, 34 20" className={s.gs} /></>,
    deleclose: <><path d="M8 18 C 12 6, 22 6, 20 14 C 18 20, 12 18, 15 13 C 18 8, 26 8, 28 18" className={s.gs} /><path d="M6 6 C 14 0, 28 0, 36 6" className={s.gs} /><path d="M6 26 C 14 31, 28 31, 36 26" className={s.gs} /></>,
    space: word('#'),
    tr: word('tr'),
    stet: word('stet'),
    cap: word('cap'),
    sc: word('sc'),
    ital: word('ital'),
    bf: word('bf'),
    lc: word('lc'),
    rom: word('rom'),
    para: word('¶'),
    runin: word('run in'),
    left: <path d="M28 6 L16 6 L16 26 L28 26" className={s.gs} />,
    right: <path d="M16 6 L28 6 L28 26 L16 26" className={s.gs} />,
    center: <><path d="M12 6 L18 6 L18 26 L12 26" className={s.gs} /><path d="M32 6 L26 6 L26 26 L32 26" className={s.gs} /></>,
    comma: <><text x="19" y="18" className={s.gw}>,</text><path d="M14 24 L22 12 L30 24" className={s.gs} /></>,
    period: <><circle cx="22" cy="16" r="7" className={s.gs} /><circle cx="22" cy="16" r="1.6" className={s.gf} /></>,
    apos: <><path d="M14 8 L22 22 L30 8" className={s.gs} /><text x="20" y="14" className={s.gw}>'</text></>,
    hyphen: <><path d="M14 13 L30 13 M14 19 L30 19" className={s.gs} /></>,
    endash: <><text x="22" y="12" className={s.gsm}>1</text><path d="M14 16 L30 16" className={s.gs} /><text x="22" y="28" className={s.gsm}>N</text></>,
    emdash: <><text x="22" y="12" className={s.gsm}>1</text><path d="M14 16 L30 16" className={s.gs} /><text x="22" y="28" className={s.gsm}>M</text></>,
    sp: <><circle cx="22" cy="16" r="10" className={s.gs} /><text x="22" y="20" className={s.gsm}>sp</text></>,
    query: <><circle cx="22" cy="16" r="11" className={s.gs} /><text x="22" y="20" className={s.gsm}>au?</text></>,
    eqsp: word('eq #'),
    super: <><path d="M14 10 L22 22 L30 10" className={s.gs} /><text x="22" y="14" className={s.gsm}>2</text></>,
  }
  return <svg viewBox="0 0 44 32" className={s.glyph} aria-hidden="true">{body[k]}</svg>
}

interface Mark { k: Kind; name: string; how: string; proof: ReactNode; fixed: ReactNode; ch?: string }
const MARKS: Mark[] = [
  { k: 'insert', name: 'Insert', how: 'Caret in the line where it goes; the text to add in the margin.', proof: <>corr<span className={s.caret}>‸</span>ect</>, fixed: <>correct</>, ch: 'e' },
  { k: 'dele', name: 'Delete', how: 'Strike through in the line; the delete loop in the margin.', proof: <>the <span className={s.del}>the</span> end</>, fixed: <>the end</> },
  { k: 'close', name: 'Close up', how: 'Two arcs joining the gap, in the line and the margin.', proof: <>to<span className={s.closeup}> </span>gether</>, fixed: <>together</> },
  { k: 'deleclose', name: 'Delete and close up', how: 'Strike the letter and close the gap it leaves.', proof: <>judg<span className={s.del}>e</span>ment</>, fixed: <>judgment</> },
  { k: 'space', name: 'Insert space', how: 'Caret or vertical stroke where the space goes.', proof: <>ofthe<span className={s.caret}>‸</span></>, fixed: <>of the</> },
  { k: 'eqsp', name: 'Equal space', how: 'Carets under each uneven gap.', proof: <>one  two three</>, fixed: <>one two three</> },
  { k: 'tr', name: 'Transpose', how: 'A loop that swaps the letters or words in the line.', proof: <><span className={s.trans}>hte</span></>, fixed: <>the</> },
  { k: 'stet', name: 'Let it stand', how: 'Dots under a word that was marked by mistake.', proof: <><span className={s.stet}>never</span></>, fixed: <>never</> },
  { k: 'cap', name: 'Capital', how: 'Three lines under the letter.', proof: <><span className={s.cap}>p</span>aris</>, fixed: <>Paris</> },
  { k: 'sc', name: 'Small capital', how: 'Two lines under the letters.', proof: <><span className={s.sc}>bce</span></>, fixed: <span className={s.smallcaps}>bce</span> },
  { k: 'ital', name: 'Italic', how: 'One line under the words.', proof: <><span className={s.ital}>Moby-Dick</span></>, fixed: <i>Moby-Dick</i> },
  { k: 'bf', name: 'Bold', how: 'A wavy line under the words.', proof: <><span className={s.bf}>Note</span></>, fixed: <b>Note</b> },
  { k: 'rom', name: 'Roman', how: 'Circle the italic or bold words.', proof: <><i className={s.ring}>and</i></>, fixed: <>and</> },
  { k: 'lc', name: 'Lowercase', how: 'A slash through the capital.', proof: <><span className={s.slash}>T</span>uesday's <span className={s.slash}>M</span>eeting</>, fixed: <>tuesday's meeting</> },
  { k: 'para', name: 'New paragraph', how: 'A bracket or ¶ before the first word.', proof: <>end. <span className={s.brk}>N</span>ext</>, fixed: <>end.<br />Next</> },
  { k: 'runin', name: 'Run in', how: 'A line joining the end of one paragraph to the next.', proof: <>end.<span className={s.run}>⤶</span> Next</>, fixed: <>end. Next</> },
  { k: 'left', name: 'Move left', how: 'Bracket open to the left, at the new edge.', proof: <><span className={s.lb}>  Title</span></>, fixed: <>Title</> },
  { k: 'right', name: 'Move right', how: 'Bracket open to the right.', proof: <>Title<span className={s.rb}> </span></>, fixed: <>  Title</> },
  { k: 'center', name: 'Centre', how: 'Brackets on both sides of the line.', proof: <><span className={s.lb} />Title<span className={s.rb} /></>, fixed: <>Title</> },
  { k: 'comma', name: 'Insert comma', how: 'Caret in the line; comma under a caret in the margin.', proof: <>red<span className={s.caret}>‸</span> white</>, fixed: <>red, white</> },
  { k: 'period', name: 'Insert full stop', how: 'Caret in the line; a dot in a circle in the margin.', proof: <>the end<span className={s.caret}>‸</span></>, fixed: <>the end.</> },
  { k: 'apos', name: 'Insert apostrophe', how: 'Caret in the line; the apostrophe under an inverted caret.', proof: <>its<span className={s.caret}>‸</span> late</>, fixed: <>it's late</> },
  { k: 'super', name: 'Superscript', how: 'The character under an inverted caret.', proof: <>E = mc<span className={s.caret}>‸</span></>, fixed: <>E = mc<sup>2</sup></> },
  { k: 'hyphen', name: 'Insert hyphen', how: 'Two short lines, to tell it from a dash.', proof: <>well<span className={s.caret}>‸</span>known</>, fixed: <>well-known</> },
  { k: 'endash', name: 'En dash', how: '1 over N: a dash one en long, for ranges.', proof: <>pages 4<span className={s.caret}>‸</span>9</>, fixed: <>pages 4–9</> },
  { k: 'emdash', name: 'Em dash', how: '1 over M: a dash one em long, for a break in a sentence.', proof: <>then<span className={s.caret}>‸</span>nothing</>, fixed: <>then{'\u2014'}nothing</> },
  { k: 'sp', name: 'Spell out', how: 'Circle the number or abbreviation.', proof: <><span className={s.ring}>3</span> cats</>, fixed: <>three cats</> },
  { k: 'query', name: 'Query', how: 'A question to the author, circled, so nobody sets it.', proof: <>in <span className={s.ring}>1847</span></>, fixed: <>in 1847 (checked)</> },
]

// The worked galley: each line is plain text and marked spans, with the margin marks in order.
interface Seg { t: string; k?: Kind; fix?: string; ch?: string }
const GALLEY: Seg[][] = [
  [{ t: 'Every correct' }, { t: '‸', k: 'insert', fix: 'i', ch: 'i' }, { t: 'on is made twice. A mark in ' }, { t: 'in ', k: 'dele', fix: '' }, { t: 'the line' }],
  [{ t: 'shows where the change goes,' }, { t: '‸', k: 'space', fix: ' ' }, { t: 'and a mark in the margin' }],
  [{ t: 'says ' }, { t: 'waht', k: 'tr', fix: 'what' }, { t: ' it is. The two are read to' }, { t: ' ', k: 'close', fix: '' }, { t: 'gether, left to' }],
  [{ t: 'right, ' }, { t: 'And', k: 'lc', fix: 'and' }, { t: ' several marks on one line are split by a' }],
  [{ t: 'slash. ' }, { t: '', k: 'para', fix: '\n' }, { t: 't', k: 'cap', fix: 'T' }, { t: 'ypesetters set from the margin, so a mark' }],
  [{ t: 'the margin does ' }, { t: 'not', k: 'ital', fix: 'not' }, { t: ' explain is often missed. Write' }],
  [{ t: 'clearly' }, { t: '‸', k: 'comma', fix: ',' }, { t: ' use the ' }, { t: 'standard', k: 'stet', fix: 'standard' }, { t: ' signs, and initial each' }],
  [{ t: 'proof before it goes back' }, { t: '‸', k: 'period', fix: '.' }],
]
const segClass: Partial<Record<Kind, string>> = { insert: s.caret, space: s.caret, comma: s.caret, period: s.caret, dele: s.del, tr: s.trans, close: s.closeup, lc: s.slash, para: s.brk, cap: s.cap, ital: s.ital, stet: s.stet }

function corrected() {
  let out = ''
  for (const line of GALLEY) {
    for (const g of line) {
      if (g.k === 'para') { out += '\n'; continue }
      out += g.k ? g.fix ?? '' : g.t
    }
    out += ' '
  }
  return out.replace(/ +/g, ' ').replace(/ \n/g, '\n').trim().split('\n')
}

export default function ProofMarks() {
  const [fixed, setFixed] = useState(false)
  const [focus, setFocus] = useState<Kind | null>(null)
  const [q, setQ] = useState('')
  const shown = MARKS.filter((m) => !q || (m.name + ' ' + m.how).toLowerCase().includes(q.toLowerCase()))

  return (
    <div className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Galley 1 · for the author and the typesetter</p>
        <h1 className={s.title}>Proof Marks</h1>
        <p className={s.lede}>The marks editors use on printed proofs. Each correction is made twice: in the line, to show where, and in the margin, to say what. Several marks on one line are read left to right and split by a slash.</p>
      </header>

      <section className={s.galleyWrap} aria-label="A marked proof">
        <div className={s.galleyBar}>
          <h2 className={s.h2}>A marked galley</h2>
          <div className={s.seg} role="group" aria-label="View">
            <button type="button" aria-pressed={!fixed} onClick={() => setFixed(false)}>As marked</button>
            <button type="button" aria-pressed={fixed} onClick={() => setFixed(true)}>As corrected</button>
          </div>
        </div>
        {!fixed ? (
          <div className={s.galley}>
            {GALLEY.map((line, i) => {
              const marks = line.filter((g) => g.k)
              return (
                <div className={s.gline} key={i}>
                  <span className={s.lnum}>{i + 1}</span>
                  <p className={s.text}>
                    {line.map((g, j) => g.k
                      ? <span key={j} className={`${segClass[g.k] ?? ''} ${focus === g.k ? s.hot : ''}`}>{g.t}</span>
                      : <span key={j}>{g.t}</span>)}
                  </p>
                  <span className={s.margin}>
                    {marks.map((g, j) => (
                      <span key={j} className={`${s.mm} ${focus === g.k ? s.hotM : ''}`}>
                        {j > 0 && <span className={s.slashSep}>/</span>}
                        <button type="button" className={s.mmBtn} onClick={() => setFocus(focus === g.k ? null : g.k!)} aria-label={MARKS.find((m) => m.k === g.k)?.name}>
                          <Glyph k={g.k!} ch={g.ch} />
                        </button>
                      </span>
                    ))}
                  </span>
                </div>
              )
            })}
          </div>
        ) : (
          <div className={s.galley}>{corrected().map((p, i) => <p key={i} className={s.para}>{p}</p>)}</div>
        )}
        <p className={s.note}>{focus ? `${MARKS.find((m) => m.k === focus)!.name}: ${MARKS.find((m) => m.k === focus)!.how}` : 'Press a margin mark to see what it means and where it sits in the line.'}</p>
      </section>

      <section aria-label="All marks">
        <div className={s.galleyBar}>
          <h2 className={s.h2}>{MARKS.length} marks</h2>
          <label className={s.find}><span>Find</span><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="comma, italic, space" /></label>
        </div>
        <table className={s.table}>
          <thead><tr><th>Margin</th><th>Meaning</th><th>In the line</th><th>Result</th></tr></thead>
          <tbody>
            {shown.map((m) => (
              <tr key={m.k} data-hot={focus === m.k ? '1' : '0'}>
                <td className={s.gcell}><Glyph k={m.k} ch={m.ch} /></td>
                <td><b>{m.name}</b><br /><span className={s.how}>{m.how}</span></td>
                <td className={s.sample}>{m.proof}</td>
                <td className={s.result}>{m.fixed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <footer className={s.foot}>
        <p>Set of marks after the proofreading figures in <a href="https://www.chicagomanualofstyle.org/">The Chicago Manual of Style</a>. British practice (BS 5261) uses different symbols for many of these; check which set your printer reads before you mark a proof.</p>
      </footer>
    </div>
  )
}
