/**
 * The trade desk shows each club's needs, and they are the needs its answer is
 * made from (owner, 2026-12-07: "when you're trying to make a trade the other
 * teams needs should be visible"; the profile card read "None identified").
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain'
import { clubPlayerValue, type ClubLens } from '@engine/league/trades'
import { needMetBy } from '@engine/league/clubNeeds'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
function midSeason(seed: number, teamIdx = 0, day = 30): { career: Career; c: any } {
  // 16 clubs: this scenario fixture was built on the 16-club league (pool sizes, seeds that stage it).
  const data = generateLeague({ seed, teamCount: 16 })
  const career = new Career(data, seed, data.league.teams[teamIdx]!)
  const c = career as any
  for (let guard = 0; guard < 300; guard++) {
    const d = career.getDashboard()
    if (d.phase !== 'regularSeason' || d.day >= day) break
    if (d.captainsPending) career.nameCaptainByCoach()
    const gate = career.counterOfferGate()
    if (gate) career.rejectTrade(gate.offerId)
    try { career.step() } catch { career.signEmergencyCover(); career.step() }
  }
  return { career, c }
}

describe('needs on the trade desk', () => {
  it('every club shows at least one need, the GM\'s own club too, and it is the list the evaluation reads', () => {
    for (const [seed, idx] of [[414, 0], [909, 7]] as const) {
      const { career, c } = midSeason(seed, idx)
      const t = career.getTrades()
      expect(t.myNeeds).toBeDefined()
      expect(t.myNeeds!.needs.length).toBeGreaterThan(0)
      expect(t.myNeeds!.wouldMove).toEqual([])
      const stances = new Set<string>()
      for (const p of t.partners) {
        const nd = p.needsDetail!
        expect(nd).toBeDefined()
        expect(nd.needs.length).toBeGreaterThan(0)
        stances.add(nd.stance)
        for (const n of nd.needs) {
          expect(n.label.length).toBeGreaterThan(3)
          expect(n.why.length).toBeGreaterThan(3)
          expect(`${n.label} ${n.why}`).not.toMatch(/[Nn]one identified|\bundefined\b/)
        }
        // The very list `evaluateProposal` prices with for this club today.
        const lens: ClubLens = c.tradeLensFor(p.teamId, [])
        expect(nd.needs.map((n) => n.key)).toEqual((lens.needs ?? []).map((n) => n.key))
        expect(nd.needs.map((n) => n.label)).toEqual((lens.needs ?? []).map((n) => n.label))
        // What it would move is what the league block lists for it.
        const block = career.getLeagueBlock().filter((r) => r.teamId === p.teamId).map((r) => r.playerId)
        for (const id of block) expect(nd.wouldMove.map((m) => m.playerId)).toContain(id)
      }
      expect(stances.size).toBeGreaterThanOrEqual(2)
    }
  }, 240_000)

  it('a piece that answers their need is tagged, is worth more to them for it, and the assistant GM says so', () => {
    const { career, c } = midSeason(414)
    const t = career.getTrades()
    let tagged = 0
    let untagged = 0
    for (const partner of t.partners) {
      const meets = partner.myAssetsMeeting ?? {}
      const lens: ClubLens = c.tradeLensFor(partner.teamId, [])
      const theirMan = partner.players.find((p) => p.assetClass === 'nhl' && !p.noTradeClause)
      if (!theirMan) continue
      for (const mine of t.myPlayers.filter((p) => p.assetClass === 'nhl' && !p.noTradeClause).slice(0, 12)) {
        const draft = career.evaluateTradeDraft({
          partnerTeamId: partner.teamId, givePlayerIds: [mine.playerId], givePickIds: [], receivePlayerIds: [theirMan.playerId], receivePickIds: [],
        })
        const row = draft.give[0]!
        // The desk reads their needs after their man has left, so the tag is checked against that list.
        const after: ClubLens = c.tradeLensFor(partner.teamId, [c.resolve(theirMan.playerId)])
        const player: Player = c.resolve(mine.playerId)
        const plain = clubPlayerValue(player, { ...after, needs: [] })
        const withNeeds = clubPlayerValue(player, after)
        expect(draft.partnerNeeds!.length).toBeGreaterThan(0)
        expect(draft.partnerNeeds!.map((n) => n.key)).toEqual((after.needs ?? []).map((n) => n.key))
        if (row.meetsNeed) {
          tagged++
          const need = draft.partnerNeeds!.find((n) => n.metBy === mine.name)!
          expect(need).toBeDefined()
          expect(draft.needsLine).toBeDefined()
          expect(draft.needsLine!).toContain(need.label)
          if (need.key === 'prospects') {
            // A call for young players is priced by the club's philosophy, in the lens already.
            expect(withNeeds).toBeGreaterThanOrEqual(plain)
          } else {
            // A spot on the ice: tagged means the club really pays for it, and he is named.
            if (plain > 0) expect(withNeeds).toBeGreaterThan(plain)
            expect(draft.needsLine!).toContain(mine.name)
          }
        } else {
          untagged++
          expect(withNeeds).toBe(plain)
          expect(draft.partnerNeeds!.every((n) => n.metBy !== mine.name)).toBe(true)
          // He says what they are after instead.
          const open = draft.partnerNeeds!.filter((n) => !n.metBy && n.key !== 'capRoom')
          if (open.length > 0) expect(draft.needsLine!).toContain(open[0]!.label)
        }
        expect(draft.needsLine ?? '').not.toMatch(/\{|%|\bundefined\b/)
        // The roster tag and the desk tag agree when no man of theirs is leaving the spot.
        if (meets[mine.playerId] && (lens.needs ?? []).map((n) => n.key).join() === (after.needs ?? []).map((n) => n.key).join()) {
          expect(row.meetsNeed).toBe(meets[mine.playerId])
        }
      }
    }
    expect(tagged).toBeGreaterThan(5)
    expect(untagged).toBeGreaterThan(5)
  }, 240_000)

  it('a pick is tagged for a club that wants picks, and their men who answer the GM\'s own need are tagged too', () => {
    const { career } = midSeason(909, 7)
    const t = career.getTrades()
    const pickId = t.myPicks.find((p) => p.round <= 2)!.id
    let wantPicks = 0
    let theirs = 0
    for (const partner of t.partners) {
      const wants = partner.needsDetail!.needs.some((n) => n.kind === 'picks')
      expect(!!partner.myAssetsMeeting?.[pickId]).toBe(wants)
      if (wants) {
        wantPicks++
        const draft = career.evaluateTradeDraft({ partnerTeamId: partner.teamId, givePlayerIds: [], givePickIds: [pickId], receivePlayerIds: [], receivePickIds: [] })
        expect(draft.give[0]!.meetsNeed).toBe('picks')
        expect(draft.needsLine).toContain('draft picks')
      }
      theirs += Object.keys(partner.theirAssetsMeeting ?? {}).length
    }
    expect(wantPicks).toBeGreaterThan(0)
    expect(theirs).toBeGreaterThan(0)
  }, 240_000)

  it('the ask on the league block says the need in the same words when the piece asked for answers it', () => {
    let named = 0
    let rows = 0
    for (const [seed, idx, day] of [[414, 0, 30], [909, 7, 45], [616, 3, 40], [2029, 5, 60]] as const) {
      const { career, c } = midSeason(seed, idx, day)
      for (const row of career.getLeagueBlock()) {
        if (!row.askPayable || !row.askGive || row.askGive.playerIds.length === 0) continue
        rows++
        const target: Player = c.resolve(row.playerId)
        const needs = ((c.tradeLensFor(row.teamId, [target]) as ClubLens).needs ?? []).filter((n) => n.kind === 'player')
        for (const id of row.askGive.playerIds) {
          const mine: Player = c.resolve(id)
          if (c.isFarmAsset(mine, c.userTeamId)) continue
          const met = needMetBy(mine, needs)
          if (!met) continue
          named++
          expect(row.asking).toContain(met.label)
        }
        // And the package it names is still a deal (the ask is real).
        expect(row.asking).not.toMatch(/undefined|\{/)
      }
    }
    expect(rows).toBeGreaterThan(3)
    expect(named).toBeGreaterThan(0)
  }, 480_000)
})
