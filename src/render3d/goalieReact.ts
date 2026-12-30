/**
 * THE BEATEN GOALIE: what he does in the seconds after one goes in. Six quiet reactions, each a slow change on top of
 * his stance (goalie/beaten.ts makes the shape of it):
 *
 *   net       up on his skates, one short look back over his shoulder at the puck in his net; he drops his head and shakes it
 *   ahead     he stares up the ice, his head goes down for a breath, and he stares again
 *   circle    out of his crease and round in a small loop
 *   bottle    his stick goes over into the glove, he takes the water bottle off the top of his net, drinks through the cage, two
 *             squeezes, shakes the water off and puts it back where it stood (goalie/drink.ts)
 *   board     he straightens and stares up at the clock over centre ice, shakes his head, looks down, looks up once more
 *   post      a glove goes to the corner of the post and the bar beside him and pats it, head bowed; he looks into his net
 *             between the pats
 *
 * Which one comes from the goal itself, so a goal looks the same every time it is watched, and no two goals running get
 * the same one. Everything eases in and out, and everything is a function of the seconds since the goal (the same after a
 * seek). He is never held still: the Director shows him from 5.4 to 8.6 s or from 8.6 to 10.7 (director.ts GOAL_SHOTS), so
 * each has something happen in both, and he breathes and shifts his weight all the way through.
 */

import { DRINK_S, drinkAt } from './goalie/drink'

export type GoalieReaction = 'net' | 'bottle' | 'board' | 'post' | 'ahead' | 'circle'
export const GOALIE_REACTIONS: readonly GoalieReaction[] = ['net', 'bottle', 'board', 'post', 'ahead', 'circle']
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
  /** Of the head. */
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
  /** 0..1 from the net to his mouth (bottle; for the record: drink.ts poses it). */
  lift: number
  pat: number
  /** How far he has straightened up out of his stance, and how far he is bent over with his hands on his pads (0..1, goalie/after.ts). */
  tall: number
  rest: number
  /** The bottle is in his hand (0 or 1). */
  holds: number
}

const sm = (a: number, b: number, x: number): number => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
/** Up over a..b, held, down over c..d. */
const held = (a: number, b: number, c: number, d: number, x: number): number => sm(a, b, x) * (1 - sm(c, d, x))

export function goalieReactPose(kind: GoalieReaction, s: number): GoalieReactPose {
  const w = held(GOALIE_REACT_S.in[0], GOALIE_REACT_S.in[1], GOALIE_REACT_S.out[0], GOALIE_REACT_S.out[1], s)
  const p: GoalieReactPose = { spine: 0, chest: 0, headPitch: 0, trunkTurn: 0, headTurn: 0, bodyTurn: 0, sway: 0, shake: 0, hand: 0, at: 'none', lift: 0, pat: 0, tall: 0, rest: 0, holds: 0 }
  if (w <= 0) return p
  const back = (from: number, by: number): number => held(from, by, GOALIE_TURN_S.to, GOALIE_REACT_S.out[1], s)
  const no = (at: number, size: number): number => size * Math.sin(2 * Math.PI * 0.62 * (s - at)) * held(at, at + 0.5, at + 1.5, at + 2.1, s)
  switch (kind) {
    case 'net': {
      // up on his skates; one short look back over his shoulder at the puck in there; his head drops, no, no; and up again
      const look = held(4.3, 5, 6.1, 6.9, s), drop = held(6.6, 7.4, 8.8, 9.9, s)
      p.tall = sm(1.3, 3, s)
      p.spine = 0.04 + 0.06 * drop
      p.headPitch = 0.12 + 0.12 * look + 0.36 * drop
      p.bodyTurn = back(1.8, 3.8)
      p.trunkTurn = 0.2 * look; p.headTurn = 0.15 * sm(2.6, 3.6, s) + 0.85 * look
      p.shake = no(7.3, 0.13) + 0.12 * Math.sin(2 * Math.PI * 0.22 * (s - 9)) * held(9, 9.6, 10.2, 10.9, s)
      break
    }
    case 'ahead': {
      // he straightens up and stares ahead of him, up the ice; a breath out and his head goes down for a moment; back to staring
      const down = held(3.6, 4.4, 5.6, 6.4, s) + 0.6 * held(8.2, 8.9, 9.5, 10.3, s)
      p.tall = sm(1.4, 3.2, s)
      p.spine = 0.02 + 0.07 * down
      p.headPitch = -0.02 + 0.48 * down
      p.shake = no(5, 0.1) + 0.12 * Math.sin(2 * Math.PI * 0.16 * (s - 6.2)) * held(6.2, 7, 9.5, 10.5, s)
      break
    }
    case 'circle': {
      // out of his crease and round in a small loop, head down at first (the plan of his night skates it: night.ts)
      const down = held(1.9, 2.8, 4.8, 6, s)
      p.tall = 0.85 * sm(1.2, 2.4, s)
      p.spine = 0.05 * down
      p.headPitch = 0.05 + 0.4 * down - 0.05 * sm(6, 7, s)
      p.shake = no(3.6, 0.13) + 0.14 * Math.sin(2 * Math.PI * 0.2 * (s - 6)) * held(6, 7, 9.5, 10.5, s)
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
      // (goalie/drink.ts has all of him; this is how far along he is)
      const d = drinkAt(s)
      p.tall = 0.8 * sm(1.2, 2.8, s)
      p.bodyTurn = sm(DRINK_S.turn, DRINK_S.turn + DRINK_S.take, s) * (1 - sm(DRINK_S.back, 12.1, s))
      p.lift = d.lift; p.hand = d.over; p.at = d.lift > 0 ? 'mouth' : d.over > 0 ? 'net' : 'none'; p.holds = d.holds ? 1 : 0
      p.headTurn = d.eyes; p.headPitch = -0.45 * d.back; p.shake = d.shake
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
  // (dealt like cards: all of them come round before any comes again, as far as the net allows)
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
