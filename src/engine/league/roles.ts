/**
 * Player roles and duties (docs/ROLES.md): the GM tells a skater what job he
 * does on his line (sniper, playmaker, shutdown D…) and how to play it
 * (attack / support / defend). Both sims read it.
 *
 *  - FIT: how well his ratings suit the role, from the same scores the archetype
 *    classifier ranks. His natural role (his archetype) is the best fit; an
 *    off-role job costs a little of everything he does (`fitMultiplier`).
 *  - DUTY: trades offence for defence on his composites (`DUTY_SHIFT`), so a
 *    line told to attack scores more and gives up more.
 *  - SHAPE: behaviour weights both engines read — shot / pass / carry choice,
 *    hits, penalties, who answers the bell, who goes to the net, how deep a D
 *    pinches. Always RELATIVE to his natural role: an untouched player's shape
 *    is exactly neutral, so default careers and AI clubs play as before.
 *
 * Pure and deterministic. The shape cache is a WeakMap keyed by the Player
 * object, so per-game resolved copies carry the shape of the stored player.
 */
import type { CompositeRatings, Duty, Player, SkaterRole } from '@domain'
import { classifyArchetype, defenceRoleScores, forwardRoleScores } from './archetypes'

export type { SkaterRole, Duty }

export const FORWARD_ROLES: readonly SkaterRole[] = ['sniper', 'playmaker', 'twoWayForward', 'powerForward', 'grinder', 'enforcer']
export const DEFENCE_ROLES: readonly SkaterRole[] = ['offensiveDefenseman', 'puckMover', 'twoWayDefenseman', 'shutdownDefenseman']
export const DUTIES: readonly Duty[] = ['attack', 'support', 'defend']

/** Plain English role names (the renderer translates by key: `role.<key>`). */
export const ROLE_LABEL: Record<SkaterRole, string> = {
  sniper: 'Sniper',
  playmaker: 'Playmaker',
  twoWayForward: 'Two-way forward',
  powerForward: 'Power forward',
  grinder: 'Grinder',
  enforcer: 'Enforcer',
  offensiveDefenseman: 'Offensive D',
  puckMover: 'Puck-mover',
  twoWayDefenseman: 'Two-way D',
  shutdownDefenseman: 'Shutdown D',
}

export const DUTY_LABEL: Record<Duty, string> = { attack: 'Attack', support: 'Support', defend: 'Defend' }

/**
 * Pecking order of the jobs, as a dressing room sees them: being moved down it
 * is the conversation a proud player pushes back on (roleTalk.ts).
 */
export const ROLE_PRESTIGE: Record<SkaterRole, number> = {
  sniper: 5, playmaker: 5, offensiveDefenseman: 5,
  powerForward: 4, puckMover: 4,
  twoWayForward: 3, twoWayDefenseman: 3, shutdownDefenseman: 3,
  grinder: 2,
  enforcer: 1,
}

/** Tuning, measured in docs/ROLES.md. */
export const ROLE_TUNING = {
  /** Fit points lost per point of role-score gap to his best role. */
  fitPerPoint: 4,
  /** Floor and ceiling of an off-role fit (the natural role is 100). */
  fitFloor: 10,
  fitCeil: 96,
  /** Share of every skill composite an off-role player loses at fit 0. */
  offRoleCost: 0.07,
  /**
   * Learning a role by playing it (Max 2026-12-20). Games in the role close the
   * gap to a ceiling set by how well his skills suit it: a good fit can come to
   * play it like his own, a poor one barely moves (a man who can't shoot never
   * becomes a sniper). Fit always starts from his CURRENT ratings, so a shot
   * that develops lifts the ceiling with it.
   */
  learnGames: 40,
  /** Share of the gap to 100 a role can close, by his rating fit's stars (1–5). */
  learnReach: [0, 0.08, 0.25, 0.5, 0.75, 1] as readonly number[],
}

