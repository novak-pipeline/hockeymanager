/**
 * Postgame truth (gameWhy.ts): the factors come from the stream and the box
 * score, the decisive one goes the winner's way, and every line in the pools
 * renders clean (no unfilled slot, no AI tell, a number the facts hold).
 */
import { describe, expect, it } from 'vitest'
import type { GameEvent, PlayerId } from '@domain'
import type { GamePlayerStat } from '@engine/shared/outcome'
import { renderTemplate } from './contentEngine'
import { assistantRead, buildGameWhy, coachWhyLine, GAME_WHY_POOLS, reportWhyLine, spellLeads, type GameWhyInput } from './gameWhy'
import type { CounterHit } from '@engine/league/counters'

const BANNED = /\b(delve|testament|tapestry|landscape|realm|journey|navigate|underscor\w*|showcas\w*|foster\w*|bolster\w*|garner\w*|pivotal|crucial|robust|meticulous|intricate|vibrant|enduring|invaluable|seamless\w*|elevat\w*)\b|it'?s worth noting|at the end of the day|only time will tell|remains to be seen|speaks volumes|sends? a message|game-changer|not just\b/i
const UNFILLED = /\{[a-zA-Z.]+\}|undefined|NaN|\bnull\b/

const pid = (s: string): PlayerId => s as unknown as PlayerId
function stat(over: Partial<GamePlayerStat>): GamePlayerStat {
  return { playerId: pid('x'), goals: 0, assists: 0, shots: 0, penaltyMinutes: 0, toi: 900, saves: 0, shotsAgainst: 0, goalsAgainst: 0, hits: 0, blockedShots: 0, takeaways: 0, giveaways: 0, plusMinus: 0, ...over }
}

/** A night: `us` skater u1 / goalie ug; `them` skater t1 / goalie tg. */
function night(o: {
  usShots: Array<{ origin: string; danger: number; goal?: boolean; strength?: string }>
  themShots: Array<{ origin: string; danger: number; goal?: boolean; strength?: string }>
  usPens?: number
  themPens?: number
  usXg: number
  themXg: number
  userHits?: CounterHit[]
  oppHits?: CounterHit[]
}): GameWhyInput {
  const stream: GameEvent[] = []
  const push = (e: Record<string, unknown>): void => { stream.push(e as unknown as GameEvent) }
  let ug = 0
  let tg = 0
  for (const s of o.usShots) {
    push({ type: 'shot', shooter: pid('u1'), danger: s.danger, origin: s.origin, t: 1, period: 1 })
    if (s.goal) { ug++; push({ type: 'goal', scorer: pid('u1'), assists: [], strength: s.strength ?? 'ev', t: 1, period: 1 }) }
  }
  for (const s of o.themShots) {
    push({ type: 'shot', shooter: pid('t1'), danger: s.danger, origin: s.origin, t: 1, period: 1 })
    if (s.goal) { tg++; push({ type: 'goal', scorer: pid('t1'), assists: [], strength: s.strength ?? 'ev', t: 1, period: 1 }) }
  }
  for (let i = 0; i < (o.usPens ?? 0); i++) push({ type: 'penalty', player: pid('u1'), infraction: 'hooking', minutes: 2, t: 1, period: 1 })
  for (let i = 0; i < (o.themPens ?? 0); i++) push({ type: 'penalty', player: pid('t1'), infraction: 'hooking', minutes: 2, t: 1, period: 1 })
  const stats = new Map<PlayerId, GamePlayerStat>([
    [pid('u1'), stat({ playerId: pid('u1'), shots: o.usShots.length, goals: ug, xg: o.usXg })],
    [pid('t1'), stat({ playerId: pid('t1'), shots: o.themShots.length, goals: tg, xg: o.themXg })],
    [pid('ug'), stat({ playerId: pid('ug'), shotsAgainst: o.themShots.length, saves: o.themShots.length - tg, goalsAgainst: tg, xgAgainst: o.themXg })],
    [pid('tg'), stat({ playerId: pid('tg'), shotsAgainst: o.usShots.length, saves: o.usShots.length - ug, goalsAgainst: ug, xgAgainst: o.usXg })],
  ])
  return {
    stream, playerStats: stats, userIds: new Set(['u1', 'ug']), userGoals: ug, oppGoals: tg,
    name: (id) => ({ ug: 'Sam Keller', tg: 'Ilya Varga' } as Record<string, string>)[id as unknown as string] ?? 'Skater',
    isGoalie: (id) => (id as unknown as string).endsWith('g'),
    userSystem: 'lowEventTrap', oppSystem: 'speedTransition',
    userHits: o.userHits ?? [], oppHits: o.oppHits ?? [],
  }
}

const many = (n: number, origin: string, danger = 0.3): Array<{ origin: string; danger: number }> => Array.from({ length: n }, () => ({ origin, danger }))

