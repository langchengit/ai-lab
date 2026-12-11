// Counters for the Wikimedia recentchange stream. No DOM, no React.

export interface RawChange {
  wiki?: string
  server_name?: string
  server_url?: string
  title?: string
  type?: string
  bot?: boolean
  user?: string
  namespace?: number
  length?: { old?: number | null; new?: number | null }
  revision?: { old?: number | null; new?: number | null }
  meta?: { uri?: string; dt?: string; domain?: string }
}

export interface Rec {
  t: number // ms, local clock when received
  wiki: string
  server: string
  title: string
  type: 'edit' | 'new'
  bot: boolean
  user: string
  ns: number
  delta: number | null
  url: string
  diff: string | null
}

export interface WikiRow { wiki: string; server: string; edits: number; bots: number }
export interface PageRow { title: string; url: string; edits: number; net: number }

export interface Snapshot {
  now: number
  since: number
  events: number // every message, all types
  edits: number // edit + new
  bots: number
  perSec: number[] // last 300 s, oldest first; -1 = feed paused or down, -2 = before the page opened
  rate10: number
  wikis: WikiRow[]
  wikiCount: number
  ticker: Rec[]
  sel: {
    wiki: string
    edits10: number
    pages: PageRow[]
    created: Rec[]
    adds: Rec[]
    cuts: Rec[]
  }
}

const WINDOW_S = 300
const RECENT_MS = 10 * 60 * 1000

export const articleUrl = (server: string, title: string) =>
  `https://${server}/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2F/g, '/').replace(/%3A/g, ':')}`

export function toRec(c: RawChange, t: number): Rec | null {
  if (c.type !== 'edit' && c.type !== 'new') return null
  if (!c.wiki || !c.server_name || !c.title) return null
  const ln = c.length ?? {}
  const delta = typeof ln.new === 'number' ? ln.new - (typeof ln.old === 'number' ? ln.old : 0) : null
  const base = c.server_url ?? `https://${c.server_name}`
  const rv = c.revision ?? {}
  const diff = c.type === 'edit' && rv.new && rv.old ? `${base}/w/index.php?diff=${rv.new}&oldid=${rv.old}` : null
  return {
    t,
    wiki: c.wiki,
    server: c.server_name,
    title: c.title,
    type: c.type,
    bot: !!c.bot,
    user: c.user ?? '',
    ns: typeof c.namespace === 'number' ? c.namespace : -99,
    delta,
    url: c.meta?.uri && /^https:\/\//.test(c.meta.uri) ? c.meta.uri : articleUrl(c.server_name, c.title),
    diff,
  }
}

export class Pulse {
  since: number
  events = 0
  edits = 0
  bots = 0
  private secs = new Map<number, number>() // epoch second -> edits
  private dead = new Set<number>() // seconds while paused or disconnected
  private wikis = new Map<string, WikiRow>()
  private recent: Rec[] = [] // last 10 min, all wikis, oldest first
  private latest: Rec[] = []

  constructor(now: number) {
    this.since = now
  }

  markDead(now: number) {
    this.dead.add(Math.floor(now / 1000))
  }

  ingest(c: RawChange, now: number) {
    if (c.meta?.domain === 'canary') return
    this.events++
    const r = toRec(c, now)
    if (!r) return
    this.edits++
    if (r.bot) this.bots++
    const s = Math.floor(now / 1000)
    this.secs.set(s, (this.secs.get(s) ?? 0) + 1)
    let w = this.wikis.get(r.wiki)
    if (!w) this.wikis.set(r.wiki, (w = { wiki: r.wiki, server: r.server, edits: 0, bots: 0 }))
    w.edits++
    if (r.bot) w.bots++
    this.recent.push(r)
    this.latest.unshift(r)
    if (this.latest.length > 20) this.latest.length = 20
  }

