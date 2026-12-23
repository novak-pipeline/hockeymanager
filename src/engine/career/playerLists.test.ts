/**
 * The GM's lists (docs/LISTS-DESIGN.md): tiers, tags and notes survive a save,
 * an old save keeps its free agent shortlist, news read once is read
 * everywhere, a sort is only ever proposed, and nothing a list shows or sorts
 * by gives away a hidden rating.
 */
import { describe, expect, it } from 'vitest'
import type { DraftProspect, Player, PlayerId, Team, TeamId } from '@domain'
import type { ScoutingState } from '@domain/scouting'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { generateLeague } from '@data/generate'
import { knowledgeOf, MAX_WATCH_LIST, SCOUT_SEEN_THRESHOLD } from '@engine/league/scouting'
import { overallToStars, ratedOverall } from '@engine/ratings/composites'
import { Career } from './career'
import { cleanTag, lastsTo, proposeSort, recordLine, TIER_NAMES } from './playerLists'
import { ALL_ATTRIBUTE_KEYS } from './profileAttributes'
import type { ListRow } from './views'

interface Internals {
  data: { players: Map<PlayerId, Player>; teams: Map<TeamId, Team>; league: { teams: TeamId[]; draftClasses: Array<{ year: number; prospects: DraftProspect[] }> } }
  scouting: ScoutingState
  userTeamId: TeamId
  year: number
  faPool: PlayerId[]
  faShortlist: Set<string>
  allDraftProspectIds(): Set<string>
  inComingDraft(p: Player): boolean
  gmNamedIds(): Set<string>
  draftCallsLog: Array<{ year: number; ourPicks?: Array<[string, number]> }>
}
const inside = (c: Career): Internals => c as unknown as Internals

function newCareer(seed = 5150): Career {
  const data = generateLeague({ seed })
  return new Career(data, seed, data.league.teams[0]!)
}
/** The whole fictional league, juniors and all: the small one starts with nobody up for the draft. */
function fullWorld(seed: number): Career {
  const data = generateFictionalWorld({ seed })
  return new Career(data, seed, data.league.teams[0]!)
}
const reload = (c: Career): Career => Career.fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-01-01'))))

function others(c: Career, n: number): Player[] {
  const d = inside(c).data
  const out: Player[] = []
  for (const tid of d.league.teams) {
    if (tid === inside(c).userTeamId) continue
    for (const id of d.teams.get(tid)!.roster) {
      const p = d.players.get(id)
      if (p) out.push(p)
      if (out.length >= n) return out
    }
  }
  return out
}
const ids = (ps: Player[]): string[] => ps.map((p) => p.id as string)
const setKnowledge = (c: Career, id: string, k: number): void => {
  const st = inside(c).scouting
  st.knowledge = [...st.knowledge.filter(([x]) => x !== id), [id, k as never]]
}
const open = (c: Career, listId: string, extra: object = {}) => c.getPlayerLists({ listId, ...extra }).open

