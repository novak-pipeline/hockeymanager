/**
 * THE BEATEN GOALIE: what he does in the seconds after one goes in. Four quiet reactions, each a slow change on top of
 * his stance (rink3dRenderer.goalieDejected puts them on the bones):
 *
 *   net       bent over with a glove on his pad he looks back at the puck in his net, drops his head, shakes it, and
 *             straightens slowly
 *   bottle    he takes the water bottle off the top of his net and drinks, twice, shakes the water off and puts it back
 *   board     he straightens and stares up at the clock over centre ice, shakes his head, looks down, looks up once more
 *   post      a glove goes to the corner of the post and the bar beside him and pats it, head bowed; he looks into his net
 *             between the pats
 *
 * Which one comes from the goal itself, so a goal looks the same every time it is watched, and no two goals running get
 * the same one. Everything eases in and out, and everything is a function of the seconds since the goal (the same after a
 * seek). He is never held still: the Director shows him from 5.4 to 8.6 s or from 8.6 to 10.7 (director.ts GOAL_SHOTS), so
 * each has something happen in both, and he breathes and shifts his weight all the way through.
 */

export type GoalieReaction = 'net' | 'bottle' | 'board' | 'post'
export const GOALIE_REACTIONS: readonly GoalieReaction[] = ['net', 'bottle', 'board', 'post']
/** The two that need the net within reach. */
const AT_THE_NET: ReadonlySet<GoalieReaction> = new Set<GoalieReaction>(['bottle', 'post'])

/** In over these seconds after the goal (his reach for the shot plays out first), and gone by the last. */
export const GOALIE_REACT_S = { in: [0.9, 1.9], out: [10.9, 12.1] } as const
/** He has come round on his skates by the last of these and turns back from it (s after the goal; the plan of his night turns him). */
export const GOALIE_TURN_S = { from: 2, to: 10.6 } as const
/** He has just worked for it: how deep he breathes (rad of the chest) at first and in the end, how often a second, and how far his weight goes over and back. */
const ALIVE = { deep: 0.05, calm: 0.022, rate: 0.46, sway: 0.045, swayS: 4.7 } as const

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
  /** His weight over one skate and the other (rad, the trunk to his side). */
  sway: number
  /** Side to side shake (rad). */
  shake: number
  /** The free hand: how far it is on its way to `at` (0..1), and how far off the bar a pat has it (ft). */
  hand: number
  at: 'none' | 'net' | 'mouth' | 'post' | 'pad'
  /** 0..1 from the net to his mouth (bottle). */
  lift: number
  pat: number
  /** How far he has straightened up out of his stance, and how far he is bent over with his hands on his pads (0..1, goalie/after.ts). */
  tall: number
  rest: number
  /** How far the bottle is off the net and in his hand (0..1). */
  holds: number
}

const sm = (a: number, b: number, x: number): number => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
/** Up over a..b, held, down over c..d. */
const held = (a: number, b: number, c: number, d: number, x: number): number => sm(a, b, x) * (1 - sm(c, d, x))

/** The bottle: hand to the net top, up to the mouth and back, twice, and down again (s after the goal). */
export const BOTTLE_S = { reach: [1.4, 2.5], grab: [2.45, 2.75], drink: [[2.9, 3.9, 5.1, 5.9], [6.4, 7.2, 8, 8.8]], put: [10.1, 10.4] } as const

