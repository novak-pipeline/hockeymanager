import { describe, expect, it } from 'vitest'
import type { ContentUse, ContentVariant } from './contentEngine'
import { writeBeat } from './beatWriter'
import {
  ANNIVERSARY_POOL,
  CEILING_POOL,
  CODE_SETTLED_POOL,
  REST_RETURN_POOL,
  DELEGATED_MEETING_POOL,
  FIGHT_LINE_POOL,
  GOALIE_HOOK_LINE_POOL,
  GAME_STORY_POOL,
  GAMES_MILESTONE_POOL,
  OFFER_LEAD_POOL,
  OWN_PICK_POOL,
  WAIVER_LINE_POOL,
  CAREER_NUMBER_POOL,
  CODE_HIT_POOL,
  SAFETY_FINE_POOL,
  SCOUT_WEEK_POOL,
  SCOUT_FIT_POOL,
  YEAR_CHANGE_POOL,
  RETIRE_SHORT_POOL,
  OVERSEAS_POOL,
  RETIREE_JOB_POOL,
  FA_DEPTH_POOL,
  WAIVER_POOL,
  WAIVER_TERM_POOL,
  WAIVER_FIT_POOL,
  INJURY_POOL,
  PLAYER_NIGHT_POOL,
  RETURN_POOL,
  SCOUT_DIGEST_POOL,
  SCOUT_NOTE_POOL,
  SCOUT_REPORT_POOL,
  TRADE_SLOT_POOL,
  OFFER_TABLED_POOL,
  INCOMING_OFFER_POOL,
  AGM_PASS_POOL,
  UFA_SIGNING_POOL,
  CALLUP_CAP_POOL,
  CALLUP_DOWN_POOL,
  CALLUP_HEAD_POOL,
  CALLUP_STAYS_POOL,
  CALLUP_UP_POOL,
  OUT_OF_BODIES_POOL,
  injuryBand,
  injuryNoun,
  moneyWords,
  roleInWords,
} from './inboxBeats'
import { FRAME_DONE_PHRASES } from '@engine/career/scoutReport'
import { isBareScoreline } from '@engine/career/autopilot/flavorAudit'

/** The slots each pool documents. A variant using anything else renders a
 *  literal "{slot}" in the GM's inbox. */
