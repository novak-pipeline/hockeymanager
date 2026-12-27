/**
 * Which sweaters two clubs wear on a given night: home in home and away in away, the home club's third on some of its home
 * dates (never in the playoffs), and a change when the two would be hard to tell apart. The night decides, not a dice roll, so
 * the match, its highlights and a saved replay of it all show the same sweaters. Pure.
 */
import type { ClubIdentity } from '@domain/clubIdentity'
import type { ThirdNights } from '@domain/uniform'
import type { TeamKitArt } from '../rendererContract'
import { colourDistance, lum, type ClubPalette } from './colour'
import { isMade, thirdNightsOf } from './customUniforms'
import { teamKitArt } from './kit'
import { liveIdentity } from './liveIdentity'

/** The game, for the choice of sweaters. Absent (an older clip): home and away. */
export interface Night { key: string; playoff: boolean }
export type Worn = 'home' | 'away' | 'alternate'

const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return (h ^ (h >>> 13)) >>> 0 }
/** One home date in this many is a third-sweater night. */
const EVERY: Record<ThirdNights, number> = { never: 0, some: 6, often: 3 }
export function isThirdNight(night: Night | undefined, often: ThirdNights): boolean {
  const n = EVERY[often]
  return !!night && !night.playoff && n > 0 && hash(`third|${night.key}`) % n === 0
}

/** Two sweaters a viewer in the stands would mix up: alike in light and not far apart in colour. */
export const sweatersClash = (a: number, b: number): boolean => Math.abs(lum(a) - lum(b)) < 0.3 && colourDistance(a, b) < 260

export interface Side { name: string; abbr: string; colors: ClubPalette; identity?: ClubIdentity | undefined }
export interface Dressed { which: Worn; art: TeamKitArt; made: boolean }

/** Tonight's sweaters; a side without any (a club with neither an identity nor a made uniform) is undefined. */
export function dressGame(home: Side, away: Side, night?: Night): { home?: Dressed; away?: Dressed } {
  const h = liveIdentity(home.identity, home.name, home.abbr), a = liveIdentity(away.identity, away.name, away.abbr)
  const art = (i: ClubIdentity, s: Side, which: Worn): Dressed => ({ which, art: teamKitArt(i, s.colors, which, s.abbr), made: isMade(s.name, s.abbr) })
  const body = (d: Dressed | undefined): number | undefined => d?.art.kit.body
  const clash = (x: Dressed | undefined, y: Dressed | undefined): boolean => { const p = body(x), q = body(y); return p !== undefined && q !== undefined && sweatersClash(p, q) }
  let on = h && art(h, home, 'home'), road = a && art(a, away, 'away')
  if (h && isThirdNight(night, thirdNightsOf(home.name, home.abbr))) {
    const third = art(h, home, 'alternate')
    if (!clash(third, road)) on = third
  }
  // the visitors change: their home sweater, else their third
  if (a && clash(on, road)) road = (['home', 'alternate'] as const).map((w) => art(a, away, w)).find((d) => !clash(on, d)) ?? road
  return { ...(on ? { home: on } : {}), ...(road ? { away: road } : {}) }
}

/** The 2D rink's disc for a side: `usual` as it has always been, or the sweater itself when tonight's is not the usual one. */
export const discColour = (d: Dressed | undefined, usual: number, side: 'home' | 'away'): number => (d && (d.made || d.which !== side) ? d.art.kit.body : usual)
