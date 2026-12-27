/**
 * The models behind the numbers stories (docs/STORIES-IN-NUMBERS-DESIGN.md). Pure functions over what the save
 * keeps. Each is built in versions: the first is the obvious measure, and every later one fixes a flaw in the
 * one before. How well each repeats or predicts inside the sim is measured by numbersEval.harness.test.ts and
 * written down in the design document; a model that turned out to be noise is not here.
 */
import type { NClub, NMan, NRow, NTrade, NumbersFacts, NVersion } from './types'
import { pointsPerGame } from '@engine/league/customRules'

const sum = <T>(xs: readonly T[], f: (x: T) => number): number => xs.reduce((s, x) => s + f(x), 0)
export const round = (n: number, d = 0): number => Math.round(n * 10 ** d) / 10 ** d

/* ────────────────────────── the league's yardsticks ────────────────────────── */

export interface Yardstick {
  /** Goals scored per expected goal, by position group: what makes "expected" add up to what was scored. */
  finish: { F: number; D: number }
  /** The same for goals against. */
  against: number
  /** Goals per shot, by group: stands in for expected goals in seasons from before they were kept. */
  perShot: { F: number; D: number }
  save: number
}

export function yardstick(f: Pick<NumbersFacts, 'men'>): Yardstick {
  const rate = (pos: 'F' | 'D', over: (m: NMan) => number, or: number): number => {
    const xs = f.men.filter((m) => m.pos === pos)
    const n = sum(xs, over)
    return n > 0 ? sum(xs, (m) => m.g) / n : or
  }
  const goalies = f.men.filter((m) => m.pos === 'G')
  const xga = sum(goalies, (m) => m.xga)
  const sa = sum(goalies, (m) => m.sa)
  return {
    finish: { F: rate('F', (m) => m.xg, 1), D: rate('D', (m) => m.xg, 1) },
    perShot: { F: rate('F', (m) => m.shots, 0.1), D: rate('D', (m) => m.shots, 0.06) },
    against: xga > 0 ? sum(goalies, (m) => m.ga) / xga : 1,
    save: sa > 0 ? 1 - sum(goalies, (m) => m.ga) / sa : 0.9,
  }
}

/** Expected goals' worth of league-average finishing mixed into a man's own record before it is believed. */
export const FINISH_PRIOR = 45

/** How well he has finished in earlier seasons against his position (1 = like everybody else), pulled to 1 when the record is thin. */
export function ownFinish(m: NMan, y: Yardstick): number {
  if (m.pos === 'G') return 1
  let g = 0; let x = 0
  for (const s of m.past) {
    if (s.xg === undefined && s.shots <= 0) continue // an imported line has no shots: it says nothing about finishing
    g += s.g
    x += s.xg !== undefined ? s.xg * y.finish[m.pos] : s.shots * y.perShot[m.pos]
  }
  return (g + FINISH_PRIOR) / (x + FINISH_PRIOR)
}

/** What his chances were worth to HIM: his position's finish and his own record allowed for. */
export const expectedGoals = (m: NMan, y: Yardstick): number => (m.pos === 'G' ? 0 : m.xg * y.finish[m.pos] * ownFinish(m, y))

/* ────────────────────────── 1. finishing luck ────────────────────────── */

export interface FinishRead { man: NMan; expected: number; plain: number; gap: number; z: number }

/** Skaters with enough chances to say anything, with goals set against what the chances were worth. */
export function finishing(f: Pick<NumbersFacts, 'men'>, minExpected = 6): FinishRead[] {
  const y = yardstick(f)
  const skaters = f.men.filter((m) => m.pos !== 'G')
  const x = sum(skaters, (m) => m.xg)
  const all = x > 0 ? sum(skaters, (m) => m.g) / x : 1
  return skaters.map((man) => {
    const expected = expectedGoals(man, y)
    return { man, expected, plain: man.xg * all, gap: man.g - expected, z: expected > 0 ? (man.g - expected) / Math.sqrt(expected) : 0 }
  }).filter((r) => r.expected >= minExpected)
}

const manRow = (m: NMan, value: number, text: string, sub?: string): NRow => ({ id: m.id, name: m.name, teamId: m.teamId, value, text, ...(sub ? { sub } : {}) })
const signed = (n: number, d = 1): string => `${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n).toFixed(d)}`
export const signedText = signed

