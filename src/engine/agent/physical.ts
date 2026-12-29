/**
 * M3 — THE PHYSICAL GAME: hits come from real collisions.
 *
 * Deciding (decideHit, every think): a defender near the puck carrier — or the
 * man who just moved the puck (finishing the check) — lines him up when his
 * attributes (checking, aggression, strength), his role (power forward,
 * enforcer, shutdown D), the coach's hitting slider, the rivalry heat, the
 * target's situation (along the boards, head down with the puck) and his own
 * legs say so. The intent persists ~1.3 s: he skates THROUGH the man.
 *
 * Executing (resolveHit, on a body-body contact from physics): the force is the
 * real closing speed × the hitter's mass share. The target can see it coming
 * and bail/dodge (agility, anticipation), in which case the hitter whiffs and
 * is left out of position (stunned briefly). A landed hit knocks the target off
 * balance for a time scaled by force vs his balance/strength, can knock the
 * puck loose, and can draw a penalty from the ANGLE and FORCE — boarding
 * (from behind into the boards), charging (huge closing speed), interference
 * (the man didn't have the puck), elbowing (rare, undisciplined).
 */
import { BLUE_X, distToBoards } from './rink'
import type { HitKind } from '@domain'
import type { Rng } from '@engine/shared/rng'
import { speedOf, type Body, type Contact } from './physics'
import { other, rDef, rLevel, type Side, type World } from './world'
import { roleShape } from '@engine/league/roles'

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
const r01 = rLevel

export const HIT_TUNING = {
  /** Per-think chance scale that a willing defender commits to a check. (0.01 -> 0.0075 and incidentalClosing 19 -> 21,
   * Match logic 3: with the real NHL skating caps, physics.ts PHYS, men close faster and hits went 22.5 -> 29.3 a team-game,
   * over the band's 29.6 top; now 23.3 on 64 games, NHL 22.8.) */
  intentK: 0.0075,
  /** Contact closing speed (ft/s) needed for a collision to count as a hit when unplanned. */
  incidentalClosing: 21,
  /** Minimum closing speed for a planned hit to land as a hit. */
  plannedClosing: 4.5,
  /** Penalty scale on dangerous hits. */
  penaltyK: 1.7,
  /** Hit-intent multipliers by where the target is: the hitter's offensive zone / own zone. */
  forecheckK: 5.6,
  ownZoneK: 0.9,
  /** The hitter's own speed into the man along the line of impact (ft/s) for the contact to be his check (W3 S4). */
  driveMin: 1
}

/**
 * Hit physics: how much of the ideal momentum transfer a check delivers
 * (bodies are not rigid), the bounce, and the velocity change (ft/s) that
 * takes an average-balance man off his feet.
 */
/*
 * `rubOut` (2026-12): a man checked on the boards is rubbed out - the wall and the body on him take
 * his speed ALONG the boards too (he keeps this share of it), not only the speed into the hit. A
 * carrier skating the wall who was checked from the side slid on 4-5 ft beside the hitter, which
 * VT12 reads as the man hit travelling on into the check (1.7% of hits when carriers stood on the
 * wall, ~3% once they skated it; with rubOut 0.45, on 48 games: 2.42% -> 1.86% of 2,200 hits, hit count unchanged).
 *
 * `downDv` 11 -> 8 (2026-12-06, owner: "knockdowns / hits more common than 1 to 3 a game... it's a game,
 * the hits are entertaining"): a man goes off his feet about 10.7 times a game instead of 2.1 (24 games,
 * knockdown.measure.test.ts: boards 5.5, battles 3.2, finished checks 1.1, open ice 0.8), hits 48 a game
 * unchanged; goals 5.2 -> 5.1, shots 54 -> 55, penalties 8.1 -> 8.9 a game (all inside their bands).
 * At 7.5 it is 13 a game and penalties reach the top of their band; at 9, 5.6.
 */
export const HIT_PHYS = { transfer: 0.75, restitution: 0.1, downDv: 8, pinHard: 0.25, rubOut: 0.45 }