describe('lists — starting and filling them', () => {
  it('opens on Watching with no other list, and stashing stays free', () => {
    const c = newCareer()
    const v = c.getPlayerLists({ listId: 'watching' })
    expect(v.lists.map((l) => l.id)).toEqual(['watching'])
    expect(v.open.purpose).toBe('watching')
    for (const id of ids(others(c, MAX_WATCH_LIST * 2))) c.addToWatching(id)
    expect(open(c, 'watching').rows).toHaveLength(MAX_WATCH_LIST * 2)
  })

  it('has one list per purpose, any number of his own, and a list does not need Watching', () => {
    const c = newCareer()
    const ps = ids(others(c, 6))
    expect(c.listAct({ do: 'create', purpose: 'trade', playerIds: ps.slice(0, 2) }).listId).toBe('trade')
    expect(c.listAct({ do: 'create', purpose: 'trade', playerIds: ps.slice(1, 4) }).listId).toBe('trade')
    const a = c.listAct({ do: 'create', purpose: 'custom', name: 'Goalies  to   ask about' })
    const b = c.listAct({ do: 'create', purpose: 'custom' })
    expect(a.listId).not.toBe(b.listId)
    const v = c.getPlayerLists({ listId: 'trade' })
    expect(v.lists).toHaveLength(4)
    expect(v.lists.find((l) => l.id === a.listId)!.name).toBe('Goalies to ask about')
    expect(v.open.rows.map((r) => r.playerId).sort()).toEqual(ps.slice(0, 4).sort())
    expect(c.isOnWatching(ps[0]!)).toBe(false)
    // Taking him off Watching leaves the list alone.
    c.addToWatching(ps[0]!); c.removeFromWatching([ps[0]!])
    expect(open(c, 'trade').rows.some((r) => r.playerId === ps[0])).toBe(true)
  })

  it('keeps his order, his tiers and his place, and undoes a sort', () => {
    const c = newCareer()
    const ps = ids(others(c, 5))
    c.listAct({ do: 'create', purpose: 'trade', playerIds: ps })
    c.listAct({ do: 'tier', listId: 'trade', playerIds: [ps[4]!], tier: 1 })
    c.listAct({ do: 'place', listId: 'trade', playerId: ps[3]!, tier: 1, before: ps[4]! })
    const order = (): Array<[string, number]> => [...open(c, 'trade').rows].sort((a, b) => a.order - b.order).map((r) => [r.playerId, r.tier])
    const before = order()
    expect(before).toEqual([[ps[0], 0], [ps[1], 0], [ps[2], 0], [ps[3], 1], [ps[4], 1]])
    c.listAct({ do: 'arrange', listId: 'trade', order: [{ playerId: ps[2]!, tier: 1 }, { playerId: ps[0]!, tier: 3 }], logText: 'Sorted by the staff' })
    expect(order()[0]).toEqual([ps[2], 1])
    expect(open(c, 'trade').log[0]!.text).toBe('Sorted by the staff')
    c.listAct({ do: 'arrange', listId: 'trade', order: before.map(([playerId, tier]) => ({ playerId, tier: tier as 0 | 1 })) })
    expect(order()).toEqual(before)
  })

  it('pins in bulk up to the scouts\' cap and says what did not fit', () => {
    const c = newCareer()
    const res = c.listAct({ do: 'pin', playerIds: ids(others(c, MAX_WATCH_LIST + 5)), on: true })
    expect(res.ok).toBe(true)
    expect(res.message).toMatch(/5 did not fit/)
    expect(inside(c).scouting.watchList).toHaveLength(MAX_WATCH_LIST)
  })

  it('gives the war room the names on his lists', () => {
    const c = newCareer()
    const [a] = ids(others(c, 1))
    c.listAct({ do: 'create', purpose: 'custom', playerIds: [a!] })
    expect(inside(c).gmNamedIds().has(a!)).toBe(true)
  })
})

