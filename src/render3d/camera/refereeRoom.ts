/**
 * The referee alone in his picture: while he signals a penalty the other officials keep away from him and out of
 * what the lens sees, before him and behind (a linesman walked past behind the raised arm). Where each of them goes is
 * chosen once, when the call starts, and held. Pure (no THREE); world feet.
 */
import { boardsRoom } from '../rinkShape'
import type { Spot } from './clearLine'
import { faceSide, manPose, outward } from './directorCams'

/** `ft`: how far from him they stay; `half`: half the picture's width per ft from the lens, with room for a man; `passFt`: no nearer to him on the way. */
export const REFEREE_ROOM = { ft: 15, half: 0.4, manFt: 2.5, passFt: 7, lensFt: 24 } as const

/** Where the close-up of the referee at `him` opens from, facing `facing` (directorCams 'man', its first picture). */
export function refereeLens(him: Spot, facing: number): Spot {
  const p = manPose(him.x, him.z)
  const a = him.z < -28 ? outward(facing, 0.6) : faceSide(Math.atan2(p.px - p.lx, p.pz - p.lz), facing)
  return { x: him.x + Math.sin(a) * REFEREE_ROOM.lensFt, z: him.z + Math.cos(a) * REFEREE_ROOM.lensFt }
}

/** Is a man at `p` in the picture (or right by the lens)? */
export function inHisPicture(p: Spot, him: Spot, lens: Spot): boolean {
  const d = Math.hypot(him.x - lens.x, him.z - lens.z) || 1
  const [ux, uz] = [(him.x - lens.x) / d, (him.z - lens.z) / d]
  const along = (p.x - lens.x) * ux + (p.z - lens.z) * uz
  const off = Math.abs((p.x - lens.x) * uz - (p.z - lens.z) * ux)
  return along > -3 && off < Math.max(0, along) * REFEREE_ROOM.half + REFEREE_ROOM.manFt
}

/**
 * Where an official now at `from`, wanted at `to`, goes while the referee at `him` signals: `to` itself when that and
 * the way there are clear, else the nearest place out of the picture with a clear way to it. `views`: him and the lens
 * where he is now and where he comes to a stop (he glides on while he signals, and the picture goes with him).
 */
export function roomForReferee(from: Spot, to: Spot, views: ReadonlyArray<{ him: Spot; lens: Spot }>): Spot {
  const R = REFEREE_ROOM
  const seen = (p: Spot): boolean => views.some((v) => inHisPicture(p, v.him, v.lens))
  const off = (p: Spot): number => Math.min(...views.map((v) => Math.hypot(p.x - v.him.x, p.z - v.him.z)))
  const wasIn = seen(from)
  const cost = (q: Spot): number => {
    if (boardsRoom(q.x, q.z) < 2) return Infinity
    let c = 0.6 * Math.hypot(q.x - from.x, q.z - from.z) + 0.25 * Math.hypot(q.x - to.x, q.z - to.z)
    if (seen(q)) c += 200
    c += 12 * Math.max(0, R.ft - off(q))
    // (the way there: out of the picture if he starts outside it, by the short way if he starts in it, and never past the man)
    for (let k = 1; k <= 8; k++) {
      const p = { x: from.x + ((q.x - from.x) * k) / 8, z: from.z + ((q.z - from.z) * k) / 8 }
      if (seen(p)) c += wasIn ? 4 : 25
      if (off(p) < R.passFt && off(p) < off(from)) c += 30
    }
    return c
  }
  let best = to
  let low = cost(to)
  // (nothing wrong with where he is going)
  if (low < 200 && !wasIn && low <= 0.6 * Math.hypot(to.x - from.x, to.z - from.z) + 1e-6) return to
  const tries: Spot[] = [from]
  for (const about of [...views.map((v) => v.him), from]) for (const r of [6, 12, 16, 22, 30, 40]) for (let a = 0; a < 16; a++) tries.push({ x: about.x + Math.sin((a * Math.PI) / 8) * r, z: about.z + Math.cos((a * Math.PI) / 8) * r })
  for (const q of tries) {
    const c = cost(q)
    if (c < low) { low = c; best = q }
  }
  return best
}
