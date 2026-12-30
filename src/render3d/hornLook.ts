/**
 * After a period's horn: the tape goes straight on to the next period's opening draw, so where the men are for the few
 * seconds before the highlights is worked out here. Each lets his skates run, then turns for his own bench; the puck slides
 * on. Pure: the same last frames give the same seconds, however often they are looked at.
 */
import type { PosSnapshot } from '../render2d/timeline'
import { clampToRink, normXtoWorld, normYtoWorld, wrapAngle } from './math'
import { boardsRoom } from './rinkShape'
import { NET_DEPTH, NET_HALF_W, netPush } from '@engine/agent/rink'
import { inTheWay, LATER_S, nearLens, type Mover } from './camera/clearLine'
import { comingStand } from './camera/comingHome'
import { togetherPose } from './camera/directorCams'

/**
 * `secs` worked out; `glide` s before the first man turns, `each` s more for every next one; `coast` s, how slowly he loses his
 * way; `pace` ft/s home, reached at `push` ft/s2; `room` ft kept between two men; never nearer than `body`; `turn` rad/s; `shot` s after the horn the
 * picture goes to one of them, and it is over at `until`. `still`: how fast the wide camera comes to rest at the horn (s).
 */
export const HORN = { secs: 6, glide: 0.35, each: 0.16, coast: 1.9, pace: 11, push: 11, room: 5, body: 2.6, turn: 3, shot: 1.15, until: 3.8, still: 0.35 } as const

/**
 * The end of the game. The winners go to their goalie, or to the man who has just won it: `pace` and `push` as above, `home` the
 * losers' own pace; round him at `ring` ft, `slots` (deg off the way to centre ice, + away from the lens). He comes `out` ft of
 * his crease to them. The beaten goalie is seen from HORN.shot; the picture is theirs once two have come (between `first` and
 * `last` s), for `hold` s. `secs` worked out: a game won by its last goal has its celebration and its replay in them.
 */
export const FINAL = { secs: 14, pace: 24, push: 15, home: 8, ring: 5, out: 3, slots: [22, 60, 98, 136, -150, -115], first: 3.2, last: 5.6, hold: 3.6 } as const
/** The game was won: by whom, and by the goal of this man at the very end (`scorer`); `lens`: the side (z) they are seen from. */
export interface Won { departing?: string; side: 'home' | 'away'; scorer?: string; lens?: 1 | -1 }

const STEP = 1 / 30
const BENCH_X = { home: -26, away: 26 } as const

interface Man { side: 'home' | 'away'; x: number; z: number; vx: number; vz: number; face: number | undefined; toX: number; toZ: number; goS: number; to?: { x: number; z: number; deg: number }; id?: string }

/** The nets and the goalies in them: gone round. */
const NETS = [{ x: -89, z: 0, vx: 0, vz: 0 }, { x: 89, z: 0, vx: 0, vz: 0 }] as const
const NET_ROOM = 8

const toNorm = (x: number, z: number): { x: number; y: number } => ({ x: x / normXtoWorld(1), y: z / normYtoWorld(1) })

