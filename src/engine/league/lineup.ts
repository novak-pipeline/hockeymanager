/**
 * Lineup validation & repair.
 *
 * Slot conventions follow data/generate.ts buildLines(): 4 forward lines
 * [LW, C, RW], 3 defense pairs [LD, RD], goalies [starter, backup], 2 PP units
 * of 5 skaters, 2 PK units of 4 skaters.
 *
 * `lineupIssues` reports human-readable problems for the tactics screen
 * (LinesView.issues); `repairLines` mutates Team.lines in place so a team can
 * ALWAYS ice full lines: injured/missing/duplicate entries are replaced by the
 * best healthy unused roster players with positional preference, falling back
 * to double-shifting the best healthy skater rather than leaving a hole. A
 * skater only ends up in net when zero healthy goalies remain.
 *
 * Both functions are deterministic (pure functions of roster state — no Rng)
 * and `repairLines` is idempotent: a second call on the repaired team changes
 * nothing and returns false.
 */
import type { LineupTrace, SwapCause, Terms } from './lineupWhy'
import { asPlayerId } from '@domain'
import type { Lines, Player, PlayerId, Position, Team } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import type { StaffMember } from '@engine/league/staff'
import { Rng } from '@engine/shared/rng'
import { CHECKER_ROLES, isFinisher, lineRoleOf, lineSynergy } from '@engine/league/archetypes'
import { systemFitMultiplier } from '@engine/league/systemFit'
import { isTired } from '@engine/league/condition'
import { buildUnits, repairUnits } from '@engine/league/specialUnits'

const FORWARD_LINE_COUNT = 4
/** Overall points a lower-line man must beat the best healthy scratch by to move up into a hole (repairLines). */
const MOVE_UP_MARGIN = 3
const DEFENSE_PAIR_COUNT = 3
const PP_UNIT_SIZE = 5
const PK_UNIT_SIZE = 4
const SPECIAL_UNIT_COUNT = 2

const FORWARD_SLOT_NAMES = ['LW', 'C', 'RW'] as const
const PAIR_SLOT_NAMES = ['LD', 'RD'] as const

interface SlotRef {
  label: string
  /** Position the slot wants; fills fall back across positions when empty. */
  prefer: Position
  /** Live reference into Lines so writes mutate the team. */
  row: PlayerId[]
  col: number
}

function skaterSlots(lines: Lines): SlotRef[] {
  const slots: SlotRef[] = []
  lines.forwards.forEach((row, i) => {
    FORWARD_SLOT_NAMES.forEach((name, col) => {
      slots.push({ label: `L${i + 1} ${name}`, prefer: name === 'C' ? 'C' : 'W', row, col })
    })
  })
  lines.defensePairs.forEach((row, i) => {
    PAIR_SLOT_NAMES.forEach((name, col) => {
      slots.push({ label: `D${i + 1} ${name}`, prefer: 'D', row, col })
    })
  })
  return slots
}

const cmpId = (a: Player, b: Player): number => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** Lower rank = better fit for the slot; G is always the last resort. */
function positionRank(prefer: Position, pos: Position): number {
  if (pos === prefer) return 0
  if (pos === 'G') return 9
  if (prefer === 'C') return pos === 'W' ? 1 : 2
  if (prefer === 'W') return pos === 'C' ? 1 : 2
  return 1 // prefer 'D': any forward, best overall wins
}

function bySlotPreference(prefer: Position) {
  return (a: Player, b: Player): number =>
    positionRank(prefer, a.position) - positionRank(prefer, b.position) ||
    ratedOverall(b) - ratedOverall(a) ||
    cmpId(a, b)
}

/* ────────────────────────── lineupIssues ────────────────────────── */