/**
 * HIT_CALLS (28 December; docs/handoff/attack-decides.md): hits drew 1.05 boarding, charging and elbowing minors a team a game, the NHL about
 * 0.1 of 3.70 penalties in all: most of what we were over. The chance a hit of that kind is called; a hard one is now and then roughing
 * (NHL 0.40, ours 0.15). Of the stick fouls, slashes `slashK` times as many and `highStick` of the missed pokes come up high (NHL 0.31 and 0.33,
 * ours 0.19 and 0.18).
 */
export const HIT_CALLS = { on: false, boarding: 0.03, charging: 0.01, elbowing: 0.006, roughing: 0.02, slashK: 1.5, highStick: 0.25 }
/**
 * Rivalry heat in the engine (shared/heat.ts HeatTracker, fed live by agentSim):
 * - `hitPairK`: a man finishes his check on somebody he has heat with more
 *   often - appetite × (1 + hitPairK × the pair's heat above `pairFloor`), so one
 *   ordinary hit between two men (pair heat 0.06) changes nothing;
 * - `scrumK` / `scrumPair` / `scrumFt` / `rough` / `offset`: at a whistle, the
 *   hottest pair on the ice (at least `scrumPair`, within `scrumFt` of each
 *   other) gets into it with chance scrumK × scrumOdds(); a scrum is a dead-time
 *   tie-up, and a share of them draw a roughing minor (`rough`) or coincidental
 *   roughing minors (`offset`);
 * - `codePairK` / `codeOdds`: the code - the man who answers a hit prefers the
 *   hitter he already has heat with, and a hot night makes an answer likelier
 *   (× min(codeOdds, scrumOdds())).
 */
export const HEAT_PLAY = {
  hitPairK: 1.5,
  pairFloor: 0.1,
  scrumK: 0.05,
  scrumPair: 0.3,
  scrumFt: 30,
  rough: 0.1,
  offset: 0.05,
  /** The scrum's tie-up, s. */
  scrumS: 1.2,
  codePairK: 60,
  /** ... only a man near enough to get to him (ft): one from the far end skates the length of the ice into the bout. */
  codeNearFt: 40,
  codeOdds: 1.3
}

export interface HitIntent {
  target: Body
  until: number
}

export interface HitResult {
  hitter: Body
  victim: Body
  /** Impact in ft/s of effective closing speed, mass-weighted. */
  force: number
  boards: boolean
  loosePuck: boolean
  penalty: string | null
  planned: boolean
  kind: HitKind
  /** The victim had the puck, or had just moved it. */
  hadPuck: boolean
  /** The victim went off his feet (the impulse beat his balance). */
  knockdown: boolean
  /** The victim is pinned against the boards for a beat (a board battle). */
  pinned: boolean
}

function roleBoost(b: Body): number {
  switch (b.player.role) {
    case 'enforcer':
      return 1.8
    case 'powerForward':
      return 1.45
    case 'shutdownD':
    case 'stayAtHomeD':
      return 1.3
    case 'sniper':
    case 'playmaker':
    case 'offensiveD':
      return 0.7
    default:
      return 1
  }
}

/** Willingness to throw a body check (0.2 … ~3). */
export function hitAppetite(b: Body, side: Side, intensity: number): number {
  // The hitting composite is the player's physical identity (checking,
  // strength, aggression); appetite rises steeply with it, so hitters HIT.
  const h = rDef(b.player.composites.hitting)
  const m = b.player.ratings.mental
  const base = 0.06 + Math.pow(h, 2.6) * 3.2 + r01(m.aggression) * 0.2
  const slider = 0.5 + (side.tactics.hitting ?? 0.5)
  // roleShape: the GM's role for him (docs/ROLES.md) on top of the one he was
  // born with; 1 for an untouched player.
  return base * roleBoost(b) * roleShape(b.player).hit * slider * (1 + intensity * 0.35) * (0.6 + 0.4 * b.energy)
}

