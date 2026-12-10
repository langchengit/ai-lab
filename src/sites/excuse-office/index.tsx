import { useEffect, useState } from 'react'
import s from './excuse-office.module.css'

const SITUATIONS = {
  late: { label: 'Late arrival', open: 'I arrived late because', fix: 'I will leave ten minutes earlier until further notice.' },
  deadline: { label: 'Missed deadline', open: 'The work was not delivered on time because', fix: 'The work is mostly done and needs only its final third.' },
  party: { label: 'Did not attend', open: 'I could not attend because', fix: 'Please pass on my regrets and save me one item from the snack table.' },
  reply: { label: 'Slow reply', open: 'I did not reply sooner because', fix: 'I have now read your message twice and agree with most of it.' },
  birthday: { label: 'Forgot a birthday', open: 'I missed the birthday because', fix: 'A card is in the post, in the sense that I intend to buy one.' },
  homework: { label: 'Homework not done', open: 'The assignment is not complete because', fix: 'I am prepared to describe the assignment from memory.' },
  dishes: { label: 'Dishes not done', open: 'The dishes remain in the sink because', fix: 'They are soaking, which is a recognised stage of washing.' },
} as const
type Sit = keyof typeof SITUATIONS

const CAUSES = [
  'a pigeon got into the kitchen and would not take the hint',
  'my phone installed an update and came back in Portuguese',
  'the lift stopped between the third and fourth floors for forty minutes',
  'a door that has never locked before chose that morning to lock',
  "my neighbour's car alarm went off and someone had to keep an eye on it",
  'I read 14:00 as 4:00 and committed to it fully',
  'a delivery driver needed my signature, then my help, then my opinion',
  'I lost a shoe inside my own flat',
  'I was stuck behind a parade that no one had told me about',
  'the cat fell asleep on my keyboard and I did not have the heart to move her',
  'my landlord picked that moment to test the water shut-off',
  'I was on hold with the bank and could not risk losing my place in the queue',
  'the toaster tripped the fuse and took the router with it',
  'I got into a conversation with a stranger about soup that I could not politely end',
  'my umbrella turned inside out and I had to walk home to get the other one',
  'a goose was standing in the middle of the path and showed no sign of moving',
]
const FACTORS = [
  'By the time the matter was resolved, the moment had passed.',
  'Each attempt to fix the situation made the original problem larger.',
  'Witnesses are available on request.',
  'I have kept the receipt.',
  'Photographs exist but are not flattering to anyone involved.',
  'I acted in good faith throughout.',
  'At no point was I enjoying myself.',
  'I considered calling, but my phone was part of the problem.',
  'The incident has been reported to the relevant goose.',
  'I have since bought a second alarm clock as a precaution.',
]
const OUTCOMES = [
  { text: 'Approved', weight: 6, cls: 'ok' },
  { text: 'Under review', weight: 3, cls: 'wait' },
  { text: 'Returned: see attached', weight: 2, cls: 'no' },
  { text: 'Approved with sighs', weight: 2, cls: 'ok' },
]

const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]
const pickOutcome = () => {
  const total = OUTCOMES.reduce((t, o) => t + o.weight, 0)
  let r = Math.random() * total
  for (const o of OUTCOMES) { r -= o.weight; if (r < 0) return o }
  return OUTCOMES[0]
}

interface Excuse { cause: string; factors: [string, string]; outcome: (typeof OUTCOMES)[number]; ref: string; n: number }

function makeExcuse(n: number): Excuse {
  const f1 = pick(FACTORS)
  let f2 = pick(FACTORS)
  while (f2 === f1) f2 = pick(FACTORS)
  const ref = `EX-${String(Math.floor(Math.random() * 9000) + 1000)}-${String.fromCharCode(65 + Math.floor(Math.random() * 26))}`
  return { cause: pick(CAUSES), factors: [f1, f2], outcome: pickOutcome(), ref, n }
}

const todayISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const longDate = (iso: string) => {
  const d = new Date(iso + 'T12:00:00')
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
}

