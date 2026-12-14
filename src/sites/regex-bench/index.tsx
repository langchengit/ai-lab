import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { explain } from './explain.ts'
import { createRunner, MATCH_CAP, TIME_LIMIT_MS, type Result, type Runner } from './runner.ts'
import { EXAMPLES, CHEATS, FLAGS } from './data.ts'
import s from './regex-bench.module.css'

const ORDER = 'gimsuy'
const SHOWN_ROWS = 200

type State = { p: string; f: string; t: string; r: string; y: string; n: string }

const first = EXAMPLES[0]
const START: State = { p: first.pattern, f: first.flags, t: first.text, r: first.replace, y: first.yes, n: first.no }

function sortFlags(f: string) {
  return ORDER.split('').filter((c) => f.includes(c)).join('')
}

function lines(v: string) {
  return v.split('\n').filter((l) => l.length > 0)
}

function show(v: string | undefined, max = 60) {
  if (v === undefined) return 'unmatched'
  const j = JSON.stringify(v)
  return j.length > max ? j.slice(0, max - 2) + '..."' : j
}

function readHash(): State | null {
  const h = window.location.hash.slice(1)
  if (!h) return null
  const q = new URLSearchParams(h)
  if (!q.has('p')) return null
  return { p: q.get('p') ?? '', f: sortFlags(q.get('f') ?? ''), t: q.get('t') ?? '', r: q.get('r') ?? '', y: q.get('y') ?? '', n: q.get('n') ?? '' }
}

function writeHash(st: State) {
  const q = new URLSearchParams()
  for (const k of Object.keys(st) as (keyof State)[]) if (st[k]) q.set(k, st[k])
  window.history.replaceState(null, '', '#' + q.toString())
}

