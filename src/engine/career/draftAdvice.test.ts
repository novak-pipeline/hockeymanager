/**
 * The war room's reasons and words (draftAdvice.ts). The rules under test are
 * the owner's two complaints turned into gates: a card cites need only for a
 * man who plays the position that is short, and nobody opens two picks running
 * with the same sentence.
 */
import { describe, expect, it } from 'vitest'
import { isEligible } from '@engine/story/contentEngine'
import {
  DRAFT_ADVICE_POOLS,
  PIPELINE_TARGET,
  REASON_META,
  adviceReason,
  countPhrase,
  isFaller,
  needBonus,
  ordinal,
  pipelineDeficit,
  roleProse,
  systemProse,
  writeDraftAdvice,
  type AdviceFacts,
  type AdviceReason,
  type AdviceVoice,
  type DraftAdviceInput,
  type DraftGroup,
} from './draftAdvice'

const facts = (over: Partial<AdviceFacts>): AdviceFacts => ({
  lens: 'value', voice: 'scout', deficit: 0, isBest: false, topCeiling: false, systemFit: false, faller: false, ...over,
})

const input = (over: Partial<DraftAdviceInput>): DraftAdviceInput => ({
  reason: 'value', voice: 'scout', key: 'staff1|2027', step: 0, used: new Set<string>(),
  name: 'Colby MacQuarrie', group: 'D', pipeline: 3, clearBest: false, scoutSawHim: true, systemLean: 'D',
  consensusRank: 212, pickNo: 230, role: 'Top-pair D', isBest: false, unseen: false,
  production: { gp: 55, g: 13, a: 15, pts: 28, isHistory: false, league: 'NAHL', club: 'Fairbanks' },
  comp: { name: 'Patrik Nylander', blurb: 'elite defensive instincts, shot-blocker' },
  ...over,
})

const opener = (s: string): string => s.split(/(?<=[.!?])\s+/)[0] ?? s

describe('the depth chart', () => {
  it('a need is a count of young men short of the bar, never a guess', () => {
    expect(pipelineDeficit({ F: 8, D: 5, G: 2 })).toEqual({ F: 0, D: 0, G: 0 })
    expect(pipelineDeficit({ F: 12, D: 3, G: 0 })).toEqual({ F: 0, D: 2, G: 2 })
    expect(pipelineDeficit({ F: 0, D: 0, G: 0 })).toEqual(PIPELINE_TARGET)
  })

  it('the bonus decides close calls and is capped', () => {
    expect(needBonus(0)).toBe(0)
    expect(needBonus(1)).toBe(2.5)
    expect(needBonus(9)).toBe(6)
    expect(needBonus(-3)).toBe(0)
  })

  it('a faller has slid a real distance: six spots early, a quarter of the pick later', () => {
    expect(isFaller(5, 8)).toBe(false)
    expect(isFaller(5, 11)).toBe(true)
    expect(isFaller(80, 100)).toBe(false) // 20 spots at 100 is not a quarter
    expect(isFaller(75, 100)).toBe(true)
    expect(isFaller(212, 212)).toBe(false)
    expect(isFaller(0, 40)).toBe(false) // unranked: nothing to have slid from
  })
})

describe('the true reason', () => {
  it('need is cited only when the man plays a position that is short', () => {
    expect(adviceReason(facts({ lens: 'need', voice: 'agm', deficit: 1, isBest: false }))).toBe('need')
    // The owner's card: an AGM with a hole in goal recommending a defenceman at
    // a position with no hole. The reason is the board, not the hole.
    expect(adviceReason(facts({ lens: 'need', voice: 'agm', deficit: 0, isBest: true }))).toBe('value')
    for (const lens of ['value', 'fit', 'ceiling'] as const) {
      expect(adviceReason(facts({ lens, deficit: 3, isBest: true }))).not.toBe('need')
    }
  })

  it('the coach argues his system only for a man at the position it leans to', () => {
    expect(adviceReason(facts({ lens: 'fit', voice: 'coach', systemFit: true }))).toBe('fit')
    expect(adviceReason(facts({ lens: 'fit', voice: 'coach', systemFit: false, isBest: true }))).toBe('value')
  })

  it('upside is argued only for the highest projection left', () => {
    expect(adviceReason(facts({ lens: 'ceiling', topCeiling: true }))).toBe('ceiling')
    expect(adviceReason(facts({ lens: 'ceiling', topCeiling: false, isBest: true }))).toBe('value')
  })

  it('a slide is the story when it happened; our own list is the head scout\'s', () => {
    expect(adviceReason(facts({ voice: 'agm', lens: 'need', isBest: true, faller: true }))).toBe('faller')
    expect(adviceReason(facts({ voice: 'scout', isBest: true, faller: true }))).toBe('value')
    expect(adviceReason(facts({ voice: 'scout', isBest: false, faller: true }))).toBe('faller')
  })

  it('a scout whose man is not the room\'s is speaking from conviction', () => {
    expect(adviceReason(facts({ voice: 'scout', isBest: false }))).toBe('conviction')
  })

  it('every reason has a chip', () => {
    for (const r of ['value', 'need', 'faller', 'conviction', 'fit', 'ceiling'] as AdviceReason[]) {
      expect(REASON_META[r].angle.length).toBeGreaterThan(3)
    }
  })
})

