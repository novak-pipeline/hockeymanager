/**
 * When the automatic picture quality takes a step (qualityLadder.ts). Down after three slow seconds on a step that has never run
 * well here; a step that has is given ten, so that another program's burst of work does not cost the rest of the game its picture.
 * Up one step after a long calm stretch with time to spare, at a cut of the camera, where nobody sees it change. A step up that did
 * not hold is tried again later and later: it must never go up and down.
 */
import { emaStep } from './math'

export const AUTO_QUALITY = {
  /** Slower than this is slow, faster than that is calm (s a picture). */
  slow: 1 / 55, calm: 1 / 57,
  /** Slow for this long (s): on a step not proven here, and on one that has run well for `provenS`. */
  downS: 3, provenDownS: 10, provenS: 20,
  /** Calm for this long (s), the pictures taking no more than `workMs` of the page's thread. */
  upS: 90, workMs: 9, upMostS: 1200,
  /** A step down within this long (s) of a step up means the step up did not hold. */
  heldS: 180,
} as const

export class AutoQuality {
  /** Whether it may go up again at all (false: as it was until 25 December 2026, only ever down, after three seconds). */
  climbs = false
  private ema = 1 / 60
  private work = 0
  private slowFor = 0
  private fineFor = 0
  private calmFor = 0
  private wait: number = AUTO_QUALITY.upS
  private sinceUp = Infinity

  /** One picture: how long after the one before (s), the page's own work on it (ms), whether it opens a cut, whether there is a step up. */
  step(dt: number, workMs: number, cut: boolean, canRise: boolean): -1 | 0 | 1 {
    if (dt <= 0 || dt > 0.25) return 0 // (another tab, a pause)
    const A = AUTO_QUALITY
    this.ema = emaStep(this.ema, dt, dt, 1)
    this.work = emaStep(this.work, workMs, dt, 1)
    this.sinceUp += dt
    this.slowFor = this.ema > A.slow ? this.slowFor + dt : 0
    if (this.ema <= A.calm) this.fineFor += dt
    if (this.slowFor >= (this.climbs && this.fineFor >= A.provenS ? A.provenDownS : A.downS)) {
      if (this.sinceUp < A.heldS) this.wait = Math.min(A.upMostS, this.wait * 3)
      this.sinceUp = Infinity
      this.fresh()
      return -1
    }
    this.calmFor = this.ema <= A.calm && this.work <= A.workMs ? this.calmFor + dt : 0
    if (!this.climbs || !canRise || !cut || this.calmFor < this.wait) return 0
    this.fresh()
    this.sinceUp = 0
    return 1
  }

  private fresh(): void { this.ema = 1 / 60; this.slowFor = this.fineFor = this.calmFor = 0 }
}
