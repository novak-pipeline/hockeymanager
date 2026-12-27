/**
 * HATS ON THE ICE: a man's third goal of the night, and the building throws its hats. Which goals get them, where every hat
 * comes from, how it flies, where it lies, and when the ice is clean again. Worked out from the tape, the goal and the clock
 * alone, so a seek, a replay and a second watch find every hat where it was. Pure; the 3D view (render3d/hatRain.ts) and the
 * 2D rink draw it. Nothing here touches the game: the clock, the events and the men are the engine's.
 *
 * World feet: x along the rink, z across it (the benches at +z), y up.
 */
import { playAbsT, streamPeriodBases, type GameStream } from '@domain'
import { HATS_SHOWN_S, thirdGoals } from './highlights'
import { PRE_DROP_S } from './playbackDirector'

/** `home`: a shower in waves (`at` s after the goal, `share` of them, `wide` s). `away`: the few who came with the visitors. */
export const HATS = {
  home: { n: 170, waves: [{ at: 2.5, share: 0.4, wide: 0.7 }, { at: 4.5, share: 0.34, wide: 0.7 }, { at: 6.4, share: 0.16, wide: 0.6 }], stray: [2, 10] },
  away: { n: 9, waves: [], stray: [2.4, 6.2] },
  /** Share that comes down in the end he scored in. */
  hisEnd: 0.68,
  /** Air holds a hat up: it falls at this (ft/s2). */
  fall: 19,
  /** The top of the glass, and how far a hat clears it (ft). */
  glass: 10, over: 1.2,
  /** Room to a man's way across the ice while they lie there, and from hat to hat (ft). */
  room: 3.4, apart: 1.1,
  /** A tape that ends first: the hats lie on for this long after the goal as far as the men's ways are looked at (s). */
  lookS: 13,
} as const

export interface HatTrick {
  /** Playback second of the third goal. */
  at: number
  scorer: string
  home: boolean
  /** The end he scored in (world x sign). */
  end: 1 | -1
  /** The ice is clean from here on: every watch level has cut away by now (playbackDirector.ts), and the next picture is the draw's (Infinity: the tape ends first). */
  clearAt: number
}

/** 0..2 = the home club's three colours, 3..5 = the visitors', 6 and up = everybody's (HAT_CLOTH). */
export interface Hat {
  kind: 'cap' | 'toque'
  colour: number
  /** The peak, or the turn-up and the pompom. */
  second: number
  size: number
  /** Leaves the hand / lands / lies still (playback s). */
  t0: number; t1: number; t2: number
  from: { x: number; y: number; z: number }
  land: { x: number; z: number }
  rest: { x: number; z: number }
  /** Whole and part turns in the air (rad), and the way it lies (rad). */
  spin: number; tumble: number; yaw: number
  /** Lies on its crown. */
  upsideDown: boolean
}

export const HAT_CLOTH: readonly number[] = [0x17191d, 0x23314e, 0x6d7178, 0xe4e2da, 0x7a2027, 0x39513b, 0x8a6b47, 0x2f3338]

/** A highlight goes from the goal to the picture of the hats this long after it (s). */
export const HATS_VIEW_S = 2.6
/** Nobody has thrown one yet this soon after the goal (s). */
const FIRST_S = 1.6
const HALF_L = 100, HALF_W = 42.5, CORNER = 28

