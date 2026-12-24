/**
 * WHAT A CLUB NEEDS — one model, read by everything that deals.
 *
 * Owner (2026-12-07): "when you're trying to make a trade the other teams needs
 * should be visible". A need that is only shown is a decoration; a need that is
 * only used is a secret. This module is both halves:
 *
 *  - `clubNeeds` reads a club's depth chart (centres, wingers, defencemen by
 *    shot side, goalies; who is hurt), its stance, its GM's philosophy and its
 *    cap room, and names what it is short of, most pressing first: "a top-six
 *    centre", "a right-shot second-pair defenceman", "a backup goalie", "draft
 *    picks", "cap room". Every club has at least one line.
 *  - `needMetBy` says whether a given man answers one of them, and
 *    `needFitMultiplier` is what the club lens (`positionalFitMultiplier` in
 *    trades.ts) pays for that. So the trade evaluation, the asks a GM texts
 *    back, the AI market (aiMarket.ts) and the trade builder's "Needs" all read
 *    the same list, and a package that fills a stated need is worth more to
 *    that club than the same value in something it has plenty of.
 *
 * HOW A SOFT SPOT IS FOUND. A lineup has a shape: the second-line centre sits a
 * few points under the first, the third pair under the second. Each slot is
 * compared with where it should sit given the club's OWN level (the median of
 * its slots, shape removed), so the read works in any league on any rating
 * scale and needs no league table: a contender's need is the slot furthest
 * below the rest of a good lineup, a bad club's the slot furthest below a bad
 * one. A missing body is a hole. An injured regular is left out of the chart,
 * which is how an injury raises a need.
 *
 * Pure. No randomness, no state.
 */
import type { Player, PlayerId, Team } from '@domain'
import { ratedOverall, ratedPotential } from '@engine/ratings/composites'
import { clubGamesInDays } from './seasonLength'

export type NeedSpot = 'C' | 'W' | 'D' | 'LD' | 'RD' | 'G'
export type NeedTier = 'top' | 'middle' | 'depth'
export type NeedKind = 'player' | 'picks' | 'prospects' | 'capRoom'
export type NeedPosture = 'contend' | 'retool' | 'rebuild'
export type NeedPhilosophy = 'WinNow' | 'FavorYoung' | 'RebuildProspects' | 'RebuildDraft' | 'Balanced'

export interface ClubNeed {
  kind: NeedKind
  /** Stable id: "C:top", "RD:middle", "G:depth", "picks", "prospects", "capRoom". */
  key: string
  spot?: NeedSpot
  tier?: NeedTier
  /** The rated overall a man must reach to be the answer (he beats the man in the spot now). */
  bar?: number
  /** Only a man this age or younger answers it (a rebuilder shopping for the next core). */
  maxAge?: number
  /** 0..1. Above 0.66 is pressing, above 0.33 real, under that a preference. */
  urgency: number
  /** "a top-six centre", "draft picks". With its article, ready for a sentence. */
  label: string
  /** The fact behind it, in plain words. Never a rating. */
  why: string
}

export interface ClubNeedsRead {
  /** Most pressing first. Never empty. */
  needs: ClubNeed[]
  /** Position groups where the club carries more NHL bodies than it dresses. */
  spare: Array<'F' | 'D' | 'G'>
}

export interface ClubNeedsContext {
  posture: NeedPosture
  philosophy?: NeedPhilosophy
  /** Cap room in dollars (negative = over). */
  capSpace?: number
  /** 0 = October, 1 = deadline day. A contender's needs press harder as it nears. */
  deadlineProximity?: number
  /** Men the club is sending away in the deal being judged: the chart is read without them. */
  leaving?: ReadonlyArray<Player>
}

/** Under this much room a club is shopping for cap space (trades.ts CAP_SQUEEZE_ROOM). */
const CAP_NEED_ROOM = 1_000_000
/** A man out for at least this many games is not in the chart. */
const OUT_GAMES = 5
/** How far under its expected place a slot sits before it is a need, in overall points. */
const SOFT_SPOT = 2
/** Most needs stated at once. */
export const MAX_NEEDS = 4
/** The most a met need adds to what the club pays for the man (at full urgency). */
export const NEED_FIT_BONUS = 0.12

