import { describe, expect, it } from 'vitest'
import { isEligible } from '@engine/story/contentEngine'
import type { ContentVariant } from '@engine/story/contentEngine'
import { TAKE_POOLS, EYE_POOL, PAYOFF_POOL } from './meetingTakeLines'
import { speakExchange, scoutPitch, eyeTake, callWasRight, registerOf, reasonFor, spoken, type Take, type TakeSpeaker, type TakeFact } from './meetingTakes'
import { EYE_LENSES } from './scoutEye'

const elkin: TakeSpeaker = { id: 'hs', name: 'Paul Elkin', role: 'headScout', demeanor: 'calm' }
const lind: TakeSpeaker = { id: 'as0', name: 'Mats Lind', role: 'areaScout', demeanor: 'fiery' }
const coach: TakeSpeaker = { id: 'hc', name: 'Dale Ruck', role: 'headCoach', demeanor: 'fiery' }
const agm: TakeSpeaker = { id: 'agm', name: 'Sue Hart', role: 'agm', demeanor: 'pragmatic' }
const dev: TakeSpeaker = { id: 'ac', name: 'Joel Pyke', role: 'devCoach', demeanor: 'motivator' }

const BANNED = /\b(?:delve|testament|tapestry|realm|showcas\w*|underscor\w*|foster\w*|bolster\w*|garner\w*|pivotal|crucial|robust|meticulous|intricate|vibrant|enduring|invaluable|seamless\w*|elevat\w*|quietly)\b|it'?s worth noting|at the end of the day|only time will tell|remains to be seen|speaks volumes|sends? a message/i

