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
export type ShotMove = 'slap' | 'wrist_sweep' | 'wrist_stride' | 'wrist_pull' | 'snap_quick' | 'snap_kick' | 'snap_low' | 'one_full' | 'one_short' | 'back_sweep' | 'back_across' | 'back_roof' | 'jam_dig' | 'jam_shove' | 'tip_lane' | 'tip_sweep'
type Move = {
  keys: Key[]
  inS: number; outS: number
  /** Where the blade meets the puck, how far the arms reach off it, how far the drawn man may be set over (ft). */
  contact: { x: number; z: number; room: number }
  lead: number
  /** The blade is on the ice from here to here (s from the release); a blade that comes down onto the puck has only a moment. */
  ice: [from: number, to: number]
  /** The blade stays down this long after the puck is on it (s): a tip, whose puck may be drawn a moment late. */
  stays?: number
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
    inS: 0.12, outS: 0.28, contact: { x: 3.2, z: 2.6, room: 1.6 }, lead: 0.6, ice: [-0.4, 0.015],
    keys: [
      set(-0.34),
      { u: -0.13, hip: [0.22, 2.5, -0.1, 0.4], trunk: [0.72, 0.76, 0.16], look: [0.05, 0.08], back: [0.46, SK, -0.2, 0.2, 0], front: [-0.45, SK + 0.12, 0.4, 0.05, 0.15], hand: [-0.45, -1.35, 1.25], shaft: [0.78, -0.6, -0.1], toe: [0.72, 0.68, 0.1], gap: 1.6, at: [0.7, -1.5] },
      { u: 0, hip: [0.26, 2.52, 0.12, 0.1], trunk: [0.2, 0.74, 0.18], look: [0, 0], back: [0.42, SK, 0.0, 0.12, 0], front: [-0.6, SK + 0.4, 0.95, 0.05, -0.2], hand: [-0.45, -1.3, 1.65], shaft: [0.7, -0.62, 0.32], toe: [0.72, 0.68, 0], gap: 1.62, at: [0, 0] },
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
  // Tips. He stands with his back to the net and his face to the shooter; the blade is down in the puck's lane before it comes and
  // gives with it as it goes by (`contact` is only where it would like to be: the lane itself is read off the puck's path, tipHit).
  tip_lane: {
    inS: 0.2, outS: 0.3, contact: { x: 2.58, z: 4.05, room: 1 }, lead: 0.5, ice: [-0.6, 0.45], stays: 0.25,
    keys: [
      { u: -0.55, hip: [0, 2.48, 0, 0], trunk: [-0.13, 0.89, 0.10], look: [0, 0.1], back: [0.8, SK, -0.35, 0.3, 0], front: [-0.72, SK, 0.35, -0.05, 0], hand: [-0.47, -1.33, 1], shaft: [0.75, -0.7, 0.65], toe: [0.73, 0.97, -0.53], gap: 1.46, at: [0.5, 0] },
      { u: -0.2, hip: [0.02, 2.30, 0.02, 0.04], trunk: [-0.13, 1.05, 0.10], look: [0, 0.14], back: [0.8, SK, -0.35, 0.3, 0], front: [-0.72, SK, 0.35, -0.05, 0], hand: [-0.47, -1.33, 1], shaft: [0.75, -0.7, 0.65], toe: [0.73, 0.97, -0.53], gap: 1.46, at: [0, 0.1] },
      { u: 0, hip: [0.02, 2.26, 0.02, 0.05], trunk: [-0.13, 1.09, 0.10], look: [0.02, 0.3], back: [0.8, SK, -0.35, 0.3, 0], front: [-0.72, SK, 0.35, -0.05, 0], hand: [-0.47, -1.33, 1], shaft: [0.75, -0.7, 0.65], toe: [0.73, 0.97, -0.53], gap: 1.46, at: [0, 0] },
      { u: 0.1, hip: [0.05, 2.28, -0.08, 0.14], trunk: [-0.13, 1.07, 0.12], look: [0.3, 0.3], back: [0.8, SK, -0.35, 0.3, 0], front: [-0.72, SK, 0.35, -0.05, 0], hand: [-0.47, -1.33, 1], shaft: [0.75, -0.7, 0.65], toe: [0.73, 0.97, -0.53], gap: 1.46, at: [0.35, -0.6] },
      { u: 0.32, hip: [0.08, 2.38, -0.1, 0.3], trunk: [-0.13, 0.95, 0.12], look: [0.75, 0.15], back: [0.8, SK, -0.35, 0.3, 0], front: [-0.72, SK, 0.35, -0.05, 0], hand: [-0.47, -1.33, 1], shaft: [0.75, -0.7, 0.65], toe: [0.73, 0.97, -0.53], gap: 1.46, at: [0.7, -0.9] },
      { u: 0.55, hip: [0.08, 2.38, -0.1, 0.3], trunk: [-0.13, 0.95, 0.12], look: [0.75, 0.15], back: [0.8, SK, -0.35, 0.3, 0], front: [-0.72, SK, 0.35, -0.05, 0], hand: [-0.47, -1.33, 1], shaft: [0.75, -0.7, 0.65], toe: [0.73, 0.97, -0.53], gap: 1.46, at: [0.7, -0.9] },
    ],
  },
  // Late: the stick is out wide on his own side and he sweeps it down into the lane as the shot leaves.
  tip_sweep: {
    inS: 0.2, outS: 0.3, contact: { x: 2.58, z: 4.05, room: 1 }, lead: 0.5, ice: [-0.6, 0.45], stays: 0.25,
    keys: [
      { u: -0.6, hip: [0, 2.5, 0, 0.1], trunk: [-0.13, 0.85, 0.11], look: [0, 0.1], back: [0.7, SK, -0.35, 0.3, 0], front: [-0.62, SK, 0.35, -0.05, 0], hand: [-0.47, -1.33, 1], shaft: [0.75, -0.7, 0.65], toe: [0.73, 0.97, -0.53], gap: 1.46, at: [1.5, -1] },
      { u: -0.26, hip: [0.1, 2.37, 0, 0.14], trunk: [-0.13, 0.99, 0.15], look: [-0.08, 0.14], back: [0.72, SK, -0.35, 0.3, 0], front: [-0.64, SK, 0.35, -0.05, 0], hand: [-0.47, -1.33, 1], shaft: [0.75, -0.7, 0.65], toe: [0.73, 0.97, -0.53], gap: 1.46, at: [1.4, -0.9] },
      { u: -0.06, hip: [0, 2.25, 0.04, 0.06], trunk: [-0.13, 1.11, 0.11], look: [0, 0.26], back: [0.78, SK, -0.35, 0.3, 0], front: [-0.70, SK, 0.35, -0.05, 0], hand: [-0.47, -1.33, 1], shaft: [0.75, -0.7, 0.65], toe: [0.73, 0.97, -0.53], gap: 1.46, at: [0.1, 0] },
      { u: 0, hip: [-0.02, 2.23, 0.04, 0.04], trunk: [-0.13, 1.13, 0.11], look: [0, 0.3], back: [0.78, SK, -0.35, 0.3, 0], front: [-0.70, SK, 0.35, -0.05, 0], hand: [-0.47, -1.33, 1], shaft: [0.75, -0.7, 0.65], toe: [0.73, 0.97, -0.53], gap: 1.46, at: [0, 0] },
      { u: 0.12, hip: [-0.06, 2.25, 0, 0.02], trunk: [-0.13, 1.09, 0.09], look: [0.15, 0.3], back: [0.78, SK, -0.35, 0.3, 0], front: [-0.70, SK, 0.35, -0.05, 0], hand: [-0.47, -1.33, 1], shaft: [0.75, -0.7, 0.65], toe: [0.73, 0.97, -0.53], gap: 1.46, at: [-0.5, -0.3] },
      { u: 0.34, hip: [0, 2.37, -0.06, 0.2], trunk: [-0.13, 0.95, 0.11], look: [0.7, 0.15], back: [0.74, SK, -0.35, 0.3, 0], front: [-0.66, SK, 0.35, -0.05, 0], hand: [-0.47, -1.33, 1], shaft: [0.75, -0.7, 0.65], toe: [0.73, 0.97, -0.53], gap: 1.46, at: [-0.1, -0.5] },
      { u: 0.55, hip: [0, 2.37, -0.06, 0.2], trunk: [-0.13, 0.95, 0.11], look: [0.7, 0.15], back: [0.74, SK, -0.35, 0.3, 0], front: [-0.66, SK, 0.35, -0.05, 0], hand: [-0.47, -1.33, 1], shaft: [0.75, -0.7, 0.65], toe: [0.73, 0.97, -0.53], gap: 1.46, at: [-0.1, -0.5] },
    ],
  },
  // At the edge of the crease: down over the puck, a short stab at it, back, and a second one for whatever comes loose.
  jam_dig: {
    inS: 0.14, outS: 0.28, contact: { x: 3.39, z: 3.52, room: 1.5 }, lead: 0.5, ice: [-0.36, 0.05],
    keys: [
      { u: -0.3, hip: [0, 2.5, -0.05, 0.25], trunk: [-0.08, 0.8, 0], look: [0.12, 0.2], back: [0.52, SK, -0.45, 0.25, 0], front: [-0.42, SK, 0.4, 0.05, 0], hand: [-1.14, -1.24, 1.88], shaft: [0.72, -0.62, 0.3], toe: [0.69, 0.74, -0.41], gap: 1.68, at: [0.1, 0.1] },
      { u: -0.12, hip: [0.2, 2.05, -0.1, 0.36], trunk: [0.18, 1.08, 0.12], look: [0.08, 0.2], back: [0.85, SK, -0.45, 0.36, 0], front: [-0.68, SK, 0.45, 0, 0], hand: [-1.36, -1.54, 2.18], shaft: [0.76, -0.6, 0.12], toe: [0.69, 0.9, -0.29], gap: 1.83, at: [0.3, -0.9] },
      { u: 0, hip: [0.04, 2.05, 0.16, 0.24], trunk: [-0.06, 1.12, 0.08], look: [0.04, 0.16], back: [0.88, SK, -0.6, 0.34, 0.05], front: [-0.68, SK, 0.6, 0, 0], hand: [-1.36, -1.54, 2.38], shaft: [0.7, -0.6, 0.38], toe: [0.66, 0.9, -0.33], gap: 1.88, at: [0, 0] },
      { u: 0.09, hip: [0, 2.05, 0.26, 0.16], trunk: [-0.26, 1.1, 0.06], look: [0.02, 0.18], back: [0.86, SK, -0.68, 0.3, 0.08], front: [-0.66, SK, 0.64, 0, 0], hand: [-1.32, -1.39, 2.48], shaft: [0.54, -0.58, 0.62], toe: [0.65, 0.89, -0.38], gap: 1.83, at: [-0.3, 1] },
      { u: 0.22, hip: [0.08, 2.05, 0.1, 0.24], trunk: [-0.04, 1.1, 0.08], look: [0, 0.24], back: [0.84, SK, -0.56, 0.32, 0.03], front: [-0.66, SK, 0.56, 0, 0], hand: [-1.36, -1.44, 2.23], shaft: [0.72, -0.56, 0.3], toe: [0.66, 0.9, -0.33], gap: 1.83, at: [0.2, -0.2] },
      { u: 0.34, hip: [0, 2.05, 0.28, 0.14], trunk: [-0.3, 1.12, 0.05], look: [0, 0.24], back: [0.86, SK, -0.68, 0.3, 0.08], front: [-0.66, SK, 0.64, 0, 0], hand: [-1.32, -1.39, 2.48], shaft: [0.5, -0.58, 0.64], toe: [0.65, 0.89, -0.38], gap: 1.83, at: [-0.3, 1.1] },
      over(0.7),
    ],
  },
  // Leaning on it: the blade behind the puck, his weight through the stick, both pushed at the post; he stays down and over it.
  jam_shove: {
    inS: 0.16, outS: 0.3, contact: { x: 2.6, z: 2.71, room: 1.5 }, lead: 0.5, ice: [-0.42, 0.05],
    keys: [
      { u: -0.36, hip: [0, 2.76, -0.05, 0.25], trunk: [-0.08, 0.7, -0.05], look: [0.12, 0.2], back: [0.52, SK, -0.45, 0.25, 0], front: [-0.42, SK, 0.4, 0.05, 0], hand: [-0.81, -1.36, 1.34], shaft: [0.72, -0.62, 0.3], toe: [0.74, 0.79, -0.3], gap: 1.86, at: [0.1, 0.1] },
      { u: -0.14, hip: [0.12, 2.36, -0.14, 0.3], trunk: [0.08, 0.9, 0.05], look: [0.06, 0.14], back: [0.6, SK, -0.6, 0.3, 0.05], front: [-0.5, SK, 0.6, 0.02, 0], hand: [-1.03, -1.61, 1.64], shaft: [0.72, -0.62, 0.24], toe: [0.72, 0.94, -0.23], gap: 1.96, at: [0.25, -0.8] },
      { u: 0, hip: [-0.02, 2.28, 0.26, 0.12], trunk: [-0.22, 0.98, -0.01], look: [0.02, 0.12], back: [0.58, SK + 0.05, -0.95, 0.26, 0.3], front: [-0.46, SK, 0.85, 0, 0], hand: [-1.01, -1.56, 1.89], shaft: [0.6, -0.6, 0.52], toe: [0.7, 0.94, -0.28], gap: 2.01, at: [0, 0] },
      { u: 0.14, hip: [-0.06, 2.26, 0.5, 0], trunk: [-0.46, 1.02, -0.05], look: [0, 0.14], back: [0.54, SK + 0.2, -1.25, 0.2, 0.55], front: [-0.42, SK, 0.95, 0, 0], hand: [-0.97, -1.41, 2.04], shaft: [0.42, -0.54, 0.74], toe: [0.7, 0.94, -0.28], gap: 1.96, at: [-0.4, 1.4] },
      { u: 0.36, hip: [-0.04, 2.36, 0.4, 0.04], trunk: [-0.4, 0.94, -0.05], look: [0, 0.18], back: [0.56, SK + 0.05, -0.95, 0.2, 0.25], front: [-0.46, SK, 0.8, 0, 0], hand: [-0.97, -1.41, 1.89], shaft: [0.46, -0.56, 0.7], toe: [0.7, 0.94, -0.28], gap: 1.91, at: [-0.4, 1.4] },
      over(0.72),
    ],
  },
  // The backhand: the puck across on his far side, in the hands that carried it there (armsOf). His back shoulder dips over it and he drives
  // up through it off his front skate; the blade runs on after the puck, low and long, the top glove still on its own side of him.
  back_sweep: {
    inS: 0.24, outS: 0.32, contact: { x: -0.74, z: 4.86, room: 1.4 }, lead: 0.7, ice: [-0.62, 0.06],
    keys: [
      { ...set(-0.62), hip: [0, 2.74, -0.05, 0.25], trunk: [0.05, 0.74, 0], hand: [-0.07, -0.79, 0.7], toe: [0.67, 0.65, -0.44], gap: 0.75 },
      { u: -0.2, hip: [-0.18, 2.4, -0.2, -0.3], trunk: [-0.5, 0.96, -0.14], look: [-0.12, 0.2], back: [0.46, SK, 0.35, -0.2, 0], front: [-0.55, SK, -0.6, -0.3, 0.1], hand: [-1.02, -0.74, 0.25], shaft: [0.1, -0.72, 0.68], toe: [0.52, 0.75, 0.61], gap: 0.9, at: [0, -0.4] },
      { u: 0, hip: [0.04, 2.44, 0.26, 0], trunk: [-0.7, 0.58, -0.06], look: [0, 0.05], back: [0.42, SK, 0.72, 0, 0], front: [-0.5, SK + 0.08, -0.85, -0.2, 0.3], hand: [-0.97, -0.64, 0.95], shaft: [0.12, -0.72, 0.68], toe: [0.52, 0.75, 0.61], gap: 0.8, at: [0, 0] },
      { u: 0.14, hip: [0.12, 2.58, 0.44, 0.25], trunk: [-0.9, 0.4, -0.04], look: [-0.3, -0.02], back: [0.38, SK, 0.75, 0.08, 0], front: [-0.55, SK + 0.5, -1.1, -0.05, 0.85], hand: [-0.92, -0.84, 1.2], shaft: [-0.18, -0.42, 0.96], toe: [0.31, 1.05, -0.08], gap: 0.75, at: [-0.3, 1.5] },
      { u: 0.36, hip: [0.12, 2.64, 0.38, 0.22], trunk: [-0.94, 0.36, -0.03], look: [-0.34, -0.02], back: [0.4, SK, 0.65, 0.06, 0], front: [-0.52, SK + 0.35, -0.95, -0.05, 0.6], hand: [-0.92, -0.99, 1], shaft: [-0.24, -0.5, 0.95], toe: [0.31, 1.05, -0.08], gap: 0.75, at: [-0.3, 1.5] },
      over(0.8),
    ],
  },
  // The net on his stick side: the same load, and he drags it back across himself, short and low.
  back_across: {
    inS: 0.22, outS: 0.32, contact: { x: -0.57, z: 4.19, room: 1.4 }, lead: 0.7, ice: [-0.62, 0.06],
    keys: [
      { ...set(-0.62), hip: [0, 2.86, -0.05, 0.25], trunk: [0.21, 0.7, -0.01], hand: [-0.61, -1.22, 1.09], toe: [0.74, 0.5, -0.3], gap: 0.99 },
      { u: -0.2, hip: [-0.18, 2.52, -0.2, -0.3], trunk: [-0.34, 0.92, -0.15], look: [-0.12, 0.2], back: [0.46, SK, 0.35, -0.2, 0], front: [-0.55, SK, -0.6, -0.3, 0.1], hand: [-1.56, -1.17, 0.64], shaft: [0.1, -0.72, 0.68], toe: [0.39, 0.6, 0.71], gap: 1.14, at: [0, -0.4] },
      { u: 0, hip: [0.04, 2.56, 0.26, 0], trunk: [-0.54, 0.54, -0.07], look: [0, 0.05], back: [0.42, SK, 0.72, 0, 0], front: [-0.5, SK + 0.08, -0.85, -0.2, 0.3], hand: [-1.51, -1.07, 1.34], shaft: [0.12, -0.72, 0.68], toe: [0.39, 0.6, 0.71], gap: 1.04, at: [0, 0] },
      { u: 0.14, hip: [0.12, 2.7, 0.44, 0.25], trunk: [-0.32, 0.32, 0.01], look: [0.08, -0.02], back: [0.38, SK, 0.75, 0.08, 0], front: [-0.55, SK + 0.5, -1.1, -0.05, 0.85], hand: [-1.21, -1.27, 1.59], shaft: [0.42, -0.42, 0.87], toe: [0.32, 0.9, -0.02], gap: 0.99, at: [0.5, 1.4] },
      { u: 0.36, hip: [0.12, 2.76, 0.38, 0.22], trunk: [-0.3, 0.28, 0.01], look: [0.06, -0.02], back: [0.4, SK, 0.65, 0.06, 0], front: [-0.52, SK + 0.35, -0.95, -0.05, 0.6], hand: [-1.17, -1.42, 1.39], shaft: [0.46, -0.5, 0.85], toe: [0.32, 0.9, -0.02], gap: 0.99, at: [0.5, 1.4] },
      over(0.8),
    ],
  },
  // In tight: down over it, then straight up under it, tall at the end with the blade over his shoulders.
  back_roof: {
    inS: 0.2, outS: 0.3, contact: { x: -1.05, z: 3.85, room: 1.4 }, lead: 0.6, ice: [-0.56, 0.05],
    keys: [
      { ...set(-0.56), hip: [0, 2.75, -0.05, 0.25], trunk: [-0.06, 0.6, 0], hand: [-0.32, -1.05, 0.8], toe: [0.8, 0.11, 0], gap: 1.45 },
      { u: -0.18, hip: [-0.08, 2.31, -0.08, -0.2], trunk: [-0.49, 0.9, -0.1], look: [-0.08, 0.16], back: [0.54, SK, 0.2, -0.1, 0], front: [-0.6, SK, -0.35, -0.2, 0], hand: [-1.22, -1.05, 0.4], shaft: [0.1, -0.72, 0.68], toe: [0.15, 0.21, 0.78], gap: 1.7, at: [0, -0.35] },
      { u: 0, hip: [0.02, 2.49, 0.2, 0], trunk: [-0.83, 0.38, -0.02], look: [0, 0], back: [0.5, SK, 0.4, 0, 0], front: [-0.55, SK, -0.5, -0.12, 0.1], hand: [-1.22, -0.85, 1], shaft: [0.12, -0.72, 0.68], toe: [0.15, 0.21, 0.78], gap: 1.6, at: [0, 0] },
      { u: 0.15, hip: [0.04, 2.85, 0.24, 0.12], trunk: [-0.91, 0.1, -0.02], look: [-0.2, -0.12], back: [0.48, SK, 0.38, 0.04, 0], front: [-0.52, SK + 0.05, -0.6, -0.05, 0.25], hand: [-1.1, -0.77, 1.35], shaft: [-0.12, 0.1, 0.94], toe: [0.3, 0.41, -0.5], gap: 1.45, at: [-0.2, 1.3] },
      { u: 0.36, hip: [0.04, 2.85, 0.2, 0.1], trunk: [-0.93, 0.1, -0.02], look: [-0.22, -0.1], back: [0.48, SK, 0.32, 0.04, 0], front: [-0.5, SK, -0.5, -0.05, 0.15], hand: [-1.1, -1, 1.15], shaft: [-0.16, -0.1, 0.95], toe: [0.3, 0.46, -0.4], gap: 1.45, at: [-0.2, 1.3] },
      over(0.74),
    ],
  },
}

const s01 = (u: number): number => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x) }
const tables = new Map<Move, KeyTable>()
const tableOf = (k: Exclude<ShotMove, 'slap'>): KeyTable => {
  let t = tables.get(SHOT_MOVES[k])
  if (!t) {
    const K = SHOT_MOVES[k].keys
    tables.set(SHOT_MOVES[k], t = keyTable(K.map((x) => x.u), K.map((x) => [...x.hip, ...x.trunk, ...x.look, ...x.back, ...x.front, ...x.hand, ...x.shaft, ...x.toe, x.gap, ...(x.at ?? [0, 0])])))
  }
  return t
}

