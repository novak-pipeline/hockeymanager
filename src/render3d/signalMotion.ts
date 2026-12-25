/** Shoulder-relative targets in feet, timed from the start of the call. */
import { penaltySignalS } from '../render2d/broadcast/replayPackage'
import type { Fingers } from './officialHands'
import type { Call } from './officialSignals'

type Reach = [side: number, up: number, forward: number]
const ease = (t: number): number => {
  const x = Math.max(0, Math.min(1, t))
  return x * x * (3 - 2 * x)
}
const mix = (a: Reach, b: Reach, k: number): Reach =>
  [a[0] + (b[0]-a[0])*k, a[1] + (b[1]-a[1])*k, a[2] + (b[2]-a[2])*k]

/** Where a line change comes over the boards (world ft: the benches are on +z). */
const CHANGE_LANE = { x: 48, z: 24 } as const
/**
 * How gladly a referee at (x, z) makes the call at (gx, gz), smaller first: the nearer one, but not one standing at the
 * benches when it is a penalty: the change came over the boards onto him and nobody saw his arm.
 */
export function callerCost(kind: Call['kind'], x: number, z: number, gx: number, gz: number): number {
  const lane = kind === 'penalty' && z > CHANGE_LANE.z && Math.abs(x) < CHANGE_LANE.x
  return Math.hypot(x - gx, z - gz) + (lane ? 200 : 0)
}

export function signalDuration(c: Call): number {
  return c.kind === 'penalty' ? c.shortS ?? penaltySignalS(Infinity) : 2.25 + (c.delay ?? 0)
}

