/**
 * TRADE TREES — what every asset in a deal became (docs/CHRONICLE.md).
 *
 * From the chronicle alone: a player stays and plays, is flipped in a later
 * deal (whose return hangs off him as a branch), walks, or retires; a pick is
 * still held, is flipped, or is used, and the man drafted with it becomes a
 * branch of his own. Every number is the production for the club that held
 * the asset, counted only in seasons it can be sure of.
 *
 * Pure + deterministic. Career hands in accessors over live state.
 *
 * Counting rule (p.stats keeps one line per season, filed under the club he
 * belongs to at the rollover, after the summer's moves): a deal counts from
 * the season after its year. Summer deals carry the year of the season just
 * played, and an in-season deal's season mixes both clubs. The words say "since" only for what this
 * counts, so an in-season trade undercounts a little and never overcounts.
 */
import type { ChronicleAsset, ChronicleEvent, PlayerProvenance } from './chronicle'

export interface TreeSeasonLine {
  season: number
  teamId: string
  gp: number
  goals: number
  assists: number
  wins: number
}

export interface TreePlayer {
  id: string
  name: string
  position: string
  retiredYear?: number
  /** The NHL club whose books he is on today (null: none). */
  currentTeamId: string | null
  /** Archived NHL season lines. */
  seasons: TreeSeasonLine[]
}

export interface TreeInputs {
  /** The chronicle's events, oldest first. */
  events: ChronicleEvent[]
  provenance: (playerId: string) => PlayerProvenance | null
  player: (playerId: string) => TreePlayer | null
  /** This season's live line, while a season is being played. */
  live: (playerId: string) => { teamId: string | null; gp: number; goals: number; assists: number; wins: number } | null
  /** The season being played now (live lines belong to it), or null in the summer. */
  liveSeason: number | null
  /** Is a pick (by its ref) still on some club's books, and whose? */
  pickOwner: (pickRef: string) => string | null
}

export type TreeOutcome = 'stayed' | 'tradedOn' | 'left' | 'retired' | 'pickHeld' | 'pickUsed' | 'pickGone'

export interface TreeTotals {
  gp: number
  points: number
  wins: number
}

export interface TreeNode {
  kind: 'player' | 'pick'
  label: string
  playerId?: string
  position?: string
  /** The club holding this asset in this branch. */
  holderTeamId: string
  outcome: TreeOutcome
  /** Production for the holder in the window this branch covers. */
  own: TreeTotals
  /** Seasons counted. */
  seasons: number
  /** The same production season by season (points, and two a goalie win). */
  bySeason?: Array<{ season: number; value: number }>
  /** pickUsed: the man taken with it (his own node, which may branch again). */
  drafted?: TreeNode & { overall?: number; round?: number; draftYear?: number }
  /** tradedOn: the deal he (or the pick) went out in, and what came back. */
  next?: { eventId: string; year: number; day: number; partnerId: string; received: TreeNode[] }
  /** left: where he went. */
  leftTo?: string
  /** Year the branch closed (traded on, left, retired). */
  exitYear?: number
}

export interface TreeSide {
  teamId: string
  received: TreeNode[]
  /** Everything every branch on this side produced for this club. */
  totals: TreeTotals
  /** Assets on this side still with the club today (players and unused picks). */
  stillHeld: number
  /** Deepest flip chain on this side (0 = nothing flipped). */
  depth: number
}

export interface TradeTree {
  eventId: string
  year: number
  day: number
  headline: string
  userInvolved: boolean
  sides: [TreeSide, TreeSide]
}

const MAX_DEPTH = 4

function sideAssets(ev: ChronicleEvent, teamId: string, giving: boolean): ChronicleAsset[] {
  const a = ev.teamIds[0] === teamId
  const out = a ? ev.details?.assetsOut : ev.details?.assetsIn
  const inn = a ? ev.details?.assetsIn : ev.details?.assetsOut
  return (giving ? out : inn) ?? []
}

function emptyTotals(): TreeTotals { return { gp: 0, points: 0, wins: 0 } }

function addTotals(a: TreeTotals, b: TreeTotals): void {
  a.gp += b.gp; a.points += b.points; a.wins += b.wins
}

/** A season counts for a stint that began with `start` (a deal or a draft):
 *  only seasons after the deal's year. A summer deal is made in the offseason
 *  of the season just played (same year), and an in-season deal splits its
 *  season between two clubs. */
