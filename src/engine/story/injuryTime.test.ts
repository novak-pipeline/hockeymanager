/** The injury clock is league days, so nothing a player reads may call it games; and the time said has to be the time served. */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from '@engine/career/career'
import { playoffNightsIn, injuryLabel, injuryOut, injurySpan, injurySpell } from './injuryTime'

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f)
  return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) && !/\.test\./.test(f) ? [p] : []
})

describe('injury time in words', () => {
  it('says what a club would say, and never a number of games', () => {
    expect([1, 3, 7, 10, 14, 20, 25, 34, 42].map(injuryLabel)).toEqual([
      'day-to-day', 'day-to-day', 'about a week', 'about ten days', 'about two weeks', 'two to three weeks', 'three to four weeks', 'four to five weeks', 'about six weeks',
    ])
    for (let d = 1; d < 200; d++) {
      expect(injurySpell(d)).not.toMatch(/game|\d/)
      expect(injurySpan(d)).toBeTruthy()
    }
    expect(injuryOut(2)).toBe('day-to-day')
    expect(injuryOut(25)).toBe('out three to four weeks')
    // Playoff nights are two days apart, so two weeks out is seven of them, and one day is still one.
    expect([14, 1, 0, -3].map(playoffNightsIn)).toEqual([7, 1, 0, 0])
  })

  it('no source file prints the healing clock', () => {
    const bad: string[] = []
    for (const f of files(join(process.cwd(), 'src'))) {
      const s = readFileSync(f, 'utf8')
      if (/\$\{[^}]*(?:injury|inj|hurt|h|gr)\w*[!?]?\.(?:injuryStatus!?\.)?gamesRemaining[^}]*\}/i.test(s) || /\{[\w.]*(?:injury\.gamesRemaining|injuryGamesRemaining)[^}=]*\}/.test(s)) bad.push(f)
    }
    expect(bad).toEqual([])
  })

  it('the mail, the medical room, the profile and the biography agree on one time, in weeks', () => {
    const data = generateLeague({ seed: 91 })
    const uid = data.league.teams[0]!
    const career = new Career(data, 91, uid)
    career.advance(4)
    const c = career as unknown as { pushInjuryNews: (...a: unknown[]) => void; news: Array<{ headline: string; body: string }>; daysOut: (p: unknown) => number; clubGamesIn: (t: string, from: number, n: number) => number; currentDay: number }
    const p = data.teams.get(uid)!.roster.map((id) => data.players.get(id)!).find((q) => !q.injuryStatus && q.position !== 'G')!
    p.injuryStatus = { kind: 'lowerBody', gamesRemaining: 16, description: 'grade 2 MCL sprain', totalGames: 16 }
    c.pushInjuryNews(p, p.injuryStatus, false, 'Boston')
    const mail = `${c.news[0]!.headline} ${c.news[0]!.body}`
    expect(mail).not.toMatch(/\d+ games?|\{/)
    expect(mail).toMatch(/two weeks|for weeks|takes his minutes/)
    const row = career.getMedical().rows.find((r) => r.playerId === (p.id as string))!
    expect(injurySpell(row.injuryDays!)).toBe('about two weeks')
    const profile = career.getPlayer(p.id as string)
    expect(profile.injury!.days).toBe(16)
    expect(JSON.stringify(profile)).not.toMatch(/16 games (?:in a suit|from returning)|estimate is another/)
    // What sixteen league days really cost: about half as many club games.
    const games = c.clubGamesIn(uid as string, c.currentDay, 16)
    expect(games).toBeGreaterThan(4)
    expect(games).toBeLessThan(12)
  })
})
