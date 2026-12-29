/**
 * The night the Cup is won. Won by the GM's club: the mob round the goalie, the handshake, the best man of the playoffs with his award,
 * the captain lifting the Cup, the lap from man to man (the career says in which order: those who waited longest first), the team
 * picture. Lost: his men at their blue line while the others celebrate, the handshake, and the Cup going up seen past their backs; nothing more.
 * Pure and seeded.
 */
import { TALL } from '../goalie/after'
import { withPart, type Shape } from '../goalie/shapes'
import { mulberry32 } from '../rng'
import type { CamPose } from '../camera/project'
import { cheering, clapping, cupHeld, easy, HUG, hugging, kneeling, onHisKnees, pointing, spent, withCup, regrip } from './bodies'
import { handshakeStretches, lineHead, type HandshakeInput } from './handshake'
import type { HeadLook } from './heads'
import { ease, inRink, mixBody, own, type Arm, type Body, type Spot, type V3 } from './man'
import { comes, stand, type Act, type Path, type PropAt, type Side, type Stretch } from './part'
import { AWARD, CUP, TABLE_FT } from './props'

export interface CupInput extends HandshakeInput {
  /** The GM's club won it, or it is the one that lost (null: neither, never played). */
  ours: 'won' | 'lost'
  /** The best man of the playoffs. */
  mvp?: { id: string; side: Side }
  /** Who has the Cup after the captain, in order. */
  lap: string[]
}
const TAU = 2 * Math.PI
const between = (a: number[], b: number[]) => (_s: number, u: number): CamPose => { const m = (i: number): number => a[i]! + (b[i]! - a[i]!) * u; return { px: m(0), py: m(1), pz: m(2), lx: m(3), ly: m(4), lz: m(5), fov: m(6) } }

/** Where a hand goes on the Cup (`p` its foot in the building): `l` 1 = the handle on the +x side of its own frame. */
function gripAt(c: PropAt, l: 1 | -1, g: V3 = CUP.grip): V3 {
  const y = g[1] * Math.cos(c.tilt) - g[2] * Math.sin(c.tilt), z = g[1] * Math.sin(c.tilt) + g[2] * Math.cos(c.tilt), cos = Math.cos(c.yaw), sin = Math.sin(c.yaw)
  return [c.p[0] + l * g[0] * cos + z * sin, c.p[1] + y, c.p[2] - l * g[0] * sin + z * cos]
}
/** ... and it moves down from the handle to the foot as the Cup goes up over his head: no arm is long enough for the handles up there. */
const gripUp = (lift: number, l: 1 | -1, from: V3 = CUP.grip): V3 => { const k = regrip(lift, l); return from.map((v, i) => v + (CUP.base[i]! - v) * k) as V3 }
/** The Cup in a man's hands. */
const heldBy = (m: Spot, lift: number, s: number): PropAt => { const h = cupHeld(lift, s); return { p: inRink(m, h.at), yaw: m.yaw, tilt: h.tilt } }
const mixProp = (a: PropAt, b: PropAt, k: number): PropAt => ({ p: a.p.map((v, i) => v + (b.p[i]! - v) * k) as V3, yaw: a.yaw + Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)) * k, tilt: a.tilt + (b.tilt - a.tilt) * k })

/** An arm round the man beside him: the hand on the back of his near shoulder. */
function round(me: Spot, him: Spot, l: 1 | -1, k: number, from?: Arm): Arm {
  const dx = me.x - him.x, dz = me.z - him.z, d = Math.hypot(dx, dz) || 1, bx = -Math.sin(him.yaw), bz = -Math.cos(him.yaw)
  // (from wherever the arm was: up in the air, mostly)
  const m = (a: V3, b: V3): V3 => a.map((v, i) => v + (b[i]! - v) * k) as V3, at: V3 = [l * 1.3, 4.4, 0.5], out: V3 = [l * 0.8, -0.5, -0.5]
  return { ...(k > 0.4 ? { hand: 'soft' as const } : {}), ...(from?.palm ? { palm: from.palm } : {}), at: from ? m(from.at, at) : at, out: from ? m(from.out, out) : out, world: { p: [him.x + (dx / d) * 0.72 + bx * 0.38, 5.02, him.z + (dz / d) * 0.72 + bz * 0.38], k, palm: [-bx * 0.85, -0.5, -bz * 0.85], fingers: [-dx / d - bx * 0.2, 0.45, -dz / d - bz * 0.2] } }
}
/** A goalie with both hands up, bent. */
const joyful = (s: number, k: number): Shape => {
  const up = 0.5 + 0.5 * Math.sin(TAU * 1.15 * s)
  return withPart(TALL, {
    hip: [0.05 * Math.sin(s * 2.1), 3.02 + 0.16 * up * k, -0.1], back: [0.02, 0.15 * Math.sin(s * 1.3), 0], look: [0.4 * Math.sin(s * 0.9), -0.12],
    glove: { p: [1.08 + 0.42 * k, 2.8 + (2.55 + 0.3 * up) * k, 0.62 - 0.1 * k], g: [0.1 + 0.15 * k, -0.75 + 1.7 * k, 0.6 - 0.35 * k], n: [-0.2, -0.1, 0.95], e: [0.9, -0.8 + 0.5 * k, -0.4] },
    block: { p: [-1.12 - 0.42 * k, 2.7 + (2.35 + 0.3 * up) * k, 0.7 - 0.1 * k], n: [-0.35 + 0.2 * k, 0, 0.95] },
    heel: [-0.45 - 1.4 * k, 0.02 + 3.2 * k, 1.85 - 1.2 * k], ice: 1 - k,
  })
}

