import s from './nobel-day-2026.module.css'

interface Prize { time: string; field: string; who: { name: string; from: string }[]; cite: string; plain: string; src: string; srcName: string }
const N = 'https://www.nobelprize.org/prizes/'
const PRIZES: Prize[] = [
  {
    time: '13:00', field: 'Peace', who: [{ name: 'Navi Pillay', from: 'South Africa' }],
    cite: 'her efforts to promote peace and international law',
    plain: 'Pillay, 85, was a lawyer under apartheid, then a judge on the tribunal for Rwanda and at the International Criminal Court, then the UN human rights chief. The committee pointed to her part in getting war crimes and genocide prosecuted.',
    src: 'https://www.euronews.com/video/2026/12/10/south-africas-navi-pillay-receives-2026-nobel-peace-prize-in-oslo', srcName: 'Euronews, today',
  },
  {
    time: '16:16', field: 'Physics', who: [{ name: 'Francis Halzen', from: 'Belgium and USA' }],
    cite: 'decisive contributions to the IceCube Neutrino Observatory',
    plain: 'In 1988 he proposed using the ice at the South Pole to catch neutrinos. IceCube, finished in 2011, is a cubic kilometre of that ice filled with light sensors. A neutrino that hits a nucleus there gives off a flash.',
    src: `${N}physics/2026/press-release/`, srcName: 'Press release',
  },
  {
    time: '16:22', field: 'Chemistry', who: [{ name: 'Henri B. Kagan', from: 'France' }, { name: 'Kenso Soai', from: 'Japan' }],
    cite: 'the discovery of non-linear effects and autocatalysis in asymmetric organic synthesis',
    plain: 'Many molecules come in left-handed and right-handed forms, but life mostly uses just one. In 1986 Kagan found a way to get far more of one form than expected. By 2003 Soai had a reaction that made only one.',
    src: 'https://www.nobelprize.org/uploads/2026/10/press-chemistryprize2026.pdf', srcName: 'Press release (PDF)',
  },
  {
    time: '16:33', field: 'Physiology or medicine', who: [{ name: 'Karl Deisseroth', from: 'USA' }, { name: 'Peter Hegemann', from: 'Germany' }, { name: 'Georg Nagel', from: 'Germany' }],
    cite: 'their discoveries concerning light-gated ion channels and optogenetics',
    plain: 'Hegemann wanted to know how a single-celled alga swims toward light. He and Nagel found the protein behind it, which opens a channel under blue light. Deisseroth put it into nerve cells, so light could switch them on.',
    src: 'https://www.nobelprize.org/uploads/2026/10/press-medicineprize2026.pdf', srcName: 'Press release (PDF)',
  },
  {
    time: '16:44', field: 'Literature', who: [{ name: 'Anne Carson', from: 'Canada' }],
    cite: 'bold and inventive oeuvre',
    plain: 'Carson, born in Toronto, is a poet, classicist and translator. Her best-known book, Autobiography of Red, moves a Greek myth into the present day.',
    src: 'https://www.cp24.com/news/canada/2026/12/10/anne-carson-to-receive-nobel-prize-at-ceremony-in-stockholm-today/', srcName: 'CP24, today',
  },
  {
    time: '16:54', field: 'Economic sciences', who: [{ name: 'Robert E. Hall', from: 'USA' }, { name: 'Michael Woodford', from: 'USA' }],
    cite: 'microeconomic foundations of macroeconomic stabilisation',
    plain: 'After the 1970s many people gave up on governments smoothing out booms and slumps. Hall and Woodford rebuilt the models starting from how people and firms behave, and showed when the tools can work.',
    src: `${N}economic-sciences/2026/summary/`, srcName: 'Prize summary',
  },
]

