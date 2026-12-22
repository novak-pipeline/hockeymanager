/**
 * The promise ledger audit (U, 2026-12-22): every kind of promise that can enter
 * the ledger has a subject, a finite due date from the calendar inside the season
 * cycle it was made in, and a way to be kept or broken; old saves are repaired.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { PlayerPromise, PromiseKeep, PromiseKind } from '@engine/league/interactions'
import { PROMISE_KINDS } from '@engine/league/interactions'
import { DECISION_EVENTS } from '@engine/story/decisionEvents'
import { CLUB_SCENES } from '@engine/story/clubScenes'
import { Career } from './career'
import { dayToDateISO } from './views'
import { ahlPlayoffsEndDay, describePromise, promiseDueISO, repairPromises, RETIRED_PROMISE_LABELS } from './promiseLedger'

const KEEPS: PromiseKeep[] = ['minutesUp', 'holdMinutes', 'minutesDown', 'dressed', 'stays']
const combos: Array<{ kind: PromiseKind; keep?: PromiseKeep }> = PROMISE_KINDS.flatMap((kind): Array<{ kind: PromiseKind; keep?: PromiseKeep }> =>
  kind === 'iceTime' ? KEEPS.map((keep) => ({ kind, keep })) : [{ kind }])

type Internals = {
  promiseTerms(kind: PromiseKind, player: unknown, keep?: PromiseKeep): Partial<PlayerPromise> & { year: number }
  evaluatePlayerPromises(day: number): void
  playerPromises: PlayerPromise[]
  phase: string
  currentDay: number
  lastRegularDay(): number
}

describe('promise ledger: every kind is a real promise', () => {
  it('no scene files a non-promise, and every scene promise is a known kind', () => {
    const retired = new Set(RETIRED_PROMISE_LABELS)
    for (const ev of [...DECISION_EVENTS, ...CLUB_SCENES]) {
      for (const o of ev.options) {
        const k = o.effects.promise
        if (!k) continue
        expect(PROMISE_KINDS, `${ev.id}/${o.id}`).toContain(k)
        expect(retired.has(o.label), `${ev.id}/${o.id} files "${o.label}"`).toBe(false)
        if (o.effects.promiseKeep) expect(k, `${ev.id}/${o.id}`).toBe('iceTime')
      }
    }
  })

  const data = generateLeague({ seed: 4411 })
  const career = new Career(data, 4411, data.league.teams[2]!)
  const c = career as unknown as Internals
  const team = data.teams.get(data.league.teams[2]!)!
  const player = data.players.get(team.roster[0]!)!

  for (const phase of ['regularSeason', 'playoffs'] as const) {
    for (const { kind, keep } of combos) {
      it(`${kind}${keep ? `/${keep}` : ''} said in the ${phase}: subject, finite calendar due date, keep/break rule`, () => {
        const savedPhase = c.phase
        const savedDay = c.currentDay
        c.phase = phase
        c.currentDay = phase === 'regularSeason' ? 40 : c.lastRegularDay() + 5
        const terms = c.promiseTerms(kind, player, keep)
        c.phase = savedPhase
        c.currentDay = savedDay
        const pr: PlayerPromise = {
          id: 'pp-t', playerId: player.id as string, kind, text: 'You have my word.', day: 40,
          status: 'open', ...(keep ? { keep } : {}), ...(kind === 'farmTrip' ? { subject: 'Hartford Wolf Pack' } : {}),
          ...terms,
        }
        const made = career.year
        const due = promiseDueISO(pr)
        expect(due).toMatch(/^\d{4}-\d{2}-\d{2}$/)
        // Inside the cycle: never later than five weeks into the NEXT season.
        expect(due <= dayToDateISO(made + 1, 36), `${kind} due ${due}`).toBe(true)
        expect(due >= dayToDateISO(made, 1)).toBe(true)
        if (kind === 'farmTrip') expect(due).toBe(dayToDateISO(made, ahlPlayoffsEndDay(made)))
        if (phase === 'regularSeason' && kind === 'iceTime') {
          expect(pr.dueDay! <= c.lastRegularDay()).toBe(true)
        }
        const row = describePromise(pr)
        if (process.env.PL_PRINT) process.stdout.write(`[${phase}] ${kind}/${keep ?? '-'}: ${row.about} | due ${due} | ${row.keepRule}\n`)
        expect(row.about.length).toBeGreaterThan(3)
        expect(row.keepRule).toMatch(/Kept /)
        expect(row.keepRule).toMatch(/\d{4}/)
        expect(JSON.stringify(row)).not.toMatch(/undefined|NaN/)
        expect(row.outcome).toBeUndefined()
        expect(describePromise({ ...pr, status: 'kept', outcome: 'Done.' }).outcome).toBe('Done.')
        expect(describePromise({ ...pr, status: 'broken' }).outcome).toBe('Broken.')
      })
    }
  }

  it('in-season kinds with a due day settle on it (kept or broken, never left open)', () => {
    c.phase = 'regularSeason'
    c.currentDay = 40
    const made: PlayerPromise[] = []
    for (const { kind, keep } of combos) {
      if (kind === 'newDeal' || kind === 'farmTrip') continue // settled at the rollover / when the offseason opens
      const terms = c.promiseTerms(kind, player, keep)
      if (terms.dueDay === undefined) continue
      made.push({ id: `pp-${kind}-${keep ?? ''}`, playerId: player.id as string, kind, text: 'x', day: 40, status: 'open', ...(keep ? { keep } : {}), ...terms })
    }
    c.playerPromises = made.map((p) => ({ ...p }))
    // Run the calendar to the end of the regular season (grace extensions included).
    for (let d = 41; d <= c.lastRegularDay(); d++) c.evaluatePlayerPromises(d)
    for (const pr of c.playerPromises) {
      expect(pr.status, `${pr.kind}/${pr.keep ?? ''}`).not.toBe('open')
      expect(pr.outcome, `${pr.kind}/${pr.keep ?? ''}`).toBeTruthy()
    }
    c.playerPromises = []
  })
})

describe('promise ledger: old saves', () => {
  it('repairs the farm trip, retires subjectless entries, drops junk, never throws', () => {
    const base = { playerId: 'p1', day: 190, status: 'open' as const }
    const out = repairPromises([
      { ...base, id: 'a', kind: 'iceTime', text: 'Go. Watch the run in person.', year: 2030, dueDay: 35, baselineGp: 0, baselineToi: 0 },
      { ...base, id: 'b', kind: 'iceTime', text: 'Hear him out fully this time', year: 2029, dueDay: 120 },
      { ...base, id: 'c', kind: 'iceTime', text: '"You keep your spot. Shoot more."', year: 2029, dueDay: 120 },
      { ...base, id: 'd', kind: 'bogus', text: 'x', year: 2029 },
      { id: 'e' },
      null,
      'nonsense',
    ], { year: 2029, phase: 'playoffs' })
    expect(out.map((p) => p.id)).toEqual(['a', 'c'])
    const trip = out[0]!
    expect(trip.kind).toBe('farmTrip')
    expect(trip.year).toBe(2029)
    expect(promiseDueISO(trip)).toBe(dayToDateISO(2029, ahlPlayoffsEndDay(2029)))
    expect(promiseDueISO(trip).slice(0, 4)).toBe('2030')
    expect(promiseDueISO(trip).slice(5, 7)).toBe('06')
    expect(out[1]!.keep).toBe('holdMinutes')
    expect(repairPromises(undefined, { year: 2029, phase: 'regularSeason' })).toEqual([])
    // Once that spring is over, the trip reads as kept.
    const later = repairPromises([{ ...base, id: 'a', kind: 'iceTime', text: 'Go. Watch the run in person.', year: 2030, dueDay: 35 }], { year: 2030, phase: 'regularSeason' })
    expect(later[0]!.status).toBe('kept')
    expect(describePromise(later[0]!).outcome).toMatch(/building/)
  })
})
