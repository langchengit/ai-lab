import s from './handover-2027.module.css'

interface Link { t: string; u: string }
interface Office { body: string; from: string; to: string; term: string; notes: string[]; links: Link[] }

const OFFICES: Office[] = [
  {
    body: 'Council of the European Union, rotating presidency', from: 'Ireland', to: 'Lithuania', term: '1 January to 30 June 2027',
    notes: [
      'Lithuania chairs the Council\'s meetings for six months. It is the country\'s second turn; the first was the second half of 2013. It shares a trio programme with Ireland, which held the chair before it, and Greece, which takes over in July.',
      'Its stated priorities are security and defence, enlargement, competitiveness, preparedness, and social security. An informal meeting of justice and home affairs ministers is planned in Vilnius for 28 and 29 January.',
    ],
    links: [
      { t: 'LRT, Lithuania\'s 2027 presidency agenda', u: 'https://www.lrt.lt/en/news-in-english/19/3140295/eu-security-and-ukraine-s-accession-to-top-lithuania-s-2027-presidency-agenda' },
      { t: 'European Pravda, December 10, 2026', u: 'https://www.eurointegration.com.ua/eng/news/2026/12/10/7251867/' },
      { t: 'Lithuanian Ministry of Social Security and Labour', u: 'https://sumin.lrv.lt/en/sector-activities/other-activities/other-activities-eu-affairs/presidency-of-the-eu-council' },
    ],
  },
  {
    body: 'Organization for Security and Co-operation in Europe, chair', from: 'Switzerland', to: 'Norway', term: 'Calendar year 2027',
    notes: [
      'The 57 participating states could not agree on a 2027 chair for months. Cyprus and Georgia had both sought it. On December 26 in Vienna they agreed a package for four years: Norway in 2027, Azerbaijan in 2028, Austria in 2029 and Armenia in 2030.',
      'The Permanent Council\'s decision still has to be approved formally by foreign ministers.',
    ],
    links: [
      { t: 'Al Jazeera, December 26, 2026', u: 'https://www.aljazeera.com/news/2026/12/26/how-europes-security-organisation-narrowly-avoided-a-breakdown' },
      { t: 'Euronews, December 27, 2026', u: 'https://euronews.com/2026/12/27/osce-reaches-deal-for-future-chairmanship-after-diplomatic-deadlock' },
      { t: 'LIGA.net', u: 'https://news.liga.net/en/politics/news/the-osce-agreed-on-the-chairmanship-for-the-coming-years-after-being-unable-to-reach-an-agreement-for-a-long-time' },
    ],
  },
  {
    body: 'Group of Seven, presidency', from: 'France', to: 'United States', term: 'Calendar year 2027',
    notes: [
      'The G7 presidency runs by calendar year, so France\'s year, which included the Evian summit, ends tonight. The United States hosts the group in 2027.',
      'The G20 works differently: its presidency changes hands in December, after each year\'s summit. A Congressional Research Service report says the United Kingdom hosts the G20 in 2027.',
    ],
    links: [
      { t: 'Congressional Research Service, U.S. participation in the G7 and the G20', u: 'https://www.everycrsreport.com/files/2026-11-04_R40977_5b77624b091e5f2cbe2d28c9dc42fcc4e78a395d.html' },
      { t: 'French Treasury, France\'s G7 presidency in 2026', u: 'https://www.tresor.economie.gouv.fr/tresor-international/france-s-g7-presidency-in-2026' },
    ],
  },
  {
    body: 'European Capital of Culture', from: 'Oulu and Trenčín', to: 'Liepāja and Évora', term: 'Calendar year 2027',
    notes: [
      'Two cities hold the title for the year: Liepāja on Latvia\'s Baltic coast, Latvia\'s second after Riga in 2014, and Évora in Portugal\'s Alentejo, after Lisbon, Porto and Guimarães.',
    ],
    links: [
      { t: 'European Commission, Latvia and Portugal', u: 'https://culture.ec.europa.eu/latvia-and-portugal' },
      { t: 'LSM, Liepāja will be European Capital of Culture 2027', u: 'https://eng.lsm.lv/article/culture/culture/liepaja-will-be-european-capital-of-culture-2027.a455519/' },
      { t: 'Travel Tomorrow on both cities', u: 'https://traveltomorrow.com/evora-and-liepaja-prepare-to-become-european-capitals-of-culture-in-2027/' },
    ],
  },
]

// UN Security Council membership on 1 January 2027
type Seat = { name: string; kind: 'perm' | 'stay' | 'new' }
const SEATS: Seat[] = [
  ...['China', 'France', 'Russia', 'United Kingdom', 'United States'].map((name) => ({ name, kind: 'perm' as const })),
  ...['Bahrain', 'Colombia', 'DR Congo', 'Latvia', 'Liberia'].map((name) => ({ name, kind: 'stay' as const })),
  ...['Austria', 'Kyrgyzstan', 'Portugal', 'Trinidad and Tobago', 'Zimbabwe'].map((name) => ({ name, kind: 'new' as const })),
]
const LEAVING = ['Denmark', 'Greece', 'Pakistan', 'Panama', 'Somalia']

