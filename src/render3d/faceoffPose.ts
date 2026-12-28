/**
 * How the ten men and the linesman are drawn through a faceoff, on the sim's own times: from the set (the engine's
 * `setPlayT`) to the drop and the half second after it. The clips (faceoff_crouch, faceoff_wing) keep the legs; the
 * trunk, the blade and the low hand are posed here in code, over the baked two-handed hold (its arms, its palms):
 *
 *   centres   square to each other over the dot, down low, the low hand slid down the shaft, the blade on the ice on
 *             their own side of the dot. On the drop both go for it: a CLASH over the dot, then the winner sweeps it
 *             back the way the sim's puck goes while the other man's blade is carried past; on a tie-up the sticks
 *             stay locked and they lean on each other until one gets free.
 *   wings     beside their man on the edge of the circle, each on his own side, both turned to the DOT and a little to
 *             each other (wingSet): knees bent, the blade down in front of him in his own lane, his weight going from
 *             skate to skate, one of the two leaning on the other. (The sim squares them up ice, face to face: Max,
 *             2026-12-24, against EA's picture and real draws.) They come out of it a beat after the drop, each his own.
 *   linesman  bends over the dot with the puck in his hand, lets it go flat between the blades, straightens up and
 *             backs off.
 *
 * (Owner, 2026-12-15: "the players clip into each other and don't align / square up properly". The clips were keyed
 * with the chest turned 44 deg off and the blade out to the side, and were played with their own arms.)
 *
 * Pure apart from `crouchRig` (bones): unit-tested in faceoffPose.test.ts. World feet: x along the rink, z across.
 */
import * as THREE from 'three'
import type { AthleteRig } from './athlete'
import { hash01 } from './animCatalog'
import { braceRig } from './netFront'

export interface FaceoffCue {
  /** The drop / when the set began (playback s). */
  t: number
  set: number
  x: number
  z: number
  winner: string
  loser?: string | undefined
  tieUp: boolean
  /** Where the sim's puck goes off the draw (unit, world), when known. */
  dir?: { x: number; z: number } | undefined
}

export type FaceoffRole = 'centre' | 'wing' | 'back'

export const FACEOFF_POSE = {
  /** Getting down into it / the least time of it seen before the drop (s). */
  inS: 0.55,
  /** ...and as long as this when the draw is not yet on him: dropping into it in half a second jerked his head. */
  easyS: 0.85,
  minSetS: 0.7,
  /** Trunk lean (rad from vertical), the hips lower and the skates wider than the clip's (ft), the chest turned to the bottom hand (rad). */
  lean: { centre: 1.12, wing: 0.72, back: 0.62 },
  drop: { centre: 0.12, wing: 0, back: 0 },
  widen: { centre: 0.08, wing: 0, back: 0 },
  /** A centre's weight forward over his toes (ft). */
  fwd: { centre: -0.1, wing: 0, back: 0 },
  twist: { centre: 0.4, wing: 0.1, back: 0.1 },
  /** How far down the shaft the low hand goes past its skating grip (ft). */
  lowHand: { centre: 0.4, wing: 0.1, back: 0 },
  /** A centre stands this much further from the dot than the sim has him (ft): room for a whole stick between his hip and the dot. */
  back: 1.1,
  /** A centre's top hand: back by his hip on that side (ft out, ft up). */
  seat: { out: 1.2, up: 2.3 },
  /** The blade on his own side of the dot's middle before the drop (ft), and where a wing's lies (ahead of him / to his blade side). */
  bladeBack: 0.42,
  /** ...and this far to his blade side, so two blades lie side by side across it. */
  bladeSide: 0.3,
  wing: { ahead: 2.9, side: 0.75 },
  /** After the drop (s): the blades meet, the winner's pull ends, a tie-up breaks, the pose is gone. */
  clashS: 0.05,
  sweepS: 0.22,
  tieS: 0.5,
  outS: 0.32,
  /** The winner's pull: back toward him and round to his blade side (ft; straight back, his top hand would have to go behind him). */
  pull: { back: 1.45, side: 1.9 },
  /** The other men react between these two after the drop (s). */
  react: [0.06, 0.2] as const,
} as const