export function isRoleFor(p: Pick<Player, 'position'>, role: string | undefined): role is SkaterRole {
  if (!role) return false
  return p.position === 'D' ? (DEFENCE_ROLES as readonly string[]).includes(role) : p.position === 'G' ? false : (FORWARD_ROLES as readonly string[]).includes(role)
}

export function rolesFor(p: Pick<Player, 'position'>): readonly SkaterRole[] {
  return p.position === 'D' ? DEFENCE_ROLES : p.position === 'G' ? [] : FORWARD_ROLES
}

/** His archetype as a role (null for goalies). */
export function naturalRole(p: Player): SkaterRole | null {
  if (p.position === 'G') return null
  return classifyArchetype(p).archetype as SkaterRole
}

/** The role he plays: the GM's, when it is one his position can take; else his natural one. */
export function effectiveRole(p: Player): SkaterRole | null {
  if (p.position === 'G') return null
  return isRoleFor(p, p.lineRole) ? p.lineRole : naturalRole(p)
}

export function effectiveDuty(_p: Pick<Player, 'duty'>): Duty {
  // Max, 2026-12-21: attack / defend is not the GM's call; it is situational in the game (the score effects in
  // both engines: the trailing team pushes, the leader protects). A duty an old save set reads as support.
  return 'support'
}

/** True when nothing about his role or duty differs from the default. */
export function isDefaultRole(p: Player): boolean {
  if (p.position === 'G') return true
  if (!isRoleFor(p, p.lineRole)) return true
  return p.lineRole === naturalRole(p)
}

/* ─────────────────────────── fit ─────────────────────────── */

export type FitWord = 'natural' | 'good' | 'fair' | 'stretch' | 'poor'

export interface RoleFit {
  role: SkaterRole
  /** 0–100; the natural role is 100. */
  score: number
  /** 1–5 for the picker. */
  stars: number
  natural: boolean
  word: FitWord
}

function roleScores(p: Player): Record<string, number> {
  return p.position === 'D' ? defenceRoleScores(p) : forwardRoleScores(p)
}

export function roleFit(p: Player, role: SkaterRole): RoleFit {
  const nat = naturalRole(p)
  if (role === nat) return { role, score: 100, stars: 5, natural: true, word: 'natural' }
  const sc = roleScores(p)
  const best = Math.max(...Object.values(sc))
  const gap = Math.max(0, best - (sc[role] ?? best - 25))
  const T = ROLE_TUNING
  const base = Math.max(T.fitFloor, Math.min(T.fitCeil, 100 - gap * T.fitPerPoint))
  const score = Math.round(base + learnedFit(p, role, base))
  const stars = score >= 84 ? 5 : score >= 66 ? 4 : score >= 46 ? 3 : score >= 26 ? 2 : 1
  const word: FitWord = score >= 84 ? 'good' : score >= 62 ? 'fair' : score >= 36 ? 'stretch' : 'poor'
  return { role, score, stars, natural: false, word }
}

/** Stars of a rating-only fit score (the predisposition). */
function starsOf(score: number): number {
  return score >= 84 ? 5 : score >= 66 ? 4 : score >= 46 ? 3 : score >= 26 ? 2 : 1
}

/**
 * Fit points he has earned by playing `role`: games close the gap between his
 * rating fit and 100, up to the share his predisposition allows, faster for a
 * young or adaptable man.
 */
export function learnedFit(p: Player, role: SkaterRole, base: number): number {
  const games = p.roleGames?.[role] ?? 0
  if (games <= 0) return 0
  const T = ROLE_TUNING
  const reach = T.learnReach[starsOf(base)] ?? 0
  const adapt = p.adaptability ?? 10
  const pace = (p.age <= 23 ? 1.25 : p.age >= 31 ? 0.8 : 1) * (0.75 + adapt / 40)
  const progress = 1 - Math.exp((-games * pace) / T.learnGames)
  return Math.min(100 - base, (100 - base) * reach * progress)
}