const POOLS: Array<[string, ContentVariant[], string[]]> = [
  ['GAME_STORY', GAME_STORY_POOL, ['us', 'opp', 'score', 'deficit', 'lead', 'goalie', 'saves', 'shotsAgainst', 'goalsAgainst', 'oppShots']],
  ['PLAYER_NIGHT', PLAYER_NIGHT_POOL, ['name', 'namePoss', 'opp', 'score', 'goals', 'assists', 'pts', 'saves', 'shotsAgainst']],
  ['INJURY', INJURY_POOL, ['name', 'time', 'injury', 'area', 'opp']],
  ['RETURN', RETURN_POOL, ['name', 'rust']],
  ['DELEGATED_MEETING', DELEGATED_MEETING_POOL, ['first', 'n', 'total', 'delegate']],
  ['SCOUT_DIGEST', SCOUT_DIGEST_POOL, ['a', 'b', 'rest', 'total']],
  ['SCOUT_REPORT', SCOUT_REPORT_POOL, ['name', 'pos', 'age', 'role', 'club']],
  ['CEILING', CEILING_POOL, ['name', 'namePoss', 'role', 'age']],
  ['CODE_SETTLED', CODE_SETTLED_POOL, ['hitter', 'opp', 'pim']],
  ['REST_RETURN', REST_RETURN_POOL, ['name', 'gamesWord']],
  ['ANNIVERSARY', ANNIVERSARY_POOL, ['what', 'years']],
  ['GAMES_MILESTONE', GAMES_MILESTONE_POOL, ['name', 'n', 'nth', 'pos', 'team']],
  ['YEAR_CHANGE', YEAR_CHANGE_POOL, ['name', 'age', 'pos']],
  ['RETIRE_SHORT', RETIRE_SHORT_POOL, ['name', 'age', 'pos', 'line']],
  ['OVERSEAS', OVERSEAS_POOL, ['name', 'age', 'club', 'league', 'term']],
  ['RETIREE_JOB', RETIREE_JOB_POOL, ['name', 'team', 'job', 'season']],
  ['FA_DEPTH', FA_DEPTH_POOL, ['name', 'team', 'abbr', 'pos', 'age', 'term', 'aav']],
  ['WAIVER', WAIVER_POOL, ['name', 'team', 'abbr', 'pos', 'age', 'hit']],
  ['WAIVER_TERM', WAIVER_TERM_POOL, ['n', 'end']],
  ['WAIVER_FIT', WAIVER_FIT_POOL, ['room', 'over']],
  ['CAREER_NUMBER', CAREER_NUMBER_POOL, ['name', 'n', 'unit', 'pos', 'team', 'season', 'age']],
  ['CODE_HIT', CODE_HIT_POOL, ['hitter', 'name', 'opp']],
  ['SAFETY_FINE', SAFETY_FINE_POOL, ['hitter', 'name', 'fine']],
  ['WAIVER_LINE', WAIVER_LINE_POOL, ['pts', 'gp']],
  ['OWN_PICK', OWN_PICK_POOL, ['name', 'n', 'round', 'age', 'pos', 'posAt', 'club']],
  ['SCOUT_WEEK', SCOUT_WEEK_POOL, ['names']],
  ['OFFER_LEAD', OFFER_LEAD_POOL, ['name', 'terms']],
  ['SCOUT_FIT', SCOUT_FIT_POOL, ['role', 'aRole']],
  ['SCOUT_NOTE', SCOUT_NOTE_POOL, ['role', 'age', 'club']],
  ['FIGHT_LINE', FIGHT_LINE_POOL, ['ours', 'theirs', 'opp']],
  ['GOALIE_HOOK_LINE', GOALIE_HOOK_LINE_POOL, ['out', 'in', 'ga', 'sa', 'inSaves', 'inShots', 'period', 'opp']],
  ['UFA_SIGNING', UFA_SIGNING_POOL, ['team', 'name', 'pos', 'age', 'years', 'term', 'aav', 'total']],
  ['TRADE_SLOT', TRADE_SLOT_POOL, ['name', 'caliber']],
  ['OFFER_TABLED', OFFER_TABLED_POOL, ['name', 'namePoss', 'years', 'term', 'aav', 'total', 'agent']],
  ['INCOMING_OFFER', INCOMING_OFFER_POOL, ['club', 'target', 'theirs']],
  ['AGM_PASS', AGM_PASS_POOL, ['agm', 'club', 'clubPoss', 'n', 'clubs']],
  ['CALLUP_UP', CALLUP_UP_POOL, ['up', 'for', 'forPoss', 'farm', 'pos', 'agm']],
  ['CALLUP_DOWN', CALLUP_DOWN_POOL, ['down', 'back', 'farm']],
  ['CALLUP_STAYS', CALLUP_STAYS_POOL, ['name', 'back']],
  ['CALLUP_CAP', CALLUP_CAP_POOL, ['over']],
  ['CALLUP_HEAD', CALLUP_HEAD_POOL, ['up', 'for', 'down', 'farm', 'summary', 'agm']],
  ['OUT_OF_BODIES', OUT_OF_BODIES_POOL, ['names', 'pos', 'farm', 'agm', 'verb']],
]