/**
 * Should `b` (on side `s`) line somebody up this think? Returns the target and
 * records the intent, or null. Keeps an existing intent alive.
 */
export function decideHit(w: World, s: Side, b: Body, intents: Map<Body, HitIntent>, intensity = 0, pairHeat?: (a: Body, b: Body) => number): Body | null {
  const cur = intents.get(b)
  if (cur) {
    if (w.t < cur.until && Math.hypot(cur.target.x - b.x, cur.target.y - b.y) < 22) return cur.target
    intents.delete(b)
  }
  if (b.stun > 0) return null
  const opp = other(w, s)
  // Target: their carrier, or the man who just got rid of it (finish the check).
  let target: Body | null = null
  if (w.control === opp && w.carrier) target = w.carrier
  else {
    let bestT = 0.9
    for (const o of opp.skaters) {
      const t0 = w.lastHad.get(o)
      if (t0 !== undefined && w.t - t0 < bestT && w.carrier !== o) {
        bestT = w.t - t0
        target = o
      }
    }
  }
  if (!target || target.stun > 0) return null
  const d = Math.hypot(target.x - b.x, target.y - b.y)
  if (d > 16 || d < 2) return null
  // Only from the front or the side — nobody commits to a check chasing a man
  // from behind (that is what gets called).
  const ux = (target.x - b.x) / d
  const uy = (target.y - b.y) / d
  const closing = (b.vx - target.vx) * ux + (b.vy - target.vy) * uy
  if (closing < -2) return null
  // Body checks happen along the walls (94% of NHL hits are within 10 ft of
  // the boards): open-ice hits are rare, pins on the wall are the staple.
  const boards = distToBoards(target.x, target.y) < 10 ? 2.2 : 0.12
  const withPuck = w.carrier === target ? 1 : 0.55
  // Defencemen finish their man in the corners and along their own wall.
  const dCorner = b.player.position === 'D' && target.x * s.a < -BLUE_X ? 1.7 : 1
  // The forecheck is where hits live (NHL: ~44% of hits are thrown in the
  // hitter's offensive zone): finish the D retrieving the puck.
  const zoneF = target.x * s.a > BLUE_X ? HIT_TUNING.forecheckK : target.x * s.a < -BLUE_X ? HIT_TUNING.ownZoneK : 1
  // Bad blood: he finishes his check on a man he has heat with (HEAT_PLAY).
  const bad = pairHeat ? 1 + HEAT_PLAY.hitPairK * Math.max(0, pairHeat(b, target) - HEAT_PLAY.pairFloor) : 1
  const p = HIT_TUNING.intentK * hitAppetite(b, s, intensity) * boards * withPuck * dCorner * zoneF * bad
  if (!w.rng.chance(clamp(p, 0, 0.8))) return null
  intents.set(b, { target, until: w.t + 1.3 })
  return target
}

/**
 * A body-body contact from the physics step. Returns a HitResult when the
 * contact is a check (planned, or a heavy incidental collision between
 * opponents), applying its consequences to the bodies; null otherwise.
 */