/** The mob: his men come to the goalie as fast as they skate and stand in two rings round him. */
function mob(name: string, secs: number, side: Side, o: CupInput, there: { x: number; z: number; e: 1 | -1 }, arrived: boolean, others: Stretch['home'], otherBody: Act['body'], shots: Stretch['shots']): Stretch {
  const { x, z, e } = there, men = o[side].ids.slice(0, 12), slots: Array<{ id: string; x: number; z: number; ring: number; t: number; path: Path; a: number }> = []
  const put = (id: string, i: number, n: number, ring: number): void => {
    // (open toward centre ice first: nobody has to come round through the net)
    const half = ring === 1 ? 1.75 : 1.6, a = (e > 0 ? -Math.PI / 2 : Math.PI / 2) - half + (2 * half * i) / Math.max(1, n - 1), r = ring === 1 ? 3.45 : 6.2, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r, t = arrived ? -1 : 1.05 + (ring - 1) * 0.65 + own(id, 11) * 0.45
    const from = { x: x + Math.sin(a) * (r + 25 + ring * 5), z: Math.max(-36, Math.min(36, z + Math.cos(a) * (r + 17 + ring * 3))) }
    slots.push({ id, x: px, z: pz, ring, t, a, path: comes(from, { x: px, z: pz }, arrived ? -9 : -0.9, t, Math.atan2(x - px, z - pz), 0.3) })
  }
  men.slice(0, 5).forEach((id, i) => put(id, i, 5, 1))
  men.slice(5).forEach((id, i, l) => put(id, i, l.length, 2))
  const by = new Map(slots.map((q) => [q.id, q])), ring = (n: number): typeof slots => slots.filter((q) => q.ring === n)
  const body: Act['body'] = (id, s, me, at) => {
    const q = by.get(id)
    if (!q) return otherBody(id, s, me, at)
    // (his arms are down again when he gets there: there is no room for them beside the others)
    const come = cheering(id, s, own(id, 12) < 0.35 ? 'L' : own(id, 12) < 0.55 ? 'R' : 'both'), k = ease(q.t - 0.95, q.t - 0.3, s)
    if (k <= 0) return come
    const mates = ring(q.ring), i = mates.indexOf(q), L = mates[i - 1], R = mates[i + 1], u = 0.5 + 0.5 * Math.sin(TAU * (s * 1.25 + own(id, 3)))
    // (he looks at the middle, so the next one round is on his right. Two neighbours have an arm round each other, or one of them has that arm up and the other has not)
    const up = cheering(id, s), hang = easy(id, s), near = (l: 1 | -1, m: typeof L, man: string): Arm => {
      const base = l > 0 ? hang.L : hang.R, high = l > 0 ? up.L : up.R
      if (!m) return high
      const him = at(m.id), t = Math.max(q.t, m.t)
      if (!him) return base
      if (own(man, 13) < 0.72) return ease(t, t + 0.6, s) > 0 ? round(me, him, l, ease(t, t + 0.6, s), base) : base
      return own(man, 14) < 0.5 === l > 0 ? mixBody(hang, up, ease(t + 0.1, t + 0.7, s))[l > 0 ? 'L' : 'R'] : base
    }
    const there: Body = { ...up, trunk: [up.trunk[0], 0.16 + 0.1 * (1 - u), up.trunk[2]], look: [up.look[0], 0.08], L: near(1, L, L?.id ?? ''), R: near(-1, R, id) }
    return mixBody(come, there, k)
  }
  const goalie = (s: number): { at: Spot; shape: Shape } => ({ at: { x, z, yaw: e > 0 ? -Math.PI / 2 : Math.PI / 2 }, shape: joyful(s, arrived ? 1 : ease(0.1, 0.8, s)) })
  const mine = slots.map((q) => ({ id: q.id, path: q.path }))
  return { name, secs, home: side === 'home' ? mine : others, away: side === 'home' ? others : mine, act: { body, head: (id) => (o[o.winner].ids.includes(id) ? { helmet: own(id, 76) < 0.14 ? 'off' : 'on', smile: own(id, 78) < 0.65 ? 2 : 1 } : lineHead(true)(id)), goalie: { [side]: goalie } }, shots }
}

/** Heads on the big night. The winners: some without the helmet, and once the Cup is out some in the champions' cap; the captain bare-headed with it. The beaten as they were in the line. */
const heads = (o: CupInput, caps: boolean) => (id: string): HeadLook => {
  if (!o[o.winner].ids.includes(id)) return lineHead(true)(id)
  const a = own(id, 76)
  return { helmet: a < 0.3 || (caps && id === captainOf(o)) ? 'off' : caps && a < 0.7 ? 'cap' : 'on', smile: own(id, 78) < 0.5 || id === captainOf(o) ? 2 : 1 }
}
const captainOf = (o: CupInput): string => { const c = o.captains[o.winner], ids = o[o.winner].ids; return c && ids.includes(c) ? c : ids[0]! }

