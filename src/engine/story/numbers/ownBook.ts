/**
 * What our own analyst finds in our own box scores: which period leaks, who scores with whom, tired nights, penalties
 * and lost leads. Pure: games in, candidates out, and every one is measured against what is ordinary in this league.
 */
import { round } from './models'
import type { Candidate } from './finder'
import type { NumbersChart, NRow } from './types'

export interface OwnGoal { us: boolean; period: number; strength: 'ev' | 'pp' | 'sh' | 'en'; scorer: string; assists: string[] }
/** One of our games. Days are season days; `opp` is the other club's short name. */
export interface OwnGame { id: string; day: number; opp: string; gf: number; ga: number; goals: OwnGoal[]; minors: string[]; theirMinors: number }
export interface OwnBook {
  games: OwnGame[]
  /** Our men by name, with the even-strength line or pair each is on now (none = scratched or hurt). */
  men: Map<string, { id: string; unit?: string }>
}

/** Under this many games on file he says nothing. */
export const BOOK_FROM = 14
/** How goals (empty nets left out) fall over three periods in this league, and how often a lead after two is won, by one, two, three or more. */
const PERIOD_SHARE = [0.32, 0.326, 0.354] as const
const LEAD_HELD = [0.76, 0.91, 0.97] as const
/** Goals either way in one game, one standard deviation. */
const GAME_SD = 2.5

const PERIODS = ['first', 'second', 'third'] as const
const last = (n: string): string => { const w = n.trim().split(/\s+/); return w.length > 1 ? w.slice(1).join(' ') : n }
const score = (z: number): number => Math.max(0, Math.min(100, Math.round(28 * z)))
const bars = (rows: NRow[], name: string, lit: string[]): NumbersChart => ({ kind: 'countdown', versions: [{ name, rows: rows.slice(0, 5) }], unit: '', lit })
const one = (n: number): string => round(n, 1).toFixed(1)

