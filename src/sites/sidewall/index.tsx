import { useId, useState } from 'react'
import { BUILD, LOAD, PREFIX, SPEED, dims, dotDate, parse, speedOf, weekStart, type Size } from './data'
import s from './sidewall.module.css'

const EXAMPLES = ['205/55R16 91V', 'P225/65R17 102H', 'LT265/70R17 121/118S', '245/40ZR18 97Y', '175/65R14 82T']
const fmt = (n: number, d = 0) => n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d })

export default function Sidewall() {
  const [code, setCode] = useState('205/55R16 91V')
  const [dot, setDot] = useState('DOT U2LL LMLR 2319')
  const [other, setOther] = useState('225/45R17')
  const sz = parse(code)
  const dd = dotDate(dot.trim().split(/\s+/).pop() ?? '')
  const id = useId()

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Service manual, section 4</p>
        <h1 className={s.title}>Sidewall</h1>
        <p className={s.lede}>Type the size printed on a tyre and each part is read back to you, with the load and speed tables, the date code and a size comparison.</p>
      </header>

      <section className={s.inputs}>
        <label className={s.field} htmlFor={id + 'c'}>
          <span>Size and service description</span>
          <input id={id + 'c'} value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} autoComplete="off" aria-invalid={!sz} />
        </label>
        <label className={s.field} htmlFor={id + 'd'}>
          <span>DOT code (optional)</span>
          <input id={id + 'd'} value={dot} onChange={(e) => setDot(e.target.value)} spellCheck={false} autoComplete="off" />
        </label>
        <div className={s.examples}>
          <span>Try</span>
          {EXAMPLES.map((e) => <button key={e} type="button" onClick={() => setCode(e)} aria-pressed={code === e}>{e}</button>)}
        </div>
      </section>

      <Tyre code={code} dot={dot} ok={!!sz} />

      {sz ? <Decode sz={sz} /> : (
        <p className={s.bad}>That does not read as a tyre size. It should look like 205/55R16 91V: width, a slash, aspect ratio, R, rim size, then load index and speed letter.</p>
      )}

      {dd && (
        <section className={s.block}>
          <h2 className={s.h2}><Num n={8} /> Date of manufacture</h2>
          <p className={s.p}>
            The last group of the DOT code, <b>{dot.trim().split(/\s+/).pop()}</b>, is the week and year it was made: week {dd.week} of {dd.year}
            {dd.old ? ' (a three digit code means the 1990s, and the decade is a guess)' : `, the week starting ${weekStart(dd.year, dd.week).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}`}.
            Rubber hardens with age whatever the tread depth, and many makers advise replacing tyres ten years after manufacture.
          </p>
        </section>
      )}

      {sz && <Compare a={sz} other={other} setOther={setOther} />}

      <section className={s.block}>
        <h2 className={s.h2}>Other marks</h2>
        <dl className={s.marks}>
          <div><dt>M+S</dt><dd>Mud and snow. A tread pattern rule only; no snow test is required.</dd></div>
          <div><dt>Mountain and snowflake</dt><dd>Three peaks with a snowflake. The tyre passed a standard snow traction test.</dd></div>
          <div><dt>XL or Extra Load</dt><dd>Reinforced to carry more at a higher pressure than a standard tyre of the same size.</dd></div>
          <div><dt>RF, RFT, ROF, SSR</dt><dd>Run flat names. Stiff sidewalls let the car keep going a short way after a puncture.</dd></div>
          <div><dt>TWI or a small triangle</dt><dd>Tread wear indicator. Bars in the grooves at 1.6 mm, the legal minimum in the EU and many other places.</dd></div>
          <div><dt>Max press</dt><dd>The most the tyre can hold, not what to run. Use the pressure on the car's door pillar placard.</dd></div>
          <div><dt>Treadwear, traction, temperature</dt><dd>US UTQG grades. Treadwear is relative to a control tyre graded 100. Traction AA to C is wet braking. Temperature A to C is heat resistance.</dd></div>
          <div><dt>E with a number in a circle</dt><dd>Approved under UN ECE rules. The number is the approving country, such as E1 for Germany or E11 for the UK.</dd></div>
          <div><dt>Outside, Rotation arrow</dt><dd>Asymmetric and directional tyres must face out or turn one way.</dd></div>
        </dl>
      </section>

      <section className={s.block}>
        <h2 className={s.h2}>Load index</h2>
        <p className={s.p}>Maximum load per tyre at its rated pressure.</p>
        <div className={s.loadGrid} role="table" aria-label="Load index table">
          {Object.entries(LOAD).map(([li, kg]) => (
            <div key={li} role="row" className={s.li} data-on={sz?.load.includes(Number(li)) ? '1' : '0'}>
              <span role="cell">{li}</span><span role="cell">{kg} kg</span>
            </div>
          ))}
        </div>
      </section>

      <section className={s.block}>
        <h2 className={s.h2}>Speed symbol</h2>
        <p className={s.p}>The highest speed the tyre can hold at its load. Z in the size (ZR) means over 240 km/h; a letter in brackets, such as (Y), means over 300.</p>
        <table className={s.speed}>
          <thead><tr><th>Symbol</th><th>km/h</th><th>mph</th></tr></thead>
          <tbody>
            {SPEED.map(([k, kmh, mph]) => (
              <tr key={k} data-on={sz?.speed === k ? '1' : '0'}><td>{k}</td><td>{kmh}</td><td>{mph}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <footer className={s.foot}>
        Load and speed tables follow ETRTO and ISO 4000. Sizes are nominal; a real tyre on a real rim measures a little different.
      </footer>
    </main>
  )
}

function Num({ n }: { n: number }) {
  return <span className={s.num} aria-hidden="true">{n}</span>
}

function Decode({ sz }: { sz: Size }) {
  const d = dims(sz)
  const sp = speedOf(sz.speed)
  const rows: [number, string, string, string][] = [
    [1, 'Type', sz.prefix || 'none', PREFIX[sz.prefix] ?? ''],
    [2, 'Width', `${sz.width} mm`, `Section width, wall to wall, on the measuring rim. ${fmt(sz.width / 25.4, 1)} in.`],
    [3, 'Aspect ratio', `${sz.aspect}%`, `Sidewall height as a share of width: ${fmt(d.side)} mm (${fmt(d.side / 25.4, 1)} in).`],
    [4, 'Construction', sz.zr ? 'ZR' : sz.build, (sz.zr ? 'Z: rated over 240 km/h. ' : '') + (BUILD[sz.build] ?? '')],
    [5, 'Rim', `${sz.rim} in`, `Fits a wheel ${sz.rim} inches across the bead seat.`],
    [6, 'Load index', sz.load.length ? sz.load.join('/') : 'none', sz.load.length
      ? sz.load.map((l, i) => LOAD[l] ? `${i ? 'dual fitting ' : sz.load.length > 1 ? 'single ' : ''}${LOAD[l]} kg (${fmt(LOAD[l] * 2.20462)} lb)` : `${l} is outside the table`).join(', ') + ' per tyre.'
      : 'No load index given.'],
    [7, 'Speed symbol', sz.speed || 'none', sp ? `Up to ${sp[1]} km/h (${sp[2]} mph).` : sz.zr ? 'ZR with no symbol: over 240 km/h, ask the maker for the limit.' : 'No speed symbol given.'],
  ]
  return (
    <section className={s.block}>
      <table className={s.decode}>
        <tbody>
          {rows.map(([n, k, v, note]) => (
            <tr key={n}>
              <th scope="row"><Num n={n} /> {k}</th>
              <td className={s.val}>{v}</td>
              <td>{note}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className={s.figs}>
        <div><dt>Overall diameter</dt><dd>{fmt(d.dia)} mm</dd></div>
        <div><dt>Circumference</dt><dd>{fmt(d.circ)} mm</dd></div>
        <div><dt>Turns per km</dt><dd>{fmt(d.revs)}</dd></div>
        <div><dt>Turns per mile</dt><dd>{fmt(d.revs * 1.609344)}</dd></div>
      </dl>
    </section>
  )
}

function Compare({ a, other, setOther }: { a: Size; other: string; setOther: (v: string) => void }) {
  const b = parse(other)
  const da = dims(a), db = b ? dims(b) : null
  const pct = db ? (db.dia / da.dia - 1) * 100 : 0
  return (
    <section className={s.block}>
      <h2 className={s.h2}>Compare a size</h2>
      <label className={s.field}>
        <span>New size</span>
        <input value={other} onChange={(e) => setOther(e.target.value)} spellCheck={false} autoComplete="off" aria-invalid={!b} />
      </label>
      {db ? (
        <>
          <dl className={s.figs}>
            <div><dt>Diameter</dt><dd>{pct >= 0 ? '+' : ''}{fmt(pct, 1)}%</dd></div>
            <div><dt>Ground clearance</dt><dd>{(db.dia - da.dia) / 2 >= 0 ? '+' : ''}{fmt((db.dia - da.dia) / 2, 1)} mm</dd></div>
            <div><dt>Speedo shows 100</dt><dd>{fmt(100 * (db.dia / da.dia), 1)} real</dd></div>
            <div><dt>Width</dt><dd>{b!.width - a.width >= 0 ? '+' : ''}{b!.width - a.width} mm</dd></div>
          </dl>
          <p className={s.p}>{Math.abs(pct) <= 3 ? 'Within 3% of the original diameter, the usual rule of thumb for a safe swap.' : 'More than 3% off the original diameter. The speedometer, ABS and gearing will notice.'}</p>
        </>
      ) : <p className={s.bad}>Type a size such as 225/45R17.</p>}
    </section>
  )
}

// The sidewall itself: a slice of tyre with the code moulded round it.
function Tyre({ code, dot, ok }: { code: string; dot: string; ok: boolean }) {
  const W = 900, R = 1300, cx = W / 2, cy = R + 40
  const path = (r: number) => {
    const a0 = -Math.PI / 2 - 0.36, a1 = -Math.PI / 2 + 0.36
    return `M ${cx + r * Math.cos(a0)} ${cy + r * Math.sin(a0)} A ${r} ${r} 0 0 1 ${cx + r * Math.cos(a1)} ${cy + r * Math.sin(a1)}`
  }
  const id = useId().replace(/:/g, '')
  const shown = code.trim().toUpperCase() || ' '
  return (
    <figure className={s.tyre}>
      <svg viewBox={`0 0 ${W} 260`} role="img" aria-label={`A tyre sidewall marked ${shown}`}>
        <defs>
          <path id={id + 'a'} d={path(R - 70)} />
          <path id={id + 'b'} d={path(R - 140)} />
        </defs>
        <circle cx={cx} cy={cy} r={R} className={s.rubber} />
        <circle cx={cx} cy={cy} r={R - 190} className={s.rim} />
        {Array.from({ length: 60 }, (_, i) => {
          const a = -Math.PI / 2 - 0.42 + (i / 59) * 0.84
          return <line key={i} x1={cx + (R - 4) * Math.cos(a)} y1={cy + (R - 4) * Math.sin(a)} x2={cx + (R - 22) * Math.cos(a)} y2={cy + (R - 22) * Math.sin(a)} className={s.tread} />
        })}
        <text className={s.mould} data-ok={ok ? '1' : '0'}>
          <textPath href={`#${id}a`} startOffset="50%" textAnchor="middle">{shown}</textPath>
        </text>
        <text className={s.mouldSmall}>
          <textPath href={`#${id}b`} startOffset="50%" textAnchor="middle">{dot.toUpperCase()}</textPath>
        </text>
      </svg>
    </figure>
  )
}
