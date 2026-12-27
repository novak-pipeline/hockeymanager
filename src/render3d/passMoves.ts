/**
 * Passes that read from the stands (docs/handoff/actions.md): the blade draws the puck back, sweeps it at the man he passes to and
 * points after it, his shoulders turning through. They happen some 600 times a game, and the clip they had moved the stick by a hand.
 *
 * Upper body and stick only: he passes in stride and his legs keep skating (strokeBody.ts gives them the push). Any direction:
 * a left shot passes forehand ahead of him and across to his right, and backhand out to his stick's side. Same frame as
 * shotMoves.ts: a left shot, feet, +x the stick's side, +z ahead, `u` seconds from the release. Pure; swingRig.ts poses it.
 */
import { hash01 } from './animCatalog'

export type PassMove = 'sweep' | 'snap' | 'backhand' | 'flick' | 'saucer' | 'drop' | 'touch'
type Key = {
  u: number
  /** The blade along the line of the pass, off the spot of the release, and its height over the ice (ft). */
  go: number; lift: number
  /** Shoulders turned back from the line (rad, + = winding up) and bent over. */
  turn: number; pitch: number
  /** The top hand's reach down the line, and its height off the shoulders (ft). */
  reach: number; hand: number
  /** The low hand down the shaft from the top one (ft). */
  gap: number
}
type Move = { keys: Key[]; inS: number; /** ...and lets go of him over this long: in a quarter of a second the butt of the stick was carried back a foot in four pictures */ outS: number }
const K = (u: number, go: number, lift: number, turn: number, pitch: number, reach: number, hand: number, gap: number): Key => ({ u, go, lift, turn, pitch, reach, hand, gap })

