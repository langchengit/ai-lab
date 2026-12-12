export interface Palette { id: string; name: string; ground: string; groundName: string; inks: { hex: string; name: string }[] }

// Named by their colours only.
export const PALETTES: Palette[] = [
  {
    id: 'earths', name: 'Earths', ground: '#ece2c9', groundName: 'cream',
    inks: [
      { hex: '#b5832e', name: 'ochre' },
      { hex: '#8f3a26', name: 'rust' },
      { hex: '#2f4066', name: 'indigo' },
      { hex: '#6a6a3c', name: 'olive' },
      { hex: '#2a2320', name: 'umber' },
    ],
  },
  {
    id: 'slate', name: 'Slate and oxblood', ground: '#eee8da', groundName: 'bone',
    inks: [
      { hex: '#3d5878', name: 'slate blue' },
      { hex: '#7d2424', name: 'oxblood' },
      { hex: '#d0a443', name: 'straw' },
      { hex: '#1d1c1b', name: 'black' },
      { hex: '#8ea2b3', name: 'grey blue' },
    ],
  },
  {
    id: 'indigo', name: 'Indigo and gold', ground: '#f1ece0', groundName: 'off white',
    inks: [
      { hex: '#1f2f5a', name: 'indigo' },
      { hex: '#4a6fa5', name: 'mid blue' },
      { hex: '#a9bfd6', name: 'pale blue' },
      { hex: '#c8962f', name: 'gold ochre' },
      { hex: '#151515', name: 'black' },
    ],
  },
  {
    id: 'rose', name: 'Rose and moss', ground: '#efe6d6', groundName: 'parchment',
    inks: [
      { hex: '#b8606a', name: 'rose' },
      { hex: '#7d9070', name: 'sage' },
      { hex: '#2f4a3a', name: 'moss' },
      { hex: '#a88e64', name: 'dun' },
      { hex: '#4e2a3a', name: 'plum' },
    ],
  },
]