/** Room a man needs where he stands (ft): his body with an arm up, the hands he claps with out in front of him, and a goalie with his pads, glove and stick. */
const ROOM = { body: 1.7, ahead: 1.35, hands: 0.95, goalie: 2.15 } as const
/** The men moved apart by as little as lets nobody reach into the next one or into a goalie (`keep`). They look at `c`; men `tied` to each other move as one and stay as they stand. */
function apart(men: Array<{ id: string; x: number; z: number; yaw: number }>, c: { x: number; z: number }, keep: ReadonlyArray<{ x: number; z: number }>, tied: ReadonlyArray<readonly number[]> = []): void {
  const with_ = men.map((_, i) => tied.find((t) => t.includes(i)) ?? [i]), move = (i: number, x: number, z: number): void => { for (const j of with_[i]!) { men[j]!.x += x; men[j]!.z += z } }
  const discs = (m: { x: number; z: number; yaw: number }): Array<[number, number, number]> => [[m.x, m.z, ROOM.body], [m.x + Math.sin(m.yaw) * ROOM.ahead, m.z + Math.cos(m.yaw) * ROOM.ahead, ROOM.hands]]
  const by = (A: Array<[number, number, number]>, B: Array<[number, number, number]>): [number, number] => {
    let most = 0, px = 0, pz = 0
    A.forEach((a, i) => B.forEach((b, j) => { if (i && j) return; const dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz) || 1e-3, q = a[2] + b[2] - d; if (q > most) { most = q; px = (dx / d) * q; pz = (dz / d) * q } }))
    return [px, pz]
  }
  for (let n = 0; n < 60; n++) {
    men.forEach((m, i) => {
      for (let j = i + 1; j < men.length; j++) if (!with_[i]!.includes(j)) { const [x, z] = by(discs(m), discs(men[j]!)); move(i, -x * 0.35, -z * 0.35); move(j, x * 0.35, z * 0.35) }
      for (const g of keep) { const [x, z] = by([[g.x, g.z, ROOM.goalie]], discs(m)); move(i, x * 0.7, z * 0.7) }
      if (with_[i]!.length < 2) m.yaw = Math.atan2(c.x - m.x, c.z - m.z)
    })
  }
}

interface Ring { men: Array<{ id: string; path: Path }>; body: Act['body']; holds: Array<[string, string]> }
/**
 * Men in an arc behind `c`, looking at him, and what each does about it. From second `t` on (the Cup is up) no two do the same: pairs
 * fall into each other's arms, one goes down on his knees, one points at the roof, two watch with an arm round each other, the rest cheer or clap.
 */
