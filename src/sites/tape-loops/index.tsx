import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { TapeEngine, toneHz, type EchoParams, type LoopParams, type Snap } from './engine.ts'
import { drawDeck } from './draw.ts'
import { SOURCES, normalize, render, type SourceId } from './sources.ts'
import s from './tape-loops.module.css'

const MAX_REC = 12
const NAMES = ['A', 'B', 'C']
const BASE = { on: true, level: 0.75, wow: 0.3, flutter: 0.25, drive: 0.3, tone: 0.85, hiss: 0.2, wear: 0.4 }
const FIRST: LoopParams[] = [
  { ...BASE, length: 6.1, start: 0, pan: -0.6 },
  { ...BASE, length: 7.7, start: 0, pan: 0 },
  { ...BASE, length: 9.3, start: 0, pan: 0.6 },
]
const FIRST_ECHO: EchoParams = { time: 0.42, feedback: 0.35, mix: 0.22 }
const EMPTY: Snap = { pos: 0, len: 1, passes: 0, vu: 0, peaks: null, playing: false, on: true, wearPct: 0 }

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
function realign(ls: LoopParams[]): string {
  const on = ls.filter((l) => l.on).map((l) => Math.round(l.length * 10))
  if (on.length < 2) return ''
  const secs = on.reduce((a, b) => (a / gcd(a, b)) * b) / 10
  if (secs < 120) return `${secs.toFixed(1)} s`
  const m = Math.round(secs / 60)
  if (m < 60) return `${m}\u00a0min`
  return `${Math.floor(m / 60)}\u00a0h ${m % 60}\u00a0min`
}

type Ctl = { label: string; min: number; max: number; step: number; value: number; fmt: (v: number) => string; set: (v: number) => void; disabled?: boolean }
function Slider({ label, min, max, step, value, fmt, set, disabled }: Ctl) {
  const id = useId()
  return (
    <div className={s.ctl}>
      <label htmlFor={id}><span>{label}</span><output htmlFor={id}>{fmt(value)}</output></label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => set(Number(e.target.value))} />
    </div>
  )
}
const pct = (v: number) => `${Math.round(v * 100)}%`
const sec = (v: number) => `${v.toFixed(1)} s`
const panFmt = (v: number) => (Math.abs(v) < 0.05 ? 'C' : `${v < 0 ? 'L' : 'R'} ${Math.round(Math.abs(v) * 100)}`)
const hzFmt = (v: number) => { const f = toneHz(v); return f >= 1000 ? `${(f / 1000).toFixed(1)} kHz` : `${Math.round(f)} Hz` }

type Rec = { stream: MediaStream; rec: MediaRecorder; timer: number; t0: number }