export default function ExcuseOffice() {
  const [name, setName] = useState('')
  const [sit, setSit] = useState<Sit>('late')
  const [date, setDate] = useState('')
  const [ex, setEx] = useState<Excuse | null>(null)
  const [copied, setCopied] = useState(false)

  // random parts are made after mount so the first render matches on every load
  useEffect(() => {
    setDate(todayISO())
    setEx(makeExcuse(1))
  }, [])

  const S = SITUATIONS[sit]
  const statement = ex ? `${S.open} ${ex.cause}. ${ex.factors[0]} ${ex.factors[1]} ${S.fix}` : ''
  const file = () => setEx((e) => makeExcuse((e?.n ?? 0) + 1))
  const copy = () => {
    void navigator.clipboard?.writeText(statement).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    })
  }

  return (
    <div className={s.page}>
      <div className={s.form}>
        <header className={s.top}>
          <div className={s.dept}>
            <span>Office of Reasonable Excuses</span>
            <span>Department of Minor Lapses</span>
          </div>
          <div className={s.formno}>
            <b>Form EX-7</b>
            <span>Rev. 12/2026</span>
          </div>
        </header>
        <h1 className={s.title}>Statement of excuse</h1>
        <p className={s.instr}>Complete parts 1 to 3. Part 4 is filled in by the office. Press File to receive a new statement.</p>

        <section className={s.part}>
          <h2><span>Part 1</span> Applicant</h2>
          <div className={s.fields}>
            <label className={s.field}>
              <span>1a. Full name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={40} />
            </label>
            <label className={s.field}>
              <span>1b. Date of incident</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          </div>
        </section>

        <section className={s.part}>
          <h2><span>Part 2</span> Nature of lapse <em>(tick one)</em></h2>
          <div className={s.boxes} role="radiogroup" aria-label="Nature of lapse">
            {(Object.keys(SITUATIONS) as Sit[]).map((k) => (
              <label key={k} className={s.box}>
                <input type="radio" name="sit" checked={sit === k} onChange={() => setSit(k)} />
                <span className={s.tick} aria-hidden="true">{sit === k ? '×' : ''}</span>
                {SITUATIONS[k].label}
              </label>
            ))}
          </div>
        </section>

        <section className={s.part}>
          <h2><span>Part 3</span> Statement</h2>
          <div className={s.typed} aria-live="polite">
            {ex && (
              <>
                <p><b>3a. Cause.</b> {S.open} {ex.cause}.</p>
                <p><b>3b. Mitigating factors.</b> {ex.factors[0]} {ex.factors[1]}</p>
                <p><b>3c. Corrective action.</b> {S.fix}</p>
              </>
            )}
          </div>
          <div className={s.sign}>
            <div>
              <span className={s.sig}>{name || ' '}</span>
              <span className={s.under}>Signature of applicant</span>
            </div>
            <div>
              <span className={s.sig}>{date ? longDate(date) : ' '}</span>
              <span className={s.under}>Date</span>
            </div>
          </div>
        </section>

        <section className={`${s.part} ${s.office}`}>
          <h2><span>Part 4</span> For office use only</h2>
          <div className={s.officeRow}>
            <dl>
              <div><dt>Reference</dt><dd>{ex?.ref ?? ''}</dd></div>
              <div><dt>Statements filed today</dt><dd>{ex?.n ?? 0}</dd></div>
            </dl>
            {ex && (
              <div key={ex.ref} className={`${s.stamp} ${s[ex.outcome.cls]}`} aria-label={`Stamp: ${ex.outcome.text}`}>
                <span className={s.stampTop}>Excuse office</span>
                <span className={s.stampMain}>{ex.outcome.text}</span>
                <span className={s.stampDate}>{date ? longDate(date) : ''}</span>
              </div>
            )}
          </div>
        </section>

        <footer className={s.actions}>
          <button type="button" className={s.primary} onClick={file}>File a new statement</button>
          <button type="button" onClick={copy}>{copied ? 'Copied' : 'Copy statement'}</button>
          <button type="button" onClick={() => window.print()}>Print</button>
        </footer>
      </div>
      <p className={s.disclaimer}>For entertainment. The office accepts no liability for excuses used on employers, teachers or geese.</p>
    </div>
  )
}
