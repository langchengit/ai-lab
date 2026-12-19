import { useMemo, useState } from 'react'
import { lay, roomPoly, groutKgPerM2, type Pattern } from './layout'
import s from './tile-setter.module.css'

type Units = 'metric' | 'imperial'
const PATTERNS: { id: Pattern; name: string }[] = [
  { id: 'grid', name: 'Straight grid' },
  { id: 'half', name: 'Half offset' },
  { id: 'third', name: 'Third offset' },
  { id: 'diagonal', name: 'Diagonal, 45°' },
]
const IN = 25.4, FT = 304.8

function Num({ label, value, onChange, step, unit, min = 0 }: { label: string; value: number; onChange: (v: number) => void; step: number; unit: string; min?: number }) {
  return (
    <label className={s.field}>
      <span>{label}</span>
      <span className={s.inputRow}>
        <input type="number" inputMode="decimal" value={Number.isFinite(value) ? value : ''} step={step} min={min} onChange={(e) => onChange(e.target.valueAsNumber)} />
        <em>{unit}</em>
      </span>
    </label>
  )
}

const r2 = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d

export default function TileSetter() {
  const [units, setUnits] = useState<Units>('metric')
  // stored in millimetres
  const [room, setRoom] = useState({ w: 3200, l: 2400, notchW: 900, notchL: 800 })
  const [tile, setTile] = useState({ tw: 300, tl: 600, joint: 3, depth: 9 })
  const [pattern, setPattern] = useState<Pattern>('half')
  const [fromCentre, setFromCentre] = useState(true)
  const [waste, setWaste] = useState(10)
  const [perBox, setPerBox] = useState(8)

  const big = units === 'metric' ? 1000 : FT
  const small = units === 'metric' ? 1 : IN
  const bigU = units === 'metric' ? 'm' : 'ft'
  const smallU = units === 'metric' ? 'mm' : 'in'

  const ok = room.w > 100 && room.l > 100 && tile.tw >= 20 && tile.tl >= 20 && tile.joint >= 0 && tile.depth > 0
  const res = useMemo(() => (ok ? lay(room, { tw: tile.tw, tl: tile.tl, joint: tile.joint, pattern, fromCentre }) : null), [ok, room, tile, pattern, fromCentre])
  const poly = roomPoly(room)

  const area = res ? res.area / 1e6 : 0
  const laid = res ? res.full + res.cut : 0
  const order = Math.ceil(laid * (1 + (Number.isFinite(waste) ? waste : 0) / 100))
  const boxes = perBox > 0 ? Math.ceil(order / perBox) : 0
  const kgM2 = groutKgPerM2({ tw: tile.tw, tl: tile.tl, joint: tile.joint, pattern, fromCentre }, tile.depth)
  const groutKg = kgM2 * area * 1.1
  const areaShown = units === 'metric' ? `${r2(area)} m²` : `${r2(area * 10.7639, 1)} sq ft`

  const pad = Math.max(room.w, room.l) * 0.04
  const vb = `${-pad} ${-pad} ${room.w + pad * 2} ${room.l + pad * 2}`
  const stroke = Math.max(room.w, room.l) / 400

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Floor and wall tiling · quantity sheet</p>
        <h1 className={s.title}>Tile Setter</h1>
        <p className={s.lede}>Lays your tile over the room, counts every whole tile and every cut, then works out the order, the boxes and the grout.</p>
      </header>

      <div className={s.grid}>
        <section className={s.form} aria-label="Room and tile">
          <div className={s.units} role="radiogroup" aria-label="Units">
            {(['metric', 'imperial'] as Units[]).map((u) => (
              <button key={u} type="button" role="radio" aria-checked={units === u} className={units === u ? s.on : ''} onClick={() => setUnits(u)}>{u === 'metric' ? 'Metric' : 'Imperial'}</button>
            ))}
          </div>
          <h2 className={s.h2}>Room</h2>
          <div className={s.pair}>
            <Num label="Width" value={r2(room.w / big)} step={0.1} unit={bigU} onChange={(v) => setRoom({ ...room, w: v * big })} />
            <Num label="Length" value={r2(room.l / big)} step={0.1} unit={bigU} onChange={(v) => setRoom({ ...room, l: v * big })} />
          </div>
          <p className={s.note}>For an L-shaped room, cut a notch out of the far corner. Leave it at 0 for a rectangle.</p>
          <div className={s.pair}>
            <Num label="Notch width" value={r2(room.notchW / big)} step={0.1} unit={bigU} onChange={(v) => setRoom({ ...room, notchW: v * big })} />
            <Num label="Notch length" value={r2(room.notchL / big)} step={0.1} unit={bigU} onChange={(v) => setRoom({ ...room, notchL: v * big })} />
          </div>
          <h2 className={s.h2}>Tile</h2>
          <div className={s.pair}>
            <Num label="Tile width" value={r2(tile.tw / small, 1)} step={units === 'metric' ? 10 : 0.5} unit={smallU} onChange={(v) => setTile({ ...tile, tw: v * small })} />
            <Num label="Tile length" value={r2(tile.tl / small, 1)} step={units === 'metric' ? 10 : 0.5} unit={smallU} onChange={(v) => setTile({ ...tile, tl: v * small })} />
          </div>
          <div className={s.pair}>
            <Num label="Joint" value={r2(tile.joint / small, units === 'metric' ? 1 : 3)} step={units === 'metric' ? 0.5 : 0.0625} unit={smallU} onChange={(v) => setTile({ ...tile, joint: v * small })} />
            <Num label="Tile thickness" value={r2(tile.depth / small, units === 'metric' ? 1 : 3)} step={units === 'metric' ? 1 : 0.0625} unit={smallU} onChange={(v) => setTile({ ...tile, depth: v * small })} />
          </div>
          <label className={s.field}>
            <span>Pattern</span>
            <select value={pattern} onChange={(e) => setPattern(e.target.value as Pattern)}>
              {PATTERNS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className={s.check}>
            <input type="checkbox" checked={fromCentre} onChange={(e) => setFromCentre(e.target.checked)} />
            Start from the centre of the room (even cuts at both walls)
          </label>
          <h2 className={s.h2}>Order</h2>
          <div className={s.pair}>
            <Num label="Extra for breakage" value={waste} step={1} unit="%" onChange={setWaste} />
            <Num label="Tiles per box" value={perBox} step={1} unit="tiles" min={1} onChange={setPerBox} />
          </div>
        </section>

        <section className={s.out} aria-label="Layout and quantities">
          <div className={s.drawing}>
            {res ? (
              <svg viewBox={vb} role="img" aria-label={`Layout: ${res.full} whole tiles and ${res.cut} cut tiles`}>
                <defs>
                  <clipPath id="ts-room"><polygon points={poly.map((p) => p.join(',')).join(' ')} /></clipPath>
                  <pattern id="ts-hatch" width={stroke * 8} height={stroke * 8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <line x1="0" y1="0" x2="0" y2={stroke * 8} stroke="#2856a3" strokeWidth={stroke * 1.2} />
                  </pattern>
                </defs>
                <polygon points={poly.map((p) => p.join(',')).join(' ')} fill="#b9b3a6" />
                <g clipPath="url(#ts-room)">
                  {res.tiles.map((t, i) => (
                    <polygon key={i} points={t.pts.map((p) => p.join(',')).join(' ')} fill={t.state === 'full' ? '#fbfaf6' : 'url(#ts-hatch)'} stroke="none" />
                  ))}
                  {res.tiles.filter((t) => t.state === 'cut').map((t, i) => (
                    <polygon key={'c' + i} points={t.pts.map((p) => p.join(',')).join(' ')} fill="#fbfaf6" fillOpacity={0.55} stroke="none" />
                  ))}
                </g>
                <polygon points={poly.map((p) => p.join(',')).join(' ')} fill="none" stroke="#161616" strokeWidth={stroke * 2.5} />
                {fromCentre && (
                  <g stroke="#c2410c" strokeWidth={stroke} strokeDasharray={`${stroke * 6} ${stroke * 4}`}>
                    <line x1={room.w / 2} y1={-pad * 0.6} x2={room.w / 2} y2={room.l + pad * 0.6} />
                    <line x1={-pad * 0.6} y1={room.l / 2} x2={room.w + pad * 0.6} y2={room.l / 2} />
                  </g>
                )}
              </svg>
            ) : (
              <p className={s.warn}>{ok ? 'That is more than 6,000 tiles to draw. Try a bigger tile or a smaller room.' : 'Enter a room and a tile size to see the layout.'}</p>
            )}
            <p className={s.legend}><span className={s.swFull} /> Whole tile <span className={s.swCut} /> Cut tile {fromCentre && <><span className={s.swLine} /> Centre lines</>}</p>
          </div>

          {res && (
            <dl className={s.sheet}>
              <div><dt>Floor area</dt><dd>{areaShown}</dd></div>
              <div><dt>Whole tiles</dt><dd>{res.full}</dd></div>
              <div><dt>Cut tiles</dt><dd>{res.cut}</dd></div>
              <div className={s.key}><dt>Tiles to order</dt><dd>{order}</dd><small>{laid} laid, plus {Number.isFinite(waste) ? waste : 0}% for breakage</small></div>
              <div className={s.key}><dt>Boxes</dt><dd>{boxes}</dd><small>{perBox} per box, {boxes * perBox - order} spare</small></div>
              <div><dt>Grout</dt><dd>{units === 'metric' ? `${r2(groutKg, 1)} kg` : `${r2(groutKg * 2.20462, 1)} lb`}</dd><small>{r2(kgM2, 2)} kg/m² plus 10%</small></div>
            </dl>
          )}
          <p className={s.method}>
            How it counts: each tile is placed on the pattern and tested at 36 points and its four corners. All inside is a whole tile; some inside is a cut, and a cut uses up a whole tile because offcuts rarely fit elsewhere. Grout is the joint volume, (width + length) × joint × depth ÷ ((width + joint) × (length + joint)) litres per square metre, at 1.7 kg a litre for a cement grout. Check the bag, since densities vary.
          </p>
        </section>
      </div>
    </main>
  )
}
