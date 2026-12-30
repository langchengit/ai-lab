import { Fragment, useEffect, useId, useRef, useState } from 'react'
import s from './auld-lang-syne.module.css'

// Sources, cited by key throughout the page.
const SRC = {
  wp: { name: 'Wikipedia, "Auld Lang Syne"', url: 'https://en.wikipedia.org/wiki/Auld_Lang_Syne' },
  spl: { name: 'Scottish Poetry Library, "Auld Lang Syne"', url: 'https://www.scottishpoetrylibrary.org.uk/poem/auld-lang-syne/' },
  nts: { name: 'National Trust for Scotland, "Auld lang syne"', url: 'https://www.nts.org.uk/stories/auld-lang-syne' },
  dsl: { name: 'Dictionary of the Scots Language, "Dine"', url: 'https://dsl.ac.uk/entry/snd/dine_n' },
  dict: { name: 'Dictionary.com, "What does auld lang syne mean?"', url: 'https://www.dictionary.com/e/auld-lang-syne-meaning/' },
  mPub: { name: 'Morgan Library, "First publication of the Burns verses"', url: 'https://themorgan.org/node/2773' },
  mTune: { name: 'Morgan Library, "The tune of Auld Lang Syne"', url: 'https://themorgan.org/node/2772' },
  mRamsay: { name: 'Morgan Library exhibition, Allan Ramsay', url: 'https://themorgan.org/collection/Auld-Lang-Syne/3' },
  gla: { name: 'University of Glasgow, "The first appearance of Auld Lang Syne"', url: 'https://www.gla.ac.uk/news/headline_770247_en.html' },
  conv: { name: 'The Conversation, "How Auld Lang Syne switched tunes"', url: 'https://theconversation.com/how-auld-lang-syne-switched-tunes-en-route-to-world-domination-52556' },
  obp: { name: 'M. J. Grant, Auld Lang Syne: A Song and its Culture, appendix 2', url: 'https://books.openbookpublishers.com/10.11647/obp.0231/ch14.xhtml' },
  ed: { name: 'University of Edinburgh, "Auld Lang Syne ritual lodged in Scotland\'s past"', url: 'https://www.ed.ac.uk/news/2022/auld-lang-syne-ritual-lodged-in-scotland-s-past' },
  loc: { name: 'Library of Congress, Folklife Today', url: 'https://blogs.loc.gov/folklife/2013/12/auld-acquaintance-for-the-new-year-burnss-auld-lang-syne/' },
  ill: { name: 'Illinois Public Media, "A brief history of Auld Lang Syne"', url: 'https://will.illinois.edu/clefnotes/entry/a-brief-history-of-auld-lang-syne' },
} as const
type SrcKey = keyof typeof SRC

// Scots words and what they mean. Keys match the bracketed words in the text below, lower case.
const GLOSS: Record<string, { head: string; mean: string; src: SrcKey }> = {
  'auld': { head: 'auld', mean: 'old', src: 'nts' },
  'auld lang syne': { head: 'auld lang syne', mean: 'word for word "old long since": times long past. Usually read as "for old times\u2019 sake".', src: 'dict' },
  'my jo': { head: 'my jo', mean: 'my dear. Many printings, and most singers, have "my dear" here.', src: 'wp' },
  'tak': { head: 'tak', mean: 'take', src: 'nts' },
  'cup o\u2019 kindness': { head: 'cup o\u2019 kindness', mean: 'a cup of kindness: a drink taken together in friendship', src: 'wp' },
  'ye\u2019ll': { head: 'ye\u2019ll', mean: 'you will', src: 'wp' },
  'be': { head: 'be (your pint-stowp)', mean: 'pay for, stand. "Ye\u2019ll be your pint-stowp" is "you\u2019ll buy your own pint".', src: 'wp' },
  'pint-stowp': { head: 'pint-stowp', mean: 'a pint tankard of ale. Some of Burns\u2019s copies spell it "pint stoup".', src: 'nts' },
  'twa': { head: 'twa', mean: 'two', src: 'nts' },
  'hae': { head: 'hae', mean: 'have', src: 'nts' },
  'braes': { head: 'braes', mean: 'hillsides, slopes', src: 'nts' },
  'pou\u2019d': { head: 'pou\u2019d', mean: 'pulled, picked', src: 'nts' },
  'gowans': { head: 'gowans', mean: 'daisies', src: 'nts' },
  'wander\u2019d': { head: 'wander\u2019d', mean: 'wandered', src: 'wp' },
  'mony': { head: 'mony', mean: 'many', src: 'nts' },
  'fit': { head: 'fit', mean: 'foot. "Mony a weary fit" is many a tired step.', src: 'nts' },
  'sin': { head: 'sin', mean: 'since', src: 'nts' },
  'paidl\u2019d': { head: 'paidl\u2019d', mean: 'paddled, waded', src: 'nts' },
  'burn': { head: 'burn', mean: 'a stream, a brook', src: 'nts' },
  'frae': { head: 'frae', mean: 'from', src: 'nts' },
  'dine': { head: 'dine', mean: 'dinner-time, the middle of the day. The Scots dictionary quotes this very line.', src: 'dsl' },
  'braid': { head: 'braid', mean: 'broad', src: 'nts' },
  'fiere': { head: 'fiere', mean: 'friend, companion. Also printed "fere".', src: 'nts' },
  'gie\u2019s': { head: 'gie\u2019s', mean: 'give us; here, give me', src: 'nts' },
  'o\u2019': { head: 'o\u2019', mean: 'of', src: 'nts' },
  'gude-willie waught': { head: 'gude-willie waught', mean: 'a goodwill drink, a good hearty swig. Also spelled "guid-willie".', src: 'nts' },
}