export default function NobelDay() {
  return (
    <main className={s.page}>
      <header className={s.head}>
        <p>Thursday 10 December 2026</p>
        <h1>Nobel Day</h1>
        <p className={s.lede}>This year's prizes were handed out today: one in Oslo and five in Stockholm, for ten people in all. The first were given 125 years ago, in 1901.</p>
      </header>

      <dl className={s.facts}>
        <div><dt>Oslo City Hall</dt><dd>13:00</dd></div>
        <div><dt>Stockholm Concert Hall</dt><dd>16:00</dd></div>
        <div><dt>Banquet, Stockholm City Hall</dt><dd>19:00</dd></div>
        <div><dt>Each prize, in Swedish kronor</dt><dd>12 million</dd></div>
      </dl>

      <ol className={s.list}>
        {PRIZES.map((p) => (
          <li key={p.field}>
            <p className={s.time}><span>{p.time}</span>{p.field === 'Peace' ? 'Oslo' : 'Stockholm'}</p>
            <div className={s.who}>
              <h2>{p.field}</h2>
              <ul>{p.who.map((w) => <li key={w.name}><b>{w.name}</b> <span>{w.from}</span></li>)}</ul>
            </div>
            <div className={s.why}>
              <p>{p.plain}</p>
              <p className={s.cite}>From the citation: “{p.cite}”. <a href={p.src}>{p.srcName}</a></p>
            </div>
          </li>
        ))}
      </ol>
      <p className={s.foot}>Times are Central European. Stockholm times come from the preliminary programme, so the real ones may have slipped by a few minutes.</p>

      <section className={s.more}>
        <div>
          <h2>In Oslo</h2>
          <p>Jørgen Watne Frydnes, who chairs the Norwegian Nobel Committee, gave Pillay the medal and diploma. In her lecture she talked about growing up under apartheid and warned that progress on international justice could be lost.</p>
          <p>She also said she stands by the finding of the UN commission she led, which accused Israel of genocide in Gaza in 2025. Israel's foreign ministry attacked the award when it was announced in October, and its embassy turned down the invitation to the ceremony.</p>
        </div>
        <div>
          <h2>In Stockholm</h2>
          <p>King Carl XVI Gustaf presented the other five prizes. Kagan and Hall were not there in person, according to the Swiss news site Bluewin.</p>
          <p>The banquet seats about 1,300 people. This year's menu is based on the first one, from 1901, with quail in place of the original hazel grouse.</p>
        </div>
      </section>

      <footer className={s.sources}>
        <h2>Sources</h2>
        <ul>
          <li><a href="https://www.nobelprize.org/uploads/2026/12/preliminary-schedule-2026.pdf">Nobel Prize, preliminary ceremony and banquet schedule</a></li>
          <li><a href="https://www.nobelprize.org/all-nobel-prizes-2026/">Nobel Prize, all prizes 2026</a></li>
          <li><a href="https://www.nobelpeaceprize.org/press/events/nobel-peace-prize-award-ceremony">Nobel Peace Prize, award ceremony</a></li>
          <li><a href="https://www.bluewin.ch/en/news/nobel-prizes-awarded-in-stockholm-and-oslo-li.3706496">Bluewin, prizes awarded in Stockholm and Oslo</a></li>
          <li><a href="https://www.businesstoday.in/world/story/injustice-is-not-abstract-it-has-a-navi-pillays-powerful-message-at-nobel-peace-prize-ceremony-572477-2026-12-10">Business Today, Pillay's lecture</a></li>
          <li><a href="https://www.middleeasteye.net/news/navi-pillay-stands-gaza-genocide-finding-she-receives-nobel-peace-prize">Middle East Eye, Pillay's lecture and Israel's absence</a></li>
          <li><a href="https://www.nacionale.com/en/articles/what-time-is-the-nobel-prize-ceremony-2026-how-to-watch">Nacionale, times and banquet</a></li>
          <li><a href="https://www.britannica.com/topic/2026-Nobel-Prize-winners">Britannica, 2026 Nobel Prize winners</a></li>
        </ul>
        <p>Written on the afternoon of 10 December 2026 and not updated since.</p>
      </footer>
    </main>
  )
}