/** `loose` is everybody with a couple of dozen shots, which is who a plain percentage lets in. */
export function finishVersions(reads: FinishRead[], loose: FinishRead[], cold: boolean, top = 5): NVersion[] {
  const way = cold ? 1 : -1
  const best = (key: (r: FinishRead) => number, from = reads): FinishRead[] => [...from].sort((a, b) => way * (key(a) - key(b)) || a.man.id.localeCompare(b.man.id)).slice(0, top)
  const second = best((r) => r.man.g - r.plain)
  const ds = second.filter((r) => r.man.pos === 'D').length
  return [
    {
      name: 'Shooting percentage',
      flaw: 'Forty shots and two hundred count the same, and a shot from the wall counts like one from the slot.',
      rows: best((r) => r.man.g / Math.max(1, r.man.shots), loose).map((r) => manRow(r.man, (r.man.g / Math.max(1, r.man.shots)) * 100, `${((r.man.g / Math.max(1, r.man.shots)) * 100).toFixed(1)}%`, `${r.man.g} on ${r.man.shots} shots`)),
    },
    {
      name: 'Goals against expected goals',
      flaw: cold && ds >= 2 ? `${['', '', 'Two', 'Three', 'Four', 'All'][ds] ?? 'Some'} of these are defensemen, who never finish like forwards.` : cold ? 'Some men have never finished well, and this counts it as bad luck every year.' : 'It gives a born scorer no credit for being one.',
      rows: second.map((r) => manRow(r.man, r.man.g - r.plain, signed(r.man.g - r.plain), `${r.man.g} scored, ${r.plain.toFixed(1)} expected`)),
    },
    {
      name: 'Allowing for his position and his own record',
      rows: best((r) => r.gap).map((r) => manRow(r.man, r.gap, signed(r.gap), `${r.man.g} scored, ${r.expected.toFixed(1)} expected of him`)),
    },
  ]
}

/* ────────────────────────── 2. goalies ────────────────────────── */

export interface GoalieRead { man: NMan; expected: number; saved: number; z: number; sv: number }

export function goaltending(f: Pick<NumbersFacts, 'men'>, minShots = 350): GoalieRead[] {
  const y = yardstick(f)
  return f.men.filter((m) => m.pos === 'G' && m.sa >= minShots && m.xga > 0).map((man) => {
    const expected = man.xga * y.against
    return { man, expected, saved: expected - man.ga, z: (expected - man.ga) / Math.sqrt(expected), sv: 1 - man.ga / man.sa }
  })
}

const svText = (v: number): string => v.toFixed(3).replace(/^0/, '')
export const saveText = svText

export function goalieVersions(reads: GoalieRead[], best: boolean, top = 5): NVersion[] {
  const way = best ? -1 : 1
  const rank = (key: (r: GoalieRead) => number): GoalieRead[] => [...reads].sort((a, b) => way * (key(a) - key(b)) || a.man.id.localeCompare(b.man.id)).slice(0, top)
  return [
    { name: 'Wins', flaw: 'A win belongs to the club. A good team wins with an ordinary goalie.', rows: rank((r) => r.man.wins / Math.max(1, r.man.gp)).map((r) => manRow(r.man, (r.man.wins / Math.max(1, r.man.gp)) * 100, `${r.man.wins} in ${r.man.gp}`)) },
    { name: 'Save percentage', flaw: 'It treats every shot alike, and twenty good nights the same as fifty.', rows: rank((r) => r.sv).map((r) => manRow(r.man, r.sv, svText(r.sv), `${r.man.sa} shots`)) },
    { name: 'Goals kept out against expected', rows: rank((r) => r.saved).map((r) => manRow(r.man, r.saved, signed(r.saved), `${r.man.ga} allowed, ${r.expected.toFixed(1)} expected`)) },
  ]
}

/* ────────────────────────── 3. clubs: the table and the play ────────────────────────── */

export interface ClubRead { club: NClub; ptsPct: number; share: number; xShare: number; play: number; fair: number; gapPts: number; tableRank: number; playRank: number }

export function lineFit(xs: Array<[number, number]>): [a: number, b: number] {
  const n = xs.length || 1
  const mx = sum(xs, (p) => p[0]) / n; const my = sum(xs, (p) => p[1]) / n
  const v = sum(xs, (p) => (p[0] - mx) ** 2)
  const b = v > 0 ? sum(xs, (p) => (p[0] - mx) * (p[1] - my)) / v : 0
  return [my - b * mx, b]
}

export function clubReads(f: Pick<NumbersFacts, 'clubs'>, minGames = 15): ClubRead[] {
  const cs = f.clubs.filter((c) => c.gp >= minGames && c.xgf + c.xga > 0)
  if (cs.length < 8) return []
  const base = cs.map((club) => ({ club, ptsPct: club.pts / (pointsPerGame() * club.gp), share: club.gf / Math.max(1, club.gf + club.ga), xShare: club.xgf / (club.xgf + club.xga) }))
    // Half goals, half chances: inside the sim that mix sees the next half season better than either alone.
    .map((r) => ({ ...r, play: (r.share + r.xShare) / 2 }))
  const [a, b] = lineFit(base.map((r) => [r.play, r.ptsPct]))
  const rankBy = (key: (r: (typeof base)[number]) => number): Map<string, number> => new Map([...base].sort((p, q) => key(q) - key(p) || p.club.id.localeCompare(q.club.id)).map((r, i) => [r.club.id, i + 1]))
  const table = rankBy((r) => r.ptsPct); const play = rankBy((r) => r.play)
  return base.map((r) => {
    const fair = a + b * r.play
    return { ...r, fair, gapPts: (r.ptsPct - fair) * pointsPerGame() * r.club.gp, tableRank: table.get(r.club.id)!, playRank: play.get(r.club.id)! }
  })
}

