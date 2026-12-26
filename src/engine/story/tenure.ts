/**
 * What a man did in his old club's sweater, for the video board on the night he comes back. Counted from the seasons on
 * record; the years are given only when they run without a break, so a man with two stints is never credited with the gap.
 */
import { titleYear } from '@engine/shared/seasonLabel'

export interface Tenure { games: number; goals: number; assists: number; /** "2019 to 2026": the autumn he came, the spring of his last season on record. */ years?: string }
export interface TenureSeason { year: number; games: number; goals: number; assists: number }

export function tenureOf(seasons: readonly TenureSeason[]): Tenure {
  const played = seasons.filter((s) => s.games > 0)
  const years = [...new Set(played.map((s) => s.year))].sort((a, b) => a - b), first = years[0], last = years[years.length - 1]
  const sum = (k: 'games' | 'goals' | 'assists'): number => played.reduce((n, s) => n + s[k], 0)
  return {
    games: sum('games'), goals: sum('goals'), assists: sum('assists'),
    ...(first !== undefined && last !== undefined && last - first + 1 === years.length ? { years: `${first} to ${titleYear(last)}` } : {}),
  }
}