function ringOf(ids: string[], c: { x: number; z: number }, r: number, seed: number, t: number, wild: boolean, keep: ReadonlyArray<{ x: number; z: number }> = []): Ring {
  const n = ids.length, spots = ids.map((id, i) => {
    const a = -1.25 + (2.5 * (i + 0.45 * (own(id, seed + 1) - 0.5))) / Math.max(1, n - 1), rr = r + (i % 2) * 2.4 + own(id, seed) * 1.5, x = c.x + Math.sin(a) * rr, z = c.z + Math.cos(a) * rr
    return { id, x, z, yaw: Math.atan2(c.x - x, c.z - z) }
  })
  apart(spots, c, keep)
  const hugs = wild ? (n >= 9 ? [[1, 2], [n - 3, n - 2]] : n >= 6 ? [[n - 3, n - 2]] : []) : [], down = wild && n >= 8 ? 3 : -1, points = wild ? (n >= 8 ? n - 1 : 0) : -1, arms = n >= 9 ? [4, 5] : []
  const pal = new Map<string, string>(), step = new Map<string, Path>(), hugAt = new Map<string, number>()
  // (those who will be in each other's arms, the two with an arm round each other and the man on his knees take their places; then the rest make room for them)
  const pair = ([i, j]: readonly number[], half: number, look: boolean): void => { const A = spots[i!]!, B = spots[j!]!, mx = (A.x + B.x) / 2, mz = (A.z + B.z) / 2, yaw = Math.atan2(c.x - mx, c.z - mz), cx = Math.cos(yaw), cz = -Math.sin(yaw), l = (B.x - A.x) * cx + (B.z - A.z) * cz > 0 ? 1 : -1; [A, B].forEach((m, k) => { const q = (k ? l : -l) * half; m.x = mx + cx * q; m.z = mz + cz * q; m.yaw = look ? yaw : Math.atan2(c.x - m.x, c.z - m.z) }) }
  for (const h of hugs) pair(h, 1.75, false)
  if (arms.length) pair(arms, 1.18, true)
  if (down >= 0) { const m = spots[down]!, k = 0.72; m.x = c.x + (m.x - c.x) * k; m.z = c.z + (m.z - c.z) * k }
  apart(spots, c, keep, [...hugs, ...(arms.length ? [arms] : [])])
  hugs.forEach(([i, j], h) => {
    const A = spots[i!]!, B = spots[j!]!, mx = (A.x + B.x) / 2, mz = (A.z + B.z) / 2, dx = B.x - A.x, dz = B.z - A.z, d = Math.hypot(dx, dz) || 1, t0 = t + 0.25 + 0.7 * h + 0.3 * own(A.id, seed + 2)
    for (const [m, s, him] of [[A, -1, B], [B, 1, A]] as const) {
      // (a step toward each other, each a little to his own left)
      const yaw = Math.atan2((-s * dx) / d, (-s * dz) / d), sx = m.x, sz = m.z, ex = mx + (s * HUG.near * dx) / d / 2 + (Math.cos(yaw) * HUG.off) / 2, ez = mz + (s * HUG.near * dz) / d / 2 - (Math.sin(yaw) * HUG.off) / 2, turn = Math.atan2(Math.sin(yaw - m.yaw), Math.cos(yaw - m.yaw))
      pal.set(m.id, him.id)
      step.set(m.id, (q) => { const k = ease(t0, t0 + 0.8, q); return { x: sx + (ex - sx) * k, z: sz + (ez - sz) * k, yaw: m.yaw + turn * ease(t0 - 0.15, t0 + 0.55, q) } })
    }
    hugAt.set(A.id, t0); hugAt.set(B.id, t0)
  })
  const body: Act['body'] = (id, s, me, at) => {
    const i = ids.indexOf(id), late = own(id, 33) * 0.7
    const first = own(id, 22) < 0.62 ? clapping(id, s, 0) : own(id, 22) < 0.8 ? cheering(id, s * 0.8, own(id, 23) < 0.5 ? 'L' : 'R') : easy(id, s, 0)
    const wave = own(id, 32), then = wave < 0.22 ? cheering(id, s, 'L') : wave < 0.44 ? cheering(id, s, 'R') : wave < 0.74 ? cheering(id, s) : clapping(id, s * 1.15)
    const h = hugAt.get(id), him = pal.has(id) ? at(pal.get(id)!) : null
    if (h !== undefined && him) return mixBody(mixBody(first, easy(id, s), ease(h - 0.35, h + 0.15, s)), hugging(id, s, him, 1), ease(h + 0.3, h + 0.95, s))
    if (i === down) return mixBody(first, onHisKnees(id, s), ease(t + 0.2, t + 1.05, s))
    if (i === points) return mixBody(first, pointing(id, s, own(id, 34) < 0.5 ? 1 : -1), ease(t + 0.35, t + 0.95, s))
    if (arms.includes(i)) {
      const mate = at(ids[arms[0] === i ? arms[1]! : arms[0]!]!)
      if (mate) { const l = (mate.x - me.x) * Math.cos(me.yaw) - (mate.z - me.z) * Math.sin(me.yaw) > 0 ? 1 : -1, free = mixBody(easy(id, s), cheering(id, s, l > 0 ? 'R' : 'L'), ease(t + late, t + 0.7 + late, s)); return { ...free, ...(l > 0 ? { L: round(me, mate, 1, 1) } : { R: round(me, mate, -1, 1) }) } }
    }
    return mixBody(first, wild ? then : first, ease(t - 0.5 + late, t + 0.2 + late, s))
  }
  return { men: spots.map((m) => ({ id: m.id, path: step.get(m.id) ?? stand(m.x, m.z, m.yaw) })), body, holds: hugs.map(([i, j]) => [ids[i!]!, ids[j!]!]) }
}

const TABLE = { x: 0, z: 3 } as const
const onTable = (y = TABLE_FT): PropAt => ({ p: [TABLE.x, y, TABLE.z], yaw: Math.PI, tilt: 0 })

