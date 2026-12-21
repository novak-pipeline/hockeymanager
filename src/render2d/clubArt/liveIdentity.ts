/**
 * The identity a club is drawn from today. A save carries its clubs' identities as they were when the career started;
 * when the club is still one of the default league's (same crest, or a farm club of the same name) it is drawn from the
 * current data, so an older career gets today's sweaters and farm crests too. Renamed and mod clubs keep their own.
 */
import type { ClubIdentity } from '@domain/clubIdentity'
import { FRANCHISES } from '@data/clubs'

const crestKey = (i: ClubIdentity): string => `${i.crest.shape}|${i.crest.motif}`
const BY_CREST = new Map<string, ClubIdentity>()
const FARM_BY_NAME = new Map<string, ClubIdentity>()
for (const f of FRANCHISES) {
  if (f.identity) BY_CREST.set(crestKey(f.identity), f.identity)
  const farm = f.affiliate
  if (farm?.identity) {
    BY_CREST.set(crestKey(farm.identity), farm.identity)
    FARM_BY_NAME.set(`${farm.city} ${farm.nickname}`, farm.identity)
  }
}

export function liveIdentity(identity: ClubIdentity | undefined, teamName: string): ClubIdentity | undefined {
  return identity ? BY_CREST.get(crestKey(identity)) ?? identity : FARM_BY_NAME.get(teamName)
}