/** The seconds after the horn: `last` = the period's last picture, `before` = the one `beforeS` earlier (how fast each was going). */
export function hornWalk(last: PosSnapshot, before: PosSnapshot | null, beforeS: number, won?: Won): (u: number) => PosSnapshot {
  const men: Man[] = []
  const add = (side: 'home' | 'away'): void => {
    const ids = side === 'home' ? last.homeIds : last.awayIds
    const was = side === 'home' ? before?.homeIds : before?.awayIds
    const face = side === 'home' ? last.homeFacing : last.awayFacing
    last[side].forEach((p, k) => {
      const [x, z] = [normXtoWorld(p.x), normYtoWorld(p.y)]
      const j = ids?.[k] ? (was?.indexOf(ids[k]) ?? -1) : -1
      const q = j >= 0 ? before?.[side][j] : undefined
      let [vx, vz] = q && beforeS > 0 ? [(x - normXtoWorld(q.x)) / beforeS, (z - normYtoWorld(q.y)) / beforeS] : [0, 0]
      const v = Math.hypot(vx, vz)
      if (v > 28) { vx *= 28 / v; vz *= 28 / v }
      men.push({ side, x, z, vx, vz, face: face?.[k], toX: BENCH_X[side] + (k - 2) * 4, toZ: 38.5, goS: 0, ...(ids?.[k] ? { id: ids[k] as string } : {}) })
    })
  }
  add('home')
  add('away')
  // (the nearest to his bench turns first)
  ;[...men].sort((a, b) => Math.hypot(a.toX - a.x, a.toZ - a.z) - Math.hypot(b.toX - b.x, b.toZ - b.z)).forEach((m, i) => { m.goS = HORN.glide + HORN.each * i })
  const keeper = won && (won.side === 'home' ? last.homeGoalie : last.awayGoalie)
  const mid = { x: normXtoWorld(keeper?.x ?? 0), z: normYtoWorld(keeper?.y ?? 0) }
  const end = mid.x < 0 ? -1 : 1
  const hero = won?.scorer ? men.find((m) => m.id === won.scorer) : undefined
  if (won) {
    const own = men.filter((m) => m.side === won.side && m !== hero).sort((a, b) => Math.hypot(a.x - mid.x, a.z - mid.z) - Math.hypot(b.x - mid.x, b.z - mid.z))
    // (the places the lens sees best first: the last are for a fifth and a sixth man)
    const free: number[] = FINAL.slots.slice(0, Math.max(4, own.length))
    const spot = (deg: number): { x: number; z: number } => {
      const a = (deg * Math.PI) / 180
      return { x: mid.x - end * (FINAL.out + Math.cos(a) * FINAL.ring), z: mid.z * 0.5 - (won.lens ?? -1) * Math.sin(a) * FINAL.ring }
    }
    // (the way round that is shortest for them all: their paths do not cross)
    let best: number[] = []
    let least = Infinity
    const seat = (i: number, left: number[], got: number[], cost: number): void => {
      if (cost >= least) return
      const m = own[i]
      if (!m || !left.length) { least = cost; best = got; return }
      for (const deg of left) { const p = spot(deg); seat(i + 1, left.filter((q) => q !== deg), [...got, deg], cost + (p.x - m.x) ** 2 + (p.z - m.z) ** 2) }
    }
    seat(0, free, [], 0)
    own.forEach((m, i) => {
      m.goS = 0.25 + 0.12 * i
      if (hero) return
      const deg = best[i]
      if (deg !== undefined) m.to = { ...spot(deg), deg }
    })
  }
  const him = { x: mid.x - end * FINAL.out, z: mid.z * 0.5, vx: 0, vz: 0 }
  let [px, pz] = [normXtoWorld(last.puck.x), normYtoWorld(last.puck.y)]
  const pb = before?.puck ?? last.puck
  let [pvx, pvz] = beforeS > 0 ? [(px - normXtoWorld(pb.x)) / beforeS, (pz - normYtoWorld(pb.y)) / beforeS] : [0, 0]
  const pv = Math.hypot(pvx, pvz)
  if (pv > 40) { pvx *= 40 / pv; pvz *= 40 / pv }
  // The goal that ended the game: the last picture has the puck at the line at full speed, and it slid on out through the back of
  // the net (Max, 2026-12-27: "shots go through the net but only in overtime"). It goes in and the mesh keeps it.
  const puckEnd = px < 0 ? -1 : 1
  const mouth = NETS[1].x
  const netted = Math.abs(pz) < NET_HALF_W + 0.5 && (Math.abs(px) > mouth && Math.abs(px) < mouth + NET_DEPTH || (won?.scorer !== undefined && Math.abs(px) > mouth - 25))
  if (netted && won?.scorer && Math.abs(px) < mouth + 1) pvx = puckEnd * Math.max(25, pvx * puckEnd)
  // (a high one falls: it was on the ice in the next picture)
  let [up, pvy] = [Math.max(0, Math.min(netted ? 3.7 : 9, last.puckZ ?? 0)), 0]

  const snap = (t = 0): PosSnapshot => {
    // (their goalie comes out to them)
    const k = won && !hero ? Math.max(0, Math.min(1, (t - 0.8) / 2.6)) : 0
    const e = k * k * (3 - 2 * k)
    const met = toNorm(mid.x - end * FINAL.out * e, mid.z * (1 - 0.5 * e))
    const pick = (side: 'home' | 'away'): Man[] => men.filter((m) => m.side === side)
    const { focus: _focus, homeJobs: _h, awayJobs: _a, ...rest } = last
    return {
      ...rest, carrier: null, puck: toNorm(px, pz), puckZ: up,
      ...(won && !hero ? (won.side === 'home' ? { homeGoalie: met } : { awayGoalie: met }) : {}),
      home: pick('home').map((m) => toNorm(m.x, m.z)), away: pick('away').map((m) => toNorm(m.x, m.z)),
      ...(last.homeFacing ? { homeFacing: pick('home').map((m) => m.face) } : {}),
      ...(last.awayFacing ? { awayFacing: pick('away').map((m) => m.face) } : {}),
    }
  }
  const film: PosSnapshot[] = [snap()]
  for (let t = STEP; t <= (won ? FINAL.secs : HORN.secs) + 1e-6; t += STEP) {
    for (const m of men) {
      let [ax, az] = [-m.vx / HORN.coast, -m.vz / HORN.coast]
      const mate = won !== undefined && m.side === won.side && m !== hero
      const at = mate ? hero ?? m.to : undefined
      const [dx, dz] = [(at?.x ?? m.toX) - m.x, (at?.z ?? m.toZ) - m.z]
      // (to the man who won it: up to him, not into him)
      const d = Math.max(0, Math.hypot(dx, dz) - (at && hero ? FINAL.ring : 0)) || 1e-3
      const way = Math.hypot(dx, dz) || 1
      const exit = !!won?.departing && m.id === won.departing
      if ((exit || t > m.goS) && m !== hero) {
        const want = Math.min(mate ? FINAL.pace : exit ? 19 : won ? FINAL.home : HORN.pace, d * (mate ? 1.3 : 0.9))
        ax = ((dx / way) * want - m.vx) * 2.2
        az = ((dz / way) * want - m.vz) * 2.2
      }
      for (const o of won && !hero ? [...men, ...NETS, him] : [...men, ...NETS]) {
        // (a third of a second on: he sees the other man coming)
        const [ox, oz] = [m.x + m.vx * 0.33 - o.x - o.vx * 0.33, m.z + m.vz * 0.33 - o.z - o.vz * 0.33]
        const r = Math.hypot(ox, oz)
        // (round their goalie they stand closer, and by the net)
        const there = m.to !== undefined && Math.hypot(m.to.x - m.x, m.to.z - m.z) < 5
        const room = 'goS' in o ? (there ? 3 : HORN.room) : o === him ? 4 : there ? 5 : NET_ROOM
        if (o === m || r > room || r < 1e-3) continue
        const k = ((room - r) / room) * (mate ? 48 : 24)
        ax += (ox / r) * k
        az += (oz / r) * k
      }
      const a = Math.hypot(ax, az)
      const push = mate ? FINAL.push : HORN.push
      const s = a > push ? push / a : 1
      m.vx += ax * s * STEP
      m.vz += az * s * STEP
    }
    for (const m of men) {
      const x = m.x + m.vx * STEP
      const z = m.z + m.vz * STEP
      // (along the boards, not into them; a man already on them stays as near as he was)
      const near = Math.min(3, Math.max(0.5, boardsRoom(m.x, m.z)))
      const at = boardsRoom(x, z) < near ? clampToRink(x, z, near) : { x, z }
      m.vx = (at.x - m.x) / STEP
      m.vz = (at.z - m.z) / STEP
      m.x = at.x
      m.z = at.z
      // (with them: turned to him)
      const by = m.to && Math.hypot(m.to.x - m.x, m.to.z - m.z) < 4 ? { x: mid.x - end * FINAL.out - m.x, z: mid.z * 0.5 - m.z } : null
      if (m.face !== undefined && (by || Math.hypot(m.vx, m.vz) > 2)) {
        const to = wrapAngle((by ? Math.atan2(by.z, by.x) : Math.atan2(m.vz, m.vx)) - m.face)
        m.face = wrapAngle(m.face + Math.max(-HORN.turn * STEP, Math.min(HORN.turn * STEP, to)))
      }
    }
    // (still too near: both give way, no faster than a side step)
    for (const m of men) for (const o of men) {
      const r = Math.hypot(m.x - o.x, m.z - o.z)
      if (o === m || r >= HORN.body || r < 1e-3) continue
      const by = Math.min(won ? 0.2 : 0.12, (HORN.body - r) / 2)
      // (and neither goes on into the other: what is left of their closing speed is braked, half by each)
      const [nx, nz] = [(m.x - o.x) / r, (m.z - o.z) / r]
      const closing = won ? -((m.vx - o.vx) * nx + (m.vz - o.vz) * nz) : 0
      if (closing > 0) {
        m.vx += (nx * closing) / 2
        m.vz += (nz * closing) / 2
        o.vx -= (nx * closing) / 2
        o.vz -= (nz * closing) / 2
      }
      const at = clampToRink(m.x + ((m.x - o.x) / r) * by, m.z + ((m.z - o.z) / r) * by, 0.5)
      m.x = at.x
      m.z = at.z
    }
    pvy -= 32 * STEP
    up = Math.max(0, up + pvy * STEP)
    const k = Math.exp(-STEP / 1.4)
    pvx *= k
    pvz *= k
    if (netted) {
      const [x, z] = [px + pvx * STEP, pz + pvz * STEP]
      const deep = mouth + NET_DEPTH - 0.8
      const wide = NET_HALF_W - 0.5
      if (x * puckEnd > deep) { pvx *= -0.06; pvz *= 0.2 }
      if (Math.abs(z) > wide) pvz *= -0.1
      px = puckEnd * Math.min(deep, x * puckEnd)
      pz = Math.max(-wide, Math.min(wide, z))
      // (in the net it dies)
      if (px * puckEnd > mouth + 1) { pvx *= 0.8; pvz *= 0.8 }
    } else {
      const p = clampToRink(px + pvx * STEP, pz + pvz * STEP, 0.5)
      if (Math.abs(p.x - px - pvx * STEP) > 1e-6) pvx *= -0.3
      if (Math.abs(p.z - pz - pvz * STEP) > 1e-6) pvz *= -0.3
      // (off the outside of a net, never through it)
      const off = netPush(p.x, p.z, p.x < 0 ? -1 : 1, 0.2)
      if (off) {
        if (off.nx && pvx * off.nx < 0) pvx *= -0.3
        if (off.ny && pvz * off.ny < 0) pvz *= -0.3
      }
      px = off?.x ?? p.x
      pz = off?.y ?? p.z
    }
    film.push(snap(t))
  }
  const mix = (a: { x: number; y: number }, b: { x: number; y: number }, f: number): { x: number; y: number } => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f })
  const turn = (a: (number | undefined)[] | undefined, b: (number | undefined)[] | undefined, f: number): (number | undefined)[] | undefined =>
    a?.map((q, i) => { const n = b?.[i]; return q === undefined || n === undefined ? q : q + wrapAngle(n - q) * f })
  return (u) => {
    const k = Math.max(0, Math.min(film.length - 1, u / STEP))
    const i = Math.min(film.length - 2, Math.floor(k))
    const [a, b, f] = [film[i]!, film[i + 1]!, k - i]
    const [hf, af] = [turn(a.homeFacing, b.homeFacing, f), turn(a.awayFacing, b.awayFacing, f)]
    return {
      ...a, puck: mix(a.puck, b.puck, f), puckZ: a.puckZ! + (b.puckZ! - a.puckZ!) * f, homeGoalie: mix(a.homeGoalie, b.homeGoalie, f), awayGoalie: mix(a.awayGoalie, b.awayGoalie, f), home: a.home.map((p, j) => mix(p, b.home[j]!, f)), away: a.away.map((p, j) => mix(p, b.away[j]!, f)),
      ...(hf ? { homeFacing: hf } : {}), ...(af ? { awayFacing: af } : {}),
    }
  }
}