  snapshot(sel: string, now: number): Snapshot {
    const nowS = Math.floor(now / 1000)
    const firstS = Math.floor(this.since / 1000)
    for (const k of this.secs.keys()) if (k < nowS - WINDOW_S) this.secs.delete(k)
    for (const k of this.dead) if (k < nowS - WINDOW_S) this.dead.delete(k)
    let cut = 0
    while (cut < this.recent.length && this.recent[cut].t < now - RECENT_MS) cut++
    if (cut) this.recent.splice(0, cut)

    // Last complete second is nowS - 1; the current one is still filling.
    const perSec: number[] = []
    for (let s = nowS - WINDOW_S; s < nowS; s++) {
      if (s < firstS) perSec.push(-2)
      else if (this.dead.has(s)) perSec.push(-1)
      else perSec.push(this.secs.get(s) ?? 0)
    }
    const last10 = perSec.slice(-10).filter((v) => v >= 0)
    const rate10 = last10.length ? last10.reduce((a, b) => a + b, 0) / last10.length : 0

    const mine = this.recent.filter((r) => r.wiki === sel)
    const pageMap = new Map<string, PageRow>()
    for (const r of mine) {
      if (r.ns !== 0) continue
      let p = pageMap.get(r.title)
      if (!p) pageMap.set(r.title, (p = { title: r.title, url: r.url, edits: 0, net: 0 }))
      p.edits++
      p.net += r.delta ?? 0
    }
    const pages = [...pageMap.values()].filter((p) => p.edits > 1).sort((a, b) => b.edits - a.edits || Math.abs(b.net) - Math.abs(a.net)).slice(0, 10)
    const created = mine.filter((r) => r.type === 'new' && r.ns === 0).reverse().slice(0, 10)
    const sized = mine.filter((r) => r.ns === 0 && r.delta !== null)
    const adds = sized.filter((r) => (r.delta ?? 0) > 0).sort((a, b) => (b.delta ?? 0) - (a.delta ?? 0)).slice(0, 6)
    const cuts = sized.filter((r) => (r.delta ?? 0) < 0).sort((a, b) => (a.delta ?? 0) - (b.delta ?? 0)).slice(0, 6)

    const all = [...this.wikis.values()].sort((a, b) => b.edits - a.edits)
    return {
      now,
      since: this.since,
      events: this.events,
      edits: this.edits,
      bots: this.bots,
      perSec,
      rate10,
      wikis: all.slice(0, 15).map((w) => ({ ...w })),
      wikiCount: all.length,
      ticker: this.latest.slice(),
      sel: { wiki: sel, edits10: mine.length, pages, created, adds, cuts },
    }
  }

  knownWikis(): string[] {
    return [...this.wikis.values()].sort((a, b) => b.edits - a.edits).map((w) => w.wiki)
  }
}

// Synthetic events for testing the page without network access (#demo).
const DEMO_WIKIS: [string, string, number][] = [
  ['wikidatawiki', 'www.wikidata.org', 40],
  ['commonswiki', 'commons.wikimedia.org', 22],
  ['enwiki', 'en.wikipedia.org', 18],
  ['dewiki', 'de.wikipedia.org', 5],
  ['frwiki', 'fr.wikipedia.org', 5],
  ['eswiki', 'es.wikipedia.org', 4],
  ['jawiki', 'ja.wikipedia.org', 3],
  ['ruwiki', 'ru.wikipedia.org', 3],
  ['itwiki', 'it.wikipedia.org', 2],
  ['zhwiki', 'zh.wikipedia.org', 2],
]
const DEMO_TITLES = ['Demo page A', 'Demo page B', 'Demo page C', 'Demo page D', 'Demo page E', 'Demo page F', 'Demo page G', 'Demo page H']

export function demoChange(rnd: () => number): RawChange {
  let x = rnd() * 104
  let pick = DEMO_WIKIS[0]
  for (const w of DEMO_WIKIS) { if ((x -= w[2]) <= 0) { pick = w; break } }
  const isNew = rnd() < 0.04
  const old = isNew ? 0 : 2000 + Math.floor(rnd() * 40000)
  const d = Math.round((rnd() - 0.45) * (rnd() < 0.1 ? 9000 : 400))
  const title = rnd() < 0.5 ? DEMO_TITLES[Math.floor(rnd() * 3)] : DEMO_TITLES[Math.floor(rnd() * DEMO_TITLES.length)] + (isNew ? ` ${Math.floor(rnd() * 999)}` : '')
  const type = rnd() < 0.12 ? 'log' : isNew ? 'new' : 'edit'
  return {
    wiki: pick[0], server_name: pick[1], server_url: `https://${pick[1]}`, title, type,
    bot: rnd() < 0.3, user: 'Demo user', namespace: rnd() < 0.8 ? 0 : 1,
    length: { old: isNew ? null : old, new: Math.max(0, old + (isNew ? 1500 + Math.abs(d) : d)) },
    revision: { old: 1000, new: 1001 },
    meta: { uri: `https://${pick[1]}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}` },
  }
}