export default function RegexBench() {
  const [st, setSt] = useState<State>(START)
  const [result, setResult] = useState<{ res: Result | 'timeout'; key: string } | null>(null)
  const [hot, setHot] = useState(-1)
  const [copied, setCopied] = useState('')
  const runner = useRef<Runner | null>(null)
  const patternRef = useRef<HTMLInputElement>(null)
  const replaceRef = useRef<HTMLInputElement>(null)
  const backRef = useRef<HTMLDivElement>(null)
  const loaded = useRef(false)

  const set = (k: keyof State, v: string) => setSt((o) => ({ ...o, [k]: v }))

  const compile = useMemo(() => {
    try {
      new RegExp(st.p, st.f)
      return { error: '' }
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) }
    }
  }, [st.p, st.f])

  const rows = useMemo(() => explain(st.p, st.f), [st.p, st.f])
  const yes = useMemo(() => lines(st.y), [st.y])
  const no = useMemo(() => lines(st.n), [st.n])
  const key = JSON.stringify(st)

  useEffect(() => {
    const h = readHash()
    // The address bar is an external source that only exists in the browser.
    // oxlint-disable-next-line react/set-state-in-effect
    if (h) setSt(h)
    loaded.current = true
    runner.current = createRunner()
    return () => { runner.current?.dispose(); runner.current = null }
  }, [])

  useEffect(() => {
    if (!loaded.current) return
    const id = window.setTimeout(() => writeHash(st), 300)
    return () => window.clearTimeout(id)
  }, [st])

  useEffect(() => {
    if (compile.error || !runner.current) return
    const k = key
    const job = { pattern: st.p, flags: st.f, text: st.t, replace: st.r, yes, no }
    const id = window.setTimeout(() => {
      runner.current?.run(job, (res) => setResult({ res, key: k }))
    }, 120)
    return () => window.clearTimeout(id)
  }, [key, compile.error, st, yes, no])

  const fresh = result && result.key === key && !compile.error ? result.res : null
  const ok = fresh && fresh !== 'timeout' && fresh.ok ? fresh : null
  const hits = useMemo(() => (ok ? ok.hits : []), [ok])

  const groupNames = useMemo(() => {
    const names: string[] = []
    const re = /\(\?<([A-Za-z_$][\w$]*)>/g
    let m: RegExpExecArray | null
    while ((m = re.exec(st.p)) !== null) names.push(m[1])
    return names
  }, [st.p])

  // Plain and named groups share one numbering, so map each number to its name (or null).
  const groupLabels = useMemo(() => {
    const out: (string | null)[] = []
    const src = st.p
    let inClass = false
    for (let i = 0; i < src.length; i++) {
      const c = src[i]
      if (c === '\\') { i++; continue }
      if (inClass) { if (c === ']') inClass = false; continue }
      if (c === '[') { inClass = true; continue }
      if (c !== '(') continue
      if (src[i + 1] !== '?') { out.push(null); continue }
      const named = /^\?<([A-Za-z_$][\w$]*)>/.exec(src.slice(i + 1))
      if (named) out.push(named[1])
    }
    return out
  }, [st.p])

  const segments = useMemo(() => {
    const out: ReactNode[] = []
    let at = 0
    hits.forEach((h, n) => {
      if (h.i > at) out.push(st.t.slice(at, h.i))
      const cls = [s.mark, n % 2 ? s.markB : s.markA, h.s === '' ? s.zero : '', n === hot ? s.hot : ''].join(' ')
      out.push(<mark key={n} className={cls}>{h.s}</mark>)
      at = h.i + h.s.length
    })
    out.push(st.t.slice(at) + '\n ')
    return out
  }, [hits, st.t, hot])

  const toggleFlag = (c: string) => {
    let f = st.f.includes(c) ? st.f.replace(c, '') : st.f + c
    if (c === 'u' && f.includes('v')) f = f.replace('v', '')
    set('f', sortFlags(f))
  }

  const insert = (ref: RefObject<HTMLInputElement | null>, k: 'p' | 'r', token: string) => {
    const el = ref.current
    const cur = st[k]
    const a = el?.selectionStart ?? cur.length
    const b = el?.selectionEnd ?? cur.length
    set(k, cur.slice(0, a) + token + cur.slice(b))
    window.requestAnimationFrame(() => {
      if (!el) return
      el.focus()
      el.setSelectionRange(a + token.length, a + token.length)
    })
  }

  const copy = async (what: string, label: string) => {
    try {
      await navigator.clipboard.writeText(what)
      setCopied(label)
    } catch {
      setCopied('Copy failed')
    }
    window.setTimeout(() => setCopied(''), 1600)
  }

  const literal = compile.error ? '' : String(new RegExp(st.p, st.f))
  const yesPass = ok ? ok.yes.filter(Boolean).length : 0
  const noPass = ok ? ok.no.filter((v) => !v).length : 0
  const total = yes.length + no.length

  let status: ReactNode
  if (compile.error) status = <span className={s.err}>Syntax error. {compile.error.replace(/^Invalid regular expression: /, '')}</span>
  else if (fresh === 'timeout') status = <span className={s.err}>Stopped after {TIME_LIMIT_MS / 1000} s. This pattern backtracks too much on this text. Look for nested quantifiers like (a+)+.</span>
  else if (fresh && !fresh.ok) status = <span className={s.err}>{fresh.error}</span>
  else if (ok) status = <span>{ok.hits.length}{ok.capped ? '+' : ''} match{ok.hits.length === 1 ? '' : 'es'}{ok.capped ? ` (stopped at ${MATCH_CAP})` : ''}. {ok.ms < 1 ? '<1' : ok.ms.toFixed(0)} ms.</span>
  else status = <span className={s.muted}>Running...</span>

  return (
    <main className={s.page}>
      <header className={s.head}>
        <div>
          <p className={s.kicker}>Sheet RB-1 / JavaScript RegExp / this browser&apos;s engine</p>
          <h1>Regex Bench</h1>
        </div>
        <div className={s.headSide}>
          <label className={s.field}>
            <span>Load an example</span>
            <select
              value=""
              onChange={(e) => {
                const ex = EXAMPLES[Number(e.target.value)]
                if (ex) setSt({ p: ex.pattern, f: ex.flags, t: ex.text, r: ex.replace, y: ex.yes, n: ex.no })
              }}
            >
              <option value="">Choose...</option>
              {EXAMPLES.map((ex, n) => <option key={ex.name} value={n}>{ex.name}</option>)}
            </select>
          </label>
          <div className={s.copyRow}>
            <button type="button" onClick={() => copy(window.location.href.split('#')[0] + '#' + new URLSearchParams(Object.entries(st).filter(([, v]) => v)).toString(), 'Link copied')}>Copy link</button>
            <button type="button" disabled={!literal} onClick={() => copy(literal, 'Literal copied')}>Copy as literal</button>
            <span className={s.copied} aria-live="polite">{copied}</span>
          </div>
        </div>
      </header>

      <section className={s.bar} aria-label="Pattern">
        <label htmlFor="rb-pattern" className={s.label}>Fig. 1. Pattern</label>
        <div className={`${s.patternRow} ${compile.error ? s.bad : ''}`}>
          <span className={s.slash} aria-hidden="true">/</span>
          <input
            id="rb-pattern"
            ref={patternRef}
            className={s.pattern}
            value={st.p}
            onChange={(e) => set('p', e.target.value)}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            aria-invalid={!!compile.error}
          />
          <span className={s.slash} aria-hidden="true">/{st.f}</span>
        </div>
        <div className={s.flags} role="group" aria-label="Flags">
          {FLAGS.map((fl) => (
            <button key={fl.c} type="button" className={s.flag} aria-pressed={st.f.includes(fl.c)} onClick={() => toggleFlag(fl.c)} title={fl.long}>
              <b>{fl.c}</b> {fl.name}
            </button>
          ))}
        </div>
        <p className={s.status} aria-live="polite">{status}</p>
      </section>

      <div className={s.grid}>
        <div className={s.col}>
          <section className={s.panel}>
            <h2><label htmlFor="rb-text">Fig. 2. Test text</label></h2>
            <div className={s.editor}>
              <div className={s.back} ref={backRef} aria-hidden="true">{segments}</div>
              <textarea
                id="rb-text"
                className={s.front}
                value={st.t}
                onChange={(e) => set('t', e.target.value)}
                onScroll={(e) => { if (backRef.current) backRef.current.scrollTop = e.currentTarget.scrollTop }}
                spellCheck={false}
                rows={9}
              />
            </div>
          </section>

          <section className={s.panel}>
            <h2><label htmlFor="rb-replace">Fig. 3. Replace with</label></h2>
            <input id="rb-replace" ref={replaceRef} className={s.input} value={st.r} onChange={(e) => set('r', e.target.value)} spellCheck={false} placeholder="$1, $<name>, $&" />
            <p className={s.small}>Preview{st.f.includes('g') ? ', every match replaced' : ', first match only (turn on g for all)'}:</p>
            <pre className={s.preview}>{ok ? ok.replaced : st.t}</pre>
          </section>

          <section className={s.panel}>
            <h2>Fig. 4. Test cases <span className={s.tally}>{ok && total ? `${yesPass + noPass} of ${total} pass` : ''}</span></h2>
            <p className={s.small}>One case per line. Each line is tested on its own, ignoring the g flag.</p>
            <div className={s.cases}>
              {(['y', 'n'] as const).map((side) => {
                const list = side === 'y' ? yes : no
                const res = ok ? (side === 'y' ? ok.yes : ok.no) : null
                return (
                  <div key={side}>
                    <label className={s.caseHead} htmlFor={`rb-${side}`}>{side === 'y' ? 'Should match' : 'Should not match'}</label>
                    <textarea id={`rb-${side}`} className={s.caseInput} value={st[side]} onChange={(e) => set(side, e.target.value)} spellCheck={false} rows={4} />
                    <ul className={s.caseList}>
                      {list.map((line, n) => {
                        const pass = res ? (side === 'y' ? res[n] : !res[n]) : null
                        return (
                          <li key={n}>
                            <span className={pass === null ? s.wait : pass ? s.pass : s.fail}>{pass === null ? '...' : pass ? 'Pass' : 'Fail'}</span>
                            <code>{show(line, 48)}</code>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )
              })}
            </div>
          </section>
        </div>

        <div className={s.col}>
          <section className={s.panel}>
            <h2>Fig. 5. Reading of the pattern</h2>
            {rows.length === 0 ? <p className={s.small}>An empty pattern matches the empty string at every position.</p> : (
              <ol className={s.rows}>
                {rows.map((r, n) => (
                  <li key={n} className={r.kind === 'bad' ? s.rowBad : ''} style={{ paddingLeft: r.depth * 18 }}>
                    <code className={s[`k_${r.kind}`]}>{r.src || ' '}</code>
                    <span>{r.text}</span>
                  </li>
                ))}
              </ol>
            )}
            {st.f && (
              <p className={s.small}>Flags: {st.f.split('').map((c) => FLAGS.find((x) => x.c === c)?.long).join(' ')}</p>
            )}
          </section>

          <section className={s.panel}>
            <h2>Fig. 6. Matches</h2>
            {hits.length === 0 ? <p className={s.small}>{ok ? 'No matches in the test text.' : 'Nothing to show.'}</p> : (
              <div className={s.tableWrap}>
                <table className={s.table}>
                  <thead>
                    <tr><th scope="col">#</th><th scope="col">At</th><th scope="col">Match</th><th scope="col">Groups</th></tr>
                  </thead>
                  <tbody>
                    {hits.slice(0, SHOWN_ROWS).map((h, n) => (
                      <tr key={n} onMouseEnter={() => setHot(n)} onMouseLeave={() => setHot(-1)} className={n === hot ? s.rowHot : ''}>
                        <td>{n + 1}</td>
                        <td>{h.i}..{h.i + h.s.length}</td>
                        <td><code>{h.s === '' ? 'empty' : show(h.s)}</code></td>
                        <td>
                          {h.g.length === 0 ? <span className={s.muted}>none</span> : h.g.map((g, gi) => {
                            const name = groupLabels[gi] ?? null
                            const pos = h.d?.[gi]
                            return (
                              <div key={gi} className={s.grp}>
                                <b>{gi + 1}{name ? ` ${name}` : ''}</b>
                                <code className={g === undefined ? s.muted : ''}>{show(g, 40)}</code>
                                {pos && <i>{pos[0]}..{pos[1]}</i>}
                              </div>
                            )
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {hits.length > SHOWN_ROWS && <p className={s.small}>Showing the first {SHOWN_ROWS} of {hits.length}.</p>}
              </div>
            )}
            {groupNames.length > 0 && <p className={s.small}>Named groups: {groupNames.join(', ')}.</p>}
          </section>
        </div>
      </div>

      <section className={s.cheat} aria-label="Cheat sheet">
        <h2>Fig. 7. Reference card <span className={s.small}>Select a token to insert it at the cursor.</span></h2>
        <div className={s.cheatGrid}>
          {CHEATS.map((sec) => (
            <div key={sec.title} className={s.cheatSec}>
              <h3>{sec.title}</h3>
              <dl>
                {sec.items.map(([tok, mean]) => (
                  <div key={tok}>
                    <dt>
                      <button type="button" onClick={() => (sec.replace ? insert(replaceRef, 'r', tok) : insert(patternRef, 'p', tok))} aria-label={`Insert ${tok}`}>{tok}</button>
                    </dt>
                    <dd>{mean}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </section>

      <footer className={s.foot}>
        <p>Matching uses this browser&apos;s own RegExp in a background worker. It stops after {MATCH_CAP.toLocaleString('en')} matches or {TIME_LIMIT_MS / 1000} seconds. The reading in Fig. 5 comes from a small parser written for this page and may be wrong on rare syntax; it says so when it is unsure. The state of the bench is kept in the address bar, so a copied link opens the same sheet.</p>
      </footer>
    </main>
  )
}