/** Every fact shape, each in a state that can be spoken. */
const FACTS: Array<[TakeFact, 'for' | 'against']> = [
  ...EYE_LENSES.flatMap((lens) => (['love+', 'love-', 'doubt+', 'doubt-'] as const).flatMap((read) =>
    [false, true].map((goalie) => [{ kind: 'eye', kid: 'Ogilvie', lens, read, goalie }, read === 'love+' || read === 'doubt-' ? 'for' : 'against'] as [TakeFact, 'for' | 'against']))),
  [{ kind: 'unsold', kid: 'Ogilvie' }, 'against'],
  [{ kind: 'goals', kid: 'Carlcroft', goals: 19, games: 52 }, 'for'],
  [{ kind: 'goals', kid: 'Carlcroft', goals: 19, games: 52 }, 'against'],
  [{ kind: 'combine', kid: 'Ogilvie', test: 'sprint', rank: 4 }, 'for'],
  [{ kind: 'combine', kid: 'Ogilvie', test: 'agility', rank: 1 }, 'for'],
  [{ kind: 'combine', kid: 'Ogilvie', test: 'strength', rank: 40, faller: true }, 'against'],
  [{ kind: 'interview', kid: 'Ogilvie', read: 'impressive' }, 'for'],
  [{ kind: 'interview', kid: 'Ogilvie', read: 'concerning' }, 'against'],
  [{ kind: 'lists', kid: 'Carlcroft', publicRank: 126, pick: 118 }, 'for'],
  [{ kind: 'lists', kid: 'Carlcroft', publicRank: 126 }, 'against'],
  [{ kind: 'thin', kid: 'Carlcroft', onlyScout: 'Mats Lind' }, 'against'],
  [{ kind: 'home', kid: 'Carlcroft', region: 'Sweden', league: 'SHL' }, 'for'],
  [{ kind: 'eye', kid: 'Ogilvie', lens: 'skating', read: 'love+', goalie: false, where: 'the World Juniors in January' }, 'for'],
  [{ kind: 'trend', kid: 'Ogilvie', lastPts: 31, lastGp: 60, pts: 52, gp: 58 }, 'for'],
  [{ kind: 'trend', kid: 'Ogilvie', lastPts: 60, lastGp: 60, pts: 30, gp: 58 }, 'against'],
  [{ kind: 'role', kid: 'Ogilvie', what: 'minutes', mins: 21, team: 'London', age: 18 }, 'for'],
  [{ kind: 'role', kid: 'Ogilvie', what: 'minutes', mins: 11, team: 'London', age: 18 }, 'against'],
  [{ kind: 'role', kid: 'Ogilvie', what: 'pp', mins: 3.1, team: 'London', age: 18 }, 'for'],
  [{ kind: 'role', kid: 'Ogilvie', what: 'pp', mins: 3.1, team: 'London', age: 18 }, 'against'],
  [{ kind: 'role', kid: 'Ogilvie', what: 'pk', mins: 2, team: 'London', age: 18 }, 'for'],
  [{ kind: 'team', kid: 'Ogilvie', team: 'London', league: 'OHL', bad: true }, 'for'],
  [{ kind: 'team', kid: 'Ogilvie', team: 'London', league: 'OHL', bad: false }, 'for'],
  [{ kind: 'team', kid: 'Ogilvie', team: 'London', league: 'OHL', bad: false, mate: 'Sam Petrie' }, 'against'],
  [{ kind: 'comp', kid: 'Ogilvie', other: 'Luc Moreau', went: 'good', line: '31 points in 40 AHL games' }, 'for'],
  [{ kind: 'comp', kid: 'Ogilvie', other: 'Luc Moreau', went: 'bad', line: '2 points in 20 AHL games' }, 'against'],
  [{ kind: 'contact', kid: 'Ogilvie', read: 'impressive' }, 'for'],
  [{ kind: 'contact', kid: 'Ogilvie', read: 'concerning' }, 'against'],
  [{ kind: 'need', group: 'D', count: 3 }, 'for'],
  [{ kind: 'need', group: 'D', count: 3 }, 'against'],
  [{ kind: 'farm', kid: 'Rautanen', points: 24, games: 30 }, 'for'],
  [{ kind: 'farm', kid: 'Rautanen', points: 24, games: 30 }, 'against'],
  [{ kind: 'vetRole', vet: 'Kask', what: 'pk', value: 2.4 }, 'for'],
  [{ kind: 'vetRole', vet: 'Kask', what: 'blocks', value: 41 }, 'for'],
  [{ kind: 'vetRole', vet: 'Kask', what: 'hits', value: 7 }, 'for'],
  [{ kind: 'youth', kid: 'Rautanen', age: 20 }, 'for'],
  [{ kind: 'youth', kid: 'Rautanen', age: 20 }, 'against'],
  [{ kind: 'onIce', name: 'Kask', plusMinus: -7, games: 30 }, 'against'],
  [{ kind: 'onIce', name: 'Lind', plusMinus: 5, games: 30 }, 'for'],
  [{ kind: 'waivers', name: 'Rautanen', exempt: true }, 'for'],
  [{ kind: 'waivers', name: 'Kask', exempt: false }, 'against'],
  [{ kind: 'form', name: 'Nyberg', points: 1, games: 9 }, 'against'],
  [{ kind: 'form', name: 'Nyberg', points: 1, games: 9 }, 'for'],
  [{ kind: 'payoff', name: 'Luc Moreau', young: true, stat: 'one point in nine games', callerId: 'as0', right: true, backed: true }, 'for'],
  [{ kind: 'payoff', name: 'Luc Moreau', young: true, stat: 'one point in nine games', callerId: 'as0', right: false, backed: false }, 'for'],
]

