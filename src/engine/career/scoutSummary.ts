/**
 * Living scouting report — a synthesized, multi-paragraph write-up of a player
 * that REPLACES the thin one-liner prose. It is always present on the profile and
 * evolves as the collective read sharpens:
 *
 *  - At low knowledge it's short and hedged ("early viewings suggest…").
 *  - As your scouts log more looks (knowledge ↑) it deepens — production context,
 *    standout strengths, then candid weaknesses, then a confident projection.
 *  - Its content shifts with the live inputs: production (updates as games sim),
 *    the fog-aware ceiling read, and the scouts' confidence/consensus.
 *
 * A `preDraft` edition reframes the same synthesis as a formal end-of-season
 * pre-draft report (past-tense season recap + a definitive verdict + projected
 * round) for draft-eligible prospects.
 *
 * Pure + deterministic (hash of playerId + seed). No Rng / Date.
 */

import { plural, withArticle } from '@engine/story/prose'
import type { Player } from '@domain'
import type { DraftEligibility } from '@engine/league/draftRankings'
import { classifyArchetype, ARCHETYPE_META } from '@engine/league/archetypes'
import { reportCardScores, traitClauses } from '@engine/career/scoutReport'
import { roleInWords } from '@engine/story/inboxBeats'

/* ────────────────────────── deterministic pick ────────────────────────── */

function hash01(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0 }
  return (h % 10000) / 10000
}
function pick<T>(arr: T[], key: string): T {
  return arr[Math.max(0, Math.min(arr.length - 1, Math.floor(hash01(key) * arr.length)))]!
}

/* ────────────────────────── inputs / output ────────────────────────── */

export interface ScoutSummaryArgs {
  player: Player
  /** 0–100 collective scouting knowledge — gates depth + confidence. */
  knowledge: number
  /** Current-season production in the league he actually plays in. */
  gamesPlayed: number
  goals: number
  assists: number
  leagueName: string
  /** Scoring rank within his league (1 = top), if known. */
  leagueScoringRank?: number
  /** Our scouts' projected ceiling role, e.g. "Top-six F" (fog-aware). */
  ceilingRole?: string
  /** Boom/bust risk band from scout disagreement. */
  riskBand?: 'Low' | 'Medium' | 'High'
  /** Closest established comparable(s). */
  compNames?: string[]
  /** Draft framing. */
  eligibility?: DraftEligibility | null
  draftLabel?: string
  draftYear?: number
  /** Format as the formal end-of-season pre-draft edition. */
  preDraft?: boolean
}

export interface ScoutSummary {
  paragraphs: string[]
  /** A one-line confidence note shown under the heading. */
  confidence: 'low' | 'medium' | 'high'
}

/* ────────────────────────── builder ────────────────────────── */

export function buildScoutSummary(a: ScoutSummaryArgs): ScoutSummary {
  const p = a.player
  const pid = p.id as string
  const first = p.name.split(' ')[0] ?? p.name
  const k = Math.max(0, Math.min(100, a.knowledge))
  const confidence: ScoutSummary['confidence'] = k >= 70 ? 'high' : k >= 40 ? 'medium' : 'low'
  const isGoalie = p.position === 'G'
  const ppg = a.gamesPlayed > 0 ? (a.goals + a.assists) / a.gamesPlayed : 0

  // Very little to go on yet → a single hedged paragraph.
  if (k < 25) {
    return {
      confidence,
      paragraphs: [
        `Our scouts have barely seen ${p.name}. ${pick(
          [
            "It's too early to say what he is.",
            'We need to see him play a few more times before anybody puts a grade on him.',
            "Don't put much weight on this until somebody has watched him properly.",
          ],
          pid + ':sparse',
        )}`,
      ],
    }
  }

  const areas = [...reportCardScores(p)].sort((x, y) => y.score - x.score)
  const strengths = areas.filter((ar) => ar.score >= 60).slice(0, 2)
  const weaknesses = [...areas].reverse().filter((ar) => ar.score <= 46).slice(0, 2)
  const arch = classifyArchetype(p)
  const archLabel = withArticle(ARCHETYPE_META[arch.archetype].label.toLowerCase())
  const trait = traitClauses(arch.descriptors, archLabel)[0]

  const paras: string[] = []

  /* 1 — production / context */
  if (a.gamesPlayed > 0 && !isGoalie) {
    const pts = a.goals + a.assists
    const paceWord = ppg >= 1.1 ? 'better than a point a game' : ppg >= 0.9 ? 'about a point a game' : ppg >= 0.62 ? 'about two points every three games' : ppg >= 0.4 ? 'about a point every other game' : 'not a lot of scoring'
    // A rank means nothing while a league has hardly scored ("1 point, 1st in scoring" shipped).
    const rank = pts >= 10 && ppg >= 0.4 ? a.leagueScoringRank : undefined
    const rankClause = rank && rank <= 25
      ? `, ${ordinal(rank)} in ${a.leagueName} scoring`
      : ''
    const verb = a.preDraft ? 'finished the season with' : 'has put up'
    paras.push(
      `${first} ${verb} ${plural(pts, 'point')} (${a.goals}G, ${a.assists}A) in ${plural(a.gamesPlayed, 'game')} in the ${a.leagueName}${rankClause}: ${paceWord}. ${productionColour(ppg, a.draftLabel, pid, rank)}`,
    )
  } else if (a.gamesPlayed > 0 && isGoalie) {
    paras.push(`${first} has played ${plural(a.gamesPlayed, 'game')} in the ${a.leagueName} this season.`)
  }

  /* 2 — strengths */
  if (strengths.length > 0) {
    const s = strengths.map((ar) => ar.label)
    const lead = pick(
      [`The best parts of his game are his ${joinList(s)}.`, `We like his ${joinList(s)}.`, `His ${joinList(s)} ${s.length > 1 || s[0]!.includes(' and ') ? 'are' : 'is'} what you notice first.`],
      pid + ':str',
    )
    paras.push(`${lead} He is ${archLabel}${trait ? ` who ${trait}` : ''}. ${strengthColour(strengths[0]!.key, pid)}`)
  }

  /* 3 — weaknesses (only once we know him reasonably well) */
  if (k >= 55 && weaknesses.length > 0) {
    const w = weaknesses.map((ar) => ar.label)
    paras.push(
      `${pick(['We worry about his', 'He has to work on his', 'The weak part of his game is his'], pid + ':wk')} ${joinList(w)}. ${weaknessColour(weaknesses[0]!.key, pid)}`,
    )
  } else if (k < 55) {
    paras.push(pick(
      [`We haven't seen him enough to say what's wrong with his game.`, `Ask us about his weaknesses when we've seen a few more games.`],
      pid + ':wkhedge',
    ))
  }

  /* 4 — projection / verdict */
  paras.push(projectionParagraph(a, confidence, first))

  return { confidence, paragraphs: paras }
}