export function lineupIssues(team: Team, players: Map<PlayerId, Player>): string[] {
  const issues: string[] = []
  const lines = team.lines
  const roster = new Set(team.roster)
  const name = (id: PlayerId): string => players.get(id)?.name ?? String(id)

  const checkOccupant = (label: string, id: PlayerId | undefined): void => {
    if (!id) {
      issues.push(`${label}: empty slot`)
      return
    }
    const p = players.get(id)
    if (!p || !roster.has(id)) {
      issues.push(`${label}: player is not on the roster`)
      return
    }
    if (p.injuryStatus !== null) issues.push(`${label}: ${p.name} is injured`)
    else if (p.intlDuty) issues.push(`${label}: ${p.name} is away with his national team`)
  }

  const slots = skaterSlots(lines)
  for (const s of slots) checkOccupant(s.label, s.row[s.col])
  checkOccupant('G1', lines.goalies[0])
  checkOccupant('G2', lines.goalies[1])

  // Duplicates across the even-strength deployment. Lone exception: the backup
  // slot may repeat the starter when no second healthy goalie exists.
  const skaterIds = slots.map((s) => s.row[s.col]).filter(Boolean)
  const goalieIds = lines.goalies.filter(Boolean)
  const occurrences = new Map<PlayerId, number>()
  for (const id of [...skaterIds, ...goalieIds]) {
    occurrences.set(id, (occurrences.get(id) ?? 0) + 1)
  }
  const otherHealthyGoalies = (excluding: PlayerId): number =>
    team.roster.filter((id) => {
      const p = players.get(id)
      return !!p && id !== excluding && p.position === 'G' && canDress(p)
    }).length
  for (const [id, count] of occurrences) {
    if (count < 2) continue
    const allowedGoalieDup =
      count === 2 &&
      lines.goalies[0] === id &&
      lines.goalies[1] === id &&
      !skaterIds.includes(id) &&
      otherHealthyGoalies(id) === 0
    if (allowedGoalieDup) continue
    issues.push(`${name(id)} appears in multiple even-strength slots`)
  }

  // Special teams: unit members must be available, units must be full.
  const checkUnits = (units: PlayerId[][], size: number, prefix: string, full: string): void => {
    if (units.length < SPECIAL_UNIT_COUNT) {
      issues.push(`only ${units.length} ${full} unit(s) set (needs ${SPECIAL_UNIT_COUNT})`)
    }
    units.forEach((unit, i) => {
      const label = `${prefix}${i + 1}`
      for (const id of unit) {
        if (!id) continue
        const p = players.get(id)
        if (!p || !roster.has(id)) issues.push(`${label}: player is not on the roster`)
        else if (p.injuryStatus !== null) issues.push(`${label}: ${p.name} is injured`)
        else if (p.intlDuty) issues.push(`${label}: ${p.name} is away with his national team`)
      }
      const unique = new Set(unit.filter(Boolean)).size
      if (unique < size) issues.push(`${label} has ${unique} of ${size} players`)
    })
  }
  checkUnits(lines.powerPlayUnits, PP_UNIT_SIZE, 'PP', 'power-play')
  checkUnits(lines.penaltyKillUnits, PK_UNIT_SIZE, 'PK', 'penalty-kill')

  return issues
}

/** Fit to dress tonight: not hurt, and not away with his national team (the
 *  World Juniors take a club's teenagers for a fortnight). */
export function canDress(p: Pick<Player, 'injuryStatus' | 'intlDuty'>): boolean {
  return p.injuryStatus === null && !p.intlDuty
}

/* ────────────────────────── repairLines ────────────────────────── */

/** `fit` decides who can dress (default {@link canDress}); a national team
 *  passes its own, since its whole roster is away with it. */