/** Where each slot sits against the club's level, in overall points. */
const SHAPE: Record<'C' | 'W' | 'D' | 'G', readonly number[]> = {
  C: [1, -2, -5, -8],
  W: [1, 0, -2, -3, -5, -6, -8, -9],
  D: [0, -2, -4, -5, -7, -8],
  G: [0, -7],
}
const TIER_OF: Record<'C' | 'W' | 'D' | 'G', readonly NeedTier[]> = {
  C: ['top', 'top', 'middle', 'depth'],
  W: ['top', 'top', 'top', 'top', 'middle', 'middle', 'depth', 'depth'],
  D: ['top', 'top', 'middle', 'middle', 'depth', 'depth'],
  G: ['top', 'depth'],
}

const LABEL: Record<'C' | 'W' | 'D' | 'G', Record<NeedTier, string>> = {
  C: { top: 'a top-six centre', middle: 'a third-line centre', depth: 'a fourth-line centre' },
  W: { top: 'a top-six winger', middle: 'a middle-six winger', depth: 'a depth winger' },
  D: { top: 'a top-pair defenceman', middle: 'a second-pair defenceman', depth: 'a third-pair defenceman' },
  G: { top: 'a starting goalie', middle: 'a goalie', depth: 'a backup goalie' },
}
const SLOT_WORD: Record<'C' | 'W' | 'D' | 'G', Record<NeedTier, string>> = {
  C: { top: 'in the top six', middle: 'third-line centre', depth: 'fourth-line centre' },
  W: { top: 'in the top six', middle: 'on the third line', depth: 'on the fourth line' },
  D: { top: 'on the top pair', middle: 'on the second pair', depth: 'on the third pair' },
  G: { top: 'the starter', middle: 'in goal', depth: 'the backup' },
}

/** A man's spot on the chart. (Anything that is not a goalie, a defenceman or
 *  a centre is a winger: a hand-built roster may carry other labels.) */
const baseSpot = (p: Player): 'C' | 'W' | 'D' | 'G' =>
  p.position === 'G' || p.position === 'D' || p.position === 'C' ? p.position : 'W'
const isOut = (p: Player): boolean => p.injuryStatus !== null && clubGamesInDays(p.injuryStatus.gamesRemaining ?? 0) >= OUT_GAMES
const median = (xs: number[]): number => {
  if (xs.length === 0) return 60
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x))

/** The side word of a defence need ("right-shot"), or none. */
function sideLabel(label: string, side: 'L' | 'R' | null): string {
  if (!side) return label
  return label.replace(/^a /, `a ${side === 'R' ? 'right' : 'left'}-shot `)
}

/**
 * What this club needs, most pressing first. See the file header for the method.
 */
