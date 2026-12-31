// Ice Harvest lakes. Levels 3 to 14 and the daily lakes came from scripts/gen-ice.ts (random lakes, solved
// with the game's own rules, kept when they were long and full of dead ends). scripts/solve-ice.ts proves them all.
import type { LevelDef } from './rules.ts'

// Moves of daylight past par on a level with a sundown.
export const DAY_SLACK = 12

// par: fewest moves, from the solver. A level with day: 'day' gets par + DAY_SLACK moves of daylight.
export const LEVELS: (LevelDef & { par: number })[] = [
  { name: 'First cut', rows: ['sssss', 'ss.ss', 'ss~ss', 'ss~ss', '==C=@'], quota: 1, par: 13, note: 'Walk out, saw the clear ice beside the hole, pole the cake down into the chute and walk back to shore.' },
  { name: 'Mind your feet', rows: ['sss~R', 'ss.~s', '.~.ss', '==C=@'], quota: 2, par: 14, note: 'Clear ice you cut is ice you can no longer stand on. Cut in an order that leaves a way back.' },
  { name: 'Ledge rock', rows: ['sss~.', 'sR~~~', 's.sss', 's~..s', 'R==C@'], quota: 2, par: 20, note: 'A rock stops a sliding cake dead. Use it, or go around it.', twist: 'Rocks' },
  { name: 'Grey ice', rows: ['..Rs~', 'ststs', '.tttt', 'ttsts', 'C=@R='], quota: 1, par: 12, note: 'Grey ice holds you once. Step off it and it breaks into open water behind you.', twist: 'Thin ice' },
  { name: 'Ridge', rows: ['sRs.s.s', '.ssssss', 'sssRRss', '.R.Rss~', '..sssss', 'C@====='], quota: 3, par: 26, note: 'The chute is in the corner. Every cake comes down the left side.' },
  { name: 'Back bay', rows: ['ss..~s', 'tsssRs', 's.t.st', 's.~tRs', '===C=@'], quota: 2, par: 28, note: 'Thin ice you break can open the channel a cake needs.' },
  { name: 'Narrows', rows: ['Rsss.s', 'ss~~ss', 't~.sss', '.s.sss', 'st~~..', '===@=C'], quota: 2, par: 27, note: 'Two cakes from six patches of clear ice. Most orders strand you.' },
  { name: 'Yesterday\'s cakes', rows: ['ssRsbR', 'ss~sss', 'ss~sss', '~ss.b.', '====@C'], quota: 2, par: 19, note: 'Cakes cut yesterday are still floating. Pole them in, or use them as stops.', twist: 'Floating cakes' },
  { name: 'Three tons', rows: ['t.Rsss', 'ssssss', '~s~s.s', 't~.sb.', 'ss~ss.', '@====C'], quota: 3, par: 25, note: 'Three cakes for the icehouse today.' },
  { name: 'Short day', rows: ['ss~~.t', '~~ss.s', 'ss~s~s', '~ss..s', '.sst~s', '===C=@'], quota: 2, par: 29, day: 41, note: 'The sun is going down. Finish before the last light or the shift is lost.', twist: 'Sundown' },
  { name: 'Grey bay', rows: ['s.sssst', 'Rtssts~', 'btts.ss', 's.sssRs', 's.~.s~s', 'RC====@'], quota: 3, par: 29, note: 'Grey ice everywhere, and a cake left floating in the middle of it.' },
  { name: 'Pressure ice', rows: ['R~s~~s.', 'RsssRst', 'Rs.sss~', 's.sss~R', '...~ts.', 'sb.ssts', '@RC===R'], quota: 4, par: 36, note: 'Four cakes, and the clear ice sits in a tight square.' },
  { name: 'Long pull', rows: ['Rsss~ss', 'Rsts.~s', '.ssssss', 'ssss~ss', 'Rs..ss~', 'bs~..s.', '====C=@'], quota: 3, par: 37, day: 49, note: 'A long walk out and a long pole back, before dark.' },
  { name: 'Last light', rows: ['~ssRsssb', 'ssss~t~s', 'ss~ssR.s', 's.ssssRs', 'Rss.sss.', 'ss...~ss', '=@===C=='], quota: 4, par: 56, day: 68, note: 'The big lake, four cakes and a short winter day.' },
]

