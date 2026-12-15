/**
 * The words on a man hurt in a watched game (the engine's `injury` event): the broadcast's lower-third, the text
 * feed, and the sentence the next day's inbox adds about how it happened. Only what was seen: what hit him, who, and
 * whether he got off on his own. Never how bad it is (the diagnosis is the career's, after the game).
 */
import type { InjuryCause, InjuryEvent } from '@domain'

/** Facts for a line: surnames, already resolved. */
export interface InjuryFacts { cause: InjuryCause; name: string; by: string | null; serious: boolean; period: number }

export function injuryFacts(ev: InjuryEvent, surname: (id: string) => string): InjuryFacts {
  return { cause: ev.cause, name: surname(ev.player as string), by: ev.byPlayer ? surname(ev.byPlayer as string) : null, serious: ev.severity === 'serious', period: ev.period }
}

const pick = <T>(a: readonly T[], seed: number): T => a[Math.abs(seed) % a.length]!

/** What happened, as a label. */
const CARD: Record<InjuryCause, (by: string | null) => string[]> = {
  hit: (by) => (by ? [`Hit by ${by}`, `Down after a hit from ${by}`] : ['Down after a hit']),
  boards: (by) => (by ? [`Into the boards with ${by}`, `Hit along the boards by ${by}`] : ['Hit along the boards']),
  block: () => ['Blocked a shot', 'Hurt blocking a shot'],
  tangle: (by) => (by ? [`Tangled up with ${by}`, `Went down battling ${by}`] : ['Went down in a battle for the puck']),
  nonContact: () => ['Pulled up skating', 'Went down away from the puck'],
  fight: (by) => (by ? [`Hurt in the fight with ${by}`] : ['Hurt in the fight']),
}

/** The lower-third as he leaves: what happened, and how he got off. */
export function injuryCardLine(f: InjuryFacts, seed: number): string {
  return `${pick(CARD[f.cause](f.by), seed)}. ${f.serious ? 'Helped off' : 'Off on his own'}`
}

/** The text feed, when he goes down. */
export function injuryFeedLine(f: InjuryFacts, seed: number): string {
  const n = f.name
  const by = f.by
  const pool: Record<InjuryCause, string[]> = {
    hit: by ? [`${n} is down after the hit from ${by}.`, `${by} catches ${n}, and ${n} stays down.`] : [`${n} is down.`],
    boards: by ? [`${n} goes into the boards with ${by} and stays down.`, `${n} is slow along the boards after the hit from ${by}. He's down.`] : [`${n} is down along the boards.`],
    block: [`${n} blocks it, and he's down.`, `${n} got in front of that one. He's hurting.`],
    tangle: by ? [`${n} gets tangled up with ${by} and stays down.`, `${n} and ${by} go at it for the puck, and ${n} is down.`] : [`${n} is down.`],
    nonContact: [`${n} pulls up and goes down.`, `${n} goes down on his own.`],
    fight: by ? [`${n} is hurt after the fight with ${by}.`] : [`${n} is hurt after the fight.`],
  }
  return pick(pool[f.cause], seed)
}

const PERIODS = ['', 'the first period', 'the second period', 'the third period']

/** How it happened, for the inbox: one sentence, full names. */
export function injuryHowLine(f: InjuryFacts, seed: number): string {
  const when = PERIODS[f.period] ?? 'overtime'
  const by = f.by
  const pool: Record<InjuryCause, string[]> = {
    hit: by ? [`It happened on a hit from ${by} in ${when}.`, `He went down after a hit from ${by} in ${when}.`] : [`It happened on a hit in ${when}.`],
    boards: by ? [`${by} finished him into the boards in ${when}.`, `It happened along the boards in ${when}, on a hit from ${by}.`] : [`It happened along the boards in ${when}.`],
    block: [`He was hurt blocking a shot in ${when}.`, `It happened on a blocked shot in ${when}.`],
    tangle: by ? [`He went down in a battle for the puck with ${by} in ${when}.`, `It happened in ${when}, when he got tangled up with ${by}.`] : [`He went down in a battle for the puck in ${when}.`],
    nonContact: [`There was no contact. He pulled up skating in ${when}.`, `He went down on his own in ${when}.`],
    fight: by ? [`He was hurt in his fight with ${by} in ${when}.`] : [`He was hurt in his fight in ${when}.`],
  }
  return pick(pool[f.cause], seed)
}
