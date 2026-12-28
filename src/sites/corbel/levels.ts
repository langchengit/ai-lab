import type { LevelDef, StoneKind } from './rules.ts'
import { rng } from './bot.ts'

export const K = {
  block: { id: 'block', len: 1, mat: 'lime' },
  long: { id: 'long', len: 1.6, mat: 'lime' },
  lintel: { id: 'lintel', len: 2.4, mat: 'lime' },
  granite: { id: 'granite', len: 1, mat: 'granite' },
  tufa: { id: 'tufa', len: 1.6, mat: 'tufa' },
  slab: { id: 'slab', len: 2.4, mat: 'tufa' },
} satisfies Record<string, StoneKind>

export const KIND_NAME: Record<string, string> = {
  block: 'Block', long: 'Long stone', lintel: 'Lintel', granite: 'Granite block', tufa: 'Tufa long', slab: 'Tufa slab',
}

export const LEVELS: LevelDef[] = [
  { name: 'Lintel', gap: 1.8, stones: [{ kind: K.lintel, n: 2 }, { kind: K.block, n: 2 }], mason: 0.6, par: 1, twist: 'Dropping stones',
    note: 'Drop the lintel so it rests on both banks, then send the mason over.' },
  { name: 'First corbel', gap: 3.0, stones: [{ kind: K.long, n: 4 }, { kind: K.lintel, n: 1 }, { kind: K.block, n: 3 }], mason: 0.6, par: 5, twist: 'Corbelling',
    note: 'The lintel is too short. Push stone out from each bank to meet it.' },
  { name: 'Weight behind', gap: 3.5, stones: [{ kind: K.long, n: 4 }, { kind: K.block, n: 6 }, { kind: K.lintel, n: 1 }], mason: 0.6, par: 7, twist: 'Tail stones',
    note: 'A stone reaches further when another stone sits on its back end.' },
  { name: 'The mason', gap: 3.4, stones: [{ kind: K.long, n: 4 }, { kind: K.block, n: 8 }, { kind: K.lintel, n: 1 }], mason: 2.0, par: 9, twist: 'A heavy mason',
    note: 'He weighs two blocks, and he stands on every stone on the way over.' },
  { name: 'Three courses', gap: 4.0, stones: [{ kind: K.long, n: 6 }, { kind: K.block, n: 8 }, { kind: K.lintel, n: 1 }], mason: 1.0, par: 12,
    note: 'Wider. Build up before you build out.' },
  { name: 'Granite and tufa', gap: 3.4, stones: [{ kind: K.tufa, n: 6 }, { kind: K.granite, n: 10 }, { kind: K.slab, n: 1 }], mason: 1.0, par: 9, twist: 'Heavy and light stone',
    note: 'Granite is heavy and tufa is light. Light stone goes out, heavy stone holds it down.' },
  { name: 'Soft edge', gap: 3.0, soft: 0.4, stones: [{ kind: K.long, n: 5 }, { kind: K.block, n: 6 }, { kind: K.lintel, n: 1 }], mason: 1.0, par: 10, twist: 'Crumbling banks',
    note: 'The last 40 cm of each bank crumbles and carries nothing.' },
  { name: 'Ledges', gap: 3.2, ledge: 1.8, stones: [{ kind: K.long, n: 5 }, { kind: K.granite, n: 6 }, { kind: K.lintel, n: 1 }], mason: 1.0, par: 5, twist: 'Shallow ledges',
    note: 'Each bank is a ledge 1.8 m deep with a drop behind it. Tails have to stay on it.' },
  { name: 'Uneven banks', gap: 3.4, rightH: 2, stones: [{ kind: K.long, n: 6 }, { kind: K.block, n: 8 }, { kind: K.lintel, n: 1 }], mason: 1.0, par: 7, twist: 'One bank higher',
    note: 'The far bank is two courses up. The keystone has to sit level on both sides.' },
  { name: 'Narrow gorge', gap: 3.4, soft: 0.3, ledge: 2.2, stones: [{ kind: K.tufa, n: 4 }, { kind: K.granite, n: 8 }, { kind: K.long, n: 2 }, { kind: K.slab, n: 1 }], mason: 1.2, par: 13,
    note: 'Soft edges and shallow ledges together.' },
  { name: 'Mill race', gap: 3.8, rightH: 1, stones: [{ kind: K.tufa, n: 5 }, { kind: K.granite, n: 9 }, { kind: K.long, n: 2 }, { kind: K.slab, n: 1 }], mason: 1.4, par: 10,
    note: 'Uneven banks and mixed stone.' },
  { name: 'Packhorse bridge', gap: 3.2, soft: 0.3, stones: [{ kind: K.tufa, n: 6 }, { kind: K.long, n: 4 }, { kind: K.granite, n: 12 }, { kind: K.slab, n: 1 }, { kind: K.lintel, n: 1 }], mason: 1.6, par: 8,
    note: 'Everything at once, and the mason brings his tools.' },
]

// The daily gorge: the same for everyone on a given date.
export function dailyDef(seed: number): LevelDef {
  const r = rng(seed * 2654435761)
  const gap = Math.round((2.8 + r() * 0.8) * 10) / 10
  const soft = r() < 0.4 ? 0.3 : 0
  const rightH = r() < 0.3 ? 1 : 0
  const light = r() < 0.5
  const stones = light
    ? [{ kind: K.tufa, n: 6 }, { kind: K.granite, n: 10 }, { kind: K.block, n: 3 }, { kind: K.slab, n: 1 }]
    : [{ kind: K.long, n: 6 }, { kind: K.block, n: 10 }, { kind: K.lintel, n: 1 }]
  return { name: 'Daily gorge', gap, soft, rightH, stones, mason: Math.round((0.8 + r() * 0.8) * 10) / 10, par: 0, note: 'Same gorge for everyone today. Fewest stones wins.' }
}
