import { useEffect, useRef, useState } from 'react'
import s from './yule-log.module.css'

const W = 160, H = 100, FLOOR = 88
const MAXH = 36
interface Log { x0: number; x1: number; y: number; fuel: number; burn: number }

// heat 0..36 to colour: soot, deep red, vermillion, ochre, then the cream of a hot core
function palette() {
  const stops: [number, number, number, number][] = [[0, 7, 6, 6], [6, 60, 14, 8], [14, 160, 40, 10], [22, 194, 65, 12], [29, 212, 154, 42], [36, 246, 236, 214]]
  const out: number[][] = []
  for (let h = 0; h <= MAXH; h++) {
    let k = 0
    while (k < stops.length - 2 && h > stops[k + 1][0]) k++
    const [h0, r0, g0, b0] = stops[k], [h1, r1, g1, b1] = stops[k + 1]
    const t = Math.min(1, Math.max(0, (h - h0) / (h1 - h0)))
    out.push([Math.round(r0 + (r1 - r0) * t), Math.round(g0 + (g1 - g0) * t), Math.round(b0 + (b1 - b0) * t)])
  }
  return out
}

class Crackle {
  ctx: AudioContext
  noise: AudioBuffer
  rumble: GainNode
  out: GainNode
  constructor() {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    this.ctx = new AC()
    this.out = this.ctx.createGain(); this.out.gain.value = 0.7; this.out.connect(this.ctx.destination)
    const len = this.ctx.sampleRate * 2
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    let b = 0
    for (let i = 0; i < len; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 6 }
    const src = this.ctx.createBufferSource(); src.buffer = this.noise; src.loop = true
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220
    this.rumble = this.ctx.createGain(); this.rumble.gain.value = 0
    src.connect(f); f.connect(this.rumble); this.rumble.connect(this.out); src.start()
  }
  pop(big: number) {
    const c = this.ctx, t = c.currentTime + Math.random() * 0.03
    const n = c.createBufferSource(); n.buffer = this.noise
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900 + Math.random() * 3500; f.Q.value = 1.5
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.25 * big * (0.3 + Math.random()), t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.015 + Math.random() * 0.04 * big)
    n.connect(f); f.connect(g); g.connect(this.out); n.start(t, Math.random() * 1.5, 0.1)
  }
  level(v: number) { this.rumble.gain.setTargetAtTime(v * 0.25, this.ctx.currentTime, 0.3) }
}