/** Count a game played in his GM-set role when it is not his natural one. */
export function creditRoleGame(p: Player): void {
  if (p.position === 'G' || !isRoleFor(p, p.lineRole) || p.lineRole === naturalRole(p)) return
  p.roleGames = { ...(p.roleGames ?? {}), [p.lineRole]: (p.roleGames?.[p.lineRole] ?? 0) + 1 }
}

/** Every role his position can take, best fit first. */
export function roleFits(p: Player): RoleFit[] {
  return rolesFor(p).map((r) => roleFit(p, r)).sort((a, b) => b.score - a.score)
}

/** Multiplier on his skill composites for the role he is in: 1 in his natural role. */
export function fitMultiplier(p: Player): number {
  if (p.position === 'G' || !isRoleFor(p, p.lineRole)) return 1
  const f = roleFit(p, p.lineRole)
  if (f.natural) return 1
  return 1 - ROLE_TUNING.offRoleCost * (1 - f.score / 100)
}

/* ─────────────────────────── duty ─────────────────────────── */

/**
 * Duty trades offence for defence on his composites. Sized so neither end is a
 * free lunch in either sim (measured in docs/ROLES.md): attacking lifts the
 * chances a line creates by about what it gives up at the other end.
 */
export const DUTY_SHIFT: Record<Exclude<Duty, 'support'>, Partial<Record<keyof CompositeRatings, number>>> = {
  attack: { scoring: 0.03, playmaking: 0.04, puckControl: 0.02, defensiveZone: -0.04, takeaway: -0.035, blocking: -0.04 },
  defend: { scoring: -0.02, playmaking: -0.02, puckControl: -0.01, defensiveZone: 0.04, takeaway: 0.035, blocking: 0.04 },
}

/* ─────────────────────────── shape ─────────────────────────── */

/** Behaviour weights the sims read. All 1 (and 0 ft) for a default player. */
export interface RoleShape {
  /** Carrier: weight on the shot option / quick sim: share of the unit's shots. */
  shoot: number
  /** Weight on passing / share of the assists. */
  pass: number
  /** Weight on carrying it himself (and the 1-on-1 move). */
  carry: number
  /** Appetite for a body check / share of the hits. */
  hit: number
  /** Share of the penalties (and the unit's trips to the box). */
  pen: number
  /** Who answers the bell. */
  fight: number
  /** Pull toward the net-front spot in their zone. */
  net: number
  /** Share of the blocked shots. */
  block: number
  /** Feet deeper (+) or shallower (−) a D will pinch down the wall. */
  pinchFt: number
  /** Pull toward the high, safe forward spot. */
  high: number
}

export const NEUTRAL_SHAPE: Readonly<RoleShape> = Object.freeze({ shoot: 1, pass: 1, carry: 1, hit: 1, pen: 1, fight: 1, net: 1, block: 1, pinchFt: 0, high: 1 })

type Profile = RoleShape

/** What each job asks of a man, on one scale (the ratio between two rows is what moves). */
export const ROLE_PROFILE: Record<SkaterRole, Profile> = {
  sniper:              { shoot: 1.35, pass: 0.85, carry: 1.0,  hit: 0.75, pen: 0.9,  fight: 0.5, net: 1.0,  block: 0.8,  pinchFt: 0, high: 0.8 },
  playmaker:           { shoot: 0.8,  pass: 1.3,  carry: 1.1,  hit: 0.75, pen: 0.9,  fight: 0.5, net: 0.85, block: 0.85, pinchFt: 0, high: 0.9 },
  twoWayForward:       { shoot: 1.0,  pass: 1.0,  carry: 1.0,  hit: 1.0,  pen: 0.9,  fight: 0.8, net: 1.0,  block: 1.15, pinchFt: 0, high: 1.35 },
  powerForward:        { shoot: 1.1,  pass: 0.9,  carry: 1.1,  hit: 1.35, pen: 1.1,  fight: 1.3, net: 1.5,  block: 1.0,  pinchFt: 0, high: 0.85 },
  grinder:             { shoot: 0.85, pass: 0.9,  carry: 0.9,  hit: 1.45, pen: 1.1,  fight: 1.4, net: 1.3,  block: 1.25, pinchFt: 0, high: 1.1 },
  enforcer:            { shoot: 0.75, pass: 0.85, carry: 0.85, hit: 1.7,  pen: 1.45, fight: 3.0, net: 1.15, block: 1.0,  pinchFt: 0, high: 1.0 },
  offensiveDefenseman: { shoot: 1.3,  pass: 1.1,  carry: 1.1,  hit: 0.8,  pen: 0.95, fight: 0.6, net: 1.0,  block: 0.85, pinchFt: 8, high: 1.0 },
  puckMover:           { shoot: 0.95, pass: 1.25, carry: 1.2,  hit: 0.8,  pen: 0.95, fight: 0.6, net: 1.0,  block: 0.9,  pinchFt: 4, high: 1.0 },
  twoWayDefenseman:    { shoot: 1.0,  pass: 1.0,  carry: 1.0,  hit: 1.0,  pen: 1.0,  fight: 0.9, net: 1.0,  block: 1.0,  pinchFt: 0, high: 1.0 },
  shutdownDefenseman:  { shoot: 0.75, pass: 0.9,  carry: 0.85, hit: 1.3,  pen: 1.05, fight: 1.2, net: 1.0,  block: 1.35, pinchFt: -8, high: 1.0 },
}

