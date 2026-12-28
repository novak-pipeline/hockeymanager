import { describe, expect, it } from 'vitest'
import { buildPlayerActions, type PlayerActionSubject } from './playerActions'
import type { PlayerActionFacts } from '../../engine/career/views'
import { balanceColumns } from './profileLayout'
import { readRecentForm } from './recentForm'
import type { PlayerGameLogEntry } from '../../engine/career/views'

function facts(over: Partial<PlayerActionFacts> = {}): PlayerActionFacts {
  return {
    phase: 'regularSeason',
    tradingOpen: true,
    onNhlRoster: false,
    onFarm: false,
    freeAgent: false,
    draftProspect: false,
    contractTalks: null,
    needsWaivers: false,
    buyoutOpen: false,
    ...over,
  }
}

function subject(over: Partial<PlayerActionSubject> = {}): PlayerActionSubject {
  return {
    playerId: 'p1',
    name: 'Sam Poulin',
    position: 'C',
    teamId: 't1',
    isOwn: false,
    watched: false,
    profileContract: null,
    actionFacts: facts(),
    ...over,
  }
}

const ids = (s: PlayerActionSubject, onProfile = true): string[] => buildPlayerActions(s, { onProfile }).map((a) => a.id)
const get = (s: PlayerActionSubject, id: string) => buildPlayerActions(s, { onProfile: true }).find((a) => a.id === id)

describe('the club one level under the farm', () => {
  it('names the club going down, says why when he can not go, and offers the way back', () => {
    const farm = (lowerFarm: NonNullable<PlayerActionFacts['lowerFarm']>, onFarm = true): PlayerActionSubject => subject({ isOwn: true, actionFacts: facts({ onFarm, lowerFarm }) })
    expect(get(farm({ club: 'Boxcar Junction Hobos', there: false, open: true }), 'sendLower')).toMatchObject({ label: 'Send to Boxcar Junction Hobos' })
    expect(get(farm({ club: 'Hobos', there: false, open: false, reason: 'He is hurt' }), 'sendLower')?.disabledReason).toBe('He is hurt')
    const there = farm({ club: 'Hobos', there: true, open: true }, false)
    expect(ids(there)).toContain('recallLower')
    expect(ids(there)).not.toContain('sendLower')
    expect(ids(subject())).not.toContain('sendLower')
  })
})

describe('a retired man', () => {
  const open = (over: Partial<NonNullable<PlayerActionSubject['retiree']>> = {}): NonNullable<PlayerActionSubject['retiree']> => ({
    lastSeason: '2030-31', wants: 'Wants to coach', reason: 'He wants to coach.',
    status: 'open', onYourStaff: false,
    roles: [{ role: 'assistantCoach', label: 'Assistant coach' }],
    ...over,
  })

  it('shows staff routes and nothing else', () => {
    const s = subject({ teamId: null, retiree: open(), actionFacts: facts({ freeAgent: true, contractTalks: 'freeAgent', tradePartnerId: 't9' }) })
    expect(ids(s)).toEqual(['compare', 'staffJob'])
    expect(ids(s, false)).toEqual(['viewProfile', 'staffJob'])
    expect(get(s, 'staffJob')?.submenu).toBe('staffJob')
    expect(get(s, 'staffJob')?.disabledReason).toBeUndefined()
  })

  it('says so when he is done with the game', () => {
    const s = subject({ teamId: null, retiree: open({ status: 'out', roles: [] }) })
    expect(get(s, 'staffJob')?.disabledReason).toBe('He is done with the game')
  })

  it('says where he works when someone has hired him', () => {
    const elsewhere = subject({ teamId: null, retiree: open({ status: 'hired', job: 'Scout, Test City', roles: [] }) })
    expect(get(elsewhere, 'staffJob')?.disabledReason).toBe('He works as Scout, Test City')
    const mine = subject({ teamId: null, retiree: open({ status: 'hired', job: 'Scout, Test City', onYourStaff: true, roles: [] }) })
    expect(get(mine, 'staffJob')?.disabledReason).toBe('He is on your staff')
  })
})

