/**
 * What the match picture gives up, step by step, on a machine that cannot hold 55 fps (Rink3dRenderer.setQuality; the
 * automatic drop in adaptQuality climbs down one step at a time and never back up). One table, so a new effect has one place
 * to say what it costs a weak machine. The near crowd is not in it: it is the same single draw as the rest of the crowd.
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
  /** Cloth that moves (jerseyCloth.ts). */
  cloth: boolean
  /** Snow off the skates, as a share of the flakes (iceSpray.ts). */
  snow: number
  /** The soft ice shadows (softShadow.ts), and the most a shadow map may measure. */
  softShadows: boolean
  shadowMap: number
  bloom: boolean
}

export const QUALITY_LADDER: readonly QualityStep[] = [
  { pixelRatio: Infinity, mirror: 0.5, boards: 1, lens: true, motionBlur: true, cloth: true, snow: 1, softShadows: true, shadowMap: Infinity, bloom: true },
  { pixelRatio: 1, mirror: 0.25, boards: 1, lens: false, motionBlur: true, cloth: true, snow: 0.6, softShadows: true, shadowMap: 2048, bloom: true },
  { pixelRatio: 1, mirror: 0, boards: 0, lens: false, motionBlur: false, cloth: false, snow: 0.3, softShadows: false, shadowMap: 2048, bloom: true },
  { pixelRatio: 1, mirror: 0, boards: 0, lens: false, motionBlur: false, cloth: false, snow: 0, softShadows: false, shadowMap: 1024, bloom: false },
]
export const QUALITY_LAST = QUALITY_LADDER.length - 1
