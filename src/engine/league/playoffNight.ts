/**
 * One night of the playoffs, written up for a GM whose club is not in them.
 *
 * Missing the playoffs used to end the year on one press: Continue simmed every
 * remaining game and mailed a list of series winners (owner, 2026-12-06: "if we
 * miss the playoffs it shouldnt just auto sim to the end of them"). The bracket
 * now plays a night at a time and this is the mail each night leaves: the
 * scores, and where every series stands after them. Pure: facts in, text out.
 */

export interface PlayoffNightGame {
  home: string
  away: string
  homeGoals: number
  awayGoals: number
  /** Decided after regulation. */
  overtime: boolean
  /** Wins in the series after tonight, as the two clubs' names. */
  homeWins: number
  awayWins: number
  /** Wins a club needs to take the series. */
  toWin: number
}

const NUMBER_WORD = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven']
const word = (n: number): string => NUMBER_WORD[n] ?? String(n)

/** "Boston lead the series 2-1", "The series is tied 2-2", "Boston win the series in six". */
export function seriesLine(g: PlayoffNightGame): string {
  const hi = Math.max(g.homeWins, g.awayWins)
  const lo = Math.min(g.homeWins, g.awayWins)
  const leader = g.homeWins >= g.awayWins ? g.home : g.away
  if (hi >= g.toWin) return lo === 0 ? `${leader} sweep the series` : `${leader} win the series in ${word(hi + lo)}`
  // Told by what tonight did to the series (prose audit 2026-12-21: "X lead
  // the series 1-0" ran 58 times a playoff spring). Which form is fixed by
  // the series state and the clubs, so a re-render reads the same.
  const winner = g.homeGoals > g.awayGoals ? g.home : g.away
  const pick = (forms: string[]): string => {
    let h = 0
    for (const ch of `${g.home}|${g.away}|${hi}|${lo}`) h = (h * 31 + ch.charCodeAt(0)) >>> 0
    return forms[h % forms.length]!
  }
  if (hi === lo) {
    return winner && hi > 0
      ? pick([`The series is tied ${hi}-${lo}`, `${winner} even it at ${hi}-${lo}`, `${winner} draw level, ${hi}-${lo}`, `All square at ${hi}-${lo}`])
      : `The series is tied ${hi}-${lo}`
  }
  if (winner === leader) {
    return hi + lo === 1
      ? pick([`${leader} lead the series 1-0`, `${leader} take game one`, `${leader} go up 1-0`, `First blood to ${leader}`])
      : pick([`${leader} lead the series ${hi}-${lo}`, `${leader} go up ${hi}-${lo}`, `${leader} take a ${hi}-${lo} series lead`, `${leader} are ${hi}-${lo} up`, `${leader} move to ${hi}-${lo}`])
  }
  return pick([`${leader} still lead the series ${hi}-${lo}`, `${winner} cut it to ${hi}-${lo}`, `${winner} pull one back: ${hi}-${lo} ${leader}`, `${leader}'s lead is down to ${hi}-${lo}`])
}

/** "Boston 3, Toronto 2 in overtime." The winner is named first. */
export function scoreLine(g: PlayoffNightGame): string {
  const homeWon = g.homeGoals > g.awayGoals
  const [w, wg, l, lg] = homeWon ? [g.home, g.homeGoals, g.away, g.awayGoals] : [g.away, g.awayGoals, g.home, g.homeGoals]
  return `${w} ${wg}, ${l} ${lg}${g.overtime ? ' in overtime' : ''}`
}

export function playoffNight(args: { round: string; games: readonly PlayoffNightGame[]; champion?: string }): { headline: string; body: string } | null {
  const { round, games } = args
  if (games.length === 0) return null
  const decided = games.filter((g) => Math.max(g.homeWins, g.awayWins) >= g.toWin)
  const winnerOf = (g: PlayoffNightGame): string => (g.homeWins >= g.awayWins ? g.home : g.away)
  const loserOf = (g: PlayoffNightGame): string => (g.homeWins >= g.awayWins ? g.away : g.home)
  let headline: string
  if (args.champion) headline = `${args.champion} win the championship`
  else if (decided.length === 1) headline = `${round}: ${winnerOf(decided[0]!)} put out ${loserOf(decided[0]!)}`
  else if (decided.length > 1) headline = `${round}: ${decided.map(winnerOf).join(' and ')} go through`
  else if (games.length === 1) headline = `${round}: ${scoreLine(games[0]!)}`
  else headline = `${round}: ${word(games.length)} games last night`
  const body = games.map((g) => `${scoreLine(g)}. ${seriesLine(g)}.`).join('\n')
  return { headline, body }
}