export function repairLines(team: Team, players: Map<PlayerId, Player>, fit: (p: Player) => boolean = canDress): boolean {
  // Imported / malformed data may reach here with no (or a broken) lines object.
  // Synthesise an empty legal structure so the fill passes below can rebuild it
  // from the roster instead of dereferencing undefined and aborting the caller
  // (e.g. the offseason continue, which repairs every team in the league).
  const EMPTY = asPlayerId('')
  if (!team.lines || !Array.isArray(team.lines.forwards) || !Array.isArray(team.lines.defensePairs) || !Array.isArray(team.lines.goalies)) {
    team.lines = {
      forwards: [],
      defensePairs: [],
      goalies: [EMPTY, EMPTY],
      powerPlayUnits: [],
      penaltyKillUnits: [],
    }
  }
  const lines = team.lines
  const roster = new Set(team.roster)
  let changed = false

  const get = (id: PlayerId): Player | undefined => {
    const p = players.get(id)
    return p && roster.has(id) ? p : undefined
  }
  const isHealthy = (id: PlayerId): boolean => {
    const p = get(id)
    return !!p && fit(p)
  }

  // Normalize structure so a malformed save still repairs to a legal shape.
  while (lines.forwards.length < FORWARD_LINE_COUNT) {
    lines.forwards.push([asPlayerId(''), asPlayerId(''), asPlayerId('')])
    changed = true
  }
  while (lines.defensePairs.length < DEFENSE_PAIR_COUNT) {
    lines.defensePairs.push([asPlayerId(''), asPlayerId('')])
    changed = true
  }

  const healthySkaters = team.roster
    .map((id) => players.get(id))
    .filter((p): p is Player => !!p && p.position !== 'G' && fit(p))
  const healthyGoalies = team.roster
    .map((id) => players.get(id))
    .filter((p): p is Player => !!p && p.position === 'G' && fit(p))
    .sort(
      (a, b) => b.composites.goaltending - a.composites.goaltending || cmpId(a, b)
    )

  // Pass 1: keep valid occupants (healthy, on roster, first occurrence), note
  // the holes. Goalie slots are pre-marked used so skater fills never poach an
  // occupant of the net.
  const used = new Set<PlayerId>()
  for (const id of lines.goalies) if (id && players.get(id)?.position === 'G') used.add(id)
  const slots = skaterSlots(lines)
  const holes: SlotRef[] = []
  for (const s of slots) {
    const id = s.row[s.col]
    if (id && isHealthy(id) && !used.has(id)) used.add(id)
    else holes.push(s)
  }

  const isFwd = (p: Player): boolean =>
    p.position !== 'G' && p.position !== 'D'
  const isDef = (p: Player): boolean =>
    p.position === 'D'

  // A man left out of position by an earlier shortage goes home when his own
  // group has a hole. Pass 1 keeps him (a GM may want a D on the wing), but
  // otherwise his partner plays two slots while a healthy forward sits. A full
  // lineup has no hole, so a deliberate miscast is never touched.
  const wantsForward = (s: SlotRef): boolean => s.prefer === 'C' || s.prefer === 'W'
  let fwdHoles = holes.filter(wantsForward).length
  let defHoles = holes.length - fwdHoles
  for (const s of slots) {
    if (holes.includes(s)) continue
    const p = get(s.row[s.col])
    if (!p) continue
    if (wantsForward(s) ? isDef(p) && defHoles > 0 : isFwd(p) && fwdHoles > 0) {
      if (wantsForward(s)) defHoles--
      else fwdHoles--
      used.delete(p.id)
      holes.push(s)
    }
  }

  // Pass 1b: the lineup moves UP to cover a hole, as a coach does. A first-line
  // winger hurt is replaced by the best winger from a lower line (centre by a
  // centre, D by a D), and the hole drops down the lineup, so the scratch who
  // comes in plays on the fourth line, not beside the stars. A move-up needs the
  // lower-line man to be clearly better than the best healthy scratch for that
  // slot (MOVE_UP_MARGIN), so near-equals don't churn the lines. A full lineup
  // has no hole, so the GM's own lines are never reshuffled.
  const slotIndex = new Map(slots.map((s, i) => [s, i] as const))
  const bySlot = (a: SlotRef, b: SlotRef): number => (slotIndex.get(a) ?? 0) - (slotIndex.get(b) ?? 0)
  holes.sort(bySlot)
  for (let i = 0, guard = 0; i < holes.length && guard < 64; guard++) {
    const s = holes[i]!
    const sIdx = slotIndex.get(s) ?? 0
    const fwdSlot = s.prefer === 'C' || s.prefer === 'W'
    const rightPos = (p: Player): boolean => (fwdSlot ? isFwd(p) : isDef(p))
    const pref = bySlotPreference(s.prefer)
    const mates = new Set(s.row.filter((id, c) => c !== s.col && id))
    const bestScratch = healthySkaters
      .filter((p) => !used.has(p.id) && rightPos(p) && !mates.has(p.id))
      .sort(pref)[0]
    let up: { slot: SlotRef; p: Player } | undefined
    for (const t of slots) {
      if ((slotIndex.get(t) ?? 0) <= sIdx || t.prefer !== s.prefer || t.row === s.row || holes.includes(t)) continue
      const p = get(t.row[t.col]!)
      if (!p || !isHealthy(p.id) || !rightPos(p) || mates.has(p.id)) continue
      if (!up || pref(p, up.p) < 0) up = { slot: t, p }
    }
    const margin = up ? (bestScratch ? ratedOverall(up.p) - ratedOverall(bestScratch) : Infinity) : -Infinity
    if (!up || margin < MOVE_UP_MARGIN) { i++; continue }
    s.row[s.col] = up.p.id
    up.slot.row[up.slot.col] = EMPTY
    holes.splice(i, 1)
    holes.push(up.slot)
    holes.sort(bySlot)
    changed = true
  }

  // Pass 2: fill holes. A position-correct body ALWAYS beats a miscast one — we
  // would sooner double-shift a forward onto a wing than drop a defenceman there
  // (and vice versa), so a D never ends up at LW while any forward is available.
  // Tiers per hole: (1) unused, right position; (2) double-shift, right position;
  // (3) unused, wrong position; (4) double-shift, anyone; (5) emergency goalie.

  //
  // Who double-shifts matters. A skater in two slots gets two slots' shifts and
  // two slots' shots, so handing the extra shift to the best man available put
  // a short club's star on 42 minutes a night and 96 goals. The extra shift goes
  // to whoever has the fewest slots so far, then to the depth end of the group.
  const holeSet = new Set(holes)
  const shiftsOf = new Map<PlayerId, number>()
  for (const s of slots) {
    if (holeSet.has(s)) continue
    const id = s.row[s.col]
    if (id) shiftsOf.set(id, (shiftsOf.get(id) ?? 0) + 1)
  }
  const doubleShift = (pool: Player[], pref: (a: Player, b: Player) => number): Player | undefined =>
    [...pool].sort((a, b) => (shiftsOf.get(a.id) ?? 0) - (shiftsOf.get(b.id) ?? 0) || pref(b, a))[0]

  let unused = healthySkaters.filter((p) => !used.has(p.id))
  for (const s of holes) {
    const current = s.row[s.col]
    const lineMates = new Set(s.row.filter((id, i) => i !== s.col && id))
    const wantFwd = s.prefer === 'C' || s.prefer === 'W'
    const rightPos = (p: Player): boolean => (wantFwd ? isFwd(p) : isDef(p))
    const pref = bySlotPreference(s.prefer)
    const free = (pool: Player[]): Player[] => pool.filter((p) => !lineMates.has(p.id))

    const replacement: Player | undefined =
      free(unused.filter(rightPos)).sort(pref)[0] ??
      doubleShift(free(healthySkaters.filter(rightPos)), pref) ??
      free(unused.filter((p) => !rightPos(p))).sort(pref)[0] ??
      doubleShift(free(healthySkaters), pref) ??
      healthyGoalies[0]

    if (!replacement) continue // nobody healthy at all; leave the hole
    if (replacement.id !== current) {
      s.row[s.col] = replacement.id
      changed = true
    }
    shiftsOf.set(replacement.id, (shiftsOf.get(replacement.id) ?? 0) + 1)
    used.add(replacement.id)
    unused = unused.filter((p) => p.id !== replacement.id)
  }

  // Goalies: keep healthy occupants; otherwise promote the best healthy goalie.
  // The backup may duplicate the starter when no second healthy goalie exists.
  // A skater only enters the net when zero healthy goalies remain — and then
  // we take the worst healthy scratch so the lines aren't robbed of talent.
  const isHealthyG = (id: PlayerId): boolean => isHealthy(id) && get(id)?.position === 'G'
  const inSkaterSlots = new Set<PlayerId>()
  for (const s of slots) {
    const id = s.row[s.col]
    if (id) inSkaterSlots.add(id)
  }
  const emergencySkater = (): Player | undefined => {
    const scratches = healthySkaters.filter((p) => !inSkaterSlots.has(p.id))
    const pool = scratches.length > 0 ? scratches : healthySkaters
    return pool
      .slice()
      .sort(
        (a, b) => ratedOverall(a) - ratedOverall(b) || cmpId(a, b)
      )[0]
  }

  let starter = lines.goalies[0]
  if (!isHealthyG(starter)) {
    starter = healthyGoalies[0]?.id ?? emergencySkater()?.id ?? starter
  }
  let backup = lines.goalies[1]
  if (!isHealthyG(backup) || backup === starter) {
    const spare = healthyGoalies.find((g) => g.id !== starter)
    backup = spare?.id ?? starter
  }
  if (starter && starter !== lines.goalies[0]) {
    lines.goalies[0] = starter
    changed = true
  }
  if (backup && backup !== lines.goalies[1]) {
    lines.goalies[1] = backup
    changed = true
  }

  // Special teams: from the men dressed (a man out of the lines takes no power-play shift either), each hole filled
  // like for like (specialUnits.ts).
  const dressedIds = new Set<PlayerId>([...lines.forwards.flat(), ...lines.defensePairs.flat()])
  const dressed = healthySkaters.filter((p) => dressedIds.has(p.id))
  if (repairUnits(lines, 'pp', dressed.length >= PP_UNIT_SIZE ? dressed : healthySkaters, players)) changed = true
  if (repairUnits(lines, 'pk', dressed.length >= PK_UNIT_SIZE ? dressed : healthySkaters, players)) changed = true

  return changed
}