export default function TapeLoops() {
  const [loops, setLoops] = useState<LoopParams[]>(FIRST)
  const [echo, setEcho] = useState<EchoParams>(FIRST_ECHO)
  const [master, setMaster] = useState(0.8)
  const [playing, setPlaying] = useState(false)
  const [src, setSrc] = useState<{ name: string; dur: number } | null>(null)
  const [busy, setBusy] = useState<SourceId | ''>('')
  const [recT, setRecT] = useState(-1)
  const [msg, setMsg] = useState('')
  const engine = useRef<TapeEngine | null>(null)
  const rec = useRef<Rec | null>(null)
  const canvases = useRef<(HTMLCanvasElement | null)[]>([null, null, null])
  const loopsRef = useRef(loops)
  const echoRef = useRef(echo)
  const masterRef = useRef(master)

  const ensure = useCallback(() => {
    if (!engine.current) engine.current = new TapeEngine(loopsRef.current, echoRef.current, masterRef.current)
    engine.current.resume()
    return engine.current
  }, [])

  useEffect(() => { loopsRef.current = loops; engine.current?.setLoops(loops) }, [loops])
  useEffect(() => { echoRef.current = echo; engine.current?.setEcho(echo) }, [echo])
  useEffect(() => { masterRef.current = master; engine.current?.setMaster(master) }, [master])

  // drawing loop, plus teardown of audio and microphone on unmount
  useEffect(() => {
    let raf = 0
    const frame = () => {
      raf = requestAnimationFrame(frame)
      const e = engine.current
      e?.tick()
      canvases.current.forEach((cv, i) => {
        if (!cv) return
        const dpr = Math.min(2, window.devicePixelRatio || 1)
        const w = cv.clientWidth
        const h = cv.clientHeight
        if (!w || !h) return
        if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr) }
        const g = cv.getContext('2d')
        if (!g) return
        g.setTransform(dpr, 0, 0, dpr, 0, 0)
        drawDeck(g, w, h, e ? e.snap(i) : { ...EMPTY, on: loopsRef.current[i].on, len: loopsRef.current[i].length })
      })
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      const r = rec.current
      if (r) {
        window.clearInterval(r.timer)
        r.rec.onstop = null
        try { if (r.rec.state !== 'inactive') r.rec.stop() } catch { /* already stopped */ }
        r.stream.getTracks().forEach((t) => t.stop())
        rec.current = null
      }
      engine.current?.dispose()
      engine.current = null
    }
  }, [])

  const loadData = useCallback((e: TapeEngine, data: Float32Array, name: string) => {
    e.setSource(data)
    const dur = data.length / e.sampleRate
    const maxStart = Math.max(0, Math.floor((dur - 0.3) * 10) / 10)
    setLoops((ls) => ls.map((l) => (l.start > maxStart ? { ...l, start: maxStart } : l)))
    setSrc({ name, dur })
    e.play()
    setPlaying(true)
  }, [])

  const pick = async (id: SourceId) => {
    if (rec.current || busy) return
    const e = ensure()
    setBusy(id)
    setMsg('')
    try {
      const data = await render(id, e.sampleRate)
      if (engine.current === e) loadData(e, data, SOURCES.find((x) => x.id === id)?.name ?? id)
    } catch {
      setMsg('This browser could not render that source.')
    }
    setBusy('')
  }

  const stopRec = () => {
    const r = rec.current
    if (!r) return
    window.clearInterval(r.timer)
    if (r.rec.state !== 'inactive') r.rec.stop()
  }

  const record = async () => {
    if (rec.current) { stopRec(); return }
    const e = ensure()
    setMsg('')
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMsg('This browser cannot record here. Pick a built-in source instead.')
      return
    }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    } catch (err) {
      const name = err instanceof DOMException ? err.name : ''
      setMsg(name === 'NotAllowedError' || name === 'SecurityError'
        ? 'Microphone access was refused. Allow it in the browser settings, or pick a built-in source.'
        : 'No microphone was found. Pick a built-in source instead.')
      return
    }
    if (engine.current !== e) { stream.getTracks().forEach((t) => t.stop()); return }
    e.stop()
    setPlaying(false)
    const mr = new MediaRecorder(stream)
    const chunks: Blob[] = []
    mr.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data) }
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop())
      rec.current = null
      setRecT(-1)
      try {
        const buf = await new Blob(chunks, { type: mr.mimeType }).arrayBuffer()
        const decoded = await e.ctx.decodeAudioData(buf)
        const n = Math.min(decoded.length, Math.floor(MAX_REC * decoded.sampleRate))
        const mono = new Float32Array(n)
        for (let c = 0; c < decoded.numberOfChannels; c++) {
          const d = decoded.getChannelData(c)
          for (let i = 0; i < n; i++) mono[i] += d[i] / decoded.numberOfChannels
        }
        // skip leading silence, keeping 30 ms before the first sound
        let first = 0
        while (first < n && Math.abs(mono[first]) < 0.01) first++
        const cut = mono.slice(Math.max(0, first - Math.floor(decoded.sampleRate * 0.03)))
        if (cut.length < decoded.sampleRate * 0.3) { setMsg('That recording was too short or too quiet. Try again closer to the microphone.'); return }
        if (engine.current === e) loadData(e, normalize(cut), 'Your recording')
      } catch {
        setMsg('The recording could not be decoded in this browser.')
      }
    }
    const t0 = performance.now()
    const timer = window.setInterval(() => {
      const t = (performance.now() - t0) / 1000
      setRecT(t)
      if (t >= MAX_REC) stopRec()
    }, 100)
    rec.current = { stream, rec: mr, timer, t0 }
    setRecT(0)
    mr.start()
  }

  const transport = async () => {
    if (rec.current) return
    if (playing) { engine.current?.stop(); setPlaying(false); return }
    const e = ensure()
    if (!e.source) { await pick('epiano'); return }
    e.play()
    setPlaying(true)
  }

  const setLoop = (i: number, patch: Partial<LoopParams>) => setLoops((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)))
  const maxStart = src ? Math.max(0, Math.floor((src.dur - 0.3) * 10) / 10) : 0
  const align = realign(loops)
  const recording = recT >= 0

  return (
    <div className={s.page}>
      <header className={s.head}>
        <h1>Tape Loops</h1>
        <p>
          One sound is copied onto three loops of different lengths that play at once, so they slide in and out of phase and keep making new patterns.
          Steve Reich built It&apos;s Gonna Rain (1965) from two loops drifting apart, and Brian Eno used loops of unrelated lengths for Music for Airports (1978).
        </p>
      </header>

      <main className={s.machine}>
        <section className={s.top} aria-label="Source and transport">
          <div className={s.block}>
            <h2>Source</h2>
            <div className={s.row}>
              <button type="button" className={s.rec} aria-pressed={recording} onClick={() => void record()}>
                <i className={s.lamp} data-on={recording} aria-hidden="true" />
                {recording ? 'Stop recording' : 'Record mic'}
              </button>
              {SOURCES.map((x) => (
                <button key={x.id} type="button" aria-pressed={src?.name === x.name} disabled={recording || !!busy} onClick={() => void pick(x.id)}>
                  <i className={s.lamp} data-on={src?.name === x.name} aria-hidden="true" />
                  {busy === x.id ? 'Rendering' : x.name}
                </button>
              ))}
            </div>
            <p className={s.status} role="status">
              {recording ? `Recording ${recT.toFixed(1)} / ${MAX_REC}.0 s` : msg || (src ? `${src.name}, ${src.dur.toFixed(1)} s` : `Record up to ${MAX_REC} s, or pick a built-in sound.`)}
            </p>
          </div>

          <div className={s.block}>
            <h2>Transport</h2>
            <div className={s.row}>
              <button type="button" className={s.play} aria-pressed={playing} disabled={recording} onClick={() => void transport()}>
                <i className={s.lamp} data-on={playing} aria-hidden="true" />
                {playing ? 'Stop' : 'Play'}
              </button>
              <button type="button" onClick={() => loops.forEach((_, i) => engine.current?.freshTape(i))}>Fresh tape, all</button>
            </div>
            <Slider label="Master" min={0} max={1} step={0.01} value={master} fmt={pct} set={setMaster} />
            <p className={s.status}>{align ? `Loops that are on line up again every ${align}.` : 'Turn on two loops to hear them drift.'}</p>
          </div>

          <div className={s.block}>
            <h2>Tape echo</h2>
            <Slider label="Time" min={0.05} max={1.2} step={0.01} value={echo.time} fmt={(v) => `${Math.round(v * 1000)} ms`} set={(v) => setEcho((x) => ({ ...x, time: v }))} />
            <Slider label="Feedback" min={0} max={0.85} step={0.01} value={echo.feedback} fmt={pct} set={(v) => setEcho((x) => ({ ...x, feedback: v }))} />
            <Slider label="Mix" min={0} max={1} step={0.01} value={echo.mix} fmt={pct} set={(v) => setEcho((x) => ({ ...x, mix: v }))} />
          </div>
        </section>

        <div className={s.decks}>
          {loops.map((l, i) => (
            <section key={NAMES[i]} className={s.deck} aria-label={`Loop ${NAMES[i]}`}>
              <div className={s.deckHead}>
                <h2>Loop {NAMES[i]}</h2>
                <button type="button" aria-pressed={l.on} onClick={() => setLoop(i, { on: !l.on })}>
                  <i className={s.lamp} data-on={l.on && playing} aria-hidden="true" />
                  {l.on ? 'On' : 'Off'}
                </button>
                <button type="button" onClick={() => engine.current?.freshTape(i)}>Fresh tape</button>
              </div>
              <canvas ref={(el) => { canvases.current[i] = el }} className={s.canvas} role="img" aria-label={`Loop ${NAMES[i]}: reels, tape path, waveform and VU meter`} />
              <div className={s.grid}>
                <Slider label="Level" min={0} max={1} step={0.01} value={l.level} fmt={pct} set={(v) => setLoop(i, { level: v })} />
                <Slider label="Pan" min={-1} max={1} step={0.01} value={l.pan} fmt={panFmt} set={(v) => setLoop(i, { pan: v })} />
                <Slider label="Length" min={1} max={12} step={0.1} value={l.length} fmt={sec} set={(v) => setLoop(i, { length: v })} />
                <Slider label="Start" min={0} max={Math.max(0.1, maxStart)} step={0.1} value={Math.min(l.start, Math.max(0.1, maxStart))} fmt={sec} disabled={!src} set={(v) => setLoop(i, { start: v })} />
                <Slider label="Wow" min={0} max={1} step={0.01} value={l.wow} fmt={pct} set={(v) => setLoop(i, { wow: v })} />
                <Slider label="Flutter" min={0} max={1} step={0.01} value={l.flutter} fmt={pct} set={(v) => setLoop(i, { flutter: v })} />
                <Slider label="Saturation" min={0} max={1} step={0.01} value={l.drive} fmt={pct} set={(v) => setLoop(i, { drive: v })} />
                <Slider label="Tone" min={0} max={1} step={0.01} value={l.tone} fmt={hzFmt} set={(v) => setLoop(i, { tone: v })} />
                <Slider label="Hiss" min={0} max={1} step={0.01} value={l.hiss} fmt={pct} set={(v) => setLoop(i, { hiss: v })} />
                <Slider label="Wear per pass" min={0} max={1} step={0.01} value={l.wear} fmt={pct} set={(v) => setLoop(i, { wear: v })} />
              </div>
            </section>
          ))}
        </div>
        <p className={s.foot}>
          Wow and flutter wobble the tape speed slowly and quickly. Each pass over the head takes away a little treble and level, as worn tape does; fresh tape resets it.
          Nothing is stored or uploaded: recordings stay in this tab.
        </p>
      </main>
    </div>
  )
}
