/**
 * Club Info + Club Vision page builders. Pure: Career gathers the state, these
 * shape it into the additive view fields (views.ts ClubInfoView / ClubVisionView).
 * Every number on those pages comes from here, and every one of them is read
 * off the sim — nothing is invented for display.
 */
import type { Player } from '@domain/player'
import type { PlayoffsState } from '@domain/playoffs'
import type { ImportedClubRecord, SeasonArchive } from '@engine/story/records'
import {
  CLUB_TIER_LABEL,
  CLUB_TIER_RANK,
  storyBesideStats,
  type ClubSeasonRow,
  type ClubStatusRecord,
  type ClubTier,
  type PlayoffFinish,
} from '@engine/story/clubStatus'
import type {
  ClubHonoursView,
  ClubRecordRowView,
  ClubSeasonView,
  ClubStatusCardView,
  VisionObjectiveView,
} from './views'
import { titleYear } from '@engine/shared/seasonLabel'

/* ────────────────────────────── playoff finish ────────────────────────────── */

/** How far a club got in a finished bracket. */
export function playoffFinishOf(teamId: string, po: PlayoffsState | null): PlayoffFinish {
  if (!po) return 'missed'
  if (po.championTeamId && (po.championTeamId as string) === teamId) return 'champion'
  const total = po.rounds.length
  let reached = 0
  for (const r of po.rounds) {
    for (const s of r.series) {
      if ((s.highSeedTeamId as string) === teamId || (s.lowSeedTeamId as string) === teamId) reached = Math.max(reached, r.round)
    }
  }
  if (reached === 0) return 'missed'
  // Division Two's playoffs are for its own title and the last place up.
  if (po.tiers) {
    const first = po.rounds[0]!.series.slice(0, po.rounds[0]!.series.length / 2).some((s) => (s.highSeedTeamId as string) === teamId || (s.lowSeedTeamId as string) === teamId)
    if (first) return reached >= total ? 'final' : reached === total - 1 && total > 1 && reached > 1 ? 'lastFour' : 'round1'
    if (reached >= total) return po.rounds[total - 1]!.series.some((s) => (s.winnerTeamId as string | null) === teamId) ? 'd2title' : 'd2final'
    return reached > 1 ? 'd2semi' : 'd2round1'
  }
  if (reached >= total) return 'final'
  if (reached === total - 1) return 'semi'
  if (reached === 1) return 'round1'
  return 'round2'
}

export const PLAYOFF_LABEL: Record<PlayoffFinish, string> = {
  missed: 'Missed playoffs',
  round1: 'First round',
  round2: 'Second round',
  semi: 'Conference final',
  final: 'Lost the Final',
  champion: 'Won the Cup',
  lastFour: 'Semifinal',
  d2round1: 'Division Two first round',
  d2semi: 'Division Two semifinal',
  d2final: 'Lost the Division Two final',
  d2title: 'Won Division Two',
}

/* ─────────────────────────────── status cards ─────────────────────────────── */

export function yearsLabel(first: number, last: number, current: boolean): string {
  if (first <= 0 && last <= 0) return ''
  if (current) return `${first}–`
  // One season is "2026-27"; three are "2026-29": the fall he came to the spring he left.
  return `${first}-${String((last + 1) % 100).padStart(2, '0')}`
}

export function cardHeadline(r: { position: string; points: number; wins: number; seasons: number; games: number }): string {
  const lead = r.position === 'G' ? `${r.wins} W` : `${r.points} PTS`
  return r.seasons > 0 ? `${lead} · ${r.seasons} SEASONS` : r.games > 0 ? `${lead} · ${r.games} GP` : lead
}

export function cardFromRecord(r: ClubStatusRecord, current: boolean, tier: ClubTier = r.tier): ClubStatusCardView {
  const departed = r.departed
    ? `${r.departed.how === 'traded' ? 'Traded' : r.departed.how === 'released' ? 'Released' : r.departed.how === 'retired' ? 'Retired' : 'Left'} ${r.departed.how === 'retired' ? titleYear(r.departed.year) : r.departed.year}`
    : undefined
  return {
    playerId: r.playerId,
    name: r.name,
    position: r.position,
    ...(r.faceId !== undefined ? { faceId: r.faceId } : {}),
    tier,
    tierLabel: CLUB_TIER_LABEL[tier],
    years: r.historical ? '' : yearsLabel(r.firstYear, r.lastYear, current),
    seasons: r.seasons,
    games: r.games,
    goals: r.goals,
    assists: r.assists,
    points: r.points,
    wins: r.wins,
    shutouts: r.shutouts,
    headline: r.historical ? historicalHeadline(r) : cardHeadline(r),
    story: r.historical ? r.story : storyBesideStats(r),
    current,
    captainYears: r.captainYears,
    cupYears: [...r.cupYears],
    homegrown: r.homegrown,
    ...(r.historical ? { historical: true } : {}),
    ...(r.numberRetired !== undefined ? { numberRetired: r.numberRetired } : {}),
    ...(departed && !current ? { departed } : {}),
    earnedYear: r.earnedYear,
  }
}

