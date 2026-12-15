/** Whistle choreography in playback seconds. Targets are feet from the shoulder, in the caller's frame. */
import { playAbsT, type GameStream } from '@domain'
import { Vector3 } from 'three'
import type { AthleteRig } from './athlete'

export interface Call { t: number; kind: 'goal' | 'line' | 'penalty'; name: string; end: number }
export function officialCalls(stream: GameStream): Call[] {
  const calls: Call[] = []
  for (const e of stream) {
    if (e.type === 'goal') calls.push({ t: playAbsT(e), kind: 'goal', name: '', end: Math.sign(e.pos.x) })
    if (e.type === 'penalty') calls.push({ t: playAbsT(e), kind: 'penalty', name: e.infraction.toLowerCase().replace(/[^a-z]/g, ''), end: 0 })
    if (e.type === 'whistle' && (e.reason === 'icing' || e.reason === 'offside'))
      calls.push({ t: playAbsT(e), kind: 'line', name: e.reason, end: 0 })
  }
  return calls
}

type Reach = [side: number, up: number, forward: number]
const ease = (t: number): number => {
  const x = Math.max(0, Math.min(1, t))
  return x * x * (3 - 2 * x)
}
export function signalDuration(c: Call): number {
  return c.kind === 'penalty' ? 3.4 : 2.25
}

export function signal(c: Call, time: number, helmet: boolean) {
  const t = time - c.t
  const duration = signalDuration(c)
  if (t < 0 || t >= duration) return null
  const weight = ease(t / 0.38) * ease((duration - t) / 0.38)
  const down = c.kind === 'goal' ? 1 : c.kind === 'line' ? 0 : ease((t - 1.18) / 0.55)
  const beat = ease((t - 1.85) / 0.48)
  let right: Reach = [0, -0.18, 3]
  let left: Reach | undefined
  let point = false
  switch (c.name) {
    default: point = c.kind === 'penalty'; break
    case 'hooking':
      right = [-0.3, -0.65, 1.95 - beat]
      left = [-0.35, -0.25, 1.85 - beat]
      break
    case 'tripping': right = [0.15 - beat * 0.7, -1.95, 0.85]; break
    case 'slashing':
      left = [-0.9, -0.8, 1.35]
      right = [0.65, 0.55 - 1.12 * beat, 1.32]
      break
    case 'highsticking':
      right = [0.2, 0.95, 1.35]
      left = [-0.85, -0.34, 1.38]
      break
    case 'roughing': right = [-0.12, 0.15, 1.3 + beat * 1.5]; break
    case 'interference':
      right = [1.25, 0.03, 1.1]
      left = [-1.25, 0.03, 0.78]
      break
    case 'holding':
      right = [0.85, -0.5, 1.25]
      left = [-0.51, -0.64, 1.23]
      break
  }
  if (helmet && c.name === 'interference') {
    right = [1.03, -0.32, 1.68]
    left = [-1.03, -0.34, 1.42]
  } else if (helmet && left) {
    right[2] += 1.02
    left[2] += 0.9
  }
  if (helmet && c.name === 'tripping') right = [-0.2, -1.35, 1.72]
  const raised = 1 - down
  // A bent elbow brings the hand in front of the visor in first person.
  const high: Reach = helmet ? [-0.04, 0.67, 1.92] : [-0.15, 3, 0.22]
  right = [right[0] * down + high[0] * raised, right[1] * down + high[1] * raised, right[2] * down + high[2] * raised]
  return { point, weight, raised, right, left, down }
}

export function gesture(rig: AthleteRig, yaw: number, s: NonNullable<ReturnType<typeof signal>>): void {
  function reach(h: 'R' | 'L', [x, y, z]: Reach, w: number): void {
    if (!w) return
    const bones = [rig.bones[`upperarm_${h}`], rig.bones[`forearm_${h}`], rig.bones[`hand_${h}`]]
    const rest = bones.map(b => b.quaternion.clone())
    const goal = bones[0]!.getWorldPosition(new Vector3())
    goal.x += Math.cos(yaw) * x + Math.sin(yaw) * z
    goal.y += y
    goal.z += Math.cos(yaw) * z - Math.sin(yaw) * x
    rig.reachHand(h, goal)
    bones.forEach((b, i) => b.quaternion.slerp(rest[i]!, 1 - w))
    bones[0]!.updateMatrixWorld(true)
  }
  reach('R', s.right, s.weight)
  if (s.left) reach('L', s.left, s.weight * s.down)
}
