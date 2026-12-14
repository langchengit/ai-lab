import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { LETTERS, NUMERALS, ANSWER, SUBS, byId, buildGroup, cleanInput, flagSize, type HoistItem } from './data.ts'
import { Flag } from './Flag.tsx'
import s from './signal-flags.module.css'

const PUB102 = 'https://msi.nga.mil/Publications/ICOS'
const WIKI = 'https://en.wikipedia.org/wiki/International_maritime_signal_flags'
const BEST_KEY = 'ai-lab:signal-flags:best'

// ---- Hoist ------------------------------------------------------------------

const GAP = 5, TOP = 16, LEFT = 10

function Hoist({ items, label }: { items: HoistItem[]; label: string }) {
  const tops = items.reduce<number[]>((acc, _it, i) => [...acc, i === 0 ? TOP : acc[i - 1] + flagSize(items[i - 1].flag)[1] + GAP], [])
  const placed = items.map((it, i) => ({ it, at: tops[i] }))
  const last = items.length ? tops[items.length - 1] + flagSize(items[items.length - 1].flag)[1] + GAP : TOP
  const total = last + 10
  return (
    <figure className={s.hoist}>
      <svg width={LEFT + 92} height={total} viewBox={`0 0 ${LEFT + 92} ${total}`} role="img" aria-label={`Hoist for ${label}`}>
        <line x1="5" y1="6" x2="5" y2={total} stroke="#1b2a4a" strokeWidth="1.5" />
        <circle cx="5" cy="6" r="4" fill="#fbf8ef" stroke="#1b2a4a" strokeWidth="1.5" />
        {placed.map(({ it, at }, i) => {
          const [, h] = flagSize(it.flag)
          return (
            <g key={i}>
              <line x1="5" y1={at + 1} x2={LEFT} y2={at + 1} stroke="#1b2a4a" strokeWidth="1.5" />
              <line x1="5" y1={at + h - 1} x2={LEFT} y2={at + h - 1} stroke="#1b2a4a" strokeWidth="1.5" />
              <Flag id={it.flag} x={LEFT} y={at} />
            </g>
          )
        })}
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  )
}

function describe(it: HoistItem): string {
  if (it.flag === 'ANS') return 'Answering pennant, as decimal point'
  if (it.repeats) return `${byId(it.flag).name}, repeats ${it.stands}`
  const f = byId(it.flag)
  const base = f.kind === 'letter' ? `${f.id} ${f.name}` : `Numeral ${f.id}`
  return it.extra ? `${base}, second flag needed` : base
}

// ---- Quiz -------------------------------------------------------------------

const subscribeNone = () => () => {}
const readBest = () => {
  try { return Number(localStorage.getItem(BEST_KEY)) || 0 } catch { return 0 }
}

const POOL = [...LETTERS, ...NUMERALS].map((f) => f.id)

interface Question { id: string; opts: string[] }

function shuffle<T>(a: T[]): T[] {
  const b = a.slice()
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] }
  return b
}

function newQuestion(prev?: string): Question {
  let id = POOL[Math.floor(Math.random() * POOL.length)]
  if (id === prev) id = POOL[(POOL.indexOf(id) + 7) % POOL.length]
  const same = POOL.filter((x) => x !== id && byId(x).kind === byId(id).kind)
  return { id, opts: shuffle([id, ...shuffle(same).slice(0, 3)]) }
}

const optLabel = (id: string) => `${id} ${byId(id).name}`