export function clubNeeds(team: Team, players: Map<PlayerId, Player>, ctx: ClubNeedsContext): ClubNeedsRead {
  const gone = new Set((ctx.leaving ?? []).map((p) => p.id as string))
  const roster: Player[] = []
  for (const id of team.roster) {
    if (gone.has(id as string)) continue
    const p = players.get(id)
    if (p) roster.push(p)
  }
  const healthy = roster.filter((p) => !isOut(p))
  const hurt = roster.filter(isOut)
  const chart: Record<'C' | 'W' | 'D' | 'G', Player[]> = { C: [], W: [], D: [], G: [] }
  for (const p of healthy) chart[baseSpot(p)].push(p)
  const ovr = new Map<string, number>()
  const rate = (p: Player): number => {
    let v = ovr.get(p.id as string)
    if (v === undefined) { v = ratedOverall(p); ovr.set(p.id as string, v) }
    return v
  }
  for (const k of ['C', 'W', 'D', 'G'] as const) chart[k].sort((a, b) => rate(b) - rate(a) || (a.id < b.id ? -1 : 1))

  // The club's own level: every filled skater slot with the lineup's shape taken out.
  const flat: number[] = []
  for (const k of ['C', 'W', 'D'] as const) SHAPE[k].forEach((off, i) => { const p = chart[k][i]; if (p) flat.push(rate(p) - off) })
  const level = median(flat)

  const posture = ctx.posture
  const prox = clamp01(ctx.deadlineProximity ?? 0)
  const needs: ClubNeed[] = []
  // The softest slot overall, kept in case nothing clears the bar (every club has a line).
  let softest: ClubNeed | null = null
  let softestGap = Infinity
  const NOUN: Record<'C' | 'W' | 'D' | 'G', string> = { C: 'centres', W: 'wingers', D: 'defencemen', G: 'goalies' }
  const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']

  // GOALIES are read on their own: a goalie's rating is not on the skaters'
  // scale in every league, so the crease is judged by who is there. No healthy
  // goalie, or one, is a need; so is a backup far behind the starter.
  {
    const [g0, g1] = chart.G
    const hurtG = hurt.filter((h) => h.position === 'G').sort((a, b) => rate(b) - rate(a))[0]
    const lead = hurtG ? `${hurtG.name} is hurt: ` : ''
    if (!g0) {
      needs.push({ kind: 'player', key: 'G:top', spot: 'G', tier: 'top', bar: Math.round(level - 12), urgency: 0.95, label: LABEL.G.top, why: `${lead}no healthy goalie` })
    } else if (!g1) {
      const starterOut = !!hurtG && rate(hurtG) > rate(g0)
      needs.push({
        kind: 'player', key: starterOut ? 'G:top' : 'G:depth', spot: 'G', tier: starterOut ? 'top' : 'depth',
        bar: starterOut ? rate(g0) + 1 : rate(g0) - 12, urgency: starterOut ? 0.85 : 0.7,
        label: starterOut ? LABEL.G.top : LABEL.G.depth, why: `${lead}one healthy goalie`,
      })
    } else if (rate(g1) < rate(g0) - 12) {
      needs.push({ kind: 'player', key: 'G:depth', spot: 'G', tier: 'depth', bar: rate(g1) + 1, urgency: 0.3, label: LABEL.G.depth, why: `${g1.name} is the backup` })
    }
  }

  for (const k of ['C', 'W', 'D'] as const) {
    const byTier = new Map<NeedTier, { gap: number; occupant: Player | null; bar: number }>()
    SHAPE[k].forEach((off, i) => {
      const p = chart[k][i] ?? null
      const expected = level + off
      // A hole reads as a body well under the slot; the answer need only be a real one.
      const gap = p ? rate(p) - expected : -8
      const bar = p ? rate(p) + 1 : Math.round(expected - 4)
      const tier = TIER_OF[k][i]!
      const cur = byTier.get(tier)
      if (!cur || gap < cur.gap) byTier.set(tier, { gap, occupant: p, bar })
    })
    // Which side of the blue line is short: a coach wants three a side.
    const left = chart.D.filter((p) => p.handedness === 'L').length
    const right = chart.D.length - left
    const side: 'L' | 'R' | null = k !== 'D' ? null : right <= 2 && right < left ? 'R' : left <= 2 && left < right ? 'L' : null

    for (const [tier, s] of byTier) {
      const soft = s.gap <= -SOFT_SPOT
      const hurtHere = hurt.filter((h) => baseSpot(h) === k && rate(h) >= (s.occupant ? rate(s.occupant) : 0))
      let urgency = clamp01((-s.gap - 1) / 7)
      // The top of the lineup is what a contender is shopping for; depth is a preference.
      urgency *= tier === 'top' ? 1 : tier === 'middle' ? 0.8 : 0.55
      if (posture === 'contend') urgency = clamp01(urgency * (1.1 + 0.3 * prox))
      const spot: NeedSpot = k === 'D' ? (side === 'R' ? 'RD' : side === 'L' ? 'LD' : 'D') : k
      const label = sideLabel(LABEL[k][tier], side)
      const have = `${NUM[chart[k].length] ?? String(chart[k].length)} healthy ${chart[k].length === 1 ? NOUN[k].replace(/men$/, 'man').replace(/s$/, '') : NOUN[k]}`
      const job = s.occupant ? `${s.occupant.name} is playing ${SLOT_WORD[k][tier]}` : ''
      const why = !s.occupant
        ? hurtHere.length > 0 ? `${hurtHere[0]!.name} is hurt: ${have}` : have
        : hurtHere.length > 0 ? `${hurtHere[0]!.name} is hurt, so ${job}` : job
      const need: ClubNeed = { kind: 'player', key: `${spot}:${tier}`, spot, tier, bar: s.bar, urgency, label, why }
      if (soft) needs.push(need)
      // The fallback is never a fourth-liner: the softest spot that matters.
      if (tier !== 'depth' && s.gap < softestGap) {
        softestGap = s.gap
        softest = { ...need, urgency: Math.max(0.12, need.urgency) }
      }
    }
  }

  // One line per spot: the higher tier speaks for the lower (a club short a
  // top-six winger is not also "short a depth winger" in the same breath).
  const TIER_RANK: Record<NeedTier, number> = { top: 0, middle: 1, depth: 2 }
  // The line is the HIGHEST soft tier (a man good enough for the top six also
  // settles the third line), carrying the family's most pressing urgency.
  const bestBySpot = new Map<string, ClubNeed>()
  for (const n of needs) {
    const fam = n.spot === 'LD' || n.spot === 'RD' ? 'D' : n.spot!
    const cur = bestBySpot.get(fam)
    if (!cur) { bestBySpot.set(fam, n); continue }
    const higher = TIER_RANK[n.tier!] < TIER_RANK[cur.tier!] ? n : cur
    bestBySpot.set(fam, { ...higher, urgency: Math.max(n.urgency, cur.urgency) })
  }
  let out: ClubNeed[] = [...bestBySpot.values()]

  // A rebuilder is not shopping for this spring: a player need is only for a
  // young man who is there when the club is good again, and it comes second.
  if (posture === 'rebuild') {
    out = out.map((n) => ({ ...n, maxAge: YOUNG_NEED_MAX_AGE, urgency: n.urgency * 0.5, label: n.label.replace(/^a /, 'a young ') }))
  }

  const philosophy = ctx.philosophy
  if (posture === 'rebuild' || philosophy === 'RebuildDraft') {
    out.push({
      kind: 'picks', key: 'picks', label: 'draft picks',
      urgency: philosophy === 'RebuildDraft' ? 0.85 : 0.6,
      why: philosophy === 'RebuildDraft' ? 'rebuilding through the draft' : 'rebuilding: futures before veterans',
    })
  }
  if (philosophy === 'RebuildProspects' || philosophy === 'FavorYoung') {
    out.push({
      kind: 'prospects', key: 'prospects', label: 'young players and prospects', maxAge: 23,
      urgency: philosophy === 'RebuildProspects' ? 0.8 : 0.45,
      why: philosophy === 'RebuildProspects' ? 'rebuilding around young players' : 'a front office that pays for youth',
    })
  }
  if (ctx.capSpace !== undefined && ctx.capSpace < CAP_NEED_ROOM) {
    out.push({
      kind: 'capRoom', key: 'capRoom', label: 'cap room',
      urgency: ctx.capSpace <= 0 ? 0.9 : 0.6,
      why: ctx.capSpace <= 0 ? 'over the cap' : 'less than $1 million under the cap',
    })
  }

  if (!out.some((n) => n.kind === 'player') && softest) {
    // Every club has a spot it would upgrade: the softest one that matters,
    // stated as the preference it is.
    const rest: ClubNeed = softest
    out.push(posture === 'rebuild' ? { ...rest, maxAge: YOUNG_NEED_MAX_AGE, urgency: rest.urgency * 0.5, label: rest.label.replace(/^a /, 'a young ') } : rest)
  }
  if (out.length === 0) {
    // No skater slot at all to read (an empty roster): a body is the need.
    out.push({ kind: 'player', key: 'W:middle', spot: 'W', tier: 'middle', bar: 0, urgency: 0.2, label: 'a middle-six winger', why: 'short of bodies up front' })
  }
  out.sort((a, b) => b.urgency - a.urgency || (a.key < b.key ? -1 : 1))

  const count = { F: chart.C.length + chart.W.length + hurt.filter((h) => h.position === 'C' || h.position === 'W').length, D: chart.D.length + hurt.filter((h) => h.position === 'D').length, G: chart.G.length + hurt.filter((h) => h.position === 'G').length }
  const spare: Array<'F' | 'D' | 'G'> = []
  if (count.F >= 14) spare.push('F')
  if (count.D >= 8) spare.push('D')
  if (count.G >= 3) spare.push('G')
  return { needs: out.slice(0, MAX_NEEDS), spare }
}

