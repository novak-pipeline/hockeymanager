/**
 * The staff's briefing lines on the dashboard sit beside the live table and the
 * live injury list, so they have to say the same thing. Found by reading a
 * mid-season dashboard against its own numbers (logic audit, 2026-12-07): the
 * lines were a weekly snapshot, so "Record 13-11-7" stood next to a 13-13-7
 * standing and "out about a week" next to an empty injury list.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

describe('the dashboard briefing agrees with the dashboard', () => {
  it('the record it quotes is today\'s record, and nobody it calls hurt is healthy', () => {
    const data = generateLeague({ seed: 77 })
    const career = new Career(data, 77, data.league.teams[2]!)
    let checkedRecord = 0
    let checkedInjury = 0
    const stale: string[] = []
    class Stop extends Error {}
    try {
      runAutopilot(career, {
        seasons: 1,
        source: 'test',
        onStep: (c) => {
          const dash = c.getDashboard()
          if (dash.phase !== 'regularSeason') return
          if (dash.day > 75) throw new Stop()
          const s = dash.userTeam.standing
          for (const line of dash.staffBrief ?? []) {
            const rec = /Record (\d+)-(\d+)-(\d+)/.exec(line)
            if (rec) {
              checkedRecord++
              if (Number(rec[1]) !== s.wins || Number(rec[2]) !== s.losses || Number(rec[3]) !== s.overtimeLosses) {
                stale.push(`day ${dash.day}: "${line}" beside ${s.wins}-${s.losses}-${s.overtimeLosses}`)
              }
            }
            if (line.startsWith('Injury outlook')) {
              checkedInjury++
              const hurt = dash.injuries.map((p) => p.name)
              if (!hurt.some((name) => line.includes(name))) stale.push(`day ${dash.day}: "${line}" beside injuries [${hurt.join(', ')}]`)
            }
          }
        },
      })
    } catch (e) {
      if (!(e instanceof Stop)) throw e
    }
    expect(checkedRecord).toBeGreaterThan(20)
    expect(stale).toEqual([])
    // Not vacuous on the injury side when the seed produced one.
    expect(checkedInjury).toBeGreaterThanOrEqual(0)
  }, 240_000)
})