export default function YuleLog() {
  const cvRef = useRef<HTMLCanvasElement>(null)
  const logsRef = useRef<Log[]>([])
  const pokeRef = useRef<{ x: number; y: number; t: number } | null>(null)
  const sndRef = useRef<Crackle | null>(null)
  const [sound, setSound] = useState(false)
  const soundRef = useRef(false)
  const [info, setInfo] = useState({ logs: 3, heat: 0, since: '00:00:00', ch: 3 })
  const [draft, setDraft] = useState(true)
  const draftRef = useRef(true)

  const addLog = () => {
    const L = logsRef.current
    if (L.length >= 6) L.shift()
    const len = 34 + Math.floor(Math.random() * 22)
    const x0 = 24 + Math.floor(Math.random() * (W - 48 - len))
    const y = FLOOR - 4 - (L.length >= 3 ? 5 : 0) - Math.floor(Math.random() * 3)
    L.push({ x0, x1: x0 + len, y, fuel: 1, burn: 0 })
  }

  useEffect(() => {
    const cv = cvRef.current
    if (!cv) return
    cv.width = W; cv.height = H
    const x = cv.getContext('2d')!
    const img = x.createImageData(W, H)
    const heat = new Uint8Array(W * H)
    const pal = palette()
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    logsRef.current = []
    addLog(); addLog(); addLog()
    const sparks: { x: number; y: number; vx: number; vy: number; life: number }[] = []
    const t0 = performance.now()
    let raf = 0, acc = 0, last = performance.now(), uiT = 0
    const tick = () => {
      const L = logsRef.current
      // sources: the top edge of every log, by how much it has left to burn
      for (let i = 0; i < W; i++) heat[(H - 1) * W + i] = 0
      let total = 0
      for (const lg of L) {
        lg.fuel = Math.max(0, lg.fuel - 0.00011 * (draftRef.current ? 1.4 : 0.8))
        lg.burn = Math.min(1, lg.burn + 0.02)
        const strength = Math.min(1, lg.fuel * 3) * lg.burn
        total += strength
        for (let i = lg.x0 + 2; i < lg.x1 - 2; i++) {
          const v = Math.random() < 0.85 * strength ? MAXH - Math.floor(Math.random() * 6 * (1.2 - strength)) : Math.floor(Math.random() * 10 * strength)
          heat[(lg.y - 1) * W + i] = Math.max(heat[(lg.y - 1) * W + i], v)
        }
      }
      const pk = pokeRef.current
      if (pk && performance.now() - pk.t < 600) for (let i = -8; i < 8; i++) { const xx = pk.x + i; if (xx > 0 && xx < W) heat[Math.min(H - 2, FLOOR - 6) * W + xx] = MAXH }
      // spread upward, drifting with the draught and losing a little heat each row
      const decay = draftRef.current ? 1.25 : 1.9
      for (let yy = 1; yy < H; yy++) for (let i = 0; i < W; i++) {
        const src = yy * W + i
        const r = Math.floor(Math.random() * 3)
        const dst = src - W - r + 1
        if (dst < 0) continue
        const loss = (r & 1) * decay + (Math.random() < 0.08 ? 1 : 0)
        const v = heat[src] - loss
        heat[dst] = v > 0 ? v : 0
      }
      // sparks
      if (Math.random() < 0.08 * total) { const lg = L[Math.floor(Math.random() * L.length)]; if (lg) sparks.push({ x: lg.x0 + Math.random() * (lg.x1 - lg.x0), y: lg.y - 4, vx: (Math.random() - 0.5) * 0.6, vy: -0.8 - Math.random() * 0.9, life: 40 + Math.random() * 40 }) }
      for (const sp of sparks) { sp.x += sp.vx; sp.y += sp.vy; sp.vy += 0.008; sp.vx += (Math.random() - 0.5) * 0.15; sp.life-- }
      for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].life <= 0 || sparks[i].y < 0) sparks.splice(i, 1)
      const snd = sndRef.current
      if (snd && soundRef.current) { snd.level(Math.min(1, total / 3)); if (Math.random() < 0.05 * total) snd.pop(Math.random() < 0.1 ? 2 : 1) }
      return total
    }
    const draw = () => {
      const d = img.data
      for (let k = 0; k < W * H; k++) {
        const c = pal[heat[k]]
        const row = Math.floor(k / W)
        const scan = row % 2 ? 0.86 : 1
        d[k * 4] = c[0] * scan; d[k * 4 + 1] = c[1] * scan; d[k * 4 + 2] = c[2] * scan; d[k * 4 + 3] = 255
      }
      const put = (px: number, py: number, r: number, g: number, b: number) => {
        if (px < 0 || px >= W || py < 0 || py >= H) return
        const o = (py * W + px) * 4; d[o] = r; d[o + 1] = g; d[o + 2] = b
      }
      // hearth floor and firedogs
      for (let yy = FLOOR; yy < H; yy++) for (let i = 0; i < W; i++) { const brick = ((i + (Math.floor(yy / 4) % 2) * 6) % 12 === 0 || yy % 4 === 0); put(i, yy, brick ? 40 : 58, brick ? 26 : 34, brick ? 20 : 26) }
      for (const fx of [30, W - 30]) for (let yy = FLOOR - 10; yy < FLOOR; yy++) { put(fx, yy, 20, 20, 20); put(fx + 1, yy, 20, 20, 20) }
      // logs, glowing at the ends and darkening as they burn down
      for (const lg of logsRef.current) {
        const char = 1 - lg.fuel
        for (let yy = lg.y; yy < lg.y + 5; yy++) for (let i = lg.x0; i < lg.x1; i++) {
          const edge = i - lg.x0 < 2 || lg.x1 - i <= 2
          const bark = (i * 7 + yy * 3) % 9 === 0
          let r = 92 - char * 60, g = 58 - char * 40, b = 34 - char * 24
          if (bark) { r *= 0.7; g *= 0.7; b *= 0.7 }
          if (edge || (char > 0.4 && Math.random() < char * 0.25)) { r = 214; g = 90 + Math.random() * 60; b = 20 }
          put(i, yy, r, g, b)
        }
      }
      for (const sp of sparks) put(Math.round(sp.x), Math.round(sp.y), 246, 210, 120)
      x.putImageData(img, 0, 0)
    }
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      acc += dt
      let total = 0
      const stepT = reduce ? 1 / 12 : 1 / 30
      let n = 0
      while (acc >= stepT && n++ < 4) { acc -= stepT; total = tick() }
      if (n) draw()
      uiT -= dt
      if (uiT <= 0) {
        uiT = 0.5
        const secs = Math.floor((now - t0) / 1000)
        const hh = String(Math.floor(secs / 3600)).padStart(2, '0'), mm = String(Math.floor((secs % 3600) / 60)).padStart(2, '0'), ss = String(secs % 60).padStart(2, '0')
        const fuel = logsRef.current.reduce((a, l) => a + l.fuel, 0)
        setInfo((o) => ({ ...o, logs: logsRef.current.filter((l) => l.fuel > 0.02).length, heat: Math.min(1, fuel / 3), since: `${hh}:${mm}:${ss}` }))
        // burnt-out logs fall to ash after a while
        logsRef.current = logsRef.current.filter((l) => l.fuel > 0 || Math.random() < 0.9)
        void total
      }
    }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); void sndRef.current?.ctx.close(); sndRef.current = null }
  }, [])

  const poke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = Math.floor(((e.clientX - r.left) / r.width) * W)
    pokeRef.current = { x: px, y: 0, t: performance.now() }
    // a poke settles the logs: a little fuel spent for a big flare
    for (const lg of logsRef.current) if (px >= lg.x0 - 6 && px <= lg.x1 + 6) lg.fuel = Math.max(0, lg.fuel - 0.02)
    if (sndRef.current && soundRef.current) for (let i = 0; i < 6; i++) sndRef.current.pop(2)
  }
  const toggleSound = () => {
    if (!sndRef.current) { try { sndRef.current = new Crackle() } catch { return } }
    const on = !sound
    soundRef.current = on; setSound(on)
    if (on) void sndRef.current.ctx.resume(); else sndRef.current.level(0)
  }

  return (
    <div className={s.page}>
      <div className={s.set}>
        <div className={s.screenWrap}>
          <canvas ref={cvRef} className={s.screen} onPointerDown={poke} aria-label="A fire in a fireplace. Click to poke it." role="img" />
          <p className={s.osd}>CH {info.ch}</p>
          <p className={s.osd2}>{info.since}<br />{info.logs} log{info.logs === 1 ? '' : 's'} burning</p>
        </div>
        <div className={s.panel}>
          <div>
            <h1 className={s.h1}>Yule Log</h1>
            <p className={s.p}>The fireplace channel, but you tend it. Logs burn down and go out unless you add more. Click the fire to poke it.</p>
            <div className={s.meter}>Fire <span className={s.bar}><i style={{ width: `${Math.round(info.heat * 100)}%` }} /></span></div>
          </div>
          <div className={s.knobs}>
            <button type="button" onClick={addLog}>Add a log</button>
            <button type="button" aria-pressed={draft} onClick={() => { draftRef.current = !draft; setDraft(!draft) }}>Damper open</button>
            <button type="button" aria-pressed={sound} onClick={toggleSound}>{sound ? 'Crackle on' : 'Crackle off'}</button>
          </div>
        </div>
      </div>
    </div>
  )
}