/* ────────────────────────── coachSetLineup ────────────────────────── */

export interface CoachLineupResult {
  lines: Lines
  /** Player ids who were left out (healthy but not dressed). */
  scratchIds: PlayerId[]
  /**
   * Why a healthy player was scratched, when it was for cause (not just depth).
   * Surfaced to the UI so the GM understands the coach's call.
   */
  scratchReasons?: Record<string, 'slumping' | 'unhappy' | 'tired'>
}

/** Stable per-id float (same hash as staff.ts) for reproducible coach noise. */
function lineupStableFloat(id: string, salt: number): number {
  let h = 5381
  for (let i = 0; i < id.length; i++) h = ((h << 5) + h + id.charCodeAt(i)) >>> 0
  h = (Math.imul(h ^ (salt >>> 0), 0x9e3779b1) + 0x85ebca77) >>> 0
  return (h >>> 0) / 4294967296
}

/**
 * How much a coach moves a player up/down the depth chart for current form,
 * morale, condition and match rust — on top of raw skill. Exactly 0 at neutral
 * inputs (form 0, morale 50, full condition, no rust) so a roster of neutral
 * players reproduces the old skill-only ordering. Form is the loudest lever (the
 * drama lever); morale next; tiredness and match rust are one-sided penalties.
 * Form/morale scale by coach rating — a poor coach under-reacts and leaves a
 * slumping player in too long.
 */
export function coachFormMoraleConditionAdj(p: Player, coach: StaffMember): number {
  const t = moodTerms(p, coach)
  return t.form + t.mood + t.tired + t.rust
}
function moodTerms(p: Player, coach: StaffMember): { form: number; mood: number; tired: number; rust: number } {
  const react = Math.max(0, Math.min(1, coach.rating / 90))
  const formAdj = Math.max(-6, Math.min(6, (p.form / 5) * 6)) * react // form is -5..5
  const moraleAdj = Math.max(-4, Math.min(4, ((p.morale - 50) / 50) * 4)) * react
  const condition = 100 - p.fatigue
  const conditionAdj = condition >= 60 ? 0 : -((60 - condition) / 60) * 10
  // Match rust: a just-returned player is eased back with sheltered minutes
  // (lower in the order) until he rounds into game shape — rustGames burns off
  // as he plays. One-sided, like the tiredness penalty; 0 when fully sharp.
  const rustAdj = p.rustGames ? -Math.min(6, p.rustGames) * 0.9 : 0
  return { form: formAdj, mood: moraleAdj, tired: conditionAdj, rust: rustAdj }
}

/**
 * The coach's full evaluation of a player for lineup/roster purposes: true
 * overall + specialty lean + form/morale/condition + a stable judgment-scaled
 * noise. Shared by coachSetLineup and the career NHL/AHL split so both reflect
 * the same realistic read. Deterministic.
 */
