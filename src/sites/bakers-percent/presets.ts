import type { Row, State } from './calc.ts'

type P = [kind: Row['kind'], name: string, pct: number]

const rows = (list: P[]): Row[] => list.map(([kind, name, pct], i) => ({ id: `${kind}${i}`, kind, name, pct: String(pct), g: '' }))

const BASE: Omit<State, 'rows' | 'levainHyd' | 'size' | 'total' | 'loaves' | 'loafWeight'> = {
  mode: 'pct', start: '08:00', temp: '24', autolyse: '30', folds: '4', proof: 'cold', coldHours: '12', bake: '45',
}

export const PRESETS: { name: string; state: State }[] = [
  {
    name: 'Country loaf',
    state: {
      ...BASE, size: 'loaves', total: '1800', loaves: '2', loafWeight: '900', levainHyd: '100', start: '13:00', coldHours: '14',
      rows: rows([['flour', 'Bread flour', 85], ['flour', 'Whole wheat flour', 15], ['water', 'Water', 72], ['salt', 'Salt', 2.2], ['levain', 'Levain', 20], ['yeast', 'Instant yeast', 0]]),
    },
  },
  {
    name: 'Light rye',
    state: {
      ...BASE, size: 'loaves', total: '1000', loaves: '1', loafWeight: '1000', levainHyd: '100', autolyse: '0', folds: '2', proof: 'room', bake: '50',
      rows: rows([['flour', 'Bread flour', 60], ['flour', 'Whole rye flour', 40], ['water', 'Water', 74], ['salt', 'Salt', 2], ['levain', 'Levain', 30], ['yeast', 'Instant yeast', 0]]),
    },
  },
  {
    name: 'Sandwich tin loaf',
    state: {
      ...BASE, size: 'loaves', total: '1700', loaves: '2', loafWeight: '850', levainHyd: '100', autolyse: '0', folds: '1', proof: 'room', bake: '35',
      rows: rows([['flour', 'Bread flour', 100], ['water', 'Water', 62], ['salt', 'Salt', 2], ['levain', 'Levain', 0], ['yeast', 'Instant yeast', 1], ['extra', 'Butter', 6], ['extra', 'Sugar', 4]]),
    },
  },
  {
    name: 'Focaccia',
    state: {
      ...BASE, size: 'total', total: '1200', loaves: '1', loafWeight: '1200', levainHyd: '100', autolyse: '0', folds: '4', proof: 'room', bake: '25',
      rows: rows([['flour', 'Bread flour', 100], ['water', 'Water', 80], ['salt', 'Salt', 2.5], ['levain', 'Levain', 0], ['yeast', 'Instant yeast', 0.5], ['extra', 'Olive oil', 4]]),
    },
  },
]

export const START: State = PRESETS[0].state
