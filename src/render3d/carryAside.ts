/**
 * How far a carrier stands off to the side of his puck (the renderer's carryAside), as numbers only: one step of it. With a man near he
 * gives the wide stand up, once, and takes it again only when he has been clear for a while (Max, 2026-12-25: he rocked as if dodging the
 * man: the stand followed the distance to him, 2 ft out and back as the gap went from 6 to 9 ft and back again).
 */
export const CARRY_ASIDE = {
  /** He stands off until the puck's middle is `ft` on his forehand side: at most `maxFt`, at `ftS`, eased over `tauS`. */
  ft: 2.6, maxFt: 2.2, ftS: 2.5, tauS: 0.3,
  /** The middle of the puck's swing, over this long (s): longer than one swing, or he follows the puck across. */
  midS: 1.2,
  /** None of it with a man at the first, all of it at the second (ft); back only after `clearS` with nobody inside `clearFt`. */
  foeFt: [6, 9] as [number, number], clearFt: 13, clearS: 0.8,
}
export interface Aside { s: number; mid: number; free: number; clear: number }
export const newAside = (): Aside => ({ s: 0, mid: CARRY_ASIDE.ft, free: 1, clear: 0 })

/** One step: `x` where the puck is on his forehand side (ft; null = he has not got it), `foe` the nearest man now or in a moment. Gives the new `s` before the room there is. */
export function asideStep(m: Aside, x: number | null, foe: number, dt: number): number {
  const C = CARRY_ASIDE
  const fresh = m.s === 0 && m.mid === C.ft
  const free = Math.min(1, Math.max(0, (foe - C.foeFt[0]) / (C.foeFt[1] - C.foeFt[0])))
  if (x === null) {
    if (m.s === 0) Object.assign(m, newAside())
  } else {
    m.mid = fresh ? x : m.mid + (x - m.mid) * (1 - Math.exp(-dt / C.midS))
    m.clear = foe > C.clearFt ? m.clear + dt : 0
    m.free = m.clear >= C.clearS || fresh ? free : Math.min(m.free, free)
  }
  const want = x === null ? 0 : Math.min(C.maxFt, Math.max(0, C.ft - m.mid)) * m.free
  const step = C.ftS * dt
  return m.s + Math.max(-step, Math.min(step, ((want - m.s) * dt) / C.tauS))
}

/**
 * How far he stands back from the puck he carries (the renderer's carryStand). He keeps the engine's speed: the stand may only drift. It
 * chased the blade as the blade went out and in with every stride, 3 ft/s each way, and gave 2 ft up in a fifth of a second as a man
 * came up behind (Max, 2026-12-25: "the lurching forward"; seed 3, 2541.5, p42: drawn 10 to 20 ft/s and back while the engine held 11).
 */
export const CARRY_BACK = {
  /** The most of it (ft), how fast it may change (ft/s) and how fast that may change (ft/s2). */
  maxFt: 2.3, ftS: 0.5, ftS2: 1.5,
  /** What his blade needs, over this long (s): longer than a stride. */
  midS: 1,
  /** With a man or the boards coming up behind he gives way like this instead; and at `mustS` where he would stand in them. */
  giveS: 1.5, giveS2: 5, mustS: 4,
}
/** `mid`: what the blade needs, on the average; null until there is a puck. */
export interface Back { s: number; v: number; mid: number | null }
export const newBack = (): Back => ({ s: 0, v: 0, mid: null })

/**
 * One step. `over`: how far past the puck his blade comes down as he stands now (null: he has not got it). `room`: how far back he may
 * stand with what is behind him now or soon; `hard`: with what is there already.
 */
