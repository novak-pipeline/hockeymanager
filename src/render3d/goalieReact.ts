/**
 * THE BEATEN GOALIE: what he does in the seconds after one goes in. Four quiet reactions, each a slow change on top of
 * his stance (rink3dRenderer.goalieDejected puts them on the bones):
 *
 *   turnAway  he turns away from the celebration, a glove on his pad, head down
 *   bottle    he takes the water bottle off the top of his net and drinks, twice
 *   board     he straightens and stares up at the clock over centre ice, then shakes his head once
 *   post      a glove goes to the corner of the post and the bar beside him and pats it, head bowed
 *
 * Which one comes from the goal itself, so a goal looks the same every time it is watched, and no two goals running get
 * the same one. Everything eases in and out: the Director may cut to him any time from 3.7 s to 8.3 s after the goal.
 */

export type GoalieReaction = 'turnAway' | 'bottle' | 'board' | 'post'
export const GOALIE_REACTIONS: readonly GoalieReaction[] = ['turnAway', 'bottle', 'board', 'post']
/** The two that need the net within reach. */
const AT_THE_NET: ReadonlySet<GoalieReaction> = new Set<GoalieReaction>(['bottle', 'post'])

/** In over these seconds after the goal (his reach for the shot plays out first), and gone by the last. */
export const GOALIE_REACT_S = { in: [0.9, 1.9], out: [8.6, 9.8] } as const

/** How the reaction sits on him at one moment. Angles in rad; pitch + is forward (down), turn + is toward `away` / the clock. */
export interface GoalieReactPose {
  spine: number
  chest: number
  /** Of the head and neck together. */
  headPitch: number
  /** Turn of the trunk and of the head toward the side the reaction looks to (0..1 of the renderer's angle for it). */
  trunkTurn: number
  headTurn: number
  /** How far he has come round on his skates toward what he turns to (0..1 of the renderer's angle for it). */
  bodyTurn: number
  /** Side to side shake (rad). */
  shake: number
  /** The free hand: how far it is on its way to `at` (0..1), and how far off the bar a pat has it (ft). */
  hand: number
  at: 'none' | 'net' | 'mouth' | 'post' | 'pad'
  /** 0..1 from the net to his mouth (bottle). */
  lift: number
  pat: number
  /** How far the bottle is off the net and in his hand (0..1). */
  holds: number
}

const sm = (a: number, b: number, x: number): number => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
/** Up over a..b, held, down over c..d. */
const held = (a: number, b: number, c: number, d: number, x: number): number => sm(a, b, x) * (1 - sm(c, d, x))

/** The bottle: hand to the net top, up to the mouth and back, twice, and down again (s after the goal). */
export const BOTTLE_S = { reach: [1.4, 2.5], grab: [2.45, 2.75], drink: [[2.9, 3.9, 5.1, 5.9], [6.2, 7, 7.6, 8.4]], put: [8.55, 8.85] } as const

export function goalieReactPose(kind: GoalieReaction, s: number): GoalieReactPose {
  const w = held(GOALIE_REACT_S.in[0], GOALIE_REACT_S.in[1], GOALIE_REACT_S.out[0], GOALIE_REACT_S.out[1], s)
  const p: GoalieReactPose = { spine: 0, chest: 0, headPitch: 0, trunkTurn: 0, headTurn: 0, bodyTurn: 0, shake: 0, hand: 0, at: 'none', lift: 0, pat: 0, holds: 0 }
  if (w <= 0) return p
  switch (kind) {
    case 'turnAway': {
      const turn = sm(2, 3.8, s)
      p.spine = 0.17 * w; p.chest = 0.13 * w
      p.headPitch = 0.62 * w
      p.bodyTurn = held(1.6, 3.8, 8.4, 9.8, s)
      p.at = 'pad'; p.hand = held(1.2, 2.6, 8.4, 9.7, s)
      p.trunkTurn = 0.4 * turn * w; p.headTurn = turn * w
      break
    }
    case 'board': {
      const up = sm(2.2, 3.7, s)
      p.spine = (0.16 - 0.2 * up) * w; p.chest = (0.12 - 0.14 * up) * w
      p.headPitch = (0.5 * (1 - up) - 0.34 * up) * w
      p.bodyTurn = held(1.8, 3.6, 8.4, 9.8, s)
      p.headTurn = up * w; p.trunkTurn = 0.25 * up * w
      p.shake = 0.13 * Math.sin(2 * Math.PI * 0.5 * (s - 6)) * held(6, 6.6, 7.6, 8.2, s) * w
      break
    }
    case 'post': {
      p.spine = 0.15 * w; p.chest = 0.12 * w
      p.headPitch = 0.55 * w
      p.headTurn = 0.4 * sm(2, 3.4, s) * w; p.trunkTurn = 0.35 * sm(2, 3.4, s) * w
      p.bodyTurn = held(1.2, 3, 8.2, 9.8, s)
      p.at = 'post'
      p.hand = held(2, 3.4, 8.2, 9.4, s)
      // two slow pats, a rest, two more
      p.pat = 0.3 * (Math.sin(Math.PI * 1.25 * (s - 4)) ** 2 * held(4, 4.1, 5.5, 5.6, s) + Math.sin(Math.PI * 1.25 * (s - 6.4)) ** 2 * held(6.4, 6.5, 7.9, 8, s))
      break
    }
    case 'bottle': {
      const B = BOTTLE_S
      const reach = held(B.reach[0], B.reach[1], B.drink[0]![0], B.drink[0]![1], s) + held(B.drink[1]![2], B.drink[1]![3], 8.9, 9.7, s)
      const drink = held(...(B.drink[0] as unknown as [number, number, number, number]), s) + held(...(B.drink[1] as unknown as [number, number, number, number]), s)
      p.lift = drink
      p.bodyTurn = held(1, 2.4, 8.7, 9.8, s) * (1 - 0.6 * drink)
      p.holds = held(B.grab[0], B.grab[1], B.put[0], B.put[1], s)
      p.hand = held(B.reach[0], B.reach[1], 8.9, 9.8, s)
      p.at = p.hand > 0 ? (drink > 0 ? 'mouth' : 'net') : 'none'
      p.spine = (0.1 - 0.16 * drink) * w; p.chest = (0.08 - 0.1 * drink) * w
      p.headPitch = (0.22 * (1 - drink) - 0.36 * drink) * w
      p.trunkTurn = Math.min(1, reach) * w * 0.9; p.headTurn = Math.min(1, reach) * w * 0.6
      break
    }
  }
  return p
}

const hash = (n: number): number => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** One reaction a goal, in order. `atNet`: the beaten man stands by his net, so the bottle and the post are within reach. */
export function reactionsFor(goals: ReadonlyArray<{ t: number; atNet: boolean }>): GoalieReaction[] {
  const out: GoalieReaction[] = []
  // (dealt like cards: all four come round before any comes again, as far as the net allows)
  let left: GoalieReaction[] = []
  goals.forEach((g, i) => {
    const last = out[i - 1]
    const can = (k: GoalieReaction): boolean => k !== last && (g.atNet || !AT_THE_NET.has(k))
    if (!left.some(can)) left = [...left, ...GOALIE_REACTIONS.filter((k) => !left.includes(k))]
    const pool = left.filter(can)
    const k = pool[Math.floor(hash(Math.round(g.t * 10)) * pool.length)]!
    left = left.filter((q) => q !== k)
    out.push(k)
  })
  return out
}
