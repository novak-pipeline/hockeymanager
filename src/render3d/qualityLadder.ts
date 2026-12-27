/**
 * What the match picture gives up, step by step, on a machine that cannot hold 55 fps (Rink3dRenderer.setQuality; the
 * automatic quality, autoQuality.ts, goes down one step at a time and may come back up at a cut). A step taken in a game changes numbers
 * only, never what a shader program is built from (dropShadow in lessWork.ts; checked by step-freeze.mjs). One table, so a new effect has one place
 * to say what it costs a weak machine.
 */
export interface QualityStep {
  /** Screen pixels per CSS pixel, at most. */
  pixelRatio: number
  /** The ice's mirror, as a share of the picture's size (0 = no mirror pass, no taps). */
  mirror: number
  /** The boards' colour in the ice, as a share of the look's own. */
  boards: number
  /** The long lens's blur on the closer cameras, and the motion blur on the men. */
  lens: boolean
  motionBlur: boolean
  /** The arena itself in the visors (arenaMirror.ts), or the plain shapes. */
  visor: boolean
  /** Cloth that moves (jerseyCloth.ts). */
  cloth: boolean
  /** Arms, trunk and legs standing in each other's light, and the folds of the pants (legs.ts). */
  shade: boolean
  /** Snow off the skates, as a share of the flakes (iceSpray.ts). */
  snow: number
  /** The soft ice shadows (softShadow.ts), and the most a shadow map may measure. */
  softShadows: boolean
  shadowMap: number
  bloom: boolean
  /** The rows at the glass as real people (people.ts), or on cards like the rest of the crowd. */
  people: boolean
  /** This period's skate marks in the ice (iceWear.ts), pixels a foot (0 = the drawn pattern alone). */
  iceMarks: number
  /** Work for the processor, as a share of full: how often a hold is weighed (lessWork.ts) and the men on the bench move. */
  holds: number
  bench: number
  /** How many of the lamps cast shadows: each draws every man once more. */
  shadowLamps: number
}

export const QUALITY_LADDER: readonly QualityStep[] = [
  { pixelRatio: Infinity, mirror: 0.5, boards: 1, lens: true, motionBlur: true, visor: true, cloth: true, shade: true, snow: 1, softShadows: true, shadowMap: Infinity, bloom: true, people: true, iceMarks: 20, holds: 1, bench: 1, shadowLamps: 2 },
  { pixelRatio: 1, mirror: 0.25, boards: 1, lens: false, motionBlur: true, visor: true, cloth: true, shade: true, snow: 0.6, softShadows: true, shadowMap: 2048, bloom: true, people: true, iceMarks: 12, holds: 1, bench: 1, shadowLamps: 2 },
  { pixelRatio: 1, mirror: 0, boards: 0, lens: false, motionBlur: false, visor: false, cloth: false, shade: false, snow: 0.3, softShadows: false, shadowMap: 2048, bloom: true, people: false, iceMarks: 0, holds: 0.5, bench: 0.5, shadowLamps: 2 },
  { pixelRatio: 1, mirror: 0, boards: 0, lens: false, motionBlur: false, visor: false, cloth: false, shade: false, snow: 0, softShadows: false, shadowMap: 1024, bloom: false, people: false, iceMarks: 0, holds: 1 / 3, bench: 0.25, shadowLamps: 1 },
]
export const QUALITY_LAST = QUALITY_LADDER.length - 1

/** The player's choice (Settings, 3D quality): auto starts at full detail and steps down when frames run slow; the rest hold one step. */
export const QUALITY_MODES = ['auto', 'high', 'medium', 'low'] as const
export type QualityMode = (typeof QUALITY_MODES)[number]
export const QUALITY_MODE_STEP: Readonly<Record<QualityMode, number>> = { auto: 0, high: 0, medium: 1, low: QUALITY_LAST }
