// A keeper bot for the solver: it opens when a boat that needs the bridge is close enough,
// keeps it open if another is due soon, and shuts it for an ambulance.
import { channelOpen, eta, mustWait, swingRate, step, toggle, GATE, CROSS, type State } from './rules.ts'

export interface BotParams { slack: number; hold: number; react: number }

export function wants(S: State, P: BotParams): boolean {
  const need = S.boats.filter((b) => !b.passed && !b.kind.under).sort((a, b) => eta(S, a) - eta(S, b))
  const amb = S.queues.some((q) => q.some((c) => c.amb))
  const next = need[0]
  const p = S.phase
  const rate = swingRate(S.def, S.t)
  const busy = mustWait(S)
  if (p === 'closed' || p === 'ungating') {
    if (amb || !next) return false
    const tOpen = (p === 'closed' ? CROSS * 0.6 + GATE : GATE * S.gate) + 1 / rate
    // a long queue can afford less slack
    const load = Math.max(S.queues[0].length, S.queues[1].length) / S.def.cap
    return eta(S, next) <= tOpen + P.slack * (1 - load * 0.6)
  }
  if (p === 'clearing' || p === 'gating' || p === 'opening') {
    if (amb && !busy) return false
    return true
  }
  // open or closing: keep it open while anything is passing or due soon
  if (busy) return true
  if (amb) return false
  if (!next) return false
  const load = Math.max(S.queues[0].length, S.queues[1].length) / S.def.cap
  if (p === 'closing' && S.angle > 0.4) return eta(S, next) < 4
  return channelOpen(S) && eta(S, next) < P.hold * (1 - load * 0.7)
}

const isOpening = (S: State) => S.phase === 'clearing' || S.phase === 'gating' || S.phase === 'opening' || S.phase === 'open'

// play a whole level; react is the bot's reaction time in seconds, jitter from r
export function play(S: State, P: BotParams, r: () => number = () => 0.5, dt = 1 / 30) {
  let pending = -1
  let goal = false
  let guard = 0
  while (!S.over && guard++ < 60 * 60 * 30) {
    const w = wants(S, P)
    if (w !== isOpening(S)) {
      if (pending < 0 || goal !== w) { pending = S.t + P.react * (0.4 + r() * 1.2); goal = w }
      if (S.t >= pending) { toggle(S); pending = -1 }
    } else pending = -1
    S.ev.length = 0
    step(S, dt)
  }
  return S
}