/* ────────────────────────── prose helpers ────────────────────────── */

function projectionParagraph(a: ScoutSummaryArgs, confidence: ScoutSummary['confidence'], first: string): string {
  const role = a.ceilingRole !== undefined ? roleInWords(a.ceilingRole) : 'a useful pro'
  const conf =
    confidence === 'high' ? 'They have seen him plenty and are sure of it'
    : confidence === 'medium' ? 'They would like to see him a few more times to be sure'
    : 'It is an early guess'
  const risk = a.riskBand === 'High' ? ' They do not agree on him, so he could turn out a lot better or a lot worse than that.'
    : a.riskBand === 'Low' ? ' They all see about the same player.'
    : ''
  const comp = a.compNames && a.compNames.length > 0 ? ` He plays a bit like ${a.compNames.join(' and ')}.` : ''
  const draft = a.draftLabel && a.eligibility && a.eligibility !== 'radar'
    ? ` On the ${a.draftYear ? `${a.draftYear} ` : ''}board: ${a.draftLabel === 'Undrafted proj.' ? 'nobody expects him to be picked' : a.draftLabel}.`
    : ''
  if (a.preDraft) {
    return `${confidence === 'high' ? `Our scouts think ${first} tops out as ${role}` : `Our scouts see ${first} as ${role} if it goes well`}. ${conf}.${risk}${comp}${draft}`
  }
  return `${confidence === 'high' ? `Our scouts think he tops out as ${role}` : `Our scouts see him as ${role} if it goes well`}. ${conf}.${risk}${comp}${draft}`
}

function productionColour(ppg: number, _draftLabel: string | undefined, pid: string, scoringRank?: number): string {
  // Finishing near the top of his league trumps the raw rate — a scoring leader is
  // never "unspectacular", even at a modest points-per-game.
  if (scoringRank !== undefined && scoringRank <= 3) return pick(['Hardly anybody in that league has scored more.', 'That is as good as it gets in that league.'], pid + ':prod')
  if (scoringRank !== undefined && scoringRank <= 10) return pick(['That has him with the best scorers in the league.', 'Not many players in that league have more.'], pid + ':prod')
  if (ppg >= 1.1) return pick(['Scouts notice numbers like that.', 'You don\'t score like that by accident.'], pid + ':prod')
  if (ppg >= 0.6) return pick(['Decent numbers.', 'He chips in.'], pid + ':prod')
  return pick(['He is not there for his scoring.', 'He does not get many points.'], pid + ':prod')
}

function strengthColour(key: string, pid: string): string {
  const map: Record<string, string[]> = {
    shot: ['Give him room and he can score from distance.', 'He gets the shot off before the goalie is set.'],
    puck: ['His linemates get chances because of him.', 'He can hold on to the puck until something opens up.'],
    skating: ['He is hard to stop when he has speed.', 'The rest of his game comes from his feet.'],
    iq: ['He never looks rushed.', 'He is usually in the right spot before the puck is.'],
    defence: ['He can be trusted away from the puck.', 'He takes care of his own end.'],
    physical: ['He hits, and he likes it.', 'He wins his share of battles.'],
    goalie: ['He does not give up many bad ones.', 'He sees the puck well and does not leave many rebounds.'],
  }
  return pick(map[key] ?? ['It is a real strength.'], pid + ':sc')
}

function weaknessColour(key: string, pid: string): string {
  const map: Record<string, string[]> = {
    skating: ['He has to get faster to play at the next level.', 'How far he goes depends on his skating.'],
    defence: ['He gets lost in his own end now and then.', 'He has work to do away from the puck.'],
    physical: ['Bigger players push him off the puck.', 'Some nights he hits, some nights he does not.'],
    shot: ['He gets chances and does not score on enough of them.', 'We are not sure he will ever score much.'],
    puck: ['He gives the puck away when he is pressured.', 'He makes the same play every time and teams know it.'],
    iq: ['He panics a bit with people around him.', 'Some shifts he reads it, some shifts he does not.'],
    goalie: ['His technique still needs work.', 'You do not know which goalie you will get from one start to the next.'],
  }
  return pick(map[key] ?? ['It is something to monitor.'], pid + ':wc')
}

export function joinList(items: string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} and${items.length === 2 && items[0]!.includes(' and ') ? ' his' : ''} ${items[items.length - 1]}`
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]!)
}
