/**
 * Mood is catching (locker-room depth, WORK-QUEUE entry U).
 *
 * After a game each man is pulled a little toward the people he spends the
 * season with: friends, the veteran who took him in, his linemates, and the men
 * who wear letters. Small and bounded: at most half a point up or a quarter
 * down in a night, against the daily drift back to his own level, so a sour
 * group can cool a man and never sink him. Bad
 * mood travels half as well as good, and a professional catches less of either.
 *
 * Friendships also form here. Clubs used to open with at most three bonds and
 * hardly ever make another; men who play half a season side by side now grow
 * into friends, within a limit per man and per club.
 *
 * Runs for every league club alike. Pure given the caller's seeded Rng.
 */
import type { Lines, Player } from '@domain'
import type { Rng } from '@engine/shared/rng'
import type { LockerRoomState, Relationship } from './lockerRoom'

const UP_RATE = 0.035
const DOWN_RATE = 0.0175
const MAX_UP = 0.5
const MAX_DOWN = 0.25

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)
const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`)

export interface MoodTie { id: string; weight: number; why: 'friend' | 'mentor' | 'linemate' | 'captain' | 'alternate' }

/** Everyone whose mood rubs off on this man, and how much. */
export function moodTies(
  id: string, state: LockerRoomState, lines: Lines | undefined, familiarity: ReadonlyMap<string, number>,
): MoodTie[] {
  const ties = new Map<string, MoodTie>()
  const add = (t: MoodTie): void => {
    if (t.id === id) return
    const cur = ties.get(t.id)
    if (!cur || t.weight > cur.weight) ties.set(t.id, t)
  }
  for (const r of state.relationships) {
    if (r.kind === 'friendship' && (r.a === id || r.b === id)) {
      add({ id: r.a === id ? r.b : r.a, weight: r.strength / 100, why: 'friend' })
    } else if (r.kind === 'mentorship' && r.b === id) {
      add({ id: r.a, weight: 0.3 + r.strength / 200, why: 'mentor' })
    }
  }
  for (const unit of [...(lines?.forwards ?? []), ...(lines?.defensePairs ?? [])]) {
    const ids = unit.map((x) => x as string)
    if (!ids.includes(id)) continue
    for (const other of ids) {
      add({ id: other, weight: 0.4 * ((familiarity.get(pairKey(id, other)) ?? 0) / 100), why: 'linemate' })
    }
  }
  const influence = new Map(state.influence)
  if (state.captainId) add({ id: state.captainId, weight: 0.5 * ((influence.get(state.captainId) ?? 40) / 100), why: 'captain' })
  for (const a of state.alternateIds) add({ id: a, weight: 0.25 * ((influence.get(a) ?? 40) / 100), why: 'alternate' })
  return [...ties.values()].filter((t) => t.weight > 0.02)
}

/** One night of it: mutates morale, reading everybody's mood from before. */
export function spreadMood(state: LockerRoomState, roster: Player[], lines: Lines | undefined): void {
  const fam = new Map(state.familiarity)
  const before = new Map(roster.map((p) => [p.id as string, p.morale]))
  for (const p of roster) {
    let sum = 0
    let total = 0
    for (const t of moodTies(p.id as string, state, lines, fam)) {
      const m = before.get(t.id)
      if (m === undefined) continue
      sum += t.weight * m
      total += t.weight
    }
    if (total <= 0) continue
    const gap = sum / total - (before.get(p.id as string) ?? p.morale)
    // More people close to him, more of it reaches him; a pro shrugs some off.
    const reach = Math.min(1, total) * clamp(1.3 - p.personality.professionalism * 0.03, 0.7, 1.27)
    const step = gap > 0 ? Math.min(MAX_UP, gap * UP_RATE * reach) : Math.max(-MAX_DOWN, gap * DOWN_RATE * reach)
    p.morale = clamp(p.morale + step, 0, 100)
  }
}

/* ───────────────────────── friendships form ───────────────────────── */

/** Familiarity (2 a game together, fading apart) that makes men friends. */
const BOND_FAMILIARITY = 60
const MAX_FRIENDSHIPS_PER_CLUB = 9
const MAX_FRIENDS_PER_MAN = 3
const BOND_CHANCE = 0.12

function compatible(a: Player, b: Player): boolean {
  if (a.personality.temperament <= 6 && b.personality.temperament <= 6) return false
  return Math.abs(a.age - b.age) <= 6 || (a.nationality !== undefined && a.nationality === b.nationality)
}

/**
 * Weekly: men with a long run side by side may become friends. Returns the new
 * bonds. A friendship that has faded to nothing gives up its place.
 */
export function formFriendships(state: LockerRoomState, roster: Player[], year: number, rng: Rng): Relationship[] {
  state.relationships = state.relationships.filter((r) => r.kind !== 'friendship' || r.strength > 5)
  const byId = new Map(roster.map((p) => [p.id as string, p]))
  const taken = new Set(state.relationships.map((r) => pairKey(r.a, r.b)))
  const count = new Map<string, number>()
  let club = 0
  for (const r of state.relationships) {
    if (r.kind !== 'friendship') continue
    club++
    count.set(r.a, (count.get(r.a) ?? 0) + 1)
    count.set(r.b, (count.get(r.b) ?? 0) + 1)
  }
  const made: Relationship[] = []
  const ready = state.familiarity.filter(([, v]) => v >= BOND_FAMILIARITY).sort((x, y) => (x[0] < y[0] ? -1 : 1))
  for (const [key] of ready) {
    if (club >= MAX_FRIENDSHIPS_PER_CLUB) break
    if (taken.has(key)) continue
    const [aId, bId] = key.split('|') as [string, string]
    const a = byId.get(aId)
    const b = byId.get(bId)
    if (!a || !b || !compatible(a, b)) continue
    if ((count.get(aId) ?? 0) >= MAX_FRIENDS_PER_MAN || (count.get(bId) ?? 0) >= MAX_FRIENDS_PER_MAN) continue
    // Loyal men make friends more easily.
    const loyal = (a.personality.loyalty + b.personality.loyalty) / 2
    if (!rng.chance(clamp(BOND_CHANCE * (1 + (loyal - 10.5) * 0.08), 0.03, 0.3))) continue
    const rel: Relationship = { a: aId, b: bId, kind: 'friendship', strength: rng.range(35, 50), sinceYear: year }
    state.relationships.push(rel)
    made.push(rel)
    club++
    count.set(aId, (count.get(aId) ?? 0) + 1)
    count.set(bId, (count.get(bId) ?? 0) + 1)
  }
  return made
}

/** His friends in this room, closest first. */
export function friendsOf(state: LockerRoomState | null | undefined, id: string, min = 25): Array<{ id: string; strength: number }> {
  return (state?.relationships ?? [])
    .filter((r) => r.kind === 'friendship' && r.strength >= min && (r.a === id || r.b === id))
    .map((r) => ({ id: r.a === id ? r.b : r.a, strength: r.strength }))
    .sort((x, y) => y.strength - x.strength || (x.id < y.id ? -1 : 1))
}
