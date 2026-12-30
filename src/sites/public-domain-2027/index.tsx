import { useId, useState } from 'react'
import s from './public-domain-2027.module.css'

const DUKE = 'https://cspd.law.duke.edu/publicdomainday/2027'
const STEREO = 'https://stereogum.com/2640288/as-time-goes-by-minnie-the-moocher-more-famous-songs-enter-the-public-domain-in-2027/news'
const WIKI = 'https://www.wikiwand.com/en/articles/2027_in_public_domain'
const IPO = 'https://ipo.blog.gov.uk/2025/03/06/a-bear-of-very-little-copyright-winnie-the-poohs-journey-into-the-public-domain'

interface Entry { title: string; by: string; note?: string; src: string; srcName: string }

const BOOKS: Entry[] = [
  { title: 'The Good Earth', by: 'Pearl S. Buck', src: DUKE, srcName: 'Duke CSPD' },
  { title: 'The Waves', by: 'Virginia Woolf', src: DUKE, srcName: 'Duke CSPD' },
  { title: 'Sanctuary', by: 'William Faulkner', src: DUKE, srcName: 'Duke CSPD' },
  { title: 'The Joy of Cooking', by: 'Irma S. Rombauer', note: 'First edition only', src: DUKE, srcName: 'Duke CSPD' },
  { title: 'Histoire de Babar', by: 'Jean de Brunhoff', src: DUKE, srcName: 'Duke CSPD' },
  { title: 'The Glass Key', by: 'Dashiell Hammett', src: DUKE, srcName: 'Duke CSPD' },
  { title: 'The Sittaford Mystery', by: 'Agatha Christie', note: 'US only. Protected in life+70 countries until 2047', src: DUKE, srcName: 'Duke CSPD' },
  { title: 'Death and Taxes', by: 'Dorothy Parker', src: 'https://copyrightlately.com/public-domain-2027/', srcName: 'Copyright Lately' },
]

const FILMS: Entry[] = [
  { title: 'Dracula', by: 'Universal, directed by Tod Browning', note: 'The novel was already free', src: DUKE, srcName: 'Duke CSPD' },
  { title: 'Frankenstein', by: 'Universal', note: 'The novel was already free', src: DUKE, srcName: 'Duke CSPD' },
  { title: 'Dr. Jekyll and Mr. Hyde', by: '1931 film', src: DUKE, srcName: 'Duke CSPD' },
  { title: 'City Lights', by: 'Charlie Chaplin', src: DUKE, srcName: 'Duke CSPD' },
  { title: 'M', by: 'Fritz Lang', src: DUKE, srcName: 'Duke CSPD' },
  { title: 'The Public Enemy', by: 'William A. Wellman', src: DUKE, srcName: 'Duke CSPD' },
]

const SONGS: Entry[] = [
  { title: 'As Time Goes By', by: 'Herman Hupfeld', note: 'Later sung in Casablanca', src: STEREO, srcName: 'Stereogum' },
  { title: 'Minnie the Moocher', by: 'Cab Calloway, Clarence Gaskill, Irving Mills', src: STEREO, srcName: 'Stereogum' },
  { title: 'Mood Indigo', by: 'Duke Ellington, Barney Bigard, Irving Mills', note: 'Sheet music published 1931', src: DUKE, srcName: 'Duke CSPD' },
  { title: 'All of Me', by: '1931 song', src: DUKE, srcName: 'Duke CSPD' },
  { title: 'Goodnight, Sweetheart', by: '1931 song', src: DUKE, srcName: 'Duke CSPD' },
  { title: 'Life Is Just a Bowl of Cherries', by: '1931 song', src: STEREO, srcName: 'Stereogum' },
  { title: 'Piano Concerto for the Left Hand', by: 'Maurice Ravel', src: DUKE, srcName: 'Duke CSPD' },
]

const RECORDINGS: Entry[] = [
  { title: 'Heebie Jeebies', by: 'Louis Armstrong and His Hot Five', src: STEREO, srcName: 'Stereogum' },
  { title: 'Bye Bye, Blackbird', by: 'Gene Austin', src: STEREO, srcName: 'Stereogum' },
]

