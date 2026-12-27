/**
 * Tonight's 3D picture, begun while the engine still makes the game (Max, 2026-12-25: opening a match took half a minute). The
 * engine works on its own thread; the building, the sweaters and the graphics programs need only the two clubs, which it names in
 * the first second. One picture at a time, drawn off the page and moved into the match screen when that opens; let go if it never does.
 */
import type { RinkColors } from '@render2d'
import { discColour, dressGame, type Dressed } from '@render2d/clubArt/gameKits'
import { preloadMatchModels, Rink3dRenderer } from '@render3d'
import { OpeningCancelled, type OpeningStep } from '@render3d/opening'
import type { MatchClubs } from '@engine/career/career'
import { render3dPrefs } from './matchGraphics'
import { classicTonight } from './classicLook'
import type { ClassicLook } from '../../render3d/classic/footage'

/** A reasonable dark fallback when a club has no usable dark colour. */
const DEFAULT_HOME_DARK = 0x1a2a4a

/** Relative luminance (0..1) of a 0xRRGGBB colour. */
function luminance(rgb: number): number {
  return (0.2126 * ((rgb >> 16) & 0xff) + 0.7152 * ((rgb >> 8) & 0xff) + 0.0722 * (rgb & 0xff)) / 255
}

/**
 * Pick a dark/colour jersey for the home side: prefer the primary, but if it's
 * too light (would read as "white" next to the away team), use the secondary,
 * and if that's also light, a default navy.
 */
export function darkJersey(primary: number, secondary: number): number {
  if (luminance(primary) <= 0.72) return primary
  if (luminance(secondary) <= 0.72) return secondary
  return DEFAULT_HOME_DARK
}

const sweatersOf = (g: MatchClubs): { home?: Dressed; away?: Dressed } => dressGame(
  { name: g.homeName, abbr: g.homeAbbr, colors: g.homeColors, identity: g.homeIdentity },
  { name: g.awayName, abbr: g.awayAbbr, colors: g.awayColors, identity: g.awayIdentity }, g.night)

const AWAY_WHITE = 0xf4f5f7
/** The 2D rink's two discs: a dark home side and white visitors, or the sweaters themselves on a night they wear others. */
export function discColours(g: MatchClubs): RinkColors {
  const { home, away } = sweatersOf(g)
  return { home: discColour(home, darkJersey(g.homeColors.primary, g.homeColors.secondary), 'home'), away: discColour(away, AWAY_WHITE, 'away') }
}

/**
 * What both clubs wear in the 3D picture. It dresses the away side itself (white sweater, team-colour stripes and
 * numbers — palette.kitFor): it needs the away CLUB's colour, not white, or away kits came out all-white.
 */
export function matchColours(g: MatchClubs): RinkColors {
  const { home, away } = sweatersOf(g)
  const club = (c: MatchClubs['homeColors']): number[] => [c.primary, c.secondary, ...(c.tertiary !== undefined ? [c.tertiary] : [])]
  return {
    home: darkJersey(g.homeColors.primary, g.homeColors.secondary),
    away: darkJersey(g.awayColors.primary, g.awayColors.secondary),
    homeName: g.homeName,
    awayName: g.awayName,
    homeClub: club(g.homeColors),
    awayClub: club(g.awayColors),
    // clubs with an identity wear their own sweaters, the ones the night asks for (gameKits.ts)
    ...(home ? { homeKit: home.art } : {}),
    ...(away ? { awayKit: away.art } : {}),
  }
}

const LS_WATCHED = 'hockeyWatchedLast'
/** Did he watch this game on the ice, or have it played? His next match day is made ready for the same. */
export function noteWatched(onIce: boolean): void {
  try { localStorage.setItem(LS_WATCHED, onIce ? '1' : '0') } catch { /* private storage */ }
}
/** The match-day card is up: read the bodies and the building now if he is likely to watch (4 s of the first opening; nothing is built or drawn yet). */
export function readyModels(): void {
  try { if (localStorage.getItem(LS_WATCHED) === '0' || localStorage.getItem('hockeyMatchRenderer') === '2d') return } catch { return }
  preloadMatchModels()
}

type Tell = (share: number, step: OpeningStep) => void
interface Early { key: string; host: HTMLElement; picture: Promise<Rink3dRenderer>; share: number; step: OpeningStep; tell: Tell; gone: () => boolean }
let early: Early | null = null
let drop: (() => void) | null = null

const keyOf = (colours: RinkColors, classic: ClassicLook | null): string => JSON.stringify([colours, render3dPrefs(), classic])
const look3d = (classic: ClassicLook | null): { classic?: ClassicLook } => (classic ? { classic } : {})

/** Begin tonight's picture. `tell` hears how far it is until the match screen takes it over. */
export function beginPicture(clubs: MatchClubs, tell: Tell): void {
  dropPicture()
  const colours = matchColours(clubs), classic = classicTonight(clubs)
  const host = document.createElement('div')
  // (about the size the match screen gives it; it is measured again when it moves in)
  host.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:56.25vw;max-height:calc(100vh - 215px);visibility:hidden;pointer-events:none;z-index:-1;contain:strict'
  document.body.appendChild(host)
  let dropped = false
  const mine: Early = { key: keyOf(colours, classic), host, share: 0, step: 'models', tell, gone: () => dropped, picture: null as never }
  mine.picture = Rink3dRenderer.create(host, colours, {
    ...render3dPrefs(), ...look3d(classic),
    cancelled: () => mine.gone(),
    onOpening: (share, step) => { mine.share = share; mine.step = step; if (!mine.gone()) mine.tell(share, step) },
  }).then((r) => {
    if (mine.gone()) { r.destroy(); throw new OpeningCancelled() }
    r.setRunning(false) // (nothing to show yet: the card rests until the match screen has it)
    return r
  })
  // (its failure is the match screen's to report; a dropped one is nobody's)
  mine.picture.catch(() => undefined).finally(() => { if (mine.gone()) host.remove() })
  drop = () => { dropped = true; mine.picture.then((r) => r.destroy(), () => undefined).finally(() => host.remove()) }
  early = mine
}

/** How far tonight's picture is, for a match screen that opens on it. */
export const pictureNow = (): { share: number; step: OpeningStep } => ({ share: early?.share ?? 0, step: early?.step ?? 'models' })

/** Let go of a picture nobody opened (no game that day, or he left). */
export function dropPicture(): void {
  if (!early) return
  early = null
  drop?.()
  drop = null
}

/** Tonight's picture for the match screen, moved into `into`; made from nothing when none was begun for these clubs. */
export function takePicture(into: HTMLElement, colours: RinkColors, classic: ClassicLook | null, o: { cancelled: () => boolean; onOpening: Tell }): Promise<Rink3dRenderer> {
  const make = (): Promise<Rink3dRenderer> => Rink3dRenderer.create(into, colours, { ...render3dPrefs(), ...look3d(classic), ...o })
  const mine = early
  if (!mine || mine.key !== keyOf(colours, classic)) { dropPicture(); return make() }
  early = null
  drop = null
  mine.gone = o.cancelled
  mine.tell = o.onOpening
  o.onOpening(mine.share, mine.step)
  return mine.picture.then((r) => {
    if (getComputedStyle(into).position === 'static') into.style.position = 'relative'
    into.append(...mine.host.childNodes)
    mine.host.remove()
    r.resize()
    r.setRunning(true)
    return r
  }, (e: unknown) => {
    mine.host.remove()
    if (e instanceof OpeningCancelled || o.cancelled()) throw e
    return make()
  })
}
