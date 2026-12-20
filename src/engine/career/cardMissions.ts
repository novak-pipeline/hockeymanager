/**
 * Collection missions for the card binder (docs/CARD-PACKS.md): goals the collection fills in on its
 * own as packs arrive. Progress is read from the binder and the career's facts, never stored; only a
 * finished mission is. Any edition of a player counts, so a mission is never locked behind one card,
 * and the printer leans slightly toward men a mission still needs (cardPacks.ts WANTED_WEIGHT).
 */
import type { CardState, CardTier } from './cardPacks'

export interface MissionMan { pid: string; name: string }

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

export type MissionReward = 'pack' | 'legends' | 'signed'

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
}

/** Cards of the title roster needed to finish a Cup mission. */
export const CUP_MEN = 10
const MIN_GROUP = 3

export function missionList(s: CardState, w: MissionWorld): MissionDef[] {
  const owned = new Set(s.cards.map((c) => c.pid))
  const out: MissionDef[] = []
  const group = (id: string, name: string, blurb: string, reward: string, kind: MissionReward, men: MissionMan[], need = men.length, star?: string): void => {
    const got = men.filter((m) => owned.has(m.pid)).length
    const miss = men.filter((m) => !owned.has(m.pid))
    out.push({
      id, name, blurb, reward, kind, have: Math.min(got, need), need,
      missing: miss.slice(0, 8).map((m) => m.name),
      wanted: got >= need ? [] : miss.map((m) => m.pid), ...(star ? { star } : {}),
    })
  }

  const tiers: CardTier[] = [0, 1, 2, 3]
  const hasTier = tiers.filter((t) => s.cards.some((c) => c.tier === t))
  out.push({
    id: 'tiers', name: 'One of each', blurb: 'A Bronze, a Silver, a Gold and a Diamond card.', reward: 'A Collector pack', kind: 'pack',
    have: hasTier.length, need: 4, missing: tiers.filter((t) => !hasTier.includes(t)).map((t) => ['Bronze', 'Silver', 'Gold', 'Diamond'][t]!), wanted: [],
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
    wanted: [],
  })

  const clubs = new Set(s.cards.map((c) => (c.tid ? w.parentOf(c.tid) : '')))
  const noClub = w.clubs.filter((c) => !clubs.has(c.id))
  out.push({
    id: 'clubs', name: 'Around the league', blurb: `A card from each of the ${w.clubs.length} clubs. A farm club counts for its parent.`, reward: 'A Legends pack', kind: 'legends',
    have: w.clubs.length - noClub.length, need: w.clubs.length, missing: noClub.slice(0, 12).map((c) => c.abbr), wanted: [],
  })

  for (const dr of w.drafts) {
    if (dr.men.length < 2) continue
    group(`draft:${dr.classYear}`, `Your ${dr.classYear} class`, `Every player you drafted in ${dr.classYear}.`, `A signed ${dr.men[0]!.name} card`, 'signed', dr.men, dr.men.length, dr.men[0]!.pid)
  }
  for (const c of s.cups) {
    const men = c.pids.map((pid) => ({ pid, name: w.nameOf(pid) }))
    group(`cup:${c.y}`, `The ${c.y + 1} champions`, `${Math.min(CUP_MEN, men.length)} of the men who won the ${c.name} with you.`, 'A Legends pack', 'legends', men, Math.min(CUP_MEN, men.length))
  }
  if (w.fifty.length > 0) {
    group('fifty', 'The fifty-goal men', 'Every player to score 50 in a season since you took the job (three or more of them).', 'A Legends pack', 'legends', w.fifty, Math.max(MIN_GROUP, w.fifty.length))
  }
  if (w.rookies.length > 0) {
    group('rookies', `${w.rookieAward} winners`, 'Every winner since you took the job (three or more of them).', 'A Legends pack', 'legends', w.rookies, Math.max(MIN_GROUP, w.rookies.length))
  }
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