describe('inbox beat pools — integrity', () => {
  it('every variant uses only its documented slots, and ids are unique', () => {
    const ids = new Set<string>()
    for (const [name, pool, slots] of POOLS) {
      for (const v of pool) {
        expect(ids.has(v.id), `${name}: duplicate id ${v.id}`).toBe(false)
        ids.add(v.id)
        for (const t of [v.text, v.text2 ?? '']) {
          for (const m of t.matchAll(/\{([a-zA-Z]+)\}/g)) {
            expect(slots, `${name}/${v.id} uses {${m[1]}}`).toContain(m[1])
          }
        }
      }
    }
  })

  it('the dominance trap: every conditioned bucket is at least three deep', () => {
    // Under most-specific-wins a lone conditioned line wins EVERY time its
    // conditions hold — the "one headline 437 times" bug. Group by the exact
    // condition set and require siblings.
    for (const [name, pool] of POOLS) {
      const buckets = new Map<string, number>()
      for (const v of pool) {
        const key = JSON.stringify(Object.entries(v.conditions ?? {}).sort())
        buckets.set(key, (buckets.get(key) ?? 0) + 1)
      }
      for (const [key, n] of buckets) expect(n, `${name} bucket ${key}`).toBeGreaterThanOrEqual(3)
    }
  })

  it('the most frequent triggers have 8+ variants at their base', () => {
    const base = (pool: ContentVariant[], cond: Record<string, unknown>): number =>
      pool.filter((v) => JSON.stringify(v.conditions ?? {}) === JSON.stringify(cond)).length
    for (const kind of ['comeback', 'blownLead', 'goalieRobbery', 'goalieShelled']) {
      expect(base(GAME_STORY_POOL, { kind }), kind).toBeGreaterThanOrEqual(8)
    }
    expect(base(PLAYER_NIGHT_POOL, { kind: 'hatTrick', won: true })).toBeGreaterThanOrEqual(8)
    expect(base(PLAYER_NIGHT_POOL, { kind: 'bigNight' })).toBeGreaterThanOrEqual(8)
    expect(base(PLAYER_NIGHT_POOL, { kind: 'shutout' })).toBeGreaterThanOrEqual(8)
    expect(base(SCOUT_REPORT_POOL, {})).toBeGreaterThanOrEqual(8)
    expect(base(UFA_SIGNING_POOL, {})).toBeGreaterThanOrEqual(8)
  })

  it('a hat-trick line claims only what a hat trick and the result guarantee', () => {
    // The only facts behind these lines are his three goals, the final score
    // and who won. A 5-4 win is not "a night when not much else went in", a
    // 5-4 loss is not a lineup that "could not find a fourth", and an
    // overtime loss is a point in the standings.
    const hat = PLAYER_NIGHT_POOL.filter((v) => (v.conditions as { kind?: string } | undefined)?.kind === 'hatTrick')
    expect(hat.length).toBeGreaterThanOrEqual(8)
    for (const v of hat) {
      const text = `${v.text} ${v.text2 ?? ''}`
      expect(text, v.id).not.toMatch(/not much else went in|could not find a fourth|no points|only goals|all the scoring/i)
    }
  })

  it('a one-shot headline never appears as a bare sentence with no subject', () => {
    // A variant with no slot at all in its headline renders identically for
    // every player and every game — the "same line 15 times" failure.
    for (const [name, pool] of POOLS) {
      if (name === 'SCOUT_NOTE' || name === 'FIGHT_LINE' || name === 'TRADE_SLOT') continue
      // Second sentences under a headline that already names him.
      if (name === 'WAIVER_TERM' || name === 'WAIVER_FIT') continue
      for (const v of pool) expect(/\{[a-zA-Z]+\}/.test(v.text), `${name}/${v.id}: "${v.text}"`).toBe(true)
    }
  })
})

