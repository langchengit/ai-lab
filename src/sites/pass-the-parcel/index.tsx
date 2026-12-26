import { useCallback, useEffect, useRef, useState } from 'react'
import { createScene, SEATS, type Scene } from './scene'
import { Party } from './music'
import s from './pass-the-parcel.module.css'

const FORFEITS = [
  'Sing the first line of a carol.',
  'Say the alphabet backwards from M.',
  'Name ten vegetables in twenty seconds.',
  'Tell the room your worst joke.',
  'Hum a tune for the others to guess.',
  'Hop on one foot and count to ten.',
  'Do your best impression of the host.',
  'Balance a spoon on your nose for five seconds.',
  'Speak only in questions until your next turn.',
  'Say something nice about the person on your left.',
  'Recite a nursery rhyme in a posh voice.',
  'Keep a straight face while everyone else stares at you for ten seconds.',
  'Describe your breakfast as if it were a cup final.',
  'Wear your paper hat backwards until the next layer.',
]
const DEFAULT_NAMES = ['Gran', 'Sam', 'Priya', 'Tom', 'Ines', 'Kofi']
type Phase = 'ready' | 'playing' | 'stopped' | 'revealed' | 'done'
interface Log { who: string; what: string }

function shuffle<T>(a: T[]) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]] } return b }

export default function PassTheParcel() {
  const hostRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<Scene | null>(null)
  const partyRef = useRef<Party | null>(null)
  const [names, setNames] = useState(DEFAULT_NAMES)
  const [layers, setLayers] = useState(8)
  const [left, setLeft] = useState(8)
  const [auto, setAuto] = useState(true)
  const [sweets, setSweets] = useState(true)
  const [prize, setPrize] = useState('A box of chocolates')
  const [phase, setPhase] = useState<Phase>('ready')
  const [holder, setHolder] = useState(0)
  const holderRef = useRef(0)
  const [card, setCard] = useState('')
  const [log, setLog] = useState<Log[]>([])
  const [failed, setFailed] = useState(false)
  const deck = useRef<string[]>(shuffle(FORFEITS))
  const stopT = useRef(0)

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    try { sceneRef.current = createScene(hostRef.current!, reduce) } catch { setFailed(true) }
    return () => { window.clearTimeout(stopT.current); sceneRef.current?.dispose(); sceneRef.current = null; partyRef.current?.dispose(); partyRef.current = null }
  }, [])

  const newGame = useCallback((n: number) => {
    window.clearTimeout(stopT.current)
    if (partyRef.current?.playing) partyRef.current.stop()
    setLayers(n); setLeft(n); setLog([]); setCard(''); setPhase('ready')
    deck.current = shuffle(FORFEITS)
    sceneRef.current?.setLayers(n)
    sceneRef.current?.focus(false)
  }, [])

  const stop = useCallback(() => {
    window.clearTimeout(stopT.current)
    partyRef.current?.stop()
    sceneRef.current?.focus(true)
    setPhase('stopped')
  }, [])

  const play = () => {
    if (!partyRef.current) { try { partyRef.current = new Party() } catch { return } }
    const p = partyRef.current
    p.onBeat = (beat) => {
      if (beat % 2 !== 0) return
      const next = (holderRef.current + 1) % SEATS
      holderRef.current = next
      setHolder(next)
      sceneRef.current?.setHolder(next, true)
    }
    setCard('')
    sceneRef.current?.focus(false)
    setPhase('playing')
    p.start()
    if (auto) stopT.current = window.setTimeout(stop, 5000 + Math.random() * 9000)
  }

  const unwrap = () => {
    const n = left - 1
    partyRef.current?.tear()
    sceneRef.current?.unwrap(left - 1)
    setLeft(n)
    const who = names[holderRef.current] || `Seat ${holderRef.current + 1}`
    let what: string
    if (n === 0) { what = prize.trim() || 'The prize'; partyRef.current?.fanfare(); setPhase('done') }
    else {
      const isSweet = sweets && (layers - n) % 3 === 0
      if (isSweet) what = 'A sweet. Eat it now.'
      else { if (!deck.current.length) deck.current = shuffle(FORFEITS); what = deck.current.pop()! }
      setPhase('revealed')
    }
    setCard(what)
    setLog((l) => [{ who, what }, ...l])
  }

  const who = names[holder] || `Seat ${holder + 1}`
  return (
    <div className={s.page}>
      <div ref={hostRef} className={s.stage} aria-label="The party table in 3D" />
      {failed && <p className={s.no3d}>This page needs WebGL, which this browser has turned off.</p>}

      <aside className={s.card}>
        <p className={s.kick}>Boxing Day · the parlour game</p>
        <h1 className={s.title}>Pass the Parcel</h1>
        <p className={s.how}>The parcel goes round the table while the music plays. Whoever holds it when the music stops takes off one layer and does what is inside.</p>

        <div className={s.status} aria-live="polite">
          {phase === 'ready' && <p>{left} layers wrapped. Press play to start the music.</p>}
          {phase === 'playing' && <p>The parcel is with <b>{who}</b>…</p>}
          {phase === 'stopped' && <p>The music stopped. <b>{who}</b> has the parcel.</p>}
          {(phase === 'revealed' || phase === 'done') && <>
            <p className={s.under}>{who} unwraps a layer and finds:</p>
            <p className={s.reveal}>{card}</p>
          </>}
          {phase === 'done' && <p className={s.under}>That was the last layer. {who} keeps the prize.</p>}
        </div>

        <div className={s.actions}>
          {(phase === 'ready' || phase === 'revealed') && <button type="button" className={s.go} onClick={play}>Play the music</button>}
          {phase === 'playing' && <button type="button" className={s.go} onClick={stop} disabled={auto}>{auto ? 'Music stops on its own' : 'Stop the music'}</button>}
          {phase === 'stopped' && <button type="button" className={s.go} onClick={unwrap}>Unwrap a layer</button>}
          {phase === 'done' && <button type="button" className={s.go} onClick={() => newGame(layers)}>Wrap a new parcel</button>}
          <span className={s.count}>{left} of {layers} layers left</span>
        </div>

        <details className={s.setup}>
          <summary>Guests and parcel</summary>
          <div className={s.names}>
            {names.map((n, i) => <label key={i}><span>Seat {i + 1}</span><input value={n} maxLength={14} onChange={(e) => setNames((a) => a.map((x, j) => (j === i ? e.target.value : x)))} /></label>)}
          </div>
          <label className={s.row}><span>Layers</span><select value={layers} onChange={(e) => newGame(+e.target.value)}>{[4, 5, 6, 7, 8, 9, 10, 11, 12].map((k) => <option key={k}>{k}</option>)}</select></label>
          <label className={s.row}><span>Prize in the middle</span><input value={prize} maxLength={40} onChange={(e) => setPrize(e.target.value)} /></label>
          <label className={s.check}><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Music stops at a random moment</label>
          <label className={s.check}><input type="checkbox" checked={sweets} onChange={(e) => setSweets(e.target.checked)} /> A sweet in every third layer</label>
          <p className={s.small}>Untick the random stop to play host: you stop the music yourself, ideally without looking.</p>
        </details>

        {log.length > 0 && (
          <ol className={s.log} reversed>
            {log.map((l, i) => <li key={log.length - i}><b>{l.who}</b>: {l.what}</li>)}
          </ol>
        )}
      </aside>
    </div>
  )
}