// A pool of lakes for the daily harvest. Everyone gets the same one on the same date.
export const DAILY: { rows: string[]; quota: number; par: number }[] = [
  { rows: ['.s.~sR', '~sRsss', 'ssss~R', '.~.s~.', '~ss.~s', 'C=@==='], quota: 2, par: 24 },
  { rows: ['s.bss~', 'ssss~s', '..sss.', 's.ssRs', '..R~ss', '=C===@'], quota: 3, par: 21 },
  { rows: ['ssss.s', 'sssRR.', 'Rss.s~', 's..~st', 's~.sss', '=C==R@'], quota: 2, par: 23 },
  { rows: ['R~sRtR', 'tRs~ss', '.~s.s~', '~.s.ss', '.s~s.b', '=@===C'], quota: 2, par: 20 },
  { rows: ['stRss~', 'R..sss', '.s~~~s', '.s~~s.', 't.ssss', 'C=@R=='], quota: 2, par: 34 },
  { rows: ['s~sss.', '..s.Rs', 'sbssss', '~ss..s', 'sRs.ss', '=@=C=='], quota: 3, par: 22 },
  { rows: ['ss.sst', '~sssts', 'R..sts', 'st~..s', 's.s~ss', '==@C=='], quota: 2, par: 32 },
  { rows: ['~ss.ss', 's.ss.s', 's.~sss', 's.ss~s', 's~s.~.', '=C==@='], quota: 3, par: 21 },
  { rows: ['sRstRs', '.ss.sR', 'tsR~s~', 's...ts', 's~ssbs', '@C===='], quota: 2, par: 34 },
  { rows: ['ss~ss~', 'sss.ss', '~R..ss', 's.s...', 'ssR~s~', '==R@=C'], quota: 3, par: 34 },
  { rows: ['s~sssR', 's..sss', 'Rs.~R.', '~.~sss', '.s~sss', '=RC@=='], quota: 2, par: 22 },
  { rows: ['.~ssss', 'ssRs.s', 'ss~.~s', 'sRss..', '~b.R~.', '==@R=C'], quota: 3, par: 31 },
  { rows: ['sssRss', 'sss~~t', '.s...s', 'sR~~ts', 's~.t.s', '@=C==='], quota: 2, par: 34 },
  { rows: ['RRssss', 'R.s~ss', 's...s~', 's.ss~R', 's~.~s.', '=C==@='], quota: 3, par: 35 },
  { rows: ['bsst.R', 'Rss.Rs', 'ssRss~', 'ss.sss', 's~..ss', '=@=CR='], quota: 2, par: 22 },
  { rows: ['~.t.ss', '~sssss', 'ssssss', '.s~.ts', '.~stt.', 'CR@==R'], quota: 2, par: 20 },
  { rows: ['s.ss.s', 'bRs~ss', 'RssRsR', 'sss.ss', 'ss....', '@RC=R='], quota: 3, par: 30 },
  { rows: ['ss.tss', 's.s~sR', 'ssRs.~', '~.st.s', 'sss.~~', '=R=@C='], quota: 2, par: 19 },
  { rows: ['Rssss.', '..s.ss', 'ss~sss', 'b.ssss', '~.sss~', 'C=@==='], quota: 2, par: 27 },
  { rows: ['s..s~s', 'ssRs.s', 's~RRs~', 'ssss.s', 's..~sR', '==@C=='], quota: 2, par: 22 },
  { rows: ['ssssss', 's.s~~s', '~.s.sR', '.s~s.s', 'ssR~.s', '=@==C='], quota: 2, par: 18 },
  { rows: ['ss.s~~', 'ss.sss', 'RssssR', 's..sss', 's~s...', 'R=@==C'], quota: 3, par: 32 },
  { rows: ['Rsssss', 'ssstss', '.sssss', '.sb.ss', 's..~ss', '==C==@'], quota: 2, par: 28 },
  { rows: ['sss.~s', 'ssss.R', 'sssssR', '.ss.ss', '..sss.', 'C@==RR'], quota: 3, par: 22 },
  { rows: ['s~ssss', 's.RssR', '~s~st.', '.sss.s', '..ssRs', 'C====@'], quota: 2, par: 22 },
  { rows: ['~RssRs', '~s..sb', 's~ssss', '.ssss.', 's..~.s', '=C=@=='], quota: 3, par: 34 },
  { rows: ['sssss~', 'sss~ss', 'sss.ss', 'R..ss.', 's~~..t', '=RC==@'], quota: 2, par: 28 },
  { rows: ['ssss~s', 'Rssss.', 's.ssss', 'RRs.s.', 'Rss...', '===@=C'], quota: 3, par: 23 },
  { rows: ['ss.~s~', 's.ss~~', 'st.sss', 'sssts~', 't...bR', '@===C='], quota: 2, par: 26 },
  { rows: ['s.s~~s', 'ssss.s', 'ss.ss.', '~s.sss', 'ss..s~', 'R=@C=R'], quota: 3, par: 31 },
  { rows: ['sssss.', 'sRsss~', 'sR.~s.', 'tss~ss', '...tRs', '==C@=='], quota: 2, par: 31 },
  { rows: ['.s~R~s', '~.ss.~', '~sbsss', 'sssss.', 'ss.s..', '====@C'], quota: 3, par: 22 },
  { rows: ['ssRRs.', 'sRRsR~', 'ssss~R', 'R.ss.s', 's~s...', '@===C='], quota: 2, par: 20 },
  { rows: ['.sssRs', 'ssRss.', 'Rs.s.s', '~s~..s', 's~s.ss', '=@=C=='], quota: 3, par: 35 },
  { rows: ['.~s.ss', 'stss.s', 'ssRs~s', '.s.s.~', 'sss~bs', '===@C='], quota: 2, par: 22 },
  { rows: ['~sssss', '.sR~ss', 's~.ssR', '.sssss', '.~..s.', 'CR===@'], quota: 3, par: 34 },
  { rows: ['sts~~s', '~sss~s', '.s~s~s', '~s.s.s', '~.s..s', '=@=C=='], quota: 2, par: 18 },
  { rows: ['ssssts', 'ssss~s', 'stR.s.', 'sss..s', 's~..ss', '=C=R@='], quota: 2, par: 22 },
  { rows: ['sss~s~', '~.sss~', 'ss.ss.', '.~sss.', 'sss.~.', '=@==RC'], quota: 3, par: 28 },
  { rows: ['sRsR~s', 'R.s~Rs', 'ts..ss', 's..b.s', 'stR~sR', '=C=@=='], quota: 2, par: 30 },
]

export function dailyDef(date: string): LevelDef & { par: number } {
  const n = Math.floor(Date.parse(date + 'T12:00:00Z') / 86400000)
  const d = DAILY[((n * 7) % DAILY.length + DAILY.length) % DAILY.length]
  return { name: 'Daily lake ' + date, rows: d.rows, quota: d.quota, par: d.par, day: d.par + DAY_SLACK + 4, note: 'Today\'s lake is the same for everyone. Finish before dark in as few moves as you can.' }
}
