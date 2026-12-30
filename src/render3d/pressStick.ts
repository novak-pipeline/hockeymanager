/**
 * A defender near the man with the puck plays it with his stick: the blade goes toward the puck and stays on it, across his body too.
 *
 * Measured as drawn (2026-12-28, seeds 602 605 607, 191 s with a defender within 10 ft of the carrier): half the time there was no stick
 * near the puck and no body on the man, and in three quarters of that the puck was right in front of him. His blade lay on his forehand
 * side whatever the puck did (skaterHabits.ts bladeAim). In NHL footage, by eye, the same was so in about one picture in seven.
 *
 * Drawn only. The blade stops short of the puck: nothing here wins it, the engine's stick tries do (PokeCheckEvent).
 * Pure (no THREE): unit-tested in pressStick.test.ts.
 */
import { followStep, type Spring } from './springs'

export const PRESS = {
  /** The carrier this near and he starts / this far and he stops (ft); backing up in front of him he starts sooner. */
  ft: [10, 12],
  backFt: [15, 18],
  /** The puck this far round from his nose and he starts / stops (rad): behind him he has to turn first. */
  rad: [1.8, 2.2],
  /** How the stick comes to it and goes back (half-life s, most force per s²): about 0.3 s, never a snap. */
  hl: 0.12,
  push: 45,
  /** His body gets down to it slower than the stick goes: at the stick's pace, on top of a hard start, it was a lurch. */
  bodyHl: 0.3,
  bodyPush: 9,
  /** Up again he comes with the stick: still down with it home in front of him, it stood through his own raised thigh. */
  upHl: 0.14,
  upPush: 16,
  /** How the blade follows a puck that is being handled (half-life s, most ft/s²). */
  followHl: 0.06,
  followPush: 400,
  /** The blade stops this short of the puck (ft). */
  shortFt: 0.7,
  /** He digs after a man further off than the first, in full from the second (ft): on him he rides with him. */
  chaseFt: [3, 4.5],
} as const

/**
 * The jab: now and then he lets go with the low hand and pokes at the puck, one hand, and has both on it again. It stops short of the puck
 * like the rest: only the engine's poke takes one away.
 */
export const JAB = {
  /** The puck this far from him (ft) and no further round than this (rad). */
  ft: [3.8, 10.5],
  rad: 1.2,
  /** After this long on the puck the first one (s), and this long from one to the next. */
  firstS: [0.3, 0.8],
  everyS: [1.1, 2.1],
  /** Out for this long (s), and how it goes out and comes back (half-life s, most force per s²). */
  outS: 0.34,
  hl: 0.075,
  push: 140,
} as const

/**
 * Where both hands on it do not reach (the puck across him, or the man's own body in front of it) one hand does: there he pokes round him,
 * sooner and more often, and goes in after his stick with chest and front knee. Measured (2026-12-29, six games, the first half second after
 * the puck changes men left out): that was half of the time he was seen doing nothing.
 */
export const POKE_IN = {
  /** The puck no further round than this (rad), from this near (ft). */
  rad: 1.9,
  ft: 3,
  /** Across him from here on it is out of reach for two hands (rad, his backhand side). */
  across: -0.5,
  /** How long it takes to the first one there, and from one to the next, against JAB. */
  soon: 0.8,
  /**
   * One poke is three moves: the stick comes in (this long, down to this much of the reach: any less and the glove leaves its place outside his hip, the forearm into his chest), shoots out, and comes back in. From a stick
   * already stretched out nothing was left to see of it: the blade came back 1 ft where the old poke's came back 7 (Max, 2026-12-29).
   */
  drawS: 0.24,
  draw: 0.9,
  outS: 0.3,
  backS: 0.28,
  back: 0.9,
  /** In and back he has the blade round on his own forehand side (rad from the puck, no further round than the second; half-life s, most rad/s²): straight in, his two hands had it 4 ft out already. */
  wide: [1.1, 1.45],
  wideHl: 0.07,
  widePush: 110,
  /** How the reach goes out in it (half-life s, most force per s²): there in about 0.2 s. */
  outHl: 0.06,
  outPush: 170,
  /** Between two of them (s); every third is followed at once by another, after the second number. */
  everyS: [0.35, 1.3],
  againS: 0.08,
  /** Round a poke of the engine's own the reach lets the stick go, so all of that poke is seen (s before its touch, and after); his body goes in with it from the third to the fourth. */
  engineS: [0.5, 0.55, 0.22, 0.12],
  /** His body goes in behind it, the lunge that is seen from up there: asks of the motion core (rad and ft), slower than the stick (half-life s, most force per s²). */
  body: { lean: 0.14, drop: 0.4, ahead: 0.6, width: 0.45, kick: 0.9 },
  hl: 0.13,
  push: 22,
} as const

