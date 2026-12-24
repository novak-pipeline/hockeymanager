/**
 * The other shots as whole-body moves (docs/handoff/actions.md): wrist, snap, one-timer and backhand, each with a load, a release
 * on the sim's puck and a finish he holds. The slap shot (swingPose.ts) showed the way; the clips these replace moved only his
 * arms, and every later layer took some of that away, so from the stands a wrist shot was a man skating.
 *
 * Same frame and units as swingPose.ts: a left shot, feet, +x the stick's side, +z the way he shoots, `u` seconds from the
 * release. New here: `at`, where the blade's middle is on the ice, off the spot of the release. A wrist shot, a snap and a
 * backhand never lift the blade before it: they take the puck back with it and bring it through. Pure; swingRig.ts poses it.
 */
import { keyTable, sampleKeys, SWING, SWING_CONTACT, SWING_LEAD_FT, swingPose, type KeyTable, type SwingPose } from './swingPose'
import { hash01 } from './animCatalog'

type Key = { u: number; hip: number[]; trunk: number[]; look: number[]; back: number[]; front: number[]; hand: number[]; shaft: number[]; toe: number[]; gap: number; at?: [number, number] }
export type ShotMove = 'slap' | 'wrist_sweep' | 'wrist_stride' | 'wrist_pull' | 'snap_quick' | 'snap_kick' | 'snap_low' | 'one_full' | 'one_short' | 'back_sweep' | 'back_roof'
type Move = {
  keys: Key[]
  inS: number; outS: number
  /** Where the blade meets the puck, how far the arms reach off it, how far the drawn man may be set over (ft). */
  contact: { x: number; z: number; room: number }
  lead: number
  /** The blade is on the ice from here to here (s from the release); a blade that comes down onto the puck has only a moment. */
  ice: [from: number, to: number]
  /** The blade is in the air on its way to the puck: the puck waits for it. */
  lifted?: boolean
}

const SK = 0.77
const FORE = { x: 3.1, z: 2.5, room: 1.6 }
/** The same end for all of them: back over his skates with the stick coming down. */
const over = (u: number): Key => ({ u, hip: [0, 2.74, 0.06, 0], trunk: [0.06, 0.64, 0], look: [0, 0], back: [0.44, SK, -0.3, 0.08, 0], front: [-0.42, SK, 0.28, -0.05, 0], hand: [-0.35, -0.98, 0.8], shaft: [0.55, -0.62, 0.55], toe: [0.85, 0.5, 0], gap: 1.37 })
const set = (u: number): Key => ({ u, hip: [0, 2.74, -0.05, 0.25], trunk: [0.4, 0.7, 0], look: [0.12, 0.2], back: [0.52, SK, -0.45, 0.25, 0], front: [-0.42, SK, 0.4, 0.05, 0], hand: [-0.2, -1.0, 0.8], shaft: [0.72, -0.62, 0.3], toe: [0.8, 0.5, 0], gap: 1.45, at: [0.1, 0.1] })

