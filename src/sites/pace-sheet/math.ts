// Pure pace math. No DOM. Distances in metres, times in seconds.

export const KM = 1000
export const MI = 1609.344

export interface Split {
  index: number
  from: number // metres
  to: number // metres
  exact: number // exact split time, seconds
  cumExact: number // exact cumulative time, seconds
  time: number // shown split time, whole seconds (difference of rounded cumulatives)
  cum: number // shown cumulative time, whole seconds
}

export interface Plan {
  splits: Split[]
  startPace: number // seconds per metre at the start
  endPace: number // seconds per metre at the finish
  firstHalf: number // seconds
  secondHalf: number // seconds
  target: number // whole seconds
  sum: number // sum of shown split times, whole seconds
}

/*
  Pace changes linearly with distance: p(x) = c + m (x - D/2).
  The average pace c = T / D, so the total is always T.
  With k = m D / (4c), the second half takes (1 + k) / (1 - k) times the first half.
  Setting that ratio to 1 - f gives k = -f / (2 - f).
  Time to reach x is the integral: F(x) = c x + (m / 2) ((x - D/2)^2 - (D/2)^2).
*/
export function planSplits(D: number, T: number, L: number, fasterPct: number, maxSplits = 400): Plan | null {
  if (!(D > 0) || !(T > 0) || !(L > 0)) return null
  const n = Math.max(1, Math.ceil(D / L - 1e-9))
  if (n > maxSplits) return null
  const f = fasterPct / 100
  const c = T / D
  const k = -f / (2 - f)
  const m = (4 * c * k) / D
  const h = D / 2
  const F = (x: number) => c * x + (m / 2) * ((x - h) ** 2 - h * h)

  const target = Math.round(T)
  const splits: Split[] = []
  let prevExact = 0
  let prevCum = 0
  for (let i = 0; i < n; i++) {
    const from = i * L
    const to = i === n - 1 ? D : (i + 1) * L
    const cumExact = i === n - 1 ? T : F(to)
    const cum = i === n - 1 ? target : Math.round(cumExact)
    splits.push({ index: i + 1, from, to, exact: cumExact - prevExact, cumExact, time: cum - prevCum, cum })
    prevExact = cumExact
    prevCum = cum
  }
  const firstHalf = F(h)
  return {
    splits,
    startPace: c - m * h,
    endPace: c + m * h,
    firstHalf,
    secondHalf: T - firstHalf,
    target,
    sum: splits.reduce((a, s) => a + s.time, 0),
  }
}

// "1:45:00", "45:00", "45" (minutes). Returns seconds or null.
export function parseClock(str: string, bareIsMinutes = true): number | null {
  const t = str.trim()
  if (!t) return null
  const parts = t.split(':')
  if (parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null
  const nums = parts.map(Number)
  if (nums.length === 1) return bareIsMinutes ? nums[0] * 60 : nums[0]
  if (nums.length === 2) return nums[0] * 60 + nums[1]
  return nums[0] * 3600 + nums[1] * 60 + nums[2]
}

export function parseNum(str: string): number | null {
  const t = str.trim()
  if (!/^\d*\.?\d+$/.test(t)) return null
  return Number(t)
}

// Whole-second clock: h:mm:ss when an hour or more, else m:ss.
export function clock(sec: number, forceHours = false): string {
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  const ss = String(r).padStart(2, '0')
  if (h > 0 || forceHours) return `${h}:${String(m).padStart(2, '0')}:${ss}`
  return `${m}:${ss}`
}

export function trimNum(n: number, dp = 3): string {
  return String(Number(n.toFixed(dp)))
}
