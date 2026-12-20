/**
 * Steam Cloud (docs/STEAM-DECK.md §Cloud saves): a save made on one machine must open on another (a desktop and a
 * Steam Deck share it), so a career snapshot may hold no absolute path, user name or machine folder.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

const MACHINE = [
  /[A-Za-z]:[\\/]{1,2}(?:Users|Program|Windows|hockey)/i, // C:\Users\…, C:/Program Files/…
  /\/(?:home|Users|mnt|media|run\/media)\/[^"\s]+/, // /home/deck/…, /Users/…
  /AppData|Application Support|\.local\/share|compatdata/i, // app-data roots (Proton's compatdata too)
  /file:\/\//i,
]

describe('a save is portable between machines', () => {
  it('a career snapshot carries no absolute path or machine folder', () => {
    const data = generateLeague({ seed: 31337 })
    const career = new Career(data, 31337, data.league.teams[0]!)
    career.advance(3)
    const json = JSON.stringify(career.exportSnapshot('Portable', '2026-12-20T00:00:00.000Z'))
    for (const re of MACHINE) expect(re.exec(json)?.[0] ?? null, String(re)).toBeNull()
  })
})