export const SHOT_MOVES: Record<Exclude<ShotMove, 'slap'>, Move> = {
  // The long one: the puck goes back past his back skate, all his weight on it, and he leans the whole stick into it.
  wrist_sweep: {
    inS: 0.17, outS: 0.3, contact: FORE, lead: 0.7, ice: [-0.6, 0.02],
    keys: [
      set(-0.54),
      { u: -0.3, hip: [0.2, 2.42, -0.5, 0.72], trunk: [1.12, 0.84, 0.12], look: [0.2, 0.18], back: [0.62, SK, -0.85, 0.42, 0], front: [-0.4, SK + 0.05, 0.65, 0.08, 0], hand: [-0.35, -1.45, 1.05], shaft: [0.8, -0.6, -0.3], toe: [0.7, 0.7, 0.1], gap: 1.65, at: [0.5, -3.7] },
      { u: -0.13, hip: [0.02, 2.38, 0.0, 0.55], trunk: [0.86, 0.9, 0.12], look: [0.12, 0.12], back: [0.6, SK, -1.1, 0.4, 0.12], front: [-0.32, SK, 1.0, 0.08, 0], hand: [-0.45, -1.4, 0.95], shaft: [0.8, -0.6, -0.1], toe: [0.7, 0.7, 0.1], gap: 1.7, at: [0.5, -2.2] },
      { u: 0, hip: [-0.16, 2.44, 0.4, 0.2], trunk: [0.38, 0.86, 0.1], look: [0.05, 0.05], back: [0.56, SK + 0.05, -1.3, 0.34, 0.35], front: [-0.28, SK, 1.08, 0.06, 0], hand: [-0.4, -1.3, 1.1], shaft: [0.72, -0.6, 0.25], toe: [0.68, 0.72, 0], gap: 1.65, at: [0, 0] },
      { u: 0.09, hip: [-0.14, 2.5, 0.62, -0.06], trunk: [-0.12, 0.8, 0.06], look: [0, 0], back: [0.5, SK + 0.3, -1.42, 0.22, 0.75], front: [-0.24, SK, 1.0, 0.04, 0], hand: [-0.3, -0.72, 1.3], shaft: [0.42, -0.2, 0.88], toe: [0.72, 0.66, -0.1], gap: 1.6, at: [-0.5, 2] },
      { u: 0.2, hip: [-0.06, 2.6, 0.72, -0.2], trunk: [-0.42, 0.62, 0.02], look: [0, -0.06], back: [0.42, SK + 0.62, -1.45, 0.12, 1.0], front: [-0.22, SK, 0.86, 0.02, 0], hand: [-0.3, -0.25, 1.45], shaft: [0.1, 0.12, 0.99], toe: [0.66, 0.74, -0.2], gap: 1.5, at: [-0.5, 2] },
      { u: 0.42, hip: [-0.03, 2.7, 0.46, -0.16], trunk: [-0.3, 0.6, 0], look: [0, -0.02], back: [0.43, SK + 0.12, -0.85, 0.1, 0.3], front: [-0.24, SK, 0.76, 0.02, 0], hand: [-0.32, -0.6, 1.3], shaft: [0.2, -0.12, 0.97], toe: [0.7, 0.7, -0.2], gap: 1.5, at: [-0.5, 2] },
      over(0.8),
    ],
  },
  // Off the skate in stride: he never stops; the leg on the stick's side swings up behind him as he lets it go.
  wrist_stride: {
    inS: 0.14, outS: 0.28, contact: { x: 2.9, z: 2.6, room: 1.6 }, lead: 0.7, ice: [-0.5, 0.02],
    keys: [
      set(-0.42),
      { u: -0.2, hip: [-0.05, 2.5, -0.15, 0.4], trunk: [0.78, 0.86, 0.04], look: [0.1, 0.12], back: [0.5, SK, -0.7, 0.25, 0], front: [-0.3, SK, 0.75, 0.05, 0], hand: [-0.4, -1.4, 1.0], shaft: [0.78, -0.6, -0.1], toe: [0.7, 0.7, 0.1], gap: 1.55, at: [0.6, -3.0] },
      { u: 0, hip: [-0.24, 2.6, 0.35, 0.12], trunk: [0.26, 0.76, -0.06], look: [0.02, 0.02], back: [0.55, SK + 0.35, -1.2, 0.2, 0.7], front: [-0.24, SK, 0.6, 0.02, 0], hand: [-0.4, -1.25, 1.15], shaft: [0.66, -0.6, 0.36], toe: [0.68, 0.72, 0], gap: 1.6, at: [0, 0] },
      { u: 0.13, hip: [-0.28, 2.78, 0.42, -0.2], trunk: [-0.38, 0.5, -0.12], look: [0, -0.08], back: [0.72, SK + 1.25, -1.4, 0.1, 1.25], front: [-0.22, SK, 0.42, 0, 0], hand: [-0.26, 0.05, 1.4], shaft: [0.05, 0.36, 0.93], toe: [0.66, 0.74, -0.25], gap: 1.45, at: [-0.5, 2] },
      { u: 0.38, hip: [-0.16, 2.78, 0.3, -0.14], trunk: [-0.28, 0.52, -0.05], look: [0, -0.04], back: [0.56, SK + 0.3, -0.85, 0.08, 0.5], front: [-0.24, SK, 0.38, 0, 0], hand: [-0.3, -0.4, 1.28], shaft: [0.16, 0.06, 0.98], toe: [0.68, 0.72, -0.25], gap: 1.45, at: [-0.5, 2] },
      over(0.74),
    ],
  },
  // The pull: the puck comes in to his skates first, which changes the angle, and goes off the front foot from there.
  wrist_pull: {
    inS: 0.15, outS: 0.3, contact: { x: 2.4, z: 2.7, room: 1.5 }, lead: 0.7, ice: [-0.55, 0.02],
    keys: [
      { ...set(-0.48), at: [0.8, 0] },
      { u: -0.28, hip: [0.25, 2.5, -0.1, 0.4], trunk: [0.7, 0.8, 0.2], look: [0.1, 0.15], back: [0.7, SK, -0.6, 0.3, 0], front: [-0.45, SK, 0.45, 0.05, 0], hand: [-0.35, -1.35, 0.95], shaft: [0.85, -0.52, 0.1], toe: [0.75, 0.65, 0.1], gap: 1.5, at: [1.4, -1.6] },
      { u: -0.11, hip: [-0.02, 2.44, 0.1, 0.42], trunk: [0.7, 0.9, 0.02], look: [0.05, 0.1], back: [0.62, SK, -0.9, 0.3, 0.1], front: [-0.4, SK, 0.75, 0.05, 0], hand: [-0.42, -1.2, 0.95], shaft: [0.62, -0.76, 0.1], toe: [0.75, 0.62, 0.1], gap: 1.6, at: [0.5, -1.2] },
      { u: 0, hip: [-0.2, 2.52, 0.4, 0.1], trunk: [0.25, 0.82, -0.04], look: [0, 0.03], back: [0.56, SK + 0.12, -1.1, 0.25, 0.4], front: [-0.36, SK, 0.85, 0.02, 0], hand: [-0.45, -1.25, 1.15], shaft: [0.6, -0.66, 0.36], toe: [0.72, 0.68, 0], gap: 1.6, at: [0, 0] },
      { u: 0.13, hip: [-0.24, 2.62, 0.62, -0.28], trunk: [-0.5, 0.6, -0.08], look: [0, -0.05], back: [0.5, SK + 0.55, -1.3, 0.1, 0.95], front: [-0.34, SK, 0.75, 0, 0], hand: [-0.42, -0.3, 1.42], shaft: [-0.1, 0.1, 0.99], toe: [0.72, 0.68, 0], gap: 1.5, at: [-0.5, 2] },
      { u: 0.4, hip: [-0.1, 2.7, 0.38, -0.18], trunk: [-0.32, 0.58, -0.03], look: [0, -0.02], back: [0.47, SK + 0.08, -0.8, 0.1, 0.22], front: [-0.36, SK, 0.65, 0, 0], hand: [-0.4, -0.65, 1.28], shaft: [0.08, -0.14, 0.98], toe: [0.72, 0.68, 0], gap: 1.5, at: [-0.5, 2] },
      over(0.78),
    ],
  },
  // Quick: hardly any load, the hands punch down and through; short finish, head up.
  snap_quick: {
    inS: 0.12, outS: 0.24, contact: { x: 3.0, z: 2.5, room: 1.6 }, lead: 0.6, ice: [-0.36, 0.015],
    keys: [
      set(-0.3),
      { u: -0.11, hip: [0.1, 2.46, -0.12, 0.45], trunk: [0.76, 0.82, 0.08], look: [0.05, 0.08], back: [0.56, SK, -0.6, 0.3, 0], front: [-0.42, SK, 0.55, 0.05, 0], hand: [-0.45, -1.35, 1.25], shaft: [0.78, -0.6, -0.1], toe: [0.72, 0.68, 0.1], gap: 1.65, at: [0.6, -1.3] },
      { u: 0, hip: [-0.08, 2.4, 0.22, 0.2], trunk: [0.36, 0.92, 0.06], look: [0, 0], back: [0.54, SK, -0.8, 0.28, 0.1], front: [-0.36, SK, 0.75, 0.04, 0], hand: [-0.45, -1.35, 1.3], shaft: [0.74, -0.62, 0.22], toe: [0.72, 0.68, 0], gap: 1.7, at: [0, 0] },
      { u: 0.09, hip: [-0.08, 2.46, 0.34, -0.05], trunk: [-0.12, 0.8, 0.02], look: [0, -0.02], back: [0.5, SK + 0.1, -0.95, 0.2, 0.35], front: [-0.34, SK, 0.72, 0.02, 0], hand: [-0.3, -0.75, 1.3], shaft: [0.26, -0.2, 0.94], toe: [0.75, 0.65, -0.1], gap: 1.6, at: [-0.5, 2] },
      { u: 0.3, hip: [-0.06, 2.54, 0.3, -0.06], trunk: [-0.14, 0.72, 0], look: [0, -0.02], back: [0.5, SK + 0.05, -0.8, 0.16, 0.2], front: [-0.36, SK, 0.62, 0.02, 0], hand: [-0.32, -0.8, 1.22], shaft: [0.28, -0.22, 0.93], toe: [0.75, 0.65, -0.1], gap: 1.55, at: [-0.5, 2] },
      over(0.6),
    ],
  },
  // Off the wrong foot: the far leg kicks out in front as the stick side goes through.
  snap_kick: {
    inS: 0.12, outS: 0.28, contact: { x: 2.9, z: 2.6, room: 1.6 }, lead: 0.6, ice: [-0.4, 0.015],
    keys: [
      set(-0.34),
      { u: -0.13, hip: [0.22, 2.5, -0.1, 0.4], trunk: [0.72, 0.76, 0.16], look: [0.05, 0.08], back: [0.46, SK, -0.2, 0.2, 0], front: [-0.45, SK + 0.12, 0.4, 0.05, 0.15], hand: [-0.45, -1.35, 1.25], shaft: [0.78, -0.6, -0.1], toe: [0.72, 0.68, 0.1], gap: 1.6, at: [0.7, -1.5] },
      { u: 0, hip: [0.26, 2.52, 0.12, 0.1], trunk: [0.2, 0.74, 0.18], look: [0, 0], back: [0.42, SK, 0.0, 0.12, 0], front: [-0.6, SK + 0.4, 0.95, 0.05, -0.2], hand: [-0.45, -1.3, 1.35], shaft: [0.7, -0.62, 0.32], toe: [0.72, 0.68, 0], gap: 1.62, at: [0, 0] },
      { u: 0.13, hip: [0.26, 2.62, 0.16, -0.25], trunk: [-0.48, 0.52, 0.16], look: [0, -0.05], back: [0.38, SK, 0.05, 0.06, 0], front: [-0.85, SK + 0.7, 1.0, -0.05, -0.25], hand: [-0.3, -0.2, 1.42], shaft: [0.0, 0.2, 0.98], toe: [0.7, 0.7, -0.2], gap: 1.5, at: [-0.5, 2] },
      { u: 0.36, hip: [0.1, 2.68, 0.12, -0.15], trunk: [-0.3, 0.56, 0.06], look: [0, -0.02], back: [0.42, SK, -0.08, 0.06, 0], front: [-0.55, SK + 0.1, 0.6, -0.05, 0], hand: [-0.32, -0.6, 1.28], shaft: [0.14, -0.1, 0.98], toe: [0.7, 0.7, -0.2], gap: 1.5, at: [-0.5, 2] },
      over(0.7),
    ],
  },
  // Wide and low, through traffic: he drops into it and stays down, looking for the rebound.
  snap_low: {
    inS: 0.13, outS: 0.3, contact: { x: 3.2, z: 2.3, room: 1.6 }, lead: 0.6, ice: [-0.4, 0.02],
    keys: [
      set(-0.34),
      { u: -0.13, hip: [0.3, 2.22, -0.2, 0.5], trunk: [0.9, 0.96, 0.16], look: [0.1, 0.1], back: [0.95, SK, -0.5, 0.45, 0], front: [-0.7, SK, 0.5, 0, 0], hand: [-0.45, -1.35, 1.25], shaft: [0.8, -0.56, -0.15], toe: [0.72, 0.68, 0.1], gap: 1.75, at: [0.8, -1.7] },
      { u: 0, hip: [0.0, 2.14, 0.16, 0.25], trunk: [0.45, 1.02, 0.1], look: [0.02, 0], back: [0.95, SK, -0.7, 0.4, 0.05], front: [-0.68, SK, 0.7, 0, 0], hand: [-0.45, -1.35, 1.3], shaft: [0.76, -0.55, 0.2], toe: [0.72, 0.68, 0], gap: 1.75, at: [0, 0] },
      { u: 0.11, hip: [-0.12, 2.18, 0.34, 0], trunk: [-0.05, 0.96, 0.05], look: [0, -0.05], back: [0.92, SK + 0.04, -0.85, 0.3, 0.15], front: [-0.66, SK, 0.68, 0, 0], hand: [-0.3, -0.85, 1.25], shaft: [0.3, -0.3, 0.9], toe: [0.75, 0.65, -0.1], gap: 1.7, at: [-0.5, 2] },
      { u: 0.4, hip: [-0.08, 2.24, 0.28, 0], trunk: [-0.02, 0.92, 0.03], look: [0, -0.02], back: [0.88, SK, -0.7, 0.25, 0], front: [-0.64, SK, 0.6, 0, 0], hand: [-0.3, -0.9, 1.15], shaft: [0.36, -0.36, 0.86], toe: [0.75, 0.65, -0.1], gap: 1.65, at: [-0.5, 2] },
      over(0.76),
    ],
  },
  // A one-timer on both feet: the stick back at shoulder height while the pass comes, then all of it through the puck.
  one_full: {
    inS: 0.16, outS: 0.34, contact: { x: 3.5, z: 1.25, room: 1.1 }, lead: 0.8, ice: [-0.06, 0.04], lifted: true,
    keys: [
      { ...set(-0.56), hip: [0, 2.7, -0.1, 0.4], trunk: [0.7, 0.72, 0], look: [0.8, 0.25] },
      { u: -0.24, hip: [0.18, 2.44, -0.4, 0.8], trunk: [1.4, 0.86, 0.1], look: [0.85, 0.42], back: [0.66, SK, -0.95, 0.45, 0], front: [-0.45, SK + 0.12, 0.8, 0.1, 0], hand: [0.85, -0.6, -0.2], shaft: [0.42, 0.42, -0.8], toe: [0.5, 0.7, 0.5], gap: 1.7 },
      { u: -0.1, hip: [0.0, 2.42, 0.0, 0.62], trunk: [1.0, 0.88, 0.1], look: [0.6, 0.46], back: [0.62, SK, -1.15, 0.42, 0.12], front: [-0.36, SK, 1.05, 0.1, 0], hand: [0.6, -0.95, 0.3], shaft: [0.74, -0.24, -0.62], toe: [0.45, 0.86, 0.15], gap: 1.75 },
      { u: 0, hip: [-0.18, 2.46, 0.34, 0.28], trunk: [0.5, 0.82, 0.1], look: [0.4, 0.42], back: [0.58, SK + 0.03, -1.25, 0.36, 0.28], front: [-0.32, SK, 1.08, 0.08, 0], hand: [-0.26, -1.1, 0.66], shaft: [0.8, -0.58, -0.05], toe: [0.62, 0.78, 0.05], gap: 1.65 },
      { u: 0.11, hip: [-0.14, 2.46, 0.6, -0.1], trunk: [-0.2, 0.82, 0.06], look: [0.05, 0.1], back: [0.5, SK + 0.32, -1.38, 0.22, 0.75], front: [-0.28, SK, 1.0, 0.04, 0], hand: [-0.25, -0.62, 1.25], shaft: [0.36, -0.08, 0.93], toe: [0.72, 0.68, -0.1], gap: 1.6 },
      { u: 0.24, hip: [-0.06, 2.54, 0.68, -0.26], trunk: [-0.55, 0.7, 0.02], look: [-0.04, 0], back: [0.42, SK + 0.6, -1.4, 0.12, 1.0], front: [-0.26, SK, 0.88, 0.02, 0], hand: [-0.28, -0.12, 1.36], shaft: [-0.05, 0.3, 0.95], toe: [0.64, 0.72, -0.3], gap: 1.5 },
      { u: 0.46, hip: [-0.02, 2.68, 0.42, -0.16], trunk: [-0.34, 0.62, 0], look: [-0.02, 0], back: [0.44, SK + 0.08, -0.85, 0.1, 0.22], front: [-0.3, SK, 0.74, 0.02, 0], hand: [-0.33, -0.62, 1.2], shaft: [0.16, -0.08, 0.98], toe: [0.7, 0.7, -0.2], gap: 1.45 },
      over(0.86),
    ],
  },
  // No time: the blade only comes knee high, wide stance, all wrists and shoulders.
  one_short: {
    inS: 0.14, outS: 0.28, contact: { x: 3.4, z: 1.3, room: 1.1 }, lead: 0.8, ice: [-0.055, 0.035], lifted: true,
    keys: [
      { ...set(-0.42), look: [0.8, 0.25] },
      { u: -0.17, hip: [0.2, 2.36, -0.25, 0.6], trunk: [1.05, 0.86, 0.12], look: [0.75, 0.4], back: [0.78, SK, -0.7, 0.42, 0], front: [-0.56, SK, 0.6, 0.05, 0], hand: [0.45, -0.85, 0.2], shaft: [0.72, -0.3, -0.62], toe: [0.5, 0.82, 0.2], gap: 1.75 },
      { u: 0, hip: [-0.08, 2.34, 0.24, 0.26], trunk: [0.48, 0.9, 0.08], look: [0.36, 0.38], back: [0.76, SK, -0.9, 0.36, 0.12], front: [-0.52, SK, 0.78, 0.05, 0], hand: [-0.24, -1.08, 0.72], shaft: [0.8, -0.58, 0.02], toe: [0.64, 0.76, 0.05], gap: 1.7 },
      { u: 0.11, hip: [-0.1, 2.38, 0.44, -0.06], trunk: [-0.18, 0.84, 0.04], look: [0.04, 0.05], back: [0.7, SK + 0.12, -1.05, 0.24, 0.4], front: [-0.5, SK, 0.76, 0.02, 0], hand: [-0.28, -0.7, 1.28], shaft: [0.3, -0.14, 0.94], toe: [0.72, 0.68, -0.1], gap: 1.62 },
      { u: 0.34, hip: [-0.08, 2.44, 0.4, -0.12], trunk: [-0.28, 0.76, 0.02], look: [0, 0], back: [0.66, SK + 0.1, -0.95, 0.18, 0.3], front: [-0.48, SK, 0.68, 0.02, 0], hand: [-0.3, -0.62, 1.28], shaft: [0.2, -0.06, 0.97], toe: [0.72, 0.68, -0.15], gap: 1.55 },
      over(0.7),
    ],
  },
  // The backhand: the puck across on his far side, his back half to the net, and the stick comes round under it.
  back_sweep: {
    inS: 0.16, outS: 0.3, contact: { x: -0.74, z: 3.6, room: 1.2 }, lead: 0.7, ice: [-0.62, 0.06],
    keys: [
      { ...set(-0.62), at: [2.66, -0.19] },
      { u: -0.12, hip: [-0.22, 2.46, -0.15, -0.35], trunk: [-1.15, 0.86, -0.12], look: [-0.15, 0.2], back: [0.46, SK, 0.35, -0.2, 0], front: [-0.55, SK, -0.55, -0.35, 0], hand: [1.01, -0.77, 1.35], shaft: [-0.55, -0.7, 0.45], toe: [-0.4, 0.4, 0.8], gap: 1.74, at: [-0.6, -0.89] },
      { u: 0, hip: [0.08, 2.46, 0.3, 0.05], trunk: [0.2, 0.82, -0.04], look: [0, 0.05], back: [0.4, SK, 0.75, 0, 0], front: [-0.5, SK + 0.08, -0.85, -0.2, 0.3], hand: [0.63, -0.55, 1.0], shaft: [-0.2, -0.72, 0.66], toe: [0.1, 0.6, 0.8], gap: 1.47, at: [0, 0] },
      { u: 0.13, hip: [0.16, 2.6, 0.46, 0.35], trunk: [0.62, 0.62, 0.04], look: [0.1, -0.02], back: [0.36, SK, 0.75, 0.08, 0], front: [-0.55, SK + 0.5, -1.1, -0.05, 0.85], hand: [0.35, -0.3, 1.2], shaft: [0.42, 0.12, 0.9], toe: [0.3, 0.9, 0.1], gap: 1.4, at: [0.6, 1.5] },
      { u: 0.36, hip: [0.14, 2.64, 0.4, 0.32], trunk: [0.58, 0.58, 0.03], look: [0.08, -0.02], back: [0.38, SK, 0.65, 0.06, 0], front: [-0.52, SK + 0.35, -0.95, -0.05, 0.6], hand: [0.3, -0.4, 1.18], shaft: [0.42, 0.04, 0.91], toe: [0.3, 0.9, 0.1], gap: 1.4, at: [0.6, 1.5] },
      over(0.78),
    ],
  },
  // In tight: up under it, the hands high at the end.
  back_roof: {
    inS: 0.13, outS: 0.28, contact: { x: -0.64, z: 3.6, room: 1.2 }, lead: 0.6, ice: [-0.56, 0.06],
    keys: [
      { ...set(-0.56), at: [2.63, 0.11] },
      { u: -0.12, hip: [-0.1, 2.36, 0.0, -0.25], trunk: [-1.15, 0.94, -0.08], look: [-0.1, 0.18], back: [0.52, SK, 0.2, -0.1, 0], front: [-0.58, SK, -0.35, -0.2, 0], hand: [0.93, -1.1, 1.28], shaft: [-0.35, -0.72, 0.6], toe: [-0.1, 0.5, 0.85], gap: 2.0, at: [-0.53, -0.8] },
      { u: 0, hip: [0.02, 2.5, 0.22, 0.0], trunk: [-0.38, 0.76, 0], look: [0, 0], back: [0.5, SK, 0.4, 0, 0], front: [-0.55, SK, -0.5, -0.12, 0.1], hand: [1.0, -0.56, 1.33], shaft: [-0.1, -0.72, 0.69], toe: [0.15, 0.6, 0.78], gap: 1.43, at: [0, 0] },
      { u: 0.13, hip: [0.04, 2.84, 0.24, 0.16], trunk: [0.3, 0.4, 0.02], look: [0.02, -0.12], back: [0.48, SK, 0.38, 0.04, 0], front: [-0.52, SK + 0.05, -0.6, -0.05, 0.25], hand: [0.3, -0.2, 1.25], shaft: [0.25, 0.3, 0.9], toe: [0.3, 0.8, -0.5], gap: 1.35, at: [0.4, 1.2] },
      { u: 0.34, hip: [0.04, 2.84, 0.2, 0.14], trunk: [0.26, 0.4, 0.02], look: [0.02, -0.1], back: [0.48, SK, 0.32, 0.04, 0], front: [-0.5, SK, -0.5, -0.05, 0.15], hand: [0.25, -0.25, 1.2], shaft: [0.25, 0.22, 0.92], toe: [0.3, 0.85, -0.4], gap: 1.35, at: [0.4, 1.2] },
      over(0.72),
    ],
  },
}