export function backStep(m: Back, over: number | null, room: number, hard: number, dt: number): number {
  const C = CARRY_BACK
  if (dt <= 0) return m.s
  if (over === null) m.mid = null
  else m.mid = m.mid === null ? m.s + over : m.mid + (m.s + over - m.mid) * (1 - Math.exp(-dt / C.midS))
  const need = Math.min(C.maxFt, Math.max(0, m.mid ?? 0)), want = Math.min(need, Math.max(0, room))
  const giving = want < need && m.s > want, top = giving ? C.giveS : C.ftS, a = giving ? C.giveS2 : C.ftS2, gap = want - m.s
  // (as fast as he can still stop at it from)
  const v = Math.sign(gap) * Math.min(top, Math.sqrt(2 * a * Math.abs(gap)))
  m.v += Math.max(-a * dt, Math.min(a * dt, v - m.v))
  m.s = Math.max(0, m.s + m.v * dt)
  if (m.s > hard) m.s = Math.max(0, hard, m.s - C.mustS * dt)
  if (m.s === 0 && m.v < 0) m.v = 0
  return m.s
}

/**
 * Both stands together, on the ice: how far he is drawn off the engine's spot, and how fast that may change. They are measured from the way he
 * faces, so a man turning with two feet of them was swung round his puck at 6 ft/s and more, on top of his own speed (seed 12, 934.6, p0: the
 * engine 7 to 15 ft/s, drawn 1 to 15). `ftS` is the most the drawing adds to his speed or takes off it, and `ftS2` how fast that comes on.
 * Along the way he is going it is `alongFtS` (from `fullV` ft/s up): there it is speed itself, and 2 ft/s off a man easing up and on again
 * as he goes was seen as a stop and a start the engine never asked for.
 */
export const CARRY_OFF = { ftS: 2, ftS2: 8, alongFtS: 0.7, fullV: 4 }
export interface Off { x: number; z: number; vx: number; vz: number }
export const newOff = (): Off => ({ x: 0, z: 0, vx: 0, vz: 0 })
/** He stands in a man or the boards there: his offset is cut to the `room` ft there is along it, as fast as `mustS` allows. */
export function offRoom(m: Off, room: number, dt: number): Off {
  const s = Math.hypot(m.x, m.z), to = Math.max(0, room, s - CARRY_BACK.mustS * dt)
  if (s <= to) return m
  m.x *= to / s
  m.z *= to / s
  const nx = s > 0 ? m.x / (to || 1) : 0, nz = s > 0 ? m.z / (to || 1) : 0, out = m.vx * nx + m.vz * nz
  if (to === 0) m.vx = m.vz = 0
  else if (out > 0) { m.vx -= nx * out; m.vz -= nz * out }
  return m
}
/** One step toward (wx, wz). `go`: how the engine has him going (ft/s), if known. */
export function offStep(m: Off, wx: number, wz: number, dt: number, go?: { vx: number; vz: number }): Off {
  if (dt <= 0) return m
  const gx = wx - m.x, gz = wz - m.z, gap = Math.hypot(gx, gz), v = gap > 1e-6 ? Math.min(CARRY_OFF.ftS, Math.sqrt(2 * CARRY_OFF.ftS2 * gap), gap / dt) / gap : 0
  let tvx = gx * v, tvz = gz * v
  const sp = go ? Math.hypot(go.vx, go.vz) : 0
  if (go && sp > 0.5) {
    const ux = go.vx / sp, uz = go.vz / sp, w = tvx * ux + tvz * uz
    const most = CARRY_OFF.ftS + (CARRY_OFF.alongFtS - CARRY_OFF.ftS) * Math.min(1, sp / CARRY_OFF.fullV), over = w - Math.max(-most, Math.min(most, w))
    tvx -= ux * over
    tvz -= uz * over
  }
  const ax = tvx - m.vx, az = tvz - m.vz, a = Math.hypot(ax, az), k = a > CARRY_OFF.ftS2 * dt ? (CARRY_OFF.ftS2 * dt) / a : 1
  m.vx += ax * k
  m.vz += az * k
  m.x += m.vx * dt
  m.z += m.vz * dt
  if (wx === 0 && wz === 0 && Math.hypot(m.x, m.z) < 0.01 && Math.hypot(m.vx, m.vz) < 0.3) Object.assign(m, newOff())
  return m
}