export function coachAdjustedScore(p: Player, coach: StaffMember): number {
  const t = coachTerms(p, coach)
  return t.rating + t.lean + t.eye + (t.form + t.mood + t.tired + t.rust) + t.status
}
/** The same read in its parts, so that he can say which one decided (lineupWhy.ts). */
export function coachTerms(p: Player, coach: StaffMember): Required<Omit<Terms, 'fit'>> {
  const trueOvr = ratedOverall(p)
  let specialtyBonus = 0
  const spec = coach.specialty ?? ''
  if (p.position !== 'G') {
    if (spec === 'Offense' || spec === 'Power Play') {
      specialtyBonus = (p.composites.scoring + p.composites.playmaking) / 2 - trueOvr
    } else if (spec === 'Defense' || spec === 'Penalty Kill') {
      specialtyBonus = (p.composites.defensiveZone + p.composites.takeaway) / 2 - trueOvr
    } else if (spec === 'Player Development') {
      specialtyBonus = p.age < 26 ? 3 : 0
    }
    specialtyBonus *= (90 - coach.rating) / 50
    specialtyBonus = Math.max(-4, Math.min(4, specialtyBonus))
  }
  const noiseBudget = 6 * (1 - coach.judgment / 100)
  const noise = (lineupStableFloat(p.id as string, 42) * 2 - 1) * noiseBudget
  return { rating: trueOvr, lean: specialtyBonus, eye: noise, ...moodTerms(p, coach), status: squadStatusAdj(p) }
}

/** #188: the GM's declared squad status is a directive the coach honours when he
 *  sets the lineup — a "key player" gets dressed and deployed like one even if a
 *  touch lower-rated on paper; "surplus" slides down. A modest nudge (never an
 *  override), neutral when unassigned so it stays byte-identical without a status. */
export function squadStatusAdj(p: Player): number {
  switch (p.squadStatus) {
    case 'keyPlayer': return 4
    case 'coreStarter': return 2
    case 'surplus': return -3
    default: return 0
  }
}

/**
 * The head coach builds the full lineup and decides who dresses vs sits.
 *
 * Coach quality model:
 *  - `coach.judgment` (0–100): how accurately the coach reads true overall.
 *    A weaker coach adds seeded noise to each player's "seen" score; a perfect
 *    coach ranks by true overall. The noise is stable per (playerId, salt) so
 *    the same coach always over/under-values the same players.
 *  - `coach.rating` (40–90): overall coaching quality. Higher → smaller noise
 *    budget AND smaller positional bias (weaker coaches over-weight the wrong
 *    composites).
 *  - `coach.specialty`: biases which composite the coach emphasises.
 *    "Offense" / "Power Play" → boosts scoring; "Defense" / "Penalty Kill" →
 *    boosts defensiveZone; "Player Development" → values potential; default →
 *    balanced.
 *
 * Dress rule: best 12 forwards + 6 defensemen + 2 goalies; remainder = scratches.
 * Never dress an injured player.
 * Runs repairLines for legality at the end.
 */