/** The best man of the playoffs, his award in his hands; a goalie stands beside it. */
function best(o: CupInput): Stretch | null {
  const m = o.mvp
  if (!m) return null
  const secs = 7, him = { x: TABLE.x, z: TABLE.z + 1.75 }, keeper = o[m.side].goalie === m.id, sad = m.side !== o.winner
  if (!keeper && !o[m.side].ids.includes(m.id)) return null
  const ring = ringOf(o[m.side].ids.filter((id) => id !== m.id).slice(0, 9), him, 9.5, 21, 3.4, false), mates = ring.men
  const me: Path = comes({ x: 5.5, z: him.z + 1.5 }, him, -0.8, 1.3, Math.PI, 0.35)
  const held = (q: Spot, s: number): PropAt => { const up = sad ? 0 : ease(3, 4, s); return { p: inRink(q, [0, 3.2 + 0.45 * up, 1.2 + 0.1 * up]), yaw: q.yaw, tilt: 0.06 } }
  const prop = (q: Spot, s: number): PropAt => mixProp(onTable(), held(q, s), ease(1.75, 2.7, s))
  const body: Act['body'] = (id, s, now, at) => {
    if (id !== m.id) return sad ? (own(id, 22) < 0.6 ? clapping(id, s, 0.7) : easy(id, s, 0.8)) : ring.body(id, s, now, at)
    const b = easy(id, s, sad ? 0.8 : 0.05, now.v), c = prop(now, s), k = ease(1.15, 1.75, s), up = sad ? 0 : ease(3, 4, s)
    const arm = (l: 1 | -1, base: Arm): Arm => ({ ...base, out: [l * 0.8, -0.8, -0.2], world: { p: gripAt(c, l, AWARD.grip), k, palm: [-l * Math.cos(now.yaw), 0, l * Math.sin(now.yaw)], fingers: [Math.sin(now.yaw), -0.8 + 0.5 * ease(1.75, 2.7, s) + 0.25 * up, Math.cos(now.yaw)] } })
    return { ...b, trunk: [b.trunk[0], b.trunk[1] + 0.3 * k * (1 - ease(1.9, 2.8, s)), 0], look: [b.look[0] * 0.5, sad ? 0.4 : 0.32 * k * (1 - ease(2.6, 3.2, s)) - 0.18 * up], L: arm(1, b.L), R: arm(-1, b.R) }
  }
  const goalie = keeper ? { [m.side]: (s: number): { at: Spot; shape: Shape } => ({ at: { x: 3.35, z: TABLE.z + 0.9, yaw: Math.PI + 0.12 }, shape: joyful(s * 0.55, sad ? 0 : ease(2.6, 3.5, s) * (1 - ease(5.2, 6.2, s))) }) } : {}
  const mine = keeper ? mates : [{ id: m.id, path: me }, ...mates]
  return {
    name: 'best', secs, home: m.side === 'home' ? mine : [], away: m.side === 'away' ? mine : [],
    act: { body, head: heads(o, false), goalie, props: (s, at) => { const q = keeper ? null : at(m.id); return { table: { ...TABLE, yaw: 0 }, award: q ? prop(q, s) : onTable() } } },
    shots: [{ secs: 1, name: 'man', cam: keeper ? between([4.5, 5.2, -10.5, 1.6, 4.2, 3.4, 28], [3.2, 5.2, -9.2, 1.6, 4.25, 3.4, 28]) : between([-4.6, 5.4, -9.2, 0.2, 4.3, 4.6, 29], [-3.2, 5.3, -7.8, 0, 4.7, 4.7, 28]) }],
  }
}

/** The captain takes it off the table and it goes up. */
function lift(name: string, o: CupInput, secs: number, shots: Stretch['shots'], others: Stretch['home'] = [], otherBody?: Act['body']): Stretch {
  const side = o.winner, ids = o[side].ids, cap = captainOf(o), him = { x: TABLE.x, z: TABLE.z + 1.75 }
  const keeper = { x: 9.6, z: TABLE.z + 6.2 }
  const path = comes({ x: -6, z: him.z + 1.2 }, him, -0.8, 1.2, Math.PI, 0.35), ring = ringOf(ids.filter((id) => id !== cap).slice(0, 10), him, 8.6, 31, 3.1, true, [keeper]), mates = ring.men
  const up = (s: number): number => ease(2.35, 3.7, s), prop = (q: Spot, s: number): PropAt => mixProp(onTable(), heldBy(q, up(s), s), ease(1.75, 2.45, s))
  const body: Act['body'] = (id, s, now, at) => {
    if (id === cap) {
      const c = prop(now, s), k = ease(1.05, 1.65, s), b = withCup(id, s, up(s), gripAt(c, 1, gripUp(up(s), 1)), gripAt(c, -1, gripUp(up(s), -1)), now.yaw, 1), glad = 0.08 * ease(3.6, 4.4, s) * Math.sin(TAU * 0.55 * s)
      const bend = 0.22 * k * (1 - ease(1.7, 2.4, s))
      return mixBody(easy(id, s, 0, now.v), { ...b, trunk: [b.trunk[0] + glad, b.trunk[1] + bend, 0], look: [b.look[0], b.look[1] + bend] }, k)
    }
    if (!ids.includes(id)) return otherBody ? otherBody(id, s, now, at) : easy(id, s, 0.8)
    return ring.body(id, s, now, at)
  }
  const mine = [{ id: cap, path }, ...mates]
  return {
    name, secs, home: side === 'home' ? mine : others, away: side === 'home' ? others : mine, shots,
    act: { body, holds: ring.holds, head: heads(o, true), goalie: { [side]: (s: number) => ({ at: { ...keeper, yaw: Math.PI + 0.75 }, shape: joyful(s, ease(3, 3.8, s)) }) }, props: (s, at) => { const q = at(cap); return { table: { ...TABLE, yaw: 0 }, cup: q ? prop(q, s) : onTable() } } },
  }
}

