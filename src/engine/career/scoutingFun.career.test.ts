/**
 * The scouting loop in a real career on the fictional world (docs/SCOUTING-FUN.md):
 * half a season of nights in the rink, a kid backed, the war room, draft night with
 * rivals, and a verdict years later. One career, read in order.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { asPlayerId } from '@domain'
import { Career } from './career'
import { GM_LOOK } from './gmVisits'
import { eyesOn, knowledgeOf } from '@engine/league/scouting'
import { runAutopilot } from './autopilot/autopilot'

/* eslint-disable @typescript-eslint/no-explicit-any */
const SEED = 2029
const until = (c: any, done: (c: any) => boolean): void => {
  try { runAutopilot(c, { seasons: 1, source: 'scoutingFun', onStep: (x) => { if (done(x)) throw new Error('STOP') } }) } catch (e) { if (!/STOP/.test(String(e))) throw e }
}

describe('the scouting loop in a career', () => {
  let c: any
  let mine: string
  beforeAll(() => {
    const data = generateFictionalWorld({ seed: SEED })
    c = new Career(data, SEED, data.league.teams[4]!)
    until(c, (x) => x.seasonPhase === 'regularSeason' && x.getDay() >= 95)
  }, 900_000)

  it('scouts were in real rinks: one a night each, and the counts agree with the league', () => {
    expect(c.scoutNights.size).toBeGreaterThan(30)
    const seats = new Map<string, Set<string>>()
    for (const [pid, logs] of c.scoutNights) for (const l of logs) {
      const gp = c.worldSim.gp.get(pid) ?? 0
      expect(l.n).toBeLessThanOrEqual(gp)
      expect(l.home + 0).toBeLessThanOrEqual(l.n)
      for (const n of l.nights) {
        const k = `${l.sid}|${n.d}`
        const club = c.data.teams.get(c.teamOf(asPlayerId(pid)))?.name.replace(/\s*\([^)]*\)$/, '')
        const pair = [club, n.opp].sort().join(' v ') + `|${Math.max(n.gf, n.ga)}`
        seats.set(k, (seats.get(k) ?? new Set()).add(pair))
      }
    }
    expect([...seats.values()].filter((s) => s.size > 1).length).toBe(0)
  })

  it('a kid our scouts have seen has clues; nobody else does', () => {
    const [pid] = [...c.scoutNights].sort((a: any, b: any) => b[1].length - a[1].length)[0]
    const v = c.getPlayer(pid)
    expect(v.scoutClues.length).toBeGreaterThan(0)
    expect(v.scoutClues[0].nights.length).toBeGreaterThan(0)
    expect(JSON.stringify(v.scoutClues)).not.toMatch(/\{\w+\}|undefined/)
    expect(c.getPlayer(c.userTeam.roster[0]).scoutClues).toBeUndefined()
    expect(c.getPlayer(c.userTeam.roster[0]).myGuy).toBeUndefined()
  })

  it('reports filed on draft kids come from men who watched them, and more than one man files', () => {
    const recs = c.scouting.recommendations.filter((r: any) => c.scoutCredits.some((e: any) => e.playerId === r.playerId))
    const by = new Set(c.scoutCredits.filter((e: any) => e.found).map((e: any) => e.found.scoutId))
    expect(recs.length).toBeGreaterThan(0)
    expect(by.size).toBeGreaterThan(1)
  })

  it('two kids a class can be backed; a third is refused; a name can come off; the save keeps it', () => {
    const rows = c.getDraftRankings().rankings.filter((r: any) => c.canBack(c.data.players.get(r.playerId)))
    const [a, b, d] = [rows[8], rows[20], rows[30]]
    expect(c.backProspect(c.userTeam.roster[0], true).ok).toBe(false)
    expect(c.backProspect(a.playerId, true).ok).toBe(true)
    expect(c.backProspect(b.playerId, true).ok).toBe(true)
    expect(c.backProspect(d.playerId, true).ok).toBe(false)
    expect(c.getPlayer(d.playerId).myGuy).toMatchObject({ state: 'full', left: 0 })
    const v = c.getPlayer(a.playerId).myGuy
    expect(v.state).toBe('backed')
    expect(v.takes[0].text).not.toMatch(/[{}]|undefined/)
    expect([...c.getDraftRankings().myGuys].sort()).toEqual([a.playerId, b.playerId].sort())
    expect(c.backProspect(b.playerId, false).ok).toBe(true)
    expect(c.getPlayer(b.playerId).myGuy.state).toBe('open')
    mine = a.playerId
    const snap = JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-12-22T00:00:00.000Z')))
    const back: any = Career.fromSnapshot(snap)
    expect(back.getPlayer(mine).myGuy).toEqual(c.getPlayer(mine).myGuy)
    expect(back.getPlayer(mine).scoutClues).toEqual(c.getPlayer(mine).scoutClues)
    delete snap.scoutNights; delete snap.payoffLog; delete snap.scoutCredits
    const old: any = Career.fromSnapshot(snap)
    expect(old.scoutNights.size).toBe(0)
    expect(old.getPlayer(mine).myGuy.state).toBe('open')
  }, 120_000)

  it('the GM goes to see a kid: a scout files, the file fills a little, and the read is still a read', () => {
    expect(c.gmVisits).toBeNull()
    expect(c.exportSnapshot('t', '2026-12-22T00:00:00.000Z').gmVisits).toBeUndefined()
    const kid = c.getDraftRankings().rankings.map((r: any) => c.data.players.get(r.playerId))
      .find((p: any) => c.nextGameOf(p) && !p.injuryStatus && p.position !== 'G' && knowledgeOf(c.scouting, p.id) < 60 && c.gmCanSee(p))
    const v = c.getPlayer(kid.id).gmVisit
    expect(v).toMatchObject({ left: 8, nights: [] })
    expect(v.next.line).toMatch(/^(home|away) to /)
    expect(c.goSeeProspect(c.userTeam.roster[0], true).ok).toBe(false)
    expect(c.goSeeProspect(kid.id, true).ok).toBe(true)
    expect(c.getPlayer(kid.id).gmVisit).toMatchObject({ left: 7, booked: true })
    expect(c.goSeeProspect(kid.id, false).ok).toBe(true)
    expect(c.goSeeProspect(kid.id, true).ok).toBe(true)
    const back: any = Career.fromSnapshot(JSON.parse(JSON.stringify(c.exportSnapshot('t', '2026-12-22T00:00:00.000Z'))))
    expect(back.getPlayer(kid.id).gmVisit).toEqual(c.getPlayer(kid.id).gmVisit)
    const eyes = eyesOn(c.scouting, kid.id).length
    let day = c.getDay()
    let before = knowledgeOf(c.scouting, kid.id)
    until(c, (x) => { if (x.gmVisits.n > 0) return true; if (x.getDay() !== day) { day = x.getDay(); before = knowledgeOf(x.scouting, kid.id) } return false })
    const after = c.getPlayer(kid.id).gmVisit
    expect(after.nights).toHaveLength(1)
    expect(after.booked).toBeUndefined()
    const gained = knowledgeOf(c.scouting, kid.id) - before
    expect(gained).toBeGreaterThan(0)
    expect(gained).toBeLessThan(GM_LOOK + 15) // the night, and his own scouts at work that day
    expect(eyesOn(c.scouting, kid.id).length).toBeGreaterThanOrEqual(eyes)
    const mail = c.news.find((n: any) => n.playerId === kid.id && n.speakerRole && after.nights[0].includes(`with ${n.speaker}`))
    expect(mail.body).not.toMatch(/[{}]|undefined/)
    expect(mail.body).toContain(after.nights[0].split(' (with')[0])
  }, 300_000)

  it('the scouts go and see him', () => {
    const before = (c.scoutNights.get(mine) ?? []).reduce((s: number, l: any) => s + l.n, 0)
    until(c, (x) => x.offseason?.stage === 'draft' && x.draftOpen())
    expect(c.offseason?.draft).toBeTruthy()
    const after = (c.scoutNights.get(mine) ?? []).reduce((s: number, l: any) => s + l.n, 0)
    expect(after).toBeGreaterThan(before)
  }, 900_000)

  it('draft night names the clubs that may take him, and only clubs that pick before us', () => {
    const d = c.getDraft()
    const w = d.wanted?.find((x: any) => x.playerId === mine)
    expect(w, 'our man is on the strip').toBeTruthy()
    expect(w.myGuy).toBe(true)
    for (const row of d.wanted) {
      expect(row.rivals.length).toBeLessThanOrEqual(3)
      for (const r of row.rivals) {
        expect(r.at).toBeLessThan(row.nextPick)
        expect(r.text).not.toMatch(/[{}]|undefined/)
        expect(r.teamId).not.toBe(c.userTeamId)
      }
    }
    expect(d.prospects.find((p: any) => p.playerId === mine).myGuy).toBe(true)
  })

  it('draft day has one public list: the rankings and the notes use the number the draft page shows', () => {
    const expected = new Map(c.getDraft().prospects.map((p: any) => [p.playerId, p.rank]))
    c.draftRankCache = null
    const v = c.getDraftRankings()
    let seen = 0
    for (const r of v.rankings) if (expected.has(r.playerId)) { seen++; expect(r.rank).toBe(expected.get(r.playerId)) }
    for (const r of v.scoutBoard) if (expected.has(r.playerId)) { seen++; expect(r.consensusRank).toBe(expected.get(r.playerId)) }
    expect(seen).toBeGreaterThan(60)
  })

  it('a mail names its sender by his own job; only the head coach gets the quote card', () => {
    const st = c.getTeamStaff(c.userTeamId)
    expect(c.jobOf(st.headCoach.name)).toBeUndefined()
    expect(c.jobOf(st.assistantGM.name)).toBe('Assistant GM')
    expect(c.jobOf(st.owner.name)).toBe('Owner')
    expect(c.jobOf(st.scouts[0].name)).toMatch(/Scout$/)
    expect(c.jobOf('Nobody Here')).toBe('')
    for (const n of c.news) if (n.speaker && n.speaker !== st.headCoach.name && n.speakerRole === undefined) throw new Error(`no job on: ${n.headline}`)
  })

  it('he is ours when he gets to us, or a mail says who took him; the plan line and the auto-pick agree', () => {
    let guard = 0
    while (c.offseason?.draft && !c.draftComplete() && guard++ < 40) {
      c.advanceDraft()
      if (c.draftComplete()) break
      const plan = c.getDraft().planLine
      const auto = c.userAutoPick(c.remainingProspects())
      if (plan && !plan.bpa && plan.targets.length === 1 && /your man/.test(plan.text)) expect(auto.playerId).toBe(plan.targets[0].playerId)
      c.draftPlayer(auto.playerId)
    }
    const sel = c.offseason.draft.selections.find((s: any) => s.playerId === mine)
    expect(sel).toBeTruthy()
    const mails = c.news.filter((n: any) => n.playerId === mine && n.category === 'draft')
    expect(mails.length).toBeGreaterThan(0)
    expect(mails.map((m: any) => m.body).join(' ')).toMatch(/your man|You (put|backed)|your name|you liked|you wanted/i)
    expect(c.getPlayer(mine).myGuy.state).toBe('filed')
  }, 300_000)

  it('years later it comes back once, and only if it turned while he was on file', () => {
    const p = c.data.players.get(mine)
    const club = c.data.teams.get(c.data.league.teams[9])
    const sent = (): any[] => c.news.filter((n: any) => n.playerId === mine && n.category === 'scouting' && n.salience === 65)
    c.scoutCredits = c.scoutCredits.filter((e: any) => e.playerId === mine)
    c.payoffLog = null
    c.kidFactsMemo = null
    c.tellDraftPayoff()
    expect(sent()).toHaveLength(0)
    expect(c.creditIndex().get(mine).early).toBe(true)
    p.age = 23
    const z = { goals: 0, assists: 0, shots: 0 }
    p.stats.push({ season: c.year - 1, teamId: club.id, gamesPlayed: 155, ev: { ...z }, pp: { ...z }, pk: { ...z }, plusMinus: 0, penaltyMinutes: 0, saves: 0, shotsAgainst: 0, goalsAgainst: 0, shutouts: 0 })
    for (const t of c.data.teams.values()) t.roster = t.roster.filter((id: string) => id !== mine)
    club.roster.push(mine)
    c.kidFactsMemo = null
    c.tellDraftPayoff()
    c.tellDraftPayoff()
    expect(sent()).toHaveLength(1)
    expect(sent()[0].body).toMatch(/155 games in the league now/)
    expect(sent()[0].body).not.toMatch(/[{}]|undefined/)
    // Signed by the scout who was in it, as a scout: without his job the inbox calls him the head coach.
    if (sent()[0].speaker) expect(sent()[0].speakerRole).toMatch(/Scout$/)
    // A verdict that was already in when the file was opened is not news.
    const e = c.creditIndex().get(mine)
    delete e.told; delete e.early
    c.payoffLog = null
    c.tellDraftPayoff()
    expect(sent()).toHaveLength(1)
  })
})