function historicalHeadline(r: ClubStatusRecord): string {
  if (r.points > 0) return `${r.points.toLocaleString('en-US')} PTS · FRANCHISE RECORD`
  if (r.wins > 0) return `${r.wins} W · FRANCHISE RECORD`
  if (r.goals > 0) return `${r.goals} G · FRANCHISE RECORD`
  if (r.assists > 0) return `${r.assists} A · FRANCHISE RECORD`
  if (r.games > 0) return `${r.games.toLocaleString('en-US')} GP · FRANCHISE RECORD`
  return 'FRANCHISE RECORD'
}

/** Wall order: tier, then the bigger career at the club. */
export function byStanding(a: ClubStatusCardView, b: ClubStatusCardView): number {
  return CLUB_TIER_RANK[b.tier] - CLUB_TIER_RANK[a.tier]
    || (b.position === 'G' ? b.wins * 2.5 : b.points) - (a.position === 'G' ? a.wins * 2.5 : a.points)
    || b.games - a.games
    || (a.playerId < b.playerId ? -1 : 1)
}

/* ─────────────────────────────── honours ─────────────────────────────── */

export function honoursOf(
  teamId: string,
  teamName: string,
  rows: ClubSeasonRow[],
  archive: SeasonArchive[],
): ClubHonoursView {
  const cups = new Set<number>()
  const finals = new Set<number>()
  const presidents = new Set<number>()
  const divisions = new Set<number>()
  for (const r of rows) {
    // A title carries the spring it was won in, like the imported ones ("2008", not "2007").
    const won = r.year + 1
    if (r.playoff === 'champion') { cups.add(won); finals.add(won) }
    if (r.playoff === 'final') finals.add(won)
    if (r.rank === 1) presidents.add(won)
    if (r.divRank === 1) divisions.add(won)
  }
  // The record book reaches further back (seeded / imported past).
  for (const s of archive) {
    const won = titleYear(s.year)
    if (s.championTeamId === teamId || (s.championTeamId === null && s.championName === teamName)) {
      cups.add(won); finals.add(won)
    }
    if (s.runnerUpName === teamName) finals.add(won)
    if (s.presidentsTeamName === teamName) presidents.add(won)
  }
  const desc = (x: Set<number>): number[] => [...x].sort((a, b) => b - a)
  return { cups: desc(cups), finals: desc(finals), presidents: desc(presidents), divisions: desc(divisions) }
}

export function seasonViews(rows: ClubSeasonRow[], limit = 10): ClubSeasonView[] {
  return [...rows].sort((a, b) => b.year - a.year).slice(0, limit).map((r) => ({
    year: r.year,
    rank: r.rank,
    divRank: r.divRank,
    points: r.points,
    record: `${r.wins}-${r.losses}-${r.otl}`,
    playoff: r.playoff,
    playoffLabel: PLAYOFF_LABEL[r.playoff],
    ...(r.captainName ? { captainName: r.captainName } : {}),
  }))
}

/** Captains in order, consecutive seasons merged. */
export function captainsOf(rows: ClubSeasonRow[]): Array<{ playerId?: string; name: string; from: number; to: number }> {
  const out: Array<{ playerId?: string; name: string; from: number; to: number }> = []
  for (const r of [...rows].sort((a, b) => a.year - b.year)) {
    if (!r.captainName) continue
    const last = out[out.length - 1]
    if (last && last.name === r.captainName && last.to === r.year - 1) { last.to = r.year; continue }
    out.push({ ...(r.captainId ? { playerId: r.captainId } : {}), name: r.captainName, from: r.year, to: r.year })
  }
  return out.reverse()
}

/* ─────────────────────────────── club records ─────────────────────────────── */

