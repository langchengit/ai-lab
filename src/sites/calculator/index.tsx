import { useCallback, useEffect, useState } from 'react'
import s from './calculator.module.css'

const KEYS = ['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', '.', '⌫', '=']

function evaluate(expr: string): string {
  const js = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
  if (!/^[\d+\-*/().\s]*$/.test(js) || js.trim() === '') return ''
  try {
    const v = Function(`"use strict"; return (${js})`)() as number
    if (!Number.isFinite(v)) return 'Error'
    return String(Math.round(v * 1e10) / 1e10)
  } catch {
    return 'Error'
  }
}

export default function Calculator() {
  const [expr, setExpr] = useState('')
  const [history, setHistory] = useState<{ expr: string; result: string }[]>([])

  const press = useCallback(
    (k: string) => {
      if (k === 'C') return setExpr('')
      if (k === '⌫') return setExpr((e) => e.slice(0, -1))
      if (k === '=') {
        const r = evaluate(expr)
        if (r && r !== 'Error') {
          setHistory((h) => [{ expr, result: r }, ...h].slice(0, 20))
          setExpr(r)
        } else if (r === 'Error') setExpr('Error')
        return
      }
      setExpr((e) => (e === 'Error' ? k : e + k))
    },
    [expr],
  )

  useEffect(() => {
    const map: Record<string, string> = { '*': '×', '/': '÷', '-': '−', Enter: '=', Backspace: '⌫', Escape: 'C' }
    const onKey = (e: KeyboardEvent) => {
      const k = map[e.key] ?? e.key
      if (KEYS.includes(k)) {
        e.preventDefault()
        press(k)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [press])

  const preview = expr && expr !== 'Error' ? evaluate(expr) : ''

  return (
    <div className={s.page}>
      <div className={s.calc}>
        <div className={s.screen}>
          <div className={s.expr}>{expr || '0'}</div>
          <div className={s.preview}>{preview && preview !== expr ? `= ${preview}` : ' '}</div>
        </div>
        <div className={s.keys}>
          {KEYS.map((k) => (
            <button
              key={k}
              onClick={() => press(k)}
              className={`${s.key} ${'÷×−+'.includes(k) ? s.op : ''} ${k === '=' ? s.eq : ''} ${k === 'C' ? s.clear : ''}`}
            >
              {k}
            </button>
          ))}
        </div>
      </div>
      <aside className={s.history}>
        <h3>History</h3>
        {history.length === 0 && <p className={s.empty}>Your calculations show up here. Click one to reuse it.</p>}
        {history.map((h, i) => (
          <button key={i} className={s.hrow} onClick={() => setExpr(h.result)}>
            <span>{h.expr}</span>
            <strong>{h.result}</strong>
          </button>
        ))}
      </aside>
    </div>
  )
}
