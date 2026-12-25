/**
 * The graphics of the pregame show, run by the clock of its picture. On a clock of their own they drifted: a slow frame holds the
 * picture up, and seconds later a man's card stood over somebody else and two cards were up at once.
 */
import type { OverlayCue, PresentationCue } from './types'

export class ShowDesk {
  private at = -1
  private card: OverlayCue | null = null
  constructor(private readonly cues: readonly PresentationCue[]) {}

  /** The picture is `s` seconds into the show: what else is due now, and the one card that is up (`changed` = put it there). */
  step(s: number): { due: PresentationCue[]; card: OverlayCue | null; changed: boolean } {
    const ms = s * 1000, due: PresentationCue[] = []
    let card: OverlayCue | null = null
    for (const c of this.cues) {
      if (c.channel === 'overlay') { if (c.at <= ms && ms < c.at + c.holdMs && (!card || c.at >= card.at)) card = c }
      else if (c.at > this.at && c.at <= ms) due.push(c)
    }
    this.at = ms
    const changed = card !== this.card
    this.card = card
    return { due, card, changed }
  }
}