describe('gameWhy factors', () => {
  it('a hot goalie on the other side is the reason for a loss when the chances were ours', () => {
    const inp = night({
      usShots: [...many(38, 'cycle', 0.5), { origin: 'cycle', danger: 0.8, goal: true }],
      themShots: [...many(20, 'cycle'), { origin: 'rush', danger: 0.7, goal: true }, { origin: 'rush', danger: 0.7, goal: true }],
      usXg: 4.1, themXg: 1.6,
    })
    const why = buildGameWhy(inp)
    expect(why.won).toBe(false)
    expect(why.decisive?.kind).toBe('oppGoalie')
    expect(why.decisive?.favours).toBe('them')
    const line = coachWhyLine(why, 'g1', 'Hamilton', 'Quebec')
    expect(line).toMatch(/Varga/)
    expect(line).not.toMatch(UNFILLED)
  })

  it('power-play goals after the other side took penalties read as discipline', () => {
    const inp = night({
      usShots: [...many(25, 'cycle'), { origin: 'cycle', danger: 0.7, goal: true, strength: 'pp' }, { origin: 'point', danger: 0.5, goal: true, strength: 'pp' }],
      themShots: [...many(26, 'cycle'), { origin: 'cycle', danger: 0.6, goal: true }],
      themPens: 5, usPens: 1, usXg: 2.4, themXg: 2.3,
    })
    const why = buildGameWhy(inp)
    expect(why.won).toBe(true)
    expect(why.decisive?.kind).toBe('discipline')
    expect(why.decisive?.facts.ppg).toBe('2')
    expect(reportWhyLine(why, 'g2', 'Hamilton Hammers', 'Quebec Nordiques')).toMatch(/twice|2/)
  })

  it('a trap that held a rush team to nothing is the system story, and the scoresheet must agree', () => {
    const trap: CounterHit = { id: 'trapBluntsRush', strength: 0.9, origins: { rush: 0.75, oneTimer: 0.9 }, helpsAttacker: false }
    const inp = night({
      usShots: [...many(22, 'cycle'), { origin: 'cycle', danger: 0.7, goal: true }, { origin: 'cycle', danger: 0.7, goal: true }],
      themShots: [...many(9, 'rush'), ...many(14, 'cycle'), { origin: 'cycle', danger: 0.7, goal: true }],
      usXg: 2.2, themXg: 2.0, oppHits: [trap],
    })
    const why = buildGameWhy(inp)
    const sys = why.factors.find((f) => f.kind === 'system')
    expect(sys?.favours).toBe('us')
    expect(sys?.facts.goals).toBe('0')
    // the same trap leaking two rush goals is no longer a reason to credit it
    const leaky = night({
      usShots: [...many(22, 'cycle'), { origin: 'cycle', danger: 0.7, goal: true }],
      themShots: [...many(9, 'rush'), { origin: 'rush', danger: 0.7, goal: true }, { origin: 'rush', danger: 0.7, goal: true }],
      usXg: 2.2, themXg: 2.0, oppHits: [trap],
    })
    expect(buildGameWhy(leaky).factors.some((f) => f.kind === 'system' && f.favours === 'us')).toBe(false)
  })

  it('the assistant read lists numbers, biggest first, never more than three', () => {
    const inp = night({
      usShots: [...many(35, 'cycle', 0.5), { origin: 'rush', danger: 0.7, goal: true }, { origin: 'rush', danger: 0.7, goal: true }, { origin: 'cycle', danger: 0.7, goal: true, strength: 'pp' }],
      themShots: [...many(18, 'cycle'), { origin: 'cycle', danger: 0.7, goal: true }],
      themPens: 4, usXg: 4.0, themXg: 1.4,
    })
    const read = assistantRead(buildGameWhy(inp))
    expect(read.length).toBeGreaterThan(0)
    expect(read.length).toBeLessThanOrEqual(3)
    for (const l of read) expect(l).toMatch(/\d/)
  })
})

describe('gameWhy pools', () => {
  it('never opens a sentence on a bare numeral', () => {
    expect(spellLeads('We made our chances count. 7 past him on 31 shots.')).toBe('We made our chances count. Seven past him on 31 shots.')
    expect(spellLeads('33 saves on 35. 2.4 expected goals.')).toBe('Thirty-three saves on 35. 2.4 expected goals.')
  })

  const slots: Record<string, string> = {
    goalie: 'Ilya Varga', saves: '34', shots: '5', xg: '3.4', ga: '2', ppg: '2', ppc: '5', oppPpg: '1', oppPpc: '3',
    pen: '3', oppPen: '5', oppShots: '28', oppXg: '2.1', good: '9', oppGood: '6', goals: '2', other: '3', takeaways: '7',
    ourSystem: 'low-event trap', theirSystem: 'speed & transition', ourFc: '1-3-1 Neutral-Zone Trap', theirFc: '1-2-2 contain',
    us: 'Hamilton', opp: 'Quebec', oppPoss: "Quebec's", goalsWord: '2 goals', goalsW: '2 goals', gaW: '2 goals', rushW: '5 rush chances',
    rushesW: '5 rushes', pointW: '5 point shots', chancesW: '5 chances', shotsW: '5 shots', takeawaysW: '7 takeaways', savesW: '34 saves',
    oppMinorsW: '5 minors', oppPenW: '5 penalties', penW: '3 penalties', minorsW: '3 minors', ppcW: '5 power plays', oppPpcW: '3 power plays',
    ppgW: '2 power-play goals', oppPpgW: '1 power-play goal', oppPpgTimes: 'once', ppgTimes: 'twice', gaTimes: 'twice',
    ppcChancesW: '5 chances', oppPpcChancesW: '3 chances', oppPpcTimes: '3 times', goodW: '9 good chances',
  }
  it('every variant renders with no unfilled slot and no AI tell', () => {
    for (const v of [...GAME_WHY_POOLS.COACH, ...GAME_WHY_POOLS.REPORT]) {
      const out = renderTemplate(v.text, slots)
      expect(out, v.id).not.toMatch(UNFILLED)
      expect(out, v.id).not.toMatch(BANNED)
      expect(out, v.id).not.toMatch(/—/)
    }
  })
  it('every bucket has three siblings at equal specificity', () => {
    const buckets = new Map<string, number>()
    for (const v of [...GAME_WHY_POOLS.COACH, ...GAME_WHY_POOLS.REPORT]) {
      const k = `${v.id.split('.')[0]}|${JSON.stringify(v.conditions)}`
      buckets.set(k, (buckets.get(k) ?? 0) + 1)
    }
    for (const [k, n] of buckets) expect(n, k).toBeGreaterThanOrEqual(3)
  })
})
