/**
 * THE PLAQUE: one Hall member's page. His numbers, his clubs, what he won and when, and one or two sentences on why
 * he is in. The reason is the biggest part of the committee's own score (hall.ts hallScore), not a guess at it.
 *
 * Pure. Numbers come from the career join (careerRecord.ts), so the plaque and his profile agree.
 */
import { renderTemplate, type ContentVariant } from './contentEngine'
import { pickStable, prosaicList } from './prose'
import { seasonLabel } from '@engine/shared/seasonLabel'
import type { CareerSeason, CareerTotals, ClubSpell } from './careerRecord'

export interface PlaqueFacts {
  id: string
  position: string
  /** Seasons in the top league, oldest first. */
  rows: CareerSeason[]
  totals: CareerTotals
  clubs: ClubSpell[]
  /** The league's own honours by their own names, with the year on the trophy. */
  honours: Array<{ award: string; year: number }>
  mvps: number
  cups: number
  cupYears: number[]
  recordsHeld: string[]
  yearsOnBallot?: number
  classYear: number
  /** Seasons inside his career that no book has: then nobody says how many he played. */
  gaps?: number[]
}

export interface PlaqueView {
  why: string
  numbers: Array<{ label: string; value: string }>
  clubs: Array<{ teamId?: string; club: string; years: string; line: string }>
  honours: string[]
  best?: string
}

const n = (x: number): string => x.toLocaleString('en-US')
const plural = (x: number, one: string): string => `${n(x)} ${one}${x === 1 ? '' : 's'}`

const WHY_POOL: ContentVariant[] = [
  { id: 'hall.why.points.a', conditions: { c: 'points' }, text: 'His {pts} points got him in. He put them up over {seasons} seasons, {goals} of them goals.' },
  { id: 'hall.why.points.b', conditions: { c: 'points' }, text: 'He is here for {pts} points in {gp} games.' },
  { id: 'hall.why.points.c', conditions: { c: 'points' }, text: 'The case was the scoring: {goals} goals and {pts} points in {gp} games.' },
  { id: 'hall.why.points.d', conditions: { c: 'points' }, text: 'He scored {goals} goals and finished with {pts} points.' },
  { id: 'hall.why.wins.a', conditions: { c: 'wins' }, text: 'His {wins} wins got him in, over {seasons} seasons and {gp} games.' },
  { id: 'hall.why.wins.b', conditions: { c: 'wins' }, text: 'He is here for {wins} wins in {gp} games.' },
  { id: 'hall.why.wins.c', conditions: { c: 'wins' }, text: 'The case was the win column: {wins} of them in {seasons} seasons.' },
  { id: 'hall.why.awards.a', conditions: { c: 'awards' }, text: 'The trophies made the case: {trophies}.' },
  { id: 'hall.why.awards.b', conditions: { c: 'awards' }, text: 'He is here for his best years. He won {trophies}.' },
  { id: 'hall.why.awards.c', conditions: { c: 'awards' }, text: 'At his best he was the best in the league, and he won {trophies}.' },
  { id: 'hall.why.cups.a', conditions: { c: 'cups' }, text: 'He won {cups}, and the committee counted every one along with his {gp} games.' },
  { id: 'hall.why.cups.c', conditions: { c: 'cups' }, text: 'He is here because his teams won: {cups} in {gp} games.' },
  { id: 'hall.why.cups.b', conditions: { c: 'cups' }, text: 'The winning made the case: {cups} in {seasons} seasons.' },
  { id: 'hall.why.games.a', text: 'He played {gp} games over {seasons} seasons.' },
  { id: 'hall.why.games.b', text: 'The committee gave him credit for a long career: {gp} games.' },
]

/** Which part of his record carried him. The weights are the committee's own (hall.ts). */
function reasonOf(f: PlaqueFacts): 'points' | 'wins' | 'awards' | 'cups' | 'games' {
  const t = f.totals
  const goalie = f.position === 'G'
  const body = goalie ? (t.wins / 450) * 55 : f.position === 'D' ? (t.points / 1000) * 58 : (t.points / 1400) * 60
  const awards = f.mvps * 12 + (f.honours.length - f.mvps) * 5
  if (awards >= 24 || (awards >= 12 && body < 45)) return 'awards'
  if (f.cups >= 4 && body < 45) return 'cups'
  return body >= 30 ? (goalie ? 'wins' : 'points') : f.cups >= 3 ? 'cups' : 'games'
}

/** "MVP (2027, 2029)", the most often won first. */
export function honourLines(honours: PlaqueFacts['honours']): string[] {
  const by = new Map<string, number[]>()
  for (const h of honours) by.set(h.award, [...(by.get(h.award) ?? []), h.year])
  return [...by.entries()].sort((a, b) => b[1].length - a[1].length || a[1][0]! - b[1][0]!)
    .map(([award, years]) => `${award} (${[...years].sort((a, b) => a - b).join(', ')})`)
}