/** Duty multipliers on top of the role ratio (pinch is added). */
export const DUTY_PROFILE: Record<Duty, Profile> = {
  attack:  { shoot: 1.12, pass: 1.0, carry: 1.08, hit: 1.0, pen: 1.0, fight: 1.0, net: 1.25, block: 0.85, pinchFt: 8, high: 0.75 },
  support: { ...NEUTRAL_SHAPE },
  defend:  { shoot: 0.88, pass: 1.0, carry: 0.92, hit: 1.0, pen: 1.0, fight: 1.0, net: 0.75, block: 1.15, pinchFt: -8, high: 1.3 },
}

/**
 * Per-game copies carry the shape worked out from the stored player when the
 * copy was made (bindRoleShape). Keyed by the copy, which lives one game.
 */
const shapeCache = new WeakMap<Player, RoleShape>()

/**
 * His behaviour weights, relative to his natural role (so a default player is
 * exactly NEUTRAL_SHAPE). A bound per-game copy answers from the cache; any
 * other player is worked out fresh, so a role the GM just changed (or cleared)
 * is never read stale.
 */
export function roleShape(p: Player): Readonly<RoleShape> {
  const hit = shapeCache.get(p)
  if (hit) return hit
  return computeShape(p)
}

function computeShape(p: Player): Readonly<RoleShape> {
  if (p.position === 'G' || (p.lineRole === undefined && p.duty === undefined)) return NEUTRAL_SHAPE
  const nat = naturalRole(p)
  const eff = effectiveRole(p)
  const duty = DUTY_PROFILE[effectiveDuty(p)]
  if (!nat || !eff) return NEUTRAL_SHAPE
  const a = ROLE_PROFILE[eff]
  const b = ROLE_PROFILE[nat]
  const r = (k: Exclude<keyof RoleShape, 'pinchFt'>): number => (a[k] / b[k]) * duty[k]
  const out: RoleShape = {
    shoot: r('shoot'), pass: r('pass'), carry: r('carry'), hit: r('hit'), pen: r('pen'),
    fight: r('fight'), net: r('net'), block: r('block'), high: r('high'),
    pinchFt: a.pinchFt - b.pinchFt + duty.pinchFt,
  }
  return out
}

/** Give a per-game copy the shape of the stored player it was made from. */
export function bindRoleShape(copy: Player, from: Player): void {
  // The stored player himself is never cached: his role can change any day.
  if (copy === from) { shapeCache.delete(copy); return }
  const s = computeShape(from)
  if (s !== NEUTRAL_SHAPE) shapeCache.set(copy, s)
  else shapeCache.delete(copy)
}