function countsFrom(season: number, start: { year: number; day: number }): boolean {
  return season > start.year
}

export function buildTradeTree(inp: TreeInputs, eventId: string): TradeTree | null {
  const idx = inp.events.findIndex((e) => e.id === eventId)
  const ev = idx >= 0 ? inp.events[idx]! : null
  if (!ev || ev.kind !== 'trade' || ev.teamIds.length < 2) return null
  const index = new Map(inp.events.map((e, i) => [e.id, i] as const))

  /** The first later trade where `teamId` sends this asset out. */
  const nextOut = (fromIdx: number, teamId: string, match: (a: ChronicleAsset) => boolean): ChronicleEvent | null => {
    for (let i = fromIdx + 1; i < inp.events.length; i++) {
      const e = inp.events[i]!
      if (e.kind !== 'trade' || !e.teamIds.includes(teamId)) continue
      if (sideAssets(e, teamId, true).some(match)) return e
    }
    return null
  }

  const production = (p: TreePlayer, teamId: string, start: { year: number; day: number }, endYear: number | null): { t: TreeTotals; seasons: number; by: Array<{ season: number; value: number }> } => {
    const t = emptyTotals()
    const by: Array<{ season: number; value: number }> = []
    let seasons = 0
    for (const s of p.seasons) {
      if (s.teamId !== teamId || !countsFrom(s.season, start)) continue
      if (endYear !== null && s.season > endYear) continue
      t.gp += s.gp; t.points += s.goals + s.assists; t.wins += s.wins
      if (s.gp > 0) { seasons++; by.push({ season: s.season, value: s.goals + s.assists + 2 * s.wins }) }
    }
    if (inp.liveSeason !== null && endYear === null && countsFrom(inp.liveSeason, start) && !p.seasons.some((s) => s.season === inp.liveSeason)) {
      const l = inp.live(p.id)
      if (l && l.teamId === teamId && l.gp > 0) {
        t.gp += l.gp; t.points += l.goals + l.assists; t.wins += l.wins
        seasons++
        by.push({ season: inp.liveSeason, value: l.goals + l.assists + 2 * l.wins })
      }
    }
    return { t, seasons, by }
  }

  const playerNode = (playerId: string, label: string, teamId: string, startIdx: number, start: { year: number; day: number }, depth: number): TreeNode => {
    const p = inp.player(playerId)
    const flip = nextOut(startIdx, teamId, (a) => a.kind === 'player' && a.playerId === playerId)
    // Left another way: a later change of organisation away from this club.
    const prov = inp.provenance(playerId)
    let leftTo: string | undefined
    let leftYear: number | undefined
    if (!flip && prov) {
      const later = prov.acquisitions.filter((a) => a.via !== 'trade' && a.teamId !== teamId &&
        (a.year > start.year || (a.year === start.year && a.eventId !== undefined && (index.get(a.eventId) ?? -1) > startIdx)))
      const first = later.sort((a, b) => a.year - b.year)[0]
      if (first) { leftTo = first.teamId; leftYear = first.year }
    }
    const endYear = flip ? flip.year : leftYear ?? (p?.retiredYear ?? null)
    const prod = p ? production(p, teamId, start, endYear) : { t: emptyTotals(), seasons: 0, by: [] }
    const node: TreeNode = {
      kind: 'player', label: p?.name ?? label, playerId, ...(p ? { position: p.position } : {}),
      holderTeamId: teamId, outcome: 'stayed', own: prod.t, seasons: prod.seasons, bySeason: prod.by,
    }
    if (flip && depth < MAX_DEPTH) {
      const partner = flip.teamIds.find((t) => t !== teamId) ?? ''
      node.outcome = 'tradedOn'
      node.exitYear = flip.year
      node.next = {
        eventId: flip.id, year: flip.year, day: flip.day, partnerId: partner,
        received: sideAssets(flip, teamId, false).map((a) => assetNode(a, teamId, index.get(flip.id)!, { year: flip.year, day: flip.day }, depth + 1, flip.id)),
      }
    } else if (flip) {
      node.outcome = 'tradedOn'
      node.exitYear = flip.year
    } else if (leftTo) {
      node.outcome = 'left'; node.leftTo = leftTo; node.exitYear = leftYear!
    } else if (p?.retiredYear !== undefined) {
      node.outcome = 'retired'; node.exitYear = p.retiredYear
    } else if (p && p.currentTeamId !== teamId) {
      // Gone without a chronicled move (waivers, an unchronicled release): say no more than "left".
      node.outcome = 'left'
      if (p.currentTeamId) node.leftTo = p.currentTeamId
    }
    return node
  }

  const assetNode = (a: ChronicleAsset, teamId: string, startIdx: number, start: { year: number; day: number }, depth: number, viaEventId: string): TreeNode => {
    if (a.kind === 'player' && a.playerId) return playerNode(a.playerId, a.label, teamId, startIdx, start, depth)
    const ref = a.pickRef ?? ''
    const node: TreeNode = { kind: 'pick', label: a.label, holderTeamId: teamId, outcome: 'pickGone', own: emptyTotals(), seasons: 0 }
    if (!ref) return node
    const flip = nextOut(startIdx, teamId, (x) => x.kind === 'pick' && x.pickRef === ref)
    if (flip) {
      node.outcome = 'tradedOn'
      node.exitYear = flip.year
      if (depth < MAX_DEPTH) {
        node.next = {
          eventId: flip.id, year: flip.year, day: flip.day, partnerId: flip.teamIds.find((t) => t !== teamId) ?? '',
          received: sideAssets(flip, teamId, false).map((x) => assetNode(x, teamId, index.get(flip.id)!, { year: flip.year, day: flip.day }, depth + 1, flip.id)),
        }
      }
      return node
    }
    const [y, r] = ref.split('-')
    const refYear = Number(y)
    const refRound = Number((r ?? '').replace(/^R/, ''))
    // Used: the selection the chronicle linked to the deal that brought it here.
    for (let i = startIdx + 1; i < inp.events.length; i++) {
      const e = inp.events[i]!
      if (e.kind !== 'draftPick' || e.teamIds[0] !== teamId || e.details?.viaTradeEventId !== viaEventId) continue
      if (e.details?.round !== refRound) continue
      const pid = e.playerIds[0]
      if (!pid) continue
      const pv = inp.provenance(pid)
      if (pv && pv.draftYear !== undefined && pv.draftYear !== refYear) continue
      node.outcome = 'pickUsed'
      const man = playerNode(pid, pid, teamId, i, { year: e.year, day: 0 }, depth + 1)
      node.drafted = { ...man, ...(e.details?.overallPick ? { overall: e.details.overallPick } : {}), round: refRound, draftYear: refYear }
      return node
    }
    if (inp.pickOwner(ref) === teamId) node.outcome = 'pickHeld'
    return node
  }

  const side = (teamId: string): TreeSide => {
    const received = sideAssets(ev, teamId, false).map((a) => assetNode(a, teamId, idx, { year: ev.year, day: ev.day }, 0, ev.id))
    const totals = emptyTotals()
    let stillHeld = 0
    let depth = 0
    const walk = (n: TreeNode, d: number): void => {
      addTotals(totals, n.own)
      if (n.outcome === 'stayed' || n.outcome === 'pickHeld') stillHeld++
      if (n.drafted) walk(n.drafted, d)
      if (n.next) {
        depth = Math.max(depth, d + 1)
        for (const c of n.next.received) walk(c, d + 1)
      }
    }
    for (const n of received) walk(n, 0)
    return { teamId, received, totals, stillHeld, depth }
  }

  return {
    eventId: ev.id, year: ev.year, day: ev.day, headline: ev.headline, userInvolved: ev.userInvolved,
    sides: [side(ev.teamIds[0]!), side(ev.teamIds[1]!)],
  }
}

/** One number to weigh a side by: points, and a goalie's wins at two apiece. */
export function treeWeight(t: TreeTotals): number {
  return t.points + 2 * t.wins
}

export type TreeVerdict = 'even' | 'aWon' | 'bWon' | 'early'

/**
 * Who has had the better of it, on what the branches produced. A side needs a
 * real margin (40 weight and half again the other) to have "won"; too little
 * on either side is "early".
 */
export function treeVerdict(tree: TradeTree): TreeVerdict {
  const a = treeWeight(tree.sides[0].totals)
  const b = treeWeight(tree.sides[1].totals)
  if (Math.max(a, b) < 40) return 'early'
  if (a >= b + 40 && a >= 1.5 * b) return 'aWon'
  if (b >= a + 40 && b >= 1.5 * a) return 'bWon'
  return 'even'
}