export interface PressState { on: boolean; w: Spring; x: Spring; z: Spring; chase: number; jab: Spring; wait: number; out: number; n: number; past: number; near: Spring; body: Spring; lunge: Spring; hold: number; at: number; wide: Spring }
export const newPress = (): PressState => ({ on: false, w: [0, 0], x: [0, 0], z: [0, 0], chase: 0, jab: [0, 0], wait: 0, out: 0, n: 0, past: 0, near: [0, 0], body: [0, 0], lunge: [0, 0], hold: 1, at: -1, wide: [0, 0] })

export interface PressInput {
  /** He may: play is live, the other side has the puck, nothing else has his body. */
  can: boolean
  /** To the man with the puck (ft), and the puck in his own frame (ft; + = his forehand side, and ahead). */
  manFt: number
  x: number
  z: number
  /** The man with the puck himself, in the same frame (left out: nobody in the way). */
  manX?: number
  manZ?: number
  /** 0..1 skating backward. */
  backward: number
  /** A poke of the engine's own is on: the stick is its, he stays low, and his chest opens (turned to the puck it held the stick out after the poke). */
  engine?: boolean
}

/**
 * Where the stick goes when the man himself is between it and the puck: past him on the side the puck is, `CLEAR` ft off his middle, never through
 * him or round behind him. Gives the puck's spot turned about the defender, and whether he was in the way. `side`: the side it went last.
 */
export const CLEAR = 1.9
export function pastHim(x: number, z: number, manX: number, manZ: number, side: number): { x: number; z: number; side: number } {
  const d = Math.hypot(x, z), man = Math.hypot(manX, manZ)
  const off = Math.atan2(Math.sin(Math.atan2(x, z) - Math.atan2(manX, manZ)), Math.cos(Math.atan2(x, z) - Math.atan2(manX, manZ)))
  if (man < 0.5 || d < man * 0.8) return { x, z, side: 0 }
  // (the nearer he is the wider he is seen; the side only changes when the puck is well over on the other one)
  const need = Math.asin(Math.min(1, CLEAR / man))
  if (Math.abs(off) >= need) return { x, z, side: 0 }
  const way = side !== 0 && side * off > -0.15 ? side : off < 0 ? -1 : 1
  const to = Math.atan2(manX, manZ) + way * need, far = Math.min(d, man + 1.8)
  return { x: Math.sin(to) * far, z: Math.cos(to) * far, side: way }
}

export function stepPress(s: PressState, i: PressInput, dt: number): PressState {
  const k = s.on ? 1 : 0
  const far = PRESS.ft[k]! + (PRESS.backFt[k]! - PRESS.ft[k]!) * Math.min(1, Math.max(0, (i.backward - 0.5) / 0.3))
  s.on = i.can && i.manFt < far && Math.abs(Math.atan2(i.x, i.z)) < PRESS.rad[k]!
  const at = i.manX === undefined ? { x: i.x, z: i.z, side: 0 } : pastHim(i.x, i.z, i.manX, i.manZ!, s.past)
  s.past = at.side
  const d = Math.hypot(at.x, at.z)
  const short = d > 1e-3 ? Math.max(0, 1 - PRESS.shortFt / d) : 0
  let x = at.x * short, z = at.z * short
  const shoots = s.at >= POKE_IN.drawS && s.at < POKE_IN.drawS + POKE_IN.outS && !i.engine
  followStep(s.wide, s.at >= 0 && !shoots && !i.engine ? 1 : 0, POKE_IN.wideHl, dt, POKE_IN.widePush)
  if (s.wide[0] > 0.001) {
    const to = Math.atan2(x, z), a = to + Math.max(0, Math.min(POKE_IN.wide[0], POKE_IN.wide[1] - to)) * s.wide[0], r = Math.hypot(x, z)
    x = Math.sin(a) * r; z = Math.cos(a) * r
  }
  // (still on his way to him he bends the way he skates; the chest comes round as he gets there)
  const n = Math.min(1, Math.max(0, (PRESS_BODY.nearFt[1] - i.manFt) / (PRESS_BODY.nearFt[1] - PRESS_BODY.nearFt[0])))
  if (dt <= 0) { s.w = [s.on ? 1 : 0, 0]; s.x = [x, 0]; s.z = [z, 0]; s.near = [n, 0]; s.body = [s.on ? 1 : 0, 0]; s.wide = [0, 0]; return s }
  followStep(s.body, s.on ? 1 : 0, s.on ? PRESS.bodyHl : PRESS.upHl, dt, s.on ? PRESS.bodyPush : PRESS.upPush)
  followStep(s.near, i.engine ? 0 : n, 0.15, dt, 30)
  // (coming to it from nothing the blade starts on the puck: only how much he does it eases)
  if (s.on && s.w[0] < 0.02) { s.x = [x, 0]; s.z = [z, 0] }
  else if (s.on) { followStep(s.x, x, PRESS.followHl, dt, PRESS.followPush); followStep(s.z, z, PRESS.followHl, dt, PRESS.followPush) }
  followStep(s.w, s.on && !i.engine ? s.hold : 0, shoots ? POKE_IN.outHl : PRESS.hl, dt, shoots ? POKE_IN.outPush : PRESS.push)
  return s
}

