/**
 * The game's own league as a mod database, and back (docs/WORKSHOP.md, "The roster editor"). The fictional league has
 * no file: it is built from a seed. To edit or share one, the editor writes it out in the same format a community
 * roster mod uses, with every attribute stated, so the men a career starts with are the men on the page.
 */
import type { Player, RawAttributes, Team } from '@domain'
import { SALARY_SCALE_BASE_CAP } from './leagueRules'
import { staffClubs } from './fictionalWorld'
import type { LeagueData } from './generate'
import { loadModDatabase, type LoadModOptions, type ModAffiliate, type ModDatabase, type ModPlayer, type ModPlayerAttributes, type ModTeam } from './modSchema'
import { crestKeyOf } from './shippedCrests'

const hex = (c: number): string => `#${(c >>> 0).toString(16).padStart(6, '0').slice(-6)}`

const flatten = (r: RawAttributes): ModPlayerAttributes => ({ ...r.technical, ...r.physical, ...r.mental, ...r.defensive, ...(r.goalie ?? {}) })

function playerOut(p: Player, pro: boolean): ModPlayer {
  const c = p.contract
  return {
    externalId: p.externalId ?? `fic-${p.id as string}`,
    name: p.name,
    age: p.age,
    position: p.position,
    handedness: p.handedness,
    role: p.role,
    attributes: flatten(p.ratings),
    potentialAttributes: flatten(p.potential),
    personality: { ...p.personality },
    contract: {
      salary: c.salary,
      years: Math.max(1, c.yearsRemaining),
      twoWay: c.twoWay,
      ...(pro ? { noTradeClause: c.noTradeClause && c.clause !== 'full', noMovementClause: c.noTradeClause && c.clause === 'full' } : {}),
    },
    ...(p.consistency !== undefined ? { consistency: p.consistency } : {}),
    ...(p.nationality !== undefined ? { nationality: p.nationality } : {}),
    ...(p.birthplace !== undefined ? { birthplace: p.birthplace } : {}),
    ...(p.jerseyNumber !== undefined ? { jerseyNumber: p.jerseyNumber } : {}),
    ...(p.heightCm !== undefined ? { heightCm: p.heightCm } : {}),
    ...(p.weightKg !== undefined ? { weightKg: p.weightKg } : {}),
    ...(p.nhlDraftEligible !== undefined ? { nhlDraftEligible: p.nhlDraftEligible } : {}),
    ...(p.nhlDrafted !== undefined ? { nhlDrafted: p.nhlDrafted } : {}),
    ...(p.juniorPreference !== undefined ? { juniorPreference: p.juniorPreference } : {}),
    ...(p.draftYear !== undefined ? { draftYear: p.draftYear } : {}),
    ...(p.draftRound !== undefined ? { draftRound: p.draftRound } : {}),
    ...(p.draftOverall !== undefined ? { draftOverall: p.draftOverall } : {}),
    ...(p.draftClub !== undefined ? { draftClub: p.draftClub } : {}),
    ...(p.rightsDeadlineYear !== undefined ? { rightsDeadlineYear: p.rightsDeadlineYear } : {}),
  }
}

function clubOut(t: Team): Omit<ModAffiliate, 'players'> {
  const crest = crestKeyOf(t.identity)
  return {
    city: t.city,
    nickname: t.name.startsWith(`${t.city} `) ? t.name.slice(t.city.length + 1) : t.name,
    abbreviation: t.abbreviation,
    primary: hex(t.colors.primary),
    secondary: hex(t.colors.secondary),
    ...(t.colors.tertiary !== undefined ? { tertiary: hex(t.colors.tertiary) } : {}),
    ...(crest ? { crest } : {}),
  }
}

/** Write a freshly generated league out as a database. */
export function databaseFromLeague(data: LeagueData, seed: number): ModDatabase {
  const { league, teams, players } = data
  const men = (t: Team, pro: boolean): ModPlayer[] => t.roster.map((id) => playerOut(players.get(id)!, pro))
  const club = (t: Team): ModTeam => {
    const farm = t.affiliateId ? teams.get(t.affiliateId) : undefined
    return {
      externalId: `fic-${t.id as string}`,
      ...clubOut(t),
      players: men(t, true),
      ...(farm ? { affiliate: { ...clubOut(farm), players: men(farm, false) } } : {}),
    }
  }
  return {
    formatVersion: 1,
    meta: { name: league.name, leagueName: league.name },
    conferences: league.conferences.map((c) => ({
      name: c.name,
      divisions: c.divisionIds.map((id) => {
        const d = league.divisions.find((x) => x.id === id)!
        return { name: d.name, teams: d.teamIds.map((tid) => club(teams.get(tid)!)) }
      }),
    })),
    ...(league.competitions?.length ? {
      competitions: league.competitions.map((c) => ({
        id: c.id, name: c.name, abbrev: c.abbrev, nation: c.nation, level: c.level, reputation: c.reputation,
        ...(c.parentId !== undefined ? { parentId: c.parentId } : {}),
        ...(c.upperAgeLimit !== undefined ? { upperAgeLimit: c.upperAgeLimit } : {}),
        teams: c.teamIds.map((tid) => {
          const t = teams.get(tid)!
          return { externalId: `fic-${t.id as string}`, ...clubOut(t), players: men(t, false) }
        }),
      })),
    } : {}),
    generated: { seed },
  }
}

/** Load a validated database for a career. One made from the game's own league gets back what its world had and the
 *  file does not carry: the pay scale, the junior years already in place, and the clubs' staff. */
export function loadDatabase(db: ModDatabase, opts: LoadModOptions): LeagueData {
  const data = loadModDatabase(db, opts)
  if (!db.generated) return data
  data.league.economy ??= { baseCap: SALARY_SCALE_BASE_CAP }
  if (data.league.competitions?.length) data.league.worldHistory = { seasons: [], records: [], international: [], intakeStarted: true }
  data.staffByTeam ??= staffClubs(data, db.generated.seed)
  return data
}