export function clubVersions(reads: ClubRead[], top = 5): NVersion[] {
  const best = (key: (r: ClubRead) => number): ClubRead[] => [...reads].sort((p, q) => key(q) - key(p) || p.club.id.localeCompare(q.club.id)).slice(0, top)
  const row = (r: ClubRead, v: number): NRow => ({ id: r.club.id, name: r.club.name, teamId: r.club.id, value: v * 100, text: `${(v * 100).toFixed(1)}%` })
  return [
    { name: 'Points percentage', flaw: 'Overtime bounces and one-goal games decide a lot of points, and they even out.', rows: best((r) => r.ptsPct).map((r) => row(r, r.ptsPct)) },
    { name: 'Share of the goals', flaw: 'A hot goalie or a cold month of shooting moves it as much as good play does.', rows: best((r) => r.share).map((r) => row(r, r.share)) },
    { name: 'Half goals, half expected goals', rows: best((r) => r.play).map((r) => row(r, r.play)) },
  ]
}

/* ────────────────────────── 4. is it sustainable ────────────────────────── */

export interface PaceRead { man: NMan; pace: number; land: { low: number; mid: number; high: number }; usual: number | null; rate: number }

/** Games of his own earlier scoring mixed into this season's chances. */
export const PACE_PRIOR_GAMES = 20

/** Where a goal scorer finishes: the goals he has, plus what his chances and his record say about the games left. */
export function pace(f: Pick<NumbersFacts, 'men' | 'games' | 'clubs'>, m: NMan, y = yardstick(f)): PaceRead {
  const club = f.clubs.find((c) => c.id === m.teamId)
  const left = Math.max(0, f.games - (club?.gp ?? m.gp))
  const now = expectedGoals(m, y) / Math.max(1, m.gp)
  const past = m.past.slice(-3)
  const pastGp = sum(past, (s) => s.gp)
  const usual = pastGp >= 60 ? sum(past, (s) => s.g) / pastGp : null
  const w = usual === null ? 0 : PACE_PRIOR_GAMES / (PACE_PRIOR_GAMES + m.gp)
  const rate = now * (1 - w) + (usual ?? 0) * w
  // He misses some games too: the share he has dressed for so far, never better than 95 in 100.
  const plays = left * Math.min(0.95, m.gp / Math.max(m.gp, club?.gp ?? m.gp))
  const more = rate * plays
  // Eighty in a hundred: chance in the goals themselves, and in how good our guess at his rate is.
  const spread = 1.28 * Math.sqrt(more + (more * 0.22) ** 2)
  return {
    man: m, rate, usual: usual === null ? null : usual * f.games, pace: (m.g / Math.max(1, m.gp)) * plays + m.g,
    land: { low: Math.round(m.g + Math.max(0, more - spread)), mid: Math.round(m.g + more), high: Math.round(m.g + more + spread) },
  }
}

/* ────────────────────────── 5. who won the trade ────────────────────────── */

export interface TradeRead { trade: NTrade; winner: 0 | 1 | null; margin: number; total: number }

/** A side wins on a real margin: twenty-five and a third more again. Anything closer is a hockey trade. */
export function tradeRead(t: NTrade): TradeRead {
  const [a, b] = [t.sides[0].value, t.sides[1].value]
  const hi = Math.max(a, b); const lo = Math.min(a, b)
  const won = hi - lo >= 25 && hi >= lo * 1.33
  return { trade: t, winner: won ? (a > b ? 0 : 1) : null, margin: hi - lo, total: a + b }
}

/* ────────────────────────── 6. what the money buys ────────────────────────── */

export interface MoneyRead { man: NMan; per: number; fair: number; gap: number }
export interface MoneyLine { pos: 'F' | 'D'; line: [number, number]; reads: MoneyRead[]; /** The most anybody at the position scores. A price whose line runs past this has no going rate to miss. */ best: number }

/** Points a full season against what the same cap hit buys the rest of the league at that position. Entry-level deals are left out: a rule sets their price. */
export function money(f: Pick<NumbersFacts, 'men' | 'games'>, pos: 'F' | 'D', minGames = 25): MoneyLine {
  const men = f.men.filter((m) => m.pos === pos && m.gp >= minGames && !m.entry && m.salary > 0)
  const per = (m: NMan): number => ((m.g + m.a) / m.gp) * f.games
  const line = lineFit(men.map((m) => [m.salary / 1e6, per(m)]))
  return { pos, line, best: Math.max(0, ...men.map(per)), reads: men.map((man) => { const fair = line[0] + line[1] * (man.salary / 1e6); return { man, per: per(man), fair, gap: per(man) - fair } }) }
}
