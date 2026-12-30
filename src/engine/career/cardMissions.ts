/**
 * Collection missions for the card binder (docs/CARD-PACKS.md): goals the collection fills in on its
 * own as packs arrive. Progress is read from the binder and the career's facts, never stored; only a
 * finished mission is. Any edition of a player counts, so a mission is never locked behind one card,
 * and the printer leans slightly toward men a mission still needs (cardPacks.ts WANTED_WEIGHT).
 */
import type { CardState, CardTier, CardWorld } from './cardPacks'
import { reachOf, type Reach, type SetMan } from './cardSets'

export interface MissionMan { pid: string; name: string; pos?: string; why?: string }

export interface MissionWorld {
  /** your own draft picks, by class year */
  drafts: Array<{ classYear: number; men: MissionMan[] }>
  /** everyone who has scored 50 in a season since you took over */
  fifty: MissionMan[]
  /** rookie-of-the-year winners since you took over */
  rookies: MissionMan[]
  rookieAward: string
  cupName: string
  nameOf(pid: string): string
  /** the league's clubs: id and abbreviation */
  clubs: Array<{ id: string; abbr: string }>
  /** farm club → parent */
  parentOf(tid: string): string
  clubId: string
}

export type MissionReward = 'pack' | 'legends' | 'signed' | 'rare'

export interface MissionDef {
  id: string
  name: string
  blurb: string
  reward: string
  kind: MissionReward
  have: number
  need: number
  /** who or what is still missing (first few) */
  missing: string[]
  /** players still needed, for the printer */
  wanted: string[]
  /** for a signed reward: whose card */
  star?: string
  /** a named list of men: every one of them, and how a missing one can turn up */
  men?: Array<SetMan & { reach: Reach }>
  /** the season a late printing comes from, and whether it is a draft-day card */
  y: number
  draft?: boolean
  /** one of the curated sets (cardSets.ts): it pays from the season's set packs */
  curated?: boolean
}

/** Cards of the title roster needed to finish a Cup mission. */
export const CUP_MEN = 10
const MIN_GROUP = 3
/** A set this big pays with a Reserve pack. */
const RARE_MEN = 5

/** Seasons of one man needed for his signed card. */
export const RUN_SEASONS = 4