export function buildPlaque(f: PlaqueFacts): PlaqueView | null {
  if (f.rows.length === 0) return null
  const t = f.totals
  const goalie = f.position === 'G'
  const c = reasonOf(f)
  const byAward = new Map<string, number>()
  for (const h of f.honours) byAward.set(h.award, (byAward.get(h.award) ?? 0) + 1)
  const trophies = prosaicList([...byAward.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([a, k]) => `the ${a}${k === 1 ? '' : k === 2 ? ' twice' : ` ${k} times`}`))
  const holed = (f.gaps ?? []).length > 0
  const v = pickStable(holed ? WHY_POOL.filter((x) => !x.text.includes('{seasons}')) : WHY_POOL, { c }, `hallwhy|${f.id}`)
  const parts = [v ? renderTemplate(v.text, {
    pts: n(t.points), goals: n(t.goals), gp: n(t.gamesPlayed), wins: n(t.wins), seasons: String(t.seasons), trophies, cups: plural(f.cups, 'Cup'),
  }) : '']
  if (f.cups > 0 && c !== 'cups') parts.push(f.cups === 1 ? 'He also won the Cup.' : `He also won ${f.cups} Cups.`)
  if (f.recordsHeld.length > 0) parts.push(`He holds ${prosaicList(f.recordsHeld)}.`)
  if (f.yearsOnBallot !== undefined) {
    parts.push(f.yearsOnBallot === 0 ? 'The committee took him in his first year of eligibility.' : `He waited ${plural(f.yearsOnBallot, 'year')} on the ballot.`)
  }
  const score = (r: CareerSeason): number => (goalie ? r.wins * 100 + r.shutouts : r.points * 100 + r.goals)
  const best = f.rows.reduce((a, b) => (score(b) > score(a) ? b : a))
  return {
    why: parts.filter(Boolean).join(' '),
    numbers: [
      { label: 'Seasons', value: String(t.seasons) }, { label: 'GP', value: n(t.gamesPlayed) },
      ...(goalie
        ? [{ label: 'W', value: n(t.wins) }, { label: 'SO', value: n(t.shutouts) }, ...(t.shotsAgainst > 0 ? [{ label: 'SV%', value: (t.saves / t.shotsAgainst).toFixed(3).replace(/^0/, '') }] : [])]
        : [{ label: 'G', value: n(t.goals) }, { label: 'A', value: n(t.assists) }, { label: 'P', value: n(t.points) }]),
      ...(f.cups > 0 ? [{ label: f.cups === 1 ? 'Cup' : 'Cups', value: String(f.cups) }] : []),
    ],
    clubs: f.clubs.map((s) => ({
      ...(s.teamId ? { teamId: s.teamId } : {}), club: s.club, years: `${s.from}–${s.to + 1}`,
      line: goalie ? `${plural(s.gamesPlayed, 'game')}, ${plural(s.wins, 'win')}` : `${plural(s.gamesPlayed, 'game')}, ${plural(s.points, 'point')}`,
    })),
    honours: [...(f.cups > 0 ? [`Cup (${[...f.cupYears.map(String), ...(f.cups > f.cupYears.length ? [`${f.cups - f.cupYears.length} before the save`] : [])].join(', ')})`] : []), ...honourLines(f.honours)],
    best: goalie ? `${seasonLabel(best.year)}: ${plural(best.wins, 'win')} in ${plural(best.gamesPlayed, 'game')}${best.club ? `, ${best.club}` : ''}`
      : `${seasonLabel(best.year)}: ${plural(best.goals, 'goal')}, ${plural(best.points, 'point')} in ${plural(best.gamesPlayed, 'game')}${best.club ? `, ${best.club}` : ''}`,
  }
}

/**
 * A man from before the save, whom the game holds no seasons of: what the clubs' record books said about him on the day
 * the save began. Null when they do not name him; then his line in the list is all there is.
 */
export function buildBookPlaque(rows: ReadonlyArray<{ club: string; type: string; year: number; value: number; player: string }>): PlaqueView | null {
  if (rows.length === 0) return null
  const label: Record<string, string> = { 'career points': 'P', 'career goals': 'G', 'career assists': 'A', 'career games': 'GP', 'career wins': 'W', 'career shutouts': 'SO', 'career PIM': 'PIM' }
  const word = (type: string): string => type.replace(/^Most /, '').replace(/^career /, '').replace(/ in a season$/, '').replace(/^PIM$/, 'penalty minutes')
  const career = rows.filter((r) => /^Most career /.test(r.type))
  const season = rows.filter((r) => / in a season$/.test(r.type))
  const clubs = [...new Set(rows.map((r) => r.club))]
  const why = clubs.map((club, i) => {
    const mine = career.filter((r) => r.club === club)
    const best = season.filter((r) => r.club === club)
    const what = mine.length > 0 ? `the ${club} career ${mine.length === 1 ? 'record' : 'records'} for ${prosaicList(mine.map((r) => `${word(r.type)} (${n(r.value)})`))}`
      : `the ${club} season ${best.length === 1 ? 'record' : 'records'} for ${prosaicList(best.map((r) => `${word(r.type)} (${n(r.value)})`))}`
    return i === 0 ? `When this save began he held ${what}.` : `He also held ${what}.`
  }).join(' ')
  const one = clubs.length === 1 || new Set(career.map((r) => r.club)).size === 1
  const order = ['GP', 'G', 'A', 'P', 'W', 'SO', 'PIM']
  return {
    why,
    numbers: one ? career.map((r) => ({ label: label[r.type.replace(/^Most /, '')] ?? word(r.type), value: n(r.value) })).sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label)) : [],
    clubs: [],
    honours: season.map((r) => `${r.club}: ${n(r.value)} ${word(r.type)}${r.year > 1900 ? ` in ${seasonLabel(r.year)}` : ''}, a club record`),
  }
}

export const HALL_PLAQUE_POOLS = { why: WHY_POOL }
