/** The first few seconds of a goal. Keep each arrival on the same shoulder until the line leaves. */
import { clampToRink } from './math'
import { nearestBoards } from './rinkShape'
import { hash01, scorerClip, type ScorerClip } from './animCatalog'
import type { GoalGlide } from './goalGlide'

type Goal = { side: string; scorer?: string; period?: number; clock?: number }
export function goalEnergy(goals: Goal[], i: number): number {
  const g = goals[i]
  if (!g) return 1
  let lead = 0, low = 0, own = 0
  for (let k = 0; k <= i; k++) {
    lead += goals[k].side === g.side ? 1 : -1
    low = Math.min(low, lead)
    if (goals[k].scorer === g.scorer) own++
  }
  if (Math.abs(lead) >= 4 && own !== 3) return 0
  if ((g.period ?? 0) > 3 || own === 3 || (lead >= 0 && low <= -3) ||
      (lead === 1 && g.period === 3 && (g.clock ?? 0) >= 1080)) return 1.3
  return i === 0 ? 1.1 : lead < -1 ? 0.65 : 1
}

export function rise(x: number): number {
  const u = Math.max(0, Math.min(1, x))
  return u * u * (3 - 2 * u)
}

// Stay on the ice side of the glass even in the corners.
export function goalAngle(x: number, z: number): number {
  return Math.atan2(-Math.sign(x || 1), Math.max(-0.58, Math.min(0.75, -z / 25)))
}

type Man = { id: string; x: number; z: number; /** Shoots right: the arm off his stick is the right one. */ right?: boolean }
/** Where a team-mate goes: two with an arm round him, one behind who gets the helmet, one a step off the group. */
export type MateRole = 'near' | 'tap' | 'edge'
export interface Mate {
  role: MateRole
  /** +1 = on the scorer's left. */
  side: 1 | -1
  /** His free arm is on the scorer's side. */
  easy: boolean
  /** Seconds after the goal he opened his arms, and got there (Infinity: not yet); when he goes. */
  open: number
  at: number
  leave: number
}
/** Seconds after the goal each sets off, and peels away (a beat apart, man by man). */
const TURN_UP: Record<MateRole, { go: number; leave: number }> = { near: { go: 0.5, leave: 6.1 }, tap: { go: 0.5, leave: 5.9 }, edge: { go: 0.5, leave: 5.5 } }
/** How they skate to him and back to the stream's own place for them: never faster than a hard stride, easing in. */
const RIDE = { top: 23, gain: 2.3, accel: 26, openFt: 17, thereFt: 1.1, leave: 6.3 } as const
/** Seconds after the goal the line is all back where the stream has it. */
export const GATHER_END = 12
/** Feet from the scorer: to his side, and behind him. */
const PLACE: Record<MateRole, { side: number; back: number }> = { near: { side: 2.45, back: 0.3 }, tap: { side: 1.2, back: 2.45 }, edge: { side: 4.7, back: 1.9 } }

