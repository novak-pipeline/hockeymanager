/** Three rolling club objectives. Only the current roster and today's box score are visited on game days. */
import { deriveSeed, Rng } from '@engine/shared/rng'
import type { GameOutcome } from '../shared/outcome'
import type { CardState } from './cardPacks'

const rates = { wins: .5, goals: 3, points: 8, assists: 5, shots: 30, saves: 27, scorers: 2.6, defence: 1.6, strong: .55, close: .42 }
export const goalPool = [[2, 3, 4], [9, 12, 15], [34, 45, 56]].flatMap((lengths, band) =>
  Object.entries(rates).flatMap(([stat, rate]) => [...new Set(lengths.map(n => Math.ceil(n * rate)))].map(need => ({ stat, need, band }))))
for (const stat of ['streak', 'rival', 'hat', 'shutout', 'owned', 'ownedShots']) {
  goalPool.push({ stat, band: stat === 'ownedShots' ? 0 : stat === 'hat' || stat === 'shutout' ? 2 : 1,
    need: stat === 'streak' || stat === 'owned' ? 3 : stat === 'ownedShots' ? 4 : 1 })
}
goalPool.push({ stat:'debut', need:1, band:1 })
type Goal = typeof goalPool[number] & { have: number; games: number }
export interface Board {
  year: number
  club: string
  serial: number
  goals: Goal[]
  swapDay?: number
  completed: number
  weeks: number[]
}
export interface ClubGame {
  year: number
  club: string
  day: number
  seed: number
  roster: { id: string; pos: string; debutEligible?: boolean }[]
  gamesLeft?: number
  rivalLeft?: boolean
  rival?: boolean
  outcome?: GameOutcome
}
const indexes = new WeakMap<CardState, { owned:Set<string>; prospects:Set<string>; count:number }>()
export function clubGoals(s: CardState, g: ClubGame, swap?: number): Board {
  if (!s.board || s.board.year !== g.year || s.board.club !== g.club)
    s.board = { year: g.year, club: g.club, serial: 0, goals: [], completed: 0, weeks: [] }
  const b = s.board
  let index = indexes.get(s)
  if (!index || index.count !== s.cards.length) {
    index = {owned:new Set(s.cards.map(c => c.pid)), prospects:new Set(s.cards.filter(c => c.where || c.print === 'draft').map(c => c.pid)), count:s.cards.length}
    indexes.set(s,index)
  }
  const {owned,prospects} = index
  const prospect = g.roster.some(p => p.debutEligible && prospects.has(p.id))
  const skater = g.roster.some(p => p.pos !== 'G' && owned.has(p.id))
  const goalie = g.roster.some(p => p.pos === 'G' && owned.has(p.id))
  const eligible = (stat: string): boolean => stat === 'debut' ? prospect :
    stat === 'rival' ? !!g.rival || g.rivalLeft !== false : stat === 'shutout' ? goalie : ['owned','ownedShots','hat'].includes(stat) ? skater : true
  const possible = (stat:string, left:number):boolean => !['wins','close','strong','streak'].includes(stat) || left <= (g.gamesLeft ?? Infinity)
  const draw = (band: number): Goal => {
    const choices = goalPool.filter(x => x.band === band && eligible(x.stat) && possible(x.stat,x.need) && !b.goals.some(t => t.stat === x.stat))
    const rng = new Rng(deriveSeed(g.seed, 0xca81, b.year, b.serial++))
    return { ...choices[Math.floor(rng.next() * choices.length)]!, have: 0, games: 0 }
  }
  while (b.goals.length < 3) b.goals.push(draw(b.goals.length))
  if (swap !== undefined && b.goals[swap] && g.day >= (b.swapDay ?? 0)) {
    b.goals[swap] = draw(swap)
    b.swapDay = g.day + 7
  }
  const o = g.outcome
  const home = o?.homeTeamId === g.club
  const goals = o ? home ? o.homeGoals : o.awayGoals : 0
  const against = o ? home ? o.awayGoals : o.homeGoals : 0
  const wins = Number(goals > against)
  const stats = { goals, wins, rival: wins * Number(!!g.rival), strong: Number(goals >= 3), close: Number(against <= 2),
    shots: 0, saves: 0, points: 0, assists: 0, scorers: 0, defence: 0, owned: 0, ownedShots: 0, hat: 0, shutout: 0, debut: 0 }
  if (o) for (const p of g.roster) {
    const l = o.playerStats.get(p.id as Parameters<typeof o.playerStats.get>[0])
    if (!l) continue
    stats.shots += l.shots
    stats.saves += l.saves
    stats.assists += l.assists
    stats.scorers += Number(l.goals > 0)
    stats.points += l.goals + l.assists
    if (p.pos === 'D') stats.defence += l.goals + l.assists
    if (!owned.has(p.id)) continue
    if (p.debutEligible && prospects.has(p.id) && l.toi > 0) stats.debut = 1
    if (p.pos === 'G') {
      if (l.toi > 0 && !against && wins) stats.shutout = 1
    } else {
      stats.ownedShots += l.shots
      stats.owned += l.goals + l.assists
      if (l.goals >= 3) stats.hat = 1
    }
  }
  b.goals.forEach((t, i) => {
    if (!eligible(t.stat) || !possible(t.stat,t.need-t.have)) { b.goals[i] = draw(i); return }
    if (!o) return
    t.games++
    t.have = t.stat === 'streak' ? wins * (t.have + 1) : t.have + stats[t.stat as keyof typeof stats]
    if (t.have >= t.need) {
      b.completed++
      const week = Math.floor(g.day / 7)
      if (!b.weeks.includes(week)) b.weeks.push(week)
      s.credit = (s.credit ?? 0) + [3, 6, 24][i]!
      b.goals[i] = draw(i)
    } else if (t.games >= [7, 22, 65][i]!) b.goals[i] = draw(i)
  })
  return b
}
