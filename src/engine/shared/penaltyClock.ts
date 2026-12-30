/**
 * The penalty clocks of one club, for all three sims: at most two minors run at once. A third man sent off sits down at once, but his two minutes
 * start only when one of the first two is over (time run out or a power-play goal), so a club is never short for less than it was given.
 * Times are absolute game-clock seconds.
 */
export interface PenaltyClock {
  /** When it starts to run (left out: from the start). */
  from?: number
  expiresAt: number
}

export const MAX_RUNNING = 2

/** When a penalty given at `now` starts: at once, or when the club is down to one running clock. */
export function penaltyStart(list: readonly PenaltyClock[], now: number): number {
  const ends = list.map((p) => p.expiresAt).filter((e) => e > now).sort((a, b) => b - a)
  return ends.length < MAX_RUNNING ? now : ends[MAX_RUNNING - 1]!
}

/** Clocks running at `now` (what the club is short of on the ice). */
export function running(list: readonly PenaltyClock[], now: number): number {
  let n = 0
  for (const p of list) if (p.expiresAt > now && (p.from ?? -Infinity) <= now) n++
  return Math.min(MAX_RUNNING, n)
}

/** A power-play goal at `now`: the running minor with the least left is over, and whoever was waiting for a clock starts his. */
export function releaseEarliest<T extends PenaltyClock>(all: readonly T[], now: number): T[] {
  const list = all.filter((p) => p.expiresAt > now)
  let out: T | null = null
  for (const p of list) if ((p.from ?? -Infinity) <= now && (!out || p.expiresAt < out.expiresAt)) out = p
  const kept = list.filter((p) => p !== out && (p.from ?? -Infinity) <= now)
  for (const p of list.filter((q) => q !== out && (q.from ?? -Infinity) > now).sort((a, b) => a.from! - b.from!)) {
    const from = penaltyStart(kept, now)
    kept.push({ ...p, from, expiresAt: from + (p.expiresAt - p.from!) })
  }
  return kept
}
