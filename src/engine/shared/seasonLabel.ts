/**
 * One way to name a season: "2026-27", by the year it starts in. A title, a playoff award, a retirement or anything
 * else that happened in the spring carries the spring year: the 2027 champions won the 2026-27 season.
 */
export function seasonLabel(startYear: number): string {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`
}

/** The spring a season ends in: the year of its title. */
export function titleYear(startYear: number): number {
  return startYear + 1
}

/** The season a date belongs to: in the summer, the one the club is building for. */
export function managedSeasonLabel(year: number, phase: string): string {
  return seasonLabel(phase === 'offseason' ? year + 1 : year)
}