export function coachSetLineup(args: {
  roster: Player[]
  coach: StaffMember
  rng: Rng
  /** The league's finishing bar (archetypes.finishBarOf); the default bar when absent. */
  finishBar?: number
  /** The club's coach system (Team.coachSystem): system fit weighs who plays where. */
  system?: string | null
  /** Filled while he decides, for "Why?". Changes nothing. */
  trace?: LineupTrace
}): CoachLineupResult {
  const { roster, coach, rng, trace } = args

  // What his system fit is worth in this coach's system, in overall points: the sim scales his skill
  // composites by the fit multiplier, so a specialist plays about that much above his rating here and a
  // miscast man below it. It decides who dresses and the depth order as well as who plays with whom
  // (Max, 2026-12-21: a new coach with a new system should pick a different lineup). 0 with no system.
  const fitPts = (p: Player): number => (p.position === 'G' ? 0 : ratedOverall(p) * (systemFitMultiplier(p, args.system) - 1))

  /* ── 1. The coach's read of each player ── */
  // True overall + specialty lean + form/morale/condition + judgment noise + system fit.
  // Form/morale slide borderline players up or down and can scratch a slumping
  // or unhappy depth player; a clear star is never buried (the swing is capped).
  const coachScore = (p: Player): number => coachAdjustedScore(p, coach) + fitPts(p)

  /* ── 2. Split by position and filter healthy ── */
  // #171: a GM load-management rest is treated like unavailability — the coach
  // won't dress a resting player (he sits and his condition recovers).
  const healthy = roster.filter((p) => canDress(p) && !p.resting)
  const goalies = healthy.filter((p) => p.position === 'G')
  const defensemen = healthy.filter((p) => p.position === 'D')
  const forwards = healthy.filter((p) => p.position === 'C' || p.position === 'W')

  const sortByScore = (a: Player, b: Player): number =>
    coachScore(b) - coachScore(a) || (a.id < b.id ? -1 : 1)

  goalies.sort(sortByScore)
  defensemen.sort(sortByScore)
  forwards.sort(sortByScore)

  /* ── 3. Dress the best players ── */
  // Standard NHL dress: 12 forwards, 6 defensemen, 2 goalies = 20 total
  const dressedGoalies = goalies.slice(0, 2)
  const dressedDefense = defensemen.slice(0, 6)
  const dressedForwards = forwards.slice(0, 12)

  const dressed = new Set<string>([
    ...dressedGoalies.map((p) => p.id as string),
    ...dressedDefense.map((p) => p.id as string),
    ...dressedForwards.map((p) => p.id as string),
  ])
  if (trace) {
    for (const p of healthy) trace.dress[p.id as string] = { ...coachTerms(p, coach), fit: fitPts(p) }
    for (const [all, inn] of [[goalies, dressedGoalies], [defensemen, dressedDefense], [forwards, dressedForwards]] as const) {
      const last = inn[inn.length - 1]
      if (last) for (const p of all.slice(inn.length)) trace.ahead[p.id as string] = last.id as string
    }
  }

  /* ── 4. Build scratch list (healthy undressed + injured) ── */
  const scratchIds: PlayerId[] = roster
    .filter((p) => !dressed.has(p.id as string))
    .map((p) => p.id)

  // Label healthy scratches that sat for cause (not just depth), so the GM sees
  // the coach's reasoning. Tiredness > unhappiness > slump in priority.
  const scratchReasons: Record<string, 'slumping' | 'unhappy' | 'tired'> = {}
  for (const p of roster) {
    if (!canDress(p) || dressed.has(p.id as string)) continue
    if (p.resting || isTired(p.fatigue)) scratchReasons[p.id as string] = 'tired'
    else if (p.morale < 25) scratchReasons[p.id as string] = 'unhappy'
    else if (p.form <= -3) scratchReasons[p.id as string] = 'slumping'
  }

  /* ── 5. Build lines from dressed players (position-aware) ── */
  // WHO PLAYS WHICH LINE is ability-dominant. Fatigue/condition decide who RESTS
  // (the dress cut above), not where a dressed player slots: a tired star still
  // anchors line 1 rather than sliding to the 4th line. Form/morale add only a
  // small flavour, so an ability gap of more than a couple of points is never
  // overturned — the GM never finds his franchise centre buried on the wing.
  const depthScore = (p: Player): number => {
    const formNudge = Math.max(-2, Math.min(2, (p.form / 5) * 2))
    const moraleNudge = Math.max(-1.5, Math.min(1.5, ((p.morale - 50) / 50) * 1.5))
    return ratedOverall(p) + fitPts(p) + formNudge + moraleNudge
  }
  if (trace) {
    for (const p of [...dressedForwards, ...dressedDefense]) {
      trace.depth[p.id as string] = { rating: ratedOverall(p), fit: fitPts(p), form: Math.max(-2, Math.min(2, (p.form / 5) * 2)), mood: Math.max(-1.5, Math.min(1.5, ((p.morale - 50) / 50) * 1.5)) }
    }
  }
  const byDepth = (a: Player, b: Player): number =>
    depthScore(b) - depthScore(a) || (a.id < b.id ? -1 : 1)
  // Seat the left shot at the left slot and the right shot at the right when a
  // pair is split-handed; otherwise keep the better player on his natural side.
  const seatByHand = (pair: Player[]): [Player | undefined, Player | undefined] => {
    let [left, right] = [pair[0], pair[1]]
    if (left && right && left.handedness === 'R' && right.handedness === 'L') {
      const tmp = left; left = right; right = tmp
    }
    return [left, right]
  }

  // Use natural centres first. If short of four, promote the most CENTRE-CAPABLE
  // depth winger (high versatility, lowest score) — never a top scoring winger,
  // who stays on the wing. Surplus natural centres slide out to the wing.
  const naturalC = dressedForwards.filter((p) => p.position === 'C')
  const naturalW = dressedForwards.filter((p) => p.position === 'W')
  const canPlayCentre = (p: Player): boolean => (p.versatility ?? 50) >= 50

  // Centre-role fitness: skill PLUS a pivot bonus for the things that make a
  // centre rather than a winger (faceoffs, defensive responsibility). So when a
  // club is centre-deep, its best two-way pivots take the dot and a pure
  // playmaking centre slides to the wing where his offence plays up.
  const pivotBonus = (p: Player): number =>
    Math.max(-4, Math.min(4, (p.composites.faceoffWin - 50) * 0.05 + (p.composites.defensiveZone - 50) * 0.04))
  const centreFitness = (p: Player): number => depthScore(p) + pivotBonus(p)

  // Pick the four best CENTRES by pivot fitness; surplus centres join the wings.
  const centresByFitness = [...naturalC].sort((a, b) => centreFitness(b) - centreFitness(a) || (a.id < b.id ? -1 : 1))
  const centres: Player[] = centresByFitness.slice(0, 4)
  let wingPool: Player[] = [...naturalW, ...centresByFitness.slice(4)]
  if (centres.length < 4) {
    const need = 4 - centres.length
    const capable = wingPool.filter(canPlayCentre)
    const promote = (capable.length >= need ? capable : wingPool)
      .slice()
      .sort((a, b) => depthScore(a) - depthScore(b)) // worst-first → a depth (4th-line) centre
      .slice(0, need)
    const promoted = new Set(promote.map((p) => p.id))
    centres.push(...promote)
    wingPool = wingPool.filter((p) => !promoted.has(p.id))
  }
  // Best centre anchors line 1; a promoted depth winger lands on line 4.
  centres.sort(byDepth)
  wingPool.sort(byDepth)

  // Slot the two best available wings onto each line in turn (top wingers play
  // line 1), then let the coach build real lines from that depth order: a
  // finisher on each of the top nine, roles that fit together, a checking
  // fourth (arrangeForwardLines). Then seat them by handedness within the line.
  const units = arrangeForwardLines(centres.slice(0, 4), wingPool.slice(0, 8), {
    ability: depthScore,
    ...(args.finishBar !== undefined ? { finishBar: args.finishBar } : {}),
    system: args.system ?? null,
    ...(trace ? { trace } : {}),
  })
  if (trace) {
    centres.slice(0, 4).forEach((p, i) => { trace.depthRow[p.id as string] = i })
    wingPool.slice(0, 8).forEach((p, i) => { trace.depthRow[p.id as string] = Math.floor(i / 2) })
  }
  const fwdLines: Lines['forwards'] = []
  for (let i = 0; i < 4; i++) {
    const c = units[i]?.c
    const [lw, rw] = seatByHand((units[i]?.wings ?? []).filter(Boolean) as Player[])
    fwdLines.push([
      lw?.id ?? asPlayerId(''),
      c?.id ?? asPlayerId(''),
      rw?.id ?? asPlayerId(''),
    ])
  }

  // Defence: best pair first (by ability), then seat each pair by handedness.
  const orderedDefense = [...dressedDefense].sort(byDepth)
  if (trace) orderedDefense.forEach((p, i) => { trace.depthRow[p.id as string] = Math.floor(i / 2) })
  const defPairs: Lines['defensePairs'] = []
  for (let i = 0; i < 3; i++) {
    const [ld, rd] = seatByHand([orderedDefense[i * 2], orderedDefense[i * 2 + 1]].filter(Boolean) as Player[])
    defPairs.push([
      ld?.id ?? asPlayerId(''),
      rd?.id ?? asPlayerId(''),
    ])
  }

  const goalieSlots: Lines['goalies'] = [
    dressedGoalies[0]?.id ?? asPlayerId(''),
    dressedGoalies[1]?.id ?? dressedGoalies[0]?.id ?? asPlayerId(''),
  ]

  const allDressedSkaters = [...dressedForwards, ...dressedDefense]

  const lines: Lines = {
    forwards: fwdLines,
    defensePairs: defPairs,
    goalies: goalieSlots,
    powerPlayUnits: buildUnits('pp', allDressedSkaters),
    penaltyKillUnits: buildUnits('pk', allDressedSkaters),
  }

  /* ── 6. Run repairLines for legality ── */
  // Build a temporary Team shell (repairLines only reads team.lines + team.roster)
  const playersMap = new Map<PlayerId, Player>(roster.map((p) => [p.id, p]))
  const tempTeam: Team = {
    ...(roster[0] ? ({} as Team) : ({} as Team)), // structural placeholder
    roster: roster.map((p) => p.id),
    lines,
  } as unknown as Team
  repairLines(tempTeam, playersMap)

  // Use rng to avoid unused-parameter lint (rng is part of the public API for
  // future tie-breaking extensions; it's seeded so callers can rely on stability)
  void rng
  if (trace) trace.own = structuredClone(tempTeam.lines)

  return {
    lines: tempTeam.lines,
    scratchIds,
    ...(Object.keys(scratchReasons).length > 0 ? { scratchReasons } : {}),
  }
}

