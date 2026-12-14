import { useEffect, useRef, useState, type FormEvent } from 'react'
import { PLACES, SAMPLES, cap, logArticle, type Entry } from './clerk.ts'
import { createRoom, type Room } from './room.ts'
import s from './lost-property.module.css'

const KEY = 'ai-lab:lost-property:ledger'

function load(): Entry[] {
  try {
    const raw = window.localStorage.getItem(KEY)
    const v = raw ? JSON.parse(raw) : []
    return Array.isArray(v) ? v.filter((e) => e && typeof e.ref === 'string') : []
  } catch { return [] }
}

function save(list: Entry[]) {
  try { window.localStorage.setItem(KEY, JSON.stringify(list)) } catch { /* storage unavailable */ }
}

function nice(d: string) {
  const [y, m, day] = d.split('-').map(Number)
  const months = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.']
  return `${day} ${months[(m || 1) - 1]} ${y}`
}

export default function LostProperty() {
  const [entries, setEntries] = useState<Entry[]>(load)
  const [item, setItem] = useState('')
  const [placeId, setPlaceId] = useState(PLACES[0].id)
  const [selected, setSelected] = useState<string | null>(null)
  const host = useRef<HTMLDivElement>(null)
  const room = useRef<Room | null>(null)
  const focusNext = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const currentParcels = useRef<{ ref: string; slot: number }[]>([])

  useEffect(() => {
    let alive = true
    let made: Room | null = null
    const start = () => {
      if (!alive || !host.current) return
      try { made = createRoom(host.current) } catch { made = null }
      room.current = made
      made?.onPick((ref) => setSelected(ref))
      if (made) made.setParcels(currentParcels.current, currentParcels.current[0]?.ref ?? null, false)
    }
    // Wait for the typewriter face so the painted labels use it.
    const fonts = document.fonts
      ? Promise.all([document.fonts.load('600 40px "Barlow Condensed"'), document.fonts.load('20px "Special Elite"')])
      : Promise.resolve([])
    const timer = window.setTimeout(start, 4000)
    fonts.then(() => { window.clearTimeout(timer); start() }, () => {})
    return () => { alive = false; window.clearTimeout(timer); made?.dispose(); room.current = null }
  }, [])

  useEffect(() => {
    currentParcels.current = entries.map((e) => ({ ref: e.ref, slot: e.slot }))
    room.current?.setParcels(currentParcels.current, entries[0]?.ref ?? null, focusNext.current)
    focusNext.current = false
  }, [entries])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!item.trim()) { input.current?.focus(); return }
    const serial = (entries.reduce((m, x) => Math.max(m, x.serial), 0) || 0) + 1
    const entry = logArticle(item, placeId, serial, entries.map((x) => x.slot), new Date())
    const next = [entry, ...entries].slice(0, 200)
    focusNext.current = true
    setEntries(next)
    setSelected(entry.ref)
    save(next)
    setItem('')
  }

  const showOnShelf = (ref: string) => {
    room.current?.setParcels(currentParcels.current, ref, true)
  }

  const writeOff = () => {
    if (!window.confirm('Write off every article you have handed in? The shelf and ledger will be cleared.')) return
    setEntries([])
    setSelected(null)
    save([])
  }

  const random = () => {
    const pool = SAMPLES.filter((x) => x !== item)
    setItem(pool[Math.floor(Math.random() * pool.length)])
    setPlaceId(PLACES[Math.floor(Math.random() * PLACES.length)].id)
  }

  const t = entries.find((e) => e.ref === selected) ?? entries[0] ?? null

  return (
    <main className={s.page}>
      <header className={s.mast}>
        <p className={s.kicker}>Municipal Transit Commission <span>Department of Lost Property</span></p>
        <h1>Lost Property</h1>
        <div className={s.hours}>
          <b>Window 3</b>
          <span>Open 9 to 4</span>
          <span>Closed Wednesdays</span>
        </div>
        <p className={s.lede}>Hand in something you found. The clerk enters it in the ledger, puts it on a shelf and gives you a claim ticket. Your articles stay on the shelf next time you call.</p>
      </header>

      <div className={s.desk}>
        <div className={s.left}>
          <form className={s.form} onSubmit={submit}>
            <p className={s.formNo}>Form LP-1 <span>Article handed in</span></p>
            <label className={s.field}>
              <span>1. Article found</span>
              <input
                ref={input}
                value={item}
                maxLength={48}
                onChange={(e) => setItem(e.target.value)}
                placeholder="one brown leather glove"
                autoComplete="off"
              />
            </label>
            <label className={s.field}>
              <span>2. Where found</span>
              <select value={placeId} onChange={(e) => setPlaceId(e.target.value)}>
                {PLACES.map((p) => <option key={p.id} value={p.id}>{cap(p.label)}</option>)}
              </select>
            </label>
            <div className={s.actions}>
              <button type="submit" className={s.stampBtn} disabled={!item.trim()}>Hand it in</button>
              <button type="button" className={s.plain} onClick={random}>Empty a pocket</button>
            </div>
          </form>

          <section className={s.ticketArea} aria-label="Claim ticket">
            {t ? (
              <>
                <div className={s.ticket}>
                  <div className={s.stub}>
                    <span className={s.small}>Stub</span>
                    <b>{t.ref}</b>
                    <span>{cap(t.item)}</span>
                    <span>{t.shelf}</span>
                  </div>
                  <div className={s.main}>
                    <p className={s.tHead}>Municipal Transit Commission<br /><span>Lost Property Office, Window 3</span></p>
                    <p className={s.tTitle}>Claim ticket <b>{t.ref}</b></p>
                    <dl className={s.tFields}>
                      <div><dt>Article</dt><dd>{cap(t.item)}</dd></div>
                      <div><dt>Found at</dt><dd>{cap(t.place)}</dd></div>
                      <div><dt>Received</dt><dd>{nice(t.received)}, {t.time}</dd></div>
                      <div><dt>Held until</dt><dd>{nice(t.hold)}</dd></div>
                      <div><dt>Shelf</dt><dd>{t.shelf}</dd></div>
                      <div><dt>Fee on claim</dt><dd>{t.fee}</dd></div>
                    </dl>
                    <p className={s.fine}>Present this ticket at Window 3 with proof of ownership. The Commission accepts no responsibility for umbrellas.</p>
                    <div className={s.stamp} aria-hidden="true"><span>Received</span><small>{nice(t.received)}</small></div>
                  </div>
                </div>
                <div className={s.tActions}>
                  <button type="button" className={s.plain} onClick={() => window.print()}>Print ticket</button>
                  {t.slot >= 0 && <button type="button" className={s.plain} onClick={() => showOnShelf(t.ref)}>Show on shelf</button>}
                </div>
              </>
            ) : (
              <p className={s.none}>No ticket yet. Your claim ticket appears here once the clerk has logged an article.</p>
            )}
          </section>
        </div>

        <figure className={s.room}>
          <div ref={host} className={s.canvas} />
          <figcaption>Pigeonholes A1 to F5. Brown paper parcels are yours. Click one to see its ticket.</figcaption>
        </figure>
      </div>

      <section className={s.ledger} aria-labelledby="ledger-h">
        <div className={s.ledgerHead}>
          <h2 id="ledger-h">Ledger of articles received</h2>
          <span>{entries.length === 1 ? '1 entry' : `${entries.length} entries`}</span>
        </div>
        {entries.length === 0 ? (
          <p className={s.empty}>No articles handed in at this window yet.</p>
        ) : (
          <table className={s.table}>
            <thead>
              <tr><th>No.</th><th>Received</th><th>Article</th><th>Found at</th><th>Condition</th><th>Shelf</th><th>Clerk's remarks</th></tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.ref} className={e.ref === t?.ref ? s.sel : undefined}>
                  <td data-l="No.">
                    <button type="button" className={s.refBtn} onClick={() => setSelected(e.ref)} aria-pressed={e.ref === t?.ref}>{e.ref}</button>
                  </td>
                  <td data-l="Received">{nice(e.received)}</td>
                  <td data-l="Article" className={s.art}>{cap(e.item)}</td>
                  <td data-l="Found at">{cap(e.place)}</td>
                  <td data-l="Condition">{e.condition}</td>
                  <td data-l="Shelf">{e.shelf}</td>
                  <td data-l="Remarks" className={s.remark}>{e.remark}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {entries.length > 0 && <button type="button" className={s.writeOff} onClick={writeOff}>Write off all my articles</button>}
      </section>

      <footer className={s.foot}>Clerk on duty: H. Pell. Entries, remarks and the office are fiction. Your articles are kept in this browser only.</footer>
    </main>
  )
}