describe('small words', () => {
  it('counts read the way a person says them', () => {
    expect(countPhrase(0, 'G')).toBe('no goalies')
    expect(countPhrase(1, 'G')).toBe('one goalie')
    expect(countPhrase(3, 'D')).toBe('three defencemen')
    expect(countPhrase(7, 'F')).toBe('seven forwards')
  })

  it('ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 102, 112, 212].map(ordinal)).toEqual(
      ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '102nd', '112th', '212th'])
  })

  it('a board label becomes a phrase, with the right article', () => {
    expect(roleProse('Top-pair D')).toBe('a top-pair defenceman')
    expect(roleProse('1B / Tandem')).toBe('a tandem goalie')
    expect(roleProse('#1 D')).toBe('a number-one defenceman')
    expect(roleProse('Elite F')).toBe('an elite forward')
  })

  it('every coaching system has a name he would use', () => {
    for (const id of ['lowEventTrap', 'aggressiveForecheck', 'speedTransition', 'cyclePossession', 'structuredTwoWay', 'runAndGun', 'defensiveShell']) {
      expect(systemProse(id).length).toBeGreaterThan(5)
    }
    expect(systemProse(undefined)).toBe('')
  })
})

/** Every (reason, voice) the engine can produce, with the extra conditions it sets. */
const CELLS: Array<{ reason: AdviceReason; voice: AdviceVoice; extra: Array<Record<string, string>> }> = [
  { reason: 'value', voice: 'scout', extra: [{ gap: 'clear' }, { gap: 'close' }] },
  { reason: 'value', voice: 'agm', extra: [{}] },
  { reason: 'value', voice: 'coach', extra: [{}] },
  { reason: 'need', voice: 'agm', extra: [{}] },
  { reason: 'fit', voice: 'coach', extra: [{ lean: 'D' }, { lean: 'F' }] },
  { reason: 'ceiling', voice: 'scout', extra: [{}] },
  { reason: 'conviction', voice: 'scout', extra: [{ saw: 'yes' }, { saw: 'no' }] },
  { reason: 'faller', voice: 'scout', extra: [{}] },
  { reason: 'faller', voice: 'agm', extra: [{}] },
  { reason: 'faller', voice: 'coach', extra: [{}] },
]

describe('the pools', () => {
  const all = Object.values(DRAFT_ADVICE_POOLS).flat()

  it('floor and depth: every reason a speaker can give has at least six equal siblings', () => {
    for (const cell of CELLS) {
      for (const extra of cell.extra) {
        const ctx = { reason: cell.reason, voice: cell.voice, gap: 'close', lean: 'D', saw: 'no', ...extra }
        const eligible = DRAFT_ADVICE_POOLS.LEADS!.filter((v) => isEligible(v, ctx))
        const top = Math.max(...eligible.map((v) => Object.keys(v.conditions ?? {}).length))
        const best = eligible.filter((v) => Object.keys(v.conditions ?? {}).length === top)
        expect(best.length, `${cell.reason}/${cell.voice}/${JSON.stringify(extra)}`).toBeGreaterThanOrEqual(6)
      }
    }
  })

  it('ids are unique, so the on-screen ledger can tell lines apart', () => {
    expect(new Set(all.map((v) => v.id)).size).toBe(all.length)
  })

  it('no banned vocabulary, no percentages, no ratings, no stacked dashes', () => {
    const banned = /\b(?:delve|testament|tapestry|realm|showcas\w*|underscor\w*|foster\w*|bolster\w*|garner\w*|pivotal|crucial|robust|meticulous|intricate|vibrant|enduring|invaluable|seamless\w*|elevat\w*|notably|moreover|truly|arguably|perhaps|quietly)\b|if it comes together|only time will tell|remains to be seen|speaks volumes|game-changer|not just\b/i
    for (const v of all) {
      expect(v.text, v.id).not.toMatch(banned)
      expect(v.text, v.id).not.toMatch(/%|\boverall\b|—/)
    }
  })

  it('only known slots, so nothing can render unfilled', () => {
    const known = new Set(['name', 'last', 'pos', 'posPlural', 'countPhrase', 'CountPhrase', 'sysPos', 'rank', 'rankOrd', 'pick', 'pickOrd', 'fell', 'roleA', 'RoleA', 'gp', 'g', 'a', 'pts', 'lg', 'club', 'when', 'comp', 'blurb'])
    for (const v of all) {
      for (const m of v.text.matchAll(/\{([a-zA-Z]+)\}/g)) expect(known.has(m[1]!), `${v.id}: {${m[1]}}`).toBe(true)
    }
  })

  it('every lead names the man', () => {
    for (const v of DRAFT_ADVICE_POOLS.LEADS!) expect(v.text, v.id).toMatch(/\{name\}|\{last\}/)
  })

  it('every need line says how many and which position', () => {
    for (const v of DRAFT_ADVICE_POOLS.LEADS!.filter((x) => x.conditions?.reason === 'need')) {
      expect(v.text, v.id).toMatch(/\{countPhrase\}|\{CountPhrase\}/)
    }
  })
})