describe('take pools', () => {
  it('fill every slot, in every eligible variant, for every fact shape', () => {
    for (const [fact, stance] of FACTS) {
      const r = reasonFor(fact, stance, lind)
      expect(r, JSON.stringify(fact)).not.toBeNull()
      const eligible = r!.pool.filter((v) => isEligible(v, r!.ctx))
      const top = Math.max(...eligible.map((v) => Object.keys(v.conditions ?? {}).length))
      const best = eligible.filter((v) => Object.keys(v.conditions ?? {}).length === top)
      // Equal-specificity siblings: at least five lines for every shape.
      expect(best.length, `${fact.kind} ${JSON.stringify(r!.ctx)}`).toBeGreaterThanOrEqual(5)
      for (const v of best) {
        const text = v.text.replace(/\{([a-zA-Z]+)\}/g, (_m, k: string) => r!.slots[k] ?? (k === 'to' ? 'Mats' : `{${k}}`))
        expect(text, v.id).not.toMatch(/\{[a-zA-Z]+\}/)
        expect(text, v.id).not.toMatch(/undefined|NaN/)
      }
    }
  })

  it('a payoff is said by the man who made the call, or to his face', () => {
    for (const right of [true, false]) for (const backed of [true, false]) {
      const f: TakeFact = { kind: 'payoff', name: 'Luc Moreau', young: false, stat: 'six points in eight games', callerId: 'as0', right, backed }
      const mine = reasonFor(f, 'for', undefined, 'as0')!
      const best = mine.pool.filter((v) => isEligible(v, mine.ctx))
      expect(best.length).toBeGreaterThanOrEqual(5)
      for (const v of best) expect(v.text).not.toMatch(/\{to\}/)
      // Not his call, and not answering him: nothing to say.
      expect(reasonFor(f, 'for', elkin, 'hc')).toBeNull()
    }
  })

  it("a payoff line matches the sim's verdict on the speaker: no gloat from a man who was wrong", () => {
    const byId = new Map(PAYOFF_POOL.map((v) => [v.id, v]))
    const gloat = /coffee|just saying|told you|i did say|not bad for my idea|whose idea|not going to gloat|i'm not saying anything\.$/i
    const owning = /on me|had .* wrong|not proud|i know\.|say it|nobody listened|didn't take my advice|shows what i know|i was wrong|not to listen/i
    const caller = lind
    const other = coach
    for (const right of [true, false]) for (const backed of [true, false]) for (let i = 0; i < 40; i++) {
      const f: TakeFact = { kind: 'payoff', name: 'Nick Suzuki', young: false, stat: '3 goals and 5 points in 3 games', callerId: 'as0', right, backed }
      const lines = speakExchange([{ speaker: caller, stance: 'for', fact: f }, { speaker: other, stance: 'for', fact: f, replyTo: 'as0' }], { key: `po${i}` })
      expect(lines.length).toBe(2)
      for (const [n, l] of lines.entries()) {
        const po = l.ids.map((id) => byId.get(id)).find((v) => !!v)!
        expect(po, l.text).toBeTruthy()
        expect(po.conditions?.right, `${po.id}: ${l.text}`).toBe(right)
        if (n === 0) {
          expect(po.conditions?.mine).toBe(true)
          expect(po.conditions?.backed, `${po.id}: ${l.text}`).toBe(backed)
          if (right) expect(l.text).not.toMatch(owning)
          else expect(l.text, l.text).not.toMatch(gloat)
        } else expect(po.conditions?.mine).toBe(false)
      }
    }
  })

  it('a flat read is a dissent only in answer to a man who is for the kid', () => {
    const flat = { mode: 'flat' as const, lens: null }
    expect(eyeTake(elkin, { name: 'Jo Ogilvie', goalie: false }, flat)).toBeNull()
    const t = eyeTake(elkin, { name: 'Jo Ogilvie', goalie: false }, flat, undefined, true)!
    expect(t.fact).toEqual({ kind: 'unsold', kid: 'Ogilvie' })
    expect(reasonFor(t.fact, 'against', undefined, 'hs')).toBeNull()
    expect(reasonFor(t.fact, 'for', lind, 'hs')).toBeNull()
    const pitch = eyeTake(lind, { name: 'Jo Ogilvie', goalie: false }, { mode: 'love+', lens: 'skating' })!
    const lines = speakExchange([pitch, { ...t, replyTo: 'as0' }], { key: 'unsold' })
    expect(lines).toHaveLength(2)
    expect(lines[1]!.stance).toBe('against')
  })

  it('a scout argues from what he saw: region lines are a small minority, never twice for one scout in a meeting', () => {
    // A synthetic season of war rooms: 40 meetings, 5 scouts, 6 kids each, evidence drawn the way the
    // save holds it (some kids thin on everything, every kid with a league and the scout's region).
    const scouts = ['Mats Lind', 'Ilya Vaysfeld', 'Jim Roque', 'Scott Bell', 'Viktor Alm'].map((n, i) => ({ id: `as${i}`, name: n, role: 'areaScout' as const, demeanor: 'calm' as const }))
    const h = (k: string) => { let x = 2166136261; for (const c of k) x = Math.imul(x ^ c.charCodeAt(0), 16777619) >>> 0; return x }
    let pitches = 0, region = 0
    const modes = ['love+', 'love-', 'doubt+', 'doubt-', 'home', 'flat', 'flat', 'home'] as const
    for (let m = 0; m < 40; m++) {
      const homeUsed = new Set<string>()
      const perScout = new Map<string, number>()
      for (let k = 0; k < 6; k++) for (const sc of scouts) {
        const r = h(`${m}:${k}:${sc.id}`)
        const mode = modes[r % modes.length]!
        const ev = {
          name: `Kid${m}x${k} Name${k}`, goalie: r % 13 === 0,
          eye: { mode, lens: mode === 'home' || mode === 'flat' ? null : (['skating', 'compete', 'sense', 'size', 'skill'] as const)[(r >> 4) % 5]! },
          ...(r % 4 === 0 ? { where: 'the World Juniors in January' } : {}),
          league: 'OHL', region: 'Canada',
          goals: { goals: (r >> 6) % 40, games: 60 },
          ...((r >> 3) % 3 === 0 ? { trend: { lastPts: 30, lastGp: 60, pts: 30 + ((r >> 8) % 40) - 10, gp: 58 } } : {}),
          ...((r >> 5) % 2 === 0 ? { minutes: { all: 10 + ((r >> 9) % 14), pp: ((r >> 10) % 5), pk: ((r >> 11) % 3) }, team: 'London', age: 18 } : {}),
          ...((r >> 7) % 4 === 0 ? { teamCtx: { bad: r % 2 === 0, ...(r % 3 === 0 ? { mate: 'Sam Petrie' } : {}) }, team: 'London' } : {}),
          ...((r >> 12) % 9 === 0 ? { interview: (r % 2 ? 'impressive' : 'concerning') as 'impressive' | 'concerning' } : {}),
        }
        const t = scoutPitch(sc, ev, { stance: 'for', key: `${m}:${k}:${sc.id}`, homeUsed })
        if (!t) continue
        pitches++
        if (t.fact.kind === 'home') {
          region++
          perScout.set(sc.id, (perScout.get(sc.id) ?? 0) + 1)
        }
      }
      for (const [id, n] of perScout) expect(n, `meeting ${m}, ${id}`).toBeLessThanOrEqual(1)
    }
    expect(pitches).toBeGreaterThan(500)
    expect(region / pitches, `${region} of ${pitches}`).toBeLessThan(0.1)
    // And the spoken text of a home line never names the country he is filed under.
    for (const v of TAKE_POOLS.HOME_POOL!) expect(v.text).not.toMatch(/\{region\}/)
  })

  it('a pitch never claims what the sheet does not hold', () => {
    const s = lind
    // No trend on a flat line, no minutes case on ordinary minutes, no carry when a teammate outscores him.
    expect(scoutPitch(s, { name: 'Jo Ogilvie', goalie: false, trend: { lastPts: 40, lastGp: 60, pts: 39, gp: 58 } }, { stance: 'for', key: 'a' })).toBeNull()
    expect(scoutPitch(s, { name: 'Jo Ogilvie', goalie: false, minutes: { all: 15, pp: 1, pk: 0.5 }, team: 'London', age: 18 }, { stance: 'for', key: 'b' })).toBeNull()
    expect(scoutPitch(s, { name: 'Jo Ogilvie', goalie: false, teamCtx: { bad: true, mate: 'Sam Petrie' }, team: 'London' }, { stance: 'for', key: 'c' })).toBeNull()
    const t = scoutPitch(s, { name: 'Jo Ogilvie', goalie: false, eye: { mode: 'love+', lens: 'skating' }, where: 'the World Juniors in January' }, { stance: 'for', key: 'd' })!
    const [line] = speakExchange([t], { key: 'd' })
    expect(line!.text).toMatch(/World Juniors in January/)
  })

  it('has unique ids and no banned tells', () => {
    const ids = new Set<string>()
    for (const [name, pool] of Object.entries(TAKE_POOLS)) {
      for (const v of pool as ContentVariant[]) {
        expect(ids.has(v.id), `${name} ${v.id}`).toBe(false)
        ids.add(v.id)
        expect(v.text, v.id).not.toMatch(BANNED)
        // No raw ratings, no percentages in speech.
        expect(v.text, v.id).not.toMatch(/%|\boverall\b|\brating\b/)
      }
    }
  })

  it('opener, agreement and tell pools are deep for every register and bias', () => {
    for (const reg of ['blunt', 'dry', 'warm', 'plain']) {
      for (const pool of [TAKE_POOLS.REBUT_POOL!, TAKE_POOLS.AGREE_POOL!, TAKE_POOLS.LEAD_POOL!]) {
        expect(pool.filter((v) => isEligible(v, { reg })).length).toBeGreaterThanOrEqual(5)
      }
    }
    for (const b of ['eye:skating', 'eye:compete', 'eye:sense', 'eye:size', 'eye:skill', 'home', 'vets', 'kids', 'picks', 'numbers', 'eyeTest']) {
      expect(TAKE_POOLS.BIAS_TAIL_POOL!.filter((v) => isEligible(v, { bias: b })).length, b).toBeGreaterThanOrEqual(5)
    }
    for (const whose of ['you', 'me']) for (const right of [true, false]) {
      expect(TAKE_POOLS.CALLBACK_POOL!.filter((v) => isEligible(v, { whose, right })).length).toBeGreaterThanOrEqual(5)
    }
  })

  it('a goalie never gets a skater line, and a skater trait line names its own trait', () => {
    const goalieLines = EYE_POOL.filter((v) => isEligible(v, { read: 'love+', g: true, lens: 'skating' }))
    expect(goalieLines.every((v) => v.conditions?.g === true)).toBe(true)
    const sk = EYE_POOL.filter((v) => isEligible(v, { read: 'love+', g: false, lens: 'size' }))
    const top = Math.max(...sk.map((v) => Object.keys(v.conditions ?? {}).length))
    expect(sk.filter((v) => Object.keys(v.conditions ?? {}).length === top).every((v) => v.conditions?.lens === 'size')).toBe(true)
  })
})

