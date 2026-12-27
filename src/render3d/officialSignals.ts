/** Whistle choreography in playback seconds. Targets are feet from the shoulder, in the caller's frame. */
import { playAbsT, type GameStream } from '@domain'
import { penaltyCalls, penaltySignalS } from '../render2d/broadcast/replayPackage'
import { Vector3 } from 'three'
import type { AthleteRig } from './athlete'

export interface Call { t: number; /** The whistle, when his sign comes later than that (a penalty: the foul is looked at first). */ whistle?: number; /** Until then the wide camera stays on this man (the one fouled, when the foul is on the tape), not on the referee. */ look?: { until: number; at: string | null }; kind: 'goal' | 'line' | 'penalty'; name: string; end: number; offender?: string; delay?: number; /** A penalty in a short stoppage: this long, without the point to the box. */ shortS?: number }
/** A delayed call can come half a minute after the foul: by then the man fouled is anywhere, and the wide camera goes to the referee as before. */
const FOUL_FRESH_S = 5
export function officialCalls(stream: GameStream): Call[] {
  const calls: Call[] = []
  let delayed: number | undefined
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
    if (e.type === 'goal') calls.push({ t: playAbsT(e), kind: 'goal', name: '', end: Math.sign(e.pos.x) })
    const pen = e.type === 'penalty' ? penaltyCalls(stream).get(e) : undefined
    if (e.type === 'penalty' && pen) calls.push({ t: pen.signAt, whistle: pen.at, look: { until: pen.cutAt, at: pen.foul && pen.at - pen.foul.at < FOUL_FRESH_S ? pen.foul.on : null }, ...(pen.signS < penaltySignalS(Infinity) ? { shortS: pen.signS } : {}), kind: 'penalty', offender: e.player, name: e.infraction.toLowerCase().replace(/[^a-z]/g, ''), end: 0 })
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