interface Line { pid: string; name: string; pos: string; year: number; gp: number; g: number; a: number; w: number; so: number; pim: number }

/**
 * The club's own record book: all-time leaders, single-season bests, longest
 * serving. Built from every NHL line the club ever iced (sim seasons + the
 * imported careers), checked against the imported franchise book where a mod
 * ships one.
 */
export function clubRecordBook(args: {
  teamId: string
  teamName: string
  players: Iterable<Player>
  historyLabel: string | null
  imported: ImportedClubRecord[]
  retiredFrom: Map<string, string>
}): { career: ClubRecordRowView[]; singleSeason: ClubRecordRowView[]; longestServing: ClubRecordRowView[] } {
  const { teamId, teamName } = args
  const lines: Line[] = []
  for (const p of args.players) {
    const simYears = new Set<number>()
    for (const s of p.stats) {
      if (s.league === 'ahl') continue
      const mine = s.teamId === teamId ||
        (s.teamId === 'FA' && p.retiredYear === s.season && args.retiredFrom.get(p.id as string) === teamId)
      if (!mine) continue
      simYears.add(s.season)
      lines.push({
        pid: p.id as string, name: p.name, pos: p.position, year: s.season, gp: s.gamesPlayed,
        g: s.ev.goals + s.pp.goals + s.pk.goals, a: s.ev.assists + s.pp.assists + s.pk.assists,
        w: s.wins ?? 0, so: s.shutouts, pim: s.penaltyMinutes,
      })
    }
    if (args.historyLabel !== null) {
      for (const h of p.careerHistory ?? []) {
        if (h.league !== args.historyLabel || h.club !== teamName || simYears.has(h.year)) continue
        lines.push({ pid: p.id as string, name: p.name, pos: p.position, year: h.year, gp: h.gamesPlayed, g: h.goals, a: h.assists, w: h.wins, so: h.shutouts, pim: h.penaltyMinutes })
      }
    }
  }
  // Career totals per player.
  const tot = new Map<string, { pid: string; name: string; pos: string; gp: number; g: number; a: number; w: number; so: number; seasons: number; first: number; last: number }>()
  for (const l of lines) {
    const t = tot.get(l.pid) ?? { pid: l.pid, name: l.name, pos: l.pos, gp: 0, g: 0, a: 0, w: 0, so: 0, seasons: 0, first: l.year, last: l.year }
    t.gp += l.gp; t.g += l.g; t.a += l.a; t.w += l.w; t.so += l.so
    if (l.gp > 0) t.seasons++
    t.first = Math.min(t.first, l.year); t.last = Math.max(t.last, l.year)
    tot.set(l.pid, t)
  }
  const all = [...tot.values()]
  const fmt = (n: number): string => n.toLocaleString('en-US')
  const importedOf = (type: string): ImportedClubRecord | undefined =>
    args.imported.find((r) => r.club === teamName && r.type === type && r.value > 0)

  const careerRow = (label: string, type: string, val: (t: (typeof all)[number]) => number, skaterOnly: boolean | 'G'): ClubRecordRowView | null => {
    const pool = all.filter((t) => skaterOnly === 'G' ? t.pos === 'G' : skaterOnly ? t.pos !== 'G' : true)
    const best = pool.sort((a, b) => val(b) - val(a) || (a.pid < b.pid ? -1 : 1))[0]
    const imp = importedOf(type)
    if (imp && (!best || imp.value > val(best))) {
      const live = all.find((t) => t.name === imp.player)
      return { label, value: fmt(imp.value), name: imp.player, ...(live ? { playerId: live.pid } : {}) }
    }
    if (!best || val(best) <= 0) return null
    return { label, value: fmt(val(best)), name: best.name, playerId: best.pid }
  }
  const career = [
    careerRow('Points', 'Most career points', (t) => t.g + t.a, true),
    careerRow('Goals', 'Most career goals', (t) => t.g, true),
    careerRow('Assists', 'Most career assists', (t) => t.a, true),
    careerRow('Games', 'Most career games', (t) => t.gp, false),
    careerRow('Wins', 'Most career wins', (t) => t.w, 'G'),
    careerRow('Shutouts', 'Most career shutouts', (t) => t.so, 'G'),
  ].filter((x): x is ClubRecordRowView => x !== null)

  const seasonRow = (label: string, type: string, val: (l: Line) => number, goalie: boolean): ClubRecordRowView | null => {
    const best = lines.filter((l) => (goalie ? l.pos === 'G' : l.pos !== 'G' || label === 'PIM'))
      .sort((a, b) => val(b) - val(a) || a.year - b.year)[0]
    const imp = importedOf(type)
    if (imp && (!best || imp.value > val(best))) {
      const live = all.find((t) => t.name === imp.player)
      return { label, value: fmt(imp.value), name: imp.player, year: imp.year, ...(live ? { playerId: live.pid } : {}) }
    }
    if (!best || val(best) <= 0) return null
    return { label, value: fmt(val(best)), name: best.name, playerId: best.pid, year: best.year }
  }
  const singleSeason = [
    seasonRow('Points', 'Most points in a season', (l) => l.g + l.a, false),
    seasonRow('Goals', 'Most goals in a season', (l) => l.g, false),
    seasonRow('Assists', 'Most assists in a season', (l) => l.a, false),
    seasonRow('Wins', 'Most wins in a season', (l) => l.w, true),
    seasonRow('Shutouts', 'Most shutouts in a season', (l) => l.so, true),
    seasonRow('PIM', 'Most PIM in a season', (l) => l.pim, false),
  ].filter((x): x is ClubRecordRowView => x !== null)

  const longestServing = all
    .filter((t) => t.gp > 0)
    .sort((a, b) => b.gp - a.gp || b.seasons - a.seasons || (a.pid < b.pid ? -1 : 1))
    .slice(0, 5)
    .map((t) => ({
      label: t.first === t.last ? `${t.first}` : `${t.first}–${t.last}`,
      value: `${fmt(t.gp)} GP`,
      name: t.name,
      playerId: t.pid,
    }))
  return { career, singleSeason, longestServing }
}

