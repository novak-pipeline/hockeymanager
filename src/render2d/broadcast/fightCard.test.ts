import { describe, expect, it } from 'vitest'
import type { FightEvent } from '@domain'
import { fightCardFacts, fightResultLine, type FightCardFacts } from './fightCard'

const BANNED = /delve|testament|tapestry|showcase|pivotal|crucial|underscor|highlight|game-changer|elevat|not just|undefined|NaN|\{|\}/i

const base: FightCardFacts = { winner: 'Reaves', loser: 'Lucic', ending: 'tired', landedW: 5, landedL: 3, hand: null }

describe('FIGHT card result line', () => {
  it('every variant of every bucket fills its slots and is true to the facts', () => {
    const cases: FightCardFacts[] = [
      { ...base, ending: 'knockdown', hand: 'R' },
      { ...base, ending: 'knockdown', hand: 'L' },
      { ...base, ending: 'takedown' },
      { ...base },
      { ...base, landedW: 2, landedL: 4 },
      { ...base, winner: null, loser: null, landedW: 3, landedL: 3 },
      { ...base, winner: null, loser: null, landedW: 4, landedL: 2 },
    ]
    for (const f of cases) {
      const seen = new Set<string>()
      for (let s = 0; s < 12; s++) seen.add(fightResultLine(f, s))
      expect(seen.size).toBeGreaterThanOrEqual(2)
      for (const line of seen) {
        expect(line).not.toMatch(BANNED)
        if (!f.winner) expect(line).not.toMatch(/Reaves|Lucic/)
        // a man who landed fewer is never credited with out-landing him
        if (f.winner && f.landedW <= f.landedL) expect(line).not.toMatch(/lands \d+ to/)
        // "apiece" only when level
        if (/apiece/.test(line)) expect(f.landedW).toBe(f.landedL)
        if (f.ending === 'knockdown' && /left|right/.test(line)) expect(line).toContain(f.hand === 'L' ? 'left' : 'right')
        if (f.ending !== 'tired') expect(line).not.toMatch(/spent/)
      }
    }
  })

  it('facts come off the engine event: winner first, the deciding hand', () => {
    const ev = {
      type: 'fight', t: 0, period: 1, home: 'h', away: 'a', pos: { x: 0, y: 0 }, separateAt: 10, boxAt: 12, durationS: 17,
      ending: 'knockdown', winner: 'a', down: 'h', thrown: { home: 4, away: 6 }, landed: { home: 1, away: 4 }, injured: null, cause: 'code',
      beats: [
        { kind: 'punch', at: 3, by: 'away', hand: 'R', landed: true },
        { kind: 'punch', at: 4, by: 'home', hand: 'R', landed: true },
        { kind: 'punch', at: 5, by: 'away', hand: 'L', landed: true },
        { kind: 'down', at: 5.25, by: 'home', how: 'punch' },
      ],
    } as unknown as FightEvent
    const f = fightCardFacts(ev, (id) => (id === 'h' ? 'Home' : 'Away'))
    expect(f).toMatchObject({ winner: 'Away', loser: 'Home', landedW: 4, landedL: 1, hand: 'L', ending: 'knockdown' })
  })
})

// ── why they are fighting ───────────────────────────────────────────────────
import { writeFileSync } from 'node:fs'
import { generateLeague } from '@data/generate'
import type { GameEvent, Player, PlayerId } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { HEAVY_HITS, fightReasonFacts, fightReasonKind, fightReasonLine, type FightReasonFacts } from './fightCard'

const BANNED_WHY = /sends? a message|testament|pivotal|crucial|showcase|undefined|\bNaN\b|\{|\}/i

