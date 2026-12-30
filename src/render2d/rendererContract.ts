import type { MatchTimeline } from './timeline'
import type { ResolvedKit } from './clubArt/kit'
import type { CrestArt } from './clubArt/crest'

/**
 * The renderer contract both match views implement. The 2D PixiJS renderer and
 * the 3D three.js renderer are interchangeable behind this interface — they
 * read the SAME MatchTimeline (positions in normalized [-1,1] rink space) and
 * never compute hockey outcomes.
 *
 * Each implementation provides its own async factory
 * (`RinkRenderer.create(parent, colors)` / `Rink3dRenderer.create(parent, colors)`)
 * since construction needs DOM/WebGL setup; everything after that is this
 * interface.
 *
 * Frame-data caveats renderers must honor:
 *   - Skater arrays in frames are 3–6 entries (penalties, 3v3 OT, pulled
 *     goalie). Index-paired across frames; when the PlayerId at an index
 *     changes, SNAP to the new position instead of interpolating.
 *   - A pulled goalie is represented at the bench position; an extra attacker
 *     appears in the skater array.
 */
import type { BodyBuild } from '../domain/bodyBuild'
import type { ManLook } from '../domain/manLook'
import type { WornMark } from '../domain/faceMarks'

export interface RinkColors {
  home: number
  away: number
  /**
   * Optional full kits (additive): a club identity's sweater spec + crest. When present the 3D
   * renderer paints that sweater (stripes, yoke, collar, number font, crest) instead of deriving
   * one from `home` / `away`; the 2D renderer ignores it.
   */
  homeKit?: TeamKitArt
  awayKit?: TeamKitArt
  /** The clubs' own colours, first to third (additive): what their fans wear. A club without an identity has no other way to say its second colour. */
  homeClub?: readonly number[]
  awayClub?: readonly number[]
  /** The clubs' names (additive): the 3D building's scoreboard and ribbon shout the home club's after a goal. */
  homeName?: string
  awayName?: string
}

/** A side's sweater as the renderers draw it: resolved kit colours + the club crest. */
export interface TeamKitArt {
  kit: ResolvedKit
  crest: CrestArt
}

/**
 * Per-player label data passed to renderers so they can draw name/number
 * overlays without coupling to the domain Player type.
 */
export interface PlayerLabel {
  skinTone?: number
  /** His 3D head, by the name the head pack knows it (WatchedGame.playerHeads). Omitted = the general head in his tone. */
  head?: string
  /** Hair and beard of a real man in a mod, in words (WatchedGame.playerLooks). Omitted = from his id. */
  look?: ManLook
  /** Marks of a fight some days ago that have not healed (WatchedGame.playerMarks). Omitted = none. Tonight's come from the stream. */
  marks?: WornMark[]
  lastName: string
  /** Jersey number — omitted when unavailable (e.g. quick-sim, tests). */
  number?: number
  /** The captain's C or an alternate's A, sewn on the chest of his sweater. Omitted = none. */
  letter?: 'C' | 'A'
  /** Which way he shoots (Player.handedness) — 3D mirrors right-handed skaters. Omitted = left. */
  handedness?: 'L' | 'R'
  /** He is no player tonight: he stands behind this bench, the head coach (0) or his assistant (1), at this age; `picturedAt` = how old his photo is. */
  coach?: { side: 'home' | 'away'; seat: number; age?: number; picturedAt?: number }
  /** His size (Player.heightCm, weightKg): the 3D view draws him as tall and as broad. Omitted = a size of his own from his id. */
  heightCm?: number
  weightKg?: number
  /** His skating, strength and height (domain/bodyBuild.ts): the 3D men skate by it. Omitted = a style from his id alone. */
  build?: BodyBuild
}

/** Map from PlayerId → label data. Passed as an optional parameter to load(). */
export type PlayerLabels = Record<string, PlayerLabel>

/** Per-frame UI state pushed to the host (scoreboard, scrubber). */
export interface MatchView {
  period: number
  /** "MM:SS" counting down within the period. */
  clock: string
  homeScore: number
  awayScore: number
  playing: boolean
  /** 0..1 through the whole game. */
  progress: number
  ended: boolean
}

export interface MatchRenderer {
  /** Swap in a new game (resets playback to 0:00). */
  load(timeline: MatchTimeline, colors?: RinkColors, labels?: PlayerLabels): void
  /** Subscribe to per-frame scoreboard state. */
  onUpdate(cb: (v: MatchView) => void): void
  play(): void
  pause(): void
  toggle(): void
  /** Playback speed multiplier (1 = real time). */
  setSpeed(x: number): void
  /** Seek to a fraction 0..1 of the game. */
  seekFraction(f: number): void
  /** Re-fit to the host element's current size. */
  resize(): void
  /** Tear down GPU resources and DOM nodes. Instance is unusable afterwards. */
  destroy(): void
}