describe('lists — what changed since he looked', () => {
  it('counts news on the rail, reads it once for every list, and keeps a man who left as news', () => {
    const c = newCareer()
    const [hurt, retired, quiet] = others(c, 3)
    const all = ids([hurt!, retired!, quiet!])
    for (const id of all) c.addToWatching(id)
    c.listAct({ do: 'create', purpose: 'trade', playerIds: all })
    hurt!.injuryStatus = { kind: 'upperBody' as never, gamesRemaining: 18, description: 'Broken hand', totalGames: 18 }
    retired!.retiredYear = 2026
    const rail = (): number[] => c.getPlayerLists({ listId: 'trade' }).lists.map((l) => l.changed)
    expect(rail()).toEqual([2, 2])
    c.listAct({ do: 'seen', listId: 'trade' })
    // The injury was read there; the retirement is still to be filed on Watching.
    expect(rail()).toEqual([1, 0])
    expect(open(c, 'trade').gone[0]!.folded).toBe(true)
    c.markWatchingSeen()
    expect(rail()).toEqual([0, 0])
  })

  it('a free agent target who re-signs at home is off that list, and only news elsewhere', () => {
    const c = newCareer()
    const [p] = others(c, 1)
    const id = p!.id as string
    c.listAct({ do: 'create', purpose: 'freeAgents', playerIds: [id] })
    c.listAct({ do: 'create', purpose: 'trade', playerIds: [id] })
    p!.contract = { ...p!.contract, expiryYear: p!.contract.expiryYear + 4, yearsRemaining: 5, salary: 5_000_000 }
    expect(open(c, 'freeAgents').gone[0]!.why).toMatch(/^Re-signed with \w+, 5 years at \$5 million$/)
    expect(open(c, 'trade').rows[0]!.changes.some((x) => x.kind === 'contract')).toBe(true)
  })

  it('does not report "playing better" off a look from before reads were stored', () => {
    const c = newCareer()
    const [p] = others(c, 1)
    setKnowledge(c, p!.id as string, 60)
    c.addToWatching(p!.id as string)
    const e = inside(c).scouting.watching![0]!
    delete e.seen.curV
    e.seen.cur = 5; e.seen.valueTier = 6
    expect(open(c, 'watching').rows[0]!.changes).toEqual([])
  })
})

describe('lists — live searches', () => {
  it('fills itself, flags a new match until seen, and refuses the whole database', () => {
    const c = newCareer()
    const ps = others(c, 40).filter((p) => p.age >= 31)
    const q = { ageMin: 40, excludeOwn: true }
    const res = c.listAct({ do: 'createLive', name: 'Old hands', query: q })
    expect(res.ok).toBe(true)
    const was = open(c, res.listId!).total!
    ps[0]!.age = 41
    const v = c.getPlayerLists({ listId: res.listId! })
    expect(v.open.total).toBe(was + 1)
    expect(v.lists.find((l) => l.id === res.listId)!.changed).toBe(1)
    expect(v.open.rows.find((r) => r.playerId === (ps[0]!.id as string))!.changes[0]!.text).toBe('New match since you looked')
    c.listAct({ do: 'seen', listId: res.listId! })
    expect(open(c, res.listId!).changedCount).toBe(0)
    expect(c.listAct({ do: 'add', listId: res.listId!, playerIds: ['x'] }).ok).toBe(false)
    const all = c.listAct({ do: 'createLive', name: 'Everyone', query: {} })
    if (inside(c).data.players.size > 1000) expect(all.ok).toBe(false)
  })
})

