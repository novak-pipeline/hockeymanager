/**
 * Room trust: what a pattern of badly handled men costs (Max, 2026-12-22: morale
 * should be "a factor to consider but not something super annoying").
 *
 * A grievance is personal (moraleMemory.ts), and a few at a time are a normal
 * season. When many men carry one at once, the others notice: everybody's mood
 * settles lower until the grievances fade or are put right. Measured before
 * this: a club run into the ground sat at the league's average mood.
 *
 * Kept light on purpose: the first few men are free, the pull is capped, only
 * the GM's own handling counts (never a trade, a new coach or naming a captain),
 * it heals by itself, and it adds no talks: one word from the room, and a line
 * on Dynamics that says what it is.
 */
import type { MoraleMemoryKind, Player } from '@domain'

const HANDLING: ReadonlySet<MoraleMemoryKind> = new Set<MoraleMemoryKind>([
  'scratched', 'buried', 'brokenPromise', 'contractSnub', 'ignored', 'dismissed',
  'tradeRequestIgnored', 'roleForced', 'letterTaken', 'movedDown', 'splitLine', 'outInMedia', 'calledOut',
])

/** His sore memories of your handling must add up to this before he counts. */
const SORE = 3
/** Men who can be sore without the room minding. */
export const ROOM_PATIENCE = 4
const PER_MAN = 1.3
export const MAX_ROOM_PULL = 10
/** The room's doubt alone never takes a man below this. */
const FLOOR = 40
/** Same daily drift as morale's own (condition.ts MORALE_DRIFT). */
const DRIFT = 0.05

const soreness = (p: Player): number =>
  -(p.moraleMemory ?? []).reduce((n, m) => n + (m.weight < 0 && HANDLING.has(m.kind) ? m.weight : 0), 0)

/** The men with a real grievance about how you handled them, sorest first. */
export function soreMen(roster: readonly Player[]): Player[] {
  return roster.map((p) => ({ p, s: soreness(p) })).filter((x) => x.s >= SORE)
    .sort((a, b) => b.s - a.s || (a.p.id < b.p.id ? -1 : 1)).map((x) => x.p)
}

/** How far the whole room's settling mood is pulled down (0 = they trust you). */
export function roomPull(roster: readonly Player[]): number {
  return Math.min(MAX_ROOM_PULL, Math.max(0, soreMen(roster).length - ROOM_PATIENCE) * PER_MAN)
}

/** One day of it: mutates morale. */
export function tickRoomTrust(roster: readonly Player[]): number {
  const pull = roomPull(roster)
  if (pull > 0) for (const p of roster) if (p.morale > FLOOR) p.morale = Math.max(FLOOR, p.morale - pull * DRIFT)
  return pull
}
