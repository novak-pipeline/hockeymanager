/**
 * When a defender can be beaten: the read behind a carrier's 1-on-1 move (docs/DEKE-SYSTEM-PROPOSAL.md; Max, 29 December: "for players trying
 * to deke defenseman they should try to deke when defender is exposed"). Pure geometry from the bodies on the ice, no Rng: the same for both clubs.
 */
import type { DekeKind, DekeOpen } from '@domain'
import type { Body } from './physics'

const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x))


/**
 * How far each fault opens him (0..1) and its limits. `jab`: his stick missed within `jabS` s. `flat`: under `flatV` ft/s against a man at
 * `flatCV` or more. `cross`: skating across the carrier's line at `crossV` .. `crossV2` ft/s more than he is. `turned`: his back to a man gaining `turnV` or more on him. `wrongSide`: he
 * stands outside of him, so the middle is open. `close`: inside `closeFt` with the carrier coming at `closeV` or more, no time to turn with him.
 * From `at` up he counts as exposed.
 */
export const EXPOSED = { at: 0.5, jab: 1, jabS: 0.5, flat: 0.8, flatV: 7, flatCV: 16, cross: 0.8, crossV: 6, crossV2: 14, turned: 0.6, turnV: 4, wrongSide: 0.45, wrongFt: 2.5, close: 0.5, closeFt: 6, closeV: 9 }

/**
 * The rule (off: any man in the lane is as good to try as another). `setOdds` / `openOdds`: what a set man takes off the odds and an open one gives back (on the logit of
 * dekeChance). `wish`: what an opening is worth to the carrier on top (x`dK` for a defenceman). `see0` + `seeK` x (vision, offensive sense): how often he notices. `wiseK`: a
 * defender who reads the game (positioning, defensive sense) is less open than he looks by this much; a carrier who reads it too sees that, the other falls for it.
 * `coverK`: a second man behind him. `minP`: the odds below which he does not try.
 * `evenK`: going round a man who has just reached and missed takes less of a pair of hands: the skill gap counts this much less at a full opening; `wishAll`: the
 * share of the wish everybody has, whatever his hands. Under `seenAt` he takes him for set. A set man: only hands from `setFrom` up, `setShare` of his possessions, at `setP` or better.
 * `soonS`: he waits with it until the man is this close in time (the gap beyond `reachFt` at the speed they close); before that he keeps skating.
 * `lostS`: a move he lost, with their puck within this long, catches his mates going the other way (CAUGHT), whoever is credited with the steal.
 * `bite`: a beaten man has his weight on the wrong foot: through the move he loses his way back by this much a second (before, he glided backwards beside the man
 * who had beaten him and was still in front of him in two wins of three).
 */
export const OPEN_DEKE = { on: true, setOdds: 0.8, openOdds: 2.5, evenK: 0.35, wish: 0.3, wishAll: 0.35, dK: 0.3, see0: 0.13, seeK: 0.7, wiseK: 0.4, coverK: 0.6, minP: 0.35, seenAt: 0.4, setP: 0.2, setShare: 0.22, setFrom: 0.62, reachFt: 5, soonS: 0.6, bite: 2.2, lostS: 1.5 }

export interface Opening {
  /** 0 set .. 1 wide open. */
  open: number
  why: DekeOpen | null
  /** The side he leaves (+1 / -1 in y); 0 when neither is better. */
  side: number
}

