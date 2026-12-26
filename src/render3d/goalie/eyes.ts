/** Where a goalie looks, from him: round (rad), how far off and how high (ft). */
interface Spot { yaw: number; far: number; y: number }
/** What a goalie's eyes are on: the puck, and his head goes round to it when it is suddenly somewhere else (a faceoff after a whistle). */
export interface Eyes { /** The puck in the rink, last picture (ft). */ puck: { x: number; y: number; z: number }; at: Spot; from: (Spot & { for: number }) | null; s: number; /** The puck went by him faster than his neck turns: he is still coming round to it. */ late: boolean }

/** No puck in play goes further than this between two pictures: this much, and so much a second (ft, ft/s); and no higher or lower than that. */
const JUMP = { ft: 4, fts: 260, up: 1, ups: 100 } as const
/** How long a head takes to go round to it: this, and so much for each radian (s). */
const TURN = { s: 0.18, rad: 0.16 } as const

/** A neck turns this fast at most (rad/s), and comes to rest on what it was behind in about so long (s). */
const NECK = { rate: 8, rest: 0.06 } as const

/**
 * The puck where his eyes have it, in his own frame. `puck`: where it is in the rink; `sees`: the same from him; `dt`: seconds of play
 * since the last picture (0 = the clock stands, or was moved: then he looks straight at it).
 */
export function eyesOn(was: Eyes | undefined, puck: { x: number; y: number; z: number }, sees: readonly [number, number, number], dt: number): { eyes: Eyes; at: [number, number, number] } {
  const to: Spot = { yaw: Math.atan2(sees[0], sees[2]), far: Math.hypot(sees[0], sees[2]), y: sees[1] }
  const eyes: Eyes = { puck: { x: puck.x, y: puck.y, z: puck.z }, at: to, from: null, s: 0, late: false }, straight = { eyes, at: [sees[0], sees[1], sees[2]] as [number, number, number] }
  if (!was) return straight
  const gone = Math.hypot(puck.x - was.puck.x, puck.z - was.puck.z), up = Math.abs(puck.y - was.puck.y)
  if (dt <= 0 && gone > 0.5) return straight
  let from = was.from, s = was.s + Math.max(0, dt)
  if (dt > 0 && (gone > JUMP.ft + JUMP.fts * dt || up > JUMP.up + JUMP.ups * dt)) { from = { ...was.at, for: TURN.s + TURN.rad * Math.abs(to.yaw - was.at.yaw) }; s = dt }
  // (a puck going wide goes by his mask at 30 rad/s: the short way round after it, as fast as a neck goes)
  const turned = (yaw: number): number => {
    const left = Math.atan2(Math.sin(yaw - was.at.yaw), Math.cos(yaw - was.at.yaw)), most = NECK.rate * Math.max(0, dt)
    if (!was.late && Math.abs(left) <= most) return yaw
    const by = Math.max(-most, Math.min(most, was.late ? left * (1 - Math.exp(-Math.max(0, dt) / NECK.rest)) : left)), now = was.at.yaw + by
    eyes.late = Math.abs(left - by) > 0.01
    return eyes.late ? Math.atan2(Math.sin(now), Math.cos(now)) : yaw
  }
  const look = (at: Spot): { eyes: Eyes; at: [number, number, number] } => { eyes.at = at; return { eyes, at: [Math.sin(at.yaw) * at.far, at.y, Math.cos(at.yaw) * at.far] } }
  if (!from || s >= from.for) { const yaw = turned(to.yaw); return eyes.late ? look({ ...to, yaw }) : straight }
  // (from one side to the other he looks round in front of him, never behind; and how far off it is comes with it, his eyes being ahead of
  // his feet: after a puck that lay by his pads the way to a far one was another one at once)
  const u = s / from.for, k = u * u * (3 - 2 * u), mix = (a: number, b: number): number => a + (b - a) * k
  eyes.from = from; eyes.s = s
  return look({ yaw: turned(mix(from.yaw, to.yaw)), far: mix(from.far, to.far), y: mix(from.y, to.y) })
}
