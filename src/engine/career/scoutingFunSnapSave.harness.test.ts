/**
 * Save maker for the scouting photo walk (scripts/dev/scouting-fun-snap.mjs): one fictional career, saved twice.
 * `scouting-winter`: mid-season, one kid backed, one more free to back. `scouting-draft`: the entry draft is open.
 * Also prints a handful of the real lines for reading. Runs only when asked, into an ISOLATED user-data folder:
 *
 *   SFUN_SAVES=<dir> npx vitest run src/engine/career/scoutingFunSnapSave.harness.test.ts --no-file-parallelism
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

/* eslint-disable @typescript-eslint/no-explicit-any */
const OUT = process.env.SFUN_SAVES ?? ''
const SEED = Number(process.env.SFUN_SEED ?? 2029)

describe.skipIf(!OUT)('save maker for the scouting walk', () => {
  it('a winter save and a draft-day save', () => {
    const data = generateFictionalWorld({ seed: SEED })
    const c: any = new Career(data, SEED, data.league.teams[4]!)
    const until = (done: (x: any) => boolean): void => {
      try { runAutopilot(c, { seasons: 1, source: 'sfunSnap', onStep: (x) => { if (done(x)) throw new Error('STOP') } }) } catch (e) { if (!/STOP/.test(String(e))) throw e }
    }
    const save = (slot: string): void => {
      mkdirSync(join(OUT, 'saves'), { recursive: true })
      writeFileSync(join(OUT, 'saves', `${slot}.json`), JSON.stringify(c.exportSnapshot(slot, new Date(0).toISOString())))
    }
    until((x) => x.seasonPhase === 'regularSeason' && x.getDay() >= 100)
    const board = c.getDraftRankings().scoutBoard.filter((r: any) => r.seen && c.canBack(c.data.players.get(r.playerId)))
    const nights = (id: string): number => (c.scoutNights.get(id) ?? []).reduce((s: number, l: any) => s + l.n, 0)
    const kid = board.slice(6, 40).sort((a: any, b: any) => nights(b.playerId) - nights(a.playerId))[0]
    const second = board.slice(0, 40).filter((r: any) => r.playerId !== kid.playerId).sort((a: any, b: any) => nights(b.playerId) - nights(a.playerId))[0]
    const meta: any = { kid: { id: kid.playerId, name: kid.name }, second: { id: second.playerId, name: second.name }, lines: [] }
    meta.lines.push(c.getPlayer(second.playerId).scoutClues, c.getPlayer(kid.playerId).scoutClues)
    save('scouting-winter')
    expect(c.backProspect(kid.playerId, true).ok).toBe(true)
    expect(c.backProspect(second.playerId, true).ok).toBe(true)
    meta.lines.push(c.getPlayer(kid.playerId).myGuy, c.getPlayer(second.playerId).myGuy)
    until((x) => x.offseason?.stage === 'draft' && x.draftOpen())
    meta.wanted = c.getDraft().wanted
    save('scouting-draft')
    // The payoff takes years to come round. Play the draft out, then hand the backed kid four seasons' worth of
    // games on his new club, so the mail can be photographed. The state is staged; the mail is the game's own.
    c.autoDraft()
    const pid = kid.playerId, p = c.data.players.get(pid)
    c.tellDraftPayoff()
    const z = { goals: 0, assists: 0, shots: 0 }
    const club = c.data.teams.get(c.offseason.draft.selections.find((s: any) => s.playerId === pid)?.teamId ?? c.userTeamId)
    p.age = 23
    p.stats.push({ season: c.year - 1, teamId: club.id, gamesPlayed: 163, ev: { ...z }, pp: { ...z }, pk: { ...z }, plusMinus: 0, penaltyMinutes: 0, saves: 0, shotsAgainst: 0, goalsAgainst: 0, shutouts: 0 })
    for (const t of c.data.teams.values()) t.roster = t.roster.filter((id: string) => id !== pid)
    club.roster.push(pid)
    c.payoffLog = null
    c.kidFactsMemo = null
    c.tellDraftPayoff()
    meta.mail = c.news.filter((n: any) => n.playerId === pid || n.playerId === second.playerId).slice(0, 8).map((n: any) => ({ h: n.headline, b: n.body, by: n.speaker }))
    save('scouting-payoff')
    writeFileSync(join(OUT, 'meta.json'), JSON.stringify(meta, null, 2))
    expect(meta.wanted.length).toBeGreaterThan(0)
  }, 1_800_000)
})