export const PASS_MOVES: Record<PassMove, Move> = {
  // the long one along the ice, all of the stick behind it
  sweep: { inS: 0.13, outS: 0.36, keys: [K(-0.36, -0.4, 0, 0.1, 0.72, 0, -1.2, 1.5), K(-0.15, -2.4, 0, 0.42, 0.9, -0.15, -1.3, 1.6), K(0, 0, 0, 0.12, 0.84, 0.1, -1.25, 1.6), K(0.11, 2.5, 0.2, -0.32, 0.74, 0.7, -1.0, 1.5), K(0.24, 3.0, 0.45, -0.46, 0.66, 0.9, -0.85, 1.45), K(0.42, 2.3, 0.3, -0.34, 0.66, 0.6, -0.95, 1.45), K(0.66, 0.9, 0, -0.08, 0.7, 0.1, -1.15, 1.45)] },
  // no time: a hard punch of the wrists that stops dead
  snap: { inS: 0.1, outS: 0.34, keys: [K(-0.25, -0.2, 0, 0.1, 0.72, 0, -1.2, 1.5), K(-0.09, -1.4, 0, 0.28, 0.9, -0.05, -1.3, 1.6), K(0, 0, 0, 0.05, 0.86, 0.1, -1.3, 1.65), K(0.07, 1.7, 0.05, -0.24, 0.82, 0.5, -1.15, 1.6), K(0.26, 1.9, 0.12, -0.26, 0.76, 0.5, -1.1, 1.55), K(0.52, 0.7, 0, -0.08, 0.72, 0.1, -1.15, 1.45)] },
  // off the back of the blade: the far shoulder comes round first, the stick swings out after it
  backhand: { inS: 0.13, outS: 0.39, keys: [K(-0.36, -0.4, 0, 0.1, 0.74, 0, -1.2, 1.4), K(-0.15, -2.2, 0, 0.62, 0.88, -0.2, -1.2, 1.45), K(0, 0, 0, 0.15, 0.86, 0.1, -1.15, 1.45), K(0.11, 2.1, 0.3, -0.3, 0.74, 0.55, -0.9, 1.4), K(0.26, 2.6, 0.8, -0.46, 0.62, 0.75, -0.7, 1.4), K(0.44, 1.9, 0.4, -0.3, 0.66, 0.5, -0.9, 1.4), K(0.68, 0.7, 0, -0.06, 0.7, 0.1, -1.15, 1.45)] },
  flick: { inS: 0.1, outS: 0.34, keys: [K(-0.25, -0.2, 0, 0.1, 0.74, 0, -1.2, 1.4), K(-0.09, -1.2, 0, 0.36, 0.86, -0.1, -1.2, 1.45), K(0, 0, 0, 0.05, 0.86, 0.1, -1.15, 1.45), K(0.08, 1.5, 0.15, -0.26, 0.78, 0.45, -1.0, 1.4), K(0.28, 1.7, 0.25, -0.28, 0.72, 0.45, -0.95, 1.4), K(0.54, 0.6, 0, -0.06, 0.7, 0.1, -1.15, 1.45)] },
  // under the puck and up: the hands lift, the blade finishes knee high and open
  saucer: { inS: 0.13, outS: 0.42, keys: [K(-0.36, -0.3, 0, 0.1, 0.74, 0, -1.2, 1.5), K(-0.14, -1.6, 0, 0.32, 0.98, -0.1, -1.4, 1.65), K(0, 0, 0, 0.1, 0.9, 0.15, -1.3, 1.65), K(0.1, 1.5, 0.8, -0.18, 0.72, 0.6, -0.75, 1.6), K(0.24, 1.9, 1.7, -0.34, 0.52, 0.8, -0.35, 1.5), K(0.42, 1.6, 1.0, -0.28, 0.56, 0.6, -0.6, 1.5), K(0.68, 0.7, 0, -0.06, 0.7, 0.1, -1.15, 1.45)] },
  // left for the man behind: the blade stops it, steps over and goes on
  drop: { inS: 0.1, outS: 0.36, keys: [K(-0.24, 0, 0, 0.05, 0.76, 0, -1.2, 1.5), K(-0.08, -0.5, 0, 0.2, 0.88, 0, -1.3, 1.55), K(0, 0, 0, 0, 0.88, 0.1, -1.3, 1.55), K(0.1, 0.4, 0.5, -0.2, 0.74, 0.2, -1.0, 1.5), K(0.3, -0.4, 0.3, -0.25, 0.7, 0.1, -1.05, 1.5), K(0.52, -0.3, 0, -0.05, 0.7, 0, -1.15, 1.45)] },
  // first time, off a pass that has just come to him: the blade only firms up and pushes
  touch: { inS: 0.13, outS: 0.31, keys: [K(-0.13, -0.3, 0, 0.1, 0.78, 0, -1.25, 1.55), K(-0.05, -0.6, 0, 0.14, 0.86, 0, -1.3, 1.6), K(0, 0, 0, 0, 0.86, 0.1, -1.3, 1.6), K(0.08, 1.3, 0.05, -0.16, 0.8, 0.4, -1.15, 1.6), K(0.24, 1.3, 0.05, -0.18, 0.76, 0.4, -1.15, 1.5), K(0.46, 0.4, 0, -0.04, 0.72, 0.1, -1.15, 1.45)] },
}
/** Where a carried puck leaves from when nothing says better, and how far from it he can be set (ft). */
export const PASS_SPOT = { x: 2.3, z: 2.9, room: 1.3 } as const
/** Out to his stick's side past this he uses the back of the blade (rad off straight ahead). */
export const BACKHAND_FROM = 0.25

export type PlannedPass = { t: number; x: number; z: number; tx: number; tz: number; kind: string; releaseS: number; dist: number; first: boolean; /** `t`, `x`, `z` are when and where the drawn puck leaves him. */ seen?: boolean }
/** Which pass it is, by where it goes, how much time he has and what sort of passer he is. `aim`: off straight ahead, + = the stick's side. */
export function passMoveFor(p: Pick<PlannedPass, 't' | 'kind' | 'releaseS' | 'dist' | 'first'>, id: string, aim: number): PassMove {
  const back = aim > BACKHAND_FROM
  if (p.kind === 'drop' && (p.dist < 14 || Math.abs(aim) > 1.9)) return 'drop'
  if (p.first) return 'touch'
  if (p.kind === 'saucer') return 'saucer'
  // some snap everything, some sweep everything; a long one is swept, a short one with no time is not
  const taste = hash01(`${id}#passer`) * 0.7 + hash01(`${id}#${p.t.toFixed(2)}#pass`) * 0.3
  const long = (p.dist - 28) / 40 + (p.releaseS - 0.19) * 3
  return taste + long > 0.42 ? (back ? 'backhand' : 'sweep') : back ? 'flick' : 'snap'
}
export const passSpan = (k: PassMove): [number, number] => [PASS_MOVES[k].keys[0]!.u, PASS_MOVES[k].keys.at(-1)!.u]

