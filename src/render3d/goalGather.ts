/** The first few seconds of a goal. Keep each arrival on the same shoulder until the line leaves. */
import type { Arrival } from './goalRoom'
import { clampToRink } from './math'
import { nearestBoards } from './rinkShape'
import { hash01 } from './animCatalog'
import { GLIDE, type GoalGlide } from './goalGlide'

type Goal = { side: string; scorer?: string; period?: number; clock?: number; passer?: string }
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
      (lead >= 0 && lead <= 1 && g.period === 3 && (g.clock ?? 0) >= 1080)) return 1.3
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

type Man = { id: string; x: number; z: number }
/** Three one-knee slides; on his feet: both arms up, fist pump and point, stick raise, glove to the ear, 'get outta here'; the quiet stick tap. */
export type Reaction = 'swipe' | 'drag' | 'snipe' | 'up' | 'point' | 'raise' | 'ear' | 'outta' | 'tap'
export const SLIDES: ReadonlySet<Reaction> = new Set<Reaction>(['swipe', 'drag', 'snipe'])

export function reactionFor(id: string, energy: number, passer?: string): Reaction {
  if (energy < .8) return 'tap'
  const pool: Reaction[] = energy > 1.1 ? ['swipe', 'drag', 'snipe', 'up', 'ear', 'outta']
    // (an ordinary goal is mostly the simple ones)
    // (the point is at the man who set him up, so only an assisted goal has one: pointCelly.ts)
    : ['up', ...Array<Reaction>(5).fill(passer !== undefined ? 'point' : 'raise'), 'raise', 'raise', 'raise', 'swipe', 'drag', 'snipe', 'outta']
  return pool[Math.floor(hash01(id + '#reactionStyle') * pool.length)]!
}

// Replay and seeking must choose the same reaction as watching straight through.
export function previousReaction(goals: Goal[], index: number, scorer: string) {
  let last: Reaction | undefined
  for (let i = 0; i < index; i++) {
    if (goals[i]?.scorer === scorer) last = choose(scorer, goalEnergy(goals, i), last, goals[i]?.passer)
  }
  return last
}

function choose(id: string, energy: number, previous?: Reaction, passer?: string) {
  const first = reactionFor(id, energy, passer)
  if (first !== previous) return first
  if (energy < .8) return 'raise'
  return first === 'raise' ? 'up' : 'raise'
}

/**
 * How the moment ends: the whole line in on him ('huddle'), the two nearest only while the others pull up a few
 * strides off ('pair'), or he takes it to the bench for the glove taps with the line around him ('bench').
 * Follows the reaction: the loud ones mostly end in the huddle, the quiet ones more often at the bench.
 */
export type Ending = 'huddle' | 'pair' | 'bench'
const ENDINGS: Record<Reaction, [huddle: number, pair: number]> = {
  swipe: [.75, 1], drag: [.75, 1], snipe: [.7, 1], up: [.7, 1], outta: [.65, 1], ear: [.6, .95],
  point: [.25, 1], raise: [.35, .75], tap: [.1, .45],
}
export function endingFor(id: string, reaction: Reaction, energy: number): Ending {
  // (an overtime winner or a hat trick always gets the whole line)
  if (energy > 1.1) return 'huddle'
  const [huddle, pair] = ENDINGS[reaction]
  const u = hash01(id + '#ending#' + reaction)
  return u < huddle ? 'huddle' : u < pair ? 'pair' : 'bench'
}