describe('writeBeat', () => {
  it('rotates through a bucket before repeating, then falls back to the least recently used', () => {
    const ledger: ContentUse[] = []
    const seen: string[] = []
    for (let day = 1; day <= 9; day++) {
      const b = writeBeat({
        pool: GAME_STORY_POOL,
        ctx: { kind: 'blownLead', ot: false, playoff: false, lead: 2 },
        slots: { us: 'Us', opp: 'Them', score: '4-3', lead: '2', deficit: '0', goalie: 'G', saves: '20', shotsAgainst: '24', goalsAgainst: '4', oppShots: '24' },
        key: `k|${day}`,
        ledger,
        year: 2030,
        day,
      })!
      seen.push(b.variantId)
    }
    // Nine collapses, nine base variants: every one used once.
    expect(new Set(seen).size).toBe(9)
    // The tenth repeats the one used longest ago, never a random one.
    const tenth = writeBeat({
      pool: GAME_STORY_POOL,
      ctx: { kind: 'blownLead', ot: false, playoff: false, lead: 2 },
      slots: {},
      key: 'k|10',
      ledger,
      year: 2030,
      day: 10,
    })!
    expect(tenth.variantId).toBe(seen[0])
  })

  it('exhausting a pool inside ONE day still rotates (eighteen offers on the first morning of July)', () => {
    const ledger: ContentUse[] = []
    const ids: string[] = []
    for (let i = 0; i < 18; i++) {
      ids.push(writeBeat({
        pool: OFFER_TABLED_POOL, ctx: {}, slots: {}, key: `ot|p${i}`, ledger, year: 2026, day: 208,
      })!.variantId)
    }
    // Eight variants, eighteen offers: nobody gets a third turn before
    // everyone has had a second.
    const counts = new Map<string, number>()
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(3)
    expect(counts.size).toBe(OFFER_TABLED_POOL.length)
  })

  it('money reads as words, not a spreadsheet cell', () => {
    expect(moneyWords(8_970_000)).toBe('$9 million')
    expect(moneyWords(3_850_000)).toBe('$3.9 million')
    expect(moneyWords(850_000)).toBe('$850,000')
  })

  it('the most specific story wins: an overtime collapse reads as one', () => {
    const b = writeBeat({
      pool: GAME_STORY_POOL,
      ctx: { kind: 'blownLead', ot: true, playoff: false, lead: 2 },
      slots: { us: 'Us', opp: 'Them', score: '4-3', lead: '2' },
      key: 'ot',
      ledger: [],
      year: 2030,
      day: 1,
    })!
    expect(b.variantId).toMatch(/^gs\.bl\.ot\./)
  })
})

describe('injury words', () => {
  it('turns engine notes into nouns that sit in a sentence', () => {
    expect(injuryNoun('flu')).toBe('the flu')
    expect(injuryNoun('tweaked his back')).toBe('a back injury')
    expect(injuryNoun('blocked a shot — bruised foot')).toBe('a bruised foot from a blocked shot')
    expect(injuryNoun('upper-body injury')).toBe('an upper-body injury')
    expect(injuryNoun('ankle sprain')).toBe('an ankle sprain')
  })

  it('bands follow the calendar', () => {
    expect(injuryBand(1)).toBe('dtd')
    expect(injuryBand(5)).toBe('short')
    expect(injuryBand(12)).toBe('short')
    expect(injuryBand(13)).toBe('weeks')
    expect(injuryBand(30)).toBe('long')
  })

  it('projection chips become words', () => {
    expect(roleInWords('Top-six F')).toBe('a top-six forward')
    expect(roleInWords('#1 D')).toBe('a No. 1 defenceman')
    expect(roleInWords('1B / Tandem')).toBe('a 1B goalie')
  })
})

describe('flavour audit — what counts as a story', () => {
  it('a bare scoreline is a record, not a story; a written result mail is', () => {
    expect(isBareScoreline({ headline: 'Day 12: Win 3-2 vs BOS', body: 'Boston Bruins 2 @ Florida Panthers 3.' })).toBe(true)
    expect(isBareScoreline({ headline: 'Day 12: OT loss 2-3 (OT) @ BOS', body: 'Florida Panthers 2 @ Boston Bruins 3 (OT).' })).toBe(true)
    expect(isBareScoreline({
      headline: 'Day 12: Win 3-2 vs BOS',
      body: 'Boston Bruins 2 @ Florida Panthers 3. Two points, honestly earned.',
    })).toBe(false)
    expect(isBareScoreline({ headline: 'Nov 23: Win 4-2 vs PHI', body: 'Philadelphia Flyers 2 @ Columbus Blue Jackets 4.' })).toBe(true)
    expect(isBareScoreline({ headline: 'Down 2, back to win it: 3-2 over Boston Bruins', body: 'Boston Bruins 2 @ Florida Panthers 3.' })).toBe(false)
  })
})

describe('a prospect is talked about as a prospect (4d)', () => {
  it('no note on a teenager says he runs games in the big league or is done growing up', () => {
    const lines = [...SCOUT_NOTE_POOL.map((v) => v.text), ...FRAME_DONE_PHRASES]
    for (const t of lines) {
      expect(t).not.toMatch(/best player on the ice|most nights for|done physically|finished product/i)
    }
  })
})