/** A goalie taken off for a sixth skater waits at his bench: he is not in his net at the end. */
export const inHisNet = (g: { x: number }): boolean => Math.abs(normXtoWorld(g.x)) > 60

/** When the picture goes to the winners round their goalie, and the middle of them. */
export function finalMeet(walk: (u: number) => PosSnapshot, side: 'home' | 'away'): { s: number; x: number; z: number } {
  let s: number = FINAL.first
  const keeper = (u: number): { x: number; z: number } => { const q = walk(u); const g = side === 'home' ? q.homeGoalie : q.awayGoalie; return { x: normXtoWorld(g.x), z: normYtoWorld(g.y) } }
  const come = (u: number): number => { const g = keeper(u); return walk(u)[side].filter((p) => Math.hypot(normXtoWorld(p.x) - g.x, normYtoWorld(p.y) - g.z) < 12).length }
  while (s < FINAL.last && come(s) < 2) s += 0.1
  return { s, ...keeper(FINAL.last) }
}
/** The side (z) the winners are seen from: the one with fewer of the others in the way. */
export function finalLens(walk: (u: number) => PosSnapshot, won: Won): 1 | -1 {
  const { s, x, z } = finalMeet(walk, won.side)
  const others = [s, s + 1.2, s + 2.4].flatMap((u) => walk(u)[won.side === 'home' ? 'away' : 'home'].map((p) => ({ x: normXtoWorld(p.x), z: normYtoWorld(p.y) })))
  const cost = (side: 1 | -1): number => {
    const c = togetherPose(x, z, side, 0)
    return Math.max(inTheWay({ x: c.px, z: c.pz }, { x, z }, others, 4), nearLens({ x: c.px, z: c.pz }, { x, z }, others, 4)) + (side > 0 ? 0.2 : 0)
  }
  return cost(1) < cost(-1) ? 1 : -1
}