/** How quick his hands may be at `u` s from the release (0..1): from the start of the sweep to just after the puck is gone, eased in and out. */
export function passQuick(k: PassMove, u: number): number {
  const sweep = PASS_MOVES[k].keys[1]!.u
  return s01((u - sweep + 0.07) / 0.07) * (1 - s01((u - 0.05) / 0.13))
}
const s01 = (x: number): number => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v) }
/** Smooth through the keys (Catmull-Rom on uneven times), never past a held one. */
function sample(keys: readonly Key[], u: number): Key {
  let i = 0
  while (i < keys.length - 2 && keys[i + 1]!.u <= u) i++
  const a = keys[i]!, b = keys[i + 1]!, p = keys[i - 1] ?? a, n = keys[i + 2] ?? b
  const h = b.u - a.u, x = Math.max(0, Math.min(1, (u - a.u) / h)), x2 = x * x, x3 = x2 * x
  const out = { u } as Key
  for (const f of ['go', 'lift', 'turn', 'pitch', 'reach', 'hand', 'gap'] as const) {
    const da = p === a ? 0 : ((b[f] - p[f]) / (b.u - p.u)) * h, db = n === b ? 0 : ((n[f] - a[f]) / (n.u - a.u)) * h
    out[f] = (2 * x3 - 3 * x2 + 1) * a[f] + (x3 - 2 * x2 + x) * da + (-2 * x3 + 3 * x2) * b[f] + (x3 - x2) * db
  }
  out.lift = Math.max(0, out.lift)
  return out
}

