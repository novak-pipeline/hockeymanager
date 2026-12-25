/** Whistle choreography in playback seconds. Targets are feet from the shoulder, in the caller's frame. */
import { playAbsT, type GameStream } from '@domain'
import { penaltySignalS } from '../render2d/broadcast/replayPackage'
import { Vector3 } from 'three'
import type { AthleteRig } from './athlete'

export interface Call { t: number; kind: 'goal' | 'line' | 'penalty'; name: string; end: number; offender?: string; delay?: number; /** A penalty in a short stoppage: this long, without the point to the box. */ shortS?: number }
export function officialCalls(stream: GameStream): Call[] {
  const calls: Call[] = []
  let delayed: number | undefined
  let lastDrop = -Infinity
  for (const e of stream) {
    if (e.type === 'frame') {
      if (e.delayedOffside) delayed ??= playAbsT(e)
      else if (delayed !== undefined) {
        calls.push({ t: delayed, kind: 'line', name: 'washout', end: 0, delay: playAbsT(e) - delayed })
        delayed = undefined
      }
      continue
    }
    if (e.type === 'whistle' && e.reason === 'offside' && delayed !== undefined) {
      calls.push({ t: delayed, kind: 'line', name: 'offside', end: 0, delay: playAbsT(e) - delayed })
      delayed = undefined
      continue
    }
    if (e.type === 'whistle' || e.type === 'periodEnd' || e.type === 'goal' || e.type === 'penalty') delayed = undefined
    if (e.type === 'faceoff') for (const c of calls) if (c.kind === 'penalty' && c.t > lastDrop) {
      const s = penaltySignalS(playAbsT(e) - c.t)
      if (s < penaltySignalS(Infinity)) c.shortS = s
    }
    if (e.type === 'faceoff') lastDrop = playAbsT(e)
    if (e.type === 'goal') calls.push({ t: playAbsT(e), kind: 'goal', name: '', end: Math.sign(e.pos.x) })
    if (e.type === 'penalty') calls.push({ t: playAbsT(e), kind: 'penalty', offender: e.player, name: e.infraction.toLowerCase().replace(/[^a-z]/g, ''), end: 0 })
    if (e.type === 'whistle' && (e.reason === 'icing' || e.reason === 'offside'))
      calls.push({ t: playAbsT(e), kind: 'line', name: e.reason, end: 0 })
  }
  // A whistle supersedes a tag-up that cleared on the same frame.
  return calls.filter((c, i) => c.name !== 'washout' || (calls[i+1]?.t ?? Infinity) > c.t + (c.delay ?? 0) + 0.1)
}

import type { signal } from './signalMotion'
export { signal, signalDuration } from './signalMotion'

export function gesture(rig: AthleteRig, yaw: number, s: NonNullable<ReturnType<typeof signal>>): void {
  function reach(h: 'R' | 'L', [x, y, z]: [number, number, number], w: number): void {
    if (!w) return
    const bones = [rig.bones[`upperarm_${h}`], rig.bones[`forearm_${h}`], rig.bones[`hand_${h}`]]
    const rest = bones.map(b => b.quaternion.clone())
    const goal = bones[0]!.getWorldPosition(new Vector3())
    goal.x += Math.cos(yaw) * x + Math.sin(yaw) * z
    goal.y += y
    goal.z += Math.cos(yaw) * z - Math.sin(yaw) * x
    if (h === 'R' && s.shin) {
      const knee = rig.bones.shin_R.getWorldPosition(new Vector3())
      knee.y -= 0.32
      goal.lerp(knee, s.shin)
    }
    if (h === 'R' && s.elbow) goal.lerp(rig.bones.forearm_L.getWorldPosition(new Vector3()), s.elbow)
    rig.reachHand(h, goal)
    bones.forEach((b, i) => b.quaternion.slerp(rest[i]!, 1 - w))
    bones[0]!.updateMatrixWorld(true)
  }
  if (s.left) reach('L', s.left, s.weight * s.leftWeight)
  reach('R', s.right, s.weight)
}
