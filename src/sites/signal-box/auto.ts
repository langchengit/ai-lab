// A signalman bot that works the frame with the same lever calls a player makes.
// scripts/solve-signal.ts uses it to prove levels can be won; the title screen uses it to run the board by itself.
import { goalCost, leverBlock, leverOn, pull, routesFrom, signalAhead, type RouteOpt, type State, type Train, type World } from './sim.ts'

function costOf(w: World, t: Train, r: RouteOpt): number {
  let called = t.called || !t.call
  if (!called && r.edges.some((e) => w.edges[e].platform === t.call)) called = true
  if (r.end === 'exit') {
    const en = w.ends[w.nodes[r.node].end]
    return en.label === t.to && called ? r.len : Infinity
  }
  return r.len + goalCost(w, r.node, r.edges[r.edges.length - 1], t.to, t.call, called)
}

// seed 1 plays straight; other seeds vary how patient and how loose the bot is.
export function createAuto(w: World, seed: number) {
  let s = seed >>> 0 || 1
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
  const plain = seed === 1
  const skip = plain ? 0 : rnd() * 0.35 // chance to hold a train back for a moment
  const spread = plain ? 0 : rnd() * 12 // how loosely route costs are ranked
  const jitter = plain ? 0 : rnd() * 20 // how loosely the timetable order is kept
  const reach = 4 + rnd() * 8 // how far ahead a route is set for a moving train
  const roadPatience = 15 + rnd() * 20 // seconds of shut gates before the road gets a turn
  const cache = new Map<number, RouteOpt[]>()
  const gate = w.levers.find((L) => L.kind === 'gate')
  const order = new Map<number, number>()

  return function think(st: State) {
    const run = st.trains.filter((t) => t.stage === 'run')
    for (const t of run) if (!order.has(t.id)) order.set(t.id, t.due + rnd() * jitter)
    run.sort((a, b) => order.get(a.id)! - order.get(b.id)!)
    for (const t of run) {
      const a = signalAhead(w, st, t)
      if (!a || st.sig[a.sig] || w.signals[a.sig].auto) continue
      if (t.v > 0 && a.dist > reach) continue
      if (rnd() < skip) continue
      if (!cache.has(a.sig)) cache.set(a.sig, routesFrom(w, a.sig))
      const opts = cache.get(a.sig)!
        .map((o) => ({ o, c: costOf(w, t, o) }))
        .filter((x) => x.c < Infinity)
        .map((x) => ({ o: x.o, c: x.c + rnd() * spread }))
        .sort((p, q) => p.c - q.c)
      for (const { o } of opts) {
        if (o.edges.some((e) => st.occ[e] > 0 || st.lockBy[e] >= 0)) continue
        let ok = true
        for (const [L, rev] of o.req) if (leverOn(w, st, L + 1) !== rev && leverBlock(w, st, L + 1)) ok = false
        const road = o.edges.some((e) => w.edges[e].crossing)
        if (road && !st.gates && gate && leverBlock(w, st, gate.num)) ok = false
        if (road && st.gates && st.gateRun > roadPatience) ok = false // let the road through first
        if (!ok) continue
        if (road && !st.gates && gate) pull(w, st, gate.num)
        for (const [L, rev] of o.req) if (leverOn(w, st, L + 1) !== rev) pull(w, st, L + 1)
        if (pull(w, st, w.signals[a.sig].lever + 1)) break
      }
    }
    // open the road as soon as nothing needs it
    if (gate && st.gates && !leverBlock(w, st, gate.num)) pull(w, st, gate.num)
  }
}