export function signal(c: Call, time: number, helmet: boolean) {
  const t = time - c.t
  const duration = signalDuration(c)
  if (t < 0 || t >= duration) return null
  const weight = ease(t / 0.38) * ease((duration - t) / (c.shortS ? 0.2 : 0.38))
  const penalty = c.kind === 'penalty'
  const wash = c.name === 'washout' || c.name === 'nogoal'
  const goal = c.kind === 'goal' && !wash
  const after = t - (c.delay ?? 0)
  const down = goal || (wash && !c.delay) ? 1 : ease((after - (penalty ? 1.04 : c.delay ? 0 : 0.85)) / 0.41)
  const box = penalty && !c.shortS ? ease((t - (c.name === 'boarding' ? 2.5 : 2.64)) / 0.32) : 0
  // Two quick strokes with a slower recovery between contacts.
  const u = t - 1.46
  const hit = (x: number) => ease(x / 0.19) * (1 - ease((x - 0.26) / 0.25))
  const beat = hit(u) + hit(u - 0.55)
  const snap = ease(u / 0.31) - 0.07 * ease((u - 0.34) / 0.24)
  const spin = 4 * Math.PI * ease(u / 1.08)
  let right: Reach = [0, -0.18, 3]
  let left: Reach | undefined
  let point = box > 0
  let pitch = -0.6
  let yaw = 0.12
  const high: Reach = helmet ? [-0.14, 0.87, 1.95] : [-0.15, 3, 0.22]
  if (wash) {
    yaw += 0.72*ease((after-0.34)/0.4)
    const out = ease((after - 0.36) / 0.32) - 0.06 * ease((after - 0.75) / 0.26)
    right = mix([1,-0.76,1.3], [-2.7,-0.25,0.45], out)
    left = mix([-1,-0.92,1], [2.7,-0.25,0.45], out)
  } else if (goal) {
    right = mix([0.1,-0.75,0.8], [0,-0.18,3], ease((t-0.22)/0.25))
    pitch = -0.16
  } else switch (c.name) {
    case 'offside': right = [-0.24,-1.6,2]; break
    case 'icing':
    case 'interference': {
      const cross = c.kind === 'line' ? ease((t-1.21)/0.34) : snap
      right = [0.16+cross, -0.65+0.84*cross, 1.56]
      left = [-0.16-cross, -0.65+0.84*cross, 1.12]
      break
    }
    case 'hooking':
      right = [0.27-0.48*beat,-0.68,2.08-beat]
      left = [-0.58-0.48*beat,-0.17,2.04-beat]
      break
    case 'tripping':
      right = [-0.95+0.83*snap,-2.3,0.44]
      pitch = -1.42
      break
    case 'slashing':
      left = [-1,-0.83,1.36]
      right = [0.9,0.47-1.19*beat,1.28]
      break
    case 'highsticking':
      right = [0.42,0.07+1.08*snap,1.42]
      left = [-0.78,-0.54+1.08*snap,1.44]
      pitch = 0.04
      break
    case 'roughing': yaw += 1.06*snap; pitch = -0.29; right = [-0.22-2.54*snap,-0.52+0.62*snap,1.1-0.85*snap]; break
    case 'holding':
    case 'holdingthestick': {
      const stick = c.name === 'holdingthestick' ? ease((u-0.53)/0.26) : 0
      right = mix([-0.24+0.91*snap,-0.57,1.19],[0.25,-0.9,1.7],stick)
      left = mix([-0.77,-0.52,1.42],[-0.79,0.04,1.56],stick)
      break
    }
    case 'crosschecking':
      right = [0,-0.27+0.32*beat,0.89+1.51*beat]
      left = [...right]
      break
    case 'boarding':
      left = [-0.49,-0.36,1.53]
      right = [-0.61+1.05*snap,-0.36,1.52]
      break
    case 'charging':
      right = [0.6,-0.43+0.36*Math.cos(spin),1.4+0.38*Math.sin(spin)]
      left = [-0.6,-0.43-0.36*Math.cos(spin),1.4-0.38*Math.sin(spin)]
      break
    case 'elbowing':
      left = [-0.88,0.26,1.16]
      right = [1.1,-1.26+0.62*beat,0.89]
      break
    case 'delayofgame':
      right = [-0.62,-0.95+2.07*snap,1.16+0.55*Math.sin(Math.PI*snap)]
      pitch = -0.04
      break
    case 'unsportsmanlike':
    case 'unsportsmanlikeconduct':
      right = [0.56,-0.98+0.63*snap,1.44]
      left = [-1,0,1.43]
      break
    case 'misconduct':
    case 'gamemisconduct':
      right = [-0.73+0.64*snap,-1.62,0.2]
      left = [-right[0],-1.62,0.2]
      pitch = -1
      break
    case 'penaltyshot':
      right = [0.58,0.32+1.98*snap,helmet ? 1.41 : 1.24-snap]
      left = [-0.58,right[1],right[2]]
      pitch = 0.81
      break
    // No guessed hand signs for unnamed minors, fights or bench calls.
    default: point = true
  }
  if (helmet && penalty && c.name !== 'tripping') {
    right[2] += 0.49
    if (left) left[2] += 0.49
  }
  // Whistle hand comes away before the report.
  const whistle = goal ? 1-ease((t-0.2)/0.25) : penalty ? ease((t-0.55)/0.32)*(1-down) : 0
  const leftWeight = Math.max(whistle, left ? down*(1-box) : 0)
  if (whistle || left) left = mix(left ?? [0,-1.9,0.5], [-0.54,0.48,helmet ? 1.54 : 0.84], left ? whistle : 1)
  right = mix(mix(high, right, down), [0,-0.32,2.85], box)
  const rightHand: Fingers = goal || point || c.name === 'offside' ? 'point'
    : wash || c.name === 'icing' ? 'open' : 'fist'
  const leftHand: Fingers = whistle > .2 || (penalty && leftWeight > .1) ? 'fist' : 'open'
  return { rightHand, leftHand, yaw: down*(yaw*(1-box)+0.12*box)+0.22*(1-down),
    shin: c.name === 'tripping' ? (helmet ? 0.5 : 1)*snap*(1-box) : 0,
    elbow: c.name === 'elbowing' ? beat : 0,
    point, weight, raised: c.name === 'icing' ? 1 : 1-down, right, left, down, leftWeight,
    pitch: 0.37*(1-down) + down*(pitch*(1-box)-0.24*box),
    lean: weight * (0.04*Math.sin(4*t) + (c.name === 'tripping' ? (helmet ? 0.22 : 0.74)*snap : 0.05*beat)*(1-box)) }
}