export function resolveHit(w: World, ct: Contact, intents: Map<Body, HitIntent>, rng: Rng, intensity = 0): HitResult | null {
  const sa = sideOfBody(w, ct.a)
  const sb = sideOfBody(w, ct.b)
  if (!sa || !sb || sa === sb) return null
  if (ct.a === sa.goalie || ct.b === sb.goalie) return null
  let hitter: Body
  let victim: Body
  let planned = false
  const ia = intents.get(ct.a)
  const ib = intents.get(ct.b)
  if (ia && ia.target === ct.b) {
    hitter = ct.a
    victim = ct.b
    planned = true
  } else if (ib && ib.target === ct.a) {
    hitter = ct.b
    victim = ct.a
    planned = true
  } else {
    if (ct.closing < HIT_TUNING.incidentalClosing) return null
    // Incidental contact only counts around the puck (a battle), not two men
    // brushing in open ice away from the play.
    const battling = (b: Body): boolean => w.carrier === b || w.t - (w.lastHad.get(b) ?? -99) < 0.6
    if (!battling(ct.a) && !battling(ct.b)) return null
    // A board battle is a hit; bumping in open ice isn't scored as one.
    if (distToBoards(ct.a.x, ct.a.y) > 9 && distToBoards(ct.b.x, ct.b.y) > 9) return null
    // Incidental: the faster-moving body into the other.
    const fa = speedOf(ct.a) * ct.a.mass
    const fb = speedOf(ct.b) * ct.b.mass
    hitter = fa >= fb ? ct.a : ct.b
    victim = hitter === ct.a ? ct.b : ct.a
    // A battle collision is only a hit when the man finishes it — physical
    // players do, finesse players mostly just bump.
    if (!rng.chance(0.15 + rDef(hitter.player.composites.hitting) * 0.85)) return null
  }
  if (planned && ct.closing < HIT_TUNING.plannedClosing) return null
  // A check is the hitter driving INTO the man (W3 S4, VT11). A man who
  // skates into the back of a "hitter" skating away from him is a bump, not a
  // hit: scored as one, the man hit was drawn sliding on into the check (the
  // recoil below is relative, and both bodies were still going his way).
  {
    const ddx = victim.x - hitter.x
    const ddy = victim.y - hitter.y
    const dd = Math.max(Math.hypot(ddx, ddy), 0.1)
    if ((hitter.vx * ddx + hitter.vy * ddy) / dd < HIT_TUNING.driveMin) return null
  }
  intents.delete(hitter)
  const hs = sideOfBody(w, hitter)!
  const massShare = hitter.mass / (hitter.mass + victim.mass)
  const force = ct.closing * massShare * 2 * (0.75 + r01(hitter.player.ratings.physical.strength) * 0.5)

  // The target sees it coming and slips it (planned hits only).
  if (planned) {
    const vp = victim.player.ratings
    const evade = 0.06 + r01(vp.physical.agility) * 0.14 + r01(vp.mental.anticipation) * 0.1 - (w.carrier === victim ? 0.06 : 0)
    if (rng.chance(clamp(evade, 0.02, 0.35))) {
      // Whiff: the hitter sails past, out of the play for a moment.
      hitter.stun = 0.5
      return null
    }
  }

  const boards = distToBoards(victim.x, victim.y) < 4.5
  // A glancing planned check in open ice is just a bump — only a real
  // open-ice hit (big force) is scored.
  if (planned && distToBoards(victim.x, victim.y) > 10 && force < 16) {
    victim.stun = Math.max(victim.stun, 0.15)
    return null
  }
  const bal = (r01(victim.player.ratings.physical.balance) + r01(victim.player.ratings.physical.strength)) / 2
  const hard = clamp((force - 6) / 20, 0, 1)

  // MOMENTUM EXCHANGE. The contact solver absorbs bumps softly over a few
  // substeps; a real check is a hit: along the line of impact the victim takes
  // the hitter's momentum (masses, closing speed, a little bounce), plus the
  // drive of the hitter's legs through the man, and the hitter gives up what
  // he hands over. It moves the bodies — visible in the frames.
  const dx = victim.x - hitter.x
  const dy = victim.y - hitter.y
  const dl = Math.max(Math.hypot(dx, dy), 0.1)
  const nx = dx / dl
  const ny = dy / dl
  const mh = hitter.mass
  const mv = victim.mass
  const drive = planned ? 1 + r01(hitter.player.ratings.physical.strength) * 0.35 : 1
  const jImp = ((1 + HIT_PHYS.restitution) * ct.closing * (mh * mv) / (mh + mv)) * drive * HIT_PHYS.transfer
  const dvV = jImp / mv
  victim.vx += nx * dvV
  victim.vy += ny * dvV
  hitter.vx -= nx * (jImp / mh) * 0.8
  hitter.vy -= ny * (jImp / mh) * 0.8
  // After the check the two separate along the line of impact: a man who was
  // skating INTO the hitter does not carry on through him (W2, owner: "he gets
  // hit and still slides forward"). Decisions above (force, knockdown) are made
  // first, so hit counts and outcomes are unchanged.
  {
    const vnV = victim.vx * nx + victim.vy * ny
    const vnH = hitter.vx * nx + hitter.vy * ny
    const sep = vnH + 1.5
    if (vnV < sep) {
      victim.vx += nx * (sep - vnV)
      victim.vy += ny * (sep - vnV)
    }
  }
  if (boards && HIT_PHYS.rubOut < 1) {
    const vn = victim.vx * nx + victim.vy * ny
    const tx = victim.vx - vn * nx
    const ty = victim.vy - vn * ny
    victim.vx = vn * nx + tx * HIT_PHYS.rubOut
    victim.vy = vn * ny + ty * HIT_PHYS.rubOut
  }
  // Off his feet when the shove beats what his balance and strength can take.
  const knockdown = dvV > HIT_PHYS.downDv * (0.6 + bal * 0.8)
  // Into the boards: pinned there for a beat — a board battle, not a bounce.
  const pinned = boards && !knockdown && planned && hard > HIT_PHYS.pinHard
  if (pinned) {
    const vn = victim.vx * nx + victim.vy * ny
    if (vn > 0) {
      victim.vx -= nx * vn
      victim.vy -= ny * vn
    }
    victim.vx *= 0.3
    victim.vy *= 0.3
  }
  victim.stun = Math.max(
    victim.stun,
    knockdown ? 1 + hard * 0.5 : pinned ? 1 + hard * 0.8 : clamp(0.25 + hard * 1.1 - bal * 0.35, 0.15, 1.2)
  )
  if (pinned) hitter.stun = Math.max(hitter.stun, 0.6)
  victim.energy = Math.max(0, victim.energy - 0.02 - hard * 0.03)
  hitter.energy = Math.max(0, hitter.energy - 0.015)
  const loosePuck = w.carrier === victim && rng.chance(clamp(0.2 + hard * 0.55 - bal * 0.25 + (boards ? 0.1 : 0), 0.08, 0.85))

  // Penalties from angle and force.
  let penalty: string | null = null
  const disc = 1.3 - r01(hitter.player.ratings.mental.discipline) * 0.7
  const k = HIT_TUNING.penaltyK * disc * (1 + intensity * 0.3)
  const hadPuck = w.carrier === victim || w.t - (w.lastHad.get(victim) ?? -99) < 1.0
  // From behind: the hitter's travel is along the victim's facing (he never saw it).
  const hsp = Math.max(speedOf(hitter), 0.1)
  const behind = (hitter.vx * victim.hx + hitter.vy * victim.hy) / hsp > 0.55
  if (!hadPuck && planned && rng.chance(0.25 * k)) penalty = 'interference'
  else if (boards && behind && hard > 0.25 && rng.chance((HIT_CALLS.on ? HIT_CALLS.boarding : 0.1) * k)) penalty = 'boarding'
  else if (ct.closing > 22 && rng.chance((HIT_CALLS.on ? HIT_CALLS.charging : 0.04) * k)) penalty = 'charging'
  else if (hard > 0.5 && rng.chance((HIT_CALLS.on ? HIT_CALLS.elbowing : 0.015) * k)) penalty = 'elbowing'
  else if (HIT_CALLS.on && hard > 0.4 && rng.chance(HIT_CALLS.roughing * k)) penalty = 'roughing'
  void hs
  const kind: HitKind = !planned ? 'battle' : boards ? 'boards' : w.carrier === victim ? 'openIce' : 'finish'
  return { hitter, victim, force, boards, loosePuck: loosePuck || (knockdown && w.carrier === victim), penalty, planned, kind, hadPuck, knockdown, pinned }
}

function sideOfBody(w: World, b: Body): Side | null {
  for (const s of w.sides) if (s.skaters.includes(b) || s.goalie === b) return s
  return null
}
