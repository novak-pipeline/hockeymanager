/** Schedule box occupancy once, on playback time, from the stopped game clock. */
import { playAbsT, type GameStream } from '@domain'
import { boxSpot, BOX_CX, type BenchLook } from './benchPeople'

type Side = 'home' | 'away'
export interface Stay {
  id: string
  side: Side
  t: number
  end: number
  minutes: number
  seat: number
  early: boolean
  /** Game-clock second his penalty starts to run (later than the call with two others running). */
  from: number
  expiry: number
}

export function boxSchedule(stream: GameStream, side: ReadonlyMap<string, Side>): Stay[] {
  const clock = (e: { period: number; t: number }): number => (e.period - 1) * 1200 + e.t
  const frames = stream.filter(e => e.type === 'frame')
  const stays: Stay[] = []
  // (playback second of a game-clock second after the event at playback `t`)
  const endOf = (expiry: number, t: number, live: boolean, left: number): number => {
    const frame = frames.find(f => clock(f) >= expiry)
    return frame ? playAbsT(frame) - (clock(frame) - expiry) : live ? Infinity : t + left
  }
  for (const e of stream) {
    if (e.type === 'goal' && e.strength === 'pp') {
      const scoring = side.get(e.scorer)
      const now = clock(e)
      const minor = stays.find(p => p.side !== scoring && p.minutes <= 2 && p.from <= now && p.t < playAbsT(e) && p.end > playAbsT(e))
      if (scoring && minor) {
        minor.end = playAbsT(e)
        minor.early = true
        // (the man who was waiting for a clock starts his now)
        const next = stays.filter(p => p.side === minor.side && p.minutes <= 2 && p.from > now).sort((a, b) => a.from - b.from)[0]
        if (next) {
          const left = next.expiry - next.from
          next.from = now
          next.expiry = now + left
          next.end = endOf(next.expiry, playAbsT(e), e.playT !== undefined, left)
        }
      }
    }
    if (e.type !== 'penalty') continue
    const team = side.get(e.player)
    if (!team) continue
    const t = playAbsT(e)
    const from = clock(e) + (e.waitS ?? 0)
    const expiry = from + e.minutes * 60
    const end = endOf(expiry, t, e.playT !== undefined, expiry - clock(e))
    const seat = stays.some(p => p.side === team && p.end > t && p.seat === 0) ? 1 : 0
    stays.push({ id: e.player, side: team, minutes: e.minutes, t, end, seat, early: false, from, expiry })
  }
  return stays
}

const ramp = (x: number): number => {
  const u = Math.min(1, Math.max(0, x))
  return u * u * (3 - 2 * u)
}

export function crossing(p: Stay, t: number): boolean {
  return t >= p.end && t < p.end + (p.early ? 1.85 : 0.85)
}

/** Sitting down in the box (s since he came through the door): a stride in as he turns round, down on the bench, a look up at the clock. */
export const SIT_DOWN = { in: 0.65, sitAt: 0.35, sit: 0.75, clockAt: 1, clock: 0.45, clockTo: 2.6, up: 0.5 } as const

/** `since`: s since he came in (left out: he has been there a while). */
export function boxPose(p: Stay, t: number, yaw: number, since = Infinity) {
  const left = p.end - t
  const seat = boxSpot(p.side, p.seat)
  const S = SIT_DOWN
  const coming = since >= 0 ? 1 - ramp(since / S.in) : 0
  const rise = Math.max(ramp((p.early ? -left : 1.25 - left) / 0.55), since >= 0 ? 1 - ramp((since - S.sitAt) / S.sit) : 0)
  const step = Math.max(ramp((p.early ? -left - 0.35 : 0.8 - left) / 0.8), coming)
  // (the clock hangs over centre ice)
  const clock = since >= 0 ? ramp((since - S.clockAt) / S.clock) * (1 - ramp((since - S.clockTo) / S.clock)) * (1 - step) : 0
  const watch = Math.max(-0.95, Math.min(0.95, yaw)) * (1 - step)
  const exit = ramp((-left - (p.early ? 1 : 0)) / 0.85)
  const x = seat.x + (BOX_CX[p.side] - seat.x) * step
  const z = seat.z + 2.7 * step + 5.5 * exit
  const look: BenchLook = {
    clip: 'bench_standup', at: 1.33 * rise, dy: -0.6 * exit,
    lean: 0.08 + (p.early ? 0 : 0.34 * ramp((8 - left) / 6)) * (1 - rise),
    yaw: Math.PI * coming, headYaw: watch + (Math.atan2(-x, -z) - watch) * clock,
    headPitch: -0.1 - S.up * clock, stick: 'held', standing: rise > 0.5,
  }
  return { x, z, look }
}

/** To the box (ft/s): a man led by a linesman, one who goes by himself, the most when the faceoff is near, and in through the door. */
export const TO_BOX = { led: 10, alone: 14, most: 21, door: 8 } as const

/**
 * Where a man sent off skates to now, and how fast. He comes in along the boards and turns in square to the door: straight at it, he ran
 * past and through the boards beside it. `line` = as near the boards as he skates (ft from the middle), `leftS` = until play goes on.
 */
export function toBox(x: number, z: number, doorX: number, line: number, inside: number, led: boolean, leftS: number): { x: number; z: number; speed: number } {
  const off = Math.abs(x - doorX), deep = -z - line
  if (deep > 0.5 ? off < 2 : deep > -0.6 && off < 1) return { x: doorX, z: -inside, speed: TO_BOX.door }
  const need = (Math.hypot(x - doorX, z + line) + inside - line) / Math.max(0.5, leftS - 1.5)
  return { x: doorX, z: -line + Math.min(7, Math.max(0, off - 0.7) * 0.6), speed: Math.min(TO_BOX.most, Math.max(led ? TO_BOX.led : TO_BOX.alone, need)) }
}
