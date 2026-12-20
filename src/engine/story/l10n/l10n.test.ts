/**
 * Prose localization mechanics: ICU-style plural blocks per locale, slot extraction for the parity check, derived-slot reshaping (possessives, articles), money/date/decimal/counted-noun formats, per-variant fallback to English, and that selection (ids, conditions, ledger) never depends on the language.
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  countNounIn, expandPlurals, findPluralBlocks, formatValueIn, listIn, localizeSlotValues, possessiveIn, stripEnglishPossessive, templateSlots,
} from './grammar'
import { localizeVariant, poolFile, slotsMatch, sourceHash } from './localize'
import { getProseLanguage, setProseLanguage } from './lang'
import { renderTemplate, selectVariant, type ContentUse, type ContentVariant } from '../contentEngine'
import { Rng } from '@engine/shared/rng'
import { FO_CAPTAIN, FO_RESULT } from '../../career/frontOfficeMail'
import { say } from './say'

afterEach(() => { setProseLanguage('en') })

describe('plural blocks', () => {
  const cs = '{games, plural, one {# zápas} few {# zápasy} many {# zápasu} other {# zápasů}}'
  it('pick the Czech category per number', () => {
    expect(expandPlurals(cs, { games: '1' }, 'cs')).toBe('1 zápas')
    expect(expandPlurals(cs, { games: '3' }, 'cs')).toBe('3 zápasy')
    expect(expandPlurals(cs, { games: '7' }, 'cs')).toBe('7 zápasů')
  })
  it('pick Russian one/few/many including 21 and 11', () => {
    const ru = 'Пропустит {n, plural, one {# матч} few {# матча} many {# матчей} other {# матча}}'
    expect(expandPlurals(ru, { n: '21' }, 'ru')).toBe('Пропустит 21 матч')
    expect(expandPlurals(ru, { n: '22' }, 'ru')).toBe('Пропустит 22 матча')
    expect(expandPlurals(ru, { n: '11' }, 'ru')).toBe('Пропустит 11 матчей')
  })
  it('take =N first, keep other slots inside a branch, and fall back to other', () => {
    const t = '{saves, plural, =0 {aucun arrêt} one {# arrêt pour {goalie}} other {# arrêts pour {goalie}}}'
    expect(expandPlurals(t, { saves: '0' }, 'fr')).toBe('aucun arrêt')
    expect(expandPlurals(t, { saves: '34' }, 'fr')).toBe('34 arrêts pour {goalie}')
    expect(expandPlurals('{x, plural, other {# st}}', { x: 'n/a' }, 'sv')).toBe('n/a st')
  })
  it('a block without an other branch is not a block', () => {
    expect(findPluralBlocks('{n, plural, one {# x}}')).toEqual([])
  })
})

describe('slot extraction (the parity check)', () => {
  it('counts a plural block as its slot, plus slots inside branches and callback blocks', () => {
    expect(templateSlots('{name} got {goals, plural, one {# goal vs {opp}} other {# goals}}')).toEqual(['goals', 'name', 'opp'])
    expect(templateSlots('Won{callback: like {cb.when}}.')).toEqual(['callback:', 'cb.when'])
    expect(templateSlots(undefined)).toEqual([])
  })
  it('slotsMatch is strict on both texts', () => {
    const v: ContentVariant = { id: 'x', text: '{a} {b}', text2: '{c}' }
    expect(slotsMatch(v, { text: '{b} … {a}', text2: '{c}!' })).toBe(true)
    expect(slotsMatch(v, { text: '{a}', text2: '{c}' })).toBe(false)
    expect(slotsMatch(v, { text: '{a} {b}' })).toBe(false)
  })
})

describe('derived slots and formats', () => {
  it('possessives: German and Swedish their own way, others the bare name', () => {
    expect(stripEnglishPossessive("Smith's")).toBe('Smith')
    expect(stripEnglishPossessive("Jones'")).toBe('Jones')
    expect(possessiveIn('de', 'Smith')).toBe('Smiths')
    expect(possessiveIn('de', 'Jones')).toBe("Jones'")
    expect(possessiveIn('sv', 'Jones')).toBe('Jones')
    expect(possessiveIn('ru', 'Smith')).toBe('Smith')
    expect(localizeSlotValues({ namePoss: "Leo Rautio's", roleA: 'a centre', name: 'Leo Rautio' }, 'de'))
      .toEqual({ namePoss: 'Leo Rautios', roleA: 'centre', name: 'Leo Rautio' })
    expect(localizeSlotValues({ score: '4-3' }, 'cs').score).toBe('4:3')
    expect(localizeSlotValues({ score: '4-3' }, 'fi').score).toBe('4–3')
  })
  it('money, dates, decimals and grouped numbers take the locale, names never do', () => {
    expect(formatValueIn('fr', '$8.4 million')).toMatch(/^8,4\s?M\s?\$$/)
    expect(formatValueIn('de', '$159M')).toMatch(/^159\sMio\.\s\$$/)
    expect(formatValueIn('ru', 'Oct 4')).toBe('4 окт.')
    expect(formatValueIn('cs', '.934')).toBe(',934')
    expect(formatValueIn('sv', '1,234')).toMatch(/^1\s234$/)
    expect(formatValueIn('fr', 'Leo Rautio')).toBe('Leo Rautio')
    expect(formatValueIn('fr', '4-3')).toBe('4-3')
    expect(formatValueIn('en', '$8.4 million')).toBe('$8.4 million')
  })
  it('counted nouns follow each language’s plural rules', () => {
    expect(countNounIn('cs', '1 game')).toBe('1 zápas')
    expect(countNounIn('cs', '4 games')).toBe('4 zápasy')
    expect(countNounIn('cs', '6 games')).toBe('6 zápasů')
    expect(countNounIn('ru', '21 games')).toBe('21 матч')
    expect(countNounIn('ru', '5 weeks')).toBe('5 недель')
    expect(countNounIn('fi', '6 games')).toBe('6 ottelua')
    expect(countNounIn('de', '1 game')).toBe('1 Spiel')
    expect(countNounIn('fr', '0 games')).toBe('0 match')
    expect(countNounIn('fr', 'six games')).toBeNull()
  })
  it('lists use the language’s conjunction; English keeps the caller’s join', () => {
    expect(listIn('cs', ['A', 'B', 'C'])).toMatch(/^A, B a\sC$/) // Czech keeps 'a' off a line end (NBSP)
    expect(listIn('en', ['A', 'B', 'C'])).toBe('A, B, C')
  })
})

describe('per-variant translation', () => {
  it('English is the identity and the default', () => {
    expect(getProseLanguage()).toBe('en')
    expect(localizeVariant(FO_CAPTAIN)).toBe(FO_CAPTAIN)
    expect(setProseLanguage('xx')).toBe('en')
  })
  it('an untranslated id falls back to its English text, never a key', () => {
    setProseLanguage('fr')
    const v: ContentVariant = { id: 'no.such.translation', text: 'Plain {x}' }
    expect(localizeVariant(v)).toBe(v)
    expect(renderTemplate(localizeVariant(v).text, { x: 'English' })).toBe('Plain English')
  })
  it('selection is language-blind: same seed, same ledger, same id in every language', () => {
    const pool: ContentVariant[] = [FO_CAPTAIN, FO_RESULT.win.home, FO_RESULT.loss.away]
    const pick = (lang: string): string => {
      setProseLanguage(lang)
      const ledger: ContentUse[] = []
      return selectVariant({ pool, ctx: {}, rng: new Rng(7), ledger, year: 1 })!.id
    }
    const en = pick('en')
    for (const l of ['de', 'fr', 'sv', 'fi', 'cs', 'ru']) expect(pick(l)).toBe(en)
  })
  it('every shipped translation renders with no raw slot and no English possessive', () => {
    const slots = { name: 'Leo Rautio', namePoss: "Leo Rautio's", team: 'Boston Ironsides', abbr: 'BOS', opp: 'PIT', when: 'Oct 4', us: '4', them: '3', suffix: ' (OT)' }
    for (const lang of ['de', 'fr', 'sv', 'fi', 'cs', 'ru'] as const) {
      setProseLanguage(lang)
      for (const v of [FO_CAPTAIN, FO_RESULT.win.home, FO_RESULT.otl.away]) {
        const out = say(v, slots)
        expect(`${out.headline} ${out.body}`).not.toMatch(/\{[a-zA-Z.]+\}|'s\b/)
        const tr = poolFile(lang).variants[v.id]
        if (tr) expect(tr.src).toBe(sourceHash(v.text, v.text2))
      }
    }
  })
})