export class GoalGather {
  private slots = new Map<string, number>()
  readonly mates = new Map<string, Mate>()
  /** Which side of his line each man gives him room on: picked once, or a man crossing it would jump back and forth. */
  private aside = new Map<string, number>()
  /** `face`: the way he turns; `turn`: whatever speed he moves at (in the group he faces it, not his travel). */
  readonly offsets = new Map<string, { dx: number; dz: number; face?: number; turn?: boolean }>()
  clip: ScorerClip
  landed = false
  viewOffset?: number
  /** Where each man is drawn now and how fast he goes (ft, ft/s): he skates to his place, he is not slid there. */
  private readonly rides = new Map<string, { x: number; z: number; vx: number; vz: number; home: boolean }>()
  private readonly stream = new Map<string, { x: number; z: number }>()
  private last = -1
  /** The scorer's own path (goalGlide.ts), planned by the renderer once he is off his shot. */
  glide: GoalGlide | null = null
  /** Which side of him the lens goes: the side of his stick, so the arm he throws up is never across his face. +1 = his left. */
  lensSide: 1 | -1 = -1
  // Pick the clear lane at the cut and hold it. Re-selecting every tick whips the lens around.
  view(x: number,z: number,traffic: {x:number;z:number}[]) {
    // (gliding: from in front of him, a little to one side; he comes at the lens, the crowd behind him)
    const a = this.glide ? this.glide.at(2.2).heading : goalAngle(x,z)
    if (this.viewOffset === undefined) {
      let best = Infinity
      // (at the glass his back is to the ice: from along the boards, level with him)
      const want = this.glide?.kind === 'glass' ? 1.95 : .4
      for (const offset of this.glide ? (want > 1 ? [1.95,1.6,2.3,-1.95,-1.6,-2.3] : [.4,.2,.62,-.12,.9,-.35,-.65,-.95]).map(o => o * this.lensSide) : [0,.32,-.32,.65,-.65,.94,-.94]) {
        const fx = Math.sin(a+offset), fz = Math.cos(a+offset)
        const off = (p: { x: number; z: number }) => nearestBoards(p.x+fx*20,p.z+fz*20).dist < 2 || Math.abs(p.z+fz*20)>41 || Math.abs(p.x+fx*20)>98
        if (this.glide ? false : off({ x, z })) continue
        let cost = this.glide ? Math.abs(offset - want * this.lensSide) : Math.abs(offset)
        // (the lens rides along: it has to be over ice from the cut to the end of his clip)
        if (this.glide) for (const t of [1.2,2.4,3.6]) if (off(this.glide.at(t))) cost += 3
        for (const p of traffic) {
          const dx = p.x-x, dz = p.z-z
          const depth = dx*fx+dz*fz
          if (depth > .2 && depth < 14) cost += 3*Math.max(0,2.65-Math.abs(dx*fz-dz*fx))
        }
        if (cost < best) { best = cost; this.viewOffset = offset }
      }
    }
    return a + (this.viewOffset ?? 0)
  }
  constructor(readonly scorer: string, readonly energy: number, readonly passer?: string, key: string | number = 0) {
    this.clip = scorerClip(scorer, energy, String(key))
  }

  /**
   * Who does what, settled once as they set off. A man is best on the side where the arm off his stick is the one
   * next to the scorer; the two nearest take those places, the next comes in behind, the last stays at the edge.
   */
  private cast(men: Man[], centre: { x: number; z: number }, heading: number): void {
    const far = (p: Man) => Math.hypot(p.x - centre.x, p.z - centre.z)
    const line = men.filter((p) => p.id !== this.scorer && far(p) < 75).sort((a, b) => far(a) - far(b))
    const free: Array<1 | -1> = [1, -1]
    for (const [i, p] of line.entries()) {
      const across = (p.x - centre.x) * Math.cos(heading) - (p.z - centre.z) * Math.sin(heading)
      const good: 1 | -1 = p.right ? 1 : -1
      const role: MateRole = i < 2 ? 'near' : i === 2 ? 'tap' : 'edge'
      let side: 1 | -1 = role === 'near' ? (free.includes(good) ? good : free[0]!) : role === 'tap' ? (-this.lensSide as 1 | -1) : across > 0 ? 1 : -1
      if (role === 'near') free.splice(free.indexOf(side), 1)
      this.mates.set(p.id, { role, side, easy: side === good, open: Infinity, at: Infinity, leave: TURN_UP[role].leave + hash01(p.id + '#leave') * 0.4 })
    }
  }

  step(men: Man[], t: number, foes: Man[] = [], along?: (id: string, z: number) => { dx: number; dz: number } | null): void {
    this.offsets.clear()
    const s = men.find(p => p.id === this.scorer)
    if (!s || t <= 0) return
    if (this.glide) this.round(this.glide, s, men, t, foes, along)
    else this.plain(s, men, t)
  }

