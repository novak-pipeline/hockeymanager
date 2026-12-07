/**
 * Trade-property fixtures: NHL-shaped random clubs and the grid of front-office
 * stances a club can hold, for tests that must hold "over many clubs and
 * stances" rather than on one hand-built roster.
 */
import type { DraftPick, Player, PlayerId, Position, Team } from '@domain'
import { Rng } from '@engine/shared/rng'
import { fairSalaryFor, type ClubPostureKind, type TeamPhilosophy } from './trades'
import { makePick, makePlayer, makeTeam } from './trades.test.fixtures'

/** The league year the fixture clubs live in (picks are discounted from it). */
export const LAB_YEAR = 2026

/** Every (posture, philosophy) pair the live game can produce (gmPersona.ts
 *  `personaPhilosophy`), at three points of the season. */
export const STANCES: ReadonlyArray<{ posture: ClubPostureKind; philosophy: TeamPhilosophy; proximity: number }> = (() => {
  const pairs: Array<[ClubPostureKind, TeamPhilosophy]> = [
    ['contend', 'WinNow'], ['contend', 'Balanced'],
    ['retool', 'FavorYoung'], ['retool', 'Balanced'],
    ['rebuild', 'RebuildDraft'], ['rebuild', 'RebuildProspects'],
  ]
  const out: Array<{ posture: ClubPostureKind; philosophy: TeamPhilosophy; proximity: number }> = []
  for (const [posture, philosophy] of pairs) for (const proximity of [0, 0.5, 1]) out.push({ posture, philosophy, proximity })
  return out
})()

export interface LabClub {
  team: Team
  players: Map<PlayerId, Player>
  roster: Player[]
}

/**
 * A 22-man NHL roster drawn from a seed: 13 forwards, 7 defencemen, 2 goalies,
 * with a real spread of ability, age, ceiling and contract, and a cap sheet
 * with a few million of room. Different seeds give different clubs: a deep one,
 * a top-heavy one, an old one, a young one.
 */
export function labClub(seed: number, id = `c${seed}`): LabClub {
  const rng = new Rng(seed * 7919 + 13)
  const roster: Player[] = []
  const quality = rng.float(-3, 3) // the club's level
  const young = rng.float(-2, 2) // an older or a younger room
  const add = (tag: string, base: number, position: Position): void => {
    const ovr = Math.round(Math.max(56, Math.min(92, base + quality + rng.float(-1.5, 1.5))))
    const age = Math.round(Math.max(19, Math.min(36, 27 - young * 1.5 + rng.float(-6, 7))))
    const potential = age <= 24 ? Math.min(95, ovr + Math.round(rng.float(0, 9))) : ovr
    const years = 1 + rng.int(5)
    const salary = Math.max(775_000, Math.round(fairSalaryFor(ovr) * rng.float(0.7, 1.25)))
    roster.push(makePlayer(`${id}-${tag}`, ovr, { position, age, potential, years, salary }))
  }
  const F = [87, 83, 81, 79, 78, 77, 75, 74, 73, 72, 70, 69, 67]
  const D = [83, 79, 76, 74, 72, 70, 67]
  F.forEach((v, i) => add(`f${i}`, v, i % 3 === 0 ? 'C' : 'W'))
  D.forEach((v, i) => add(`d${i}`, v, 'D'))
  add('g0', 81, 'G')
  add('g1', 71, 'G')
  // Shot side on the blue line alternates so a club is not all one hand.
  roster.filter((p) => p.position === 'D').forEach((p, i) => { p.handedness = i % 2 === 0 ? 'L' : 'R' })
  const team = makeTeam(id, roster)
  const payroll = roster.reduce((s, p) => s + p.contract.salary, 0)
  team.finances.salaryCap = payroll + Math.round(rng.float(2e6, 14e6))
  team.finances.budget = team.finances.salaryCap + 2e6
  team.finances.capUsed = payroll
  return { team, players: new Map(roster.map((p) => [p.id, p])), roster }
}

/** A first-round pick `yearsOut` drafts away, owned by the offering club. */
export const labFirst = (yearsOut: number, tag = 'u'): DraftPick => makePick(LAB_YEAR + yearsOut, 1, `${tag}${yearsOut}`)

/** One pick of each round this year, a second set next year. */
export function labPickPool(tag = 'u'): DraftPick[] {
  const out: DraftPick[] = []
  for (const y of [0, 1, 2]) for (let r = 1; r <= 7; r++) out.push(makePick(LAB_YEAR + y, r, `${tag}${y}`))
  return out
}

export const verdictRank = (v: string): number => (v === 'accept' ? 2 : v === 'counter' ? 1 : 0)
