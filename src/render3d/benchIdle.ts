/**
 * What the men on the bench do while nothing happens: most follow the play, now and then one has a word with the
 * man beside him, drinks, or looks down at the ice, each on his own clock (nearly all sat with their heads
 * down at the same angle). Pure, the same at the same moment of the game, so a replay shows the same bench.
 */
import { benchHash } from './benchPeople'

export interface IdleMan { x: number; id: string; /** his hands are free (no stick in them) */ free: boolean }
export interface BenchIdle {
  kind: 'play' | 'mate' | 'ice' | 'drink'
  /** 0..1: how far into it he is (0 = still on the play). */
  w: number
  /** 'mate': which side the man he talks to sits on (world x). */
  toward: 1 | -1
}
const PLAY: BenchIdle = { kind: 'play', w: 0, toward: 1 }

/** Men this close can talk (ft); how long anything takes to begin and end (s). */
const TALK_FT = 4.5
const EASE_S = 0.6
/** Of a man's spells, the share spent looking down and the share drinking; of a pair's, the share they talk. */
export const IDLE_SHARE = { ice: 0.16, drink: 0.14, talk: 0.24 } as const

/** Where `t` falls in this key's own spells (each `len` s long, begun at its own time): which one, and s into it. */
function spell(key: string, t: number, len: number): { n: number; s: number } {
  const u = t / len + benchHash(`${key}#phase`)
  const n = Math.floor(u)
  return { n, s: (u - n) * len }
}
const ease = (s: number, from: number, to: number): number => {
  const u = Math.max(0, Math.min(1, Math.min(s - from, to - s) / EASE_S))
  return u * u * (3 - 2 * u)
}

export function benchIdles(men: readonly IdleMan[], t: number): Map<string, BenchIdle> {
  const out = new Map<string, BenchIdle>()
  const row = [...men].sort((a, b) => a.x - b.x)
  // a word between two neighbours: both turn, one a beat after the other
  for (let i = 0; i + 1 < row.length; i++) {
    const a = row[i]!
    const b = row[i + 1]!
    if (b.x - a.x > TALK_FT || out.has(a.id)) continue
    const key = `${a.id}|${b.id}`
    const len = 8 + 5 * benchHash(key)
    const { n, s } = spell(key, t, len)
    if (benchHash(`${key}#${n}`) >= IDLE_SHARE.talk) continue
    const late = 0.3 + 0.5 * benchHash(`${key}#late${n}`)
    const end = Math.min(len, 6.5)
    const [wa, wb] = [ease(s, 0, end), ease(s, late, end - late * 0.6)]
    if (wa > 0) out.set(a.id, { kind: 'mate', w: wa, toward: 1 })
    if (wb > 0) out.set(b.id, { kind: 'mate', w: wb, toward: -1 })
  }
  for (const m of row) {
    if (out.has(m.id)) continue
    const { n, s } = spell(m.id, t, 6 + 5 * benchHash(`${m.id}#len`))
    const k = benchHash(`${m.id}#${n}`)
    const kind = k < IDLE_SHARE.ice ? 'ice' : k < IDLE_SHARE.ice + IDLE_SHARE.drink && m.free ? 'drink' : 'play'
    const w = kind === 'play' ? 0 : ease(s, 0.2, kind === 'drink' ? 3.6 : 4.8)
    out.set(m.id, w > 0 ? { kind, w, toward: 1 } : PLAY)
  }
  return out
}

/** Where his face points: `yaw` off the way his seat faces (+ = his left), `pitch` + = down, `roll` a hair. */
export interface Face { yaw: number; pitch: number; roll: number }

/** As far as he turns his head off his chest (rad). */
const NECK_MAX = 1.2
/** `lookYaw` / `dist`: where the puck is from him; `body`: his chest's turn off the seat; `t` game s. */
export function idleFace(id: string, idle: BenchIdle, lookYaw: number, dist: number, body: number, faces: 1 | -1, t: number): Face {
  const h = benchHash(id)
  const turn = (y: number): number => body + Math.max(-NECK_MAX, Math.min(NECK_MAX, y - body))
  const play = { yaw: turn(lookYaw), pitch: Math.min(0.3, Math.atan2(4.4, Math.max(8, dist))) + (h - 0.5) * 0.1, roll: (benchHash(`${id}#roll`) - 0.5) * 0.14 }
  if (idle.kind === 'play' || idle.w <= 0) return play
  const to = idle.kind === 'mate'
    // (his neighbour's face, not straight out along the bench)
    ? { yaw: turn(idle.toward * faces * 1.3), pitch: 0.06 + 0.07 * Math.sin(t * 2.6 + h * 6), roll: 0 }
    : idle.kind === 'drink' ? { yaw: body, pitch: -0.32, roll: 0 } : { yaw: turn((h - 0.5) * 0.7), pitch: 0.5 + 0.15 * h, roll: 0 }
  const mix = (a: number, b: number): number => a + (b - a) * idle.w
  return { yaw: mix(play.yaw, to.yaw), pitch: mix(play.pitch, to.pitch), roll: mix(play.roll, to.roll) }
}

/** How quickly a face (and the bottle) goes from one thing to the next (s): one spell can begin in the middle of another. */
const FACE_TAU = 0.25
/** ...and never faster than a man turns his head (rad/s). */
const FACE_MAX = 4.5
export function easeFace(was: (Face & { sip: number }) | null | undefined, want: Face, sip: number, dt: number): Face & { sip: number } {
  if (!was || !(dt > 0) || dt > 0.5) return { ...want, sip }
  const k = 1 - Math.exp(-dt / FACE_TAU)
  const most = FACE_MAX * dt
  const to = (a: number, b: number): number => a + Math.max(-most, Math.min(most, (b - a) * k))
  return { yaw: to(was.yaw, want.yaw), pitch: to(was.pitch, want.pitch), roll: to(was.roll, want.roll), sip: to(was.sip, sip) }
}
