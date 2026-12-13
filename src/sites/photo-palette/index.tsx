import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { contrast, hex, hsl, kmeans, type Cluster, type RGB } from './kmeans'
import s from './photo-palette.module.css'

const MAX = 220 // longest side of the copy we analyse
type Sort = 'share' | 'light' | 'hue'
type Fmt = 'css' | 'json' | 'gpl' | 'hex'
const WHITE: RGB = [255, 255, 255], BLACK: RGB = [0, 0, 0]

function drawSample(c: HTMLCanvasElement) {
  // a drawn landscape: dusk sky, three ridges, a lake
  c.width = 640; c.height = 420
  const x = c.getContext('2d')!
  const sky = ['#26324f', '#4a4a6e', '#8a5a6b', '#d27a55', '#efb46a']
  sky.forEach((col, i) => { x.fillStyle = col; x.fillRect(0, i * 46, 640, 47) })
  x.fillStyle = '#f6dfa2'; x.beginPath(); x.arc(470, 205, 30, 0, Math.PI * 2); x.fill()
  const ridge = (y: number, amp: number, col: string, k: number) => {
    x.fillStyle = col; x.beginPath(); x.moveTo(0, 420)
    for (let i = 0; i <= 640; i += 16) x.lineTo(i, y - Math.abs(Math.sin(i * 0.011 * k + k)) * amp - Math.sin(i * 0.05) * 6)
    x.lineTo(640, 420); x.fill()
  }
  ridge(250, 70, '#5b4a63', 1.3); ridge(290, 50, '#3b3a52', 2.1); ridge(320, 30, '#232b3a', 3.7)
  x.fillStyle = '#3c5167'; x.fillRect(0, 340, 640, 80)
  x.fillStyle = '#d98d5d'; for (let i = 0; i < 9; i++) x.fillRect(430 + (i % 3) * 14, 350 + i * 7, 70 - i * 6, 2)
}

