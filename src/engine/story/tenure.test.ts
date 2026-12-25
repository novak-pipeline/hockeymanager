import { describe, expect, it } from 'vitest'
import { tenureOf } from './tenure'

const s = (year: number, games = 80, goals = 20, assists = 30): { year: number; games: number; goals: number; assists: number } => ({ year, games, goals, assists })

describe('a man and his old club', () => {
  it('adds up his seasons there and names the years they ran', () => {
    expect(tenureOf([s(2024), s(2022, 70, 10, 15), s(2023)])).toEqual({ games: 230, goals: 50, assists: 75, years: '2022 to 2025' })
  })
  it('a season split over two rows counts once; one he did not play in counts for nothing', () => {
    expect(tenureOf([s(2024, 40), s(2024, 41), s(2025, 0, 0, 0)])).toMatchObject({ games: 81, years: '2024 to 2025' })
  })
  it('two stints: the games, never the years between them', () => {
    expect(tenureOf([s(2018), s(2023)]).years).toBeUndefined()
    expect(tenureOf([])).toEqual({ games: 0, goals: 0, assists: 0 })
  })
})