/** Team-mates skate in at a skater's pace: ft/s^2 to get going and to ease off, and the cruise. */
export const JOIN = { accel: 20, cruise: 29, top: 33 } as const
/** Share of `d` ft covered `tau` s after setting off, accelerating, cruising and easing off at skating rates. */
export function skateShare(tau: number, d: number): number {
  if (tau <= 0 || d <= 0) return d <= 0 ? 1 : 0
  const A = JOIN.accel
  const up = Math.min(JOIN.cruise / A, Math.sqrt(d / A))
  const top = A * up, ramp = .5 * A * up * up
  const cruise = Math.max(0, (d - 2 * ramp) / top)
  const T = 2 * up + cruise
  if (tau >= T) return 1
  const s = tau < up ? .5 * A * tau * tau : tau < up + cruise ? ramp + top * (tau - up) : d - .5 * A * (T - tau) ** 2
  return s / d
}
/** Seconds after the goal the renderer keeps the gather when the scorer has a glide: the team-mates are handed back
 *  to the stream at a skater's pace, not in one frame as the scorer's path ends. */
export const GATHER_END = GLIDE.end + 1.6

// Fan out around the back of the scorer. The first arrival wraps both shoulders.
export function lane(k: number) {
  return Math.sign(k) * (Math.abs(k) === 1 ? 1.26 : 2.54)
}

export class GoalGather {
  readonly reaction: Reaction
  /** The clip of his celebration (celly.py); the quiet tap is a gesture over his skating. */
  get baseClip(): string | null { return this.reaction === 'tap' ? null : `celly_${this.reaction}` }
  /** Down on a knee: the ice drags on him. */
  get slide(): boolean { return SLIDES.has(this.reaction) }