const sm = (a: number, b: number, x: number): number => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return u * u * (3 - 2 * u)
}

/** When he starts to come out of the set (s after the drop). */
export function leaveAt(c: FaceoffCue, role: FaceoffRole, id: string): number {
  const P = FACEOFF_POSE
  if (role === 'centre') return c.tieUp ? P.tieS : P.clashS + (id === c.winner ? P.sweepS : P.sweepS * 0.5)
  return P.react[0] + (P.react[1] - P.react[0]) * hash01(`${id}@${c.t.toFixed(2)}#react`)
}

/**
 * The two wings on one side of a draw, as real ones stand: shoulder to shoulder, looking at the dot. The sim's spots
 * are 3.6 ft either side of the dot's line; at an open dot they are drawn closer in to it, at an end dot a touch
 * further back so that both skates are behind the hash mark (NHL rule 76).
 */
export const WING_SET = {
  /** Turned from the dot toward the man beside him, least and most (rad). */
  toHim: [0.1, 0.3] as const,
  /** His hips off the dot's line (ft): at a centre or neutral dot, at an end dot (hash marks 2.96 ft off it); and up to this much more, each his own. */
  openFt: 2.45,
  endFt: 4.52,
  ownFt: 0.35,
  insideFt: 0.45,
  insideTurn: -0.8,
  /** Hips lower, skates wider, trunk lean more or less, each his own (least, spread). */
  drop: [0.1, 0.16] as const,
  widen: [0.04, 0.12] as const,
  lean: 0.12,
  /** The one who leans on his man, and how far everybody's weight goes from side to side (rad). */
  onHim: 0.15,
  sway: 0.035,
  /** His blade stays this far on his own side of the line between them (ft). */
  laneFt: 2.2,
  /** Turned and moved back to the sim's own as he skates off (s). */
  offS: 0.7,
} as const

export interface WingSet { yaw: number; dx: number; drop: number; widen: number; lean: number; roll: number; head: number }

/** One wing at (x, z): the way he faces (atan2(x, z)), how far he is drawn off the sim's spot down the rink, and his own way of standing (`right` = a right shot). */
export function wingSet(c: FaceoffCue, id: string, x: number, z: number, now: number, right = false): WingSet {
  const W = WING_SET
  const h = (k: string): number => hash01(`${id}@${c.t.toFixed(2)}#${k}`)
  const own = x >= c.x ? 1 : -1
  // (looking at the dot, the man beside him is to his left when this is positive: +x is a man's left at yaw 0)
  const him = Math.sign(-own * (c.z - z)) || 1
  // (his blade is on the side of the man beside him: a little more room, and opened up the other way, or the two
  // blades lie across each other: his arms cannot bring it nearer than 2.5 ft to that side)
  const inside = him > 0 !== right
  const dx = own * ((Math.abs(c.x) > 30 ? W.endFt : W.openFt) + W.ownFt * h('spot') + (inside ? W.insideFt : 0) - Math.abs(x - c.x))
  const toDot = Math.atan2(c.x - x - dx, c.z - z)
  const turn = him * (W.toHim[0] + (W.toHim[1] - W.toHim[0]) * h('turn')) * (inside ? W.insideTurn : 1)
  // the same coin for both men of a pair, read from each side: only one of them leans on the other
  const coin = hash01(`${c.t.toFixed(2)}#${Math.sign(z - c.z)}lean`)
  const leans = coin < 0.35 ? own > 0 : coin < 0.7 ? own < 0 : false
  return {
    yaw: toDot + turn,
    dx,
    drop: W.drop[0] + W.drop[1] * h('drop'),
    // (on the hash marks the skates have to stay behind them)
    widen: W.widen[0] + W.widen[1] * h('wide') - (Math.abs(c.x) > 30 ? 0.55 : 0),
    lean: W.lean * (2 * h('bend') - 1),
    // (+ = to his left)
    roll: him * (leans ? W.onHim : 0) + W.sway * Math.sin(now * (1.1 + 0.7 * h('pace')) + 6.28 * h('sway')),
    head: -turn,
  }
}