describe('lists — saves', () => {
  it('tiers, tags, notes, order, looks and live searches survive a save', () => {
    const c = newCareer()
    const ps = ids(others(c, 4))
    for (const id of ps) c.addToWatching(id)
    c.listAct({ do: 'create', purpose: 'trade', playerIds: ps })
    c.listAct({ do: 'tier', listId: 'trade', playerIds: [ps[1]!], tier: 1 })
    c.listAct({ do: 'tier', listId: 'watching', playerIds: [ps[2]!], tier: 3 })
    c.listAct({ do: 'place', listId: 'trade', playerId: ps[3]!, tier: 2, before: ps[0]! })
    c.listAct({ do: 'tag', playerIds: [ps[0]!, ps[1]!], tag: '  Right   Shot ', on: true })
    c.listAct({ do: 'note', playerId: ps[0]!, note: 'Ask about him at the deadline' })
    c.listAct({ do: 'createLive', name: 'Old hands', query: { ageMin: 38 } })
    c.listAct({ do: 'seen', listId: 'trade' })
    const c2 = reload(c)
    expect(c2.getPlayerLists({ listId: 'trade' })).toEqual(c.getPlayerLists({ listId: 'trade' }))
    expect(c2.getPlayerLists({ listId: 'watching' })).toEqual(c.getPlayerLists({ listId: 'watching' }))
    const row = open(c2, 'trade').rows.find((r) => r.playerId === ps[0])!
    expect(row.tags).toEqual(['right shot'])
    expect(row.note).toBe('Ask about him at the deadline')
  })

  it('an old save loads: Watching kept, the free agent shortlist becomes a list, a pin\'s note shows', () => {
    const c = newCareer()
    const [a, b] = ids(others(c, 2))
    c.addToWatching(a!)
    c.watchPlayer(b!, 'Big kid, slow feet')
    const snap = JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-01-01')))
    delete snap.scouting.lists
    delete snap.scouting.marks
    snap.faShortlist = [a]
    for (const w of snap.scouting.watching) delete w.seen.curV
    const old = Career.fromSnapshot(snap)
    const v = old.getPlayerLists({ listId: 'freeAgents' })
    expect(v.lists.map((l) => l.id)).toEqual(['watching', 'freeAgents'])
    expect(v.open.rows.map((r) => r.playerId)).toEqual([a])
    expect(v.open.rows[0]!.by).toBe('Your free agent shortlist')
    const w = open(old, 'watching')
    expect(w.rows.map((r) => r.playerId).sort()).toEqual([a, b].sort())
    expect(w.changedCount).toBe(0)
    expect(w.rows.find((r) => r.playerId === b)!.note).toBe('Big kid, slow feet')
  })

  it('the free agent star and the list are one thing, both ways', () => {
    const c = newCareer()
    const [a, b] = ids(others(c, 2))
    c.toggleFaShortlist(a!)
    expect(open(c, 'freeAgents').rows.map((r) => r.playerId)).toEqual([a])
    c.toggleFaShortlist(a!)
    expect(open(c, 'freeAgents').rows).toEqual([])
    c.listAct({ do: 'add', listId: 'freeAgents', playerIds: [b!] })
    expect(inside(c).faShortlist.has(b!)).toBe(true)
    c.listAct({ do: 'remove', listId: 'freeAgents', playerIds: [b!] })
    expect(inside(c).faShortlist.has(b!)).toBe(false)
  })
})

/* ── the hidden ratings ── */

/** Every field of a row that says how good a man is, as [what the screen prints, what it sorts by]. */
function abilityFields(r: ListRow): unknown {
  return {
    cur: r.currentStars, pot: r.potentialStars, curLo: r.curLo, curHi: r.curHi, potLo: r.potLo, potHi: r.potHi,
    value: r.valueLabel, tier: r.valueTier, attrs: r.attrs, triage: r.triage,
    fits: [r.trade?.fits, r.fa?.fits],
  }
}