interface Person { name: string; what: string; src: string }
const DIED_1956: Person[] = [
  { name: 'Bertolt Brecht', what: 'Playwright', src: WIKI },
  { name: 'A. A. Milne', what: 'Author of the Winnie-the-Pooh stories', src: IPO },
  { name: 'Walter de la Mare', what: 'Poet', src: WIKI },
  { name: 'Jackson Pollock', what: 'Painter', src: WIKI },
  { name: 'Alex Raymond', what: 'Comic strip artist', src: WIKI },
  { name: 'Michael Ventris', what: 'Deciphered Linear B', src: WIKI },
  { name: 'Irène Joliot-Curie', what: 'Chemist', src: WIKI },
  { name: 'Giovanni Papini', what: 'Writer', src: WIKI },
]
const DIED_1976: Person[] = [
  { name: 'Agatha Christie', what: 'Crime novelist', src: WIKI },
  { name: 'Benjamin Britten', what: 'Composer', src: WIKI },
  { name: 'Fritz Lang', what: 'Film director', src: WIKI },
  { name: 'Man Ray', what: 'Surrealist artist', src: WIKI },
  { name: 'Mark Tobey', what: 'Painter', src: WIKI },
]

type Place = 'us' | 'eu' | 'ca' | 'l50'
type UsKind = 'pub' | 'rec' | 'new'
const PLACES: { id: Place; name: string; rule: string }[] = [
  { id: 'us', name: 'United States', rule: 'Publication year' },
  { id: 'eu', name: 'EU and UK', rule: 'Life + 70' },
  { id: 'ca', name: 'Canada', rule: 'Life + 70 since 2022' },
  { id: 'l50', name: 'Life + 50 countries', rule: 'e.g. China, New Zealand' },
]
const US_KINDS: { id: UsKind; label: string; year: string }[] = [
  { id: 'pub', label: 'Book, film, song or art published before 1978', year: 'Year published' },
  { id: 'rec', label: 'Sound recording published before 1972', year: 'Year published' },
  { id: 'new', label: 'Work made in 1978 or later by a named person', year: 'Year the creator died' },
]

interface Verdict { free: number | null; note: string }
function verdict(place: Place, kind: UsKind, y: number): Verdict {
  if (place === 'us') {
    if (kind === 'pub') {
      if (y > 1977) return { free: null, note: 'Works from 1978 on are counted from the creator\'s death. Pick the third option.' }
      return { free: y + 96, note: `Published works from before 1978 last 95 years from publication, if they met the old notice and renewal rules. Many from before 1964 were never renewed and went free long ago.` }
    }
    if (kind === 'rec') {
      if (y > 1972) return { free: null, note: 'Recordings from 1972 on follow the normal federal terms.' }
      if (y <= 1922) return { free: 2022, note: 'Every recording from before 1923 went free on 1 January 2022.' }
      if (y <= 1946) return { free: y + 101, note: 'Recordings published from 1923 to 1946 get 100 years.' }
      if (y <= 1956) return { free: y + 111, note: 'Recordings published from 1947 to 1956 get 110 years.' }
      return { free: 2067, note: 'Recordings from 1957 to 15 February 1972 all go free together on 15 February 2067.' }
    }
    return { free: y + 71, note: 'Life of the creator plus 70 years. Work made for a company instead lasts 95 years from publication.' }
  }
  if (place === 'ca') {
    if (y <= 1971) return { free: y + 51, note: 'Creators who died in 1971 or earlier were covered by the old life + 50 rule. The 2022 change did not bring their work back into copyright.' }
    return { free: y + 71, note: 'Creators who died in 1972 or later are covered by life + 70. The first of them go free on 1 January 2043.' }
  }
  if (place === 'eu') return { free: y + 71, note: 'Life plus 70 years, counted from the end of the year of death. Spain still uses life + 80 for creators who died before 1987.' }
  return { free: y + 51, note: 'Life plus 50 years, counted from the end of the year of death. Check the country: several have moved to life + 70.' }
}

