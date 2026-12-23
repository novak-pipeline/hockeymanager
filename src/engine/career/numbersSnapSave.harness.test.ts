/**
 * Save maker for the numbers photo walk (scripts/dev/numbers-snap.mjs), fictional world only: a midseason save with an
 * analyst, reports of every kind and two seasons behind it, one without an analyst, and one at the wrap. Runs only
 * when asked: NUMBERS_FROM=<a spring save of the measuring tape> NUMBERS_SNAP_SAVES=<dir>
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

const OUT = process.env.NUMBERS_SNAP_SAVES ?? ''
const FROM = process.env.NUMBERS_FROM ?? ''

/* eslint-disable @typescript-eslint/no-explicit-any */
describe.skipIf(!OUT || !FROM)('save maker for the numbers', () => {
  it('writes the saves', () => {
    mkdirSync(join(OUT, 'saves'), { recursive: true })
    const write = (c: Career, n: string): void => writeFileSync(join(OUT, 'saves', `${n}.json`), JSON.stringify(c.exportSnapshot(n, new Date(0).toISOString())))
    const c = Career.fromSnapshot(JSON.parse(readFileSync(FROM, 'utf8')))
    const i = c as any
    const plain = Career.fromSnapshot(JSON.parse(readFileSync(FROM, 'utf8')))
    ;(plain as any).dataAnalyst = null
    write(plain, 'none')
    if (!i.dataAnalyst) c.hireDataAnalyst([...c.getDataAnalyst().candidates].sort((a, b) => b.rating - a.rating)[0]!.id)
    const men = i.numbersMen().filter((m: any) => m.gp >= 25)
    const by = (pos: string): any[] => men.filter((m: any) => m.pos === pos).sort((a: any, b: any) => (pos === 'G' ? b.sa - a.sa : b.g + b.a - a.g - a.a))
    const [F, G] = [by('F'), by('G')]
    const asks: Array<['team' | 'player' | 'compare', string[]]> = [['team', [c.userTeamId as string]], ['compare', [F[2].id, F[9].id]], ['player', [F[14].id]], ['player', [G[1].id]], ['compare', [G[0].id, G[3].id]]]
    for (const [k, ids] of asks) { console.log(c.requestNumbersReport(k, ids)); c.advance(2) }
    c.requestNumbersReport('player', [F[5].id])
    write(c, 'mid')
    let done = false
    const wrapped = i.wrapped.years.length
    runAutopilot(c, { seasons: 1, source: 'vanilla', onStep: () => { if (!done && i.wrapped.years.length > wrapped && i.wrapped.pendingYear !== null) { done = true; write(c, 'wrap') } } })
    expect(done).toBe(true)
  }, 900_000)
})
