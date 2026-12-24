/**
 * Season bio write-up — the narrative paragraph at the top of a scouting report
 * that recaps what a player actually DID this season (production, how it stacks
 * up against expectations and the rest of his league, junior tournaments). Reads
 * present-tense in-season and past-tense at the final / offseason report, the way
 * real draft-guide write-ups read after the year is in the books.
 *
 * Pure: deterministic from the supplied stat line and the installed season length. No RNG, no Player access.
 */
import { seasonLength } from '@engine/league/seasonLength'
import { theClub } from '@engine/story/prose'

export interface SeasonBioArgs {
  firstName: string
  position: string
  age: number
  teamName: string
  /** League display name or abbreviation, e.g. "J20 Nationell" / "SHL". */
  league: string
  gamesPlayed: number
  goals: number
  assists: number
  /** Expected points for his ability/role over a full season, if known. */
  expectedPoints?: number
  /** 1-based rank in points among his league's skaters (1 = leads the league). */
  leagueScoringRank?: number
  /** Senior international appearances (proxy for "represented his country"). */
  intlApps?: number
  nation?: string
  /** This draft year's junior tournaments he played (World Juniors, U18
   *  Worlds, Summer U18 Cup), oldest first — the scouts' tournament evidence. */
  tournaments?: Array<{ label: string; nation: string; gp: number; g: number; a: number; sv?: number; sa?: number }>
  /** True once the season is in the books (final ranking / offseason). */
  final: boolean
}

/** "At the 2026 U18 Worlds he had 4 goals and 9 points in 7 games for Sweden." */
function tournamentSentence(t: NonNullable<SeasonBioArgs['tournaments']>[number], isG: boolean, i: number): string {
  const games = `${t.gp} game${t.gp === 1 ? '' : 's'}`
  if (isG) {
    if (!t.sa) return `He dressed for ${t.nation} at the ${t.label} (${games}).`
    const sv = ((t.sv ?? 0) / t.sa).toFixed(3).replace(/^0/, '')
    return i % 2 === 0
      ? `At the ${t.label} he stopped ${sv} of the shots he faced in ${games} for ${t.nation}.`
      : `He posted a ${sv} save percentage in ${games} for ${t.nation} at the ${t.label}.`
  }
  const pts = t.g + t.a
  const line = pts === 0
    ? `was held off the scoresheet in ${games}`
    : `had ${t.g} goal${t.g === 1 ? '' : 's'} and ${pts} point${pts === 1 ? '' : 's'} in ${games}`
  return i % 2 === 0
    ? `At the ${t.label} he ${line} for ${t.nation}.`
    : `For ${t.nation} at the ${t.label}, he ${line}.`
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]!)
}

/**
 * Builds the bio paragraph. Returns null when there's nothing to say yet
 * (no games played).
 */
export function buildSeasonBio(a: SeasonBioArgs): string | null {
  if (a.gamesPlayed <= 0) return null
  const isG = a.position === 'G'
  const points = a.goals + a.assists
  const past = a.final
  const sentences: string[] = []

  if (isG) {
    // Goalies: we don't thread W/L/SV% here — keep it about workload + role.
    const verb = past ? 'appeared in' : 'has appeared in'
    sentences.push(`${a.firstName} ${verb} ${a.gamesPlayed} game${a.gamesPlayed === 1 ? '' : 's'} for ${theClub(a.teamName)} in the ${a.league}${past ? ' this season' : ''}.`)
  } else {
    const verb = past ? 'put up' : 'has put up'
    let line = `${a.firstName} ${verb} ${points === 0 ? 'no points' : `${points} point${points === 1 ? '' : 's'} (${a.goals}G, ${a.assists}A)`} in ${a.gamesPlayed} game${a.gamesPlayed === 1 ? '' : 's'} for ${theClub(a.teamName)} in the ${a.league}`
    // League standing, when he's near the top.
    if (a.leagueScoringRank !== undefined && a.leagueScoringRank <= 10 && points >= 10) {
      line += a.leagueScoringRank === 1
        ? `, leading the league in scoring`
        : `, the ${ordinal(a.leagueScoringRank)}-most points in the league`
    }
    line += '.'
    sentences.push(line)

    // Production vs expectation — only meaningful with enough of a sample.
    if (a.expectedPoints !== undefined && a.gamesPlayed >= 10) {
      // Compare paces, not a part-season total with a full-season number: the expectation is the per-game rate
      // over the NHL season's length (seasonFormOf), so the same length turns his rate back into a season.
      const ratio = ((points / a.gamesPlayed) * seasonLength()) / Math.max(1, a.expectedPoints)
      if (ratio >= 1.25) sentences.push(past ? 'That is a lot more than anybody expected from him.' : "That's a lot more than we expected.")
      else if (ratio <= 0.7) sentences.push(past ? 'The club expected more points from him.' : "We expected more points by now.")
    }
  }

  // The junior tournaments themselves, when we have the lines; else the flag.
  const ts = (a.tournaments ?? []).filter((t) => t.gp > 0).slice(-2)
  if (ts.length > 0) {
    ts.forEach((t, i) => sentences.push(tournamentSentence(t, isG, i)))
  } else if ((a.intlApps ?? 0) > 0 && a.age <= 20 && a.nation) {
    sentences.push(past
      ? `He also represented ${a.nation} on the international stage.`
      : `He has also featured for ${a.nation} internationally.`)
  }

  return sentences.join(' ')
}
