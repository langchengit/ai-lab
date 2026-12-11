import { useEffect, useMemo, useRef, useState } from 'react'
import { THEMES, build, type Theme } from './scene.ts'
import { createView, type View } from './view.ts'
import s from './shadow-box.module.css'

type Orient = { requestPermission?: () => Promise<string> }

const parseHash = (h: string): { theme: Theme; seed: number } | null => {
  const m = /^#?(dusk|winter|sea|city)-(\d{1,9})$/.exec(h)
  return m ? { theme: m[1] as Theme, seed: Number(m[2]) } : null
}
const newSeed = () => 1 + Math.floor(Math.random() * 99998)

export default function ShadowBox() {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<View | null>(null)
  const [theme, setTheme] = useState<Theme>('dusk')
  const [seed, setSeed] = useState(4127)
  const [light, setLight] = useState(38)
  const [tiltable, setTiltable] = useState(false)
  const [ready, setReady] = useState(false)
  const [tilt, setTilt] = useState<'off' | 'on' | 'denied'>('off')
  const plan = useMemo(() => build(theme, seed), [theme, seed])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const small = window.matchMedia('(max-width: 700px), (pointer: coarse)').matches
    const view = createView(host, small)
    viewRef.current = view
    const fromHash = () => {
      const p = parseHash(window.location.hash)
      if (p) {
        setTheme(p.theme)
        setSeed(p.seed)
      }
      return p
    }
    if (!fromHash()) {
      setTheme(THEMES[Math.floor(Math.random() * THEMES.length)].id)
      setSeed(newSeed())
    }
    setReady(true)
    const move = (e: PointerEvent) => {
      const b = host.getBoundingClientRect()
      view.look(((e.clientX - b.left) / b.width - 0.5) * 2, -((e.clientY - b.top) / b.height - 0.5) * 2)
    }
    const leave = (e: PointerEvent) => { if (e.pointerType === 'mouse') view.look(0, 0) }
    host.addEventListener('pointermove', move)
    host.addEventListener('pointerdown', move)
    host.addEventListener('pointerleave', leave)
    window.addEventListener('hashchange', fromHash)
    setTiltable('DeviceOrientationEvent' in window && window.matchMedia('(pointer: coarse)').matches)
    return () => {
      host.removeEventListener('pointermove', move)
      host.removeEventListener('pointerdown', move)
      host.removeEventListener('pointerleave', leave)
      window.removeEventListener('hashchange', fromHash)
      view.dispose()
      viewRef.current = null
    }
  }, [])

  useEffect(() => { viewRef.current?.show(plan) }, [plan])
  useEffect(() => { viewRef.current?.setLight(light / 100) }, [light, plan])
  useEffect(() => {
    const h = `#${theme}-${seed}`
    if (ready && window.location.hash !== h) window.history.replaceState(null, '', h)
  }, [theme, seed, ready])

  useEffect(() => {
    if (tilt !== 'on') return
    const on = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return
      viewRef.current?.look(e.gamma / 25, -(e.beta - 45) / 25)
    }
    window.addEventListener('deviceorientation', on)
    return () => window.removeEventListener('deviceorientation', on)
  }, [tilt])

  const toggleTilt = async () => {
    if (tilt === 'on') {
      setTilt('off')
      viewRef.current?.look(0, 0)
      return
    }
    const D = (window as unknown as { DeviceOrientationEvent?: Orient }).DeviceOrientationEvent
    try {
      if (D?.requestPermission) setTilt((await D.requestPermission()) === 'granted' ? 'on' : 'denied')
      else setTilt('on')
    } catch {
      setTilt('denied')
    }
  }

  const save = () => {
    const url = viewRef.current?.snapshot()
    if (!url) return
    const a = document.createElement('a')
    a.href = url
    a.download = `shadow-box-${theme}-${seed}.png`
    a.click()
  }

  const themeName = THEMES.find((t) => t.id === theme)?.name ?? ''

  return (
    <main className={s.page}>
      <div className={s.stage}>
        <div ref={hostRef} className={s.box} role="img" aria-label={`Paper shadow box, ${plan.layers.length} layers: ${plan.title}`} />
      </div>

      <div className={s.under}>
        <div className={s.plate}>
          <p className={s.title}>{plan.title}</p>
          <p>{themeName}, seed {seed}</p>
          <p>Paper, light, {plan.layers.length} layers</p>
        </div>

        <div className={s.controls}>
          <div className={s.themes} role="group" aria-label="Scene">
            {THEMES.map((t) => (
              <button key={t.id} type="button" aria-pressed={t.id === theme} onClick={() => { setTheme(t.id); setSeed(newSeed()) }}>{t.name}</button>
            ))}
          </div>
          <div className={s.row}>
            <button type="button" className={s.main} onClick={() => setSeed(newSeed())}>New scene</button>
            <label className={s.slider}>
              <span>Light</span>
              <input type="range" min={0} max={100} value={light} onChange={(e) => setLight(Number(e.target.value))} />
            </label>
          </div>
          <div className={s.row}>
            <button type="button" onClick={save}>Save PNG</button>
            {tiltable && <button type="button" aria-pressed={tilt === 'on'} onClick={toggleTilt}>{tilt === 'denied' ? 'Tilt not allowed' : 'Tilt to look'}</button>}
          </div>
        </div>
      </div>
      <p className={s.note}>Move the pointer over the box, or drag on it, to look in from the side. The seed is kept in the address, so the link opens the same scene.</p>
    </main>
  )
}