/** A seeded run of numbers in 0..1. */
function dice(seed: number): () => number {
  let a = seed | 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function seedOf(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h
}

/**
 * The hat tricks of a tape. A full game counts each man's goals (the fourth is no second hat trick); a cut tape has lost the
 * ones before it, so its goals carry the count (`GoalEvent.tonight`). Goals only: one waved off is not in the stream.
 */
export function hatTricks(stream: GameStream, isHome: (id: string) => boolean): HatTrick[] {
  const bases = streamPeriodBases(stream)
  const thirds = thirdGoals(stream)
  const out: HatTrick[] = []
  const drops = stream.flatMap((e) => (e.type === 'faceoff' ? [playAbsT(e, bases)] : [])).sort((a, b) => a - b)
  for (const e of stream) {
    if (e.type !== 'goal' || !thirds.has(e)) continue
    const id = e.scorer as string
    const at = playAbsT(e, bases)
    const drop = drops.find((t) => t > at + 0.5)
    out.push({ at, scorer: id, home: isHome(id), end: e.pos.x < 0 ? -1 : 1, clearAt: drop === undefined ? Infinity : Math.min(drop - PRE_DROP_S, at + HATS_SHOWN_S + 0.2) })
  }
  return out
}

/** Feet from a place to the boards (negative = through them). */
export function toBoards(x: number, z: number): number {
  const cx = Math.abs(x) - (HALF_L - CORNER), cz = Math.abs(z) - (HALF_W - CORNER)
  return cx > 0 && cz > 0 ? CORNER - Math.hypot(cx, cz) : Math.min(HALF_L - Math.abs(x), HALF_W - Math.abs(z))
}

/** The place on the boards nearest to somewhere on the ice, and the way out over them. */
function boardsBy(x: number, z: number): { x: number; z: number; nx: number; nz: number } {
  const sx = x < 0 ? -1 : 1, sz = z < 0 ? -1 : 1
  const cx = Math.abs(x) - (HALF_L - CORNER), cz = Math.abs(z) - (HALF_W - CORNER)
  if (cx > 0 && cz > 0) {
    const d = Math.hypot(cx, cz) || 1
    return { x: sx * (HALF_L - CORNER + (cx / d) * CORNER), z: sz * (HALF_W - CORNER + (cz / d) * CORNER), nx: (sx * cx) / d, nz: (sz * cz) / d }
  }
  return HALF_L - Math.abs(x) < HALF_W - Math.abs(z) ? { x: sx * HALF_L, z, nx: sx, nz: 0 } : { x, z: sz * HALF_W, nx: 0, nz: sz }
}

const flight = (h: Pick<Hat, 't0' | 't1' | 'from'>, s: number): number => {
  const T = h.t1 - h.t0
  const v = (0.2 - h.from.y + (HATS.fall / 2) * T * T) / T
  return h.from.y + v * s - (HATS.fall / 2) * s * s
}

/**
 * Every hat of one hat trick. `menAt`: where everybody on the ice is at a playback second (world ft): no hat comes to lie
 * where one of them will skate while it is there. A hat that finds no such place in a few throws stays on its head.
 */
export function throwHats(trick: HatTrick, menAt: (t: number) => ReadonlyArray<{ x: number; z: number }>): Hat[] {
  const S = trick.home ? HATS.home : HATS.away
  const rnd = dice(seedOf(`${trick.scorer}|${Math.round(trick.at * 10)}`))
  const upTo = Math.min(trick.clearAt, trick.at + HATS.lookS)
  // everybody's way, five looks a second
  const ways: Array<{ t: number; men: ReadonlyArray<{ x: number; z: number }> }> = []
  for (let t = trick.at + 2; t <= upTo; t += 0.2) ways.push({ t, men: menAt(t) })
  const out: Hat[] = []
  const free = (x: number, z: number, t: number): boolean => {
    if (toBoards(x, z) < 1.5) return false
    // (not in a net, nor in front of one)
    if (Math.abs(Math.abs(x) - 90) < 6 && Math.abs(z) < 5) return false
    for (const h of out) if ((h.rest.x - x) ** 2 + (h.rest.z - z) ** 2 < HATS.apart ** 2) return false
    for (const w of ways) {
      if (w.t < t - 0.4) continue
      for (const m of w.men) if ((m.x - x) ** 2 + (m.z - z) ** 2 < HATS.room ** 2) return false
    }
    return true
  }
  for (let i = 0; i < S.n; i++) {
    // when
    let u = rnd(), when = S.stray[0] + rnd() * (S.stray[1] - S.stray[0])
    for (const w of S.waves) {
      if (u < w.share) { when = w.at + (rnd() + rnd() + rnd() - 1.5) * w.wide * 1.3; break }
      u -= w.share
    }
    const t0 = trick.at + when
    for (let go = 0; go < 9; go++) {
      // where to: the seats run all the way round, so most come down in the ring nearest the boards
      const his = rnd() < HATS.hisEnd
      const x = his ? trick.end * (28 + rnd() * 70) : trick.end * (28 - rnd() * 120)
      const z = (rnd() * 2 - 1) * HALF_W
      const room = toBoards(x, z)
      if (room < 1.5 || rnd() < Math.max(0, room - 14) / 30) continue
      // where from: the lower bowl behind the boards there, a few seats along
      const b = boardsBy(x, z)
      const row = Math.floor(rnd() * rnd() * 14)
      const out0 = 9.5 + row * 2.8, side = (rnd() - 0.5) * 22
      const from = { x: b.x + b.nx * out0 - b.nz * side, y: 9.6 + row * 1.25, z: b.z + b.nz * out0 + b.nx * side }
      const [dx, dz] = [x - from.x, z - from.z]
      const far = Math.hypot(dx, dz)
      let T = 1 + far / 48 + rnd() * 0.35
      // (over the glass, with room to spare)
      let past = 1
      for (let k = 1; k <= 60; k++) if (toBoards(from.x + (dx * k) / 60, from.z + (dz * k) / 60) >= -0.5) { past = k / 60; break }
      // (and still over it once it is inside them: a flat throw comes down across the top of the glass)
      let inside = past
      for (let k = Math.round(past * 60); k <= 60; k++) if (toBoards(from.x + (dx * k) / 60, from.z + (dz * k) / 60) >= 0) { inside = Math.min(1, (k + 1) / 60); break }
      while ((flight({ t0: 0, t1: T, from }, T * past) < HATS.glass + HATS.over || flight({ t0: 0, t1: T, from }, T * inside) < HATS.glass) && T < 3.2) T += 0.08
      if (T >= 3.2) continue
      const t1 = t0 + T
      if (t1 > upTo - 0.4) continue
      const slide = 0.6 + rnd() * rnd() * 7
      const rest = { x: x + (dx / far) * slide, z: z + (dz / far) * slide }
      if (!free(rest.x, rest.z, t1) || !free((x + rest.x) / 2, (z + rest.z) / 2, t1) || !free(x, z, t1)) continue
      const pick = rnd(), club = trick.home ? 0 : 3
      const colour = pick < 0.34 ? club + Math.floor(rnd() * 2) : 6 + Math.floor(rnd() * HAT_CLOTH.length)
      out.push({
        kind: rnd() < 0.2 ? 'toque' : 'cap', colour,
        second: pick < 0.34 ? club + 1 + Math.floor(rnd() * 2) : rnd() < 0.7 ? colour : 6 + Math.floor(rnd() * HAT_CLOTH.length),
        size: 0.94 + rnd() * 0.14, t0, t1, t2: t1 + 0.25 + slide * 0.13, from, land: { x, z }, rest,
        spin: (rnd() < 0.5 ? -1 : 1) * (5 + rnd() * 11), tumble: (rnd() - 0.5) * 7, yaw: rnd() * Math.PI * 2, upsideDown: rnd() < 0.3,
      })
      break
    }
  }
  return out
}

export interface HatPose { x: number; y: number; z: number; yaw: number; tilt: number; air: boolean }

/** Where a hat is at a playback second, or null: still on a head, or picked up. `y` is the bottom of it. */
export function hatAt(h: Hat, trick: HatTrick, t: number, out: HatPose = { x: 0, y: 0, z: 0, yaw: 0, tilt: 0, air: false }): HatPose | null {
  if (t < h.t0 || t >= trick.clearAt) return null
  const lies = h.upsideDown ? Math.PI : 0
  if (t < h.t1) {
    const u = (t - h.t0) / (h.t1 - h.t0)
    out.x = h.from.x + (h.land.x - h.from.x) * u
    out.z = h.from.z + (h.land.z - h.from.z) * u
    out.y = Math.max(0.05, flight(h, t - h.t0))
    out.yaw = h.yaw - h.spin * (1 - u)
    // (it wobbles as it flies and comes down nearly the way it will lie)
    out.tilt = lies + h.tumble * (1 - u) + Math.sin(u * 9 + h.yaw) * 0.35 * (1 - u * u)
    out.air = true
    return out
  }
  const s = Math.min(1, (t - h.t1) / (h.t2 - h.t1))
  const k = 1 - (1 - s) * (1 - s)
  out.x = h.land.x + (h.rest.x - h.land.x) * k
  out.z = h.land.z + (h.rest.z - h.land.z) * k
  // (one small hop)
  out.y = 0.02 + 0.55 * Math.max(0, Math.sin(Math.min(1, (t - h.t1) / 0.24) * Math.PI)) * (s < 1 ? 1 : 0)
  out.yaw = h.yaw + h.spin * 0.12 * k
  out.tilt = lies
  out.air = false
  return out
}

/** All the hats of a tape, thrown when they are first asked for. */
export class HatNight {
  readonly tricks: readonly HatTrick[]
  private readonly thrown = new Map<HatTrick, Hat[]>()
  constructor(stream: GameStream, isHome: (id: string) => boolean, private readonly menAt: (t: number) => ReadonlyArray<{ x: number; z: number }>) {
    this.tricks = hatTricks(stream, isHome)
  }
  /** The hat trick whose hats are in the air or on the ice at `t`. */
  at(t: number): { trick: HatTrick; hats: Hat[] } | null {
    for (const trick of this.tricks) {
      // (not before the first of them is in the air: a goal that ends the game has nobody's way after it until it is in)
      if (t < trick.at + FIRST_S || t >= trick.clearAt) continue
      let hats = this.thrown.get(trick)
      if (!hats) this.thrown.set(trick, (hats = throwHats(trick, this.menAt)))
      return { trick, hats }
    }
    return null
  }
  /** The next goal that will bring hats down within `s` seconds: thrown ahead, so the goal itself costs nothing (not one that ends the tape). */
  ready(t: number, s = 4): void {
    for (const trick of this.tricks) if (trick.at > t && trick.at - t < s && trick.clearAt < Infinity && !this.thrown.has(trick)) this.thrown.set(trick, throwHats(trick, this.menAt))
  }
}