const s01 = (u: number): number => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x) }
const tables = new Map<ShotMove, KeyTable>()
const tableOf = (k: Exclude<ShotMove, 'slap'>): KeyTable => {
  let t = tables.get(k)
  if (!t) {
    const K = SHOT_MOVES[k].keys
    tables.set(k, t = keyTable(K.map((x) => x.u), K.map((x) => [...x.hip, ...x.trunk, ...x.look, ...x.back, ...x.front, ...x.hand, ...x.shaft, ...x.toe, x.gap, ...(x.at ?? [0, 0])])))
  }
  return t
}

export type ShotPose = SwingPose & { /** The blade's middle off the spot of the release (ft). */ at: [number, number] }
export const spanOf = (k: ShotMove): [number, number] => k === 'slap' ? [SWING.t0, SWING.t1] : [SHOT_MOVES[k].keys[0]!.u, SHOT_MOVES[k].keys.at(-1)!.u]
export const contactOf = (k: ShotMove): { x: number; z: number; room: number; lead: number; lifted: boolean } =>
  k === 'slap' ? { ...SWING_CONTACT, lead: SWING_LEAD_FT, lifted: true } : { ...SHOT_MOVES[k].contact, lead: SHOT_MOVES[k].lead, lifted: !!SHOT_MOVES[k].lifted }