/** How open `o` is to a move by `c` at time `t`. */
export function openingOf(o: Body, c: Body, t: number): Opening {
  const E = EXPOSED
  const dx = c.x - o.x
  const dy = c.y - o.y
  const d = Math.max(Math.hypot(dx, dy), 0.1)
  const vc = Math.hypot(c.vx, c.vy)
  const closing = ((o.vx - c.vx) * dx + (o.vy - c.vy) * dy) / d
  const outside = c.y >= 0 ? 1 : -1
  const got: Array<[DekeOpen, number, number]> = []
  const since = t - (o.jabAt ?? -99)
  if (since >= 0 && since < E.jabS) got.push(['jab', E.jab * (1 - 0.5 * since / E.jabS), -(o.jabSide ?? 0)])
  if (vc > E.flatCV && closing > 8) got.push(['flat', E.flat * clamp(1.5 - Math.hypot(o.vx, o.vy) / E.flatV, 0, 1), outside])
  // (across the carrier's line, more than the carrier is moving that way himself)
  const across = o.vy - c.vy * 0.5
  if (Math.abs(across) > E.crossV) got.push(['crossing', E.cross * clamp((Math.abs(across) - E.crossV) / (E.crossV2 - E.crossV), 0, 1), across > 0 ? -1 : 1])
  const face = (o.hx * dx + o.hy * dy) / d
  if (face < 0 && closing > E.turnV) got.push(['turned', E.turned * clamp(-face * 1.6, 0, 1), o.hy > 0 ? -1 : 1])
  if ((o.y - c.y) * outside > E.wrongFt) got.push(['wrongSide', E.wrongSide, -outside])
  if (d < E.closeFt && closing > E.closeV) got.push(['close', E.close * clamp((closing - E.closeV) / 6 + 0.4, 0, 1), 0])
  let shut = 1
  let best: [DekeOpen, number, number] | null = null
  for (const g of got) {
    shut *= 1 - g[1]
    if (g[1] > 0 && (!best || g[1] > best[1])) best = g
  }
  return { open: 1 - shut, why: best ? best[0] : null, side: best ? best[2] : 0 }
}

/** Nobody of theirs behind him to clean it up: no other of `opps` goal-side of him within `ft`. */
export function aloneBehind(o: Body, opps: readonly Body[], a: number, ft = 22): boolean {
  return !opps.some((q) => q !== o && (q.x - o.x) * a > 2 && Math.hypot(q.x - o.x, q.y - o.y) < ft)
}

/** Seconds until they are in reach of each other at the speed the gap closes now (0 when they are already). */
export function reachIn(o: Body, c: Body): number {
  const dx = c.x - o.x
  const dy = c.y - o.y
  const d = Math.max(Math.hypot(dx, dy), 0.1)
  const closing = ((o.vx - c.vx) * dx + (o.vy - c.vy) * dy) / d
  return d <= OPEN_DEKE.reachFt ? 0 : closing <= 0.5 ? 99 : (d - OPEN_DEKE.reachFt) / closing
}

/**
 * Which move, and to which side, on a man in the way. An opening he has seen: the side the man left - his stick out, pull it inside; standing, round him with
 * speed; crossing, back behind him. No opening: what the space gives (`near`: in stick reach; `roomOut`: ice on the outside). `roll` is called only
 * when either fake would do.
 */
export function moveOnMan(c: Body, o: Body, op: Opening | null, near: boolean, roomOut: boolean, roll: () => number): { move: DekeKind; dir: number } {
  const out = c.y >= 0 ? 1 : -1
  const mine = c.y >= o.y ? 1 : -1
  if (op && op.why) {
    let dir = op.side || mine
    if (dir === out && !roomOut) dir = -out
    return { move: op.why === 'jab' ? 'toeDrag' : op.why === 'flat' && dir === out ? 'wide' : op.why === 'crossing' ? 'forehandBackhand' : 'shoulderFake', dir }
  }
  if (roomOut && Math.abs(o.y) < Math.abs(c.y)) return { move: 'wide', dir: out }
  return { move: near ? 'toeDrag' : roll() < 0.5 ? 'shoulderFake' : 'forehandBackhand', dir: mine }
}

/** Which move, and to which side, on the goalie: on a breakaway, and free for anyone alone against him (a penalty shot, a shootout). Across the net from where he is. */
export function moveOnGoalie(c: Pick<Body, 'y'>, roll: () => number): { move: DekeKind; dir: number } {
  return { move: roll() < 0.6 ? 'forehandBackhand' : 'shoulderFake', dir: c.y >= 0 ? -1 : 1 }
}
