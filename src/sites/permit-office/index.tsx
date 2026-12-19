import { useMemo, useState, type FormEvent } from 'react'
import s from './permit-office.module.css'

const EXAMPLES = [
  'whistle indoors', 'eat cereal for dinner', 'take a nap at 4 pm', 'start a book from the middle', 'own a fourth houseplant',
  'sing in the shower', 'rearrange the living room', 'leave one sock unmatched', 'wear a hat indoors', 'put pineapple on pizza',
  'reply to an email next week', 'skip the gym today', 'name the office printer',
]
const CONDITIONS = [
  'The activity shall not exceed the length of one kettle boiling.',
  'A neighbour must be told, in passing, without making a fuss about it.',
  'Applicant may not describe the activity as a lifestyle.',
  'Permitted on weekdays only, or on weekends if it is raining.',
  'One (1) witness is required. The witness may be a cat.',
  'The activity is to be carried out at a reasonable volume, as judged by the nearest wall.',
  'Applicant must stop if anyone says "really?" more than twice.',
  'Not valid within 30 metres of a parent or guardian.',
  'This permit must be kept on the person, folded no more than three times.',
  'The activity must be finished before anyone asks how long it will take.',
  'Applicant accepts that it will be mentioned at the next family gathering.',
  'Valid for indoor use. Outdoor use requires Form 12-B (lost).',
  'A short pause is to be observed beforehand, as if considering it.',
  'No photographs. If photographs are taken, no captions.',
  'The applicant shall not ask for a second permit to cancel this one.',
  'Snacks are permitted but must not be the point.',
  'If the activity is enjoyed, this shall not be admitted in writing.',
  'Permit lapses automatically if the applicant explains it at length.',
  'Applicant must tidy up afterwards to a standard that would pass a quick look.',
  'Applicant agrees to deny everything if asked by a colleague.',
]
const FEES = ['2 paperclips', 'one good biscuit', '40 pence in coppers', 'a firm handshake', '3 minutes of silence', 'one unused stamp', 'a compliment for the clerk', 'nil (waived for good conduct)']
const OFFICERS = ['Clerk 4', 'Deputy Registrar', 'Night Desk', 'Assistant to the Assistant', 'Counter B', 'Duty Officer']
const VERDICTS = [
  { word: 'APPROVED', note: 'The activity may proceed under the conditions below.', tone: 'ok' },
  { word: 'APPROVED', note: 'The activity may proceed under the conditions below.', tone: 'ok' },
  { word: 'APPROVED IN PART', note: 'The first half of the activity is approved. The second half is under review.', tone: 'part' },
  { word: 'REFERRED', note: 'This application has been referred to the Subcommittee on Small Things, which meets in March.', tone: 'ref' },
] as const