const LAP_FTPS = 9.5
/** He takes it round: gliding with the Cup over his head, some of the others behind him. `n`: which part of the ice. */
function lap(id: string, o: CupInput, n: number): Stretch {
  const side = o.winner, d = n % 2 ? -1 : 1, z0 = [-15, 13, -10, 15, -13][n % 5]!, secs = 3.4, away = z0 > 0 ? 1 : -1
  const way = (x0: number, z: number, wob: number): Path => (s) => { const a = 0.16 * Math.sin(0.5 * s + wob); return { x: d * (x0 + LAP_FTPS * s), z: z + 1.2 * Math.sin(0.5 * s + wob), yaw: d * (Math.PI / 2) - d * a } }
  const mates = o[side].ids.filter((q) => q !== id).slice(n, n + 5), off: Array<[number, number]> = [[-7.5, 3.4], [-9, -3], [-13.5, 1.2], [-16, -4.2], [-17.5, 5]]
  const body: Act['body'] = (q, s, now) => {
    if (q === id) { const c = heldBy(now, 1, s), b = withCup(q, s, 1, gripAt(c, 1, CUP.base), gripAt(c, -1, CUP.base), now.yaw, 1), g = easy(q, s * 1.35, 0, 3); return { ...b, hip: g.hip, footL: g.footL, footR: g.footR, trunk: [0.05 * Math.sin(s * 1.7), 0.05, g.trunk[2]] } }
    const c = own(q, 41) < 0.16 ? pointing(q, s, own(q, 42) < 0.5 ? 1 : -1) : own(q, 41) < 0.6 ? cheering(q, s, own(q, 42) < 0.5 ? 'L' : 'R') : clapping(q, s), g = easy(q, s * 1.35, 0, 3)
    return { ...c, hip: g.hip, footL: g.footL, footR: g.footR }
  }
  const x0 = -16, him = way(x0, z0, n), mine = [{ id, path: him }, ...mates.map((q, i) => ({ id: q, path: way(x0 + off[i]![0], z0 + off[i]![1] * -away, n + 0.6 + i * 0.7) }))]
  // (every lap from somewhere else: close beside him, from across the ice, low in front)
  const [ahead, high, wide, fov, ly] = ([[11.5, 4.9, 10.5, 32, 5.15], [6, 9.5, 21, 28, 5], [15.5, 3.7, 6.5, 33, 5.4]] as const)[n % 3]!
  const cam = (s: number, u: number): CamPose => { const p = him(s); return { px: p.x + d * (ahead - 3 * u), py: high, pz: p.z + away * wide, lx: p.x - d * 0.4, ly, lz: p.z, fov } }
  return { name: `lap-${id}`, secs, home: side === 'home' ? mine : [], away: side === 'away' ? mine : [], act: { body, head: heads(o, true), props: (s, at) => { const q = at(id); return q ? { cup: heldBy(q, 1, s) } : {} } }, shots: [{ secs: 1, name: 'beside', cam }] }
}

/** From one man to the next: both have it, one lets go, and up it goes. */
function pass(from: string, to: string, o: CupInput, n: number): Stretch {
  const side = o.winner, x = n % 2 ? 9 : -9, z = -5, near = 1.5, secs = 3.5, d = n % 2 ? -1 : 1
  const G: Path = stand(x - d * near, z, (d * Math.PI) / 2), T: Path = stand(x + d * near, z, (-d * Math.PI) / 2)
  const both = (s: number): PropAt => ({ p: [x, 2.95 + 0.04 * Math.sin(s * 2), z], yaw: (d * Math.PI) / 2, tilt: 0 })
  const his = (q: Spot, s: number): PropAt => { const h = heldBy(q, ease(1.55, 2.6, s), s); return { ...h, yaw: h.yaw + Math.PI, tilt: -h.tilt } }
  const cup = (q: Spot, s: number): PropAt => mixProp(both(s), his(q, s), ease(1.1, 1.7, s))
  const ring = ringOf(o[side].ids.filter((q) => q !== from && q !== to).slice(n, n + 7), { x, z }, 9, 51 + n, 1.9, true), mates = ring.men
  const body: Act['body'] = (id, s, now, at) => {
    if (id === from || id === to) {
      const r = at(to)
      if (!r) return easy(id, s)
      const c = cup(r, s), up = ease(1.55, 2.6, s), k = id === from ? 1 - ease(0.95, 1.45, s) : ease(-0.6, 0.35, s)
      // (one Cup: the giver's left hand and the taker's right are on the same handle, one over the other)
      const flip = id === to ? -1 : 1, g = (l: 1 | -1): V3 => (id === from ? CUP.grip : gripUp(up, l, CUP.low)), b = withCup(id, s, id === to ? up : 0, gripAt(c, flip as 1 | -1, g(1)), gripAt(c, -flip as 1 | -1, g(-1)), now.yaw, 1)
      const free = id === from ? mixBody(easy(id, s), cheering(id, s), ease(2.1, 2.8, s)) : easy(id, s)
      return mixBody(free, b, k)
    }
    return ring.body(id, s, now, at)
  }
  const mine = [{ id: from, path: G }, { id: to, path: T }, ...mates]
  return { name: `pass-${to}`, secs, home: side === 'home' ? mine : [], away: side === 'away' ? mine : [], act: { body, holds: ring.holds, head: heads(o, true), props: (s, at) => { const q = at(to); return { cup: q ? cup(q, s) : both(s) } } }, shots: [{ secs: 1, name: 'two', cam: (s, u) => { const k = ease(1.35, 2.5, s); return { px: x + d * (0.8 * u - 4.6), py: 5.3 - 0.4 * k, pz: z - 11.5 + 0.4 * u - 1.4 * k, lx: x + d * (0.3 + 0.7 * k), ly: 4.7 + 1.55 * k, lz: z, fov: 29 + 7 * k } } }] }
}

