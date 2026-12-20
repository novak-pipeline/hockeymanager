import { describe, expect, it } from 'vitest'
import { emptyChronicle, recordEvent, recordDraftProvenance, recordAcquisition, provenanceOf } from './chronicle'
import { buildTradeTree, treeVerdict, type TreeInputs, type TreePlayer, type TreeSeasonLine } from './tradeTree'
import { tradeTreeView, pickWords, bestBranchLine } from './tradeTreeWords'

const line = (season: number, teamId: string, gp: number, goals: number, assists: number, wins = 0): TreeSeasonLine => ({ season, teamId, gp, goals, assists, wins })

function world() {
  const ch = emptyChronicle()
  const players = new Map<string, TreePlayer>()
  const owners = new Map<string, string>()
  const inputs = (liveSeason: number | null = null): TreeInputs => ({
    events: ch.events,
    provenance: (id) => provenanceOf(ch, id),
    player: (id) => players.get(id) ?? null,
    live: () => null,
    liveSeason,
    pickOwner: (ref) => owners.get(ref) ?? null,
  })
  return { ch, players, owners, inputs }
}

describe('buildTradeTree', () => {
  it('follows a player flipped on, and a pick used on a man who then plays', () => {
    const { ch, players, inputs } = world()
    // Summer 2026: BOS send Smith to TOR for TOR's 2027 1st.
    const d1 = recordEvent(ch, {
      year: 2026, day: 0, kind: 'trade', teamIds: ['BOS', 'TOR'], playerIds: ['smith'], headline: 'BOS trade C Smith to TOR for 2027 R1 (TOR)',
      details: { assetsOut: [{ kind: 'player', playerId: 'smith', label: 'C Smith' }], assetsIn: [{ kind: 'pick', pickRef: '2027-R1-TOR', label: '2027 R1 (TOR)' }] },
      userInvolved: true,
    })
    recordAcquisition(ch, { playerId: 'smith', teamId: 'TOR', year: 2026, via: 'trade', fromTeamId: 'BOS', eventId: d1.id })
    // During 2027-28, TOR flip Smith to CHI for Jones.
    const d2 = recordEvent(ch, {
      year: 2027, day: 40, kind: 'trade', teamIds: ['TOR', 'CHI'], playerIds: ['smith', 'jones'], headline: 'TOR trade C Smith to CHI for D Jones',
      details: { assetsOut: [{ kind: 'player', playerId: 'smith', label: 'C Smith' }], assetsIn: [{ kind: 'player', playerId: 'jones', label: 'D Jones' }] },
      userInvolved: false,
    })
    recordAcquisition(ch, { playerId: 'smith', teamId: 'CHI', year: 2027, via: 'trade', fromTeamId: 'TOR', eventId: d2.id })
    recordAcquisition(ch, { playerId: 'jones', teamId: 'TOR', year: 2027, via: 'trade', fromTeamId: 'CHI', eventId: d2.id })
    // BOS use the pick (draft held in the 2026 summer cycle, year 2027 picks).
    const dp = recordEvent(ch, {
      year: 2026, day: 0, kind: 'draftPick', teamIds: ['BOS'], playerIds: ['kid'], headline: 'BOS select C Kid (R1, #9)',
      details: { round: 1, overallPick: 9, viaTradeEventId: d1.id }, userInvolved: true,
    })
    recordDraftProvenance(ch, { playerId: 'kid', teamId: 'BOS', year: 2027, round: 1, overallPick: 9, eventId: dp.id })
    players.set('smith', { id: 'smith', name: 'Sam Smith', position: 'C', currentTeamId: 'CHI', seasons: [line(2026, 'BOS', 80, 20, 30), line(2027, 'CHI', 78, 25, 25), line(2028, 'CHI', 80, 22, 20)] })
    players.set('jones', { id: 'jones', name: 'Dan Jones', position: 'D', currentTeamId: 'TOR', seasons: [line(2027, 'TOR', 70, 5, 20), line(2028, 'TOR', 82, 6, 30)] })
    players.set('kid', { id: 'kid', name: 'Kid Prospect', position: 'C', currentTeamId: 'BOS', seasons: [line(2028, 'BOS', 60, 15, 15)] })

    const tree = buildTradeTree(inputs(), d1.id)!
    const [bos, tor] = tree.sides
    // BOS got the pick → Kid: 30 points in his one season.
    expect(bos.received[0]!.outcome).toBe('pickUsed')
    expect(bos.received[0]!.drafted!.label).toBe('Kid Prospect')
    expect(bos.totals.points).toBe(30)
    // TOR got Smith: his 2027 line is filed under CHI (traded mid-season), so TOR count nothing
    // from Smith, then Jones from the season AFTER the in-season flip (2028 only: 36 points).
    const smith = tor.received[0]!
    expect(smith.outcome).toBe('tradedOn')
    expect(smith.own.points).toBe(0)
    expect(smith.next!.received[0]!.label).toBe('Dan Jones')
    expect(smith.next!.received[0]!.own.points).toBe(36)
    expect(tor.totals.points).toBe(36)
    expect(tor.depth).toBe(1)
    expect(treeVerdict(tree)).toBe('early')

    const names = { abbr: (t: string) => t, name: (t: string) => `${t} club` }
    const view = tradeTreeView(tree, names)
    expect(view.sides[0]!.nodes[0]!.label).toBe("TOR's 2027 first-round pick")
    expect(view.sides[0]!.nodes[0]!.line).toBe('Used at No. 9 in 2027 on Kid Prospect.')
    expect(view.sides[1]!.nodes[0]!.via).toBe('TOR got back:')
    expect(JSON.stringify(view)).not.toMatch(/undefined|NaN/)
    expect(bestBranchLine(tree, 1, names)).toBe("Dan Jones (came back for Sam Smith): 36 points in 82 games for TOR.")
  })

  it('an unused pick still on the books is "held"', () => {
    const { ch, owners, inputs } = world()
    const d = recordEvent(ch, {
      year: 2026, day: 10, kind: 'trade', teamIds: ['A', 'B'], headline: 'x',
      details: { assetsOut: [{ kind: 'pick', pickRef: '2029-R2-A', label: '2029 R2 (A)' }], assetsIn: [] }, userInvolved: false,
    })
    owners.set('2029-R2-A', 'B')
    const tree = buildTradeTree(inputs(), d.id)!
    expect(tree.sides[1].received[0]!.outcome).toBe('pickHeld')
    expect(tree.sides[1].stillHeld).toBe(1)
  })

  it('a summer deal counts the next season; production stops when he leaves', () => {
    const { ch, players, inputs } = world()
    const d = recordEvent(ch, {
      year: 2026, day: 0, kind: 'trade', teamIds: ['A', 'B'], playerIds: ['p'], headline: 'x',
      details: { assetsOut: [{ kind: 'player', playerId: 'p', label: 'W P' }], assetsIn: [] }, userInvolved: false,
    })
    recordAcquisition(ch, { playerId: 'p', teamId: 'B', year: 2026, via: 'trade', fromTeamId: 'A', eventId: d.id })
    recordAcquisition(ch, { playerId: 'p', teamId: 'C', year: 2028, via: 'signing', fromTeamId: 'B' })
    // 2026 line is A's (he finished there); 2027, 2028 at B; 2030 back at B much later must not count.
    players.set('p', { id: 'p', name: 'Pat', position: 'W', currentTeamId: 'B', seasons: [line(2026, 'A', 80, 10, 10), line(2027, 'B', 80, 20, 20), line(2028, 'B', 80, 15, 15), line(2029, 'C', 80, 1, 1), line(2030, 'B', 50, 9, 9)] })
    const n = buildTradeTree(inputs(), d.id)!.sides[1].received[0]!
    expect(n.outcome).toBe('left')
    expect(n.leftTo).toBe('C')
    expect(n.own).toEqual({ gp: 160, points: 70, wins: 0 })
  })
})

describe('pickWords', () => {
  it('reads a pick like a fan', () => {
    expect(pickWords('2028 R1 (PHI)')).toBe("PHI's 2028 first-round pick")
    expect(pickWords('2030 R3 (FLA)')).toBe("FLA's 2030 third-round pick")
    expect(pickWords('C Smith')).toBe('C Smith')
  })
})