export type PassPose = { w: number; trunk: number[]; look: number[]; hand: number[]; shaft: number[]; toe: number[]; gap: number; blade: { x: number; z: number; lift: number }; /** how far the blade is free of the puck (0..1): it goes out as far as his stick is long, where his shoulders are ahead of his skates (swingRig.ts) */ free?: number }
const REACH_FT = 4.4
/** How near and how far from the top hand the blade lies, along the ice (ft). */
const LIE_FT = [3.45, 3.75] as const
/** Shoulders, hands and stick for a blade at `at`, playing along the line `aim`. `s`: 1 the front of the blade, -1 the back; `mine`: how much of any missing room his hands make. */
export function uppers(aim: number, s: 1 | -1, yaw: number, roll: number, f: Pick<Key, 'pitch' | 'reach' | 'hand' | 'gap'>, at: { x: number; z: number }, mine: number, tilt: number): Omit<PassPose, 'w' | 'blade'> & { x: number; z: number } {
  const a = Math.max(-2.1, Math.min(2.1, aim)), dx = Math.sin(a), dz = Math.cos(a)
  let { x, z } = at
  const r = Math.hypot(x, z)
  if (r > REACH_FT) { x *= REACH_FT / r; z *= REACH_FT / r }
  // never back through his own skates
  if (z < 1.1) z += (1.1 - z) * (1 - s01((Math.abs(x) - 1.6) / 1.2)) // (less and less of it out to his side: with an edge at two feet the blade jumped there)
  const c = Math.cos(yaw * 0.7), q = Math.sin(yaw * 0.7), hx = s < 0 ? -0.15 : -0.35, hz = s < 0 ? 0.95 : 0.85
  const hand = [hx * c + hz * q + dx * f.reach, f.hand, Math.max(0.75, hz * c - hx * q + dz * f.reach * 0.8)]
  // (a stick is long: its blade is never nearer his top hand than it lies on the ice, so the draw back goes round him, not under him)
  let l = Math.hypot(x - hand[0]!, z - hand[2]!) || 1
  const far = Math.max(LIE_FT[0], Math.min(LIE_FT[1], l))
  if (far !== l) {
    // (at the release the blade is on the puck: his hands make room, not the blade)
    const ux = ((x - hand[0]!) / l) * (far - l), uz = ((z - hand[2]!) / l) * (far - l)
    x += ux * (1 - mine); z += uz * (1 - mine)
    hand[0] = hand[0]! - ux * mine; hand[2] = hand[2]! - uz * mine
    l = far
  }
  return {
    trunk: [yaw, f.pitch - 0.12, roll], // (a man behind him he does not look round for: he knows he is there)
    look: [Math.max(-1.25, Math.min(1.25, aim)) * (1 - 0.6 * s01((Math.abs(aim) - 1.9) / 0.6)), 0.12], hand,
    shaft: [((x - hand[0]!) / l) * 0.8, -0.6, ((z - hand[2]!) / l) * 0.8],
    // the face of the blade square to the line
    toe: [s * dz, tilt, -s * dx], gap: f.gap - 0.3, x, z,
  }
}
/** The passer at `u` s from the release: `aim` as above, `spot` where the puck leaves from, off him. */
export function passPose(k: PassMove, u: number, aim: number, spot: { x: number; z: number }): PassPose | null {
  const M = PASS_MOVES[k], [t0, t1] = passSpan(k)
  if (u <= t0 || u >= t1) return null
  const f = sample(M.keys, u)
  const back = aim > BACKHAND_FROM, s = back ? -1 : 1
  // (he turns to a man beside him; one behind him gets the puck off a blade that only goes as far round as his arms do)
  const a = Math.max(-2.1, Math.min(2.1, aim))
  const lead = Math.max(-0.75, Math.min(0.75, a * 0.5)) + (back ? 0.3 * (1 - s01((a - 1.2) / 1)) - 0.3 * s01((a - 1.6) / 0.6) : 0)
  const yaw = Math.max(-1.15, Math.min(1.15, lead + s * f.turn))
  const { x, z, ...p } = uppers(aim, s, yaw, s * f.turn * 0.18, f, { x: spot.x + Math.sin(a) * f.go, z: spot.z + Math.cos(a) * f.go }, 1 - Math.min(1, Math.abs(f.go) / 1.2), k === 'saucer' ? 0.35 : 0.65)
  return { ...p, w: s01((u - t0) / M.inS) * s01((t1 - u) / M.outS), blade: { x, z, lift: f.lift }, free: s01(u / 0.2) }
}

/**
 * Taking a pass: the blade goes out to meet the puck, square to it, and gives as it comes (`give` ft, over `soft` s), the shoulders
 * going with it. Hands differ: one man cradles it a long way back, another just stops it.
 */
export const TAKE = { seeS: 0.44, inS: 0.24, out: 0.9, holdS: 0.5, outS: 0.26 } as const
export type TakeHands = { give: number; soft: number; dip: number }
export const takeHands = (id: string): TakeHands => { const k = hash01(`${id}#hands`); return { give: 0.45 + 0.5 * k, soft: 0.09 + 0.05 * k, dip: 0.06 + 0.1 * hash01(`${id}#dip`) } }
/** How far the blade is out along the line to the puck: reaching for it before (`eta` s to go), giving with it after (`since` s). */
export function takeGo(eta: number, since: number | null, h: TakeHands): number {
  if (since === null) return TAKE.out * s01((TAKE.seeS - eta) / 0.3)
  const back = -h.give
  return since < h.soft ? TAKE.out + (back - TAKE.out) * s01(since / h.soft) : back * (1 - s01((since - h.soft) / (TAKE.holdS - h.soft)))
}
/** The receiver: `aim` to the puck off straight ahead (+ = the stick's side), `own` where his blade is without this, `go` from takeGo. */
export function takePose(aim: number, own: { x: number; z: number }, go: number, w: number, h: TakeHands, back = aim > BACKHAND_FROM): PassPose {
  const s = back ? -1 : 1, a = Math.max(-2.1, Math.min(2.1, aim)), give = Math.max(0, -go) / h.give
  // (one from behind him he only turns his blade to: reaching for it would put the stick through his legs)
  go *= 1 - 0.75 * s01((Math.abs(aim) - 1.3) / 0.9)
  const yaw = Math.max(-1, Math.min(1, a * 0.42 + (back ? 0.3 * (1 - s01((a - 1.2) / 1)) : -0.1) + s * 0.24 * give))
  const { x, z, ...p } = uppers(aim, s, yaw, 0, { pitch: 0.8 + h.dip * (1 + give), reach: go * 0.35, hand: -1.2 - 0.12 * give, gap: 1.6 }, { x: own.x + Math.sin(a) * go, z: own.z + Math.cos(a) * go }, 0.5, 0.65)
  p.look[1] = 0.3 // (his eyes on it all the way in)
  return { ...p, w, blade: { x, z, lift: 0 } }
}

