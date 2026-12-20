/**
 * Rating help: what each player attribute does in the sim and what moves it, for the tooltips on every rating
 * (HelpTip in components/HelpTip.tsx). Written from the code, not from hockey lore:
 *  - what it does: src/engine/ratings/composites.ts (the composites the quick sim reads) and src/engine/agent/* (the
 *    engine that plays your own games, which reads several attributes directly);
 *  - what moves it: src/engine/league/offseason.ts (growth to the ceiling until the peak age, decline after),
 *    src/engine/league/inSeasonDevelopment.ts (the same growth in fortnightly passes) and the practice focus bias in
 *    src/engine/league/practice.ts (FOCUS_BIAS).
 * Keep the focus table and the decline groups in step with those files.
 */
import { t, type MessageKey } from '../i18n'

/** Which practice focuses lift an attribute (practice.ts FOCUS_BIAS; 'balanced' gives a small nudge). */
export const FOCUS_OF: Record<string, ReadonlyArray<'offense' | 'defense' | 'skating' | 'physical' | 'goaltending' | 'balanced'>> = {
  wristShot: ['offense', 'balanced'],
  slapShot: ['offense', 'balanced'],
  deflections: ['offense'],
  passing: ['offense', 'balanced'],
  stickhandling: ['offense', 'balanced'],
  offensiveIQ: ['offense'],
  vision: ['offense'],
  faceoffs: ['offense'],
  checking: ['defense', 'physical', 'balanced'],
  shotBlocking: ['defense', 'balanced'],
  stickChecking: ['defense'],
  takeaway: ['defense'],
  defensiveIQ: ['defense', 'balanced'],
  positioning: ['defense'],
  anticipation: ['defense'],
  speed: ['skating', 'balanced'],
  acceleration: ['skating', 'balanced'],
  agility: ['skating', 'balanced'],
  balance: ['skating', 'physical'],
  stamina: ['skating', 'physical'],
  strength: ['physical'],
  workRate: ['physical'],
  reflexes: ['goaltending'],
  positioningG: ['goaltending'],
  reboundControl: ['goaltending'],
  glove: ['goaltending'],
  blocker: ['goaltending'],
  recovery: ['goaltending'],
  puckHandlingG: ['goaltending'],
}

type Source = 'technical' | 'physical' | 'mental' | 'defensive' | 'goalie'

const SOURCE_OF: Record<string, Source> = {}
for (const k of ['wristShot', 'slapShot', 'stickhandling', 'passing', 'deflections', 'faceoffs']) SOURCE_OF[k] = 'technical'
for (const k of ['speed', 'acceleration', 'strength', 'balance', 'stamina', 'agility', 'height']) SOURCE_OF[k] = 'physical'
for (const k of ['offensiveIQ', 'defensiveIQ', 'positioning', 'vision', 'aggression', 'composure', 'workRate', 'discipline', 'anticipation']) SOURCE_OF[k] = 'mental'
for (const k of ['checking', 'shotBlocking', 'stickChecking', 'takeaway']) SOURCE_OF[k] = 'defensive'
for (const k of ['reflexes', 'positioningG', 'reboundControl', 'glove', 'blocker', 'recovery', 'puckHandlingG']) SOURCE_OF[k] = 'goalie'

/** offseason.ts applyDecline: these four drop fastest (FAST_DECLINE). */
export const FAST = new Set(['speed', 'acceleration', 'agility', 'stamina'])

/** The profile's attribute key for a (group, label) pair as the profile view prints them (profileAttributes.ts). */
const KEY_BY_LABEL: Record<string, string> = {
  'Technical/Wrist shot': 'wristShot', 'Technical/Slap shot': 'slapShot', 'Technical/Stickhandling': 'stickhandling',
  'Technical/Passing': 'passing', 'Technical/Deflections': 'deflections', 'Technical/Faceoffs': 'faceoffs',
  'Physical/Speed': 'speed', 'Physical/Acceleration': 'acceleration', 'Physical/Strength': 'strength',
  'Physical/Balance': 'balance', 'Physical/Stamina': 'stamina', 'Physical/Agility': 'agility', 'Physical/Height': 'height',
  'Mental/Offensive IQ': 'offensiveIQ', 'Mental/Defensive IQ': 'defensiveIQ', 'Mental/Positioning': 'positioning',
  'Mental/Vision': 'vision', 'Mental/Aggression': 'aggression', 'Mental/Composure': 'composure',
  'Mental/Work rate': 'workRate', 'Mental/Discipline': 'discipline', 'Mental/Anticipation': 'anticipation',
  'Defensive/Checking': 'checking', 'Defensive/Shot blocking': 'shotBlocking', 'Defensive/Stick checking': 'stickChecking',
  'Defensive/Takeaways': 'takeaway',
  'Goaltending/Reflexes': 'reflexes', 'Goaltending/Positioning': 'positioningG', 'Goaltending/Rebound control': 'reboundControl',
  'Goaltending/Glove': 'glove', 'Goaltending/Blocker': 'blocker', 'Goaltending/Recovery': 'recovery',
  'Goaltending/Puck handling': 'puckHandlingG',
}

export function attributeKeyOf(group: string, label: string): string | null {
  return KEY_BY_LABEL[`${group}/${label}`] ?? null
}

/** Every attribute key the help covers (the tests check each has text in every language). */
export const HELP_ATTRIBUTE_KEYS: readonly string[] = Object.values(KEY_BY_LABEL)
/** The radar's six axes (engine/ratings/radar.ts RADAR_AXES). */
export const HELP_RADAR_KEYS = ['hockeyIQ', 'skating', 'shot', 'offensiveZone', 'defensiveZone', 'physicality'] as const

export interface RatingHelp {
  title: string
  what: string
  moves: string[]
}

/**
 * Tooltip text for one attribute. `goalie` shifts the ages: a goalie peaks at 28 rather than 26 and declines as if
 * three years younger (offseason.ts GOALIE_PEAK / the goalie age shift).
 */
export function attributeHelp(key: string, label: string, goalie = false): RatingHelp | null {
  const src = SOURCE_OF[key]
  if (!src) return null
  const what = t(`help.attr.${key}` as MessageKey)
  if (key === 'height') return { title: label, what, moves: [t('help.moves.height')] }
  const moves: string[] = [t('help.moves.grow', { peak: goalie ? 28 : 26 })]
  const focus = FOCUS_OF[key]
  moves.push(focus && focus.length
    ? t('help.moves.focus', { list: focus.map((f) => t(`help.focus.${f}` as MessageKey)).join(', ') })
    : t('help.moves.noFocus'))
  const shift = goalie ? 3 : 0
  if (src === 'physical') {
    if (key === 'speed' || key === 'acceleration') moves.push(t('help.moves.declineEarly', { early: 28 + shift, age: 30 + shift }))
    else if (FAST.has(key)) moves.push(t('help.moves.declineFast', { age: 30 + shift }))
    else moves.push(t('help.moves.declineSlow', { age: 30 + shift }))
  } else if (src === 'mental') {
    moves.push(t('help.moves.declineMental', { age: 35 + shift }))
  } else {
    moves.push(t('help.moves.declineSkill', { age: 32 + shift }))
  }
  return { title: label, what, moves }
}

export function radarHelp(key: string, label: string): RatingHelp | null {
  if (!(HELP_RADAR_KEYS as readonly string[]).includes(key)) return null
  return { title: label, what: t(`help.radar.${key}` as MessageKey), moves: [] }
}