function Horseshoe() {
  // the Council sits at a horseshoe table; seats go round it in alphabetical order
  const cx = 350, cy = 340, r = 170
  const order = [...SEATS].sort((a, b) => a.name.localeCompare(b.name))
  return (
    <svg className={s.horse} viewBox="0 0 700 380" role="img" aria-label="Fifteen seats of the Security Council in 2027: five permanent, five staying for a second year, five new">
      <path d={`M ${cx - r + 26} ${cy} A ${r - 26} ${r - 26} 0 0 1 ${cx + r - 26} ${cy}`} fill="none" stroke="#1a1a1a" strokeWidth="18" />
      <path d={`M ${cx - r + 26} ${cy} A ${r - 26} ${r - 26} 0 0 1 ${cx + r - 26} ${cy}`} fill="none" stroke="#f4efe3" strokeWidth="14" />
      {order.map((st, k) => {
        const a = Math.PI - (k / (order.length - 1)) * Math.PI
        const x = cx + Math.cos(a) * r, y = cy - Math.sin(a) * r
        const lx = cx + Math.cos(a) * (r + 20), ly = cy - Math.sin(a) * (r + 20)
        const deg = (-a * 180) / Math.PI
        const right = Math.cos(a) >= 0
        return (
          <g key={st.name}>
            <circle cx={x} cy={y} r="10" className={s['seat_' + st.kind]} />
            <text x={lx} y={ly} dy="4" textAnchor={right ? 'start' : 'end'} transform={`rotate(${right ? deg : deg + 180} ${lx} ${ly})`} className={s.seatName}>{st.name}</text>
          </g>
        )
      })}
      <text x={cx} y={cy + 30} textAnchor="middle" className={s.svgCap}>Security Council, 1 January 2027</text>
    </svg>
  )
}

export default function Handover2027() {
  return (
    <main className={s.page}>
      <header className={s.mast}>
        <p className={s.date}>Thursday, December 31, 2026</p>
        <h1 className={s.title}>Handover Day</h1>
        <p className={s.dek}>At midnight a set of international chairs and seats change hands. This is who leaves, who takes over, and for how long.</p>
      </header>

      <section className={s.unsc} aria-labelledby="unsc">
        <h2 id="unsc" className={s.h2}>United Nations Security Council: five new members</h2>
        <div className={s.unscGrid}>
          <Horseshoe />
          <div>
            <p>The General Assembly elected Austria, Kyrgyzstan, Portugal, Trinidad and Tobago, and Zimbabwe in June for two-year terms that start tomorrow and end on December 31, 2028. Kyrgyzstan, which beat the Philippines for an Asia-Pacific seat, has never sat on the Council before. Germany ran for a Western seat and lost.</p>
            <p>Leaving tonight: {LEAVING.join(', ')}.</p>
            <ul className={s.key}>
              <li><span className={s.k_perm} /> Permanent</li>
              <li><span className={s.k_stay} /> Elected for 2026–27</li>
              <li><span className={s.k_new} /> Elected for 2027–28</li>
            </ul>
            <p className={s.src}>Sources: <a href="https://news.un.org/en/story/2026/06/1167636">UN News, June 2026</a> · <a href="https://www.ungeneva.org/en/news-media/news/2026/06/119290/kyrgyzstan-wins-seat-un-security-council-first-time-ever">UN Geneva</a> · <a href="https://passblue.com/2026/06/03/five-new-countries-elected-to-the-un-security-councils-2027-28-term/">PassBlue, June 3, 2026</a></p>
          </div>
        </div>
      </section>

      <section aria-labelledby="chairs">
        <h2 id="chairs" className={s.h2}>Chairs and titles</h2>
        <table className={s.table}>
          <thead><tr><th scope="col">Office</th><th scope="col">Outgoing</th><th scope="col">Incoming</th><th scope="col">Term</th></tr></thead>
          <tbody>
            {OFFICES.map((o) => (
              <tr key={o.body}><th scope="row">{o.body}</th><td>{o.from}</td><td className={s.inc}>{o.to}</td><td>{o.term}</td></tr>
            ))}
          </tbody>
        </table>
        <div className={s.cols}>
          {OFFICES.map((o) => (
            <article key={o.body} className={s.item}>
              <h3 className={s.h3}>{o.to}</h3>
              <p className={s.office}>{o.body}</p>
              {o.notes.map((n) => <p key={n}>{n}</p>)}
              <p className={s.src}>Sources: {o.links.map((l, i) => <span key={l.u}>{i ? ' · ' : ''}<a href={l.u}>{l.t}</a></span>)}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className={s.foot}>
        <p>Compiled on December 31, 2026 from the reports linked under each item. Oulu (Finland) and Trenčín (Slovakia) held the culture title in 2026. Terms are as announced; dates of particular events can still move.</p>
      </footer>
    </main>
  )
}
