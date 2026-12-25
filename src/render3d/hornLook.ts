/**
 * After a period's horn: the tape goes straight on to the next period's opening draw, so where the men are for the few
 * seconds before the highlights is worked out here. Each lets his skates run, then turns for his own bench; the puck slides
 * on. Pure: the same last frames give the same seconds, however often they are looked at.
 */
import type { PosSnapshot } from '../render2d/timeline'
import { clampToRink, normXtoWorld, normYtoWorld, wrapAngle } from './math'
import { boardsRoom } from './rinkShape'
import { LATER_S, type Mover } from './camera/clearLine'
import { comingStand } from './camera/comingHome'

/**
 * `secs` worked out; `glide` s before the first man turns, `each` s more for every next one; `coast` s, how slowly he loses his
 * way; `pace` ft/s home, reached at `push` ft/s2; `room` ft kept between two men; never nearer than `body`; `turn` rad/s; `shot` s after the horn the
 * picture goes to one of them.
 */
export const HORN = { secs: 6, glide: 0.35, each: 0.16, coast: 1.9, pace: 11, push: 11, room: 5, body: 2.6, turn: 3, shot: 1.15 } as const

const STEP = 1 / 30
const BENCH_X = { home: -26, away: 26 } as const

interface Man { side: 'home' | 'away'; x: number; z: number; vx: number; vz: number; face: number | undefined; toX: number; toZ: number; goS: number }

/** The nets and the goalies in them: gone round. */
const NETS = [{ x: -89, z: 0, vx: 0, vz: 0 }, { x: 89, z: 0, vx: 0, vz: 0 }] as const
const NET_ROOM = 8

const toNorm = (x: number, z: number): { x: number; y: number } => ({ x: x / normXtoWorld(1), y: z / normYtoWorld(1) })

/** The seconds after the horn: `last` = the period's last picture, `before` = the one `beforeS` earlier (how fast each was going). */
export function hornWalk(last: PosSnapshot, before: PosSnapshot | null, beforeS: number): (u: number) => PosSnapshot {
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
      men.push({ side, x, z, vx, vz, face: face?.[k], toX: BENCH_X[side] + (k - 2) * 4, toZ: 38.5, goS: 0 })
    })
  }
  add('home')
  add('away')
  // (the nearest to his bench turns first)
  ;[...men].sort((a, b) => Math.hypot(a.toX - a.x, a.toZ - a.z) - Math.hypot(b.toX - b.x, b.toZ - b.z)).forEach((m, i) => { m.goS = HORN.glide + HORN.each * i })
  let [px, pz] = [normXtoWorld(last.puck.x), normYtoWorld(last.puck.y)]
  const pb = before?.puck ?? last.puck
  let [pvx, pvz] = beforeS > 0 ? [(px - normXtoWorld(pb.x)) / beforeS, (pz - normYtoWorld(pb.y)) / beforeS] : [0, 0]
  const pv = Math.hypot(pvx, pvz)
  if (pv > 40) { pvx *= 40 / pv; pvz *= 40 / pv }

  const snap = (): PosSnapshot => {
    const pick = (side: 'home' | 'away'): Man[] => men.filter((m) => m.side === side)
    const { focus: _focus, homeJobs: _h, awayJobs: _a, ...rest } = last
    return {
      ...rest, carrier: null, puck: toNorm(px, pz), puckZ: 0,
      home: pick('home').map((m) => toNorm(m.x, m.z)), away: pick('away').map((m) => toNorm(m.x, m.z)),
      ...(last.homeFacing ? { homeFacing: pick('home').map((m) => m.face) } : {}),
      ...(last.awayFacing ? { awayFacing: pick('away').map((m) => m.face) } : {}),
    }
  }
  const film: PosSnapshot[] = [snap()]
  for (let t = STEP; t <= HORN.secs + 1e-6; t += STEP) {
    for (const m of men) {
      let [ax, az] = [-m.vx / HORN.coast, -m.vz / HORN.coast]
      const [dx, dz] = [m.toX - m.x, m.toZ - m.z]
      const d = Math.hypot(dx, dz) || 1
      if (t > m.goS) {
        const want = Math.min(HORN.pace, d * 0.9)
        ax = ((dx / d) * want - m.vx) * 2.2
        az = ((dz / d) * want - m.vz) * 2.2
      }
      for (const o of [...men, ...NETS]) {
        // (a third of a second on: he sees the other man coming)
        const [ox, oz] = [m.x + m.vx * 0.33 - o.x - o.vx * 0.33, m.z + m.vz * 0.33 - o.z - o.vz * 0.33]
        const r = Math.hypot(ox, oz)
        const room = 'goS' in o ? HORN.room : NET_ROOM
        if (o === m || r > room || r < 1e-3) continue
        const k = ((room - r) / room) * 24
        ax += (ox / r) * k
        az += (oz / r) * k
      }
      const a = Math.hypot(ax, az)
      const s = a > HORN.push ? HORN.push / a : 1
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
      if (m.face !== undefined && Math.hypot(m.vx, m.vz) > 2) {
        const to = wrapAngle(Math.atan2(m.vz, m.vx) - m.face)
        m.face = wrapAngle(m.face + Math.max(-HORN.turn * STEP, Math.min(HORN.turn * STEP, to)))
      }
    }
    // (still too near: both give way, no faster than a side step)
    for (const m of men) for (const o of men) {
      const r = Math.hypot(m.x - o.x, m.z - o.z)
      if (o === m || r >= HORN.body || r < 1e-3) continue
      const by = Math.min(0.12, (HORN.body - r) / 2)
      const at = clampToRink(m.x + ((m.x - o.x) / r) * by, m.z + ((m.z - o.z) / r) * by, 0.5)
      m.x = at.x
      m.z = at.z
    }
    const k = Math.exp(-STEP / 1.4)
    pvx *= k
    pvz *= k
    const p = clampToRink(px + pvx * STEP, pz + pvz * STEP, 0.5)
    if (Math.abs(p.x - px - pvx * STEP) > 1e-6) pvx *= -0.3
    if (Math.abs(p.z - pz - pvz * STEP) > 1e-6) pvz *= -0.3
    px = p.x
    pz = p.z
    film.push(snap())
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
      ...a, puck: mix(a.puck, b.puck, f), home: a.home.map((p, j) => mix(p, b.home[j]!, f)), away: a.away.map((p, j) => mix(p, b.away[j]!, f)),
      ...(hf ? { homeFacing: hf } : {}), ...(af ? { awayFacing: af } : {}),
    }
  }
}

/** Whose way home is seen: him with his face to the lens and nobody in front of it, one of this period's scorers first. */
export function hornMan(walk: (u: number) => PosSnapshot, scorers: readonly string[] = []): string | null {
  const men = (u: number): Array<{ id: string; x: number; z: number }> => {
    const s = walk(u)
    return (['home', 'away'] as const).flatMap((side) => s[side].flatMap((p, k) => { const id = (side === 'home' ? s.homeIds : s.awayIds)?.[k]; return id ? [{ id: id as string, x: normXtoWorld(p.x), z: normYtoWorld(p.y) }] : [] }))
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