  readonly arrivals = new Map<string, Arrival>()
  /** He points out the man who set him up (pointCelly.ts): only with a passer to point at. */
  get points(): boolean { return this.reaction === 'point' && this.passer !== undefined }
  /** How the moment ends (endingFor, unless given). */
  get ending(): Ending { return this.endingSet ?? endingFor(this.scorer, this.reaction, this.energy) }
  endingSet?: Ending | undefined
  /** How far each joining man was from the scorer when he set off (ft): far men set off at once. */
  private readonly reach = new Map<string, number>()
  /** The far man's own skating (position, velocity, last aim point), and where each man was last step. */
  private readonly run = new Map<string, { x: number; z: number; vx: number; vz: number; t: number; aim?: { x: number; z: number } }>()
  private readonly seen = new Map<string, { x: number; z: number; t: number }>()
  /** The men who pull up short of the group ('pair', 'bench'): the bearing they came in on and how far they were. */
  readonly outer = new Map<string, { bearing: number; d: number }>()
  /** Extra stick yaw (rad) and lift (0..1, blade up over the group) that keep each greeting shaft out of a teammate's body. */
  readonly stickYaw = new Map<string, { yaw: number; raise: number }>()
  readonly slots = new Map<string, number>()
  /** Which side of his line each man gives him room on: picked once, or a man crossing it would jump back and forth. */
  private aside = new Map<string, number>()
  readonly offsets = new Map<string, { dx: number; dz: number; face?: number | undefined }>()
  readonly gesture: number
  finish: 'nod' | 'point' | 'pump' | 'salute' | 'slide' | 'ride' | 'glass'
  pane?: ReturnType<typeof nearestBoards>
  landed = false
  viewOffset?: number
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
      for (const offset of this.glide ? [.4,.2,.62,-.12,.9,-.35,-.65,-.95].map(o => o * this.lensSide) : [0,.32,-.32,.65,-.65,.94,-.94]) {
        const fx = Math.sin(a+offset), fz = Math.cos(a+offset)
        const off = (p: { x: number; z: number }) => nearestBoards(p.x+fx*20,p.z+fz*20).dist < 2 || Math.abs(p.z+fz*20)>41 || Math.abs(p.x+fx*20)>98
        if (this.glide ? false : off({ x, z })) continue
        let cost = this.glide ? Math.abs(offset - .4 * this.lensSide) : Math.abs(offset)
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
  constructor(readonly scorer: string, readonly energy: number, readonly passer?: string, previous?: Reaction, ending?: Ending) {
    this.reaction = choose(scorer, energy, previous, passer)
    this.endingSet = ending
    this.gesture = Math.floor(hash01(scorer + '#finish') * 4)
    this.finish = !energy ? 'nod' : energy > 1.1 ? (['slide','ride','glass'] as const)[Math.floor(hash01(scorer + '#big')*3)]!
      : 'pump' // ('point' and 'salute' threw a straight arm up: owner, 2026-12-24)
  }

  step(men: Man[], t: number, foes: Man[] = []): void {
    this.offsets.clear()
    const s = men.find(p => p.id === this.scorer)
    const G = this.glide
    if (!s || t <= 0 || t >= (G ? GATHER_END : 5.2)) return
    const on = G?.at(t)
    const a = on ? on.heading : goalAngle(s.x, s.z)
    const fx = Math.sin(a), fz = Math.cos(a)
    const centre = on ? { x: on.x, z: on.z } : clampToRink(s.x, s.z, 6)
    if (!on && Math.abs(centre.z) < 10 && Math.abs(centre.x) > 79) {
      centre.x += (Math.sign(centre.x) * 79 - centre.x) * rise((10 - Math.abs(centre.z)) / 4)
    }
    if (!on && this.finish === 'glass') {
      this.pane ??= nearestBoards(s.x,s.z)
      const b = this.pane
      if (b.dist > 25 || (Math.abs(b.z)<9 && Math.abs(s.x)<89)) this.finish = 'slide'
      else {
        centre.x = b.x - b.nx * 1.45
        centre.z = b.z - b.nz * 1.45
      }
    }
    // his moment first: with a path under him the others set off late and reach him as he comes up out of it
    const w = on ? rise((t - 1.85) / 1.95) * (1 - rise((t - 4.9) / 1.5))
      : rise(t / (this.finish === 'glass' ? 1.82 : 1.25)) * (1 - rise((t - 3.55) / 1.05))
    const distance = (p: Man) => Math.hypot(p.x - centre.x, p.z - centre.z)
    const targets = men.slice().sort((p, q) => distance(p) - distance(q)).map(p => {
      const d = distance(p)
      let k = this.slots.get(p.id)
      if (p !== s && k === undefined && !this.outer.has(p.id) && (on || (d < 19 && !this.points)) && t < 3.5) {
        const sign = (p.x - s.x) * fz - (p.z - s.z) * fx > 0 ? 1 : -1
        const taken = [...this.slots.values()]
        const mine = this.points ? -this.lensSide : 0 // (the man he points at comes in on his free arm's side, across from the lens)
        const lanes = mine && p.id === this.passer ? [mine] : mine ? [-mine, 2 * mine, -2 * mine] : on ? [1, -1, 2 * sign, -2 * sign] : [sign, -sign, 2 * sign, -2 * sign, 0]
        k = lanes.slice(0, this.ending === 'huddle' ? 5 : this.ending === 'pair' ? 2 : 0).find(v => !taken.includes(v))
        if (k !== undefined) {
          this.slots.set(p.id, k)
          this.reach.set(p.id, d)
          const seen = this.seen.get(p.id), h = seen ? t - seen.t : 0
          this.run.set(p.id, { x: p.x, z: p.z, vx: h > 0 && h < .25 ? (p.x - seen!.x) / h : 0, vz: h > 0 && h < .25 ? (p.z - seen!.z) / h : 0, t })
        }
        else if (on) this.outer.set(p.id, { bearing: Math.atan2(p.x - centre.x, p.z - centre.z), d })
      }
      const o = on && p !== s ? this.outer.get(p.id) : undefined
      if (o) {
        // a few strides off him, stick up, then away with the line: nobody skates into a moment that is not his
        const stand = this.ending === 'bench' ? 13 : 10.5
        const u = skateShare(t - .4, Math.max(0, o.d - stand))
        const v = rise((t - (this.ending === 'bench' ? 3.4 : 4.1)) / 2.2)
        const mix = u * (1 - v)
        const x = p.x + mix * (centre.x + stand * Math.sin(o.bearing) - p.x)
        const z = p.z + mix * (centre.z + stand * Math.cos(o.bearing) - p.z)
        return { p, x, z, face: o.bearing + Math.PI }
      }
      if (on && k) {
        const delay = .16 * (k === 1 ? 0 : k === -1 ? 1 : k === 2 ? 2 : 3)
        // A man close by comes in on his turn; a defenceman or the far winger sets off at once and skates the
        // distance at a skater's pace instead of easing over it in the same time as the man beside him.
        const d0 = this.reach.get(p.id) ?? d
        // (the passer skates round in front of him first, where a man can look at him and point, and comes in off the finger)
        const set = this.points && p.id === this.passer
        const run = d0 > 30 || set ? this.run.get(p.id) : undefined
        const start = set ? .45 : .88 + delay - (.53 + delay) * rise((d0 - 22) / 24)
        // (how far in he is: from where he set off for the far man, by the clock for the man close by)
        const u = set ? rise((t - 2.6) / 1.35) : run ? rise(1 - (Math.hypot(run.x - centre.x, run.z - centre.z) - 3.25) / Math.max(1, d0 - 3.25)) : rise((t - start - (this.points ? .6 : 0)) / 2.74)
        // (and he goes back to the stream at a skater's pace when it ends)
        const v = rise((t - 4.93 - delay * .42) / 2.3)
        const theta = a + lane(k) + Math.sign(k) * ((set ? -.7 : .55) * (1 - u) - .38 * v)
        const radius = 3.25 + (1 - u) * (set ? 5.5 : 7) + v * 4
        const sx = centre.x + radius * Math.sin(theta), sz = centre.z + radius * Math.cos(theta)
        const bump = 24 * v * (1 - v)
        if (run) {
          // He skates his own line to his spot: from the speed he had, no faster than a skater, easing in as he gets
          // there (not the stream's man, who is skating somewhere else, dragged across the ice).
          const h = t - run.t
          const aim = t < start ? { x: p.x, z: p.z } : { x: sx, z: sz }
          if (h > 0 && h < .25) {
            const last = run.aim ?? aim
            let ax = (aim.x - last.x) / h, az = (aim.z - last.z) / h
            const am = Math.hypot(ax, az)
            if (am > JOIN.cruise) { ax *= JOIN.cruise / am; az *= JOIN.cruise / am }
            const ex = aim.x - run.x, ez = aim.z - run.z, e = Math.hypot(ex, ez)
            const want = Math.min(JOIN.cruise, Math.sqrt(2 * JOIN.accel * e))
            let dvx = ax + (e > 1e-6 ? ex / e * want : 0) - run.vx, dvz = az + (e > 1e-6 ? ez / e * want : 0) - run.vz
            const dm = Math.hypot(dvx, dvz), most = JOIN.accel * 1.6 * h
            if (dm > most) { dvx *= most / dm; dvz *= most / dm }
            run.vx += dvx; run.vz += dvz
            const sp = Math.hypot(run.vx, run.vz)
            if (sp > JOIN.top) { run.vx *= JOIN.top / sp; run.vz *= JOIN.top / sp }
            run.x += run.vx * h; run.z += run.vz * h
          }
          run.t = t
          run.aim = aim
          const x = p.x + (1 - v) * (run.x - p.x)
          const z = p.z + (1 - v) * (run.z - p.z) + bump
          return { p, x, z, face: theta - Math.sign(k) * Math.PI }
        }
        const mix = u * (1 - v)
        const x = p.x + mix * (sx - p.x)
        const z = p.z + mix * (sz - p.z) + bump
        return { p, x, z, face: theta - Math.sign(k) * Math.PI }
      }
      const lateral = k ? Math.sign(k) * (Math.abs(k) === 1 ? 2.85 : 3.5) : 0
      const back = p === s ? 0 : Math.abs(k ?? 0) === 1 ? 0.55 : 3.75
      const arrival = w
      const mix = p === s ? (G ? G.share(t, this.ending === 'bench' ? 3.7 : 4.92) : w) : k === undefined ? 0 : arrival * (on ? rise((46 - d) / 16) : rise((19 - d) / 9))
      const x = p.x + mix * (centre.x + lateral * fz - back * fx - p.x)
      const z = p.z + mix * (centre.z - lateral * fx - back * fz - p.z) + (on && p === s ? 24 * mix * (1 - mix) * rise(t - 4) : 0)
      return { p, x, z, face: on && p === s ? (this.ending === 'bench' && t > 4.1 ? undefined : on.heading) : on ? a - Math.atan2(lateral, back) * .88 : p === s && this.finish === 'glass' && this.pane && t < 2.37
        ? Math.atan2(this.pane.nx,this.pane.nz) + .8 : a - Math.sign(lateral) * .65 }
    })
    for (const p of men) this.seen.set(p.id, { x: p.x, z: p.z, t })
    // Hold a little room even on the way in and out, before the renderer's follow spring.
    for (let pass = 0; pass < 3; pass++) for (const [i, p] of targets.entries()) {
      for (let j = 0; j < i; j++) {
        const q = targets[j], dx = p.x - q.x, dz = p.z - q.z
        const d = Math.hypot(dx, dz)
        if (d >= 2.85) continue
        const angle = d ? Math.atan2(dx, dz) : hash01(p.p.id) * Math.PI * 2
        if (on && p.p === s) { q.x -= Math.sin(angle) * (2.85 - d) * w; q.z -= Math.cos(angle) * (2.85 - d) * w; continue }
        p.x += Math.sin(angle) * (2.85 - d) * w
        p.z += Math.cos(angle) * (2.85 - d) * w
      }
    }
    // (feet he has to give way by: `want`, off the line from the scorer to the lens)
    const room = (p: Man, want: number, k: number): { x: number; z: number } => {
      const dx = p.x - centre.x, dz = p.z - centre.z
      const depth = dx * fx + dz * fz, across = dx * fz - dz * fx
      if (depth < -6 || depth > 24) return p
      let side = Math.sign(this.slots.get(p.id) ?? 0) || this.aside.get(p.id)
      if (side === undefined) this.aside.set(p.id, side = Math.sign(across) || 1)
      const go = side * Math.max(0, want - side * across) * k * rise((depth + 6) / 5) * rise((24 - depth) / 5)
      return { x: p.x + go * fz, z: p.z - go * fx }
    }
    for (const { p, x: px, z: pz, face } of targets) {
      // (handed back: no entry, so the line's own spacing along the bench takes over)
      if (G && t >= GLIDE.end && Math.hypot(px - p.x, pz - p.z) < .01) continue
      const { x, z } = on && p !== s && t < 3.85 ? room({ id: p.id, x: px, z: pz }, 4.2, rise((t - 0.6) / 0.7) * rise((3.85 - t) / .9)) : { x: px, z: pz }
      const q = clampToRink(x, z, 1.45)
      this.offsets.set(p.id, { dx: q.x - p.x, dz: q.z - p.z, face })
    }
    // the other side leaves him the ice: nobody skates through his celebration or between him and the lens
    if (on) for (const p of foes) {
      const hold = rise((t - 0.5) / 1.1) * (1 - rise((t - 5) / 1.5))
      const r = room(p, 9, hold)
      // ...nor into the group round him
      const ox = r.x - centre.x, oz = r.z - centre.z, d = Math.hypot(ox, oz) || 1
      const out = Math.max(0, 10 - d) * hold / d
      if (r === p && !out) continue
      const q = clampToRink(r.x + ox * out, r.z + oz * out, 1.45)
      this.offsets.set(p.id, { dx: q.x - p.x, dz: q.z - p.z })
    }
  }
}
