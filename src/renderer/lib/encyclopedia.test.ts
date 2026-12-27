/** The encyclopedia opens an article with the career's own rules, and only with the ones that change it. */
import { expect, it } from 'vitest'
import { CAREER_RULE_CHOICES, CAREER_RULE_KEYS, type CareerRules } from '@data/careerRules'
import { ENCYCLOPEDIA_TOPICS, rulesFor } from './encyclopedia'

const all = Object.fromEntries(CAREER_RULE_KEYS.map((k) => [k, CAREER_RULE_CHOICES[k][0]])) as CareerRules

it('every rule a career can change is told in exactly one article', () => {
  expect(ENCYCLOPEDIA_TOPICS.flatMap((id) => Object.keys(rulesFor(id, all))).sort()).toEqual([...CAREER_RULE_KEYS].sort())
})
it('a career on the real rules, or with other rules changed, reads the article as written', () => {
  expect(rulesFor('waivers', null)).toEqual({})
  expect(rulesFor('waivers', { draftRounds: 4 })).toEqual({})
  expect(rulesFor('draft', { draftRounds: 4, waivers: 'off' })).toEqual({ draftRounds: 4 })
})
