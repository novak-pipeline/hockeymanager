/**
 * The pregame's men, moved: a small skater model (speed, edges, room for the others) stepped at 20 Hz ahead of time.
 * Drills say where a man wants to be (warmup.ts); this file gets him there the way a skater goes, round the others.
 * Pure and seeded: the same night gives the same show. Feet, in a half's own frame: u from centre ice (0) to the end
 * boards (100), z across; yaw 0 looks along +z, as the renderer has it.
 */
import { clampToRink } from '../math'

export const DT = 0.05

export interface Man {
  id: string
  x: number
  z: number
  /** Which way he moves (yaw), and how fast. */
  head: number
  v: number
  /** Which way he looks (yaw). */
  yaw: number
  /** His own top pace, so nobody laps in step. */
  pace: number
  /** A turn he is making to get round somebody, eased. */
  dodge: number
  /** Drifting apart from somebody close, ft/s, eased. */
  sx?: number
  sz?: number
}
export interface Want {
  x: number
  z: number
  /** Feet a second; 0 = stand here. */
  v: number
  /** Come to a stop at the point (else run through it). */
  stop?: boolean
  /** Which way to look while standing, or while he glides backward. */
  face?: number
  /** He has the ice (a shooter on his way in): the others go round him. */
  right?: boolean
}

export const wrap = (a: number): number => { let r = a % (2 * Math.PI); if (r > Math.PI) r -= 2 * Math.PI; if (r < -Math.PI) r += 2 * Math.PI; return r }
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)

/** How close two men come (ft between their middles), and from how far off they start to go round each other. */
export const ROOM = { bodyFt: 3.4, driftFt: 5, clearFt: 6.2, seeS: 1.7 } as const
const EDGE = 21 // sideways pull a skater holds on his edges, ft/s2
/** The net and the man in it: nobody comes nearer than this to the line from him to the back of it. */
const GOALIE_X = 84.6, NET_BACK = 91.6, KEEP_OUT = 4.4
const PUSH = 13, BRAKE = 19

/** Where to head for when the goalie or his net is on the straight way there: round the front of him, or round the back of the net from behind it. */
function roundNet(x: number, z: number, w: Want): Want {
  if (Math.hypot(x - 88, z) > 22) return w
  let near = 99
  for (let i = 0; i <= 12; i++) {
    const u = i / 12, px = x + (w.x - x) * u, pz = z + (w.z - z) * u
    near = Math.min(near, Math.hypot(px - clamp(px, GOALIE_X, NET_BACK), pz))
  }
  if (near > KEEP_OUT - 0.3 || (Math.abs(x - w.x) < 1 && Math.abs(z - w.z) < 1)) return w
  const s = z < 0 ? -1 : 1
  // (alongside him: out in front first, then across)
  const [gx, gz] = x > 92 ? [97, -s * 6] : x > 80.5 ? [77, s * 5] : [77, -s * 6]
  return { x: gx, z: gz, v: Math.max(8, w.v), ...(w.right ? { right: true } : {}) }
}

