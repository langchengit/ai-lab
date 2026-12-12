// Defensive parser for The Space Devs Launch Library 2 (v2.2.0, mode=normal).
// Anything missing becomes null or an empty string; rows without a usable name or time are dropped.

export interface Launch {
  id: string
  name: string
  net: number // ms since epoch
  windowStart: number | null
  windowEnd: number | null
  statusAbbrev: string
  statusName: string
  provider: string
  vehicle: string
  vehicleFull: string
  mission: string
  missionDesc: string
  orbit: string
  pad: string
  location: string
  lat: number | null
  lon: number | null
  webcastLive: boolean
  url: string
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null)
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const time = (v: unknown): number | null => {
  if (typeof v !== 'string' || !v) return null
  const t = Date.parse(v)
  return Number.isFinite(t) ? t : null
}
const num = (v: unknown, lim: number): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) && Math.abs(n) <= lim ? n : null
}

export function parseLaunches(json: unknown): Launch[] {
  const root = obj(json)
  const rows = root && Array.isArray(root.results) ? root.results : []
  const out: Launch[] = []
  for (const r of rows) {
    const o = obj(r)
    if (!o) continue
    const net = time(o.net) ?? time(o.window_start)
    const name = str(o.name)
    if (net === null || !name) continue
    const status = obj(o.status)
    const lsp = obj(o.launch_service_provider)
    const rocket = obj(o.rocket)
    const conf = rocket ? obj(rocket.configuration) : null
    const mission = obj(o.mission)
    const orbit = mission ? obj(mission.orbit) : null
    const pad = obj(o.pad)
    const loc = pad ? obj(pad.location) : null
    // name is usually "Vehicle | Mission"
    const [nameVehicle, nameMission] = name.includes('|') ? name.split('|').map((x) => x.trim()) : [name, '']
    out.push({
      id: str(o.id) || `${name}-${net}`,
      name,
      net,
      windowStart: time(o.window_start),
      windowEnd: time(o.window_end),
      statusAbbrev: str(status?.abbrev),
      statusName: str(status?.name),
      provider: str(lsp?.name),
      vehicle: str(conf?.name) || nameVehicle,
      vehicleFull: str(conf?.full_name) || str(conf?.name) || nameVehicle,
      mission: str(mission?.name) || nameMission,
      missionDesc: str(mission?.description),
      orbit: str(orbit?.name),
      pad: str(pad?.name),
      location: str(loc?.name),
      lat: num(pad?.latitude, 90),
      lon: num(pad?.longitude, 180),
      webcastLive: o.webcast_live === true,
      url: str(o.url),
    })
  }
  return out
}
