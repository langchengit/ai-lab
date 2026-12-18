// Monthly Mauna Loa CO2, parsed from the datasets/co2-ppm mirror of NOAA GML / Scripps.
export const CSV_URL = 'https://raw.githubusercontent.com/datasets/co2-ppm/main/data/co2-mm-mlo.csv'

export interface Month {
  year: number
  month: number // 1..12
  t: number // decimal date from the file
  avg: number // monthly mean, ppm
  trend: number // seasonally adjusted, ppm
  season: number // avg - trend
}

export interface YearRow { year: number; months: Month[]; complete: boolean; mean: number; trendMean: number }
export interface Growth { year: number; ppm: number }
export interface DecadeStat { decade: number; years: number; ampMean: number; curve: (number | null)[]; growthMean: number | null }

export interface Record {
  months: Month[]
  years: YearRow[]
  growth: Growth[]
  decades: DecadeStat[]
  latest: Month
  first: Month
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export function parseCsv(text: string): Month[] {
  const lines = text.trim().split(/\r?\n/)
  const head = lines[0].split(',').map((h) => h.trim().toLowerCase())
  const iDate = head.indexOf('date')
  const iDec = head.indexOf('decimal date')
  const iAvg = head.indexOf('average')
  const iTr = head.indexOf('trend')
  if (iDate < 0 || iAvg < 0 || iTr < 0) throw new Error('The file did not have the expected columns.')
  const out: Month[] = []
  for (const line of lines.slice(1)) {
    const c = line.split(',')
    const m = /^(\d{4})-(\d{2})/.exec(c[iDate] ?? '')
    if (!m) continue
    const avg = Number(c[iAvg])
    const trend = Number(c[iTr])
    // NOAA marks missing values with negative fill numbers such as -99.99.
    if (!Number.isFinite(avg) || !Number.isFinite(trend) || avg <= 0 || trend <= 0) continue
    const year = Number(m[1])
    const month = Number(m[2])
    const t = iDec >= 0 && Number.isFinite(Number(c[iDec])) ? Number(c[iDec]) : year + (month - 0.5) / 12
    out.push({ year, month, t, avg, trend, season: avg - trend })
  }
  if (out.length < 24) throw new Error('The file had too few rows to chart.')
  return out
}

const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length

export function analyse(months: Month[]): Record {
  const byYear = new Map<number, Month[]>()
  for (const m of months) {
    const list = byYear.get(m.year) ?? []
    list.push(m)
    byYear.set(m.year, list)
  }
  const years: YearRow[] = [...byYear.entries()].sort((a, b) => a[0] - b[0]).map(([year, ms]) => ({
    year,
    months: ms,
    complete: ms.length === 12,
    mean: mean(ms.map((m) => m.avg)),
    trendMean: mean(ms.map((m) => m.trend)),
  }))
  const growth: Growth[] = []
  for (let i = 1; i < years.length; i++) {
    const a = years[i - 1]
    const b = years[i]
    if (a.complete && b.complete && b.year === a.year + 1) growth.push({ year: b.year, ppm: b.trendMean - a.trendMean })
  }
  const decades: DecadeStat[] = []
  const decadeKeys = [...new Set(years.map((y) => Math.floor(y.year / 10) * 10))]
  for (const d of decadeKeys) {
    const ys = years.filter((y) => Math.floor(y.year / 10) * 10 === d)
    const full = ys.filter((y) => y.complete)
    const amps = full.map((y) => Math.max(...y.months.map((m) => m.season)) - Math.min(...y.months.map((m) => m.season)))
    const curve: (number | null)[] = []
    for (let mo = 1; mo <= 12; mo++) {
      const vals = ys.flatMap((y) => y.months.filter((m) => m.month === mo).map((m) => m.season))
      curve.push(vals.length ? mean(vals) : null)
    }
    const g = growth.filter((x) => Math.floor(x.year / 10) * 10 === d).map((x) => x.ppm)
    decades.push({ decade: d, years: ys.length, ampMean: amps.length ? mean(amps) : NaN, curve, growthMean: g.length ? mean(g) : null })
  }
  return { months, years, growth, decades, latest: months[months.length - 1], first: months[0] }
}

// Month index (0..11) where the decade-mean seasonal curve peaks and bottoms out, over all complete years.
export function peakAndTrough(rec: Record): { peak: number; trough: number } {
  const sums = new Array(12).fill(0)
  const counts = new Array(12).fill(0)
  for (const y of rec.years) if (y.complete) for (const m of y.months) { sums[m.month - 1] += m.season; counts[m.month - 1]++ }
  const avg = sums.map((s, i) => s / counts[i])
  let peak = 0
  let trough = 0
  avg.forEach((v, i) => { if (v > avg[peak]) peak = i; if (v < avg[trough]) trough = i })
  return { peak, trough }
}

export const fmt = (v: number, d = 1) => v.toFixed(d)
export const monthLabel = (m: Month) => `${MONTHS_LONG[m.month - 1]} ${m.year}`
