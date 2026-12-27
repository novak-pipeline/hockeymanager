/**
 * What the scenes after a series-ending game are told (render3d/cup): who won, who dressed, the captains, and after a final the best man
 * of the playoffs with his numbers and the order the Cup goes round in. Facts only, from the career; nothing here is made up or drawn by lot.
 */
import type { GameStream, SkaterSnapshot } from '@domain'
import type { WatchedGame } from '../career/career'
import type { BroadcastContext } from './broadcastStorylines'
import type { PlayoffLine } from './hockeySoul'

export type AfterSide = 'home' | 'away'
/** One man who has the Cup after the captain. */
export interface CupCarrier { id: string; /** Over his name, and the facts beside it. */ kicker: string; facts: Array<[string, string]> }
export interface AfterGame {
  winner: AfterSide
  /** Who played tonight, no goalies, in the order of the lines. */
  dressed: Record<AfterSide, string[]>
  captains: Partial<Record<AfterSide, string>>
  /** "Boston win it 4–2", and what the series was. */
  title: string
  detail: string
  /** The series was the final and the GM's club was in it. */
  cup?: {
    /** The spring it was won in (the calendar year). */
    year: number
    ours: 'won' | 'lost'
    captain?: CupCarrier
    mvp?: { id: string; side: AfterSide; award: string; facts: Array<[string, string]> }
    lap: CupCarrier[]
  }
}

/** That night, kept until the GM has seen it. */
export interface CupNight { /** The season it belongs to. */ season: number; game: WatchedGame; context: BroadcastContext; /** The mail about it, opened when the night is over (not in older saves). */ mail?: string }

/** The words over the first picture: who took it and how. */
export const afterGameTitle = (club: string, wins: number, losses: number, round: string): { title: string; detail: string } => ({ title: `${club} win it ${wins}\u2013${losses}`, detail: round })

/** A champion, as far as the career knows him. `cups`: how many he had before tonight; undefined = the career cannot say. */
export interface Champion { id: string; age: number; games?: number; cups?: number }

/**
 * Who the captain hands it to, in order: men who never won it before men who have, then the longest career behind them, then the oldest.
 * A man whose past is not known goes by his age among those who never won it for certain.
 */
export function lapOrder(men: readonly Champion[], captain: string | undefined): Champion[] {
  const none = (m: Champion): number => (m.cups ? 1 : 0)
  return men.filter((m) => m.id !== captain).sort((a, b) => none(a) - none(b) || (b.games ?? 0) - (a.games ?? 0) || b.age - a.age || (a.id < b.id ? -1 : 1))
}

/** What stands beside his name while he has it: only what is known. */
export function carrierCard(m: Champion): CupCarrier {
  const facts: Array<[string, string]> = [['Age', String(m.age)]]
  if (m.games !== undefined && m.games > 0) facts.push(['Career GP', m.games.toLocaleString('en-US')])
  return { id: m.id, kicker: m.cups === undefined ? 'Champion' : m.cups === 0 ? 'His first Cup' : `Cup number ${m.cups + 1}`, facts }
}

/** The best man's playoffs, in three numbers. */
export function mvpFacts(l: PlayoffLine): Array<[string, string]> {
  return l.position === 'G'
    ? [['GP', String(l.gp)], ['Saves', l.saves.toLocaleString('en-US')], ['SV%', (l.shotsAgainst ? l.saves / l.shotsAgainst : 0).toFixed(3).replace(/^0/, '')]]
    : [['GP', String(l.gp)], ['Goals', String(l.goals)], ['Points', String(l.goals + l.assists)]]
}

/**
 * The end of a game that is no longer kept (or was never watched) as a stream the match screen can open: its goals and who stood where
 * at the last whistle. The score, the clock and the goalies are right; there is no play in it.
 */
export function endOfGame(stream: GameStream, goalies: Record<AfterSide, string>): GameStream {
  const goals = stream.filter((e) => e.type === 'goal'), last = stream[stream.length - 1], period = Math.max(3, last?.period ?? 3)
  const end = period > 3 ? Math.max(...stream.filter((e) => e.period === period).map((e) => e.t)) : 1200
  const man = (player: string, x: number): SkaterSnapshot => ({ player: player as SkaterSnapshot['player'], pos: { x, y: 0.5 } })
  const at = (p: number, t: number): GameStream[number] => ({ type: 'frame', period: p, t, home: [], away: [], homeGoalie: man(goalies.home, 0.06), awayGoalie: man(goalies.away, 0.94), puck: { x: 0.5, y: 0.5 }, puckCarrier: null })
  const out: GameStream = []
  for (let p = 1; p <= period; p++) {
    const len = p === period ? end : 1200
    out.push(at(p, 0), ...goals.filter((g) => g.period === p).map(({ playT: _, ...g }) => g as GameStream[number]), at(p, len))
  }
  return out
}
