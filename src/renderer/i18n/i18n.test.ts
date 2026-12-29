/**
 * i18n contract: every English key exists in every language file with the same {slots}, plural sets cover the language's CLDR categories, and lookups never show a raw key.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { en } from './en'
import {
  LANGUAGES, interpolate, languageTable, localeOf, setLanguage, slotsOf, t, tIn, tMaybe,
  type Lang, type Message, type MessageKey,
} from './index'
import { localizeContinueLabel } from './continueLabel'
import { col } from './columns'

const enKeys = Object.keys(en) as MessageKey[]
const others = LANGUAGES.filter((l) => l.id !== 'en')

afterEach(() => setLanguage('en'))

describe('language files', () => {
  for (const lang of others) {
    const table = languageTable(lang.id) as Record<string, Message | undefined>

    it(`${lang.id}: carries every English key, non-empty`, () => {
      const missing = enKeys.filter((k) => table[k] === undefined || table[k] === '')
      // German is typed `Messages` and must be complete. The slice-2 languages are
      // `PartialMessages` so a key added to en/de on another branch merges cleanly
      // (it falls back to English, never raw) — but they may trail by a few keys only.
      if (lang.id === 'de') expect(missing).toEqual([])
      else expect(missing.length, `${lang.id} missing: ${missing.join(', ')}`).toBeLessThanOrEqual(Math.ceil(enKeys.length * 0.03))
    })

    it(`${lang.id}: has no keys English lacks`, () => {
      const extra = Object.keys(table).filter((k) => !(k in en))
      expect(extra).toEqual([])
    })

    it(`${lang.id}: every message uses exactly the English {slots}`, () => {
      const bad = enKeys
        .filter((k) => table[k] !== undefined)
        .filter((k) => slotsOf(en[k] as Message).join(',') !== slotsOf(table[k]).join(','))
        .map((k) => `${k}: en{${slotsOf(en[k] as Message)}} ${lang.id}{${slotsOf(table[k])}}`)
      expect(bad).toEqual([])
    })

    it(`${lang.id}: plural sets cover every category the language uses`, () => {
      const pr = new Intl.PluralRules(localeOf(lang.id))
      const cats = pr.resolvedOptions().pluralCategories
      const bad: string[] = []
      for (const k of enKeys) {
        const msg = table[k]
        if (typeof en[k] === 'object' && typeof msg !== 'object') bad.push(`${k}: English is plural, ${lang.id} is not`)
        if (msg && typeof msg === 'object') {
          for (const c of cats) if (c !== 'other' && msg[c] === undefined && c !== 'zero') bad.push(`${k}: no '${c}'`)
        }
      }
      expect(bad).toEqual([])
    })
  }
})

describe('t()', () => {
  it('interpolates slots and leaves no braces for missing vars', () => {
    expect(interpolate('Take the {club} job', { club: 'Oshawa' })).toBe('Take the Oshawa job')
    expect(interpolate('Engine {version}', {})).toBe('Engine ')
  })

  it('picks plural forms per language', () => {
    expect(tIn('en', 'title.saveCount', { count: 1 })).toBe('1 save')
    expect(tIn('en', 'title.saveCount', { count: 3 })).toBe('3 saves')
    expect(tIn('de', 'title.saveCount', { count: 1 })).toBe('1 Spielstand')
    expect(tIn('de', 'title.saveCount', { count: 4 })).toBe('4 Spielstände')
  })

  it('follows the active language and switches live', () => {
    expect(t('nav.roster')).toBe('Roster')
    setLanguage('de')
    expect(t('nav.roster')).toBe('Kader')
    expect(t('phase.regularSeason')).toBe('Hauptrunde')
  })

  it('never shows a raw key', () => {
    expect(tIn('de', 'nav.doesNotExist')).toBe('Does not exist')
    expect(tMaybe('nope.missing', 'Fallback {n}', { n: 2 })).toBe('Fallback 2')
  })

  it('falls back to English for a key a language lacks', () => {
    // Simulate a half-done language: the de table is complete, so probe via tIn on an unknown lang table.
    expect(tIn('xx' as Lang, 'nav.inbox')).toBe('Inbox')
  })
})

describe('chrome helpers', () => {
  it('maps every Continue label shape the engine emits', () => {
    setLanguage('de')
    const cases: Array<[string, string]> = [
      ['Continue', 'Weiter'],
      ['Continue to Oct 14', 'Weiter zum 14. Okt.'],
      ['Continue — camp day 3', 'Weiter — Camp-Tag 3'],
      ['Continue — free agency day 2', 'Weiter — FA-Tag 2'],
      ['Continue — re-signing window, day 1', 'Weiter — Vertragstag 1'],
      ['Continue — re-signing window, last day', 'Weiter — letzter Vertragstag'],
      ['Continue — July 1, market day', 'Weiter — 1. Juli, Markttag'],
      ['Go to the entry draft', 'Zum Entry Draft'],
      ['Name your captain to start the season', 'Erst Kapitän ernennen'],
    ]
    for (const [src, want] of cases) expect(localizeContinueLabel(src)).toBe(want)
    expect(localizeContinueLabel('Something new')).toBe('Something new')
    expect(localizeContinueLabel('Continue to 1:30 PM')).toBe('Weiter bis 13:30')
    expect(localizeContinueLabel('Continue — rights lapse on 2 unsigned prospects')).toBe('Weiter — 2 Rechte verfallen')
    expect(localizeContinueLabel('Go to the entry draft', 'draft')).toBe('Erst den Draft beenden')
    setLanguage('en')
    expect(localizeContinueLabel('Continue to Oct 14')).toBe('Continue to Oct 14')
    // the way to the draft everywhere but in the draft room itself
    expect(localizeContinueLabel('Go to the entry draft', 'offseason')).toBe('Go to the entry draft')
    expect(localizeContinueLabel('Go to the entry draft', 'draft')).toBe('Finish the draft to continue')
  })

  it('translates shared column heads and passes unknown ones through', () => {
    setLanguage('de')
    expect(col('GP')).toBe('Sp')
    expect(col('PIM')).toBe('SM')
    expect(col('OTL')).toBe('NnV')
    expect(col('Some one-off')).toBe('Some one-off')
  })

  it('every engine Continue string in career.ts has a rule', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('src/engine/career/career.ts', 'utf8')
    const start = src.indexOf('const continueLabel = (() => {')
    const block = src.slice(start, src.indexOf('})()', start))
    const literals = [...block.matchAll(/'((?:Continue|Go to|Take a|Name your)[^']*)'/g)].map((m) => m[1]!)
    expect(literals.length).toBeGreaterThan(10)
    setLanguage('de')
    const unmapped = literals.filter((l) => localizeContinueLabel(l) === l)
    expect(unmapped).toEqual([])
  })
})

describe('System Fit and the development outlook', () => {
  it('prints words, never a rating', () => {
    expect(en['sysfit.title']).toBe('System Fit')
    for (const [k, v] of Object.entries(en)) if (k.startsWith('sysfit.') || k.startsWith('outlook.')) expect(String(v)).not.toMatch(/\d|%/)
  })
})