  /** One man skated toward a spot that is itself moving; returns how far off it he still is. */
  private ride(r: { x: number; z: number; vx: number; vz: number }, to: { x: number; z: number; vx: number; vz: number }, dt: number, id = ''): number {
    const dx = to.x - r.x, dz = to.z - r.z, d = Math.hypot(dx, dz)
    const pull = Math.min(RIDE.top, RIDE.gain * d) / (d || 1), with_ = rise((12 - d) / 9)
    let wx = dx * pull + to.vx * with_, wz = dz * pull + to.vz * with_
    // round the others, not through them (a wide berth on the way, arm's length once he is nearly there)
    const berth = 2.4 + 2.2 * rise((d - 1) / 4)
    for (const [k, q] of this.rides) {
      if (k === id || q.home) continue
      const ox = r.x - q.x, oz = r.z - q.z, o = Math.hypot(ox, oz)
      if (o > berth || o < 0.01) continue
      const f = ((berth - o) * 5) / o
      // (off to the side of his line as well, or two men meeting head on only stop each other)
      wx += ox * f - oz * f * 0.6
      wz += oz * f + ox * f * 0.6
    }
    const v = Math.hypot(wx, wz)
    if (v > RIDE.top) { wx *= RIDE.top / v; wz *= RIDE.top / v }
    const ax = wx - r.vx, az = wz - r.vz, a = Math.hypot(ax, az), most = RIDE.accel * dt
    const k = a > most ? most / a : 1
    r.vx += ax * k
    r.vz += az * k
    r.x += r.vx * dt
    r.z += r.vz * dt
    return d
  }

