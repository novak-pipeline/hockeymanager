/**
 * What a forward line's or a pair's chemistry does on the ice, and what it is worth (docs/ROLES.md).
 *
 * The mix of men (archetypes.ts) and the time they have had together (lockerRoom.ts) used to lift or cut every skill alike.
 * Now each reason lands where it belongs: a line that cannot finish loses goals, one with nobody on the walls loses pucks, a pair
 * that both jump gives up chances. The size on the whole is what it was (UNIT_MULT_RANGE on attack and defence taken together).
 * Pure: no dice, nothing changed.
 */
import type { CompositeRatings } from '@domain'
import { SYNERGY_RANGE, UNIT_MULT_RANGE, type LineSynergyResult } from './archetypes'

type Side = 'attack' | 'back' | 'walls' | 'legs' | 'all'

/** Where each reason is felt; one not listed is felt everywhere. */
const FELT: Record<string, Side> = {
  noScorer: 'attack', thinFinish: 'attack', checkingLine: 'attack', noFeeder: 'attack', feederShooter: 'attack', threeGrinders: 'attack',
  twoGrinders: 'attack', threePlaymakers: 'attack', allDefend: 'attack', noNet: 'attack', twoShutdown: 'attack', bothStay: 'attack',
  allAttack: 'back', thinCover: 'back', twoWayBalance: 'back', twoOffensive: 'back', bothJump: 'back', twoTwoWay: 'back',
  noRetriever: 'walls', twoSnipersSoft: 'walls', threeSnipers: 'walls', spaceMaker: 'walls',
  fast: 'legs', slow: 'legs', mobile: 'legs', slowPair: 'legs',
}

const ATTACK: ReadonlySet<string> = new Set(['scoring', 'playmaking'])
const BACK: ReadonlySet<string> = new Set(['defensiveZone', 'takeaway', 'blocking'])
const WALLS: ReadonlySet<string> = new Set(['takeaway', 'puckControl', 'hitting'])

/** How much of a reason a skill feels. What the sims read of attack and of defence adds up to the same for every side. */
function share(side: Side, key: string): number {
  if (side === 'attack') return ATTACK.has(key) ? 1.75 : BACK.has(key) ? 0.25 : 1
  if (side === 'back') return BACK.has(key) ? 1.75 : ATTACK.has(key) ? 0.25 : 1
  if (side === 'walls') return WALLS.has(key) ? 1.75 : ATTACK.has(key) ? 0.7 : 1
  if (side === 'legs') return key === 'skating' ? 1.75 : 0.95
  return 1
}

export interface UnitEffect {
  /** On one of his skills. */
  on: (key: keyof CompositeRatings) => number
  /** On the attack and on the defence, as the sims read them. */
  attack: number
  back: number
}

const PER_POINT = SYNERGY_RANGE.span / 100
/** One skill moves no further than this either way. */
const SKILL_CAP = 0.09

/** The mix (`syn`) and the time together (`together`, chemistryModifier) as what each skill is multiplied by tonight. */
export function unitEffect(syn: LineSynergyResult, together: number): UnitEffect {
  const lo = UNIT_MULT_RANGE.lo, hi = UNIT_MULT_RANGE.hi
  const whole = syn.multiplier * together
  const band = Math.max(lo, Math.min(hi, whole)) / whole
  const net = syn.reasons.reduce((s, r) => s + r.delta, 0)
  // (a score stopped at 0 or 100: the reasons shrink with it)
  const scale = net !== 0 ? (syn.score - 50) / net : 1
  const on = (key: string): number => {
    let d = 0
    for (const r of syn.reasons) d += r.delta * scale * share(FELT[r.key] ?? 'all', key)
    return Math.max(1 - SKILL_CAP, Math.min(1 + SKILL_CAP, (1 + d * PER_POINT) * together * band))
  }
  return { on, attack: 0.6 * on('scoring') + 0.4 * on('playmaking'), back: 0.6 * on('defensiveZone') + 0.4 * on('takeaway') }
}

/**
 * Goals a season (for less against) per 1 % on a unit's attack and on its defence, by line and pair. Measured in simulated
 * games: see docs/ROLES.md, "What chemistry is worth".
 */
const GOALS_PER_PCT = {
  F: [[1.45, 0.52], [0.96, 0.41], [0.59, 0.41], [0.35, 0.44]],
  D: [[0.73, 0.65], [0.52, 0.6], [0.27, 0.25]],
} as const

/** What this chemistry is worth over 82 games next to a unit with none, in goals. */
export function chemistryGoals(kind: 'F' | 'D', line: number, e: Pick<UnitEffect, 'attack' | 'back'>): number {
  const [a, b] = GOALS_PER_PCT[kind][line] ?? [0, 0]
  return Math.round(((e.attack - 1) * 100 * a + (e.back - 1) * 100 * b) * 10) / 10
}