/** One step of the jab, after stepPress. `can`: his hands are his own (no clip on them); `own` 0..1 is the man himself. */
export function stepJab(s: PressState, i: { can: boolean; own: number; lunge?: boolean; engine?: boolean; strike?: boolean }, dt: number): number {
  const pick = (r: readonly [number, number]): number => r[0] + (r[1] - r[0]) * ((i.own * 7.13 + s.n * 0.618) % 1)
  if (dt <= 0 || !s.on) { s.wait = pick(JAB.firstS); s.out = 0 }
  if (dt <= 0) { s.jab = [0, 0]; s.lunge = [0, 0]; s.hold = 1; s.at = -1; return 0 }
  const d = Math.hypot(s.x[0], s.z[0]) + PRESS.shortFt
  const to = Math.atan2(s.x[0], s.z[0]), hard = !!i.lunge && (s.past !== 0 || to < POKE_IN.across)
  const may = s.on && i.can && s.w[0] > 0.6 && d > (hard ? POKE_IN.ft : JAB.ft[0]) && d < JAB.ft[1] && Math.abs(to) < (hard ? POKE_IN.rad : JAB.rad)
  if (i.lunge) return stepPoke(s, i, d > (hard ? POKE_IN.ft : JAB.ft[0]) && d < JAB.ft[1] && Math.abs(to) < (hard ? POKE_IN.rad : JAB.rad), hard, dt)
  if (s.on) s.wait -= hard ? dt / POKE_IN.soon : dt
  s.out = may ? s.out - dt : 0
  if (may && s.wait <= 0) { s.out = JAB.outS; s.n++; s.wait = pick(JAB.everyS) }
  followStep(s.jab, s.out > 0 ? 1 : 0, JAB.hl, dt, JAB.push)
  return Math.min(1, Math.max(0, s.jab[0]))
}

/** The poke in its three moves (POKE_IN), body in behind it. `reach`: the puck is somewhere he can poke at. */
function stepPoke(s: PressState, i: { can: boolean; own: number; engine?: boolean; strike?: boolean }, reach: boolean, hard: boolean, dt: number): number {
  const P = POKE_IN, may = s.on && i.can && reach && !i.engine
  if (i.engine) s.at = -1
  if (s.at < 0) {
    if (s.on) s.wait -= hard ? dt / P.soon : dt
    if (i.engine) s.wait = Math.max(s.wait, P.everyS[0])
    if (may && s.wait <= 0 && s.w[0] > 0.6) s.at = 0
  } else {
    s.at += dt
    if (!s.on || !i.can || (!may && s.at < P.drawS + P.outS) || s.at > P.drawS + P.outS + P.backS) {
      s.at = -1; s.n++
      s.wait = s.n % 3 === 1 && may ? P.againS : P.everyS[0] + (P.everyS[1] - P.everyS[0]) * ((i.own * 7.13 + s.n * 0.618) % 1)
    }
  }
  const out = s.at >= P.drawS && s.at < P.drawS + P.outS
  s.hold = s.at < 0 || out ? 1 : s.at < P.drawS ? P.draw : P.back
  followStep(s.jab, out ? 1 : 0, JAB.hl, dt, JAB.push)
  followStep(s.lunge, s.on && (i.strike || (s.at > 0.4 * P.drawS && s.at < P.drawS + P.outS)) ? 1 : 0, P.hl, dt, P.push)
  return Math.min(1, Math.max(0, s.jab[0]))
}