describe('speakExchange', () => {
  const pitch: Take = { speaker: lind, stance: 'for', fact: { kind: 'eye', kid: 'Ogilvie', lens: 'skating', read: 'love+', goalie: false }, bias: { kind: 'eye', lens: 'skating' } }
  const counter: Take = { speaker: elkin, stance: 'against', fact: { kind: 'thin', kid: 'Ogilvie', onlyScout: 'Mats Lind' }, replyTo: 'as0' }

  it('is deterministic and records what it said', () => {
    const a = speakExchange([pitch, counter], { key: 'k1' })
    const b = speakExchange([pitch, counter], { key: 'k1' })
    expect(a).toEqual(b)
    expect(a).toHaveLength(2)
    for (const l of a) expect(l.ids.length).toBeGreaterThan(0)
    expect(a[0]!.biasNote).toBe('falls for skaters')
  })

  it('answers by first name and says "you" to the only man who saw him', () => {
    let hits = 0
    for (let i = 0; i < 40; i++) {
      const [, c] = speakExchange([pitch, counter], { key: `n${i}` })
      expect(c!.text).not.toMatch(/Paul|Elkin/)
      if (/Mats/.test(c!.text)) hits++
      // The thin line is about the man he answers: never "Only Mats has seen him" to Mats.
      expect(c!.text).not.toMatch(/Only Mats|Mats's the only|besides Mats/)
    }
    expect(hits).toBeGreaterThan(0)
  })

  it('throws back history only when it is about the speaker or the man he answers', () => {
    const cb = { callerId: 'as0', name: 'Luc Moreau', young: true, right: false, stat: 'one point in nine games' }
    const withCb: Take = { ...counter, callback: cb }
    const [, c] = speakExchange([pitch, withCb], { key: 'cb' })
    expect(c!.text).toMatch(/Moreau/)
    const stranger: Take = { ...counter, callback: { ...cb, callerId: 'nobody' } }
    const [, d] = speakExchange([pitch, stranger], { key: 'cb' })
    expect(d!.text).not.toMatch(/Moreau/)
  })

  it('a take with no fact to say is dropped, not invented', () => {
    const empty: Take = { speaker: agm, stance: 'for', fact: { kind: 'lists', kid: 'Carlcroft', publicRank: 126 } }
    expect(speakExchange([empty], { key: 'x' })).toHaveLength(0)
    const zero: Take = { speaker: dev, stance: 'for', fact: { kind: 'goals', kid: 'Carlcroft', goals: 0, games: 12 } }
    expect(speakExchange([zero], { key: 'x' })).toHaveLength(0)
  })

  it('a blunt man cuts off a long line at most once, and the ledger avoids repeats', () => {
    const used = new Set<string>()
    const lines: string[] = []
    for (let i = 0; i < 6; i++) {
      const ex = speakExchange([
        { speaker: agm, stance: 'for', fact: { kind: 'farm', kid: 'Rautanen', points: 24, games: 30 } },
        { speaker: coach, stance: 'against', fact: { kind: 'vetRole', vet: 'Kask', what: 'blocks', value: 41 }, bias: { kind: 'vets' }, replyTo: 'agm' },
        { speaker: dev, stance: 'for', fact: { kind: 'youth', kid: 'Rautanen', age: 20 }, replyTo: 'hc' },
      ], { key: `w${i}`, used })
      expect(ex.filter((l) => /—$/.test(l.text)).length).toBeLessThanOrEqual(1)
      lines.push(...ex.map((l) => l.text))
    }
    // Six weeks of the same dilemma: no line said twice.
    expect(new Set(lines).size).toBe(lines.length)
  })
})

describe('from the sim', () => {
  it('eyeTake maps a read to a stance, a reason and a tell', () => {
    const t = eyeTake(lind, { name: 'Ian Ogilvie', goalie: false }, { mode: 'doubt+', lens: 'size' })!
    expect(t.stance).toBe('against')
    expect(t.bias).toBeUndefined()
    expect(eyeTake(lind, { name: 'Ian Ogilvie', goalie: false }, { mode: 'flat', lens: null })).toBeNull()
    expect(eyeTake(lind, { name: 'Ian Ogilvie', goalie: false }, { mode: 'love+', lens: 'skill' })!.bias).toEqual({ kind: 'eye', lens: 'skill' })
  })
  it('callWasRight reads backed/verdict the way the follow-ups do', () => {
    expect(callWasRight(true, 'worked')).toBe(true)
    expect(callWasRight(true, 'didnt')).toBe(false)
    expect(callWasRight(false, 'worked')).toBe(false)
    expect(callWasRight(false, 'didnt')).toBe(true)
    expect(callWasRight(true, 'mixed')).toBeNull()
  })
  it('registers and spoken numbers', () => {
    expect(registerOf('fiery')).toBe('blunt')
    expect(registerOf(undefined)).toBe('plain')
    expect(spoken(7)).toBe('seven')
    expect(spoken(34)).toBe('34')
  })
})