export function bookFindings(b: OwnBook, teamId: string): Candidate[] {
  const out: Candidate[] = []
  const G = [...b.games].sort((x, y) => x.day - y.day || x.id.localeCompare(y.id))
  if (G.length < BOOK_FROM) return out
  const add = (c: Omit<Candidate, 'teamIds' | 'top' | 'ownTop'>): void => { out.push({ ...c, teamIds: [teamId], top: true, ownTop: true }) }
  const gp = String(G.length)

  // 1. When goals go in.
  for (const us of [false, true]) {
    const at = [0, 0, 0]
    for (const g of G) for (const x of g.goals) if (x.us === us && x.strength !== 'en' && x.period <= 3) at[x.period - 1]!++
    const all = at[0]! + at[1]! + at[2]!
    if (all < 30) continue
    const z = at.map((k, i) => (k - all * PERIOD_SHARE[i]!) / Math.sqrt(all * PERIOD_SHARE[i]! * (1 - PERIOD_SHARE[i]!)))
    const p = z.indexOf(Math.max(...z))
    if (z[p]! < 1.3) continue
    const fair = all * PERIOD_SHARE[p]!
    add({
      shape: 'periods', tone: us ? 'burst' : 'leak', subject: `periods:${us ? 'for' : 'against'}`, playerIds: [], surprise: score(z[p]!),
      big: { value: String(at[p]), label: `goals ${us ? 'for' : 'against'} in the ${PERIODS[p]}` },
      slots: { period: PERIODS[p]!, n: String(at[p]), all: String(all), fair: String(Math.round(fair)), extra: String(Math.max(1, Math.round(at[p]! - fair))), gp },
      chart: () => ({
        kind: 'gap', expected: 'The usual split', actual: us ? 'Goals for' : 'Goals against', lit: [`${p}`],
        rows: at.map((k, i) => ({ id: `${i}`, name: `${PERIODS[i]![0]!.toUpperCase()}${PERIODS[i]!.slice(1)} period`, teamId, expected: round(all * PERIOD_SHARE[i]!, 1), actual: k })), plain: true,
      }),
    })
  }

  // 2. Who scores with whom, and whether they still play together.
  const duo = new Map<string, { a: string; b: string; n: number; ev: number }>()
  let ours = 0
  for (const g of G) for (const x of g.goals) {
    if (!x.us) continue
    ours++
    for (const m of x.assists) {
      const [a, c] = [x.scorer, m].sort() as [string, string]
      const d = duo.get(`${a}|${c}`) ?? { a, b: c, n: 0, ev: 0 }
      d.n++
      if (x.strength === 'ev') d.ev++
      duo.set(`${a}|${c}`, d)
    }
  }
  const duos = [...duo.values()].filter((d) => b.men.has(d.a) && b.men.has(d.b)).sort((x, y) => y.n - x.n || y.ev - x.ev || `${x.a}${x.b}`.localeCompare(`${y.a}${y.b}`))
  const unit = (n: string): string | undefined => b.men.get(n)!.unit
  const apart = [...duos].sort((x, y) => y.ev - x.ev || x.a.localeCompare(y.a)).find((d) => d.ev >= 6 && unit(d.a) && unit(d.b) && unit(d.a) !== unit(d.b) && unit(d.a)![0] === unit(d.b)![0])
  const chartOf = (lit: (typeof duos)[number]): (() => NumbersChart) => () => {
    const show = [...new Set([lit, ...duos])].slice(0, 5).sort((x, y) => y.n - x.n)
    return { ...bars(show.map((d) => ({ id: `${d.a}|${d.b}`, name: `${last(d.a)} and ${last(d.b)}`, teamId, value: d.n, text: String(d.n), sub: d.n === d.ev ? 'all at evens' : `${d.ev} at evens` })), 'Goals one scored and the other set up', [`${lit.a}|${lit.b}`]), plain: true } as NumbersChart
  }
  const best = duos[0]
  if (apart) {
    add({
      shape: 'duo', tone: 'apart', subject: `duo:${b.men.get(apart.a)!.id}`, playerIds: [b.men.get(apart.a)!.id, b.men.get(apart.b)!.id], surprise: Math.min(85, 10 + 6 * apart.ev),
      big: { value: String(apart.ev), label: 'goals together at even strength' },
      slots: { a: last(apart.a), b: last(apart.b), n: String(apart.ev), gp }, chart: chartOf(apart),
    })
  } else if (best && best.n >= 7) {
    add({
      shape: 'duo', tone: 'pair', subject: `duo:${b.men.get(best.a)!.id}`, playerIds: [b.men.get(best.a)!.id, b.men.get(best.b)!.id], surprise: Math.min(70, 18 + 3 * best.n),
      big: { value: String(best.n), label: 'goals made by the two of them' },
      slots: { a: last(best.a), b: last(best.b), n: String(best.n), ours: String(ours), ev: String(best.ev), gp }, chart: chartOf(best),
    })
  }

  // 3. The second night of two.
  const tired = G.filter((g, i) => i > 0 && g.day - G[i - 1]!.day === 1), rest = G.filter((g) => !tired.includes(g))
  if (tired.length >= 5) {
    const mean = (l: OwnGame[], f: (g: OwnGame) => number): number => l.reduce((s, g) => s + f(g), 0) / l.length
    const [t, r] = [mean(tired, (g) => g.gf - g.ga), mean(rest, (g) => g.gf - g.ga)]
    const z = (r - t) / (GAME_SD * Math.sqrt(1 / tired.length + 1 / rest.length))
    const [ta, ra] = [mean(tired, (g) => g.ga), mean(rest, (g) => g.ga)]
    if (z >= 1.2 && ta - ra >= 0.4) {
      const w = tired.filter((g) => g.gf > g.ga).length
      add({
        shape: 'tired', tone: 'legs', subject: 'tired:us', playerIds: [], surprise: score(z), big: { value: one(ta), label: 'goals against on the second night' },
        slots: { ta: one(ta), ra: one(ra), n: String(tired.length), w: String(w), l: String(tired.length - w) },
        chart: () => ({ ...bars([{ id: 't', name: 'Second night', teamId, value: ta, text: one(ta), sub: `${tired.length} games` }, { id: 'r', name: 'Rested', teamId, value: ra, text: one(ra), sub: `${rest.length} games` }], 'Goals against a game', ['t']), plain: true } as NumbersChart),
      })
    }
  }

  // 4. The penalty box.
  const by = new Map<string, number>()
  for (const g of G) for (const m of g.minors) by.set(m, (by.get(m) ?? 0) + 1)
  const taken = G.reduce((s, g) => s + g.minors.length, 0), drawn = G.reduce((s, g) => s + g.theirMinors, 0)
  const men = [...by].filter(([n]) => b.men.has(n)).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))
  const z4 = (taken - drawn) / Math.sqrt(taken + drawn || 1)
  if (Math.abs(z4) >= 1.6 && men.length >= 3 && men[0]![1] >= 4) {
    const box = z4 > 0
    out.push({
      teamIds: [teamId], top: true, ownTop: men[1]![1] < men[0]![1], // level at the top: nobody "has the most"
      shape: 'box', tone: box ? 'taken' : 'drawn', subject: 'box:us', playerIds: [b.men.get(men[0]![0])!.id], surprise: score(Math.abs(z4)) * (box ? 1 : 0.8),
      big: { value: String(Math.abs(taken - drawn)), label: box ? 'more penalties than we draw' : 'fewer penalties than we draw' },
      slots: { taken: String(taken), drawn: String(drawn), gap: String(Math.abs(taken - drawn)), man: men[0]![0], last: last(men[0]![0]), k: String(men[0]![1]), gp },
      chart: () => bars(men.map(([n, k]) => ({ id: b.men.get(n)!.id, name: n, teamId, value: k, text: String(k) })), 'Penalties taken', [b.men.get(men[0]![0])!.id]),
    })
  }

  // 5. Leads after two periods.
  const lead = G.map((g) => ({ g, by: g.goals.filter((x) => x.period < 3).reduce((s, x) => s + (x.us ? 1 : -1), 0) })).filter((x) => x.by > 0)
  if (lead.length >= 8) {
    const fair = lead.reduce((s, x) => s + LEAD_HELD[Math.min(3, x.by) - 1]!, 0)
    const v = lead.reduce((s, x) => { const p = LEAD_HELD[Math.min(3, x.by) - 1]!; return s + p * (1 - p) }, 0)
    const won = lead.filter((x) => x.g.gf > x.g.ga).length
    const z = (won - fair) / Math.sqrt(v)
    const lost = lead.filter((x) => x.g.gf < x.g.ga)
    if (z <= -1.2 && lost.length >= 3) {
      add({
        shape: 'leads', tone: 'blown', subject: 'leads:us', playerIds: [], surprise: score(-z), big: { value: String(lost.length), label: 'leads after two, lost' },
        slots: { n: String(lead.length), won: String(won), lost: String(lost.length), fair: String(Math.round(lead.length - fair)) },
        chart: () => ({ ...bars(lost.slice(-5).reverse().map((x) => ({ id: x.g.id, name: x.g.opp, teamId, value: x.by, text: `led by ${x.by}`, sub: `lost ${x.g.ga}-${x.g.gf}` })), 'Leads that got away', []), plain: true } as NumbersChart),
      })
    } else if (z >= 1.2 && lead.length >= 12) {
      add({
        shape: 'leads', tone: 'held', subject: 'leads:us', playerIds: [], surprise: score(z) * 0.8, big: { value: `${won} of ${lead.length}`, label: 'leads after two, won' },
        slots: { n: String(lead.length), won: String(won), lost: String(lead.length - won), fair: String(Math.round(lead.length - fair)) },
        chart: () => ({ ...bars([{ id: 'w', name: 'Won', teamId, value: won, text: String(won) }, { id: 'l', name: 'Lost', teamId, value: lead.length - won, text: String(lead.length - won) }], 'Games we led after two', ['w']), plain: true } as NumbersChart),
      })
    }
  }
  return out.map((c) => ({ ...c, surprise: Math.round(c.surprise) })).sort((x, y) => y.surprise - x.surprise || x.subject.localeCompare(y.subject))
}
