import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

export const CATEGORIES = ['Games', 'Tools', 'Resources', 'News', 'Visual', 'Fun'] as const
export type Category = (typeof CATEGORIES)[number]

export interface Site {
  slug: string // URL path: ai.minglanging.com/<slug>
  title: string
  description: string
  category: Category
  emoji: string
  date: string // YYYY-MM-DD, the day it was built
  component: LazyExoticComponent<ComponentType>
}

// Newest first. The daily job prepends one entry here.
export const SITES: Site[] = [
  {
    slug: 'lumen-loom',
    title: 'Lumen Loom',
    description: 'Draw with light and watch every stroke weave into a glowing, symmetric mandala.',
    category: 'Visual',
    emoji: '🪩',
    date: '2026-12-10',
    component: lazy(() => import('./sites/lumen-loom')),
  },
  {
    slug: 'calculator',
    title: 'Calculator',
    description: 'A clean keyboard-friendly calculator with running history.',
    category: 'Tools',
    emoji: '🧮',
    date: '2026-12-09',
    component: lazy(() => import('./sites/calculator')),
  },
]