/** How hard he goes after him (0..1): facing the way he skates, the man not beside him yet. */
export function pressChase(s: PressState, i: { manFt: number; backward: number }): number {
  const k = Math.min(1, Math.max(0, (i.manFt - PRESS.chaseFt[0]) / (PRESS.chaseFt[1] - PRESS.chaseFt[0])))
  return Math.min(1, Math.max(0, s.w[0])) * k * (3 - 2 * k) * k * (1 - Math.min(1, i.backward * 2))
}

/**
 * How his body goes with the stick: chest, hips and weight round toward the puck, counted from `mid` (rad) to his forehand. For a puck
 * straight ahead or across him the low shoulder has to come forward: with both hands on it the low arm was a foot too short otherwise.
 * No more than this: at 1.3 rad he chased with his back to his man (looked at, 2026-12-28).
 */
const PRESS_BODY = { turn: 0.9, hips: 0.5, side: 0.2, mid: 0.8, lean: 0.45, drop: 0.3, far: 0.3, nearFt: [6, 9.5] } as const

/** What it asks of his body (motion core, his own frame): the chest round to the puck, so the low arm goes with the stick, and down over it. */
export function pressBody(to: { x: number; z: number }, near = 1): { turn: number; lean: number; drop: number; hips: number; side: number } {
  const k = Math.max(-1, Math.min(1, (Math.atan2(to.x, to.z) - PRESS_BODY.mid) / 0.8)) * (PRESS_BODY.far + (1 - PRESS_BODY.far) * Math.min(1, Math.max(0, near)))
  return { turn: PRESS_BODY.turn * k, hips: PRESS_BODY.hips * k, side: PRESS_BODY.side * k, lean: PRESS_BODY.lean, drop: PRESS_BODY.drop }
}

/**
 * A defender on slow feet a stick's length from the man with the puck turns to it. Measured as drawn (2026-12-29, one hour of play from six
 * games): 26 times a game the nearest man did nothing for over a second, and in 14 of them he stood with his side or his back to the puck,
 * where neither stick nor chest can do anything. The place he stands is the engine's; only the way he looks is turned, on the spot.
 */
export const TURN_IN = {
  /** The carrier this near / this far, and he himself this slow / this fast (ft, ft/s): starts / stops. */
  ft: [8, 10],
  slow: [8, 10.5],
  /** The puck further round than this from the way the engine has him / nearer than this (rad): starts / stops. */
  rad: [1.2, 0.9],
  /** He leaves the puck this far off his nose (rad): his stick has the rest. */
  leave: 0.45,
  /** With the puck further round than the first (rad), and the engine turning him more than the second (rad) in the third (s) from now: he goes round its way. */
  way: [1.7, 0.4, 0.6],
  /** How the turn comes and goes (half-life s, most rad/s²): about half a second, no snap. */
  hl: 0.14,
  push: 45,
} as const

export interface TurnIn { on: boolean; side: number; a: Spring }
export const newTurnIn = (): TurnIn => ({ on: false, side: 1, a: [0, 0] })

/** The turn to add to the engine's facing (rad). `off`: from that facing to the puck; `later`: how far the engine turns him from it in `way[2]`. The side he turns by is kept: with the puck behind him he does not swing back and forth. */
export function stepTurnIn(st: TurnIn, i: { can: boolean; manFt: number; speedFt: number; off: number; later: () => number }, dt: number): number {
  const k = st.on ? 1 : 0, off = Math.abs(i.off)
  const on = i.can && i.manFt < TURN_IN.ft[k]! && i.speedFt < TURN_IN.slow[k]! && off > TURN_IN.rad[k]!
  if (on && !st.on && Math.abs(st.a[0]) < 0.2) {
    const l = off > TURN_IN.way[0] ? i.later() : 0
    st.side = Math.sign(Math.abs(l) > TURN_IN.way[1] ? l : i.off) || 1
  }
  st.on = on
  // (past his back it is the long way round for the side he is on)
  const round = Math.sign(i.off) === st.side ? off : off > 2.2 ? 2 * Math.PI - off : 0
  if (on && round === 0) st.side = -st.side
  const goal = on ? st.side * Math.max(0, Math.min(Math.PI, round || off) - TURN_IN.leave) : 0
  if (dt > 0) followStep(st.a, goal, TURN_IN.hl, dt, TURN_IN.push)
  else { st.on = false; st.a = [0, 0] }
  return st.a[0]
}