describe('the fight card says why', () => {
  const why0: FightReasonFacts = { home: 'Hale', away: 'Voss', hit: null, between: null, blowout: null, hits: 9 }

  it('picks the most particular reason the facts support', () => {
    expect(fightReasonKind(why0)).toBe('plain')
    expect(fightReasonKind({ ...why0, hits: HEAVY_HITS })).toBe('heavy')
    expect(fightReasonKind({ ...why0, hits: HEAVY_HITS, badBlood: true })).toBe('badBlood')
    expect(fightReasonKind({ ...why0, blowout: { trailing: 'Voss', leading: 'Hale', lead: 5, trail: 1 } })).toBe('blowout')
    expect(fightReasonKind({ ...why0, between: { by: 'Voss', on: 'Hale', when: ' in the first', count: 2 }, blowout: { trailing: 'Voss', leading: 'Hale', lead: 5, trail: 1 } })).toBe('between')
    expect(fightReasonKind({ ...why0, hit: { by: 'Voss', on: 'Reyes', answerer: 'Hale', self: false, when: '', penalty: null } })).toBe('answerMate')
    expect(fightReasonKind({ ...why0, hit: { by: 'Voss', on: 'Hale', answerer: 'Hale', self: true, when: '', penalty: null } })).toBe('answerSelf')
  })

  it('every variant names the facts, with no unfilled slot and no banned phrase', () => {
    const cases: FightReasonFacts[] = [
      why0, { ...why0, hits: 31 }, { ...why0, badBlood: true },
      { ...why0, blowout: { trailing: 'Voss', leading: 'Hale', lead: 5, trail: 1 } },
      { ...why0, between: { by: 'Voss', on: 'Hale', when: '', count: 1 } },
      { ...why0, between: { by: 'Hale', on: 'Voss', when: ' in the first', count: 3 } },
      { ...why0, hit: { by: 'Voss', on: 'Reyes', answerer: 'Hale', self: false, when: ' in the second', penalty: 'boarding' } },
      { ...why0, hit: { by: 'Voss', on: 'Hale', answerer: 'Hale', self: true, when: '', penalty: null } },
    ]
    for (const f of cases) {
      const seen = new Set<string>()
      for (let seed = 0; seed < 8; seed++) {
        const line = fightReasonLine(f, seed)
        expect(line).not.toMatch(BANNED_WHY)
        expect(line.length).toBeLessThan(90)
        seen.add(line)
        if (f.hit) { expect(line).toContain(f.hit.on); expect(line.includes(f.hit.by) || line.includes(f.hit.answerer)).toBe(true) }
        else if (f.between) { expect(line).toContain(f.between.by); expect(line).toContain(f.between.on) }
        else if (f.blowout) expect(line).toContain('5-1')
        else { expect(line).toContain('Hale'); expect(line).toContain('Voss') }
        if (f.hit?.when) expect(line).toContain('in the second')
      }
      // a pool, not a sentence
      expect(seen.size).toBeGreaterThanOrEqual(4)
    }
  })

  it('two fights in one game never read the same', () => {
    const used = new Set<string>()
    for (let i = 0; i < 6; i++) {
      const line = fightReasonLine(why0, 3, used)
      expect(used.has(line)).toBe(i >= 4)
      used.add(line)
    }
  })

  it('over a batch of simulated games every fight has a stated reason that matches the stream', () => {
    let fights = 0
    let code = 0
    const kinds = new Set<string>()
    const lines: string[] = []
    for (let seed = 1; seed <= 24; seed++) {
      const data = generateLeague({ seed })
      const resolve = (id: PlayerId): Player => data.players.get(id)!
      const home = data.teams.get(data.league.teams[0]!)!
      const away = data.teams.get(data.league.teams[1]!)!
      const stream = agentSimGame(home, away, resolve, { seed: seed * 7 }).stream as GameEvent[]
      const surname = (id: string): string => resolve(id as PlayerId).name.split(' ').pop()!
      const used = new Set<string>()
      stream.forEach((ev, idx) => {
        if (ev.type !== 'fight') return
        fights++
        const why = ev.why!
        expect(why).toBeDefined()
        const before = stream.slice(0, idx)
        const hits = before.filter((e): e is Extract<GameEvent, { type: 'hit' }> => e.type === 'hit')
        expect(why.hits).toBe(hits.length)
        // the score on the card is the score in the stream
        const goals = before.filter((e) => e.type === 'goal')
        expect(why.score.home + why.score.away).toBe(goals.length)
        const pair = new Set([ev.home as string, ev.away as string])
        if (ev.cause === 'code') {
          code++
          // the hit it answers really happened: by that man (one of the two fighters), on that player, then
          expect(why.hit).toBeDefined()
          const h = why.hit!
          expect(hits.some((e) => e.by === h.by && e.on === h.on && e.period === h.period && e.t === h.t)).toBe(true)
          expect(pair.has(h.by as string)).toBe(true)
          // ... and the man hit is on the answerer's club, not the hitter's
          const hitterHome = home.roster.includes(h.by)
          expect(home.roster.includes(h.on)).toBe(!hitterHome)
        } else expect(why.hit).toBeUndefined()
        if (why.between) {
          const b = why.between
          expect(pair.has(b.by as string) && pair.has(b.on as string)).toBe(true)
          expect(hits.some((e) => e.by === b.by && e.on === b.on && e.period === b.period && e.t === b.t)).toBe(true)
        }
        const facts = fightReasonFacts(ev, surname)!
        kinds.add(fightReasonKind(facts))
        const line = fightReasonLine(facts, idx, used)
        expect(line.length).toBeGreaterThan(10)
        expect(line).not.toMatch(BANNED_WHY)
        expect(used.has(line)).toBe(false)
        used.add(line)
        lines.push(`seed ${seed} P${ev.period} ${ev.cause} [${fightReasonKind(facts)}] ${line}`)
      })
    }
    expect(fights).toBeGreaterThanOrEqual(5)
    // (the lines as generated, for a reader: FIGHT_WHY_OUT=<file>)
    if (process.env.FIGHT_WHY_OUT) writeFileSync(process.env.FIGHT_WHY_OUT, [`${fights} fights in 24 games, ${code} answering a hit; kinds: ${[...kinds].join(', ')}`, ...lines].join(String.fromCharCode(10)))
  }, 600000)
})
