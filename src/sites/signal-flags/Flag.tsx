import { useId, type ReactNode } from 'react'
import { byId, flagSize } from './data.ts'

// Flag colours: the five ICS colours, printed slightly warm.
const R = '#c8282a', B = '#1f4c9a', Y = '#f3c22f', K = '#181818', W = '#fbf8ef'
const EDGE = '#1b2a4a'

const PENNANT = 'M0 0L90 12.5V37.5L0 50Z'
const TRIANGLE = 'M0 0L90 28.5L0 57Z'
const SWALLOW = 'M0 0H60L45 30L60 60H0Z'

function letterBody(id: string): ReactNode {
  const rect = (x: number, y: number, w: number, h: number, f: string, k?: string) => <rect key={k ?? `${x}-${y}-${f}`} x={x} y={y} width={w} height={h} fill={f} />
  const cross = (f: string) => [rect(24, 0, 12, 60, f, 'cv'), rect(0, 24, 60, 12, f, 'ch')]
  const saltire = (f: string) => <path d="M0 0L60 60M60 0L0 60" stroke={f} strokeWidth="10.5" />
  switch (id) {
    case 'A': return <><path d={SWALLOW} fill={W} /><path d="M30 0H60L45 30L60 60H30Z" fill={B} /></>
    case 'B': return <path d={SWALLOW} fill={R} />
    case 'C': return <>{rect(0, 0, 60, 60, B)}{rect(0, 12, 60, 36, W)}{rect(0, 24, 60, 12, R)}</>
    case 'D': return <>{rect(0, 0, 60, 60, Y)}{rect(0, 12, 60, 36, B)}</>
    case 'E': return <>{rect(0, 0, 60, 30, B)}{rect(0, 30, 60, 30, R)}</>
    case 'F': return <>{rect(0, 0, 60, 60, W)}<path d="M30 0L60 30L30 60L0 30Z" fill={R} /></>
    case 'G': return <>{rect(0, 0, 60, 60, Y)}{[10, 30, 50].map((x) => rect(x, 0, 10, 60, B))}</>
    case 'H': return <>{rect(0, 0, 30, 60, W)}{rect(30, 0, 30, 60, R)}</>
    case 'I': return <>{rect(0, 0, 60, 60, Y)}<circle cx="30" cy="30" r="15" fill={K} /></>
    case 'J': return <>{rect(0, 0, 60, 60, B)}{rect(0, 20, 60, 20, W)}</>
    case 'K': return <>{rect(0, 0, 30, 60, Y)}{rect(30, 0, 30, 60, B)}</>
    case 'L': return <>{rect(0, 0, 60, 60, Y)}{rect(30, 0, 30, 30, K)}{rect(0, 30, 30, 30, K, 'l2')}</>
    case 'M': return <>{rect(0, 0, 60, 60, B)}{saltire(W)}</>
    case 'N': {
      const cells: ReactNode[] = []
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) cells.push(rect(c * 15, r * 15, 15, 15, (r + c) % 2 ? W : B, `n${r}${c}`))
      return <>{cells}</>
    }
    case 'O': return <>{rect(0, 0, 60, 60, Y)}<path d="M0 0H60V60Z" fill={R} /></>
    case 'P': return <>{rect(0, 0, 60, 60, B)}{rect(20, 20, 20, 20, W)}</>
    case 'Q': return rect(0, 0, 60, 60, Y)
    case 'R': return <>{rect(0, 0, 60, 60, R)}{cross(Y)}</>
    case 'S': return <>{rect(0, 0, 60, 60, W)}{rect(20, 20, 20, 20, B)}</>
    case 'T': return <>{rect(0, 0, 20, 60, R)}{rect(20, 0, 20, 60, W)}{rect(40, 0, 20, 60, B)}</>
    case 'U': return <>{rect(0, 0, 60, 60, R)}{rect(30, 0, 30, 30, W)}{rect(0, 30, 30, 30, W, 'u2')}</>
    case 'V': return <>{rect(0, 0, 60, 60, W)}{saltire(R)}</>
    case 'W': return <>{rect(0, 0, 60, 60, B)}{rect(12, 12, 36, 36, W)}{rect(24, 24, 12, 12, R)}</>
    case 'X': return <>{rect(0, 0, 60, 60, W)}{cross(B)}</>
    case 'Y': return <>{rect(0, 0, 60, 60, R)}<path d="M0 0L60 60" stroke={Y} strokeWidth="85" strokeDasharray="8.4 8.6" /></>
    case 'Z': return <><path d="M0 0H60L30 30Z" fill={Y} /><path d="M60 0V60L30 30Z" fill={B} /><path d="M0 60H60L30 30Z" fill={R} /><path d="M0 0V60L30 30Z" fill={K} /></>
  }
  return null
}