/** When the flashes go (s into the picture), and how long the picture is before what comes up over it. */
const FLASH = [2.75, 3.3] as const, PICTURE_S = 4.1
/** Everybody round it at centre ice: the last of them comes in at a wave of a teammate's arm, they close up, the flash goes, and then they cannot hold it any longer. */
function picture(o: CupInput): Stretch {
  const side = o.winner, ids = o[side].ids, cap = captainOf(o), rest = ids.filter((id) => id !== cap)
  const front = [rest[1], rest[3], cap, rest[2], rest[4]].filter((x): x is string => !!x), back = [rest[0], ...rest.slice(5, 12)].filter((x): x is string => !!x), zf = 2, zb = 5
  const row = (l: string[], gap: number, z: number, bend: number): Array<{ id: string; path: Path; x: number }> => l.map((id, i) => { const x = (i - (l.length - 1) / 2) * gap; return { id, x, path: stand(x, z - bend * x * x, Math.PI + x * 0.028) } })
  const F = row(front, 3.35, zf, 0.012), B = row(back, 2.42, zb, 0.012), c: PropAt = { p: [0, 0.02, zf - 1.25], yaw: Math.PI, tilt: 0 }
  c.p[0] = F.find((q) => q.id === cap)!.x
  // the last of the back row is late; the man he will stand beside calls him in
  const late = B.length > 3 ? B[0]! : null
  if (late) { const to = late.path(0); late.path = comes({ x: to.x - 11, z: to.z + 2.4 }, to, -0.7, 1.55, to.yaw, 0.5) }
  const body: Act['body'] = (id, s, me, at) => {
    const i = B.findIndex((q) => q.id === id), loose = ease(FLASH[1] + 0.12, FLASH[1] + 0.7, s) * (0.6 + 0.4 * own(id, 81)), shift = Math.sin(TAU * (0.31 + 0.12 * own(id, 82)) * s + own(id, 83) * 9), lens = ease(1.9, 2.4, s) * (1 - loose)
    // (until the lens has them they look about and say things to the man beside them)
    const talk = (1 - lens) * (own(id, 84) - 0.5) * 1.3 * (0.6 + 0.4 * Math.sin(s * 1.7 + own(id, 85) * 6))
    if (i >= 0) {
      const b = easy(id, s), l = B[i - 1] && at(B[i - 1]!.id), r = B[i + 1] && at(B[i + 1]!.id), up = cheering(id, s * 0.9), come = late ? ease(1.4, 2, s) : 1
      // (his left is toward -x: they look at the lens)
      const kl = i === 1 && late ? come : i === 0 ? 1 : 1, kr = i === 0 && late ? come : 1
      const base: Body = { ...b, hip: [b.hip[0] + 0.09 * shift, b.hip[1] - 0.02 * Math.abs(shift), b.hip[2], b.hip[3]], trunk: [b.trunk[0] + 0.05 * shift, 0.06 + 0.06 * loose, b.trunk[2] - 0.05 * shift], look: [b.look[0] * 0.3 + talk, 0.02 - 0.1 * loose] }
      const freeL = mixBody(base, { ...base, L: up.L }, loose).L, freeR = mixBody(base, { ...base, R: up.R }, loose).R
      const called: Body = { ...base, look: [base.look[0] + 0.75 * (1 - come), 0], trunk: [base.trunk[0] + 0.25 * (1 - come), base.trunk[1], base.trunk[2]], L: beckon(s) }
      const set: Body = { ...base, L: l && kl > 0 ? round(me, l, 1, kl, i === 1 && late ? called.L : base.L) : i === 1 && late ? called.L : freeL, R: r && kr > 0 ? round(me, r, -1, kr, base.R) : freeR }
      return i === 1 && late ? { ...called, L: set.L, R: set.R } : set
    }
    const k = kneeling(id, s), n = F.findIndex((q) => q.id === id), sway: Body = { ...k, hip: [k.hip[0] + 0.05 * shift, k.hip[1], k.hip[2], k.hip[3]], trunk: [k.trunk[0] + 0.06 * shift, k.trunk[1], k.trunk[2] - 0.04 * shift], look: [k.look[0] + talk, k.look[1] - 0.12 * loose] }
    // (the outer arm: beside him is another man's)
    if (id !== cap) { const up = cheering(id, s), one = n < F.length / 2 ? { L: up.L } : { R: up.R }, low = (a: Arm): Arm => ({ ...a, at: [a.at[0], a.at[1] - 1.05, a.at[2]] }); return mixBody(sway, { ...sway, fists: true, ...(one.L ? { L: low(one.L) } : { R: low(one.R!) }) }, loose) }
    const arm = (g: 1 | -1): Arm => ({ at: [g * 0.6, 2, 1.2], out: [g, 0, -0.3], world: { p: gripAt(c, g, [0.46, 1.86, 0.05]), k: 1, palm: [g, -0.15, 0], fingers: [0, -0.7, -0.7] } })
    return { ...sway, hip: [0, 1.95, -0.02, 0], trunk: [0, 0.24, 0], look: [k.look[0] + talk * 0.5, -0.02], L: arm(1), R: arm(-1) }
  }
  const mine = [...F, ...B].map(({ id, path }) => ({ id, path })), blink = (s: number): number => FLASH.reduce((m, t) => Math.max(m, s < t ? 0 : Math.exp(-(s - t) / 0.07)), 0)
  return {
    name: 'picture', secs: PICTURE_S, home: side === 'home' ? mine : [], away: side === 'away' ? mine : [],
    act: { body, head: heads(o, true), goalie: { [side]: (s: number) => ({ at: { x: (B.length / 2) * 2.42 + 2.1, z: zb - 0.6, yaw: Math.PI + 0.22 }, shape: joyful(s * 0.5, 0) }) }, props: (s) => ({ cup: c, flash: { p: [0, 4.5, -12], k: blink(s) } }) },
    shots: [{ secs: 1, name: 'team', cam: between([0.6, 6.4, -23.6, 1.1, 3.5, 3.4, 32.5], [0.6, 5.6, -21, 1.1, 3.4, 3.4, 32]) }],
  }
}
/** An arm out toward the man who is late, the hand pulling him in. */
const beckon = (s: number): Arm => { const k = 0.5 + 0.5 * Math.sin(TAU * 1.35 * s); return { at: [1.95 - 0.62 * k, 4.55 + 0.5 * k, 0.95 - 0.2 * k], out: [0.7, -0.9, 0.1], palm: [-0.4 - 0.4 * k, 0.6, 0.3] } }