/** The oldest man a rebuilder still counts as young help. */
export const YOUNG_NEED_MAX_AGE = 26

/** The need he would answer if he were younger: right spot, good enough, too old. */
export function needMissedOnAge(player: Player, needs: ReadonlyArray<ClubNeed>, overall = ratedOverall(player)): ClubNeed | null {
  return needs.find((n) => n.kind === 'player' && n.maxAge !== undefined && player.age > n.maxAge &&
    playsSpot(player, n.spot!) && overall >= (n.bar ?? 0)) ?? null
}

/** Does this man play the spot the need names? */
function playsSpot(p: Player, spot: NeedSpot): boolean {
  if (spot === 'D') return p.position === 'D'
  if (spot === 'LD') return p.position === 'D' && p.handedness === 'L'
  if (spot === 'RD') return p.position === 'D' && p.handedness === 'R'
  return p.position === spot
}

/**
 * The need this man answers for the club, or null. A roster player answers a
 * player need when he plays the spot and is good enough to take the job (and
 * young enough, for a rebuilder); a farm man or a junior answers the call for
 * prospects, and a young NHL player with room to grow does too.
 */
export function needMetBy(
  player: Player,
  needs: ReadonlyArray<ClubNeed>,
  opts: { farm?: boolean; overall?: number } = {},
): ClubNeed | null {
  const ovr = opts.overall ?? ratedOverall(player)
  for (const n of needs) {
    if (n.kind === 'player') {
      if (opts.farm) continue
      if (!playsSpot(player, n.spot!)) continue
      if (n.maxAge !== undefined && player.age > n.maxAge) continue
      if (ovr >= (n.bar ?? 0)) return n
    } else if (n.kind === 'prospects') {
      if (player.age > (n.maxAge ?? 23)) continue
      if (opts.farm || ratedPotential(player) - ovr >= 4) return n
    }
  }
  return null
}