function pennantBody(id: string): ReactNode {
  const rect = (x: number, y: number, w: number, h: number, f: string) => <rect key={`${x}-${y}-${w}-${f}`} x={x} y={y} width={w} height={h} fill={f} />
  const cross = (bg: string, f: string) => <>{rect(0, 0, 90, 50, bg)}{rect(23.75, 0, 12.5, 50, f)}{rect(0, 18.75, 90, 12.5, f)}</>
  switch (id) {
    case '0': return <>{rect(0, 0, 90, 50, Y)}{rect(30, 0, 30, 50, R)}</>
    case '1': return <>{rect(0, 0, 90, 50, W)}<circle cx="30" cy="25" r="12.5" fill={R} /></>
    case '2': return <>{rect(0, 0, 90, 50, B)}<circle cx="30" cy="25" r="12.5" fill={W} /></>
    case '3': return <>{rect(0, 0, 30, 50, R)}{rect(30, 0, 30, 50, W)}{rect(60, 0, 30, 50, B)}</>
    case '4': return cross(R, W)
    case '5': return <>{rect(0, 0, 45, 50, Y)}{rect(45, 0, 45, 50, B)}</>
    case '6': return <>{rect(0, 0, 90, 25, K)}{rect(0, 25, 90, 25, W)}</>
    case '7': return <>{rect(0, 0, 90, 25, Y)}{rect(0, 25, 90, 25, R)}</>
    case '8': return cross(W, R)
    case '9': return <>{rect(0, 0, 45, 25, W)}{rect(45, 0, 45, 25, K)}{rect(0, 25, 45, 25, R)}{rect(45, 25, 45, 25, Y)}</>
    case 'ANS': return <>{[0, 1, 2, 3, 4].map((i) => rect(i * 18, 0, 18, 50, i % 2 ? W : R))}</>
    case 'S1': return <>{rect(0, 0, 90, 57, B)}<path d="M0 9.5L60 28.5L0 47.5Z" fill={Y} /></>
    case 'S2': return <>{rect(0, 0, 90, 57, W)}{rect(0, 0, 45, 57, B)}</>
    case 'S3': return <>{rect(0, 0, 90, 57, W)}{rect(0, 18.8, 90, 19.4, K)}</>
  }
  return null
}

interface Props {
  id: string
  height?: number
  x?: number
  y?: number
  title?: string
  className?: string
}

export function Flag({ id, height, x, y, title, className }: Props) {
  const clip = useId().replace(/:/g, '')
  const s = byId(id)
  const [w, h] = flagSize(id)
  const hh = height ?? h
  const ww = (w / h) * hh
  const label = title ?? `${s.kind === 'letter' ? `${s.id}, ${s.name}` : s.kind === 'numeral' ? `Numeral pennant ${s.id}` : s.name}: ${s.design}`
  const shape = s.kind === 'letter' ? (s.id === 'A' || s.id === 'B' ? SWALLOW : 'M0 0H60V60H0Z') : s.kind === 'sub' ? TRIANGLE : PENNANT
  const body = (
    <>
      <clipPath id={clip}><path d={shape} /></clipPath>
      <g clipPath={`url(#${clip})`}>{s.kind === 'letter' ? letterBody(s.id) : pennantBody(s.id)}</g>
      <path d={shape} fill="none" stroke={EDGE} strokeWidth="1" vectorEffect="non-scaling-stroke" />
    </>
  )
  return (
    <svg className={className} x={x} y={y} width={ww} height={hh} viewBox={`-0.5 -0.5 ${w + 1} ${h + 1}`} role="img" aria-label={label}>
      <title>{label}</title>
      {body}
    </svg>
  )
}