describe('an unsigned draft pick', () => {
  it('gets the offer and none of the NHL-roster dials', () => {
    const list = ids(subject({
      isOwn: true, unsignedPick: true, teamId: null,
      actionFacts: facts({ contractTalks: 'entryLevel', entryLevel: { open: true, rightsHeld: true, signed: false, leftUnsigned: true } }),
    }))
    expect(list).toContain('contract')
    expect(list).not.toContain('squadRole')
    expect(list).not.toContain('tradeStatus')
    expect(list).not.toContain('sendDown')
    expect(list).not.toContain('captain')
  })
})

describe('entry-level action', () => {
  const elc = (o: Partial<NonNullable<PlayerActionFacts['entryLevel']>> = {}): NonNullable<PlayerActionFacts['entryLevel']> =>
    ({ open: true, rightsHeld: true, signed: false, leftUnsigned: false, ...o })

  it('offers a prospect we hold the deal, and the AGM route', () => {
    const s = subject({ isOwn: true, actionFacts: facts({ contractTalks: 'entryLevel', entryLevel: elc() }) })
    expect(get(s, 'contract')?.label).toBe('Offer entry-level contract…')
    expect(get(s, 'contract')?.disabledReason).toBeUndefined()
    expect(get(s, 'elcLeave')?.label).toBe('Tell the AGM to leave him')
  })

  it('shows why it is shut', () => {
    const s = subject({ isOwn: true, actionFacts: facts({ entryLevel: elc({ open: false, reason: 'Under contract in Europe until the summer' }) }) })
    expect(get(s, 'contract')?.disabledReason).toBe('Under contract in Europe until the summer')
  })

  it('stops asking once he has signed', () => {
    const s = subject({ isOwn: true, actionFacts: facts({ entryLevel: elc({ open: false, signed: true, reason: 'Already signed to his entry-level deal' }) }) })
    expect(get(s, 'contract')?.disabledReason).toContain('Already signed')
    expect(get(s, 'elcLeave')).toBeUndefined()
  })

  it('a free man gets the deal with no rights route', () => {
    const s = subject({ actionFacts: facts({ entryLevel: elc({ rightsHeld: false }) }) })
    expect(get(s, 'contract')?.label).toBe('Offer entry-level contract…')
    expect(get(s, 'elcLeave')).toBeUndefined()
  })

  it('a no-move clause shuts the send-down', () => {
    const s = subject({ isOwn: true, actionFacts: facts({ onNhlRoster: true, noMove: true }) })
    expect(get(s, 'sendDown')?.disabledReason).toBe('He holds a no-move clause')
  })
})

