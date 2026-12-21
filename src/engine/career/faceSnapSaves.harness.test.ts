/**
 * Save maker for the portrait photo walk (scripts/dev/face-snap.mjs): one career before and after a trade, with
 * generated portraits on a few men. Runs only when asked; writes into an ISOLATED user-data folder whose
 * mods/<pack>/faces holds the portraits and their masks:
 *
 *   FACE_SNAP_SAVES=<userDataDir> FACE_SNAP_IDS=p01,p02,... npx vitest run src/engine/career/faceSnapSaves.harness.test.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { executeTrade } from '@engine/league/trades'
import { Career } from './career'

const OUT = process.env.FACE_SNAP_SAVES ?? ''
const IDS = (process.env.FACE_SNAP_IDS ?? '').split(',').filter(Boolean)

describe.skipIf(!OUT || IDS.length === 0)('save maker for portraits in the club sweater', () => {
  it('before and after a trade', () => {
    const meta: Record<string, string> = {}
    for (const when of ['before', 'after']) {
      const data = generateLeague({ seed: 77 })
      const teams = [...data.teams.values()]
      const [a, b] = ['BOS', 'DET'].map((x) => teams.find((t) => t.abbreviation === x)!) as [typeof teams[number], typeof teams[number]]
      const men = a.roster.map((id) => data.players.get(id)!).filter((p) => p.position !== 'G').slice(0, IDS.length)
      men.forEach((p, i) => { p.faceId = IDS[i]! })
      const back = b.roster.map((id) => data.players.get(id)!).find((p) => p.position === men[0]!.position)!
      const career = new Career(data, 77, a.id)
      if (when === 'after') executeTrade({ teams: data.teams, players: data.players, teamA: a.id, teamB: b.id, aGivesPlayerIds: [men[0]!.id], aGivesPicks: [], bGivesPlayerIds: [back.id], bGivesPicks: [], allPicks: [] })
      expect(career.getFaceClubs()[IDS[0]!]).toBe(when === 'after' ? b.id : a.id)
      mkdirSync(join(OUT, 'saves'), { recursive: true })
      writeFileSync(join(OUT, 'saves', `face-${when}.json`), JSON.stringify(career.exportSnapshot(`face-${when}`, new Date(0).toISOString())))
      meta.player = men[0]!.name
      meta.other = men[1]!.name
    }
    writeFileSync(join(OUT, 'face.meta.json'), JSON.stringify(meta))
  }, 600_000)
})
