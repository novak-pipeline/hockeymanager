/**
 * Highlight tape: the few seconds of a stream a clip shows, cut on a clock that starts at 0, with everything the
 * picture needs (names, numbers, hands, kits). The same cut serves a watched game's own stream (real tape) and a
 * re-enacted period (src/engine/highlights/reenact.ts). Pure.
 */
import { playAbsT, streamPeriodBases, type GameEvent, type GameStream } from '@domain'
import type { BodyBuild, ClubIdentity, WornMark } from '@domain'
import type { MomentKind } from './moments'
import type { ClipPart } from './parts'

/** Seconds kept before and after the moment, per kind: the build-up of a goal, the shot before a save, a whole fight. */
export const TAPE_WINDOW: Record<MomentKind | 'prospect', { before: number; after: number }> = {
  otWinner: { before: 9, after: 3.5 },
  lateWinner: { before: 9, after: 3.5 },
  lateEqualizer: { before: 9, after: 3.5 },
  hatTrick: { before: 9, after: 3.5 },
  firstGoal: { before: 9, after: 3.5 },
  fiftieth: { before: 9, after: 3.5 },
  careerHundred: { before: 9, after: 3.5 },
  shorthanded: { before: 9, after: 3.5 },
  goalieGoal: { before: 7, after: 6 },
  prospect: { before: 9, after: 3.5 },
  prospectGoal: { before: 9, after: 3.5 },
  lateSave: { before: 6, after: 2.5 },
  shutoutSave: { before: 6, after: 2.5 },
  bigHit: { before: 5, after: 3 },
  fight: { before: 2, after: 14 },
}
/** Kept either side of the window so the strides and the swing are already moving when the clip starts. */
const PAD = { before: 2, after: 1 }

export interface TapeTeam {
  teamId: string
  name: string
  abbr: string
  colors: { primary: number; secondary: number; tertiary?: number }
  identity?: ClubIdentity
}

/** A playable highlight. `from`/`to`/`at` are seconds of `stream`. */
export interface HighlightClip {
  momentId: string
  caption: string
  /** True when the agent engine re-created it from the game sheet (the UI says so under the picture). */
  reenacted: boolean
  /** A defenceman's goal re-created as a point shot (reenact.ts `pointShot`): the UI says so. Additive. */
  pointShot?: boolean
  /** The man the moment is about (scorer, goalie, hitter): the helmet camera starts on him. Additive. */
  subjectId?: string
  home: TapeTeam
  away: TapeTeam
  from: number
  to: number
  at: number
  homePlayerIds: string[]
  names: Record<string, string>
  numbers: Record<string, number>
  hands: Record<string, 'L' | 'R'>
  /** Who wears the C and the A's (additive; clips saved before 25 December 2026 lack it). */
  letters?: Record<string, 'C' | 'A'>
  skinTones?: Record<string, number>
  /** WatchedGame.playerHeads of these men. */
  heads?: Record<string, string>
  /** WatchedGame.playerPhotos of these men. */
  photos?: Record<string, string>
  /** WatchedGame.playerMarks of these men. */
  marks?: Record<string, WornMark[]>
  /** Height (cm) and weight (kg). */
  sizes?: Record<string, [number, number]>
  /** domain/bodyBuild.ts; older tapes lack it. */
  builds?: Record<string, BodyBuild>
  /** The whole tape, or with `parts` the one the clip is about. */
  stream: GameStream
  /** Which game it is from, for the choice of sweaters (render2d/clubArt/gameKits.ts). Additive. */
  night?: { key: string; playoff: boolean }
  /** A hat trick: all his goals and the hats, played one after the other (parts.ts). Absent: one goal, as before. Additive. */
  parts?: ClipPart[]
}

const round = (x: number): number => Math.round(x * 1000) / 1000

/** The events around `at` (playback seconds), re-timed from 0. Returns the cut and where the window sits in it. */
export function cutTape(stream: GameStream, at: number, kind: MomentKind | 'prospect'): { stream: GameStream; from: number; to: number; at: number } {
  const w = TAPE_WINDOW[kind]
  const bases = streamPeriodBases(stream)
  let end = 0
  for (const e of stream) end = Math.max(end, playAbsT(e, bases))
  const from = Math.max(0, at - w.before)
  const to = Math.min(end, at + w.after)
  const a = Math.max(0, from - PAD.before)
  const b = to + PAD.after
  const kept: GameEvent[] = []
  let first: number | null = null
  for (const e of stream) {
    const t = playAbsT(e, bases)
    if (t < a || t > b) continue
    if (e.type === 'frame' && first === null) first = t
    kept.push(e)
  }
  const shift = first ?? a
  const out = kept
    .map((e) => {
      const c = { ...e, playT: Math.max(0, round(playAbsT(e, bases) - shift)) }
      if (c.type === 'faceoff' && c.setPlayT !== undefined) c.setPlayT = Math.max(0, round(c.setPlayT - shift))
      return c
    })
    .sort((p, q) => p.playT - q.playT)
  return { stream: out, from: round(Math.max(0, from - shift)), to: round(to - shift), at: round(at - shift) }
}

/** The men who appear in the tape's frames. */
export function menOnTape(stream: GameStream): string[] {
  const ids = new Set<string>()
  for (const e of stream) {
    if (e.type !== 'frame') continue
    for (const s of [...e.home, ...e.away, e.homeGoalie, e.awayGoalie]) ids.add(s.player as string)
  }
  return [...ids]
}

/** Is there any picture in this tape (frames inside the window)? */
export function tapeHasPicture(clip: Pick<HighlightClip, 'stream' | 'from' | 'to'>): boolean {
  return clip.stream.some((e) => e.type === 'frame' && (e.playT ?? 0) >= clip.from && (e.playT ?? 0) <= clip.to)
}
