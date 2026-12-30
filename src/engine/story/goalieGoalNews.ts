/**
 * The night a goalie scored: the league-wide mail, whoever he plays for (shared/goalieGoal.ts, about once a season).
 * Everything said is on the score sheet or in the save's own chronicle.
 */
import { theClub } from './prose'

export interface GoalieGoalFacts {
  name: string
  /** Full club names. */
  club: string
  opp: string
  /** Final score, his club first. */
  us: number
  them: number
  /** Seconds left when it went in. */
  leftS: number
  /** Whose goalie: the GM's own, the club he plays tonight, or somebody else's. */
  side: 'mine' | 'against' | 'league'
  /** The last goalie to score in this save, and how many have. */
  last?: { name: string; club: string; date: string; same: boolean }
  key: number
}

export function goalieGoalNews(f: GoalieGoalFacts): { headline: string; body: string } {
  const pick = <T,>(xs: readonly T[]): T => xs[Math.abs(f.key) % xs.length]!
  const left = `${Math.floor(f.leftS / 60)}:${String(Math.floor(f.leftS % 60)).padStart(2, '0')}`
  const score = `${f.us}-${f.them}`
  const headline = f.side === 'mine'
    ? pick([`${f.name} scored a goal`, 'Your goalie has a goal', `${f.name}, your goalie, scored on ${theClub(f.opp)}`])
    : f.side === 'against'
      ? pick(['Their goalie scored on you', `${f.name} scored on your empty net`])
      : pick([`A goalie scored: ${f.name}, ${f.club}`, `${f.name} scores from his own end`, `${f.name}, goalie, has a goal`])
  const where = f.side === 'against' ? 'your empty net' : 'an empty net'
  const how = pick([
    `With ${left} left against ${theClub(f.opp)}, ${f.name} shot the puck the length of the ice and into ${where}. It finished ${score}.`,
    `${f.name} got the puck in his own end with ${left} to play, saw nobody in the net at the other end and put it in from there. ${theClub(f.club, true)} played ${theClub(f.opp)}, and it finished ${score}.`,
    `The puck came to ${f.name} with ${left} on the clock and ${theClub(f.opp)} playing with six skaters. He shot for the empty net from his own end, and it went in. Final score ${score}.`,
  ])
  const before = !f.last ? 'No goalie had scored in this league since you took the job.'
    : f.last.same ? `He is also the last goalie who did it, on ${f.last.date}.`
      : `The last goalie to score was ${f.last.name} of ${theClub(f.last.club)}, on ${f.last.date}.`
  return { headline, body: `${how} ${before}` }
}