/** How far a wing is drawn turned and moved off the sim's own (0..1): in with his stance, out as he skates off. */
export function wingHold(c: FaceoffCue, id: string, now: number): number {
  const leave = c.t + leaveAt(c, 'wing', id)
  return now < c.t ? stanceAt(c, 'wing', id, now) : 1 - sm(leave, leave + WING_SET.offS, now)
}

/**
 * Where the play has a wing (`lineAt`), as his set counts it: from the moment he leaves the set, the place he left it from.
 * (Counted on from the line it held him on his spot while the play went on, and threw him over to the other side of
 * the dot as he crossed its line: seed 607 p33, 24 ft/s against the engine's 10.)
 */
export function wingFrom<P>(c: FaceoffCue, id: string, now: number, lineAt: (t: number) => P): P {
  return lineAt(Math.min(now, c.t + leaveAt(c, 'wing', id)))
}

/** `on` false = down in inS whatever time there is, and the clips' old fades (harness ?gentle=0). */
export const EASY_SET = { on: true }

/** How much of the faceoff stance he is in at `now` (0..1). */
export function stanceAt(c: FaceoffCue, role: FaceoffRole, id: string, now: number): number {
  const P = FACEOFF_POSE
  // (nobody goes down in step with the man beside him; a long hold does not start earlier than it has to)
  const start = Math.min(c.set, c.t - P.minSetS) + (role === 'centre' ? 0 : 0.2 * hash01(`${id}@${c.t.toFixed(2)}#down`))
  const leave = c.t + leaveAt(c, role, id)
  const down = EASY_SET.on ? Math.max(P.inS, Math.min(P.easyS, c.t - 0.1 - start)) : P.inS
  return sm(start, start + down, now) * (1 - sm(leave, leave + P.outS, now))
}

/** The last time anything here still poses anybody (s after the drop). */
export const FACEOFF_POSE_END = 2

/**
 * Where a centre's blade goes (world ft) at `now`: on his own side of the dot until the drop, into the other man's
 * over the dot as it lands, then the winner's back with the puck and the loser's dragged on past. `own` = which side
 * of the dot he stands on (the sign of his x off it).
 */
export function centreBlade(c: FaceoffCue, id: string, own: 1 | -1, now: number, right = false): { x: number; z: number } {
  const P = FACEOFF_POSE
  const u = now - c.t
  let bx = own * P.bladeBack
  // (facing the dot his left is toward +z from the +x side: atan2(-own, 0) turned a quarter)
  let bz = own * P.bladeSide * (right ? -1 : 1)
  if (u > 0) {
    const meet = sm(0, P.clashS, u)
    // the blades bite into each other over the dot
    bx += (own * 0.06 - bx) * meet
    bz *= 1 - meet
    const from = c.tieUp ? P.tieS * 0.75 : P.clashS
    if (c.tieUp) {
      const k = meet * (1 - sm(from, from + 0.15, u))
      bx += Math.sin(u * 34) * 0.1 * k
      bz += Math.sin(u * 23 + 1) * 0.16 * k
    }
    const pull = sm(from, from + P.sweepS, u)
    if (id === c.winner) {
      // back with the puck when it goes back, through the other man with it when it is pushed ahead
      const back = c.dir ? Math.max(-0.4, c.dir.x * own) : 1
      bx += own * back * P.pull.back * pull
      bz += own * P.pull.side * (right ? -1 : 1) * Math.abs(back) * pull
    } else {
      bx -= own * 0.35 * pull
      bz += (c.dir?.z ?? 0.4) * 0.5 * pull
    }
  }
  return { x: c.x + bx, z: c.z + bz }
}

/**
 * After the drop nobody is drawn inside another man: two of the ten closer than `gapFt` are drawn that far apart
 * (each moved at most `maxFt`), until `offS`; the two centres, bent into each other over the dot, want `centreFt`
 * until they straighten up.
 */
