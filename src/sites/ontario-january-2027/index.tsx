import { useEffect, useState } from 'react'
import s from './ontario-january-2027.module.css'

interface Notice { n: string; head: string; body: string[]; who: string; links: { t: string; u: string }[] }
const NOTICES: Notice[] = [
  {
    n: '1', head: 'Solo drivers can use HOV lanes outside rush hours',
    body: [
      'From January 1, the carpool rule on provincial highway HOV lanes applies during peak hours only. Outside them, a car with one person in it can use the lane.',
      'News reports give the restricted hours as 6 to 10 a.m. and 2 to 8 p.m. on weekdays. Trucks longer than 6.5 m stay out of HOV lanes at all times, and HOT lane permits still work during restricted hours. Until December 31, driving alone in an HOV lane is still an offence.',
    ],
    who: 'Ministry of Transportation, announced November 25, 2026',
    links: [{ t: 'ontario.ca: high occupancy lanes', u: 'https://www.ontario.ca/page/high-occupancy-toll-hot-lanes' }, { t: 'CP24, November 25, 2026', u: 'https://www.cp24.com/politics/queens-park/2026/11/25/ontario-to-open-hov-lanes-to-single-occupant-vehicles-in-off-peak-hours/' }],
  },
  {
    n: '2', head: 'Slow down and move over for work trucks with amber lights',
    body: [
      'The rule that makes drivers slow down and move over for stopped emergency vehicles and tow trucks now covers stopped work vehicles with flashing amber lights as well, such as highway maintenance and utility trucks.',
      'The penalties are the same as for the existing rule: CAA lists a fine of $400 to $2,000 and three demerit points for a first offence.',
    ],
    who: 'Highway Traffic Act, section 159, as amended',
    links: [{ t: 'ontario.ca/slowdownmoveover', u: 'https://ontario.ca/slowdownmoveover' }, { t: 'CAA: Slow down, move over', u: 'https://caaneo.ca/advocacy-community/safe-driving/slow-down-move-over/' }],
  },
  {
    n: '3', head: 'Rent increase guideline: 1.9 per cent',
    body: [
      'For increases that take effect in 2027, most landlords can raise rent by no more than 1.9 per cent without approval from the Landlord and Tenant Board. The 2026 guideline was 2.1 per cent.',
      'Tenants still get at least 90 days\' written notice, and rent can go up only once every 12 months. Units first occupied after November 15, 2018 are not covered by the guideline.',
    ],
    who: 'Residential Tenancies Act, 2006; Ontario Gazette, July 2026',
    links: [{ t: 'ontario.ca: residential rent increases', u: 'https://ontario.ca/page/residential-rent-increases' }],
  },
  {
    n: '4', head: 'The ban on foreign buyers of homes runs to 2029',
    body: [
      'The federal ban on most non-Canadians buying residential property was due to end on January 1, 2027. Parliament extended it to January 1, 2029; reports put Royal Assent on December 16, 2026.',
      'Budget 2026 proposed an exemption for newly built homes. Whether and when that applies depends on regulations that were not settled at the time of writing.',
    ],
    who: 'Prohibition on the Purchase of Residential Property by Non-Canadians Act (federal)',
    links: [{ t: 'Fasken, November 2026', u: 'https://www.fasken.com/en/knowledge/2026/11/budget-2026-foreign-buyers-ban-extended-to-2029-with-a-proposed-exemption-for-new-homes' }, { t: 'Immigration.ca', u: 'https://immigration.ca/canada-passes-legislation-to-extend-foreign-home-buyer-ban-until-2029/' }],
  },
]

function torontoNow() {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const p = Object.fromEntries(f.formatToParts(new Date()).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, h: Number(p.hour), m: Number(p.minute) }
}

export default function OntarioJanuary2027() {
  const [left, setLeft] = useState('')
  useEffect(() => {
    const tick = () => {
      const t = torontoNow()
      if (t.date >= '2027-01-01') { setLeft('In effect now.'); return }
      const days = Math.round((Date.parse('2027-01-01T00:00:00Z') - Date.parse(t.date + 'T00:00:00Z')) / 864e5)
      const mins = (days * 24 * 60) - (t.h * 60 + t.m)
      const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60)
      setLeft(`${d} days ${h} hours to go, Toronto time.`)
    }
    tick()
    const id = window.setInterval(tick, 30000)
    return () => window.clearInterval(id)
  }, [])

  return (
    <main className={s.page}>
      <header className={s.mast}>
        <p className={s.dateline}>Posted December 28, 2026</p>
        <h1 className={s.title}>January 1, Ontario</h1>
        <p className={s.sub}>Four rules that change for drivers, tenants and home buyers when the year turns. {left}</p>
      </header>
      <ol className={s.list}>
        {NOTICES.map((x) => (
          <li key={x.n} className={s.notice}>
            <span className={s.num} aria-hidden="true">{x.n}</span>
            <div>
              <h2 className={s.h2}>{x.head}</h2>
              {x.body.map((b, i) => <p key={i} className={s.p}>{b}</p>)}
              <p className={s.who}>{x.who}</p>
              <p className={s.links}>Sources: {x.links.map((l, i) => <span key={l.u}>{i ? ' · ' : ''}<a href={l.u}>{l.t}</a></span>)}</p>
            </div>
          </li>
        ))}
      </ol>
      <footer className={s.foot}>
        <p>Federal payroll and tax figures for 2027 are on <a href="/pay-stub-2027">Pay Stub 2027</a>. This page was written from the linked government pages and news reports on the date above. Check the official page before you rely on a detail.</p>
      </footer>
    </main>
  )
}