/** One step for every man of a half. `want` is asked once a man; the net stands at (NET, 0). */
export function step(men: Man[], want: (m: Man) => Want, netX = 90.5): void {
  const W = men.map((m) => roundNet(m.x, m.z, want(m)))
  const vel = men.map((m) => ({ x: Math.sin(m.head) * m.v, z: Math.cos(m.head) * m.v }))
  const next = men.map((m, i) => {
    const w = W[i]!
    const dx = w.x - m.x, dz = w.z - m.z, d = Math.hypot(dx, dz)
    let speed = w.v * m.pace
    if (w.stop) speed = Math.min(speed, Math.sqrt(2 * BRAKE * 0.42 * Math.max(0, d - 0.25)))
    if (speed < 0.6 && d < 1) speed = 0
    let to = d > 0.3 ? Math.atan2(dx, dz) : m.head
    // the others: who will be too close soon, and which side of him to go
    let turn = 0, slow = 1
    if (m.v > 0.8 || speed > 0.8) {
      const me = { x: Math.sin(to) * Math.max(m.v, 3), z: Math.cos(to) * Math.max(m.v, 3) }
      const around = (px: number, pz: number, vx: number, vz: number, room: number, share: number): void => {
        const rx = px - m.x, rz = pz - m.z, far = Math.hypot(rx, rz)
        if (far > 34) return
        const wx = me.x - vx, wz = me.z - vz, ww = wx * wx + wz * wz
        const tc = ww < 0.5 ? 0 : clamp((rx * wx + rz * wz) / ww, 0, ROOM.seeS)
        const cx = rx - wx * tc, cz = rz - wz * tc, c = Math.hypot(cx, cz)
        if (c >= room) return
        const k = (1 - c / room) * (1 - tc / (ROOM.seeS * 1.25)) * share
        // + = he is on the left of the way I go: I go right
        const left = Math.cos(to) * cx - Math.sin(to) * cz
        turn -= Math.sign(left || (m.id < '~' ? 1 : -1)) * k * 1.7
        const ahead = rx * Math.sin(to) + rz * Math.cos(to)
        if (ahead > 0 && far < 15) slow = Math.min(slow, 1 - 0.55 * k)
      }
      men.forEach((o, j) => {
        if (o === m) return
        const right = W[j]!.right ? 1 : 0, mine = w.right ? 1 : 0
        around(o.x, o.z, vel[j]!.x, vel[j]!.z, ROOM.clearFt, right > mine ? 1.5 : right < mine ? 0.35 : 1)
      })
      // (behind the net there is no room to give way: the boards are there)
      if (m.x < 93) { around(netX, 0, 0, 0, 7.4, 1.6); around(GOALIE_X, 0, 0, 0, 7.4, 1.6) }
    }
    m.dodge += (clamp(turn, -1.25, 1.25) - m.dodge) * 0.22
    to += m.dodge
    speed *= slow
    // his edges: at pace he comes round in an arc
    const rate = Math.min(4.2, EDGE / Math.max(4, m.v))
    const off = wrap(to - m.head)
    const head = m.v < 0.5 ? to : wrap(m.head + clamp(off, -rate * DT, rate * DT))
    // (nobody races into a corner he cannot make)
    if (Math.abs(off) > 0.7) speed = Math.min(speed, 15 - 5 * Math.min(1, (Math.abs(off) - 0.7) / 1.2))
    const v = clamp(speed, m.v - BRAKE * DT, m.v + PUSH * DT)
    // somebody close: they drift apart, eased, before it is ever a matter of inches
    let px = 0, pz = 0
    men.forEach((o, j) => {
      if (o === m) return
      const rx = m.x - o.x + (vel[i]!.x - vel[j]!.x) * 0.25, rz = m.z - o.z + (vel[i]!.z - vel[j]!.z) * 0.25, far = Math.hypot(rx, rz)
      if (far >= ROOM.driftFt || far < 1e-3) return
      const k = (ROOM.driftFt - far) * 2.6
      px += (rx / far) * k; pz += (rz / far) * k
    })
    // (the red line is the other club's side of the ice)
    if (m.x < 3.6) px += (3.6 - m.x) * 3
    const pl = Math.hypot(px, pz), pk = pl > 6 ? 6 / pl : 1
    m.sx = (m.sx ?? 0) + (px * pk - (m.sx ?? 0)) * 0.18
    m.sz = (m.sz ?? 0) + (pz * pk - (m.sz ?? 0)) * 0.18
    return { head, v, x: m.x + (Math.sin(head) * v + m.sx) * DT, z: m.z + (Math.cos(head) * v + m.sz) * DT }
  })
  // nobody through anybody: what the edges did not solve is taken out of the step itself, a little each
  for (let pass = 0; pass < 3; pass++) for (let i = 0; i < men.length; i++) for (let j = i + 1; j < men.length; j++) {
    const a = next[i]!, b = next[j]!, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz)
    if (d >= ROOM.bodyFt) continue
    const nx = d > 1e-3 ? dx / d : 1, nz = d > 1e-3 ? dz / d : 0, push = Math.min(0.09, (ROOM.bodyFt - d) / 2)
    a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push
  }
  for (const n of next) {
    const dx = n.x - clamp(n.x, GOALIE_X, NET_BACK), d = Math.hypot(dx, n.z)
    if (d >= KEEP_OUT) continue
    const push = Math.min(0.3, KEEP_OUT - d), s = n.z < 0 ? -1 : 1
    if (d > 1e-3) { n.x += (dx / d) * push; n.z += (n.z / d) * push } else n.z += s * push
  }
  men.forEach((m, i) => {
    const n = next[i]!, w = W[i]!
    const c = clampToRink(n.x, n.z, 2.4)
    const k = Math.hypot(c.x - m.x, c.z - m.z) / DT
    m.head = n.head
    m.v = Math.min(n.v, k + 0.5)
    m.x = c.x; m.z = c.z
    // he looks where he goes; standing, or backing up, where he was told
    const look = w.face !== undefined && (m.v < 4 || Math.abs(wrap(w.face - m.head)) > 2) ? w.face : m.v > 0.8 ? m.head : m.yaw
    m.yaw = wrap(m.yaw + clamp(wrap(look - m.yaw), -3.6 * DT, 3.6 * DT))
  })
}