/** Shielding the puck: from how near a man on him (ft), and how low he gets, how far he turns his back and leans on him, by the man. */
export const SHIELD = { nearFt: 5.2, farFt: 7.5, inS: 0.3, outS: 0.35 } as const
/** The carrier with a man at `foe` rad off straight ahead (+ = the stick's side): low over the puck, his back to him and his weight on him. `own` where his blade is. */
export function shieldPose(foe: number, own: { x: number; z: number }, w: number, id: string): PassPose {
  const taste = hash01(`${id}#shield`), side = Math.sin(foe), aim = Math.atan2(own.x, own.z)
  const yaw = Math.max(-0.7, Math.min(0.7, aim * 0.2 - side * (0.4 + 0.25 * taste)))
  const { x: _x, z: _z, ...p } = uppers(aim, 1, yaw, -side * (0.12 + 0.12 * taste), { pitch: 1.05 + 0.2 * taste, reach: 0.35, hand: -1.15, gap: 1.75 }, own, 0, 0.65)
  // (his eyes go back to the man now and then more than to the puck)
  return { ...p, look: [Math.max(-1, Math.min(1, foe * 0.4)), 0.25], w, blade: { x: own.x, z: own.z, lift: 0 } }
}

/**
 * A pass leaves a man who has come round to it: his skates no further off its line than `max` (rad: [a long one, a short one]) by its length (`ft`: from
 * the short one, below which he may leave it behind him, to the long one), from `leadS` before it (`firstS` for one he sends on first time) to `afterS`
 * after. Max, 25 Dec: "if you're oriented this way this is the direction the puck is going to go". Half of them left hips more than 80 degrees off the
 * line; only his shoulders had turned.
 */
export const PASS_FACE = { on: true, max: [(62 * Math.PI) / 180, (85 * Math.PI) / 180] as [number, number], ft: [13, 28] as [number, number], leadS: 1, firstS: 0.5, afterS: 0.12 }
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
/** Which way (rad) he must turn for the pass he is about to make, or null: `is` the way he stands, `want` the way he would turn to without it. */
export function passFacing(passes: readonly PlannedPass[], now: number, is: number, want: number): number | null {
  for (const q of passes) {
    if (q.t < now - PASS_FACE.afterS) continue
    if (q.t > now + PASS_FACE.leadS) return null
    const [near, far] = PASS_FACE.ft
    if (q.dist < near || q.kind === 'drop' || (q.first && q.t > now + PASS_FACE.firstS)) continue
    const most = PASS_FACE.max[1] + (PASS_FACE.max[0] - PASS_FACE.max[1]) * Math.min(1, (q.dist - near) / (far - near))
    const line = Math.atan2(q.tx - q.x, q.tz - q.z), a = wrap(is - line), b = wrap(want - line)
    // (round the way he is nearer to: by the way he was about to face he went back the long way, through his own back)
    if (Math.abs(a) > most) return line + Math.sign(a) * most
    return Math.abs(b) > most ? line + Math.sign(b) * most : null
  }
  return null
}
