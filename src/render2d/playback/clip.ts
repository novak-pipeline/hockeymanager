/**
 * A saved replay: the few seconds of the game stream it shows, with everything the picture needs (names, numbers,
 * hands, kits, the camera). It is the stream itself, not a seed and a range, so it plays the same after the career it
 * came from is gone and after the engine has moved on. Pure; the main process writes the file (src/main/replays.ts).
 */
import type { ClubPalette } from '../clubArt/colour'
import type { ClipPart } from '@engine/highlights/parts'
import type { ManLook } from '../../domain/manLook'
import type { WornMark } from '../../domain/faceMarks'
import { playAbsT, streamPeriodBases, type ClubIdentity, type GameEvent, type GameStream } from '@domain'

export const CLIP_VERSION = 1
/** Kept either side of the part shown: the strides and the swing before it, the puck settling after it. */
export const CLIP_PAD_S = { before: 4, after: 2 } as const
export const CLIP_MAX_S = 90
export const CLIP_MIN_S = 1.5

export interface ClipCamera {
  /** A camera preset, or a replay angle ('replay' = end-zone high, then behind the net). */
  preset: string
  /** Whose helmet, on the helmet camera. */
  helmet?: string
}
export interface ClipTeam {
  name: string
  abbr: string
  kit: number
  /** The club's look, so the clip wears its sweater and logo (absent in clips kept before 2026-12-21). */
  identity?: ClubIdentity
  colors?: ClubPalette
}

/** What the list shows; the stream comes with `read`. */
export interface ReplayMeta {
  v: number
  id: string
  name: string
  /** Epoch ms. */
  savedAt: number
  home: ClipTeam
  away: ClipTeam
  /** "P2 12:31", the clock where it starts, and the score there. */
  clock: string
  score: { home: number; away: number }
  lengthS: number
  camera: ClipCamera
}
export interface SavedReplay extends ReplayMeta {
  /** The part shown, in seconds of `stream`. */
  from: number
  to: number
  /** The moment it is about, when it is about one. */
  at: number | null
  homePlayerIds: string[]
  names: Record<string, string>
  numbers: Record<string, number>
  skinTones?: Record<string, number>
  /** WatchedGame.playerHeads of these men. */
  heads?: Record<string, string>
  /** WatchedGame.playerLooks of these men; older replays lack it. */
  looks?: Record<string, ManLook>
  /** WatchedGame.playerMarks of these men: what an earlier fight had left on them that night. Older replays lack it. */
  marks?: Record<string, WornMark[]>
  /** Height (cm) and weight (kg). */
  sizes?: Record<string, [number, number]>
  /** Skating, strength and height (domain/bodyBuild.ts); older clips lack it. */
  builds?: Record<string, { skating: number; strength: number; tall: number }>
  hands: Record<string, 'L' | 'R'>
  /** Which game it is from, for the choice of sweaters (clubArt/gameKits.ts); older replays lack it. */
  night?: { key: string; playoff: boolean }
  /** Who wears the C and the A's; older replays lack it. */
  letters?: Record<string, 'C' | 'A'>
  stream: GameStream
  /** The third goal of a man's night: his three and the hats, one after the other (additive; `stream` is the third's). */
  parts?: ClipPart[]
}

/** A replay as its file has it: a part that plays the replay's own stream says so instead of holding it twice. */
export function packReplay(r: SavedReplay): string {
  return JSON.stringify(r.parts ? { ...r, parts: r.parts.map((p) => (p.stream === r.stream ? { ...p, stream: 'own' } : p)) } : r)
}
export function unpackReplay(json: string): unknown {
  const r = JSON.parse(json) as { stream?: unknown; parts?: Array<{ stream?: unknown }> } | null
  if (!r || typeof r !== 'object' || !Array.isArray(r.parts)) return r
  const parts = r.parts.map((p) => (p?.stream === 'own' ? { ...p, stream: r.stream } : p))
  // (a part nobody can play: the replay is still its own goal)
  if (parts.length === 0 || !Array.isArray(parts[0]?.stream) || parts.some((p) => !p || (p.stream !== undefined && !Array.isArray(p.stream)))) {
    const { parts: _bad, ...one } = r
    return one
  }
  return { ...r, parts }
}

/** The events of [from, to] with their padding, on a clock that starts at 0. `shift` is what was taken off. */
export function sliceStream(stream: GameStream, from: number, to: number): { stream: GameStream; shift: number } {
  const bases = streamPeriodBases(stream)
  const a = Math.max(0, from - CLIP_PAD_S.before)
  const b = to + CLIP_PAD_S.after
  const out: GameEvent[] = []
  let first: number | null = null
  // (a cut has lost the goals before it: each says which of the man's it was)
  const nth = new Map<GameEvent, number>()
  const scored = new Map<string, number>()
  for (const e of stream) {
    if (e.type !== 'goal') continue
    const n = e.tonight ?? (scored.get(e.scorer as string) ?? 0) + 1
    scored.set(e.scorer as string, n)
    nth.set(e, n)
  }
  for (const e of stream) {
    const t = playAbsT(e, bases)
    if (t < a || t > b) continue
    if (e.type === 'frame' && first === null) first = t
    out.push(e)
  }
  const shift = first ?? a
  return {
    shift,
    stream: out
      .map((e) => {
        const c = { ...e, playT: Math.max(0, round(playAbsT(e, bases) - shift)) }
        if (c.type === 'goal' && (nth.get(e) ?? 1) > 1) c.tonight = nth.get(e)!
        if (c.type === 'faceoff' && c.setPlayT !== undefined) c.setPlayT = Math.max(0, round(c.setPlayT - shift))
        return c
      })
      .sort((p, q) => p.playT! - q.playT!),
  }
}
const round = (x: number): number => Math.round(x * 1000) / 1000

/** The men who appear in a stream. */
export function menIn(stream: GameStream): Set<string> {
  const ids = new Set<string>()
  for (const e of stream) {
    if (e.type !== 'frame') continue
    for (const s of [...e.home, ...e.away, e.homeGoalie, e.awayGoalie]) ids.add(s.player as string)
  }
  return ids
}

/** A range a clip may have: ordered, not a flash, not a period. */
export function clipRange(a: number, b: number, duration: number): { from: number; to: number } {
  let from = Math.max(0, Math.min(a, b))
  let to = Math.min(duration, Math.max(a, b))
  if (to - from < CLIP_MIN_S) to = Math.min(duration, from + CLIP_MIN_S)
  if (to - from < CLIP_MIN_S) from = Math.max(0, to - CLIP_MIN_S)
  if (to - from > CLIP_MAX_S) from = to - CLIP_MAX_S
  return { from, to }
}

/** Is this a replay this build can play? (The file came off the disk.) */
export function isSavedReplay(x: unknown): x is SavedReplay {
  const r = x as Partial<SavedReplay> | null
  return !!r && r.v === CLIP_VERSION && typeof r.id === 'string' && typeof r.name === 'string' && typeof r.from === 'number' && typeof r.to === 'number' &&
    Array.isArray(r.stream) && r.stream.some((e) => e?.type === 'frame') && Array.isArray(r.homePlayerIds) && !!r.names && !!r.home && !!r.away && !!r.camera
}