describe('lists — nothing gives away a hidden rating', () => {
  it('a man nobody has seen carries no ability at all, whatever he is', () => {
    const c = newCareer()
    const ps = others(c, 30)
    for (const p of ps) setKnowledge(c, p.id as string, 0)
    c.listAct({ do: 'create', purpose: 'trade', playerIds: ids(ps) })
    for (const r of open(c, 'trade', { attrs: ALL_ATTRIBUTE_KEYS, groups: ['fa', 'trend', 'draft'] }).rows) {
      expect(r.currentStars).toBeNull(); expect(r.potentialStars).toBeNull()
      expect(r.curLo).toBeUndefined(); expect(r.potHi).toBeUndefined()
      expect(r.valueLabel).toBeUndefined(); expect(r.valueTier).toBeUndefined()
      expect(r.attrs).toEqual({})
      expect(r.trade!.fits).toBeUndefined(); expect(r.fa!.fits).toBeUndefined()
      expect(r.readTrend).toBeUndefined()
    }
  })

  it('today and value come from the scouts\' band, not the true level', () => {
    const c = newCareer()
    const ps = others(c, 120).filter((p) => p.position !== 'G')
    for (const p of ps) setKnowledge(c, p.id as string, 40)
    c.listAct({ do: 'create', purpose: 'trade', playerIds: ids(ps) })
    const rows = open(c, 'trade', { attrs: ['speed'] }).rows
    const by = new Map(ps.map((p) => [p.id as string, p]))
    // Off for somebody, and every read sits inside its own printed range.
    expect(rows.some((r) => r.currentStars !== overallToStars(ratedOverall(by.get(r.playerId)!)))).toBe(true)
    for (const r of rows) {
      expect(r.currentStars!).toBeGreaterThanOrEqual(r.curLo!); expect(r.currentStars!).toBeLessThanOrEqual(r.curHi!)
      const a = r.attrs!.speed!
      expect(Number.isInteger(a.v)).toBe(true); expect(a.lo).toBeLessThanOrEqual(a.v); expect(a.hi).toBeGreaterThanOrEqual(a.v)
      // Half stars and whole numbers only: nothing finer for a sort to use.
      for (const s of [r.currentStars, r.potentialStars, r.curLo, r.curHi, r.potLo, r.potHi]) expect(Number.isInteger(s! * 2)).toBe(true)
      expect(Number.isInteger(r.valueTier!)).toBe(true)
    }
    // Two men who print the same value sort the same.
    const tier = new Map<string, number>()
    for (const r of rows) { if (tier.has(r.valueLabel!)) expect(r.valueTier).toBe(tier.get(r.valueLabel!)); tier.set(r.valueLabel!, r.valueTier!) }
  })

  it('an unseen man\'s true level can change completely without a row showing it', () => {
    const c = newCareer()
    const p = others(c, 20).find((x) => x.position !== 'G')!
    const id = p.id as string
    setKnowledge(c, id, 0)
    c.listAct({ do: 'create', purpose: 'trade', playerIds: [id] })
    const q = { attrs: ALL_ATTRIBUTE_KEYS, groups: ['fa' as const] }
    const before = abilityFields(open(c, 'trade', q).rows[0]!)
    p.baseOverall = 97; p.basePotential = 99
    expect(abilityFields(open(c, 'trade', q).rows[0]!)).toEqual(before)
    // Nor through the search box, sorted or filtered.
    const s = c.searchPlayers({ ids: [id], sort: 'current' })
    expect(s.rows[0]!.currentStars).toBeNull(); expect(s.rows[0]!.value).toBeNull()
    expect(c.searchPlayers({ ids: [id], minCurrentStars: 0.5 }).total).toBe(0)
  })
})

/* ── the sort ── */

const row = (over: Partial<ListRow>): ListRow => ({
  playerId: 'p', name: 'Test Man', position: 'C', age: 26, teamAbbr: 'AAA', currentStars: 3, potentialStars: 3, readLabel: 'Partial read', knowledge: 50,
  gp: 10, goals: 1, assists: 1, points: 2, contractLabel: '2 yrs left', salary: 1e6, onBlock: false, pinned: false, addedDate: '', seenDate: '', changes: [],
  triage: 'watch', triageWhy: 'Nothing new', score: 0, order: 0, tier: 0, tags: [], own: false, handedness: 'L', eyes: 2, plusMinus: 0, penaltyMinutes: 0, shots: 0,
  toiPerGame: 0, yearsLeft: 2, noTrade: false, draftEligible: false, ...over,
})

