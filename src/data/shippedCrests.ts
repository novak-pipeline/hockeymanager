/**
 * The game's own crests and sweater sets, by key: a club's tag ("BOS"), or the tag and "-farm" for its farm club.
 * A database names one (`ModTeam.crest`) instead of carrying the drawing, so a file can never hand the renderers a
 * crest they do not know.
 */
import type { ClubIdentity } from '@domain/clubIdentity'
import { FRANCHISES } from './clubs'

interface Shipped { name: string; identity: ClubIdentity }

const BY_KEY = new Map<string, Shipped>()
for (const f of FRANCHISES) {
  if (f.identity) BY_KEY.set(f.abbreviation, { name: `${f.city} ${f.nickname}`, identity: f.identity })
  if (f.affiliate?.identity) BY_KEY.set(`${f.abbreviation}-farm`, { name: `${f.affiliate.city} ${f.affiliate.nickname}`, identity: f.affiliate.identity })
}

/** Keys of the 32 big clubs' crests, in list order. */
export const CREST_KEYS: readonly string[] = [...BY_KEY.keys()].filter((k) => !k.endsWith('-farm'))

/** The key of the shipped crest a club wears, if it wears one. */
export function crestKeyOf(identity: ClubIdentity | undefined): string | undefined {
  if (!identity) return undefined
  for (const [key, s] of BY_KEY) if (s.identity.crest.shape === identity.crest.shape && s.identity.crest.motif === identity.crest.motif) return key
  return undefined
}

/** The crest and sweaters for a key, or undefined. A club under another name does not inherit the first owner's story
 *  or the name lettered on his crest. */
export function shippedCrest(key: string, clubName: string): ClubIdentity | undefined {
  const s = BY_KEY.get(key)
  if (!s) return undefined
  const identity = structuredClone(s.identity)
  if (clubName !== s.name) {
    identity.note = ''
    delete identity.crest.name
  }
  return identity
}
