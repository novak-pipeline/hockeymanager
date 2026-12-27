/**
 * A night's legs. The same star skates the first line, the first power play and the first penalty kill, and each of
 * those is drawn on its own, so nothing used to stop him at 31 minutes. A bench does: a man running ahead of what a
 * shift rotation can ask of him sits the next one out. Both sims share it. It only reweights a draw they already make,
 * so no Rng is spent.
 *
 * Real NHL: the busiest forwards average 21 to 23 minutes a night, the busiest defencemen 25 to 27.
 */

/** Share of the clock a man can carry before his unit starts to lose shifts. */
const FORWARD_SHARE = 0.335
const DEFENCE_SHARE = 0.4
/** Seconds past that share before it starts to count, and how many more take his unit nearly out of the draw. */
const GRACE_S = 60
const FADE_S = 170
const FLOOR = 0.04

export class Legs {
  private readonly secs = new Map<string, number>()
  private clock = 0

  /** A shift skated: the clock moves and these men carry it. */
  skated(ids: readonly string[], seconds: number): void {
    this.clock += seconds
    for (const id of ids) this.secs.set(id, (this.secs.get(id) ?? 0) + seconds)
  }

  /** Seconds skated tonight. */
  of(id: string): number {
    return this.secs.get(id) ?? 0
  }

  /** 1 = everyone in the unit is fresh enough, down to FLOOR when its busiest man has carried too much. */
  fresh(unit: readonly string[], isDefence: (id: string) => boolean): number {
    let least = 1
    for (const id of unit) {
      const over = this.of(id) - (isDefence(id) ? DEFENCE_SHARE : FORWARD_SHARE) * this.clock - GRACE_S
      if (over > 0) least = Math.min(least, Math.max(FLOOR, 1 - over / FADE_S))
    }
    return least
  }

  /** The draw weights for a set of units, with the tired ones held back. */
  weigh(weights: readonly number[], units: ReadonlyArray<readonly string[] | undefined>, isDefence: (id: string) => boolean): number[] {
    return weights.map((w, i) => (units[i] ? w * this.fresh(units[i]!, isDefence) : w))
  }
}