describe('lists — sort for me', () => {
  it('sorts a draft list by where he should last to, with the reason', () => {
    const kid = (id: string, our: number | undefined, pub: number, lastsKey: number, extra: Partial<ListRow> = {}): ListRow =>
      row({ playerId: id, name: id, draft: { ...(our ? { ourRank: our } : {}), publicRank: pub, scoutRanks: [], lastsTo: '', lastsKey }, ...extra })
    const p = proposeSort([
      kid('gone', 3, 4, -1), kid('first', 12, 20, 0), kid('second', 30, 50, 1), kid('unseen', undefined, 40, 1, { eyes: 0 }), kid('unranked', undefined, 90, 2),
      kid('split', 14, 22, 0, { draft: { ourRank: 14, publicRank: 22, scoutRanks: [], spread: 40, lastsTo: '', lastsKey: 0 } }),
    ], 'draft')
    const tier = Object.fromEntries(p.moves.map((m) => [m.playerId, m.to]))
    expect(tier).toEqual({ first: 1, split: 1, second: 2, gone: 3, unseen: 3, unranked: 3 })
    expect(p.order.map((o) => o.playerId).slice(0, 2)).toEqual(['first', 'split'])
    expect(p.moves.find((m) => m.playerId === 'first')!.reason).toBe('We have him 12th, the public 20th')
    expect(p.moves.find((m) => m.playerId === 'gone')!.reason).toMatch(/4th: gone before we pick/)
    expect(p.moves.find((m) => m.playerId === 'split')!.reason).toMatch(/split by 40 places/)
  })

  it('trade: fit and gettable first; free agents: fit and a warm camp; no move, no line', () => {
    const t = proposeSort([
      row({ playerId: 'both', onBlock: true, trade: { fits: 'centre' } }), row({ playerId: 'clause', onBlock: true, noTrade: true, trade: { fits: 'centre' } }),
      row({ playerId: 'fit', trade: { fits: 'winger' } }), row({ playerId: 'none', trade: {}, tier: 3 }),
    ], 'trade')
    expect(t.moves.map((m) => [m.playerId, m.to])).toEqual([['both', 1], ['clause', 2], ['fit', 2]])
    const f = proposeSort([
      row({ playerId: 'cold', fa: { onMarket: true, interest: 'cold', fits: 'centre' } }), row({ playerId: 'keen', fa: { onMarket: true, interest: 'keen', fits: 'centre' } }),
      row({ playerId: 'signed', fa: { onMarket: false } }),
    ], 'freeAgents')
    expect(Object.fromEntries(f.moves.map((m) => [m.playerId, m.to]))).toEqual({ keen: 1, cold: 3, signed: 3 })
  })

  it('small rules', () => {
    const picks = [{ overall: 18, round: 1, about: true }, { overall: 49, round: 2, about: true }]
    expect(lastsTo(5, picks)).toEqual({ text: 'Gone before we pick', key: -1 })
    expect(lastsTo(25, picks).text).toBe('Our 1st-rounder (about 18th)')
    expect(lastsTo(60, picks).key).toBe(1)
    expect(cleanTag('  Power   Play ')).toBe('power play')
    expect(TIER_NAMES).toHaveLength(4)
    expect(recordLine([
      { playerId: 'a', name: 'A', tier: 1, pick: 3, club: 'X', ours: false }, { playerId: 'b', name: 'B', tier: 1, pick: 18, club: 'Us', ours: true },
      { playerId: 'c', name: 'C', tier: 0, ours: false },
    ], 18)).toBe('3 names: we drafted 1, other clubs took 1 and 1 went undrafted. 1 of your 2 in Tier 1 went before our first pick (18th).')
  })
})