describe('buildPlayerActions gating', () => {
  it('own NHL skater gets the GM moves, not the scouting ones', () => {
    const s = subject({ isOwn: true, actionFacts: facts({ onNhlRoster: true }) })
    const list = ids(s)
    for (const id of ['shopTrade', 'tradeStatus', 'sendDown', 'squadRole', 'captain', 'alternate', 'trainingFocus', 'meeting', 'watch']) {
      expect(list).toContain(id)
    }
    expect(list).not.toContain('makeOffer')
    expect(list).not.toContain('shortlist')
    expect(list).not.toContain('recall')
    expect(list).not.toContain('viewProfile')
  })

  it('trade moves are disabled with the reason once trading shuts', () => {
    const own = subject({ isOwn: true, actionFacts: facts({ onNhlRoster: true, tradingOpen: false, tradeClosedReason: 'The trade deadline has passed' }) })
    expect(get(own, 'shopTrade')?.disabledReason).toBe('The trade deadline has passed')
    const other = subject({ actionFacts: facts({ tradePartnerId: 't9', tradingOpen: false, tradeClosedReason: 'The trade deadline has passed' }) })
    expect(get(other, 'makeOffer')?.disabledReason).toBe('The trade deadline has passed')
  })

  it("another club's player: make an offer, shortlist, scout; no roster moves", () => {
    const s = subject({ actionFacts: facts({ tradePartnerId: 't9' }) })
    const list = ids(s)
    expect(list).toEqual(expect.arrayContaining(['makeOffer', 'askAbout', 'shortlist', 'scout', 'watch', 'compare']))
    for (const id of ['shopTrade', 'sendDown', 'recall', 'squadRole', 'captain', 'trainingFocus', 'buyout', 'contract']) {
      expect(list).not.toContain(id)
    }
    expect(get(s, 'makeOffer')?.disabledReason).toBeUndefined()
  })

  it('free agent: offer a contract when talks can open, disabled with reason when not', () => {
    const open = subject({ teamId: null, actionFacts: facts({ freeAgent: true, contractTalks: 'freeAgent' }) })
    expect(get(open, 'contract')?.label).toBe('Offer a contract…')
    expect(get(open, 'contract')?.disabledReason).toBeUndefined()
    expect(ids(open)).not.toContain('makeOffer')
    const shut = subject({ teamId: null, actionFacts: facts({ phase: 'playoffs', freeAgent: true, contractTalks: null, contractTalksReason: 'Free agents can sign once the playoffs end' }) })
    expect(get(shut, 'contract')?.disabledReason).toBe('Free agents can sign once the playoffs end')
  })

  it('farm player: call up, not send down; no captaincy', () => {
    const s = subject({ isOwn: true, actionFacts: facts({ onFarm: true }) })
    expect(ids(s)).toContain('recall')
    expect(ids(s)).not.toContain('sendDown')
    expect(ids(s)).not.toContain('captain')
  })

  it('waiver-bound send-down is destructive (confirmed first)', () => {
    const s = subject({ isOwn: true, actionFacts: facts({ onNhlRoster: true, needsWaivers: true }) })
    expect(get(s, 'sendDown')?.destructive).toBe(true)
    const exempt = subject({ isOwn: true, actionFacts: facts({ onNhlRoster: true }) })
    expect(get(exempt, 'sendDown')?.destructive).toBeFalsy()
  })

  it('buyout only shows in the offseason, and is destructive', () => {
    const season = subject({ isOwn: true, actionFacts: facts({ onNhlRoster: true }) })
    expect(ids(season)).not.toContain('buyout')
    const summer = subject({ isOwn: true, actionFacts: facts({ phase: 'offseason', onNhlRoster: true, buyoutOpen: true }) })
    expect(get(summer, 'buyout')?.destructive).toBe(true)
    expect(get(summer, 'buyout')?.disabledReason).toBeUndefined()
    const expiring = subject({ isOwn: true, actionFacts: facts({ phase: 'offseason', onNhlRoster: true, buyoutClosedReason: 'His deal is expiring. Let him walk for free' }) })
    expect(get(expiring, 'buyout')?.disabledReason).toMatch(/expiring/)
  })

  it('goalies never get a letter', () => {
    const g = subject({ position: 'G', isOwn: true, actionFacts: facts({ onNhlRoster: true }) })
    expect(ids(g)).not.toContain('captain')
    expect(ids(g)).not.toContain('alternate')
  })

  it('captain sees "take the C off", no A option', () => {
    const c = subject({ isOwn: true, captaincy: 'C', actionFacts: facts({ onNhlRoster: true }) })
    expect(get(c, 'captain')?.label).toMatch(/Take the C/)
    expect(ids(c)).not.toContain('alternate')
  })

  it('extension talks follow the engine: open, or disabled with its reason', () => {
    const open = subject({ isOwn: true, actionFacts: facts({ onNhlRoster: true, contractTalks: 'extension' }) })
    expect(get(open, 'contract')?.disabledReason).toBeUndefined()
    const shut = subject({ isOwn: true, actionFacts: facts({ onNhlRoster: true, contractTalksReason: 'Extensions open on January 1' }) })
    expect(get(shut, 'contract')?.disabledReason).toBe('Extensions open on January 1')
  })

  it('interview: open, booked, or exhausted', () => {
    const iv = { answers: [], available: [{ id: 'q', prompt: 'x' }] } as unknown as NonNullable<PlayerActionSubject['interview']>
    expect(get(subject({ interview: iv }), 'interview')?.disabledReason).toBeUndefined()
    expect(get(subject({ interview: iv, interviewScheduled: '2027-01-07' }), 'interview')?.disabledReason).toMatch(/Booked for Jan 7/)
    const done = { answers: [], available: [] } as unknown as NonNullable<PlayerActionSubject['interview']>
    expect(get(subject({ interview: done }), 'interview')?.disabledReason).toBeTruthy()
    expect(ids(subject())).not.toContain('interview')
  })

  it('the right-click menu offers View profile; the profile itself does not', () => {
    expect(ids(subject(), false)).toContain('viewProfile')
    expect(ids(subject(), false)).not.toContain('compare')
    expect(ids(subject(), true)).not.toContain('viewProfile')
  })
})