export type ShotPose = SwingPose & { /** The blade's middle off the spot of the release (ft). */ at: [number, number] }
/** A backhand's load is his carrying hands' (they have the puck on that side already): the keyed ones take over in the last moment before the release. */
export const armsOf = (k: ShotMove, at: number): number => /^back/.test(k) ? s01((at + 0.12) / 0.12) : 1
export const spanOf = (k: ShotMove): [number, number] => k === 'slap' ? [SWING.t0, SWING.t1] : [SHOT_MOVES[k].keys[0]!.u, SHOT_MOVES[k].keys.at(-1)!.u]
export const contactOf = (k: ShotMove): { x: number; z: number; room: number; lead: number; lifted: boolean } =>
  k === 'slap' ? { ...SWING_CONTACT, lead: SWING_LEAD_FT, lifted: true } : { ...SHOT_MOVES[k].contact, lead: SHOT_MOVES[k].lead, lifted: !!SHOT_MOVES[k].lifted }

/** `from`: he only got the puck then (s from the release), and the load takes him over from there to just before he lets go, not in its first moment (the blade went five feet in a tenth of a second). `travel`: the way he slides, off the way he faces (rad, + = the stick's side), by how much of it his skates follow. */
export function shotPose(k: ShotMove, u: number, travel = 0, from?: number): ShotPose | null {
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
  const ice = M.lifted ? s01(1 - (u < 0 ? u / a : u / b)) : u <= (M.stays ?? 0) ? 1 : s01(1 - (u - (M.stays ?? 0)) / (b - (M.stays ?? 0)))
  return { ...p, w: (from === undefined ? s01((u - t0) / M.inS) : s01((u - from) / (-from * LOAD_IN))) * s01((t1 - u) / M.outS), ice, at }
}

