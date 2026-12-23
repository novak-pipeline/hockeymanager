/**
 * How a generated player's five 1–20 traits are rolled.
 *
 * They used to be flat 1–20 rolls, so 30% of all men had a temperament of 6 or
 * less (the "Volatile" line) and one club measured 61%. People bunch in the
 * middle: each trait is now a bell around an ordinary value with real tails, and
 * temperament sits a little toward calm, because a short fuse (LOW temperament)
 * is the exception in a pro room. The imported real players read the same way:
 * about 3% of them are at 6 or below.
 *
 * Exactly ONE draw per trait, as before, so nothing else in a seeded league
 * moves. Players already in a save keep the traits they have.
 */
import type { Personality } from '@domain'
import type { Rng } from '@engine/shared/rng'

type Trait = keyof Personality

/** Centre and spread of each trait's bell, before it is cut off at 1 and 20
 *  (which leaves a real spread of about 4.7, and 3.8 for temperament). */
const BELL: Record<Trait, { mean: number; sd: number }> = {
  ambition: { mean: 10.5, sd: 6 },
  professionalism: { mean: 10.5, sd: 6 },
  loyalty: { mean: 10.5, sd: 6 },
  temperament: { mean: 12, sd: 4 },
  determination: { mean: 10.5, sd: 6 },
}

/** Cumulative share of each value 1–20 under a bell cut off at the ends. */
function cumulative({ mean, sd }: { mean: number; sd: number }): number[] {
  const w = Array.from({ length: 20 }, (_, i) => Math.exp(-(((i + 1 - mean) / sd) ** 2) / 2))
  const total = w.reduce((a, b) => a + b, 0)
  let run = 0
  return w.map((x) => (run += x / total))
}

const CDF: Record<Trait, number[]> = {
  ambition: cumulative(BELL.ambition),
  professionalism: cumulative(BELL.professionalism),
  loyalty: cumulative(BELL.loyalty),
  temperament: cumulative(BELL.temperament),
  determination: cumulative(BELL.determination),
}

function rollTrait(rng: Rng, trait: Trait): number {
  const u = rng.next()
  const i = CDF[trait].findIndex((c) => u < c)
  return i < 0 ? 20 : i + 1
}

/** One man's five traits, one draw each, in the order they were always drawn. */
export function rollPersonality(rng: Rng): Personality {
  return {
    ambition: rollTrait(rng, 'ambition'),
    professionalism: rollTrait(rng, 'professionalism'),
    loyalty: rollTrait(rng, 'loyalty'),
    temperament: rollTrait(rng, 'temperament'),
    determination: rollTrait(rng, 'determination'),
  }
}