function hash(t: string) {
  let h = 2166136261
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}
function rng(seed: number) {
  let t = seed
  return () => { t = (t + 0x6d2b79f5) >>> 0; let x = Math.imul(t ^ (t >>> 15), t | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296 }
}
const clean = (t: string) => t.trim().replace(/\s+/g, ' ').replace(/^to\s+/i, '').replace(/[.!?]+$/, '').slice(0, 80)

export default function PermitOffice() {
  const [name, setName] = useState('')
  const [what, setWhat] = useState('')
  const [filed, setFiled] = useState<{ name: string; what: string; at: Date } | null>(null)

  const permit = useMemo(() => {
    if (!filed) return null
    const key = filed.what.toLowerCase()
    const r = rng(hash(key))
    const pool = [...CONDITIONS]
    const conds: string[] = []
    const k = 3 + Math.floor(r() * 2)
    for (let i = 0; i < k; i++) conds.push(pool.splice(Math.floor(r() * pool.length), 1)[0])
    const verdict = VERDICTS[Math.floor(r() * VERDICTS.length)]
    const no = `${String(hash(key) % 900 + 100)}-${String.fromCharCode(65 + Math.floor(r() * 26))}${String.fromCharCode(65 + Math.floor(r() * 26))}-${String(Math.floor(r() * 9000) + 1000)}`
    const days = [1, 7, 14, 30, 365][Math.floor(r() * 5)]
    const until = new Date(filed.at.getTime() + days * 86400000)
    return { conds, verdict, no, fee: FEES[Math.floor(r() * FEES.length)], officer: OFFICERS[Math.floor(r() * OFFICERS.length)], until, days, tilt: Math.round((r() * 16 - 8) * 10) / 10, sx: 45 + r() * 18, sy: 22 + r() * 26 }
  }, [filed])

  const submit = (e?: FormEvent) => {
    e?.preventDefault()
    const w = clean(what)
    if (!w) return
    setFiled({ name: name.trim().slice(0, 40) || 'The applicant', what: w, at: new Date() })
  }
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Department of Everyday Conduct · Counter open</p>
        <h1 className={s.title}>Permit Office</h1>
        <p className={s.lede}>Apply for permission to do something small. The office will consider it, set some conditions, charge a fee and stamp it. The same request always gets the same answer.</p>
      </header>

      <form className={s.form} onSubmit={submit}>
        <label className={s.field}><span>Applicant’s name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" maxLength={40} /></label>
        <label className={s.field}><span>Permission sought to…</span><input value={what} onChange={(e) => setWhat(e.target.value)} placeholder="whistle indoors" maxLength={80} required /></label>
        <button type="submit" className={s.file}>File the form</button>
        <div className={s.examples}>
          <span>Or try:</span>
          {EXAMPLES.slice(0, 7).map((ex) => <button key={ex} type="button" onClick={() => { setWhat(ex); setFiled({ name: name.trim().slice(0, 40) || 'The applicant', what: ex, at: new Date() }) }}>{ex}</button>)}
        </div>
      </form>

      {filed && permit && (
        <article className={s.sheet} aria-live="polite">
          <div className={s.band}>
            <span>Form 7-C · Permit for a minor activity</span>
            <span>No. {permit.no}</span>
          </div>
          <dl className={s.grid}>
            <div className={s.wide}><dt>1. Applicant</dt><dd>{filed.name}</dd></div>
            <div className={s.wide}><dt>2. Activity applied for</dt><dd>To {filed.what}</dd></div>
            <div><dt>3. Received</dt><dd>{fmt(filed.at)}</dd></div>
            <div><dt>4. Valid until</dt><dd>{permit.verdict.tone === 'ref' ? 'Not yet valid' : `${fmt(permit.until)} (${permit.days} day${permit.days === 1 ? '' : 's'})`}</dd></div>
            <div><dt>5. Fee</dt><dd>{permit.fee}</dd></div>
            <div><dt>6. Processed by</dt><dd>{permit.officer}</dd></div>
          </dl>
          <section className={s.conds}>
            <h2>7. Decision</h2>
            <p>{permit.verdict.note}</p>
            <h2>8. Conditions</h2>
            <ol>{permit.conds.map((c) => <li key={c}>{c}</li>)}</ol>
          </section>
          <div className={s.sign}>
            <span>Signed for the Department</span>
            <svg viewBox="0 0 200 50" aria-hidden="true"><path d={`M6 34 C 30 ${10 + (permit.no.charCodeAt(5) % 20)}, 46 44, 70 26 S 110 ${12 + (permit.no.charCodeAt(6) % 20)}, 130 30 S 170 20, 194 24`} fill="none" stroke="#1b2a4a" strokeWidth="2" /></svg>
          </div>
          <svg className={s.stamp} data-tone={permit.verdict.tone} viewBox="0 0 260 120" style={{ left: `${permit.sx}%`, top: `${permit.sy}%`, transform: `translate(-50%, -50%) rotate(${permit.tilt}deg)` }} aria-label={`Stamped ${permit.verdict.word}`} role="img">
            <defs>
              <filter id="po-ink"><feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed={permit.no.charCodeAt(4)} /><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.3 1.55" /><feComposite in="SourceGraphic" operator="in" /></filter>
            </defs>
            <g filter="url(#po-ink)">
              <rect x="6" y="6" width="248" height="108" fill="none" stroke="currentColor" strokeWidth="7" />
              <rect x="16" y="16" width="228" height="88" fill="none" stroke="currentColor" strokeWidth="2" />
              <text x="130" y={permit.verdict.word.length > 9 ? 66 : 72} textAnchor="middle" fontSize={permit.verdict.word.length > 9 ? 30 : 40} fill="currentColor" className={s.stampText} textLength={permit.verdict.word.length > 9 ? 212 : undefined} lengthAdjust="spacingAndGlyphs">{permit.verdict.word}</text>
              <text x="130" y="94" textAnchor="middle" fontSize="12" fill="currentColor" className={s.stampSmall}>{fmt(filed.at).toUpperCase()}</text>
            </g>
          </svg>
          <p className={s.carbon}>White copy: applicant. Pink copy: department. Yellow copy: lost.</p>
        </article>
      )}
      {filed && (
        <div className={s.after}>
          <button type="button" onClick={() => window.print()}>Print the permit</button>
          <button type="button" onClick={() => { setFiled(null); setWhat('') }}>New application</button>
        </div>
      )}
    </main>
  )
}
