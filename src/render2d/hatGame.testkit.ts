/** For tests: the first watched game of one pairing, from seed 314 on, in which a man scores three and play goes on. Found by playing, so a change of the engine cannot take it away. */
import type { GameStream, Player, PlayerId, Team } from '@domain'
import { generateLeague } from '@data/generate'
import { agentSimGame } from '@engine/agent/agentSim'
import { hatTricks } from './hats'

export function hatTrickGame(): { data: ReturnType<typeof generateLeague>; home: Team; away: Team; stream: GameStream } {
  const data = generateLeague({ seed: 7 })
  const [home, away] = [data.teams.get(data.league.teams[3]!)!, data.teams.get(data.league.teams[7]!)!]
  for (let seed = 314; seed < 414; seed++) {
    const { stream } = agentSimGame(home, away, (id: PlayerId): Player => data.players.get(id)!, { seed })
    // (with a draw after it: one that ends the game leaves the hats lying for good)
    if ((hatTricks(stream, () => true)[0]?.clearAt ?? Infinity) < Infinity) return { data, home, away, stream }
  }
  throw Error('no hat trick in a hundred games')
}
