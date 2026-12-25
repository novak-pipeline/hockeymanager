/**
 * Round other people, early. The engine keeps its own men apart; the ones only the drawing moves (a man on his way off, the
 * officials) skated straight through whoever was there. They look ahead as a skater does: whom do I meet within a second or so
 * if we both go on like this, and how near? Then they bend their path by just enough, the sooner the gentler. Pure math.
 */
/** `room` = how much he leaves this one (ft), if not the usual; only as they pass, never pushed off him where both stand. `path` = where the play has him over the next second or so (seconds from now), if it is known: men curl, a straight guess is wrong. */
export interface OnIce { x: number; z: number; vx: number; vz: number; path?: ReadonlyArray<{ t: number; x: number; z: number }>; room?: number }

export const WAY_ROUND = {
  /** How far ahead he looks (s). */
  aheadS: 1.3,
  /** Between two men's middles as they pass (ft): shoulders do not touch. */
  roomFt: 2.8,
  /** The most he goes out of his way (ft/s). */
  most: 13,
} as const

/** How near `me`, going (vx, vz), comes to him within the time he looks ahead, when, and how fast they pass. */
function meeting(me: OnIce, vx: number, vz: number, o: OnIce): { miss: number; t: number; side: number; u: number; ux: number; uz: number } {
  const best = { miss: Infinity, t: 0, side: 0, u: 0, ux: 0, uz: 0 }
  let ta = 0, ox = o.x, oz = o.z
  const step = (tb: number, bx: number, bz: number): void => {
    const s = tb - ta
    if (s < 1e-3) return
    const rx = me.x + vx * ta - ox, rz = me.z + vz * ta - oz, ux = vx - (bx - ox) / s, uz = vz - (bz - oz) / s, u = Math.hypot(ux, uz)
    const dt = u > 0.5 ? Math.max(0, Math.min(s, -(rx * ux + rz * uz) / (u * u))) : 0
    const miss = Math.hypot(rx + ux * dt, rz + uz * dt)
    if (miss < best.miss - 1e-6) Object.assign(best, { miss, t: ta + dt, side: u > 0.5 ? (rx * -uz + rz * ux) / u : 0, u, ux, uz })
    ta = tb; ox = bx; oz = bz
  }
  if (o.path?.length) for (const q of o.path) step(Math.min(q.t, WAY_ROUND.aheadS), q.x, q.z)
  else step(WAY_ROUND.aheadS, o.x + o.vx * WAY_ROUND.aheadS, o.z + o.vz * WAY_ROUND.aheadS)
  return best
}

/**
 * What to add to his speed (ft/s) so he passes everybody with room to spare. `me` carries the speed he WANTS, not the one he has: from
 * that one the pull to his goal takes half of the room away again. He weighs going left or right of each man in his way and takes the
 * smallest swerve that is clear of them all (added up, the pushes of two men side by side cancel, and he went between them).
 * `side` = the way he goes when it is all the same (1 = to his right, everybody's habit).
 */
export function wayRound(me: OnIce, others: ReadonlyArray<OnIce>, room: number = WAY_ROUND.roomFt, side: 1 | -1 = 1): { x: number; z: number } {
  const ways: Array<{ x: number; z: number }> = []
  for (const o of others) {
    const m = meeting(me, me.vx, me.vz, o), wide = o.room ?? room
    if (m.miss >= wide) continue
    if (m.t < 0.05 || m.u < 0.5) {
      if (o.room) continue
      // (on top of him already, or going away from him: apart, gently)
      const rx = me.x - o.x, rz = me.z - o.z, d = Math.hypot(rx, rz), push = (room - d) * 1.5
      ways.push(d > 1e-3 ? { x: (rx / d) * push, z: (rz / d) * push } : { x: side * push, z: 0 })
      continue
    }
    for (const s of [side, -side]) {
      const by = (s * wide - m.side) / Math.max(0.1, m.t)
      ways.push({ x: (-m.uz / m.u) * by, z: (m.ux / m.u) * by })
    }
  }
  // (hemmed in, neither side of any one man may do: any way out, then)
  if (ways.length > 2) for (let a = 0; a < 8; a++) for (const v of [5, 10]) ways.push({ x: Math.cos((a * Math.PI) / 4) * v, z: Math.sin((a * Math.PI) / 4) * v })
  let best = { x: 0, z: 0 }, least = Infinity
  for (const w of ways) {
    const l = Math.hypot(w.x, w.z), k = l > WAY_ROUND.most ? WAY_ROUND.most / l : 1
    const x = w.x * k, z = w.z * k
    let cost = l * k
    for (const o of others) cost += 10 * Math.max(0, (o.room ?? room) * 0.95 - meeting(me, me.vx + x, me.vz + z, o).miss)
    if (cost < least - 1e-6) { least = cost; best = { x, z } }
  }
  return best
}

/**
 * One step of a man on his way off: from the speed he has (`v`, changed here) toward the spot at `speed`, no harder than `accel` pushes
 * him, slower as he nears it or he would swing round and round it. `by` = what he goes out of his way (wayRound).
 */
export function leaveStep(v: { x: number; z: number }, dx: number, dz: number, speed: number, accel: number, dt: number, round: (wx: number, wz: number) => { x: number; z: number }): void {
  const d = Math.hypot(dx, dz), want = d < 1e-3 ? 0 : Math.min(speed, 8 + Math.sqrt(accel * d)) / d, by = round(dx * want, dz * want)
  const ax = dx * want + by.x - v.x, az = dz * want + by.z - v.z, k = Math.min(1, (accel * dt) / Math.max(1e-6, Math.hypot(ax, az)))
  v.x += ax * k; v.z += az * k
}

/** Where along the boards he climbs over: as near `x` as leaves `apart` ft to everybody else who is at them. */
export function doorSpot(x: number, taken: readonly number[], apart: number): number {
  const free = (at: number): boolean => taken.every((q) => Math.abs(q - at) >= apart - 1e-6)
  if (free(x)) return x
  return taken.flatMap((q) => [q - apart, q + apart]).filter(free).sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0] ?? x
}