function Calculator() {
  const [place, setPlace] = useState<Place>('us')
  const [kind, setKind] = useState<UsKind>('pub')
  const [yearText, setYearText] = useState('1931')
  const id = useId()
  const year = Number(yearText)
  const ok = /^\d{4}$/.test(yearText) && year >= 1800 && year <= 2026
  const usesDeath = place !== 'us' || kind === 'new'
  const label = place === 'us' ? US_KINDS.find((k) => k.id === kind)!.year : 'Year the creator died'
  const v = ok ? verdict(place, kind, year) : null
  const status = v && v.free !== null
    ? v.free <= 2026 ? 'Already free' : v.free === 2027 ? 'Goes free this week' : `Protected until the end of ${v.free - 1}`
    : null
  const freeDate = v && v.free !== null ? (place === 'us' && kind === 'rec' && v.free === 2067 ? '15 February 2067' : `1 January ${v.free}`) : null

  return (
    <section className={s.calc} aria-labelledby={`${id}-h`}>
      <div className={s.calcHead}>
        <h2 id={`${id}-h`}>When does it go free?</h2>
        <p>A rough guide to the rules on this page. It is not legal advice, and each country has exceptions it leaves out.</p>
      </div>
      <fieldset className={s.places}>
        <legend>Where</legend>
        {PLACES.map((p) => (
          <label key={p.id} className={place === p.id ? s.on : undefined}>
            <input type="radio" name={`${id}-place`} value={p.id} checked={place === p.id} onChange={() => setPlace(p.id)} />
            <b>{p.name}</b><span>{p.rule}</span>
          </label>
        ))}
      </fieldset>
      {place === 'us' && (
        <fieldset className={s.kinds}>
          <legend>What kind of work</legend>
          {US_KINDS.map((k) => (
            <label key={k.id}>
              <input type="radio" name={`${id}-kind`} value={k.id} checked={kind === k.id} onChange={() => setKind(k.id)} />
              {k.label}
            </label>
          ))}
        </fieldset>
      )}
      <div className={s.yearRow}>
        <label htmlFor={`${id}-y`}>{label}</label>
        <input id={`${id}-y`} inputMode="numeric" maxLength={4} value={yearText} onChange={(e) => setYearText(e.target.value.replace(/\D/g, ''))} />
        <div className={s.steps}>
          <button type="button" onClick={() => setYearText(String((ok ? year : 1931) - 1))} aria-label="One year earlier">-1</button>
          <button type="button" onClick={() => setYearText(String((ok ? year : 1931) + 1))} aria-label="One year later">+1</button>
        </div>
      </div>
      <div className={s.result} aria-live="polite">
        {!ok && <p>Type a year between 1800 and 2026.</p>}
        {v && v.free === null && <p>{v.note}</p>}
        {v && v.free !== null && (
          <>
            <p className={s.stamp}>{status}</p>
            <p className={s.date}><span>{usesDeath ? 'Free from' : 'Free in the US from'}</span>{freeDate}</p>
            <p>{v.note}</p>
          </>
        )}
      </div>
    </section>
  )
}