export default function PhotoPalette() {
  const srcRef = useRef<HTMLCanvasElement>(null)
  const overRef = useRef<HTMLCanvasElement>(null)
  const [hasImg, setHasImg] = useState(false)
  const [name, setName] = useState('')
  const [k, setK] = useState(6)
  const [sort, setSort] = useState<Sort>('share')
  const [fmt, setFmt] = useState<Fmt>('css')
  const [result, setResult] = useState<{ clusters: Cluster[]; assign: Int16Array; w: number; h: number } | null>(null)
  const [hover, setHover] = useState(-1)
  const [copied, setCopied] = useState('')
  const [drag, setDrag] = useState(false)
  const [err, setErr] = useState('')

  const analyse = useCallback((kk: number) => {
    const c = srcRef.current
    if (!c || !c.width) return
    const sc = Math.min(1, MAX / Math.max(c.width, c.height))
    const w = Math.max(1, Math.round(c.width * sc)), h = Math.max(1, Math.round(c.height * sc))
    const t = document.createElement('canvas')
    t.width = w; t.height = h
    const tx = t.getContext('2d', { willReadFrequently: true })!
    tx.drawImage(c, 0, 0, w, h)
    const r = kmeans(tx.getImageData(0, 0, w, h).data, kk, 7)
    setResult({ ...r, w, h })
    setHover(-1)
  }, [])

  const loadFile = (file: File | undefined | null) => {
    if (!file || !file.type.startsWith('image/')) { setErr('That file is not an image.'); return }
    setErr('')
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const c = srcRef.current!
      const sc = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
      c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc)
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(url)
      setName(file.name || 'pasted image')
      setHasImg(true)
      analyse(k)
    }
    img.onerror = () => { setErr('The browser could not read that image.'); URL.revokeObjectURL(url) }
    img.src = url
  }

  const sample = () => {
    drawSample(srcRef.current!)
    setName('sample: drawn landscape')
    setHasImg(true)
    setErr('')
    analyse(k)
  }

  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith('image/'))
      if (item) loadFile(item.getAsFile())
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  })

  // dim every pixel outside the hovered colour
  useEffect(() => {
    const o = overRef.current
    if (!o || !result) return
    o.width = result.w; o.height = result.h
    const x = o.getContext('2d')!
    x.clearRect(0, 0, o.width, o.height)
    if (hover < 0) return
    const im = x.createImageData(result.w, result.h)
    for (let i = 0; i < result.assign.length; i++) {
      if (result.assign[i] === hover) continue
      im.data[i * 4] = 239; im.data[i * 4 + 1] = 235; im.data[i * 4 + 2] = 226; im.data[i * 4 + 3] = 225
    }
    x.putImageData(im, 0, 0)
  }, [hover, result])

  const order = useMemo(() => {
    if (!result) return []
    const ids = result.clusters.map((_, i) => i).filter((i) => result.clusters[i].share > 0)
    const c = result.clusters
    if (sort === 'share') ids.sort((a, b) => c[b].share - c[a].share)
    if (sort === 'light') ids.sort((a, b) => c[b].lab[0] - c[a].lab[0])
    if (sort === 'hue') ids.sort((a, b) => hsl(c[a].rgb)[0] - hsl(c[b].rgb)[0])
    return ids
  }, [result, sort])

  const exportText = useMemo(() => {
    if (!result) return ''
    const list = order.map((i) => result.clusters[i])
    if (fmt === 'css') return ':root {\n' + list.map((c, i) => `  --palette-${i + 1}: ${hex(c.rgb)};`).join('\n') + '\n}'
    if (fmt === 'json') return JSON.stringify(list.map((c) => ({ hex: hex(c.rgb), rgb: c.rgb, share: +c.share.toFixed(3) })), null, 2)
    if (fmt === 'gpl') return 'GIMP Palette\nName: ' + (name || 'Photo palette') + '\nColumns: ' + list.length + '\n#\n' +
      list.map((c, i) => `${String(c.rgb[0]).padStart(3)} ${String(c.rgb[1]).padStart(3)} ${String(c.rgb[2]).padStart(3)}\tColour ${i + 1}`).join('\n')
    return list.map((c) => hex(c.rgb)).join('\n')
  }, [result, order, fmt, name])

  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(what) } catch { setCopied('Copy failed: select the text instead') }
    window.setTimeout(() => setCopied(''), 1600)
  }
  const download = () => {
    const ext = { css: 'css', json: 'json', gpl: 'gpl', hex: 'txt' }[fmt]
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([exportText], { type: 'text/plain' }))
    a.download = `palette.${ext}`
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const downloadPng = () => {
    if (!result) return
    const c = document.createElement('canvas')
    c.width = 1200; c.height = 400
    const x = c.getContext('2d')!
    let at = 0
    order.forEach((i) => {
      const cl = result.clusters[i]
      const w = Math.round(cl.share * 1200)
      x.fillStyle = hex(cl.rgb); x.fillRect(at, 0, w + 1, 400); at += w
    })
    const a = document.createElement('a')
    a.href = c.toDataURL('image/png'); a.download = 'palette.png'; a.click()
  }

  return (
    <main className={s.page}>
      <header className={s.head}>
        <p className={s.kicker}>Ink book no. 1</p>
        <h1 className={s.h1}>Photo Palette</h1>
        <p className={s.lede}>Pulls the main colours out of a photo. Nothing is uploaded; the image stays in your browser.</p>
      </header>

      <div className={s.grid}>
        <section className={s.left}>
          <div className={s.drop} data-drag={drag ? '1' : '0'} data-has={hasImg ? '1' : '0'}
            onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); loadFile(e.dataTransfer.files[0]) }}>
            <div className={s.imgWrap}>
              <canvas ref={srcRef} className={s.src} />
              <canvas ref={overRef} className={s.over} aria-hidden="true" />
            </div>
            {!hasImg && (
              <div className={s.empty}>
                <p>Drop a photo here, paste one, or choose a file.</p>
              </div>
            )}
          </div>
          <div className={s.row}>
            <label className={s.fileBtn}>
              Choose photo
              <input type="file" accept="image/*" onChange={(e) => loadFile(e.target.files?.[0])} />
            </label>
            <button type="button" onClick={sample}>Use the sample</button>
            {name && <span className={s.dim}>{name}</span>}
          </div>
          {err && <p className={s.err}>{err}</p>}
          <div className={s.row}>
            <label className={s.field}>Colours: {k}
              <input type="range" min={2} max={12} value={k} onChange={(e) => { const v = +e.target.value; setK(v); if (hasImg) analyse(v) }} />
            </label>
            <label className={s.field}>Order
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="share">Most used first</option>
                <option value="light">Light to dark</option>
                <option value="hue">By hue</option>
              </select>
            </label>
          </div>
        </section>

        <section className={s.right} aria-label="Palette">
          {!result && <p className={s.dim}>The swatches appear here.</p>}
          {result && (
            <>
              <div className={s.strip} aria-hidden="true">
                {order.map((i) => <span key={i} style={{ background: hex(result.clusters[i].rgb), flexGrow: result.clusters[i].share }} />)}
              </div>
              <ol className={s.chips}>
                {order.map((i, n) => {
                  const c = result.clusters[i]
                  const [hh, ss, ll] = hsl(c.rgb)
                  const cw = contrast(c.rgb, WHITE), cb = contrast(c.rgb, BLACK)
                  return (
                    <li key={i} className={s.chip} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(-1)}>
                      <button type="button" className={s.swatch} style={{ background: hex(c.rgb), color: cw > cb ? '#fff' : '#000' }}
                        onClick={() => copy(hex(c.rgb), hex(c.rgb))} onFocus={() => setHover(i)} onBlur={() => setHover(-1)}
                        aria-label={`Copy ${hex(c.rgb)}`}>
                        <span>{String(n + 1).padStart(2, '0')}</span>
                        <span>Aa</span>
                      </button>
                      <div className={s.meta}>
                        <b>{hex(c.rgb).toUpperCase()}</b>
                        <span>RGB {c.rgb.join(' ')}</span>
                        <span>HSL {hh} {ss}% {ll}%</span>
                        <span>{(c.share * 100).toFixed(1)}% of image</span>
                        <span>On white {cw.toFixed(1)} · on black {cb.toFixed(1)}</span>
                      </div>
                    </li>
                  )
                })}
              </ol>
              <p className={s.dim}>Hover a chip to see where that colour sits in the photo. Click a chip to copy its hex. Contrast is the WCAG ratio (4.5 is the minimum for body text).</p>
              <div className={s.export}>
                <div className={s.tabs} role="tablist" aria-label="Export format">
                  {(['css', 'json', 'gpl', 'hex'] as Fmt[]).map((f) => (
                    <button key={f} type="button" role="tab" aria-selected={fmt === f} onClick={() => setFmt(f)}>
                      {{ css: 'CSS', json: 'JSON', gpl: 'GIMP / Inkscape', hex: 'Hex list' }[f]}
                    </button>
                  ))}
                </div>
                <pre className={s.code}>{exportText}</pre>
                <div className={s.row}>
                  <button type="button" onClick={() => copy(exportText, 'export')}>Copy</button>
                  <button type="button" onClick={download}>Download file</button>
                  <button type="button" onClick={downloadPng}>Download swatch PNG</button>
                  <span className={s.dim} aria-live="polite">{copied && (copied === 'export' ? 'Copied.' : copied.startsWith('#') ? `Copied ${copied}.` : copied)}</span>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
      <p className={s.foot}>
        How it works: the photo is shrunk to {MAX} px on its long side, each pixel is converted to CIELAB, and k-means groups them
        into the number of colours you pick (seeded with k-means++). Each swatch is the average of the pixels in its group.
      </p>
    </main>
  )
}