/* ─────────────────────────────── Club Vision ─────────────────────────────── */

export interface VisionInputs {
  year: number
  mandate: string
  targetRank: number
  currentRank: number
  teamsInLeague: number
  gamesPlayed: number
  totalGames: number
  inPlayoffSpot: boolean | null
  direction: 'compete' | 'retool' | 'rebuild'
  marketSize?: number
  /** Share of the club's skater games played by men 23 and under this season. */
  youthShare: number | null
  payroll: number
  budget: number
  salaryCap: number
  committedNextSeason: number
  fanMood: number
  fanInterest: number
  coreAge: number
  prospects: number
  homegrownOnRoster: number
  rosterSize: number
  /** Legends + icons at the club, and how many of them it drafted. */
  greats: number
  homegrownGreats: number
  cups: number
  lastCupYear: number | null
  currentGreats: number
  /** The agreed rebuild plan's last season and climb target (rebuildPlan.ts). */
  planEnd?: number
  climbTarget?: number
}

function ordinal(n: number): string {
  if (n % 100 >= 11 && n % 100 <= 13) return `${n}th`
  switch (n % 10) {
    case 1: return `${n}st`
    case 2: return `${n}nd`
    case 3: return `${n}rd`
    default: return `${n}th`
  }
}

const money = (n: number): string => `$${(n / 1_000_000).toFixed(1)}M`

/** What the club stands for — every trait is backed by a number from the sim. */
export function clubIdentity(v: VisionInputs): Array<{ key: string; label: string; detail: string }> {
  const out: Array<{ key: string; label: string; detail: string }> = []
  if (v.mandate === 'cupOrBust' || v.mandate === 'contend') {
    out.push({ key: 'winNow', label: 'Win now', detail: v.mandate === 'cupOrBust' ? 'Ownership measures this season in Cups.' : `The board expects a top-${v.targetRank} club.` })
  } else if (v.mandate === 'rebuild' || v.mandate === 'developYouth' || v.direction === 'rebuild') {
    out.push({ key: 'patient', label: 'Build through youth', detail: `${v.prospects} prospect${v.prospects === 1 ? '' : 's'} under 23 in the system; the board will not judge this year on the standings alone.` })
  }
  if (v.greats > 0 && v.homegrownGreats * 2 >= v.greats) {
    out.push({ key: 'homegrown', label: 'Raised its own', detail: `${v.homegrownGreats} of the club's ${v.greats} icons and legends were drafted here.` })
  } else if (v.homegrownOnRoster >= 6) {
    out.push({ key: 'homegrown', label: 'Raised its own', detail: `${v.homegrownOnRoster} of the ${v.rosterSize} men on the roster were drafted by the club.` })
  }
  if (v.mandate === 'cutCosts' || (v.marketSize !== undefined && v.marketSize <= 1)) {
    out.push({ key: 'prudent', label: 'Watches the books', detail: `Owner budget ${money(v.budget)}; payroll ${money(v.payroll)}.` })
  }
  if (v.cups >= 2) {
    out.push({ key: 'tradition', label: 'A winning tradition', detail: `${v.cups} Cups in the rafters${v.lastCupYear ? `, the last in ${v.lastCupYear}` : ''}.` })
  }
  if (v.fanInterest >= 75) {
    out.push({ key: 'fans', label: 'A hockey town', detail: `Fan interest at ${v.fanInterest} of 100.` })
  }
  return out
}