describe('balanceColumns', () => {
  it('keeps single-home cards home and moves a flexible card to the short column', () => {
    const cols = balanceColumns([
      { key: 'a', node: 0, est: 300, cols: [0] },
      { key: 'b', node: 0, est: 600, cols: [1] },
      { key: 'c', node: 0, est: 200, cols: [2] },
      { key: 'd', node: 0, est: 150, cols: [1, 0] },
      { key: 'e', node: 0, est: 150, cols: [1, 2] },
    ])
    expect(cols.map((c) => c.map((x) => x.key))).toEqual([['a', 'd'], ['b'], ['c', 'e']])
  })
  it('renders a sink-to-bottom card last in its column', () => {
    const cols = balanceColumns([
      { key: 'chart', node: 0, est: 100, cols: [1], sinkToBottom: true },
      { key: 'attrs', node: 0, est: 300, cols: [1] },
      { key: 'season', node: 0, est: 100, cols: [1] },
    ])
    expect(cols[1]!.map((x) => x.key)).toEqual(['attrs', 'season', 'chart'])
  })
})

describe('readRecentForm', () => {
  const game = (i: number, over: Partial<PlayerGameLogEntry> = {}): PlayerGameLogEntry => ({
    gameId: `g${i}`, date: `2026-11-${String(i + 1).padStart(2, '0')}`, opponentId: 'o', opponentAbbr: 'VGK', home: true,
    gf: 3, ga: 2, goals: 0, assists: 0, plusMinus: 0, toi: 900, saves: 0, shotsAgainst: 0, goalsAgainst: 0, rating: 6.5, ...over,
  })
  it('hides under three games', () => {
    expect(readRecentForm([game(0), game(1)], false, 6.5)).toBeNull()
  })
  it('calls a skater hot only when his last five beat his season Avr', () => {
    const hot = [game(0), game(1), game(2, { rating: 7.5, goals: 1 }), game(3, { rating: 7.4, assists: 2 }), game(4, { rating: 7.2 })]
    const r = readRecentForm(hot, false, 6.5)!
    expect(r.trend).toBe('hot')
    expect(r.line).toBe('Rated 7.0 over his last 5, 3 pts (1 G)')
    expect(readRecentForm([game(0), game(1), game(2)], false, 6.5)!.trend).toBe('steady')
    expect(readRecentForm([game(0, { rating: 5.6 }), game(1, { rating: 5.7 }), game(2, { rating: 5.8 })], false, 6.5)!.trend).toBe('cold')
  })
  it('goalies chart save% and skip games with no shots', () => {
    const gs = [0, 1, 2, 3].map((i) => game(i, { shotsAgainst: 30, saves: 28, goalsAgainst: 2 }))
    gs.push(game(4, { shotsAgainst: 0, saves: 0 }))
    const r = readRecentForm(gs, true, 0.905)!
    expect(r.points).toHaveLength(4)
    expect(r.trend).toBe('hot')
    expect(r.line).toBe('.933 over his last 4, 8 goals against')
  })
})

describe('camp tryout invite (item K)', () => {
  const fa = (campInvite: NonNullable<PlayerActionFacts['campInvite']>): PlayerActionSubject =>
    subject({ teamId: null, actionFacts: facts({ freeAgent: true, contractTalks: 'freeAgent', phase: 'offseason', campInvite }) })

  it('offers an unsigned free agent a tryout, in the menu and on the profile', () => {
    const s = fa({ invited: false, open: true, kind: 'pro' })
    expect(ids(s)).toContain('campInvite')
    expect(ids(s, false)).toContain('campInvite')
    expect(get(s, 'campInvite')?.label).toBe('Invite to camp (tryout)')
    expect(get(s, 'campInvite')?.hint).toMatch(/professional tryout/)
    expect(get(fa({ invited: false, open: true, kind: 'amateur' }), 'campInvite')?.hint).toMatch(/entry-level/)
  })

  it('says why it is shut, and offers the withdrawal once invited', () => {
    expect(get(fa({ invited: false, open: false, kind: 'pro', reason: 'His agent says no' }), 'campInvite')?.disabledReason).toBe('His agent says no')
    expect(get(fa({ invited: true, open: true, kind: 'pro' }), 'campInvite')?.label).toBe('Withdraw camp invite')
  })

  it('is absent for a man the engine gives no tryout facts', () => {
    expect(ids(subject({ actionFacts: facts({ freeAgent: true }) }))).not.toContain('campInvite')
  })
})