  /** With a path under him: his moment first, then the men come to him, ride along with him and go. */
  private round(G: GoalGlide, s: Man, men: Man[], t: number, foes: Man[], along?: (id: string, z: number) => { dx: number; dz: number } | null): void {
    if (t >= GATHER_END) return
    const dt = this.last < 0 ? 0 : Math.max(0, Math.min(0.1, t - this.last))
    this.last = t
    const on = G.at(t), h = on.heading
    if (!this.mates.size && t > 0.45) this.cast(men, G.at(3.5), G.at(3.5).heading)
    // the lens's line: ahead of him along it (depth) and off it (across)
    const a = h + (this.viewOffset ?? 0), fx = Math.sin(a), fz = Math.cos(a)
    const line = (p: { x: number; z: number }) => ({ depth: (p.x - on.x) * fx + (p.z - on.z) * fz, across: (p.x - on.x) * fz - (p.z - on.z) * fx })
    const aside = (id: string, across: number) => {
      let side = this.aside.get(id)
      if (side === undefined) {
        // (along the boards there is only one way to give room: out onto the ice)
        const end = G.at(2.8), b = nearestBoards(end.x, end.z)
        side = b.dist < 13 ? (Math.sign(b.nx * -fz + b.nz * fx) || 1) : Math.sign(across) || 1
        this.aside.set(id, side)
      }
      return side
    }
    const put = (p: Man, x: number, z: number, face?: number, turn?: boolean) => {
      const q = clampToRink(x, z, 1.45)
      this.offsets.set(p.id, { dx: q.x - p.x, dz: q.z - p.z, ...(face === undefined ? {} : { face }), ...(turn ? { turn } : {}) })
    }
    const vx = Math.sin(h) * on.speed, vz = Math.cos(h) * on.speed
    const lx = Math.cos(h), lz = -Math.sin(h), ux = Math.sin(h), uz = Math.cos(h)
    const out: Array<{ p: Man; x: number; z: number; face?: number; turn?: boolean }> = []
    const before = new Map([...this.rides].map(([id, r]) => [id, { x: r.x, z: r.z }]))
    // each man's own place in the stream, and how fast it goes
    // (`along`: where the renderer draws him along his bench for the gloves, once he is back)
    const home = (p: Man) => {
      const o = along?.(p.id, p.z), x = p.x + (o?.dx ?? 0), z = p.z + (o?.dz ?? 0)
      const was = this.stream.get(p.id), v = was && dt > 0 ? { vx: Math.max(-25, Math.min(25, (x - was.x) / dt)), vz: Math.max(-25, Math.min(25, (z - was.z) / dt)) } : { vx: 0, vz: 0 }
      this.stream.set(p.id, { x, z })
      return { x, z, ...v }
    }
    // back to the stream's place: skated, until he is on it
    const back = (p: Man, r: { x: number; z: number; vx: number; vz: number; home: boolean }, at: ReturnType<typeof home>) => {
      if (this.ride(r, at, dt, p.id) < 0.2) r.home = true
      if (!r.home) out.push({ p, x: r.x, z: r.z })
    }
    const sAt = home(s)
    if (t < RIDE.leave) {
      const w = G.share(t)
      out.push({ p: s, x: s.x + w * (on.x - s.x), z: s.z + w * (on.z - s.z), face: h, turn: true })
      this.rides.set(s.id, { x: on.x, z: on.z, vx, vz, home: false })
    } else {
      const r = this.rides.get(s.id)
      if (r && !r.home) back(s, r, sAt)
    }
    for (const p of men) {
      if (p === s) continue
      const m = this.mates.get(p.id), at = home(p)
      if (!m || t < TURN_UP[m.role].go) continue
      let r = this.rides.get(p.id)
      if (!r) this.rides.set(p.id, r = { x: p.x, z: p.z, vx: at.vx, vz: at.vz, home: false })
      if (t >= m.leave) { if (!r.home) back(p, r, at); continue }
      // (he has his moment first: until then they ride behind him, off his shoulders, and close in as he comes out of it)
      const wait = 1 - rise((t - 3) / 0.8)
      const P = { side: PLACE[m.role].side + 3.5 * wait, back: PLACE[m.role].back + 4 * wait }
      // drifting a little against him, never in step
      const sway = Math.sin(t * 1.9 + hash01(p.id) * 6) * 0.12
      const to = { x: on.x + lx * m.side * (P.side + sway) - ux * P.back, z: on.z + lz * m.side * (P.side + sway) - uz * P.back, vx, vz }
      // round the outside of the picture while he has it to himself, never across it
      const q = line(r)
      if (t < 4 && q.depth > 0.4 && Math.hypot(to.x - r.x, to.z - r.z) > 2) {
        const side = aside(p.id, q.across)
        if (side * q.across < 6.5 || side !== Math.sign(line(to).across)) {
          to.x = on.x + fz * side * 7 - fx * 2.5
          to.z = on.z - fx * side * 7 - fz * 2.5
        }
      }
      const d = this.ride(r, to, dt, p.id)
      const gap = Math.hypot(on.x - r.x, on.z - r.z)
      if (m.open === Infinity && t > 2.1 && gap < RIDE.openFt) m.open = t
      if (m.at === Infinity && wait < 0.2 && m.open < t - 0.45 && d < RIDE.thereFt) { m.at = t; m.leave = Math.max(m.leave, Math.min(7, t + 1.5)) }
      const near = rise((9 - gap) / 5)
      const turn = m.role === 'tap' ? 0.25 : m.role === 'edge' ? 0.8 : m.easy ? 0.45 : 1.35
      out.push({ p, x: r.x, z: r.z, ...(near > 0.3 ? { face: h - m.side * turn, turn: true } : {}) })
    }
    // nobody inside anybody (the scorer gives to no one while it is his): kept in the ride itself, so it stays smooth
    for (let pass = 0; pass < 2; pass++) for (const [i, p] of out.entries()) for (const q of out.slice(0, i)) {
      const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz)
      // (arm in arm they are close; on the way in and out a man keeps his own width)
      const own = p.p === s || q.p === s || [p, q].every((o) => (this.mates.get(o.p.id)?.at ?? Infinity) < t) ? 2.35 : 2.9
      if (d >= own) continue
      const angle = d > 0.01 ? Math.atan2(dx, dz) : hash01(p.p.id) * Math.PI * 2
      const push = Math.min(own - d, dt * 14), nx = Math.sin(angle), nz = Math.cos(angle)
      const both = q.p !== s || t >= RIDE.leave
      for (const [o, k] of [[p, both ? 0.5 : 1], [q, both ? -0.5 : 0]] as const) {
        o.x += nx * push * k
        o.z += nz * push * k
        const r = k ? this.rides.get(o.p.id) : undefined
        if (!r) continue
        r.x = o.x
        r.z = o.z
        // ...and he stops pressing into him
        const into = (r.vx * nx + r.vz * nz) * Math.sign(k)
        if (into < 0) { r.vx -= nx * into * Math.sign(k) * 0.5; r.vz -= nz * into * Math.sign(k) * 0.5 }
      }
    }
    for (const o of out) {
      const r = this.rides.get(o.p.id), was = before.get(o.p.id)
      if (r && was && dt > 0 && (o.p !== s || t >= RIDE.leave)) {
        const d = Math.hypot(r.x - was.x, r.z - was.z), most = 27 * dt
        if (d > most) { o.x = r.x = was.x + ((r.x - was.x) * most) / d; o.z = r.z = was.z + ((r.z - was.z) * most) / d }
      }
      put(o.p, o.x, o.z, o.face, o.turn)
    }
    // the other side leaves him the ice: nobody skates through his celebration, the lens's line or the group round him
    for (const p of foes) {
      const hold = rise((t - 0.5) / 1.1) * (1 - rise((t - 7.6) / 1.4))
      if (hold <= 0) continue
      const { depth, across } = line(p)
      let x = p.x, z = p.z
      if (depth > -6 && depth < 26) {
        const side = aside(p.id, across), go = side * Math.max(0, 9 - side * across) * hold * rise((depth + 6) / 5) * rise((26 - depth) / 5)
        x += go * fz
        z -= go * fx
      }
      const ox = x - on.x, oz = z - on.z, d = Math.hypot(ox, oz) || 1, push = Math.max(0, 11 - d) * hold / d
      x += ox * push
      z += oz * push
      if (x !== p.x || z !== p.z) put(p, x, z)
    }
  }

  /** No path (his model has no clip): the line gathers where he is. */
  private plain(s: Man, men: Man[], t: number): void {
    if (t >= 5.2) return
    const a = goalAngle(s.x, s.z)
    const fx = Math.sin(a), fz = Math.cos(a)
    const centre = clampToRink(s.x, s.z, 6)
    if (Math.abs(centre.z) < 10 && Math.abs(centre.x) > 79) {
      centre.x += (Math.sign(centre.x) * 79 - centre.x) * rise((10 - Math.abs(centre.z)) / 4)
    }
    const w = rise(t / 1.25) * (1 - rise((t - 3.55) / 1.05))
    const distance = (p: Man) => Math.hypot(p.x - centre.x, p.z - centre.z)
    const targets = men.slice().sort((p, q) => distance(p) - distance(q)).map(p => {
      const d = distance(p)
      let k = this.slots.get(p.id)
      if (p !== s && k === undefined && d < 19 && t < 3.5) {
        const sign = (p.x - s.x) * fz - (p.z - s.z) * fx > 0 ? 1 : -1
        const taken = [...this.slots.values()]
        k = [sign, -sign, 2 * sign, -2 * sign, 0].find(v => !taken.includes(v))
        if (k !== undefined) this.slots.set(p.id, k)
      }
      const lateral = k ? Math.sign(k) * (Math.abs(k) === 1 ? 2.85 : 3.5) : 0
      const back = p === s ? 0 : Math.abs(k ?? 0) === 1 ? 0.55 : 3.75
      const mix = p === s ? w : k === undefined ? 0 : w * rise((19 - d) / 9)
      return { p, x: p.x + mix * (centre.x + lateral * fz - back * fx - p.x), z: p.z + mix * (centre.z - lateral * fx - back * fz - p.z), face: a - Math.sign(lateral) * .65 }
    })
    // Hold a little room even on the way in and out, before the renderer's follow spring.
    for (let pass = 0; pass < 3; pass++) for (const [i, p] of targets.entries()) {
      for (let j = 0; j < i; j++) {
        const q = targets[j]!, dx = p.x - q.x, dz = p.z - q.z
        const d = Math.hypot(dx, dz)
        if (d >= 2.85) continue
        const angle = d ? Math.atan2(dx, dz) : hash01(p.p.id) * Math.PI * 2
        p.x += Math.sin(angle) * (2.85 - d) * w
        p.z += Math.cos(angle) * (2.85 - d) * w
      }
    }
    for (const { p, x, z, face } of targets) {
      const q = clampToRink(x, z, 1.45)
      this.offsets.set(p.id, { dx: q.x - p.x, dz: q.z - p.z, face })
    }
  }
}
