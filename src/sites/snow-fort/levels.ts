import type { BotSkill, LevelDef } from './rules.ts'

// their thrower gets a little steadier and quicker to duck on every level
const bot = (i: number, extra: Partial<BotSkill> = {}): BotSkill => ({
  noise: 0.13 - i * 0.0055, react: 0.95 - i * 0.04, think: 1.5 - i * 0.065, smart: i >= 4, patience: Math.min(1.8, i * 0.18), ...extra,
})

const base = { wallX: 3.6, wallH: 1.1, wallW: 1.0, ground: 0.14, startBalls: 2, wind: 0, gust: 0, gustEvery: 4, snow: 0, thaw: 0, ice: false, target: 3, time: 120 }

export const LEVELS: LevelDef[] = [
  { ...base, name: 'Front yard', teach: 'Hold throw to wind up and let go to throw. A longer wind-up throws farther. Hit them three times.', bot: bot(0), seed: 11 },
  { ...base, name: 'Heads down', twist: 'Ducking', teach: 'Crouch behind your wall when a ball is coming. Winding up stands you up, so pick your moment.', startBalls: 3, bot: bot(1), seed: 23 },
  { ...base, name: 'Bare lawn', twist: 'Scooping', teach: 'Crouch and hold still to scoop a ball from the snow in front of you. Behind your wall, that snow is the wall.', ground: 0.05, startBalls: 0, bot: bot(2), seed: 37 },
  { ...base, name: 'Crosswind', twist: 'Wind', teach: 'A steady wind blows toward their fort. Your balls carry farther, theirs fall short. Watch the flag.', wind: 1.2, bot: bot(3), target: 4, seed: 41 },
  { ...base, name: 'Across the street', twist: 'Long field', teach: 'The forts are far apart. A long throw drops steeply, and small errors grow.', wallX: 5.6, bot: bot(4), target: 4, seed: 53 },
  { ...base, name: 'Gusts', twist: 'Gusts', teach: 'The wind changes every few seconds. Throw with the flag, not with your last throw.', wind: 0, gust: 1.8, gustEvery: 3.5, bot: bot(7), target: 4, seed: 67 },
  { ...base, name: 'Fresh fall', twist: 'Snowfall', teach: 'Snow is falling, so the yard keeps filling up. Scoop from the open yard and keep your wall.', ground: 0.04, startBalls: 1, snow: 0.004, bot: bot(8), target: 4, seed: 71 },
  { ...base, name: 'Hardpack', twist: 'Iceballs', teach: 'Crouch with three balls to pack one hard. An iceball knocks snow out of a wall instead of sticking to it.', ice: true, startBalls: 3, bot: bot(7), target: 4, seed: 83 },
  { ...base, name: 'March sun', twist: 'Thaw', teach: 'The sun is out and both walls are melting. Throw before your cover is gone.', wallH: 1.3, thaw: 0.0045, bot: bot(8), target: 4, seed: 97 },
  { ...base, name: 'Snowbank', teach: 'Low walls, so neither of you is well hidden. The wind is behind you: throw softer.', wallH: 0.9, wind: 0.9, bot: bot(9), target: 4, seed: 101 },
  { ...base, name: 'Squall', teach: 'Gusts and falling snow together.', ground: 0.05, startBalls: 1, gust: 2.0, gustEvery: 3, snow: 0.0045, bot: bot(10), target: 5, seed: 113 },
  { ...base, name: 'Slush', teach: 'Thaw and iceballs. Break their wall before the sun does it for you.', wallH: 1.35, thaw: 0.004, ice: true, startBalls: 3, bot: bot(11), target: 5, seed: 127 },
  { ...base, name: 'The long block', teach: 'A long field in gusty wind.', wallX: 5.4, gust: 1.7, gustEvery: 3.5, wind: 0.4, bot: bot(12), target: 5, seed: 131 },
  { ...base, name: 'Last light', teach: 'Everything at once: gusts, snowfall and iceballs, against their best thrower.', wallX: 4.6, ground: 0.06, startBalls: 2, gust: 1.6, gustEvery: 3, snow: 0.004, ice: true, bot: bot(13), target: 5, time: 150, seed: 149 },
]