interface Stanza { id: string; label: string; chorus?: boolean; scots: string[]; english: string[]; note?: React.ReactNode }

const CHORUS: Omit<Stanza, 'id'> = {
  label: 'Chorus',
  chorus: true,
  scots: ['For [auld lang syne], [my jo],', 'for [auld lang syne],', 'we\u2019ll [tak] a [cup o\u2019 kindness] yet,', 'for [auld lang syne].'],
  english: ['For times long past, my dear,', 'for times long past,', 'we will take a cup of kindness yet,', 'for times long past.'],
}

const VERSES: Stanza[] = [
  { id: 'v1', label: 'I',
    scots: ['Should [auld] acquaintance be forgot,', 'and never brought to mind?', 'Should [auld] acquaintance be forgot,', 'and [auld lang syne]?'],
    english: ['Should old friends be forgotten', 'and never thought of again?', 'Should old friends be forgotten,', 'and the days long past?'] },
  { id: 'v2', label: 'II',
    scots: ['And surely [ye\u2019ll] [be] your [pint-stowp]!', 'And surely I\u2019ll [be] mine!', 'And we\u2019ll [tak] a [cup o\u2019 kindness] yet,', 'for [auld lang syne].'],
    english: ['And surely you will buy your pint,', 'and surely I will buy mine,', 'and we will take a cup of kindness yet,', 'for times long past.'] },
  { id: 'v3', label: 'III',
    scots: ['We [twa] [hae] run about the [braes],', 'and [pou\u2019d] the [gowans] fine;', 'But we\u2019ve [wander\u2019d] [mony] a weary [fit],', '[sin] [auld lang syne].'],
    english: ['We two have run about the hillsides', 'and picked the daisies;', 'but we have walked many a tired mile', 'since the days long past.'] },
  { id: 'v4', label: 'IV',
    scots: ['We [twa] [hae] [paidl\u2019d] in the [burn],', '[frae] morning sun till [dine];', 'But seas between us [braid] [hae] roar\u2019d', '[sin] [auld lang syne].'],
    english: ['We two have paddled in the stream', 'from morning sun till dinner-time;', 'but broad seas have roared between us', 'since the days long past.'] },
  { id: 'v5', label: 'V',
    scots: ['And there\u2019s a hand, my trusty [fiere]!', 'and [gie\u2019s] a hand [o\u2019] thine!', 'And we\u2019ll tak a right [gude-willie waught],', 'for [auld lang syne].'],
    english: ['And here is my hand, my trusty friend,', 'and give me a hand of yours,', 'and we will take a hearty drink of goodwill,', 'for times long past.'] },
]

// The page shows each verse followed by the chorus.
const SHEET: Stanza[] = VERSES.flatMap((v) => [v, { ...CHORUS, id: `c${v.id.slice(1)}` }])

// The tune, in F major, 4/4, one stanza (verse or chorus) of four lines. [midi note, beats] per line.
// Verse and chorus share their second half. Every line ends where the next one's pickup begins.
const VERSE_TUNE: [number, number][][] = [
  [[60, 1], [65, 1.5], [65, 0.5], [65, 1], [69, 1], [67, 1.5], [65, 0.5], [67, 1], [69, 1]],
  [[65, 1.5], [65, 0.5], [69, 1], [72, 1], [74, 3]],
  [[74, 1], [72, 1.5], [69, 0.5], [69, 1], [65, 1], [67, 1.5], [65, 0.5], [67, 1], [69, 1]],
  [[65, 1.5], [62, 0.5], [62, 1], [60, 1], [65, 3]],
]
const CHORUS_TUNE: [number, number][][] = [
  [[74, 1], [72, 1.5], [69, 0.5], [69, 1], [65, 1], [67, 1.5], [65, 0.5], [67, 1], [74, 1]],
  [[72, 1.5], [69, 0.5], [69, 1], [72, 1], [74, 3]],
  VERSE_TUNE[2],
  VERSE_TUNE[3],
]