/** The board's objectives, judged and watched, with today's standing. */
export function visionObjectives(v: VisionInputs): VisionObjectiveView[] {
  const out: VisionObjectiveView[] = []
  const started = v.gamesPlayed > 0
  const n = v.teamsInLeague
  // 1. The finish — what the season review actually judges.
  {
    const gap = v.targetRank - v.currentRank
    const status: VisionObjectiveView['status'] = !started ? 'info'
      : gap >= 2 ? 'ahead' : gap >= 0 ? 'onTrack' : gap >= -3 ? 'behind' : 'atRisk'
    const judgedFinish = v.mandate !== 'rebuild' && v.mandate !== 'developYouth' && v.mandate !== 'cutCosts'
    out.push({
      key: 'finish',
      label: v.mandate === 'cupOrBust' ? 'Win the Cup' : v.mandate === 'competeRespectably' ? 'Compete respectably' : 'League finish',
      target: v.mandate === 'cupOrBust' ? 'Champions, nothing less' : v.mandate === 'competeRespectably' ? `Around ${ordinal(v.targetRank)}, within four places` : `${ordinal(v.targetRank)} or better`,
      current: started ? `${ordinal(v.currentRank)} today, ${v.gamesPlayed} of ${v.totalGames} played` : 'Season not started',
      ...(started ? { progress: Math.max(0, Math.min(1, (n - v.currentRank) / Math.max(1, n - v.targetRank))) } : {}),
      status,
      judged: judgedFinish,
      horizon: 'season',
    })
  }
  // 2. Playoffs.
  if (['cupOrBust', 'contend', 'makePlayoffs'].includes(v.mandate)) {
    out.push({
      key: 'playoffs',
      label: 'Make the playoffs',
      target: v.mandate === 'makePlayoffs' ? 'Qualify; an early exit is acceptable' : 'Qualify, then go deep',
      current: v.inPlayoffSpot === null ? 'Season not started' : v.inPlayoffSpot ? 'In a playoff spot today' : 'Outside the cut line today',
      status: v.inPlayoffSpot === null ? 'info' : v.inPlayoffSpot ? 'onTrack' : 'behind',
      judged: true,
      horizon: 'season',
    })
  }
  // 3. Youth.
  if (v.youthShare !== null) {
    const youthMandate = v.mandate === 'developYouth' || v.mandate === 'rebuild' || v.direction === 'rebuild'
    const bar = youthMandate ? 0.3 : 0.15
    const pct = Math.round(v.youthShare * 100)
    out.push({
      key: 'youth',
      label: 'Play the young players',
      target: `${Math.round(bar * 100)}% of skater games to men 23 and under`,
      current: `${pct}% this season`,
      progress: Math.max(0, Math.min(1, v.youthShare / bar)),
      status: v.youthShare >= bar ? 'onTrack' : v.youthShare >= bar * 0.6 ? 'behind' : 'atRisk',
      judged: false,
      horizon: youthMandate ? 'season' : 'longTerm',
    })
  }
  // 4. The books.
  {
    const over = v.payroll - v.budget
    out.push({
      key: 'budget',
      label: 'Stay inside the owner’s budget',
      target: `Payroll at or under ${money(v.budget)}`,
      current: `${money(v.payroll)} committed`,
      progress: v.payroll <= 0 ? 0 : Math.max(0, Math.min(1, v.budget / v.payroll)),
      status: over <= 0 ? 'onTrack' : over <= v.budget * 0.05 ? 'behind' : 'atRisk',
      judged: false,
      horizon: v.mandate === 'cutCosts' ? 'season' : 'longTerm',
    })
  }
  // 5. The building.
  out.push({
    key: 'fans',
    label: 'Keep the building behind the team',
    target: 'Fan mood steady or rising',
    current: `Mood ${v.fanMood} of 100`,
    progress: v.fanMood / 100,
    status: v.fanMood >= 58 ? 'onTrack' : v.fanMood >= 40 ? 'behind' : 'atRisk',
    judged: false,
    horizon: 'season',
  })
  // 6. The club's own: homegrown core and the men the fans love.
  out.push({
    key: 'homegrown',
    label: 'Build around players the club drafted',
    target: 'A third of the roster homegrown',
    current: `${v.homegrownOnRoster} of ${v.rosterSize} on the roster`,
    progress: v.rosterSize > 0 ? Math.min(1, v.homegrownOnRoster / Math.max(1, Math.round(v.rosterSize / 3))) : 0,
    status: v.homegrownOnRoster * 3 >= v.rosterSize ? 'onTrack' : v.homegrownOnRoster * 5 >= v.rosterSize ? 'behind' : 'atRisk',
    judged: false,
    horizon: 'longTerm',
  })
  return out
}