/** `rush`: how much of the load's own time he has (1 all of it): one who shoots a quarter second after the catch loads that much quicker. */
export type PlannedShot = { t: number; move: ShotMove; rush?: number; /** he gets the puck this long before (s, under 0): see shotPose */ from?: number }
/** The load has him whole by this share of the time from the puck to the release. */
const LOAD_IN = 0.8
/** The least of a load's time that still reads as one. */
const RUSH_MIN = 0.45
/** The load of `k` for a man who has had the puck for `held` s when he shoots. */
export const rushOf = (k: ShotMove, held: number): number => Math.min(1, Math.max(RUSH_MIN, held / -spanOf(k)[0]))
/** From this near the net a backhand goes up under it (ft). */
export const ROOF_FT = 16
/** About where a tipper's blade waits (ft to his stick side, ahead), and how far off that the puck may go by. */
export const TIP_REACH = { x: 0.6, z: 3.3, room: 3 }
/** One of the two tips, or null (the clip) for a puck that goes by on his backhand: a stick across him put a forearm in his chest. */
export const tipFor = (id: string, t: number, side: number): 'tip_lane' | 'tip_sweep' | null => side < -1 ? null : hash01(`${id}#${t.toFixed(2)}#tip`) < 0.5 ? 'tip_lane' : 'tip_sweep'
/** From this near the net a puck he has is jammed at it (ft), when he has had it this long (s): shorter, and it is a one-touch. */
export const JAM = { ft: 9, heldS: 0.12 }
export const jamFor = (id: string, t: number): ShotMove => hash01(`${id}#${t.toFixed(2)}#jam`) < 0.55 ? 'jam_dig' : 'jam_shove'
/** The backhand for a puck that is on that side of him. `across`: the net is on his stick side, so it comes back across him; else roofed from in tight and swept from further out, now and then the other way. */
export function backhandFor(id: string, t: number, netFt: number, across: boolean): ShotMove {
  if (across) return 'back_across'
  return (hash01(`${id}#${t.toFixed(2)}#back`) < 0.8) === netFt < ROOF_FT ? 'back_roof' : 'back_sweep'
}
/** Held less than this (s) before he shoots: the load comes in from when he has it. Shorter than `touchS` it is a one-touch, loaded before the puck comes. */
export const LOAD_FROM = { touchS: 0.2, mostS: 0.69 }
/** Which move a planned shot is: by its clip, then by the man (he has a favourite, and leaves it now and then). */
export function moveFor(clip: string | undefined, id: string, t: number): ShotMove | null {
  if (!clip) return null
  if (/^shot_slap/.test(clip)) return 'slap'
  const pool: ShotMove[] | null = /^shot_wrist/.test(clip) ? ['wrist_sweep', 'wrist_stride', 'wrist_pull']
    : /^shot_snap/.test(clip) ? ['snap_quick', 'snap_kick', 'snap_low']
      : clip === 'shot_onetimer' ? ['one_full', 'one_short']
        : null // (a backhand: backhandFor, when the puck really is on that side)
  if (!pool) return null
  const n = pool.length, own = Math.floor(hash01(`${id}#${pool[0]}`) * n)
  const k = hash01(`${id}#${t.toFixed(2)}#move`)
  return pool[k < 0.55 ? own : (own + 1 + Math.floor(((k - 0.55) / 0.45) * (n - 1))) % n]!
}
/** The shot a man is in at `now`: the nearest of his releases, or null. `u` s from it, `at` that moment of the move (a rushed load runs quicker). */
export function shotAt(list: readonly PlannedShot[] | undefined, now: number): { u: number; t: number; move: ShotMove; at: number; from?: number } | null {
  let best: { u: number; t: number; move: ShotMove; at: number; from?: number } | null = null
  for (const s of list ?? []) {
    const u = now - s.t, [a, b] = spanOf(s.move), at = u < 0 ? u / (s.rush ?? 1) : u
    if (at > a && at < b && (!best || Math.abs(u) < Math.abs(best.u))) best = { u, t: s.t, move: s.move, at, ...(s.from !== undefined ? { from: s.from } : {}) }
  }
  return best
}