/** The need a draft pick answers (a club that wants picks), or null. */
export function pickNeed(needs: ReadonlyArray<ClubNeed>): ClubNeed | null {
  return needs.find((n) => n.kind === 'picks') ?? null
}

/**
 * What a met PLAYER need is worth to the club, as a multiplier on the man's
 * value to it: up to {@link NEED_FIT_BONUS} at full urgency. (Picks and
 * prospects are already priced by stance and philosophy in the lens, which is
 * the same reading the picks / prospects needs are stated from.)
 */
export function needFitMultiplier(player: Player, needs: ReadonlyArray<ClubNeed> | undefined, opts: { farm?: boolean } = {}): number {
  if (!needs || opts.farm) return 1
  const n = needMetBy(player, needs.filter((x) => x.kind === 'player'))
  return n ? 1 + NEED_FIT_BONUS * (0.35 + 0.65 * n.urgency) : 1
}

/** The position group a player need is in, for callers that deal in F / D / G. */
export function needGroup(n: ClubNeed): 'F' | 'D' | 'G' | null {
  if (n.kind !== 'player') return null
  return n.spot === 'C' || n.spot === 'W' ? 'F' : n.spot === 'G' ? 'G' : 'D'
}

/** "pressing" / "real" / "mild": the word the trade desk puts on a need. */
export function urgencyWord(u: number): 'pressing' | 'real' | 'mild' {
  return u >= 0.66 ? 'pressing' : u >= 0.33 ? 'real' : 'mild'
}
