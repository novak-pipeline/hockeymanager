/**
 * A FORMER PLAYER'S JOB IN THE WIDER WORLD: when no club in the league calls, he starts at a smaller one, near home more often
 * than not, and learns the work there (Max, 2026-12-30: "goes and manages or coaches some lower league around the world").
 *
 * Pure: facts and a die in, a chair or null out. The career keeps the record (`SecondStint.world`).
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { stableSeed } from '@engine/story/prose'
import type { Rng } from '@engine/shared/rng'
import type { RetireeTrack } from './retireeJobs'
import type { SecondJob } from './retireeCareer'

export interface WorldLeague { id: string; nation: string; strength: number; teamIds: readonly string[] }
export interface WorldJob { teamId: string; leagueId: string; nation: string; role: SecondJob }

const NORTH_AMERICA = new Set(['canada', 'united states', 'usa'])
const key = (n: string): string => n.trim().toLowerCase()
const overHere = (n: string): boolean => NORTH_AMERICA.has(key(n))

/** What a club there wants to see on his sheet. A bench or an office of his own asks for more than a helper's chair. */
export function worldNeed(strength: number, role: SecondJob): number {
  return 40 + strength * 18 + (role === 'headCoach' ? 6 : role === 'gm' ? 7 : role === 'scout' ? -2 : 0)
}

const ROLES: Record<Exclude<RetireeTrack, 'out'>, readonly SecondJob[]> = {
  coach: ['headCoach', 'assistantCoach'], frontOffice: ['gm', 'assistantGM'], scout: ['scout'],
}

/** Where he would like to live. Most go home; some stay where they played; a few want to see somewhere new. The same answer every time. */
export function worldPull(playerId: string, nationality: string, nation: string): number {
  const mind = stableSeed(`abroad|${playerId}`) % 100
  if (key(nation) === key(nationality) || (overHere(nation) && overHere(nationality))) return mind < 65 ? 10 : mind < 85 ? 4 : 1
  if (overHere(nation) && !overHere(nationality)) return mind >= 65 && mind < 85 ? 8 : 1
  // (a North American goes over the water only when he feels like it; a European looks next door first)
  return mind >= 85 ? 4 : overHere(nationality) ? 0.15 : 1
}

/** A chair for him, or null when nobody has one he is good enough for. `ratingIn`: how good he is at each job. `above`: it has to ask for more than this. */
export function findWorldJob(o: {
  playerId: string; nationality: string; track: Exclude<RetireeTrack, 'out'>; ratingIn: (role: SecondJob) => number
  leagues: readonly WorldLeague[]; taken: ReadonlySet<string>; above?: number; rng: Rng
}): WorldJob | null {
  const open: Array<{ league: WorldLeague; role: SecondJob; w: number }> = []
  for (const league of o.leagues) {
    if (league.teamIds.length === 0) continue
    for (const role of ROLES[o.track]) {
      const need = worldNeed(league.strength, role)
      if (o.ratingIn(role) < need || (o.above !== undefined && need <= o.above)) continue
      open.push({ league, role, w: worldPull(o.playerId, o.nationality, league.nation) * (0.25 + league.strength) })
    }
  }
  const total = open.reduce((n, x) => n + x.w, 0)
  if (total <= 0) return null
  let at = o.rng.next() * total
  const pick = open.find((x) => (at -= x.w) < 0) ?? open[open.length - 1]!
  const free = pick.league.teamIds.filter((t) => !o.taken.has(`${t}|${pick.role}`))
  if (free.length === 0) return null
  return { teamId: free[o.rng.int(free.length)]!, leagueId: pick.league.id, nation: pick.league.nation, role: pick.role }
}

/** A country inside a sentence: "in the United States". */
export const inNation = (n: string): string => (/^(united states|usa|netherlands|united kingdom)$/i.test(n) ? `the ${/^usa$/i.test(n) ? 'United States' : n}` : n)

const v = (id: string, conditions: NonNullable<ContentVariant['conditions']>, text: string, text2: string): ContentVariant => ({ id, conditions, text, text2 })

/** Told for men the GM knows. ctx: ours, first (his first staff job). Slots: {name} {last} {team} {place} ("Sweden") {job} ("an assistant coach") {gp} {ours}. */
export const WORLD_JOB_POOL: ContentVariant[] = [
  v('wj.f.a', { ours: false, first: true }, `{name} starts over in {place}`, `He's {job} with {team} now. {last} played {gp} games in this league, and nobody here had a job for him yet.`),
  v('wj.f.b', { ours: false, first: true }, `{team} hire {name}`, `{last} takes his first staff job in {place}, as {job}. He had {gp} games in this league.`),
  v('wj.f.c', { ours: false, first: true }, `{name} finds work in {place}`, `{gp} games as a player, and now {job} in a smaller league, with {team}.`),
  v('wj.m.a', { ours: false, first: false }, `{name} moves to {team}`, `He'll be {job} there. It's another staff job in {place} for a man who played {gp} games in this league.`),
  v('wj.m.b', { ours: false, first: false }, `New job for {name} in {place}`, `{team} have made {last} {job}.`),
  v('wj.m.c', { ours: false, first: false }, `{team} bring in {name}`, `{last} is {job} in {place} from this season.`),
  v('wj.of.a', { ours: true, first: true }, `{name} goes to work in {place}`, `You'll remember him from {ours} games here. He's {job} with {team} now, his first job since he stopped playing.`),
  v('wj.of.b', { ours: true, first: true }, `One of ours starts over in {place}`, `{name} is {job} with {team}. He played {ours} games for us.`),
  v('wj.of.c', { ours: true, first: true }, `{team} give {name} his first staff job`, `{last} had {ours} games in our sweater. He begins in {place}, as {job}.`),
  v('wj.om.a', { ours: true, first: false }, `{name} has a new job in {place}`, `Our old player is {job} with {team} from this season.`),
  v('wj.om.b', { ours: true, first: false }, `{team} hire {name}`, `{last} played {ours} games for us. This season he's {job} in {place}.`),
  v('wj.om.c', { ours: true, first: false }, `{name} changes clubs again`, `This time it's {team}, in {place}. He'll be {job}. {ours} of his games were for us.`),
]
