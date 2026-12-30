/**
 * WHO THIS GOALIE IS: his habits, fixed by his id, so two goalies never look alike and each looks like himself every night.
 * How he stands (deep or tall, wide or narrow, where he carries his glove), the saves he reaches for first, what his glove
 * does with a puck it has caught, and what he does with his time between whistles.
 */
import { SET, withPart, type Shape } from './shapes'
import { clearHands } from './goalieRig'

export interface Style {
  /** His own dice. */
  salt: number
  set: Shape
  /** How much more (or less) than the next man he goes for a way of making a save; 1 = the same. */
  fav: Record<string, number>
  /** What his glove likes to do with it. */
  glove: 'snatch' | 'show' | 'sweep' | 'tuck'
  /** 0..1: how much of the old school there is in him (kick saves, on his feet, the stacked pads). */
  old: number
  /** What he does most between whistles. */
  life: 'rest' | 'posts' | 'scrape' | 'roam' | 'stretch'
}

export function styleOf(id: string): Style {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  const u = (k: number): number => { const x = Math.sin((h >>> 0) * 1e-4 + k * 91.7) * 43758.5453; return x - Math.floor(x) }
  const old = Math.pow(u(1), 1.6), tall = u(2), wide = u(3), hand = u(4)
  const set = clearHands(withPart(SET, {
    hip: [0, 2.2 + 0.24 * tall, -0.55 + 0.12 * tall], back: [0.46 - 0.16 * tall, 0, 0],
    // open to the shooter between his knee and his waist, a little in front: low with the pocket out to the side, or high with the fingers up
    glove: { p: [1.38 + 0.22 * wide, 2.3 + 0.5 * hand, 0.95 + 0.2 * u(5)], g: [0.9, -0.05 + 0.3 * hand, 0.45] },
    block: { p: [-1.24 - 0.18 * wide, 2.0 + 0.32 * u(6), 0.9] },
  }))
  const ways = ['fly', 'half', 'pad', 'split', 'padlow', 'toe', 'stand', 'slide', 'paddle'], fav: Record<string, number> = {}
  ways.forEach((w, i) => { fav[w] = 0.45 + 1.5 * u(10 + i) })
  fav.toe = (fav.toe ?? 1) * (0.5 + 1.6 * old); fav.stand = (fav.stand ?? 1) * (0.6 + 1.2 * old); fav.fly = (fav.fly ?? 1) * (1.5 - 0.8 * old)
  return { salt: Math.floor(u(9) * 900) + 50, set, fav, old, glove: (['snatch', 'show', 'sweep', 'tuck'] as const)[Math.floor(u(7) * 4)]!, life: (['rest', 'posts', 'scrape', 'roam', 'stretch'] as const)[Math.floor(u(8) * 5)]! }
}