describe('the words on a card', () => {
  it('a need card names the recommended man\'s own position and the real count', () => {
    for (const group of ['F', 'D', 'G'] as DraftGroup[]) {
      for (let step = 0; step < 8; step++) {
        const text = writeDraftAdvice(input({ reason: 'need', voice: 'agm', group, pipeline: 1, step, role: group === 'G' ? 'Starter' : group === 'D' ? 'Top-pair D' : 'Top-six F' }))
        const lead = opener(text) + ' ' + (text.split(/(?<=[.!?])\s+/)[1] ?? '')
        const own = group === 'G' ? /goalie/ : group === 'D' ? /defence/ : /forward/
        const others = group === 'G' ? /defence|forward/ : group === 'D' ? /goalie|forward/ : /goalie|defence/
        expect(lead, text).toMatch(own)
        expect(opener(text), text).not.toMatch(others)
        expect(text).toMatch(/\bone (?:goalie|defenceman|forward)\b/i)
      }
    }
  })

  it('the owner\'s card, rewritten: no "thin in goal" on a defenceman', () => {
    const text = writeDraftAdvice(input({ reason: 'value', voice: 'agm', isBest: true }))
    expect(text).not.toMatch(/goal\b|goalie|thin/i)
    expect(text).toContain('MacQuarrie')
    expect(text).toMatch(/13 goals and 28 points|13-15-28|28 points/)
  })

  it('nothing unfilled, on every reason, voice and step', () => {
    for (const cell of CELLS) {
      for (let step = 0; step < 10; step++) {
        for (const comp of [true, false]) {
          for (const withLine of [true, false]) {
            const base = input({ reason: cell.reason, voice: cell.voice, step, clearBest: step % 2 === 0, scoutSawHim: step % 3 === 0, systemLean: step % 2 === 0 ? 'D' : 'F', unseen: step % 4 === 0, verdict: (['higher', 'inline', 'lower'] as const)[step % 3]!, isBest: step % 2 === 1 })
            const { comp: c0, production: p0, ...rest } = base
            const text = writeDraftAdvice({ ...rest, ...(comp && c0 ? { comp: c0 } : {}), ...(withLine && p0 ? { production: p0 } : {}) })
            expect(text, `${cell.reason}/${cell.voice}/${step}`).not.toMatch(/\{|\}|undefined|NaN/)
            expect(text.length).toBeGreaterThan(30)
          }
        }
      }
    }
  })

  it('the same advisor at the same pick reads the same: a view must not flicker', () => {
    const a = writeDraftAdvice(input({ reason: 'ceiling', step: 3 }))
    const b = writeDraftAdvice(input({ reason: 'ceiling', step: 3 }))
    expect(a).toBe(b)
  })

  it('seven picks, seven different openers from one advisor giving one reason', () => {
    for (const cell of CELLS) {
      for (const extra of cell.extra) {
        const seen = new Set<string>()
        for (let step = 0; step < 6; step++) {
          const text = writeDraftAdvice(input({
            reason: cell.reason, voice: cell.voice, step,
            clearBest: extra.gap === 'clear', scoutSawHim: extra.saw === 'yes', systemLean: (extra.lean as DraftGroup | undefined) ?? 'D',
            name: 'Colby MacQuarrie',
          }))
          seen.add(opener(text))
        }
        expect(seen.size, `${cell.reason}/${cell.voice}/${JSON.stringify(extra)}`).toBe(6)
      }
    }
  })

  it('two scouts on one screen never share a line', () => {
    for (let step = 0; step < 8; step++) {
      const used = new Set<string>()
      const one = writeDraftAdvice(input({ reason: 'value', key: 'scoutA|2027', step, used }))
      const two = writeDraftAdvice(input({ reason: 'value', key: 'scoutA|2027', step, used })) // the worst case: same key
      const sentencesOf = (s: string): string[] => s.split(/(?<=[.!?])\s+/)
      for (const s of sentencesOf(one)) expect(sentencesOf(two)).not.toContain(s)
    }
  })

  it('each speaker brings his own evidence', () => {
    const scout = writeDraftAdvice(input({ voice: 'scout', reason: 'value' }))
    const agm = writeDraftAdvice(input({ voice: 'agm', reason: 'value' }))
    expect(scout).toContain('Patrik Nylander')
    expect(agm).not.toContain('Patrik Nylander')
    expect(agm).toMatch(/28|13/)
    expect(scout).toMatch(/top-pair defenceman/)
  })

  it('a card closes with one note at most, and says the truth about the lists', () => {
    const cool = writeDraftAdvice(input({ voice: 'scout', reason: 'value', verdict: 'lower' }))
    expect(cool).toMatch(/212th/)
    const faller = writeDraftAdvice(input({ voice: 'scout', reason: 'faller', verdict: 'higher', consensusRank: 40, pickNo: 70 }))
    expect((faller.match(/public lists|ranked/g) ?? []).length).toBeLessThanOrEqual(1)
    expect(faller).toMatch(/40|30 spots/)
  })
})