/** Does he answer the bell like an enforcer? (the role he plays, not the one he was born with) */
export function actsAsEnforcer(p: Player): boolean {
  if (p.lineRole !== undefined && isRoleFor(p, p.lineRole)) return p.lineRole === 'enforcer'
  return p.role === 'enforcer'
}

/* ─────────────────────────── the resolver layer ─────────────────────────── */

const SKILL_KEYS: readonly (keyof CompositeRatings)[] = ['scoring', 'playmaking', 'puckControl', 'faceoffWin', 'hitting', 'blocking', 'takeaway', 'skating', 'defensiveZone', 'goaltending']

/**
 * One player's composites for tonight: the unit multiplier (chemistry × line
 * synergy) on everything, exactly as before, then — only when the GM set a role
 * or duty — the fit cost on his skills and the duty's offence/defence trade.
 * Returns `p` itself when nothing applies. `raw` is the stored player (natural
 * role and fit are read from him, never from a condition-scaled copy).
 */
export function applyRoleLayer(p: Player, raw: Player, unitMult: number | ((key: keyof CompositeRatings) => number)): Player {
  const unit = typeof unitMult === 'number' ? (): number => unitMult : unitMult
  const roleSet = raw.position !== 'G' && !isDefaultRole(raw)
  if (unitMult === 1 && !roleSet) {
    bindRoleShape(p, raw)
    return p
  }
  const composites = { ...p.composites } as unknown as Record<string, number>
  if (!roleSet) {
    for (const key of Object.keys(composites)) {
      composites[key] = Math.max(1, Math.min(99, Math.round(composites[key]! * unit(key as keyof CompositeRatings))))
    }
  } else {
    const fit = fitMultiplier(raw)
    const duty = effectiveDuty(raw)
    const shift = duty === 'support' ? undefined : DUTY_SHIFT[duty]
    for (const key of Object.keys(composites)) {
      let m = unit(key as keyof CompositeRatings)
      if ((SKILL_KEYS as readonly string[]).includes(key)) m *= fit
      const d = shift?.[key as keyof CompositeRatings]
      if (d !== undefined) m *= 1 + d
      composites[key] = Math.max(1, Math.min(99, Math.round(composites[key]! * m)))
    }
  }
  const copy: Player = { ...p, composites: composites as unknown as Player['composites'] }
  bindRoleShape(copy, raw)
  return copy
}

/* ─────────────────────────── the one-swap fix ─────────────────────────── */

export interface RoleFix {
  playerId: string
  name: string
  role: SkaterRole
  stars: number
  fromScore: number
  toScore: number
}

/**
 * The single role change that helps this line or pair most: every man, every
 * role his position can take with a fit of three stars or better (his natural
 * role included, so an off-role man going home counts), valued as unit synergy
 * x his fit, exactly what the sims apply. Null when nothing gains 5+ synergy
 * points net of the fit cost.
 */
export function bestRoleFix(players: Player[], kind: 'F' | 'D', synergy: (ps: Player[]) => { score: number; multiplier: number }): RoleFix | null {
  const base = synergy(players)
  const value = (ps: Player[]): number => {
    const m = synergy(ps).multiplier
    return ps.reduce((s, q) => s + m * fitMultiplier(q), 0) / ps.length
  }
  const v0 = value(players)
  let best = null as (RoleFix & { gain: number }) | null
  players.forEach((p, i) => {
    if (kind === 'D' ? p.position !== 'D' : p.position === 'D' || p.position === 'G') return
    const cur = effectiveRole(p)
    for (const role of rolesFor(p)) {
      if (role === cur) continue
      const f = roleFit(p, role)
      if (f.stars < 3) continue
      const trial = players.map((q, j) => (j === i ? { ...q, lineRole: role } : q))
      const s = synergy(trial).score
      const gain = value(trial) - v0
      if (s - base.score < 5 || gain <= 0) continue
      if (!best || gain > best.gain) best = { playerId: p.id as string, name: p.name, role, stars: f.stars, fromScore: base.score, toScore: s, gain }
    }
  })
  if (!best) return null
  const { gain: _g, ...fix } = best
  return fix
}