const PLANS = {
  short: { label: 'Verse I, chorus, verse V, chorus', ids: ['v1', 'c1', 'v5', 'c5'] },
  all: { label: 'All five verses with choruses', ids: SHEET.map((x) => x.id) },
} as const
type Plan = keyof typeof PLANS

const keyOf = (w: string) => w.toLowerCase()

// Splits "Should [auld] acquaintance" into plain text and glossed words.
function Line({ text, sid, active, onPick }: { text: string; sid: string; active: string | null; onPick: (k: string) => void }) {
  const parts = text.split(/(\[[^\]]+\])/g).filter(Boolean)
  return (
    <>
      {parts.map((p, i) => {
        if (!p.startsWith('[')) return <Fragment key={i}>{p}</Fragment>
        const word = p.slice(1, -1)
        const k = keyOf(word)
        if (!GLOSS[k]) return <Fragment key={i}>{word}</Fragment>
        const on = active === `${sid}:${k}`
        return (
          <button key={i} type="button" className={`${s.word} ${on ? s.wordOn : ''}`} aria-pressed={on} onClick={() => onPick(k)}>
            {word}
          </button>
        )
      })}
    </>
  )
}

function Cite({ k }: { k: SrcKey }) {
  return <a className={s.cite} href={SRC[k].url} target="_blank" rel="noreferrer">{SRC[k].name}</a>
}

function WoodcutRule({ flip }: { flip?: boolean }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg className={s.rule} viewBox="0 0 600 16" preserveAspectRatio="none" aria-hidden="true" style={flip ? { transform: 'scaleY(-1)' } : undefined}>
      <defs>
        <pattern id={id} width="16" height="16" patternUnits="userSpaceOnUse">
          <polygon points="0,4 8,12 16,4" fill="currentColor" />
          <rect x="7" y="0" width="2" height="2" fill="currentColor" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="600" height="1.5" fill="currentColor" />
      <rect x="0" y="2" width="600" height="14" fill={`url(#${id})`} />
      <rect x="0" y="14.5" width="600" height="1.5" fill="currentColor" />
    </svg>
  )
}

// A two-handled cup cut like a woodblock: solid shape with white hatching.
function Cup() {
  return (
    <svg className={s.cup} viewBox="0 0 120 100" aria-hidden="true">
      <path d="M22 26 H98 C98 58 84 72 60 72 C36 72 22 58 22 26 Z" fill="currentColor" />
      <path d="M22 32 C6 32 6 52 24 50" fill="none" stroke="currentColor" strokeWidth="6" />
      <path d="M98 32 C114 32 114 52 96 50" fill="none" stroke="currentColor" strokeWidth="6" />
      <rect x="54" y="70" width="12" height="12" fill="currentColor" />
      <rect x="36" y="82" width="48" height="8" fill="currentColor" />
      <g stroke="var(--paper)" strokeWidth="1.6">
        <line x1="34" y1="34" x2="34" y2="58" /><line x1="42" y1="34" x2="42" y2="64" /><line x1="50" y1="34" x2="50" y2="67" />
        <line x1="70" y1="34" x2="70" y2="67" /><line x1="78" y1="34" x2="78" y2="64" /><line x1="86" y1="34" x2="86" y2="58" />
      </g>
      <rect x="22" y="22" width="76" height="4" fill="currentColor" />
    </svg>
  )
}

const freq = (m: number) => 440 * Math.pow(2, (m - 69) / 12)

