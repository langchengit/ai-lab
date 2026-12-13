import type { ModKey } from './sim.ts'

export interface GameDef {
  name: string // the other team
  tag?: string // the twist this game introduces
  mods: ModKey[] | 'random'
  pool?: ModKey[] // for random games: the twists drawn from, one per point
  skill: number // 0..4
  to: number
  note: string
}

export const SEASON: GameDef[] = [
  { name: 'Hall B Herons', mods: [], skill: 0, to: 4, note: 'Tap to hop. With the ball, hold and let go to shoot. Jump at the carrier to steal.' },
  { name: 'Night School', tag: 'big ball', mods: ['big-ball'], skill: 0, to: 4, note: 'The ball is twice the size. Easy to grab, harder to sink.' },
  { name: 'The Long Johns', tag: 'long arms', mods: ['long-arms'], skill: 1, to: 4, note: 'Longer arms reach further and steal from further away.' },
  { name: 'Rink Rats', tag: 'ice floor', mods: ['ice'], skill: 1, to: 4, note: 'Feet slide on landing. Every hop carries on further.' },
  { name: 'Rubber Room', tag: 'bouncy ball', mods: ['bouncy'], skill: 1, to: 4, note: 'The ball barely loses height when it bounces.' },
  { name: 'Low Orbit', tag: 'moon gravity', mods: ['moon'], skill: 2, to: 4, note: 'Everything floats. Shots hang in the air for a long time.' },
  { name: 'The Rafters', tag: 'tall hoops', mods: ['tall-hoops'], skill: 2, to: 4, note: 'The rims are a metre higher. Get closer before you shoot.' },
  { name: 'Windmill Lane', tag: 'wind', mods: ['wind'], skill: 2, to: 4, note: 'A crosswind pushes high shots. It blows one way all game.' },
  { name: 'Lift Shaft', tag: 'moving hoops', mods: ['moving-hoops'], skill: 2, to: 4, note: 'Both hoops ride up and down. Shoot when yours is low.' },
  { name: 'Big Barn', tag: 'giants', mods: ['giants'], skill: 3, to: 4, note: 'Everyone is a third bigger and the court feels small.' },
  { name: 'The Triplets', tag: 'three a side', mods: ['three'], skill: 2, to: 4, note: 'Three players each. One button still moves all of yours.' },
  { name: 'Anvil Club', tag: 'heavy ball', mods: ['heavy'], skill: 3, to: 4, note: 'A dead ball. It hardly bounces and flies short.' },
  { name: 'Junk Drawer', tag: 'random', mods: 'random', pool: ['big-ball', 'long-arms', 'ice', 'bouncy', 'moon', 'tall-hoops', 'wind', 'moving-hoops', 'giants'], skill: 2, to: 5,
    note: 'A new twist every point, drawn from the ones you have played.' },
  { name: 'Champions of Nothing', mods: 'random', pool: ['big-ball', 'tiny-ball', 'long-arms', 'ice', 'bouncy', 'moon', 'tall-hoops', 'wind', 'moving-hoops', 'giants', 'three', 'heavy', 'springs'],
    skill: 4, to: 5, note: 'Final. Any twist, every point, against the best side in the league.' },
]

export const PICKUP_POOL: ModKey[] = ['big-ball', 'tiny-ball', 'long-arms', 'ice', 'bouncy', 'moon', 'tall-hoops', 'wind', 'moving-hoops', 'giants', 'three', 'heavy', 'springs']