function Quiz() {
  // Fixed first question so the server render and first paint agree.
  const [q, setQ] = useState<Question>({ id: 'K', opts: ['D', 'K', 'T', 'G'] })
  const [picked, setPicked] = useState<string | null>(null)
  const [score, setScore] = useState(0)
  const [asked, setAsked] = useState(0)
  const [streak, setStreak] = useState(0)
  const stored = useSyncExternalStore(subscribeNone, readBest, () => 0)
  const [session, setBest] = useState(0)
  const best = Math.max(stored, session)

  const pick = (id: string) => {
    if (picked) return
    setPicked(id)
    setAsked((n) => n + 1)
    if (id === q.id) {
      setScore((n) => n + 1)
      const st = streak + 1
      setStreak(st)
      if (st > best) {
        setBest(st)
        try { localStorage.setItem(BEST_KEY, String(st)) } catch { /* storage blocked */ }
      }
    } else setStreak(0)
  }
  const next = () => { setQ(newQuestion(q.id)); setPicked(null) }
  const reset = () => { setScore(0); setAsked(0); setStreak(0); next() }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (!picked && /^[1-4]$/.test(e.key)) { pick(q.opts[Number(e.key) - 1]); e.preventDefault() }
      else if (picked && (e.key === 'Enter' || e.key === 'n')) { next(); e.preventDefault() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const target = byId(q.id)
  const right = picked === q.id
  return (
    <div className={s.quiz}>
      <div className={s.quizFlag}>
        <Flag id={q.id} height={target.kind === 'letter' ? 150 : 110} title="Flag to identify" />
      </div>
      <div className={s.quizSide}>
        <p className={s.quizAsk}>{target.kind === 'letter' ? 'Which letter is this flag?' : 'Which numeral is this pennant?'}</p>
        <div className={s.opts}>
          {q.opts.map((id, i) => {
            const state = picked ? (id === q.id ? s.optRight : id === picked ? s.optWrong : '') : ''
            return (
              <button key={id} type="button" className={`${s.opt} ${state}`} onClick={() => pick(id)} disabled={!!picked && id !== picked && id !== q.id} aria-pressed={picked === id}>
                <span className={s.key}>{i + 1}</span>{optLabel(id)}
              </button>
            )
          })}
        </div>
        <p className={s.verdict} aria-live="polite">
          {picked ? (right ? `Correct. ${target.kind === 'letter' ? target.meaning : ''}` : `No, that is ${optLabel(q.id)}.`) : ''}
        </p>
        <div className={s.quizBar}>
          <button type="button" className={s.btn} onClick={next} disabled={!picked}>Next flag</button>
          <button type="button" className={s.btnGhost} onClick={reset}>Reset score</button>
        </div>
        <dl className={s.tally}>
          <div><dt>Score</dt><dd>{score} / {asked}</dd></div>
          <div><dt>Streak</dt><dd>{streak}</dd></div>
          <div><dt>Best streak</dt><dd>{best}</dd></div>
        </dl>
        <p className={s.hint}>Keys 1 to 4 answer, Enter goes to the next flag.</p>
      </div>
    </div>
  )
}

// ---- Page -------------------------------------------------------------------

export default function SignalFlags() {
  const [text, setText] = useState('BOOK 1100')
  const groups = useMemo(() => cleanInput(text).slice(0, 6).map((g) => ({ g, items: buildGroup(g.slice(0, 12)) })), [text])

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>International Code of Signals, 1969 edition</p>
        <h1>Signal Flags</h1>
        <p className={s.lede}>The 40 flags and pennants of the international code, with each letter's meaning when it is flown alone. Spell a word as a hoist, or test yourself.</p>
        <nav className={s.nav} aria-label="Sections">
          <a href="#letters">I. Letters</a>
          <a href="#pennants">II. Pennants</a>
          <a href="#hoist">III. Hoist</a>
          <a href="#quiz">IV. Quiz</a>
        </nav>
      </header>

      <section id="letters" className={s.section} aria-labelledby="h-letters">
        <div className={s.secHead}>
          <h2 id="h-letters"><span>Plate I</span>Alphabetical flags</h2>
          <p>Single-letter signals are for urgent, important or very common messages. The hoist is the edge at the mast; the fly is the free edge.</p>
        </div>
        <ol className={s.plate}>
          {LETTERS.map((f) => (
            <li key={f.id} className={s.entry}>
              <Flag id={f.id} height={64} className={s.entryFlag} />
              <div>
                <p className={s.name}><b>{f.id}</b>{f.name}</p>
                <p className={s.meaning}>{f.meaning}</p>
                {f.note && <p className={s.note}>{f.note}</p>}
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section id="pennants" className={s.section} aria-labelledby="h-pennants">
        <div className={s.secHead}>
          <h2 id="h-pennants"><span>Plate II</span>Numeral pennants, answering pennant, substitutes</h2>
          <p>Figures are tapered pennants. The code word under each is how the figure is spoken by radio.</p>
        </div>
        <ol className={s.numerals}>
          {NUMERALS.map((f) => (
            <li key={f.id}>
              <Flag id={f.id} height={44} />
              <p className={s.name}><b>{f.id}</b>{f.name}</p>
            </li>
          ))}
        </ol>
        <div className={s.specials}>
          <div className={s.special}>
            <Flag id="ANS" height={50} />
            <div>
              <p className={s.name}><b>Code</b>{ANSWER.name}</p>
              <p className={s.meaning}>{ANSWER.meaning}</p>
              <p className={s.note}>{ANSWER.note}</p>
            </div>
          </div>
          {SUBS.map((f) => (
            <div key={f.id} className={s.special}>
              <Flag id={f.id} height={50} />
              <div>
                <p className={s.name}><b>{f.id.replace('S', 'Sub ')}</b>{f.name}</p>
                <p className={s.meaning}>{f.meaning}</p>
              </div>
            </div>
          ))}
        </div>
        <div className={s.rule}>
          <h3>How substitutes work</h3>
          <p>A ship carries one set of flags, so a repeated letter or figure in the same hoist is shown with a substitute. The first substitute repeats the uppermost flag of the class (letters or numerals) immediately above it, the second repeats the second flag, and the third repeats the third, counting from the top. No substitute is used more than once in a group.</p>
          <p>Example from the code: the number 1100 is hoisted as 1, first substitute, 0, third substitute.</p>
        </div>
      </section>

      <section id="hoist" className={s.section} aria-labelledby="h-hoist">
        <div className={s.secHead}>
          <h2 id="h-hoist"><span>Plate III</span>Make a hoist</h2>
          <p>Letters and figures read from the top down. A space starts a new hoist; a full stop between figures is the answering pennant.</p>
        </div>
        <label className={s.field}>
          <span>Signal</span>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={40} spellCheck={false} autoCapitalize="characters" autoComplete="off" />
        </label>
        <div className={s.examples}>
          <span>Try</span>
          {['BOOK 1100', 'NC', 'MAYDAY', 'COFFEE', '12.5', 'UW'].map((ex) => (
            <button key={ex} type="button" className={s.chip} onClick={() => setText(ex)}>{ex}</button>
          ))}
        </div>
        {groups.length === 0 ? (
          <p className={s.empty}>Type letters A to Z or figures 0 to 9.</p>
        ) : (
          <div className={s.hoists}>
            {groups.map(({ g, items }, gi) => (
              <div key={`${g}-${gi}`} className={s.group}>
                <Hoist items={items} label={g} />
                <ol className={s.legend}>
                  {items.map((it, i) => <li key={i} className={it.extra ? s.extra : it.repeats ? s.sub : ''}>{describe(it)}</li>)}
                </ol>
              </div>
            ))}
          </div>
        )}
        {groups.some(({ items }) => items.some((it) => it.extra)) && (
          <p className={s.note}>A repeat that no substitute can cover needs a second flag of the same kind from another set.</p>
        )}
        {groups.length === 1 && /^[A-Z]$/.test(groups[0].g) && (
          <p className={s.note}>Flown alone, {groups[0].g} means: {byId(groups[0].g).meaning}</p>
        )}
      </section>

      <section id="quiz" className={s.section} aria-labelledby="h-quiz">
        <div className={s.secHead}>
          <h2 id="h-quiz"><span>Plate IV</span>Quiz</h2>
          <p>One flag at a time, letters and numerals mixed. Your best streak is kept on this device.</p>
        </div>
        <Quiz />
      </section>

      <footer className={s.foot}>
        <p>Meanings and designs follow the <a href={PUB102} target="_blank" rel="noreferrer">International Code of Signals, Pub. 102</a> (US National Geospatial-Intelligence Agency, 1969 edition, revised 2003), cross-checked against <a href={WIKI} target="_blank" rel="noreferrer">International maritime signal flags</a> on Wikipedia. Flag drawings are made for this page. Navies use further pennants and a fourth substitute that are not part of the international code.</p>
      </footer>
    </main>
  )
}
