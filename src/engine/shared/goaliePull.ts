/**
 * Pulling the goalie: when a trailing bench empties its net, and what six on five is worth. Shared by both engines, so a game
 * played out by the quick sim ends the way a watched one does (docs/SHOT-REALISM.md §Last minute).
 */

/**
 * Seconds of regulation left at which the net empties, by goals behind (index). NHL, 64 games of 2023-24 play-by-play: down one
 * 97 s left on average (25 games), down two 196 (13), down three 173 (4); the league's average pull has gone from 1:13 in
 * 2013-14 to about 1:40. The window opens a little before that: he goes when it is safe, with the puck up the ice. It was 80 / 100 / 105.
 */
export const GOALIE_PULL = { on: true, byDeficit: [0, 110, 205, 210], was: [0, 80, 100, 105] }
const PULL_MAX_DEFICIT = 3

/**
 * Seconds of regulation remaining at which a team trailing by `deficit` empties the net for a sixth attacker. 0 when a team
 * never pulls (tied, leading, or down 4+). The window widens with the deficit and an aggressive bench (`aggressiveness`, 0-1)
 * pulls the trigger 0.8x to 1.3x as early.
 */
export function goaliePullWindow(deficit: number, aggressiveness: number | undefined): number {
  if (deficit < 1 || deficit > PULL_MAX_DEFICIT) return 0
  const v = aggressiveness ?? 0.5
  const k = v <= 0.5 ? 1 + (v - 0.5) * 2 * 0.2 : 1 + (v - 0.5) * 2 * 0.3
  return (GOALIE_PULL.on ? GOALIE_PULL.byDeficit : GOALIE_PULL.was)[deficit]! * k
}

/**
 * Goals a minute with the net empty, over what the same two teams score at five a side. NHL, the same 64 games, an hour of
 * empty net: 0.54 a minute into it in the last minute (13 goals), 0.27 before that (9), and 0.17 by the six (10); five a side
 * is 0.05 a team. The leaders go for it as the clock runs down. The quick sim plays its shifts at five a side to the horn
 * and adds these on top. `outShare`: of the seconds inside the window the net is really empty (he comes back for a draw in his
 * own end or at centre, and does not go until they have it).
 */
export const EMPTY_NET_RATE = { intoIt: 0.22, intoItLastMinute: 0.49, sixOnFive: 0.12, outShare: 0.78 }