/* ────────────────────────── arrangeForwardLines ────────────────────────── */

/**
 * Relative even-strength ice for lines 1-4: how much a line's play is worth to
 * the night. Shapes the objective only (the sims deploy lines on their own).
 */
const LINE_WEIGHT = [1, 0.82, 0.66, 0.45] as const
/** Cost (in weighted ability points) of a top-nine line with nobody to finish. */
const NO_FINISHER_COST = 20
/** A checker (grinder, enforcer, two-way man) on the fourth line: its job. */
const FOURTH_LINE_CHECKER = 1.5
const MAX_PASSES = 40

export interface ForwardUnit { c: Player | undefined; wings: Array<Player | undefined> }

function noteSwap(trace: LineupTrace, was: ForwardUnit[], now: ForwardUnit[], partsOf: (u: ForwardUnit, i: number) => Record<SwapCause, number>): void {
  const rows = now.map((_, i) => i).filter((i) => was[i]!.c !== now[i]!.c || was[i]!.wings.some((p) => !now[i]!.wings.includes(p)))
  const men = (u: ForwardUnit): Player[] => [u.c, ...u.wings].filter((p): p is Player => !!p)
  const moved = rows.flatMap((i) => men(now[i]!).filter((p) => !men(was[i]!).includes(p)))
  if (moved.length !== 2) return
  const gain = { skill: 0, chem: 0, finisher: 0, checker: 0 }
  for (const i of rows) { const a = partsOf(was[i]!, i), b = partsOf(now[i]!, i); for (const k of Object.keys(gain) as SwapCause[]) gain[k] += b[k] - a[k] }
  const cause = (Object.keys(gain) as SwapCause[]).sort((a, b) => gain[b] - gain[a])[0]!
  const [x, y] = [moved[0]!.id as string, moved[1]!.id as string]
  trace.swap[x] = { cause, with: y }
  trace.swap[y] = { cause, with: x }
}