export function cupStretches(o: CupInput): Stretch[] {
  const rng = mulberry32(o.seed ^ 0x77c1), win = o.winner, lose: Side = win === 'home' ? 'away' : 'home', e: 1 | -1 = win === 'home' ? -1 : 1, d = rng() < 0.5 ? 1 : -1
  const down = (ids: string[], x: number, z0: number, gap: number, look: { x: number; z: number }): Stretch['home'] => ids.map((id, i) => { const z = z0 + i * gap + own(id, 61) * 1.2, px = x + own(id, 62) * 2.4; return { id, path: stand(px, z, Math.atan2(look.x - px, look.z - z)) } })
  const low: Act['body'] = (id, s, me) => (own(id, 63) < 0.42 ? spent(id, s) : easy(id, s, 1, me.v))
  const there = { x: e * 70, z: -2, e }
  if (o.ours === 'lost') {
    const mine = down(o[lose].ids.slice(0, 6), e * 24, -13, 4.3, there), backs = o[lose].ids.slice(0, 5).map((id, i) => { const x = -7.4 + i * 3.7 + own(id, 64), z = -16.5 + own(id, 65) * 1.6; return { id, path: stand(x, z, Math.atan2(TABLE.x - x, TABLE.z - z)) } })
    return [
      mob('cold-watch', 6, win, o, there, true, mine, low, [{ secs: 1, name: 'line', cam: between([e * 7.5, 5.4, -15.5, e * 27, 3.9, -3.5, 27], [e * 9, 5.3, -14.5, e * 28, 3.9, -3.5, 26]) }]),
      ...handshakeStretches({ ...o, short: true }),
      lift('cold-lift', o, 7.5, [{ secs: 1, name: 'past-them', cam: between([d * 5.5, 6.2, -29, 0, 4.9, 2, 25], [d * 4, 6.1, -28, 0, 5.1, 2, 24]) }], backs, (id, s, me) => easy(id, s, 0.9, me.v)),
    ]
  }
  const ids = o[win].ids, cap = o.captains[win] && ids.includes(o.captains[win]!) ? o.captains[win]! : ids[0]!, line = o.lap.filter((id) => id !== cap && ids.includes(id)).slice(0, 3)
  const out: Stretch[] = [
    mob('mob', 7.2, win, o, there, false, down(o[lose].ids.slice(0, 4), e * 32, 14, 4, { x: 0, z: 10 }), low, [
      { secs: 3.4, name: 'wide', cam: between([e * 34, 13, -33, e * 63, 2.5, -2, 36], [e * 40, 10.5, -28, e * 67, 3, -2, 34]) },
      { secs: 3.8, name: 'close', cam: between([e * 56, 6.2, -15.5, e * 69, 4.2, -2, 31], [e * 58, 6, -14.5, e * 69.5, 4.3, -2, 31]) },
    ]),
    ...handshakeStretches({ ...o, short: true }),
  ]
  const b = best(o)
  if (b) out.push(b)
  out.push(lift('captain', o, 7, [
    { secs: 2.6, name: 'table', cam: between([-3.4, 5.2, -8.2, 0, 4, 4, 30], [-3, 5.1, -7.6, 0, 4.2, 4, 30]) },
    { secs: 4.4, name: 'up', cam: between([2.6, 4.7, -9.6, 0, 5.6, 4.4, 33], [3.6, 4.6, -8.8, 0, 5.8, 4.4, 33]) },
  ]))
  out.push(lap(cap, o, 0))
  line.forEach((id, i) => out.push(pass(i ? line[i - 1]! : cap, id, o, i), lap(id, o, i + 1)))
  out.push(picture(o))
  return out
}
