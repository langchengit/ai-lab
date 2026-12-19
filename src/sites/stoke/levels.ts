// Twelve firings. Each twist gets a level of its own before the later charts combine them.
import type { LevelDef } from './rules.ts'

const Q: [number, number][] = [[40, 500], [80, 640]] // a slow climb through the quartz zone

export const LEVELS: LevelDef[] = [
  {
    name: 'Bisque', twist: 'stoking', glaze: 'Bisque ware', color: 0xc8764a, poor: 0xb9a48c, seed: 11,
    tip: 'Keep the pen inside the red band. Wood takes a few seconds to catch and the pots a few more to warm, so feed the fire before the pen needs it.',
    sched: [[0, 150], [10, 170], [110, 950], [140, 950]], tol: 40, tau: 10, stock: [12, 30, 0],
  },
  {
    name: 'Soak', twist: 'round logs', glaze: 'Ash glaze', color: 0x8a8f5a, poor: 0xb5ab90, seed: 12,
    tip: 'Round logs catch slowly and burn for a long time. Use them to hold the long flat stretch, and splits to climb.',
    sched: [[0, 200], [10, 220], [90, 1000], [170, 1000]], tol: 36, tau: 10, stock: [10, 16, 10],
  },
  {
    name: 'The big kiln', twist: 'more lag', glaze: 'Iron saturate', color: 0x7a3b22, poor: 0xa07a62, seed: 13,
    tip: 'A bigger chamber full of pots. The pen now trails the fire by twice as long. Stoke earlier, and stop earlier.',
    sched: [[0, 200], [10, 220], [100, 1050], [170, 1050]], tol: 34, tau: 20, mass: 1.6, stock: [10, 16, 12],
  },
  {
    name: 'Quartz', twist: 'quartz zone', glaze: 'Shino', color: 0xe3c7a6, poor: 0xcfc0ab, seed: 14, quartz: true, potsNeeded: 5,
    tip: 'Between 520 and 620 degrees the clay changes size. Go through it slower than 6 degrees a second or pots crack. Keep five of six.',
    sched: [[0, 300], [10, 320], ...Q, [130, 1000], [170, 1000]], tol: 34, tau: 12, stock: [12, 16, 10],
  },
  {
    name: 'Stoneware', glaze: 'Tenmoku', color: 0x2e1a12, poor: 0x8a6a50, seed: 15, quartz: true, potsNeeded: 5,
    tip: 'All the way to 1240. Up high the fire needs the damper wider open, and more wood, to keep climbing.',
    sched: [[0, 250], [10, 270], ...Q, [160, 1240], [195, 1240]], tol: 31, tau: 14, mass: 1.2, stock: [12, 18, 12],
  },
  {
    name: 'Copper red', twist: 'reduction', glaze: 'Liver green', color: 0x6b7a48, poor: 0x9a9a78, redColor: 0x9e1b1b, seed: 16, reduce: [55, 105],
    tip: 'During the shaded window the fire must smoke. Close the damper to a quarter and pile in wood: it caps the heat near 1100 and the spare fuel smokes.',
    sched: [[0, 600], [10, 620], [50, 1080], [110, 1080], [140, 1240], [170, 1240]], tol: 32, tau: 12, stock: [12, 34, 14],
  },
  {
    name: 'Wet stack', twist: 'wet wood', glaze: 'Nuka white', color: 0xe8e4da, poor: 0xc9c2b2, seed: 17, quartz: true, potsNeeded: 5, wet: 0.5,
    tip: 'Half the splits got rained on. A wet log steams for five seconds and cools the fire before it burns. The stack shows whether the next split is wet.',
    sched: [[0, 250], [10, 270], ...Q, [150, 1200], [190, 1200]], tol: 30, tau: 12, stock: [14, 30, 10],
  },
  {
    name: 'Slow cool', twist: 'cooling', glaze: 'Crystalline', color: 0x2f6f73, poor: 0x8aa0a0, seed: 18,
    tip: 'After the peak the chart drops to 1080 and holds there while crystals grow. Open the damper and let it fall, then catch it.',
    sched: [[0, 700], [10, 720], [60, 1240], [90, 1240], [110, 1080], [150, 1080], [175, 900]], tol: 30, tau: 12, stock: [12, 18, 12],
  },
  {
    name: 'Gusts', twist: 'wind', glaze: 'Kaki', color: 0x9c4a1c, poor: 0xa88a6c, seed: 19, quartz: true, potsNeeded: 5, wind: 0.35,
    tip: 'Wind across the chimney pulls more air through. A gust makes the fire run hotter and faster; a lull starves it. Watch the sock.',
    sched: [[0, 300], [10, 320], ...Q, [150, 1220], [190, 1220]], tol: 30, tau: 12, stock: [14, 20, 12],
  },
  {
    name: 'Cone pack', twist: 'cones', glaze: 'Celadon base', color: 0x9fb89a, poor: 0xb8b6a0, seed: 20, cones: true,
    tip: 'Three cones stand in the spy hole. Heat over 900 bends them. Bend the middle one and leave the last one standing.',
    sched: [[0, 650], [10, 670], [70, 1250], [130, 1250], [150, 1150]], tol: 40, tau: 14, stock: [12, 16, 12],
  },
  {
    name: 'Celadon', glaze: 'Olive', color: 0x7f8048, poor: 0x9e9a7a, redColor: 0x8fb9a4, seed: 21, quartz: true, potsNeeded: 5, wind: 0.25, reduce: [128, 160],
    tip: 'Reduction in the wind. Smoke through the window, then open up and climb to 1250.',
    sched: [[0, 300], [10, 320], ...Q, [125, 1080], [165, 1080], [195, 1250], [220, 1250]], tol: 28, tau: 13, stock: [14, 40, 14],
  },
  {
    name: 'Anagama', glaze: 'Natural ash', color: 0x6a6a3a, poor: 0x9a8a70, redColor: 0x4f6b3a, seed: 22, quartz: true, potsNeeded: 5,
    wet: 0.35, wind: 0.3, reduce: [135, 170], cones: true, mass: 1.5,
    tip: 'The long tunnel kiln. Wet wood, wind, a smoky stretch, a cone pack and a cool at the end. The wood is counted.',
    sched: [[0, 250], [10, 270], [45, 500], [85, 640], [130, 1080], [175, 1080], [205, 1260], [235, 1260], [255, 1100], [280, 1100]],
    tol: 28, tau: 18, stock: [14, 40, 16],
  },
]