export default function AuldLangSyne() {
  const [active, setActive] = useState<string | null>(null) // `${stanzaId}:${wordKey}`
  const [english, setEnglish] = useState(true)
  const [plan, setPlan] = useState<Plan>('short')
  const [bpm, setBpm] = useState(84)
  const [playing, setPlaying] = useState(false)
  const [cur, setCur] = useState<{ sid: string; line: number } | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const stopRef = useRef<(() => void) | null>(null)
  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({})

  useEffect(() => () => {
    stopRef.current?.()
    ctxRef.current?.close().catch(() => {})
    ctxRef.current = null
  }, [])

  function stop() {
    stopRef.current?.()
    stopRef.current = null
    setPlaying(false)
    setCur(null)
  }

  function play(ids: readonly string[]) {
    stop()
    if (!ctxRef.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      ctxRef.current = new AC()
    }
    const ctx = ctxRef.current
    ctx.resume().catch(() => {})
    const master = ctx.createGain()
    master.gain.value = 0.22
    const tone = ctx.createBiquadFilter()
    tone.type = 'lowpass'
    tone.frequency.value = 2400
    tone.connect(master)
    master.connect(ctx.destination)

    const beat = 60 / bpm
    const oscs: OscillatorNode[] = []
    const marks: { t: number; sid: string; line: number }[] = []
    let t = ctx.currentTime + 0.12
    const t0 = t
    for (const sid of ids) {
      const st = SHEET.find((x) => x.id === sid)!
      const tune = st.chorus ? CHORUS_TUNE : VERSE_TUNE
      tune.forEach((line, li) => {
        marks.push({ t, sid, line: li })
        for (const [m, b] of line) {
          const dur = b * beat
          const g = ctx.createGain()
          g.gain.setValueAtTime(0, t)
          g.gain.linearRampToValueAtTime(1, t + 0.025)
          g.gain.setValueAtTime(1, t + dur - 0.07)
          g.gain.linearRampToValueAtTime(0, t + dur - 0.02)
          g.connect(tone)
          // A small organ stop: fundamental, octave and twelfth.
          for (const [h, a] of [[1, 0.6], [2, 0.25], [3, 0.1]] as const) {
            const o = ctx.createOscillator()
            const og = ctx.createGain()
            o.type = 'sine'
            o.frequency.value = freq(m) * h
            og.gain.value = a
            o.connect(og)
            og.connect(g)
            o.start(t)
            o.stop(t + dur)
            oscs.push(o)
          }
          t += dur
        }
      })
    }
    const end = t
    let raf = 0
    let last = ''
    const tick = () => {
      const now = ctx.currentTime
      if (now >= end) { stop(); return }
      let m = marks[0]
      for (const x of marks) if (x.t <= now) m = x
      const key = `${m.sid}:${m.line}`
      if (key !== last) {
        if (!last || last.split(':')[0] !== m.sid) {
          const el = rowRefs.current[m.sid]
          const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
          if (el && now > t0) el.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' })
        }
        last = key
        setCur({ sid: m.sid, line: m.line })
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    stopRef.current = () => {
      cancelAnimationFrame(raf)
      const n = ctx.currentTime
      master.gain.cancelScheduledValues(n)
      master.gain.setValueAtTime(master.gain.value, n)
      master.gain.linearRampToValueAtTime(0, n + 0.05)
      for (const o of oscs) { try { o.stop(n + 0.06) } catch { /* already stopped */ } }
      window.setTimeout(() => master.disconnect(), 120)
    }
    setPlaying(true)
  }

  const pick = (sid: string) => (k: string) => setActive((a) => (a === `${sid}:${k}` ? null : `${sid}:${k}`))

  const words = Object.values(GLOSS).slice().sort((a, b) => a.head.localeCompare(b.head))

  return (
    <div className={s.page}>
      <header className={s.head}>
        <WoodcutRule />
        <div className={s.masthead}>
          <Cup />
          <div>
            <p className={s.kicker}>A song for the end of the year</p>
            <h1 className={s.title}>Auld Lang Syne</h1>
            <p className={s.by}>Words by Robert Burns, 1788. Scots text with an English gloss.</p>
          </div>
        </div>
        <WoodcutRule flip />
        <p className={s.lede}>
          Tap any underlined word for its meaning. The play button sounds the tune on a small organ voice and marks the line you are on.
          Spelling follows the text given on <Cite k="wp" />; Burns left five versions in his own hand and their spellings differ (<Cite k="obp" />).
        </p>
      </header>

      <section className={s.player} aria-label="Tune player">
        <button type="button" className={s.play} onClick={() => (playing ? stop() : play(PLANS[plan].ids))}>
          {playing ? 'Stop' : 'Play the tune'}
        </button>
        <label className={s.field}>
          <span>What to play</span>
          <select value={plan} onChange={(e) => setPlan(e.target.value as Plan)}>
            {(Object.keys(PLANS) as Plan[]).map((k) => <option key={k} value={k}>{PLANS[k].label}</option>)}
          </select>
        </label>
        <label className={s.field}>
          <span>Tempo {bpm} beats a minute</span>
          <input type="range" min={60} max={112} step={4} value={bpm} onChange={(e) => setBpm(+e.target.value)} />
        </label>
        <label className={s.check}>
          <input type="checkbox" checked={english} onChange={(e) => setEnglish(e.target.checked)} />
          <span>Show the English</span>
        </label>
      </section>

      <main className={s.sheet}>
        <p className={s.sungNote}>
          Our short version for midnight is verse I, the chorus, verse V, the chorus. Many sing "for the days of auld lang syne" in place of Burns's "for auld lang syne" (<Cite k="ill" />).
        </p>
        {SHEET.map((st) => {
          const act = active?.startsWith(`${st.id}:`) ? GLOSS[active.slice(st.id.length + 1)] : null
          const short = (PLANS.short.ids as readonly string[]).includes(st.id)
          return (
            <div key={st.id} ref={(el) => { rowRefs.current[st.id] = el }} className={`${s.stanza} ${st.chorus ? s.chorus : ''}`}>
              <div className={s.margin}>
                <span className={s.num}>{st.chorus ? 'Chorus' : st.label}</span>
                {short && <span className={s.mark}>short version</span>}
                <button type="button" className={s.small} onClick={() => play([st.id])}>Play</button>
              </div>
              <div className={s.body}>
                {st.scots.map((ln, i) => {
                  const on = cur?.sid === st.id && cur.line === i
                  return (
                    <div key={i} className={`${s.line} ${on ? s.lineOn : ''} ${english ? '' : s.solo}`}>
                      <p className={s.scots}><Line text={ln} sid={st.id} active={active} onPick={pick(st.id)} /></p>
                      {english && <p className={s.eng}>{st.english[i]}</p>}
                    </div>
                  )
                })}
                {st.id === 'v5' && (
                  <p className={s.custom}>
                    In Scotland the circle crosses arms here, at the start of the last verse: right hand to the neighbour on the left, left hand to the right (<Cite k="wp" />, <Cite k="nts" />).
                  </p>
                )}
                <div className={s.glossBox} aria-live="polite">
                  {act && (
                    <p>
                      <b>{act.head}</b>: {act.mean} <span className={s.src}>Source: <Cite k={act.src} /></span>
                    </p>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </main>

      <section className={s.block} aria-labelledby="hist">
        <h2 id="hist">How the song came about</h2>
        <ol className={s.history}>
          <li>
            <b>The phrase is older than Burns.</b> Songs built on "auld lang syne" were in print before him, including one by Allan Ramsay (<Cite k="mRamsay" />).
            Several lines of Burns's earliest version match an older text thought to be by Sir Robert Aytoun (<Cite k="loc" />).
          </li>
          <li>
            <b>1788.</b> Burns sent the song to James Johnson's Scots Musical Museum (<Cite k="wp" />). He said he had taken it down from an old man's singing; scholars think he added verses of his own (<Cite k="ill" />).
          </li>
          <li>
            <b>1796.</b> The words were first printed in the fifth volume of the Scots Musical Museum in December 1796, about five months after Burns died (<Cite k="mPub" />, <Cite k="gla" />).
          </li>
          <li>
            <b>A different tune.</b> Johnson printed the words to a slow air that Burns himself thought mediocre. The melody sung today is not that one (<Cite k="mTune" />).
          </li>
          <li>
            <b>1799.</b> George Thomson put the text Burns had sent him to the tune we now know, in his Select Collection of Original Scottish Airs (<Cite k="gla" />, <Cite k="conv" />).
          </li>
          <li>
            <b>The crossed hands.</b> The custom belongs to the last verse, "And there's a hand, my trusty fiere" (<Cite k="wp" />). M. J. Grant's 2021 study links the arm-linking to Freemasonry, though the evidence is mostly anecdotal (<Cite k="ed" />).
          </li>
        </ol>
      </section>

      <section className={s.block} aria-labelledby="words">
        <h2 id="words">Word list</h2>
        <dl className={s.words}>
          {words.map((w) => (
            <div key={w.head}>
              <dt>{w.head}</dt>
              <dd>{w.mean}</dd>
            </div>
          ))}
        </dl>
      </section>

      <footer className={s.foot}>
        <h2>Sources</h2>
        <ul>
          {(Object.keys(SRC) as SrcKey[]).map((k) => (
            <li key={k}><a href={SRC[k].url} target="_blank" rel="noreferrer">{SRC[k].name}</a></li>
          ))}
        </ul>
        <p>Burns's words are in the public domain. The English gloss is our own plain reading, checked against the sources above. The tune is played from a transcription of the melody in F major.</p>
      </footer>
    </div>
  )
}