/** Whose way home is seen: him with his face to the lens and nobody in front of it, one of this period's scorers first. */
export function hornMan(walk: (u: number) => PosSnapshot, scorers: readonly string[] = [], only?: 'home' | 'away'): string | null {
  const men = (u: number): Array<{ id: string; x: number; z: number }> => {
    const s = walk(u)
    return (only ? [only] : (['home', 'away'] as const)).flatMap((side) => s[side].flatMap((p, k) => { const id = (side === 'home' ? s.homeIds : s.awayIds)?.[k]; return id ? [{ id: id as string, x: normXtoWorld(p.x), z: normYtoWorld(p.y) }] : [] }))
  }
  const now = men(HORN.shot)
  const next = men(HORN.shot + 0.1)
  const later = LATER_S.map((s) => men(HORN.shot + s))
  const movers = now.map((m, i): Mover => ({ x: m.x, z: m.z, vx: (next[i]!.x - m.x) / 0.1, vz: (next[i]!.z - m.z) / 0.1, later: later.map((l) => ({ x: l[i]!.x, z: l[i]!.z })) }))
  let best: string | null = null
  let low = Infinity
  movers.forEach((m, i) => {
    const to = later[later.length - 1]![i]!
    // (a man already at his bench has nowhere to come from)
    const still = Math.max(0, 1 - Math.hypot(to.x - m.x, to.z - m.z) / 12)
    const cost = comingStand(m, movers.filter((o) => o !== m)).cost + still - (scorers.includes(now[i]!.id) ? 0.3 : 0)
    if (cost < low) { low = cost; best = now[i]!.id }
  })
  return best
}
