/**
 * Save maker for the photo walk of four small gaps (scripts/dev/gap-snap.mjs):
 * a GM who retired (the farewell), a loaned NHL teenager away at the World
 * Juniors with a drafted college prospect in the organisation (class year),
 * and a defenceman's goal waiting in the Feed as a re-created point shot.
 * Runs only when asked; writes into an ISOLATED user-data folder:
 *
 *   GAP_SNAP_SAVES=<dir> [AP_MOD_DB=<database.json>] npx vitest run src/engine/career/gapSnapSave.harness.test.ts --no-file-parallelism
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import type { Player } from '@domain'
import { computeComposites, ratedOverall } from '@engine/ratings/composites'
import { Career } from './career'

const OUT = process.env.GAP_SNAP_SAVES ?? ''
/* eslint-disable @typescript-eslint/no-explicit-any */

function data(seed: number): any {
  const db = process.env.AP_MOD_DB
  return db && existsSync(db)
    ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(db, 'utf8'))), { seed })
    : generateLeague({ seed })
}

function save(career: Career, name: string, extra: Record<string, unknown> = {}): void {
  mkdirSync(join(OUT, 'saves'), { recursive: true })
  writeFileSync(join(OUT, 'saves', `${name}.json`), JSON.stringify(career.exportSnapshot(name, new Date(0).toISOString())))
  writeFileSync(join(OUT, `${name}.meta.json`), JSON.stringify(extra, null, 2))
}

function stepDay(career: Career): void {
  if (career.getStaffMeeting()) career.submitStaffMeeting({})
  career.step()
}

describe.skipIf(!OUT)('save maker for the four gaps', () => {
  it('a retired GM', () => {
    const d = data(4111)
    const career = new Career(d, 4111, d.league.teams[0]!)
    const c = career as any
    career.startAtOffseason()
    const gm = c.ensureGM()
    Object.assign(gm, { seasons: 14, wins: 610, losses: 470, cupWins: 1, playoffApps: 10 })
    Object.assign(gm.stints[gm.stints.length - 1], { seasons: 14, wins: 610, losses: 470, cupWins: 1 })
    const r = career.retireGM()
    expect(r.ok).toBe(true)
    save(career, 'gap-retired')
  }, 600_000)

  it('a loaned teenager at the World Juniors, and a college prospect', () => {
    const seed = 2033
    const d = data(seed)
    const career = new Career(d, seed, d.league.teams[0]!)
    const c = career as any
    // His third-best forward is eighteen: release him to his country.
    const fs = c.userTeam.roster.map((id: any) => c.data.players.get(id)).filter((p: Player) => p.position === 'C' || p.position === 'W')
      .sort((a: Player, b: Player) => ratedOverall(b) - ratedOverall(a))
    const teen: Player = fs[2]
    teen.age = 18
    if (!teen.nationality || teen.nationality === '[None]') teen.nationality = 'Canada'
    for (const g of [teen.ratings.technical, teen.ratings.physical, teen.ratings.mental]) if (g) for (const k of Object.keys(g)) (g as any)[k] = Math.max((g as any)[k], 85)
    teen.composites = computeComposites(teen.ratings, teen.role, teen.position)
    delete teen.baseOverall
    career.setWjRelease(teen.id as string, 'loan')
    // A drafted college player is ours: the class year shows on his profile and the Development page.
    let college: Player | null = null
    for (const comp of c.data.league.competitions ?? []) {
      if (comp.abbrev !== 'NCAA') continue
      for (const tid of comp.teamIds) for (const pid of c.data.teams.get(tid)?.roster ?? []) {
        const p = c.data.players.get(pid)
        if (!college && p && !p.rightsTeamId && p.collegeYear >= 3) college = p
      }
    }
    if (college) { college.rightsTeamId = c.userTeamId; college.nhlDrafted = true; college.draftYear = c.year - 2; college.draftRound = 3; college.draftOverall = 77 }
    for (let i = 0; i < 400 && !teen.intlDuty; i++) stepDay(career)
    expect(teen.intlDuty?.loaned).toBe(true)
    stepDay(career)
    save(career, 'gap-wj', { teen: teen.name, teenId: teen.id, college: college?.name ?? null, collegeId: college?.id ?? null })
  }, 3_600_000)

  it('a defenceman goal in the Feed, re-created from the point', () => {
    const seed = 6060
    const d = data(seed)
    const career = new Career(d, seed, d.league.teams[0]!)
    const c = career as any
    let found: any = null
    for (let i = 0; i < 200 && !found; i++) {
      stepDay(career)
      const posted = new Set<string>()
      for (const n of career.getFeed().posts) if (n.highlight?.kind === 'moment' && n.highlight.momentIds.length === 1) posted.add(n.highlight.momentIds[0]!)
      for (const m of c.highlightDesk.moments) {
        if (!posted.has(m.id) || m.tape !== 'reenact' || c.data.players.get(m.playerId)?.position !== 'D') continue
        const clip = career.getHighlightClip(m.id)
        if (clip?.pointShot) { found = { id: m.id, name: c.data.players.get(m.playerId).name, caption: clip.caption }; break }
      }
    }
    expect(found).toBeTruthy()
    save(career, 'gap-dgoal', found)
  }, 3_600_000)
})
