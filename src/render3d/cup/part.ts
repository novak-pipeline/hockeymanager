/**
 * One unbroken stretch of the scenes after a game, as the show's stage plays it (pregame/stage.ts): where every man is, said as paths,
 * plus what this file adds to a stretch of the pregame: what each man does with his body, the goalies out of their nets, the Cup.
 */
import type { HalfPlan } from '../pregame/warmup'
import type { ShowPart } from '../pregame/stage'
import type { ShowShot3 } from '../pregame/shots'
import type { Shape } from '../goalie/shapes'
import { DT } from '../pregame/mover'
import type { HeadLook } from './heads'
import { ease, type Body, type Spot, type V3 } from './man'

export type Side = 'home' | 'away'
/** A man as he is drawn now: where, how fast (ft/s), and where he is in his stride (-1..1). */
export interface Now extends Spot { v: number; beat: number }
export interface PropAt { p: V3; yaw: number; tilt: number }
export interface Props { cup?: PropAt; award?: PropAt; table?: Spot; /** The photographer's light: how much of it now (0..1), and the way from him to the men. */ flash?: { p: V3; k: number } }
export interface Act {
  /** `at`: any man of the stretch as he is drawn now (null = he is not in it). */
  body: (id: string, s: number, me: Now, at: (id: string) => Spot | null) => Body
  goalie?: Partial<Record<Side, (s: number) => { at: Spot; shape: Shape }>>
  /** Who has whom in his arms: these pairs, and nobody else, stand closer than two men do. */
  holds?: ReadonlyArray<readonly [string, string]>
  /** What he has on his head, and on his face. */
  head?: (id: string) => HeadLook
  props?: (s: number, at: (id: string) => Spot | null) => Props
}
export type Path = (s: number) => Spot
export interface Club { ids: string[]; goalie: string }

function half(side: Side, club: Club, men: ReadonlyArray<{ id: string; path: Path }>, secs: number): HalfPlan {
  const n = Math.round(secs / DT) + 1
  const h: HalfPlan = {
    side, goalie: club.goalie, ids: men.map((m) => m.id), n, x: men.map(() => new Float32Array(n)), z: men.map(() => new Float32Array(n)), yaw: men.map(() => new Float32Array(n)),
    pucks: [], shots: [], passes: [], bodies: [], caught: null, stream: [], quiet: [{ from: 0, to: secs }],
  }
  men.forEach((m, i) => { for (let k = 0; k < n; k++) { const q = m.path(k * DT); h.x[i]![k] = q.x; h.z[i]![k] = q.z; h.yaw[i]![k] = q.yaw } })
  return h
}

export interface Stretch { name: string; secs: number; home: ReadonlyArray<{ id: string; path: Path }>; away: ReadonlyArray<{ id: string; path: Path }>; act: Act; shots: Array<{ secs: number; name: string; cam: ShowShot3['cam'] }> }
/** The stretches one after another, with their pictures. */
export function line(stretches: readonly Stretch[], clubs: Record<Side, Club>): { parts: ShowPart[]; shots: ShowShot3[]; secs: number } {
  const parts: ShowPart[] = [], shots: ShowShot3[] = []
  let at = 0
  for (const s of stretches) {
    parts.push({ name: s.name, from: at, to: at + s.secs, officials: false, home: half('home', clubs.home, s.home, s.secs), away: half('away', clubs.away, s.away, s.secs), act: s.act })
    const all = s.shots.reduce((a, b) => a + b.secs, 0)
    let t = at
    for (const q of s.shots) { const to = t + (s.secs * q.secs) / all; shots.push({ from: t, to, name: `${s.name}-${q.name}`, cam: q.cam }); t = to }
    at += s.secs
  }
  return { parts, shots, secs: at }
}

/** Standing. */
export const stand = (x: number, z: number, yaw: number): Path => () => ({ x, z, yaw })
/** From one place to another between two seconds, with the way on him he comes with, to a soft stop; then he turns to `yaw`. */
export function comes(a: { x: number; z: number }, b: { x: number; z: number }, t0: number, t1: number, yaw: number, turn = 0.55): Path {
  const go = Math.atan2(b.x - a.x, b.z - a.z), d = Math.atan2(Math.sin(yaw - go), Math.cos(yaw - go))
  return (s) => { const u = Math.max(0, Math.min(1, (s - t0) / (t1 - t0))), k = 1 - (1 - u) ** 2.2; return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, yaw: go + d * ease(t1 - turn * 1.6, t1 + turn * 0.2, s) } }
}