/** The 3-5 year plan: one step per horizon, built from the mandate, the
 *  declared direction and the organisation's real numbers. */
export function visionPlan(v: VisionInputs): Array<{ year: number; label: string; detail: string }> {
  const y = v.year
  const rebuilding = v.mandate === 'rebuild' || v.mandate === 'developYouth' || v.direction === 'rebuild'
  const winNow = v.mandate === 'cupOrBust' || v.mandate === 'contend'
  if (v.planEnd !== undefined && v.climbTarget !== undefined && v.planEnd < y) {
    // The plan ran out: this season is the climb, and nothing else.
    return [
      { year: y, label: 'The climb', detail: `${ordinal(v.climbTarget)} or better. The rebuild seasons agreed through ${v.planEnd} are spent.` },
      { year: y + 2, label: 'Back in the race', detail: `A club fighting for a playoff spot, built on the ${v.prospects} prospect${v.prospects === 1 ? '' : 's'} the rebuild produced.` },
      { year: y + 4, label: 'Contend with our own', detail: `A core the club drafted and developed, ready to win.` },
    ]
  }
  if (v.planEnd !== undefined && v.climbTarget !== undefined) {
    const end = Math.max(y, v.planEnd)
    return [
      { year: y, label: end > y ? 'Play the kids' : 'The last plan season', detail: `${v.prospects} prospect${v.prospects === 1 ? '' : 's'} under 23 in the organisation. The board watches the four marks of the plan.` },
      { year: end, label: 'The climb', detail: `${ordinal(v.climbTarget)} or better when the plan is up, ${end === y ? 'this season' : `in ${end}`}. Past that, the standings count.` },
      { year: end + 2, label: 'Contend with our own', detail: `A core the club drafted and developed, ready to win.` },
    ]
  }
  if (rebuilding) {
    return [
      { year: y, label: 'Play the kids', detail: `${v.prospects} prospect${v.prospects === 1 ? '' : 's'} under 23 in the organisation. The board wants them on the ice, not the standings.` },
      { year: y + 2, label: 'Back in the race', detail: `By then the board expects a club fighting for a playoff spot.` },
      { year: y + 4, label: 'Contend with our own', detail: `A core the club drafted and developed, ready to win.` },
    ]
  }
  if (winNow) {
    return [
      { year: y, label: v.mandate === 'cupOrBust' ? 'Win the Cup' : 'Contend', detail: `Core age ${v.coreAge.toFixed(1)}. The window is open now.` },
      { year: y + 2, label: 'Keep the window open', detail: `${money(v.committedNextSeason)} already committed to ${y + 1}. Re-sign the core, not around it.` },
      { year: y + 4, label: 'Hand over the keys', detail: `${v.prospects} prospect${v.prospects === 1 ? '' : 's'} under 23 have to be ready to take over from this core.` },
    ]
  }
  return [
    { year: y, label: v.mandate === 'cutCosts' ? 'Balance the books' : 'Make the playoffs', detail: v.mandate === 'cutCosts' ? `Payroll ${money(v.payroll)} against a ${money(v.budget)} budget.` : `A ${ordinal(v.targetRank)}-place finish is the bar.` },
    { year: y + 2, label: 'Climb', detail: `Core age ${v.coreAge.toFixed(1)}, ${v.prospects} prospect${v.prospects === 1 ? '' : 's'} coming. The board wants the club in the top half to stay.` },
    { year: y + 4, label: 'Contend', detail: `A club good enough to play into May.` },
  ]
}
