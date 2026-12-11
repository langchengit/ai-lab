import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

// Fixed order. The dashboard shows one section per category in this order.
export const CATEGORIES = ['Games', 'Tools', 'Analysis', 'Simulations', 'Resources', 'News', 'Visual', 'Sound', 'Fun'] as const
export type Category = (typeof CATEGORIES)[number]

export interface Site {
  slug: string // URL path: ai.minglanging.com/<slug>
  title: string
  description: string // one plain sentence, max 90 characters
  category: Category
  date: string // YYYY-MM-DD (America/Toronto), the day it was built
  component: LazyExoticComponent<ComponentType>
}

// Newest first. Each daily run prepends its entries here.
export const SITES: Site[] = [
  {
    slug: 'tilt-garden',
    title: 'Tilt Garden',
    description: 'Tilt a floating island so every seed rolls at once, and plant each one in its own soil.',
    category: 'Games',
    date: '2026-12-11',
    component: lazy(() => import('./sites/tilt-garden')),
  },
  {
    slug: 'recipe-scaler',
    title: 'Recipe Scaler',
    description: 'Scales an ingredient list by factor, servings or what you have, with gram conversions.',
    category: 'Tools',
    date: '2026-12-11',
    component: lazy(() => import('./sites/recipe-scaler')),
  },
  {
    slug: 'birthday-weather',
    title: 'Birthday Weather',
    description: 'Charts the weather on one calendar day for every year since 1940 at any place.',
    category: 'Analysis',
    date: '2026-12-11',
    component: lazy(() => import('./sites/birthday-weather')),
  },
  {
    slug: 'float-bits',
    title: 'Float Bits',
    description: 'Flip the bits of a half, float or double and read the exact number they store.',
    category: 'Resources',
    date: '2026-12-10',
    component: lazy(() => import('./sites/float-bits')),
  },
  {
    slug: 'slow-lift',
    title: 'Slow Lift',
    description: 'Takes you up 24 floors in an office lift that stops at every one of them.',
    category: 'Fun',
    date: '2026-12-10',
    component: lazy(() => import('./sites/slow-lift')),
  },
  {
    slug: 'booklet-planner',
    title: 'Booklet Planner',
    description: 'Works out page order, blanks and creep for a booklet you print, fold and staple or sew.',
    category: 'Tools',
    date: '2026-12-10',
    component: lazy(() => import('./sites/booklet-planner')),
  },
  {
    slug: 'ringing-chamber',
    title: 'Ringing Chamber',
    description: 'Rings six church bells through real change-ringing methods, and lets you take a rope.',
    category: 'Sound',
    date: '2026-12-10',
    component: lazy(() => import('./sites/ringing-chamber')),
  },
  {
    slug: 'nobel-day-2026',
    title: 'Nobel Day 2026',
    description: 'Who received the Nobel Prizes on 10 December 2026, what for, and what happened there.',
    category: 'News',
    date: '2026-12-10',
    component: lazy(() => import('./sites/nobel-day-2026')),
  },
  {
    slug: 'kyoto-bloom',
    title: 'Kyoto in Bloom',
    description: 'Plots 838 recorded cherry blossom dates in Kyoto, from the year 812 to 2026.',
    category: 'Analysis',
    date: '2026-12-10',
    component: lazy(() => import('./sites/kyoto-bloom')),
  },
  {
    slug: 'sea-chart',
    title: 'Sea Chart',
    description: 'Draws nautical charts of made-up coasts with depths, lights and names, as SVG or PNG.',
    category: 'Visual',
    date: '2026-12-10',
    component: lazy(() => import('./sites/sea-chart')),
  },
  {
    slug: 'watershed',
    title: 'Watershed',
    description: 'Rain cuts valleys into a 3D block of layered rock while the land slowly rises.',
    category: 'Simulations',
    date: '2026-12-10',
    component: lazy(() => import('./sites/watershed')),
  },
  {
    slug: 'constellation-depth',
    title: 'Constellations in Depth',
    description: 'Turns each of the 88 constellations in 3D to show how far apart its stars really are.',
    category: 'Resources',
    date: '2026-12-10',
    component: lazy(() => import('./sites/constellation-depth')),
  },
  {
    slug: 'lighthouse-keeper',
    title: 'Lighthouse Keeper',
    description: 'Swing a lighthouse beam through fifteen nights to steer ships past reefs, fog and ice.',
    category: 'Games',
    date: '2026-12-10',
    component: lazy(() => import('./sites/lighthouse-keeper')),
  },
  {
    slug: 'sandpile',
    title: 'Sandpile',
    description: 'Drop sand grains on a grid and count the avalanches as they settle into a power law.',
    category: 'Simulations',
    date: '2026-12-10',
    component: lazy(() => import('./sites/sandpile')),
  },
  {
    slug: 'pace-sheet',
    title: 'Pace Sheet',
    description: 'Solves pace, time or distance and prints split bands, with a negative-split planner.',
    category: 'Tools',
    date: '2026-12-10',
    component: lazy(() => import('./sites/pace-sheet')),
  },
  {
    slug: 'space-weather',
    title: 'Space Weather',
    description: 'Live Kp index, solar wind and alerts from NOAA, refreshed when you open the page.',
    category: 'News',
    date: '2026-12-10',
    component: lazy(() => import('./sites/space-weather')),
  },
  {
    slug: 'paper-sizes',
    title: 'Paper Sizes',
    description: 'ISO A, B and C sizes next to US Letter and ANSI, drawn to scale in mm, inches and points.',
    category: 'Resources',
    date: '2026-12-10',
    component: lazy(() => import('./sites/paper-sizes')),
  },
  {
    slug: 'relay-ridge',
    title: 'Relay Ridge',
    description: 'Turn mirrors and relays on a 3D relief map to carry a signal to every dish.',
    category: 'Games',
    date: '2026-12-10',
    component: lazy(() => import('./sites/relay-ridge')),
  },
  {
    slug: 'excuse-office',
    title: 'Excuse Office',
    description: 'Fills in an official excuse form for your lapse and stamps a ruling on it.',
    category: 'Fun',
    date: '2026-12-10',
    component: lazy(() => import('./sites/excuse-office')),
  },
  {
    slug: 'step-bench',
    title: 'Step Bench',
    description: 'A 16-step drum machine with six synthesized voices; the pattern is saved in the link.',
    category: 'Sound',
    date: '2026-12-10',
    component: lazy(() => import('./sites/step-bench')),
  },
  {
    slug: 'phantom-jam',
    title: 'Phantom Jam',
    description: 'Cars on a ring road where one tap on the brakes turns into a stop-and-go wave.',
    category: 'Simulations',
    date: '2026-12-10',
    component: lazy(() => import('./sites/phantom-jam')),
  },
  {
    slug: 'quake-week',
    title: 'Quake Week',
    description: 'This week\'s M2.5+ earthquakes from USGS on a 3D globe, each drawn at its depth.',
    category: 'Analysis',
    date: '2026-12-10',
    component: lazy(() => import('./sites/quake-week')),
  },
  {
    slug: 'orbital-courier',
    title: 'Orbital Courier',
    description: 'Fly a cargo ship through eight solar systems and use gravity to save fuel.',
    category: 'Games',
    date: '2026-12-10',
    component: lazy(() => import('./sites/orbital-courier')),
  },
  {
    slug: 'lumen-loom',
    title: 'Lumen Loom',
    description: 'Draw a line and it repeats around the center, up to sixteen times.',
    category: 'Visual',
    date: '2026-12-10',
    component: lazy(() => import('./sites/lumen-loom')),
  },
  {
    slug: 'calculator',
    title: 'Calculator',
    description: 'Works from the keyboard and keeps a list of past results.',
    category: 'Tools',
    date: '2026-12-09',
    component: lazy(() => import('./sites/calculator')),
  },
]