/** The man at `u` s from his release. `travel`: the way he slides, off the way he faces (rad, + = the stick's side), by how much of it his skates follow. */
export function shotPose(k: ShotMove, u: number, travel = 0): ShotPose | null {
  if (k === 'slap') { const p = swingPose(u); return p && { ...p, at: [0, 0] } }
  const M = SHOT_MOVES[k], [t0, t1] = spanOf(k)
  if (u <= t0 || u >= t1) return null
  const f = sampleKeys(tableOf(k), u)
  let i = 0
  const take = (n: number): number[] => f.slice(i, (i += n))
  const p = { hip: take(4), trunk: take(3), look: take(2), back: take(5), front: take(5), hand: take(3), shaft: take(3), toe: take(3), gap: take(1)[0]! }
  // (skates run along the ice the way he goes, not the way he shoots)
  p.back[3]! += travel; p.front[3]! += travel; p.hip[3]! += travel * 0.35
  const at = take(2) as [number, number]
  const [a, b] = M.ice
  const ice = M.lifted ? s01(1 - (u < 0 ? u / a : u / b)) : u <= 0 ? 1 : s01(1 - u / b)
  return { ...p, w: s01((u - t0) / M.inS) * s01((t1 - u) / M.outS), ice, at }
}

export type PlannedShot = { t: number; move: ShotMove }
/** Which move a planned shot is: by its clip, then by the man (he has a favourite, and leaves it now and then). */
export function moveFor(clip: string | undefined, id: string, t: number): ShotMove | null {
  if (!clip) return null
  if (/^shot_slap/.test(clip)) return 'slap'
  const pool: ShotMove[] | null = /^shot_wrist/.test(clip) ? ['wrist_sweep', 'wrist_stride', 'wrist_pull']
    : /^shot_snap/.test(clip) ? ['snap_quick', 'snap_kick', 'snap_low']
      : clip === 'shot_onetimer' ? ['one_full', 'one_short']
        : null // (back_sweep and back_roof wait: in the load his forearm goes through his chest; the renderer's backMove, harness ?back=, shows them)
  if (!pool) return null
  const n = pool.length, own = Math.floor(hash01(`${id}#${pool[0]}`) * n)
  const k = hash01(`${id}#${t.toFixed(2)}#move`)
  return pool[k < 0.55 ? own : (own + 1 + Math.floor(((k - 0.55) / 0.45) * (n - 1))) % n]!
}
/** The shot a man is in at `now`: the nearest of his releases, or null. */
export function shotAt(list: readonly PlannedShot[] | undefined, now: number): { u: number; t: number; move: ShotMove } | null {
  let best: { u: number; t: number; move: ShotMove } | null = null
  for (const s of list ?? []) {
    const u = now - s.t, [a, b] = spanOf(s.move)
    if (u > a && u < b && (!best || Math.abs(u) < Math.abs(best.u))) best = { u, t: s.t, move: s.move }
  }
  return best
}