function Ledger({ caption, rows, start }: { caption: string; rows: Entry[]; start: number }) {
  return (
    <table className={s.ledger}>
      <caption>{caption}</caption>
      <thead><tr><th scope="col">No.</th><th scope="col">Title</th><th scope="col">By</th><th scope="col">Source</th></tr></thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.title}>
            <td className={s.no}>{String(start + i).padStart(3, '0')}</td>
            <td className={s.title}>{r.title}{r.note && <small>{r.note}</small>}</td>
            <td>{r.by}</td>
            <td className={s.src}><a href={r.src}>{r.srcName}</a></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function People({ year, rule, where, rows }: { year: number; rule: string; where: string; rows: Person[] }) {
  return (
    <div className={s.people}>
      <h3><span>Died {year}</span>{rule}</h3>
      <p>{where}</p>
      <ul>
        {rows.map((p) => <li key={p.name}><a href={p.src}>{p.name}</a><span>{p.what}</span></li>)}
      </ul>
    </div>
  )
}

export default function PublicDomain2027() {
  let n = 1
  const next = (len: number) => { const st = n; n += len; return st }
  return (
    <main className={s.page}>
      <div className={s.sheet}>
        <header className={s.head}>
          <p className={s.dateline}>Wednesday 30 December 2026</p>
          <h1>Public Domain Day 2027</h1>
          <p className={s.lede}>On Friday, copyright runs out on a new year of work. Which works depends on where you are: the US counts from the year a work was published, most other countries count from the year its creator died.</p>
        </header>

        <dl className={s.facts}>
          <div><dt>United States</dt><dd>Published 1931</dd><dd className={s.sub}>Sound recordings from 1926</dd></div>
          <div><dt>EU, UK and other life + 70 countries</dt><dd>Died 1956</dd></div>
          <div><dt>Life + 50 countries</dt><dd>Died 1976</dd></div>
          <div><dt>Canada</dt><dd>Nothing new</dd><dd className={s.sub}>Until 1 January 2043</dd></div>
        </dl>

        <section className={s.us}>
          <h2>United States: works from 1931</h2>
          <p className={s.intro}>US works published in 1931 had a 95-year term that ends on 31 December 2026. The list below comes from Duke Law's Center for the Study of the Public Domain, which publishes the main list each year, and from press coverage of it. Only the 1931 versions go free. Later editions, remakes and translations can still be under copyright.</p>
          <Ledger caption="Books" rows={BOOKS} start={next(BOOKS.length)} />
          <Ledger caption="Films" rows={FILMS} start={next(FILMS.length)} />
          <Ledger caption="Songs and compositions, as published sheet music" rows={SONGS} start={next(SONGS.length)} />
          <Ledger caption="Sound recordings from 1926" rows={RECORDINGS} start={next(RECORDINGS.length)} />
          <div className={s.notes}>
            <p><b>Characters.</b> The 1931 Dracula and Frankenstein films make those screen versions free, but trademarks are separate from copyright, so a name or look can still be protected on some products. Duke notes that the original Dick Tracy from 1931 has been free for decades because its copyright was not renewed, and that the familiar Donald Duck arrives in 2030.</p>
            <p><b>Songs and records are separate.</b> The 1931 songs become free to perform and adapt, but the original recordings of them, by Cab Calloway and others, are still protected. The recordings that go free are the ones from 1926, under the 2018 Music Modernization Act.</p>
          </div>
        </section>

        <section className={s.world}>
          <h2>Elsewhere: counted from the creator's death</h2>
          <p className={s.intro}>Most countries protect a work for the creator's life plus a fixed number of years, then let it go on the next 1 January. A few names from each year, from Wikipedia's 2027 list. Their work goes free in those countries, not in the US, where the publication date decides.</p>
          <div className={s.peopleGrid}>
            <People year={1956} rule="Life + 70" where="The EU (except Spain for older work), the UK, Australia, Russia, most of South America." rows={DIED_1956} />
            <People year={1976} rule="Life + 50" where="Countries still on the older term, such as China and New Zealand." rows={DIED_1976} />
          </div>
          <p className={s.example}>Milne's own Winnie-the-Pooh text goes free in the UK on 1 January 2027, but E. H. Shepard's drawings stay protected until 2047, because Shepard died in 1976. <a href={IPO}>UK Intellectual Property Office blog</a></p>
        </section>

        <section className={s.canada}>
          <h2>Canada: a 20-year pause</h2>
          <p>Canada moved from life + 50 to life + 70 on 30 December 2022, to meet the terms of its trade agreement with the US and Mexico (CUSMA). The change was not retroactive: anyone who died in 1971 or earlier is still free. Anyone who died in 1972 or later now gets 70 years, so the next new names arrive on 1 January 2043. In the meantime almost nothing new enters Canada's public domain, including the 1976 names above. Crown copyright, for government work, was left alone.</p>
          <p className={s.cites}><a href="https://uwaterloo.ca/copyright-at-waterloo/news/copyright-term-changes-life-plus-70-years">University of Waterloo</a> <a href="https://news.library.ualberta.ca/blog/2023/01/04/canadian-copyright-update-public-domain-frozen-for-two-decades/">University of Alberta Library</a> <a href="https://blogs.dal.ca/libraries/2022/12/the-ghost-of-copyright-past-public-domain-changes-in-canada/">Dalhousie Libraries</a></p>
        </section>

        <Calculator />

        <footer className={s.sources}>
          <h2>Sources</h2>
          <ul>
            <li><a href={DUKE}>Duke Law, Center for the Study of the Public Domain: Public Domain Day 2027</a></li>
            <li><a href="https://cspd.law.duke.edu/publicdomainday/chart/">Duke CSPD: US copyright terms and public domain chart</a></li>
            <li><a href={STEREO}>Stereogum: songs and 1926 recordings entering the public domain in 2027</a></li>
            <li><a href="https://copyrightlately.com/public-domain-2027/">Copyright Lately: Public Domain Day 2027</a></li>
            <li><a href="https://www.copyright.gov/music-modernization/pre1972-soundrecordings/">US Copyright Office: Classics Protection and Access Act</a></li>
            <li><a href="https://publicdomainreview.org/features/entering-the-public-domain/2027/">The Public Domain Review: What will enter the public domain in 2027</a></li>
            <li><a href={WIKI}>Wikipedia (via Wikiwand): 2027 in public domain</a></li>
            <li><a href={IPO}>UK IPO blog: Winnie-the-Pooh and the public domain</a></li>
            <li><a href="https://www.iponz.govt.nz/get-ip/copyright/duration/">IPONZ: copyright duration in New Zealand</a></li>
            <li><a href="https://commons.wikimedia.org/wiki/Commons:Copyright_rules_by_territory/Consolidated_list_Eastern_Asia">Wikimedia Commons: copyright rules for China</a></li>
          </ul>
          <p>Written on 30 December 2026 from search results of these pages, not the full pages: our network could not open them directly. Each list here is a selection, not the complete roll.</p>
        </footer>
      </div>
    </main>
  )
}
