/**
 * A goalie shoots the puck the length of the ice into an empty net (Max, 2026-12-30). Shared by both engines, so it is as rare in a
 * game he watches as in the rest of the league's.
 *
 * NHL: 22 in the league's history to December 2026, 14 of them shot in. It used to be one every three years; over the last four
 * full seasons (2022-23 to 2025-26) it is five, about one a season, so one a season over the whole league: 1 in 1,312 games
 * (Wikipedia, "List of goalscoring NHL goaltenders", read 2026-12-30). Nearly all came with a lead of two or more: with one goal
 * in hand a miss is an icing and a draw in his own end, and he sends it up the boards instead.
 */
export const GOALIE_GOAL = {
  on: true,
  /** A season, over the league's 1,312 games. */
  perSeason: 1,
  /** How readily he tries, by goals ahead (index). */
  byLead: [0, 0.25, 1.4, 1.6],
  /** Quick sim: of the goals into an empty net, how many are his (before lead and hands). ~0.4 such goals a game. */
  quickShare: 0.00165,
  /**
   * Watched games: when he stops a puck behind his line with their net empty, the odds he shoots, and that it goes in. Counted over
   * 660 games (2026-12-30): 8 such pucks a goal up, 14 two up, 16 three or more up, so 0.0715 a game after byLead; 1 in 1,312 needs
   * tries x goesIn = 0.0107. He lets it go when one of his own is in the way: 29 of 83 tries over 1,200 games, so he looks 1.54 times
   * as often.
   */
  tries: 0.066,
  goesIn: 0.25,
  speedFtS: 78,
}

/** What a goalie's puck handling (0-99) makes of it: nobody without hands tries, the best try twice as often. */
export function handsForIt(puckHandling: number | undefined): number {
  return Math.max(0.2, Math.min(2.2, 1 + ((puckHandling ?? 50) - 50) / 22))
}

export function byLeadForIt(lead: number): number {
  return lead < 1 ? 0 : GOALIE_GOAL.byLead[Math.min(lead, GOALIE_GOAL.byLead.length - 1)]!
}

/** 0..1 off a moment and a name: the same every time, and none of the game's own dice. */
export function goalieDraw(t: number, key: string): number {
  let h = Math.round(t * 1000) | 0
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x5bd1e995) >>> 0
  h = Math.imul(h ^ (h >>> 15), 0x27d4eb2d) >>> 0
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}