export function goalieReactPose(kind: GoalieReaction, s: number): GoalieReactPose {
  const w = held(GOALIE_REACT_S.in[0], GOALIE_REACT_S.in[1], GOALIE_REACT_S.out[0], GOALIE_REACT_S.out[1], s)
  const p: GoalieReactPose = { spine: 0, chest: 0, headPitch: 0, trunkTurn: 0, headTurn: 0, bodyTurn: 0, sway: 0, shake: 0, hand: 0, at: 'none', lift: 0, pat: 0, tall: 0, rest: 0, holds: 0 }
  if (w <= 0) return p
  const back = (from: number, by: number): number => held(from, by, GOALIE_TURN_S.to, GOALIE_REACT_S.out[1], s)
  const no = (at: number, size: number): number => size * Math.sin(2 * Math.PI * 0.62 * (s - at)) * held(at, at + 0.5, at + 1.5, at + 2.1, s)
  switch (kind) {
    case 'net': {
      // down over his knees; round to the puck behind him; the head goes down, no, no; and up he comes, slowly
      const look = held(2, 3.4, 5.9, 7, s), up = sm(8.3, 10.4, s)
      p.rest = held(1.1, 2.7, 8.3, 10.3, s); p.tall = 0.8 * sm(8.3, 10.3, s)
      // (his eyes go down to the puck in there, and up at the net over it)
      p.headPitch = 0.1 + 0.22 * sm(2.9, 3.9, s) * (1 - sm(4.3, 5.2, s)) + 0.3 * sm(5.7, 6.9, s) - 0.36 * up
      p.bodyTurn = back(1.6, 3.8)
      p.at = 'pad'; p.hand = p.rest
      p.trunkTurn = 0.3 * look; p.headTurn = look + 0.3 * up
      p.shake = no(6.7, 0.15)
      break
    }
    case 'board': {
      // up at the clock; no; down at the ice in front of him; and once more up at it
      const up = held(2.2, 3.7, 7.3, 8.3, s) + sm(9, 10, s)
      p.tall = sm(1.8, 3.6, s)
      p.spine = 0.1 - 0.12 * up; p.chest = 0.08 - 0.1 * up
      p.headPitch = 0.5 * (1 - up) - 0.34 * up
      p.bodyTurn = back(1.8, 3.6)
      // (his eyes go along the clock and back)
      p.headTurn = up * (1 + 0.22 * Math.sin(2 * Math.PI * 0.24 * (s - 3.7))); p.trunkTurn = 0.25 * up
      p.shake = no(5.5, 0.15)
      break
    }
    case 'post': {
      // he straightens up beside it: three slow pats, a long look into his net, two more, and his glove stays there
      const into = held(6, 6.9, 7.8, 8.6, s)
      p.tall = sm(1.3, 3.2, s)
      p.spine = 0.05; p.chest = 0.1 - 0.06 * into
      p.headPitch = 0.42 - 0.3 * into - 0.36 * sm(9.7, 10.6, s)
      const turn = sm(2, 3.4, s)
      p.headTurn = 0.3 * turn + 0.9 * into; p.trunkTurn = 0.3 * turn + 0.25 * into
      p.bodyTurn = back(1.2, 3)
      p.at = 'post'
      p.hand = held(2, 3.4, 10.4, 11.7, s)
      const pats = (at: number, n: number): number => (s > at && s < at + 0.8 * n ? Math.sin((Math.PI * (s - at)) / 0.8) ** 2 : 0)
      p.pat = 0.5 * (pats(3.6, 3) + pats(8.5, 2))
      break
    }
    case 'bottle': {
      const B = BOTTLE_S
      const reach = held(B.reach[0], B.reach[1], B.drink[0]![0], B.drink[0]![1], s) + held(B.drink[1]![2], B.drink[1]![3], 10.5, 11.5, s)
      const drink = held(...(B.drink[0] as unknown as [number, number, number, number]), s) + held(...(B.drink[1] as unknown as [number, number, number, number]), s)
      p.lift = drink
      p.bodyTurn = back(1, 2.4) * (1 - 0.6 * drink)
      p.holds = held(B.grab[0], B.grab[1], B.put[0], B.put[1], s)
      p.hand = held(B.reach[0], B.reach[1], 10.5, 11.7, s)
      p.at = p.hand > 0 ? (drink > 0 ? 'mouth' : 'net') : 'none'
      p.tall = 0.8 * sm(1.2, 2.8, s)
      p.spine = 0.1 - 0.16 * drink; p.chest = 0.08 - 0.1 * drink
      p.headPitch = 0.22 * (1 - drink) - 0.36 * drink + 0.2 * held(8.6, 9.1, 9.8, 10.4, s)
      p.trunkTurn = Math.min(1, reach) * 0.9; p.headTurn = Math.min(1, reach) * 0.6
      // (the water off his face)
      p.shake = 0.12 * Math.sin(2 * Math.PI * 1.1 * (s - 8.8)) * held(8.8, 9.2, 9.6, 10.1, s)
      break
    }
  }
  const breath = Math.sin(2 * Math.PI * ALIVE.rate * s) * (ALIVE.calm + (ALIVE.deep - ALIVE.calm) * (1 - sm(3, 9, s)))
  p.spine = (p.spine - 0.3 * breath) * w; p.chest = (p.chest + breath) * w; p.headPitch = (p.headPitch - 0.5 * breath) * w
  p.trunkTurn *= w; p.headTurn *= w; p.shake *= w
  p.tall *= w; p.rest *= w
  p.sway = ALIVE.sway * Math.sin((2 * Math.PI * s) / ALIVE.swayS) * w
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