export function missionList(s: CardState, w: MissionWorld, world?: CardWorld): MissionDef[] {
  const owned = new Set(s.cards.map((c) => c.pid))
  const out: MissionDef[] = []
  const group = (id: string, name: string, blurb: string, reward: string, kind: MissionReward, all: MissionMan[], y: number, o: { need?: number; star?: string; draft?: boolean; curated?: boolean } = {}): void => {
    const men = all.map((m) => ({ ...m, pos: m.pos ?? '', reach: owned.has(m.pid) ? 'owned' as const : world ? reachOf(s, world, m.pid, y, o.draft) : 'club' as const }))
    const got = men.filter((m) => m.reach === 'owned').length
    const miss = men.filter((m) => m.reach !== 'owned' && m.reach !== 'gone')
    // nobody is asked for a man whose card cannot be printed any more
    const need = Math.min(o.need ?? men.length, (o.need ?? 0) > men.length ? Infinity : got + miss.length)
    if (need === 0) return
    out.push({
      id, name, blurb, reward, kind, have: Math.min(got, need), need,
      missing: miss.slice(0, 8).map((m) => m.name),
      wanted: got >= need ? [] : miss.map((m) => m.pid), men, y, ...(o.star ? { star: o.star } : {}), ...(o.draft ? { draft: true } : {}), ...(o.curated ? { curated: true } : {}),
    })
  }

  const tiers: CardTier[] = [0, 1, 2, 3]
  const hasTier = tiers.filter((t) => s.cards.some((c) => c.tier === t))
  out.push({
    id: 'tiers', name: 'One of each', blurb: 'A Bronze, a Silver, a Gold and a Diamond card.', reward: 'A Collector pack', kind: 'pack',
    have: hasTier.length, need: 4, missing: tiers.filter((t) => !hasTier.includes(t)).map((t) => ['Bronze', 'Silver', 'Gold', 'Diamond'][t]!), wanted: [], y: s.startYear,
  })

  // a full lineup from your own club: 2 goalies, 6 defencemen, 12 forwards
  const mine = new Map<string, string>()
  for (const c of s.cards) if (c.tid && w.parentOf(c.tid) === w.clubId) mine.set(c.pid, c.pos)
  const pos = [...mine.values()]
  const g = Math.min(2, pos.filter((p) => p === 'G').length)
  const d = Math.min(6, pos.filter((p) => p === 'D').length)
  const f = Math.min(12, pos.filter((p) => p !== 'G' && p !== 'D').length)
  out.push({
    id: 'lineup', name: 'Dress a team', blurb: 'Twelve forwards, six defencemen and two goalies in your colours, any season.', reward: 'A Collector pack', kind: 'pack',
    have: g + d + f, need: 20,
    missing: [12 - f > 0 ? `${12 - f} ${12 - f === 1 ? 'forward' : 'forwards'}` : '', 6 - d > 0 ? `${6 - d} ${6 - d === 1 ? 'defenceman' : 'defencemen'}` : '', 2 - g > 0 ? `${2 - g} ${2 - g === 1 ? 'goalie' : 'goalies'}` : ''].filter(Boolean),
    wanted: [], y: s.startYear,
  })

  const clubs = new Set(s.cards.map((c) => (c.tid ? w.parentOf(c.tid) : '')))
  const noClub = w.clubs.filter((c) => !clubs.has(c.id))
  out.push({
    id: 'clubs', name: 'Around the league', blurb: `A card from each of the ${w.clubs.length} clubs. A farm club counts for its parent.`, reward: 'A Legends pack', kind: 'legends',
    have: w.clubs.length - noClub.length, need: w.clubs.length, missing: noClub.slice(0, 12).map((c) => c.abbr), wanted: [], y: s.startYear,
  })

  for (const dr of w.drafts) {
    if (dr.men.length < 2) continue
    group(`draft:${dr.classYear}`, `Your ${dr.classYear} class`, `Every player you drafted in ${dr.classYear}.`, `A signed ${dr.men[0]!.name} card`, 'signed', dr.men, dr.classYear - 1, { star: dr.men[0]!.pid, draft: true })
  }
  for (const c of s.cups) {
    const men = c.pids.map((pid) => ({ pid, name: w.nameOf(pid) }))
    group(`cup:${c.y}`, `The ${c.y + 1} champions`, `${Math.min(CUP_MEN, men.length)} of the men who won the ${c.name} with you.`, 'A Legends pack', 'legends', men, c.y, { need: Math.min(CUP_MEN, men.length) })
  }
  if (w.fifty.length > 0) {
    group('fifty', 'The fifty-goal men', 'Every player to score 50 in a season since you took the job (three or more of them).', 'A Legends pack', 'legends', w.fifty, s.startYear, { need: Math.max(MIN_GROUP, w.fifty.length) })
  }
  if (w.rookies.length > 0) {
    group('rookies', `${w.rookieAward} winners`, 'Every winner since you took the job (three or more of them).', 'A Legends pack', 'legends', w.rookies, s.startYear, { need: Math.max(MIN_GROUP, w.rookies.length) })
  }
  for (const set of s.sets ?? []) {
    const big = set.men.length >= RARE_MEN
    group(set.id, set.name, set.blurb, big ? 'A Reserve pack: one rare finish for certain' : 'A Collector pack', big ? 'rare' : 'pack', set.men, set.y, { curated: true, draft: set.kind === 'draft' })
  }

  // the same man, season after season: what a second and a third card of him are for
  const runs = new Map<string, Set<number>>()
  for (const c of s.cards) if (!c.leg) runs.set(c.pid, (runs.get(c.pid) ?? new Set<number>()).add(c.y))
  const run = (pid: string): void => {
    const n = runs.get(pid)?.size ?? 0, name = w.nameOf(pid)
    out.push({
      id: `run:${pid}`, name: `${name}, year by year`, blurb: `Cards of ${name} from ${RUN_SEASONS} different seasons.`, reward: `A signed ${name} card`, kind: 'signed',
      have: Math.min(n, RUN_SEASONS), need: RUN_SEASONS, missing: [], wanted: n >= RUN_SEASONS ? [] : [pid], star: pid, y: s.startYear,
    })
  }
  for (const id of Object.keys(s.missions)) if (id.startsWith('run:')) run(id.slice(4))
  // one at a time: the longest run that is still going
  const next = [...runs].filter(([pid, y]) => s.missions[`run:${pid}`] === undefined && y.size >= 2 && (y.size >= RUN_SEASONS || !world || world.candidate(pid)?.where === 'club'))
    .sort((a, b) => b[1].size - a[1].size || (a[0] < b[0] ? -1 : 1))[0]
  if (next) run(next[0])
  return out
}

/** Missions complete now that had not been before; marks them done for the season. */
export function finishMissions(s: CardState, list: MissionDef[], year: number): MissionDef[] {
  const done = list.filter((m) => m.have >= m.need && s.missions[m.id] === undefined)
  for (const m of done) s.missions[m.id] = year
  return done
}

/** Players unfinished missions still need. */
export function wantedPlayers(s: CardState, list: MissionDef[]): Set<string> {
  return new Set(list.filter((m) => s.missions[m.id] === undefined).flatMap((m) => m.wanted))
}