/**
 * How a coach builds forward lines out of the twelve he dressed, the way a real
 * one does: the best men still play the most (the depth order is the start and
 * every line's skill is weighted by its ice), but each of the top nine lines gets
 * a man who can finish when the roster has three, the roles fit together (the
 * same chemistry read the Tactics screen shows and both sims feel, including the
 * roles and duties the GM set), the coach's system counts (system fit), and the
 * fourth line is a checking line.
 *
 * Starts from the depth order (centres[i] and wings[2i], wings[2i+1] on line i)
 * and swaps centres with centres and wings with wings between lines while a swap
 * makes the lineup better. Deterministic: fixed scan order, strict improvement.
 */
export function arrangeForwardLines(
  centres: Array<Player | undefined>,
  wings: Array<Player | undefined>,
  opts: { ability: (p: Player) => number; finishBar?: number; system?: string | null; trace?: LineupTrace },
): ForwardUnit[] {
  const units: ForwardUnit[] = []
  for (let i = 0; i < FORWARD_LINE_COUNT; i++) units.push({ c: centres[i], wings: [wings[i * 2], wings[i * 2 + 1]] })
  const chem = opts.finishBar !== undefined ? { finishBar: opts.finishBar } : {}
  const abilityCache = new Map<string, number>()
  const ability = (p: Player): number => {
    let v = abilityCache.get(p.id as string)
    if (v === undefined) {
      v = opts.ability(p) * systemFitMultiplier(p, opts.system)
      abilityCache.set(p.id as string, v)
    }
    return v
  }
  /** One line's value in its parts: what a swap was for is the part it gained most in. */
  const partsOf = (u: ForwardUnit, i: number): Record<SwapCause, number> => {
    const ps = [u.wings[0], u.c, u.wings[1]].filter((p): p is Player => !!p)
    const skill = (LINE_WEIGHT[i] ?? 0.4) * ps.reduce((s, p) => s + ability(p), 0)
    return {
      skill, chem: ps.length === 3 ? skill * (lineSynergy(ps, chem).multiplier - 1) : 0,
      finisher: ps.length > 0 && i < 3 && !ps.some((p) => isFinisher(p, opts.finishBar)) ? -NO_FINISHER_COST : 0,
      checker: i === 3 ? FOURTH_LINE_CHECKER * ps.filter((p) => CHECKER_ROLES.has(lineRoleOf(p))).length : 0,
    }
  }
  const valueOf = (u: ForwardUnit, i: number): number => {
    const ps = [u.wings[0], u.c, u.wings[1]].filter((p): p is Player => !!p)
    if (ps.length === 0) return 0
    const w = LINE_WEIGHT[i] ?? 0.4
    const skill = ps.reduce((s, p) => s + ability(p), 0)
    let v = ps.length === 3 ? w * skill * lineSynergy(ps, chem).multiplier : w * skill
    if (i < 3 && !ps.some((p) => isFinisher(p, opts.finishBar))) v -= NO_FINISHER_COST
    if (i === 3) v += FOURTH_LINE_CHECKER * ps.filter((p) => CHECKER_ROLES.has(lineRoleOf(p))).length
    return v
  }
  const values = units.map(valueOf)
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    let best = 1e-6
    let apply: (() => void) | null = null
    for (let a = 0; a < units.length; a++) {
      for (let b = a + 1; b < units.length; b++) {
        const ua = units[a]!
        const ub = units[b]!
        const base = values[a]! + values[b]!
        // centre for centre
        {
          const na: ForwardUnit = { c: ub.c, wings: ua.wings }
          const nb: ForwardUnit = { c: ua.c, wings: ub.wings }
          const va = valueOf(na, a)
          const vb = valueOf(nb, b)
          if (va + vb - base > best) { best = va + vb - base; apply = () => { units[a] = na; units[b] = nb; values[a] = va; values[b] = vb } }
        }
        // wing for wing
        for (let x = 0; x < 2; x++) {
          for (let y = 0; y < 2; y++) {
            const wa = [...ua.wings]
            const wb = [...ub.wings]
            const t = wa[x]
            wa[x] = wb[y]
            wb[y] = t
            const na: ForwardUnit = { c: ua.c, wings: wa }
            const nb: ForwardUnit = { c: ub.c, wings: wb }
            const va = valueOf(na, a)
            const vb = valueOf(nb, b)
            if (va + vb - base > best) { best = va + vb - base; apply = () => { units[a] = na; units[b] = nb; values[a] = va; values[b] = vb } }
          }
        }
      }
    }
    if (!apply) break
    const before = opts.trace ? units.map((u) => ({ c: u.c, wings: [...u.wings] })) : null
    apply()
    if (before) noteSwap(opts.trace!, before, units, partsOf)
  }
  return units
}