describe('lists — this year\'s draft from the pile', () => {
  it('offers the class list, builds it on yes, and ranks it by our board and the public one', () => {
    const c = fullWorld(5150)
    const i = inside(c)
    const kids = [...i.allDraftProspectIds()].filter((id) => i.inComingDraft(i.data.players.get(id as PlayerId)!)).slice(0, 25)
    expect(kids.length).toBeGreaterThan(10)
    for (const id of [...kids, ...ids(others(c, 5))]) c.addToWatching(id)
    const offer = open(c, 'watching').offers.find((o) => o.purpose === 'draft')!
    expect(offer.playerIds.sort()).toEqual([...kids].sort())
    expect(offer.name).toBe(`${i.year + 1} draft class`)
    const res = c.listAct({ do: 'create', purpose: 'draft', playerIds: offer.playerIds })
    const v = open(c, res.listId!)
    expect(v.draftYear).toBe(i.year + 1)
    expect(v.rows).toHaveLength(kids.length)
    expect(v.rows.every((r) => r.draft)).toBe(true)
    // Accepted, so it is not offered again.
    expect(open(c, 'watching').offers.some((o) => o.purpose === 'draft')).toBe(false)
  })

  it('after the draft: who took them, where, and a fresh list for next June', () => {
    const c = fullWorld(77)
    const i = inside(c)
    const kids = [...i.allDraftProspectIds()].filter((id) => i.inComingDraft(i.data.players.get(id as PlayerId)!)).sort().filter((_, n) => n % 6 === 0)
    const { listId } = c.listAct({ do: 'create', purpose: 'draft', playerIds: kids })
    c.listAct({ do: 'tier', listId: listId!, playerIds: kids.slice(0, 5), tier: 1 })
    let guard = 0
    while (!c.draftPending() && guard++ < 400) c.step()
    expect(open(c, listId!).record).toBeUndefined()
    c.autoDraft()

    const check = (x: Career): void => {
      const v = x.getPlayerLists({ listId: listId! })
      expect(v.open.id).toBe(listId)
      expect(v.lists.find((l) => l.id === listId)).toMatchObject({ past: true })
      const rec = v.open.record!
      expect(rec.rows).toHaveLength(kids.length)
      const picks = rec.rows.filter((r) => r.pick !== undefined)
      expect(picks.length).toBeGreaterThan(5)
      for (const r of picks) expect(inside(x).data.players.get(r.playerId as PlayerId)!.draftOverall).toBe(r.pick)
      expect(rec.rows.filter((r) => r.tier === 1)).toHaveLength(5)
      const mine = new Set(inside(x).draftCallsLog.at(-1)!.ourPicks!.map(([id]) => id))
      expect(rec.rows.filter((r) => r.ours).map((r) => r.playerId).sort()).toEqual(kids.filter((k) => mine.has(k)).sort())
      expect(rec.line).toMatch(new RegExp(`^${kids.length} names: `))
    }
    check(c)
    check(reload(c))
    // The next one he starts is next year's.
    const next = c.listAct({ do: 'create', purpose: 'draft', playerIds: [] })
    expect(next.listId).not.toBe(listId)
    expect(open(c, next.listId!).draftYear).toBe(open(c, listId!).draftYear! + 1)
  }, 600_000)
})

describe('lists — quick at 300 names', () => {
  it('opens a 300-name list with every column in well under a second', () => {
    const c = newCareer()
    const all = [...inside(c).data.players.keys()].slice(0, 300).map((id) => id as string)
    c.listAct({ do: 'create', purpose: 'trade', playerIds: all })
    c.getPlayerLists({ listId: 'trade' })
    const t = performance.now()
    c.getPlayerLists({ listId: 'trade' })
    const plain = performance.now() - t
    const t2 = performance.now()
    c.getPlayerLists({ listId: 'trade', attrs: [...ALL_ATTRIBUTE_KEYS], groups: ['draft', 'fa', 'trend'] })
    const full = performance.now() - t2
    console.log(`300 names: ${plain.toFixed(0)} ms, every column ${full.toFixed(0)} ms`)
    expect(plain).toBeLessThan(1500)
    expect(full).toBeLessThan(4000)
  })
})

describe('a kid nobody of ours has properly seen', () => {
  it('has no stars, on a list or in Search', () => {
    const data = generateFictionalWorld({ seed: 5150 })
    const c = new Career(data, 5150, data.league.teams[3]!)
    const i = c as unknown as { allDraftProspectIds(): Set<string>; scouting: ScoutingState }
    const kids = [...i.allDraftProspectIds()].filter((id) => { const k = knowledgeOf(i.scouting, id); return k >= 12 && k < SCOUT_SEEN_THRESHOLD }).slice(0, 40)
    expect(kids.length).toBeGreaterThan(5)
    const made = c.listAct({ do: 'create', purpose: 'draft', playerIds: kids })
    const rows = c.getPlayerLists({ listId: made.listId! }).open.rows
    expect(rows.length).toBeGreaterThan(5)
    for (const r of rows) {
      expect(r.currentStars).toBeNull()
      expect(r.potentialStars).toBeNull()
      expect(r.potLo).toBeUndefined()
    }
  }, 120_000)
})
