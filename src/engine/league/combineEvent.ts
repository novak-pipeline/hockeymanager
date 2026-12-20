/**
 * The scouting combine as the GM reads it on its event screen: who tested
 * where, who moved and why, and what the club's scouts know now that they did
 * not before the week. Pure: the sim's own combine rows and knowledge numbers
 * in, the screen's facts out. Nothing here is invented for show.
 */
import type { CombineRow } from './tentpoles'

/** Sit-downs the club gets at the combine. A real club's week is rationed. */
export const COMBINE_INTERVIEW_SLOTS = 5

/** Our read of a player, by how much we know (the search screen's own bands). */
export type ReadBand = 'unscouted' | 'glimpse' | 'partial' | 'strong' | 'exact'

export const READ_BAND_LABEL: Record<ReadBand, string> = {
  unscouted: 'Unscouted',
  glimpse: 'Name only',
  partial: 'Partial read',
  strong: 'Strong read',
  exact: 'Known',
}

const BAND_ORDER: ReadBand[] = ['unscouted', 'glimpse', 'partial', 'strong', 'exact']
export const bandRank = (b: ReadBand): number => BAND_ORDER.indexOf(b)

const ordinal = (n: number): string => {
  const v = n % 100
  if (v >= 11 && v <= 13) return `${n}th`
  return `${n}${n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}

/** The three tests added up: what the sim ranks the week on. */
export const testTotal = (r: Pick<CombineRow, 'sprint' | 'agility' | 'strength'>): number => r.sprint + r.agility + r.strength

/** 1-based place in the testing, ties sharing the better place. */
export function testRanks(rows: ReadonlyArray<Pick<CombineRow, 'playerId' | 'sprint' | 'agility' | 'strength'>>): Map<string, number> {
  const sorted = [...rows].sort((a, b) => testTotal(b) - testTotal(a))
  const out = new Map<string, number>()
  let place = 0
  let last = Number.NaN
  sorted.forEach((r, i) => {
    const t = testTotal(r)
    if (t !== last) { place = i + 1; last = t }
    out.set(r.playerId, place)
  })
  return out
}

/** His best test, by name, for the line that says why he moved. */
function bestTest(r: Pick<CombineRow, 'sprint' | 'agility' | 'strength'>): { name: string; score: number } {
  const all = [
    { name: 'the sprint', score: r.sprint },
    { name: 'the agility run', score: r.agility },
    { name: 'the strength tests', score: r.strength },
  ]
  return all.reduce((b, x) => (x.score > b.score ? x : b), all[0]!)
}

function worstTest(r: Pick<CombineRow, 'sprint' | 'agility' | 'strength'>): { name: string; score: number } {
  const all = [
    { name: 'the sprint', score: r.sprint },
    { name: 'the agility run', score: r.agility },
    { name: 'the strength tests', score: r.strength },
  ]
  return all.reduce((b, x) => (x.score < b.score ? x : b), all[0]!)
}

/**
 * Why a riser rose or a faller fell, from the numbers that made him one: where
 * he tested against where the public lists had him, the test that did it, and
 * the interview when it added to the story. Null for a man who did not move.
 */
export function moveReason(args: { row: CombineRow; publicRank: number; testRank: number; field: number }): string | null {
  const { row, publicRank, testRank, field } = args
  if (!row.riser && !row.faller) return null
  const place = `Tested ${ordinal(testRank)} of ${field}; the lists had him ${ordinal(publicRank)}.`
  if (row.riser) {
    const best = bestTest(row)
    const talk = row.interview === 'impressive' ? ' Clubs liked him in the room as well.' : ''
    return `${place} ${best.score} out of 10 in ${best.name}.${talk}`
  }
  const worst = worstTest(row)
  const talk = row.interview === 'concerning' ? ' His interviews left questions.' : ''
  return `${place} ${worst.score} out of 10 in ${worst.name}.${talk}`
}

/** What the week did for the club's own files, counted from the knowledge the
 *  sim really added. */
export function knowledgeGains(rows: ReadonlyArray<{ before: number; after: number; bandBefore: ReadBand; bandAfter: ReadBand }>): {
  players: number
  avgGain: number
  movedUpABand: number
  firstRealRead: number
} {
  const gained = rows.filter((r) => r.after > r.before)
  const total = gained.reduce((n, r) => n + (r.after - r.before), 0)
  return {
    players: gained.length,
    avgGain: gained.length > 0 ? Math.round((total / gained.length) * 10) / 10 : 0,
    movedUpABand: rows.filter((r) => bandRank(r.bandAfter) > bandRank(r.bandBefore)).length,
    firstRealRead: rows.filter((r) => bandRank(r.bandBefore) < bandRank('partial') && bandRank(r.bandAfter) >= bandRank('partial')).length,
  }
}