export const FACEOFF_ROOM = { gapFt: 3.5, centreFt: 4.6, upS: [0.5, 1.2], maxFt: 1.4, fullS: 1.3, offS: 2 } as const
export function faceoffRoom(men: ReadonlyArray<{ id: string; x: number; z: number; centre?: boolean }>, since: number): Map<string, { dx: number; dz: number }> {
  const R = FACEOFF_ROOM
  const out = new Map<string, { dx: number; dz: number }>()
  const k = since < 0 ? 0 : 1 - sm(R.fullS, R.offS, since)
  if (k <= 0) return out
  for (let i = 0; i < men.length; i++) for (let j = i + 1; j < men.length; j++) {
    const a = men[i]!
    const b = men[j]!
    const dx = b.x - a.x
    const dz = b.z - a.z
    const d = Math.hypot(dx, dz)
    const gap = a.centre && b.centre ? R.centreFt + (R.gapFt - R.centreFt) * sm(R.upS[0], R.upS[1], since) : R.gapFt
    if (d >= gap || d < 1e-3) continue
    const push = ((gap - d) / 2) * k
    for (const [m, s] of [[a, -1], [b, 1]] as const) {
      const o = out.get(m.id) ?? { dx: 0, dz: 0 }
      o.dx += (s * push * dx) / d
      o.dz += (s * push * dz) / d
      out.set(m.id, o)
    }
  }
  for (const o of out.values()) {
    const l = Math.hypot(o.dx, o.dz)
    if (l > R.maxFt) { o.dx *= R.maxFt / l; o.dz *= R.maxFt / l }
  }
  return out
}

/** The linesman's bend over the dot (0..1) with the puck in his hand; he lets go `fallS` before the drop. */
export const LINESMAN = { standFt: 3.2, lean: 0.92, drop: 0.35, widen: 0.12, handY: 2.35, inS: 0.6, upAt: 0.12, upS: 0.45, backFts: 12 } as const
export function linesmanBend(t: number, set: number, now: number): number {
  const s = Math.min(set + 0.15, t - 0.85)
  return sm(s, s + LINESMAN.inS, now) * (1 - sm(t + LINESMAN.upAt, t + LINESMAN.upAt + LINESMAN.upS, now))
}

const _inv = new THREE.Quaternion()
const _pq = new THREE.Quaternion()
const _cur = new THREE.Quaternion()
const _tgt = new THREE.Quaternion()
const _e = new THREE.Euler()

/**
 * Set the trunk to a lean and a turn in the root's own frame by `w`, whatever the clip had there, the head up off it
 * by `look` (rad below the horizontal), and the hips down over skates that stay where the clip planted them.
 */
export function crouchRig(rig: AthleteRig, p: { lean: number; twist: number; look: number; drop: number; widen: number; fwd?: number; flat?: boolean; roll?: number; head?: number }, w: number): void {
  if (w <= 0.001) return
  const B = rig.bones
  const yaw = rig.root.rotation.y
  if (p.drop > 0 || p.widen > 0 || p.fwd || p.flat) braceRig(rig, p.drop, p.widen, 0, w, p.fwd ? { x: Math.sin(yaw) * p.fwd, z: Math.cos(yaw) * p.fwd } : undefined, p.flat ? w : 0)
  rig.root.updateMatrixWorld(true)
  const set = (b: THREE.Bone, lean: number, turn: number, roll = 0): void => {
    rig.root.getWorldQuaternion(_inv).invert()
    const parent = b.parent!.getWorldQuaternion(_pq).premultiply(_inv)
    _cur.copy(parent).multiply(b.quaternion)
    _tgt.setFromEuler(_e.set(lean, turn, roll, 'YXZ'))
    _cur.slerp(_tgt, w)
    b.quaternion.copy(parent.invert().multiply(_cur))
    b.updateMatrixWorld(true)
  }
  // (roll: leaning to his left, head kept level; head: the way he looks off the way he faces)
  const roll = -(p.roll ?? 0)
  const head = p.head ?? 0
  set(B.spine, p.lean * 0.8, p.twist * 0.4, roll * 0.7)
  set(B.chest, p.lean, p.twist, roll)
  set(B.neck, (p.lean + p.look) * 0.5, p.twist * 0.3 + head * 0.5, roll * 0.4)
  set(B.head, p.look, head)
}

/** The fingers uncurl at release while the wrist continues down. */
export function dropFingers(time: number, release: number) {
  return time <= release ? 'puck' : 'open'
}