/**
 * The whole thing, live: a generated career plays its season, and the GM makes
 * every one of his picks in a seven-round draft. On every card of every pick,
 * a need argument names the recommended man's own position, and no advisor
 * opens two picks running with the same sentence.
 */
describe('a whole seven-round draft', () => {
  it('need and position always agree, and no advisor repeats his opener', async () => {
    const { generateLeague } = await import('@data/generate')
    const { Career } = await import('./career')
    const data = generateLeague({ seed: 7711 })
    const career = new Career(data, 7711, data.league.teams[2]!)
    for (let i = 0; i < 400 && career.seasonPhase === 'regularSeason'; i++) career.step()
    for (let i = 0; i < 200 && career.seasonPhase === 'playoffs'; i++) career.step()
    for (let i = 0; i < 12 && career.getOffseason()?.stage === 'awards'; i++) career.advanceOffseason()
    expect(career.draftPending()).toBe(true)

    const named = (s: string): DraftGroup | null => {
      const hits: Array<[DraftGroup, number]> = [
        ['G', s.search(/\bgoalies?\b|\bin goal\b/i)],
        ['D', s.search(/\bdefence(?:man|men)\b|\bblue line\b/i)],
        ['F', s.search(/\bforwards?\b|\bup front\b/i)],
      ]
      const found = hits.filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1])
      return found[0]?.[0] ?? null
    }
    const grp = (pos: string): DraftGroup => (pos === 'G' ? 'G' : pos === 'D' ? 'D' : 'F')
    const lastOpener = new Map<string, string>()
    let picks = 0
    let cards = 0
    let needCards = 0
    for (let guard = 0; guard < 400; guard++) {
      career.advanceDraft()
      const view = career.getDraft()
      if (!view || view.complete || !view.userIsOnClock) break
      const advice = view.advice ?? []
      expect(advice.length).toBeGreaterThan(0)
      for (const a of advice) {
        cards++
        expect(a.reason, a.reason).not.toMatch(/\bthin\b|\{|undefined|NaN/)
        const first = opener(a.reason)
        if (a.kind === 'need') {
          needCards++
          const lead = first + ' ' + (a.reason.split(/(?<=[.!?])\s+/)[1] ?? '')
          expect(named(lead), a.reason).toBe(grp(a.position))
        } else {
          // Only a need card may count the system's men at a position.
          expect(a.reason, a.reason).not.toMatch(/under 24/)
        }
        expect(first, `${a.role} repeated himself at pick ${view.onClockIndex + 1}`).not.toBe(lastOpener.get(a.staffId))
        lastOpener.set(a.staffId, first)
      }
      const choice = advice[picks % advice.length]!.playerId
      career.draftPlayer(choice)
      picks++
    }
    expect(picks).toBeGreaterThanOrEqual(5)
    expect(cards).toBeGreaterThan(picks)
    // The report line, so a run shows what it covered.
    console.log(`draft advice: ${picks} GM picks, ${cards} cards, ${needCards} argued need`)
  }, 600_000)
})
