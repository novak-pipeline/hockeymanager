/**
 * Rating help stays true to the sim: the practice focuses named in a tooltip are the ones that lift that attribute
 * in practice.ts, the fast-decline set matches offseason.ts, every attribute the profile shows has its text in every
 * language, and the encyclopedia has an article for every topic.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { FOCUS_BIAS } from '@engine/league/practice'
import { FAST_DECLINE } from '@engine/league/offseason'
import { PROFILE_ATTRIBUTE_GROUPS } from '@engine/career/profileAttributes'
import { LANGUAGES, setLanguage, t, type MessageKey } from '../i18n'
import { FAST, FOCUS_OF, HELP_ATTRIBUTE_KEYS, HELP_RADAR_KEYS, attributeHelp, attributeKeyOf, radarHelp } from './ratingHelp'
import { ENCYCLOPEDIA_TOPICS } from './encyclopedia'
import { RADAR_AXES } from '@engine/ratings/radar'

afterEach(() => setLanguage('en'))

describe('rating help', () => {
  it('names exactly the practice focuses that lift each attribute', () => {
    for (const key of HELP_ATTRIBUTE_KEYS) {
      const lifting = Object.entries(FOCUS_BIAS).filter(([, bias]) => (bias as Record<string, number>)[key]! > 0).map(([f]) => f).sort()
      expect([...(FOCUS_OF[key] ?? [])].sort(), key).toEqual(lifting)
    }
  })

  it('declines the same attributes fastest as the development engine', () => {
    expect([...FAST].sort()).toEqual([...FAST_DECLINE].sort())
  })

  it('covers every attribute the profile shows, and every radar axis', () => {
    for (const g of PROFILE_ATTRIBUTE_GROUPS) {
      for (const [key, label] of g.attributes) {
        expect(attributeKeyOf(g.name, label), `${g.name}/${label}`).toBe(key)
        expect(attributeHelp(key, label)?.what.length ?? 0).toBeGreaterThan(20)
      }
    }
    expect([...HELP_RADAR_KEYS].sort()).toEqual([...RADAR_AXES].sort())
    for (const k of HELP_RADAR_KEYS) expect(radarHelp(k, k)?.what.length ?? 0).toBeGreaterThan(20)
  })

  it('reads in every language, with no raw keys or empty slots', () => {
    for (const lang of LANGUAGES) {
      setLanguage(lang.id)
      for (const key of HELP_ATTRIBUTE_KEYS) {
        for (const goalie of [false, true]) {
          const h = attributeHelp(key, key, goalie)!
          for (const line of [h.what, ...h.moves]) {
            expect(line, `${lang.id} ${key}`).not.toMatch(/help\.|\{|\}|undefined/)
          }
        }
      }
      for (const topic of ENCYCLOPEDIA_TOPICS) {
        for (const part of ['title', 'lede', 'body']) {
          const text = t(`ency.${topic}.${part}` as MessageKey)
          expect(text, `${lang.id} ${topic}.${part}`).not.toMatch(/^ency\./)
          expect(text.length).toBeGreaterThan(part === 'body' ? 200 : 5)
        }
      }
    }
  })

  it('shifts the ages for a goalie: peak 28, skills hold until 35', () => {
    expect(attributeHelp('reflexes', 'Reflexes', true)!.moves.join(' ')).toMatch(/28.*35/)
    expect(attributeHelp('wristShot', 'Wrist shot', false)!.moves.join(' ')).toMatch(/26.*32/)
    expect(attributeHelp('height', 'Height')!.moves).toEqual([t('help.moves.height')])
  })
})
