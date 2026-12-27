/**
 * Scout report prose generator.
 *
 * Produces a human-written "General Impressions" paragraph for a player
 * based on their standout attributes, personality, and archetype.
 *
 * FOG-AWARE: at low knowledge the prose is sparse and hedged; at high knowledge
 * it is confident and detailed. A deterministically-seeded wrong read can occur
 * at low knowledge for personality phrases.
 *
 * Personality is ONLY surfaced through this prose — never as a raw table.
 *
 * NO Math.random / Date. All randomness is derived from hash(playerId + seed).
 */

import type { Player } from '@domain'
import type { ScoutingState } from '@domain/scouting'
import { knowledgeOf } from '@engine/league/scouting'
import { ratedOverall } from '@engine/ratings/composites'
import { seasonLength } from '@engine/league/seasonLength'
import { ARCHETYPE_META, classifyArchetype } from '@engine/league/archetypes'
import { playerTraits, type PlayerTrait } from '@engine/career/playerTraits'
import { projectableFrame } from '@engine/league/frame'
import { withArticle } from '@engine/story/prose'

/** The frame read on a teenager (frame.ts): what everybody sees on draft day, said with the
 *  doubt it deserves. "He'll fill out" is right on average and wrong for plenty of kids. */
const FRAME_LEAN_PHRASES = [
  'is lean for his height; the room thinks the weight comes in his twenties, but nobody can promise it',
  'has the frame to carry another ten pounds, if it ever comes',
  'is still all shoulders and no weight. He should fill out, and some kids never do',
  'has a projectable frame, the kind everybody bets will fill out. Not all of them do',
  'is long and light; the strength is a summer or two away if his body cooperates',
  'is built like a coat hanger right now. Two summers in the gym could make him a different player, or the same one',
]
export const FRAME_DONE_PHRASES = [
  "already carries a man's weight, so don't count on him getting much stronger",
  "has less growing left to do than most kids his age",
  'filled out early, and the other kids will catch up to him in the corners',
  'is already thick through the middle for his age, so the physical edge he has now may not last',
  'is physically ahead of his age group, which flatters him against kids',
  "carries a grown body for a junior; don't project much more strength",
]

/* ────────────────────────── deterministic hash ────────────────────────── */

/** FNV-1a 32-bit returning [0, 1). Same approach as personalityRead.ts. */
function stableHash01(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = (h * 16777619) >>> 0
  }
  return (h % 10000) / 10000
}

/** Pick a stable item from an array using playerId + seed. */
function stablePick<T>(arr: T[], playerId: string, seed: string): T {
  const idx = Math.floor(stableHash01(playerId + ':' + seed) * arr.length)
  return arr[Math.max(0, Math.min(arr.length - 1, idx))]!
}

/* ────────────────────────── report card grade ────────────────────────── */

export type ReportGrade = 'A+' | 'A' | 'B+' | 'B' | 'C+' | 'C' | 'D' | 'F'

function gradeFrom(score: number, knowledge: number): ReportGrade {
  // At low knowledge, coarsen the grade (round to nearest full letter)
  let coarsen = 0
  if (knowledge < 30) coarsen = 2
  else if (knowledge < 60) coarsen = 1

  // score 0-100 → fine grade index 0-7 (F..A+)
  const fine =
    score >= 88 ? 7 :
    score >= 78 ? 6 :
    score >= 68 ? 5 :
    score >= 58 ? 4 :
    score >= 48 ? 3 :
    score >= 38 ? 2 :
    score >= 28 ? 1 :
    0

  const coarsened = Math.max(0, fine - coarsen)
  const GRADES: ReportGrade[] = ['F', 'D', 'C', 'C+', 'B', 'B+', 'A', 'A+']
  return GRADES[coarsened]!
}

/* ────────────────────────── projection tier ────────────────────────── */

export type ProjectionTier = 'Fringe' | 'Depth' | 'Core' | 'Key' | 'Star' | 'Prospect'

/**
 * Where a player slots in an NHL roster, as a single label. Bands are anchored to
 * the DB-calibrated overall (0–100) and mirror real roster construction — a club
 * carries ~2–3 stars, ~3–4 key players, a core of everyday regulars, a depth
 * tier rounding out the lineup, and fringe tweeners on the margins:
 *
 *   Star   80+  — franchise-calibre; drives results (1st line / #1 pair / starter)
 *   Key    70+  — high-end regular leaned on nightly (top-six / top-four / starter)
 *   Core   61+  — dependable everyday middle-of-the-lineup player
 *   Depth  52+  — bottom-six / 3rd pair / backup; useful in a limited role
 *   Fringe <52  — replacement-level NHL/AHL tweener
 *
 * Young players (≤21) with real upside are shown as Prospect — judged on ceiling,
 * not current role — but only when they aren't already established (Core+).
 */
export function projectionTier(
  ovr: number,
  potentialStars: number,
  age: number
): ProjectionTier {
  // Already-elite players are Stars regardless of age…
  if (ovr >= 80 || (ovr >= 74 && potentialStars >= 5)) return 'Star'
  // …a young, not-yet-elite player with real upside is framed as a Prospect…
  if (age <= 21 && potentialStars >= 3) return 'Prospect'
  // …everyone else is tiered on what they are now.
  if (ovr >= 70 || (ovr >= 63 && potentialStars >= 4)) return 'Key'
  if (ovr >= 60) return 'Core'
  if (ovr >= 48) return 'Depth'
  return 'Fringe'
}

/** EHM-style prose label for tier used in the chip. */
export const TIER_LABELS: Record<ProjectionTier, string> = {
  Prospect: 'Prospect',
  Star: 'Franchise Player',
  Key: 'Key Player',
  Core: 'Core Player',
  Depth: 'Depth Player',
  Fringe: 'Fringe Player',
}

/** One-line definition of each tier, in hockey terms (shown on the profile). */
export const TIER_BLURBS: Record<ProjectionTier, string> = {
  Star: 'A franchise-calibre talent you build the team around: a first-line forward, number-one defenceman, or a No. 1 goalie.',
  Key: 'A high-end regular the team leans on every night: a top-six forward, top-four defenceman, or a clear starter.',
  Core: 'A dependable everyday player through the middle of the lineup. Reliable minutes, rarely a liability.',
  Depth: 'Rounds out the roster: a bottom-six forward, third-pair defenceman, or a backup. Valuable in a defined role.',
  Fringe: 'Replacement level. An up-and-down tweener battling to hold down a job.',
  Prospect: 'Young and unproven, judged on his upside rather than his current role.',
}

/* ────────────────────────── season projection ────────────────────────── */

export interface SeasonProjection {
  /** Human-readable one-liner, e.g. "Projected for around 55–65 points" */
  line: string
}

function skaterPointProjection(ovr: number, role: string, leagueFactor = 1, leagueName?: string, observed?: number): SeasonProjection {
  const lf0 = Math.max(0.1, Math.min(1, leagueFactor))
  // If we already have a real scoring sample this season, project off his ACTUAL
  // pace. A junior's NHL-readiness rating badly under-counts what he produces in
  // his own league, so the ovr model can read "6–8 points" for a player on pace
  // for 50 — a glaring contradiction with the box score right above it.
  if (observed !== undefined && observed > 0) {
    const seasonGames = lf0 >= 0.95 ? seasonLength() : 68
    const proj = Math.round(observed * seasonGames)
    const where = leagueName && lf0 < 0.95 ? `in the ${leagueName} this season` : 'this season'
    return { line: `On pace for ${pointRange(proj, 0.9, 1.1)} ${where}` }
  }
  // EHM-calibrated NHL-equivalent: an 80-overall top-liner ~80 pts, 50-overall depth ~12 pts.
  const base = Math.round(Math.pow(Math.max(0, (ovr - 40) / 60), 1.6) * 90)
  const roleBonus =
    role.toLowerCase().includes('top') || role.toLowerCase().includes('first') ? 10 :
    role.toLowerCase().includes('second') ? 3 :
    role.toLowerCase().includes('third') || role.toLowerCase().includes('fourth') ? -8 :
    0
  const nhlProj = Math.max(2, base + roleBonus)
  // Translate to the league he actually plays in: weaker leagues inflate raw
  // point totals (a junior star scores far more in the WHL than the NHL-equiv).
  const lf = Math.max(0.1, Math.min(1, leagueFactor))
  const proj = Math.round(nhlProj / lf)
  const where = leagueName && lf < 0.95 ? `in the ${leagueName} this season` : 'this season'
  return { line: `Projected for ${pointRange(proj, 0.85, 1.15)} ${where}` }
}

/** "around 55–65 points", or, when the band collapses at the bottom end, one
 *  honest figure ("a point or two", "around 3 points") — never "2–1" or "2–2". */
function pointRange(proj: number, loF: number, hiF: number): string {
  const lo = Math.max(1, Math.round(proj * loF))
  const hi = Math.max(lo, Math.round(proj * hiF))
  if (hi <= 2) return 'a point or two'
  if (hi === lo) return `around ${lo} points`
  return `around ${lo}–${hi} points`
}

function goalieProjection(ovr: number): SeasonProjection {
  // GAA: elite goalies ~2.20, average ~3.00, poor ~3.80
  const gaa = Math.max(2.10, 4.20 - (ovr / 100) * 2.20)
  // SV%: elite .926, average .908, poor .888
  const svPct = Math.min(0.932, 0.880 + (ovr / 100) * 0.055)
  return {
    line: `Projected around .${Math.round(svPct * 1000)} SV% / ${gaa.toFixed(2)} GAA`,
  }
}

/* ────────────────────────── report card ────────────────────────── */

export interface ReportCard {
  hockeyIQ: ReportGrade
  skating: ReportGrade
  shotScoring: ReportGrade
  puckhandling: ReportGrade
  defence: ReportGrade
  physicality: ReportGrade
  /** Only present for goalies. */
  goaltending?: ReportGrade
}

/** A scouting "area" with its 0–100 score — used to pick a player's standout
 *  strengths and weaknesses for the living scouting report. */
export interface ReportArea { key: string; label: string; score: number }

/** The six (or seven, for goalies) report-card areas with raw scores. */
export function reportCardScores(p: Player): ReportArea[] {
  const c = p.composites as unknown as Record<string, number>
  const m = p.ratings.mental as unknown as Record<string, number>
  const t = p.ratings.technical as unknown as Record<string, number>
  const areas: ReportArea[] = [
    { key: 'iq', label: 'hockey sense', score: ((m['offensiveIQ'] ?? 50) + (m['defensiveIQ'] ?? 50) + (m['vision'] ?? 50) + (m['anticipation'] ?? 50)) / 4 },
    { key: 'skating', label: 'skating', score: c['skating'] ?? 50 },
    { key: 'shot', label: 'shot and scoring touch', score: ((t['wristShot'] ?? 50) + (t['slapShot'] ?? 50) + (c['scoring'] ?? 50)) / 3 },
    { key: 'puck', label: 'puckhandling and playmaking', score: ((t['stickhandling'] ?? 50) + (t['passing'] ?? 50) + (c['playmaking'] ?? 50)) / 3 },
    { key: 'defence', label: 'defensive game', score: ((c['defensiveZone'] ?? 50) + (c['takeaway'] ?? 50) + (m['positioning'] ?? 50)) / 3 },
    { key: 'physical', label: 'physical game', score: ((c['hitting'] ?? 50) + (c['blocking'] ?? 50)) / 2 },
  ]
  if (p.position === 'G' && p.ratings.goalie) {
    const g = p.ratings.goalie as unknown as Record<string, number>
    areas.push({ key: 'goalie', label: 'technique in net', score: ((g['reflexes'] ?? 50) + (g['positioningG'] ?? 50) + (g['reboundControl'] ?? 50) + (g['glove'] ?? 50) + (g['blocker'] ?? 50)) / 5 })
  }
  return areas
}

function buildReportCard(p: Player, knowledge: number): ReportCard {
  const c = p.composites as unknown as Record<string, number>
  const m = p.ratings.mental as unknown as Record<string, number>
  const t = p.ratings.technical as unknown as Record<string, number>

  const hockeyIQScore = ((m['offensiveIQ'] ?? 50) + (m['defensiveIQ'] ?? 50) + (m['vision'] ?? 50) + (m['anticipation'] ?? 50)) / 4
  const skatingScore = c['skating'] ?? 50
  const shotScore = ((t['wristShot'] ?? 50) + (t['slapShot'] ?? 50) + (c['scoring'] ?? 50)) / 3
  const puckScore = ((t['stickhandling'] ?? 50) + (t['passing'] ?? 50) + (c['playmaking'] ?? 50)) / 3
  const defScore = ((c['defensiveZone'] ?? 50) + (c['takeaway'] ?? 50) + (m['positioning'] ?? 50)) / 3
  const physScore = ((c['hitting'] ?? 50) + (c['blocking'] ?? 50)) / 2

  const card: ReportCard = {
    hockeyIQ: gradeFrom(hockeyIQScore, knowledge),
    skating: gradeFrom(skatingScore, knowledge),
    shotScoring: gradeFrom(shotScore, knowledge),
    puckhandling: gradeFrom(puckScore, knowledge),
    defence: gradeFrom(defScore, knowledge),
    physicality: gradeFrom(physScore, knowledge),
  }

  if (p.position === 'G' && p.ratings.goalie) {
    const g = p.ratings.goalie as unknown as Record<string, number>
    const goalieScore = ((g['reflexes'] ?? 50) + (g['positioningG'] ?? 50) + (g['reboundControl'] ?? 50) + (g['glove'] ?? 50) + (g['blocker'] ?? 50)) / 5
    card.goaltending = gradeFrom(goalieScore, knowledge)
  }

  return card
}

/* ───────────────────────── elevator pitch ───────────────────────── */

/**
 * The one-line "elevator pitch" — a punchy summary of what the player IS, drawn
 * from his archetype and his standout traits. Mirrors the EP draft-guide
 * "Elevator Pitch" box.
 */
function buildElevatorPitch(p: Player): string {
  const arch = classifyArchetype(p)
  const label = withArticle(ARCHETYPE_META[arch.archetype].label.toLowerCase())
  const traits = traitClauses(arch.descriptors, label).slice(0, 2)
  const cap = label.charAt(0).toUpperCase() + label.slice(1)
  if (traits.length === 0) return `${cap}. Nothing else in his game stands out yet.`
  return `${cap} who ${traits.join(' and ')}.`
}

/** The archetype chips ("high-end shot", "wheels") as something that can follow "who". A chip is a label, not a
 *  clause: "A two-way forward who high-end shot" shipped. */
const TRAIT_CLAUSE: Record<string, string> = {
  'elite reflexes': 'has very quick reflexes',
  'reads play well': 'reads the play well',
  'controls rebounds': 'controls his rebounds',
  'explosive recovery': 'gets back for the second shot',
  mobile: 'moves well in his crease',
  'offensive upside': 'can score from the back end',
  'QB on the PP': 'can run a power play',
  'skates well': 'skates well',
  'sound defensively': 'is solid in his own end',
  'shot-blocker': 'blocks shots',
  'puck-stealer': 'takes pucks away',
  physical: 'plays physical',
  'high-end shot': 'can really shoot it',
  'sets up linemates': 'sets up his linemates',
  wheels: 'can fly',
  'plays big': 'plays big',
  'two-way': 'plays at both ends',
  heavy: 'is heavy on the puck',
  'high motor': 'never stops working',
  'puck skills': 'has good hands',
  'dot specialist': 'wins faceoffs',
}

/** Traits as verb phrases, leaving out one that only repeats the label ("a two-way forward who plays at both ends"). */
export function traitClauses(descriptors: string[], label: string): string[] {
  return descriptors
    .filter((d) => !(d === 'two-way' && /two-way/.test(label)) && !(d === 'physical' && /physical/.test(label)))
    .map((d) => TRAIT_CLAUSE[d])
    .filter((c): c is string => c !== undefined)
}

/* ────────────────────────── prose generation ────────────────────────── */

interface PhraseSet {
  positive: string[]
  negative: string[]
}

const SKATING_PHRASES: PhraseSet = {
  positive: [
    'a good skater with good speed',
    'his skating is the first thing you notice',
    'an excellent skater who covers a lot of ice',
    'hard to stay with once he gets going',
  ],
  negative: [
    'his skating holds him back',
    'a slow skater who has trouble keeping up',
    'he is a step slow',
  ],
}

const WRIST_SHOT_PHRASES: PhraseSet = {
  positive: [
    'has a very good wrist shot',
    'gets his shot off quickly',
    'his wrist shot beats goalies clean',
  ],
  negative: [],
}

const SLAP_SHOT_PHRASES: PhraseSet = {
  positive: [
    'has a hard point shot that leaves rebounds',
    'gets his point shot on net',
    'his slap shot is better than most defencemen have',
  ],
  negative: [],
}

const PASSING_PHRASES: PhraseSet = {
  positive: [
    'usually finds the right pass',
    'makes room for his linemates with his passing',
    'a very good passer who gets his linemates chances',
    'gets passes through that most players would not try',
  ],
  negative: [],
}

const VISION_PHRASES: PhraseSet = {
  positive: [
    'reads the play well and gets to spots early',
    'has very good hockey sense',
    'sees the ice brilliantly',
  ],
  negative: [],
}

const CHECKING_PHRASES: PhraseSet = {
  positive: [
    'stays on his check',
    'wins puck battles along the wall',
    'a forward you can use to protect a lead',
  ],
  negative: [
    'his defensive game needs work',
    'not strong on the backcheck',
    'gets caught out of position in his own end',
  ],
}

const HITTING_PHRASES: PhraseSet = {
  positive: [
    'a hard hitter, and defencemen know when he is out there',
    'finishes every check',
    'hits people, and hits them clean',
  ],
  negative: [],
}

const STRENGTH_PHRASES: PhraseSet = {
  positive: [
    'very strong on the puck',
    'hard to knock off the puck',
    'wins his battles on the boards because he is stronger',
  ],
  negative: [],
}

const COMPOSURE_PHRASES: PhraseSet = {
  positive: [
    'stays calm late in close games',
    'does not get rattled',
  ],
  negative: [
    'rushes things when the game gets tight',
  ],
}

const SCORING_PHRASES: PhraseSet = {
  positive: [
    'a real goal scorer who knows where to be in front of the net',
    'scores around the net and finds the open spot there',
    'a finisher who does not need many chances',
  ],
  negative: [
    'does not score enough',
  ],
}

const DEF_ZONE_PHRASES: PhraseSet = {
  positive: [
    'very reliable in his own end',
    'does not give forwards any room in his own end',
    'a defenceman you can use on the penalty kill',
  ],
  negative: [
    'loses his man in his own end',
  ],
}

const GOALIE_REFLEXES_PHRASES: PhraseSet = {
  positive: [
    'has very quick reflexes',
    'gets a piece of shots he has no business stopping',
  ],
  negative: [],
}

const GOALIE_POSITIONING_PHRASES: PhraseSet = {
  positive: [
    'takes the angle away early',
    'rarely caught out of position',
    'reads the play early and squares up to shooters',
  ],
  negative: [],
}

const GOALIE_REBOUND_PHRASES: PhraseSet = {
  positive: [
    'controls his rebounds well',
    'does not give up many second chances',
  ],
  negative: [
    'leaves rebounds in front of him',
  ],
}

// Personality phrases — woven into the prose body
const DETERMINATION_HIGH = [
  'hates to lose',
  'does not give up on a play',
  'works as hard in October as he does in April',
]
const PROFESSIONALISM_HIGH = [
  'a pro, on and off the ice',
  'takes good care of himself and prepares well',
]
const LOYALTY_HIGH = [
  'loyal to his club',
  'a player who wants to stay where he is',
]
const FLAIR_HIGH = [
  "isn't afraid to try something fancy",
  'will try a move nobody else on the ice would',
  'can beat a man one on one',
]
const AGGRESSION_HIGH = [
  'plays mean and gets under people\'s skin',
  'likes to stir things up after the whistle',
  'plays with an edge',
  'takes the body and talks about it afterwards',
]
/** On the 1–99 mental scale, like composure above it. It read ≥16 (the 1–20 personality scale), so nearly every
 *  player in the world was an agitator. */
const AGGRESSION_NOTABLE = 72
const COMPOSURE_PERS_HIGH = [
  'a player you want on the ice late in a close game',
  'calm when it gets tense',
]

/* ────────────────────────── main generator ────────────────────────── */

export interface ScoutReportView {
  /** Human-written scout prose paragraph(s). */
  generalImpressions: string
  /** Projection tier label. */
  tier: ProjectionTier
  tierLabel: string
  /** One-line definition of the tier (what it means in hockey terms). */
  tierBlurb: string
  /** Season outlook line. */
  seasonProjection: SeasonProjection
  /** A+..F report card per area (fogged at low knowledge). */
  reportCard: ReportCard
  /** One-line "elevator pitch" summary of what the player is. */
  elevatorPitch: string
  /** Up to 3 standout trait badges (EP-style "Hammer / Play Killer"). */
  traits: PlayerTrait[]
  /** 0–100 scouting knowledge at time of report generation. */
  knowledge: number
}

export function buildScoutReport(
  player: Player,
  scouting: ScoutingState | undefined,
  potStars: number,
  league?: { factor: number; name: string },
  /** Current-season scoring pace (points/game) in the league he actually plays in.
   *  When present, the season point projection extrapolates from this real pace
   *  instead of the (junior-underrating) NHL-readiness model. */
  observedPace?: number,
): ScoutReportView {
  const pid = player.id as string
  const knowledge = scouting !== undefined ? knowledgeOf(scouting, pid) : 100

  const ovr = ratedOverall(player)
  const tier = projectionTier(ovr, potStars, player.age)
  const tierLabel = TIER_LABELS[tier]
  const tierBlurb = TIER_BLURBS[tier]
  const reportCard = buildReportCard(player, knowledge)
  const elevatorPitch = buildElevatorPitch(player)
  const traits = playerTraits(player)

  const seasonProjection: SeasonProjection =
    player.position === 'G'
      ? goalieProjection(ovr)
      : skaterPointProjection(ovr, player.role, league?.factor ?? 1, league?.name, observedPace)

  // Build prose
  const prose = buildProse(player, knowledge, pid)

  return {
    generalImpressions: prose,
    tier,
    tierLabel,
    tierBlurb,
    seasonProjection,
    reportCard,
    elevatorPitch,
    traits,
    knowledge: Math.round(knowledge),
  }
}

function pickPhrase(phrases: string[], pid: string, seed: string): string | null {
  if (phrases.length === 0) return null
  return stablePick(phrases, pid, seed)
}

/** One observation with its slant — the prose paragraph and the find-card
 *  pros/cons are both assembled from the same clause stream. */
interface TonedClause { text: string; tone: 'pro' | 'con' }

/**
 * Compact pros/cons for a scouting-centre find card: the same phrase pools,
 * thresholds and fog-hedging as the profile prose, split by slant instead of
 * joined into a paragraph. `seedExtra` (e.g. the flagging scout's id) varies
 * WHICH phrase a given scout reaches for — two scouts describe the same player
 * in their own words — while staying fully deterministic.
 */
export function reportProsCons(
  player: Player,
  knowledge: number,
  seedExtra = '',
  maxPros = 3,
  maxCons = 2,
): { pros: string[]; cons: string[] } {
  const clauses = collectClauses(player, knowledge, player.id as string, seedExtra)
  const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
  return {
    pros: clauses.filter((c) => c.tone === 'pro').slice(0, maxPros).map((c) => cap(c.text)),
    cons: clauses.filter((c) => c.tone === 'con').slice(0, maxCons).map((c) => cap(c.text)),
  }
}

function buildProse(player: Player, knowledge: number, pid: string): string {
  const clauses = collectClauses(player, knowledge, pid)
  return assembleProse(player, knowledge, clauses)
}

function collectClauses(player: Player, knowledge: number, pid: string, seedExtra = ''): TonedClause[] {
  const c = player.composites as unknown as Record<string, number>
  const t = player.ratings.technical as unknown as Record<string, number>
  const m = player.ratings.mental as unknown as Record<string, number>
  const phys = player.ratings.physical as unknown as Record<string, number>
  const g = player.ratings.goalie as unknown as Record<string, number> | undefined
  const pers = player.personality as unknown as Record<string, number>
  const flair = (player as unknown as Record<string, number | undefined>)['flair'] ?? 10
  const aggression = m['aggression'] ?? 10
  const composure = m['composure'] ?? 10

  const isGoalie = player.position === 'G'

  // Hedge phrases scale by knowledge
  const lowKnow = knowledge < 35
  const medKnow = knowledge < 65
  const highKnow = knowledge >= 80

  // Prefix hedges for uncertain reads
  const lookLike = lowKnow ? 'looks like ' : medKnow ? 'appears to be ' : ''
  const could = lowKnow ? 'could ' : ''

  const clauses: TonedClause[] = []
  const pro = (text: string): void => { clauses.push({ text, tone: 'pro' }) }
  const con = (text: string): void => { clauses.push({ text, tone: 'con' }) }
  // seedExtra shifts WHICH phrase is picked (per-scout voice), not WHETHER.
  const pick = (phrases: string[], seed: string): string | null => pickPhrase(phrases, pid, seed + seedExtra)

  if (isGoalie) {
    // Goalie-specific prose
    const reflexes = g?.['reflexes'] ?? 50
    const posG = g?.['positioningG'] ?? 50
    const rebounds = g?.['reboundControl'] ?? 50

    if (highKnow || reflexes >= 70) {
      if (reflexes >= 70) {
        const ph = pick(GOALIE_REFLEXES_PHRASES.positive, 'reflex')
        if (ph) pro(`${lookLike}${ph}`)
      }
    }
    if (posG >= 65) {
      const ph = pick(GOALIE_POSITIONING_PHRASES.positive, 'posG')
      if (ph) pro(ph)
    } else if (posG < 45 && (highKnow || !medKnow)) {
      const ph = pick(GOALIE_POSITIONING_PHRASES.negative, 'posGn')
      if (ph) con(ph)
    }
    if (rebounds >= 65) {
      const ph = pick(GOALIE_REBOUND_PHRASES.positive, 'reb')
      if (ph) pro(ph)
    } else if (rebounds < 42) {
      const ph = pick(GOALIE_REBOUND_PHRASES.negative, 'rebn')
      if (ph) con(ph)
    }
  } else {
    // Skater-specific prose
    const skating = c['skating'] ?? 50
    const wristShot = t['wristShot'] ?? 50
    const slapShot = t['slapShot'] ?? 50
    const passing = t['passing'] ?? 50
    const vision = m['vision'] ?? 50
    const checking = c['defensiveZone'] ?? 50
    const hitting = c['hitting'] ?? 50
    const strength = phys['strength'] ?? 50
    const scoring = c['scoring'] ?? 50

    // Skating (always commentated if notable)
    if (skating >= 68) {
      const ph = pick(SKATING_PHRASES.positive, 'skate')
      if (ph) pro(`${lookLike}${ph}`)
    } else if (skating < 40 && (highKnow || !lowKnow)) {
      const ph = pick(SKATING_PHRASES.negative, 'skaten')
      if (ph) con(ph)
    }

    // Shot — only if notable
    if (wristShot >= 68) {
      const ph = pick(WRIST_SHOT_PHRASES.positive, 'wrist')
      if (ph) pro(ph)
    }
    if (slapShot >= 70 && player.position === 'D') {
      const ph = pick(SLAP_SHOT_PHRASES.positive, 'slap')
      if (ph) pro(ph)
    }

    // Scoring
    if (scoring >= 70) {
      const ph = pick(SCORING_PHRASES.positive, 'score')
      if (ph) pro(`${could}${ph}`)
    } else if (scoring < 40 && (highKnow || !lowKnow) && player.position !== 'D') {
      const ph = pick(SCORING_PHRASES.negative, 'scoren')
      if (ph) con(ph)
    }

    // Passing / vision
    if (passing >= 68) {
      const ph = pick(PASSING_PHRASES.positive, 'pass')
      if (ph) pro(ph)
    }
    if (vision >= 70) {
      const ph = pick(VISION_PHRASES.positive, 'vision')
      if (ph) pro(ph)
    }

    // Defence — a defenceman gets the blue-line pool (his own-zone play is the
    // headline of any report on him); forwards get the generic checking read.
    // The negative branch used to skip defencemen entirely, so the one weakness
    // that matters most on a D went unmentioned; DEF_ZONE_PHRASES covers it.
    const isD = player.position === 'D'
    if (checking >= 65) {
      const ph = isD
        ? pick(DEF_ZONE_PHRASES.positive, 'dzone')
        : pick(CHECKING_PHRASES.positive, 'check')
      if (ph) pro(ph)
    } else if (checking < 42 && highKnow) {
      const ph = isD
        ? pick(DEF_ZONE_PHRASES.negative, 'dzonen')
        : pick(CHECKING_PHRASES.negative, 'checkn')
      if (ph) con(ph)
    }

    // Physicality
    if (hitting >= 70) {
      const ph = pick(HITTING_PHRASES.positive, 'hit')
      if (ph) pro(ph)
    }
    if (strength >= 72) {
      const ph = pick(STRENGTH_PHRASES.positive, 'str')
      if (ph) pro(ph)
    }

    // Composure attribute
    if (composure >= 70 && (highKnow || !lowKnow)) {
      const ph = pick(COMPOSURE_PHRASES.positive, 'comp')
      if (ph) pro(ph)
    } else if (composure < 40 && highKnow) {
      const ph = pick(COMPOSURE_PHRASES.negative, 'compn')
      if (ph) con(ph)
    }
  }

  // ── The frame (frame.ts): a teenager's body read off the listing, with doubt ──
  if (player.age <= 20 && knowledge >= 30 && player.heightCm !== undefined && player.weightKg !== undefined) {
    const frame = projectableFrame(player)
    if (frame >= 0.9) {
      const ph = pick(FRAME_LEAN_PHRASES, 'frame')
      if (ph) pro(ph)
    } else if (frame <= -0.9) {
      const ph = pick(FRAME_DONE_PHRASES, 'framen')
      if (ph) con(ph)
    }
  }

  // ── Personality phrases (woven in, not tabled) ──
  // Only at medium+ knowledge; at low knowledge we may get a wrong read
  if (knowledge >= 30) {
    const deterHash = stableHash01(pid + ':det:wrong')
    const useWrongDet = knowledge < 50 && deterHash < 0.3
    const determination = useWrongDet
      ? 20 - (pers['determination'] ?? 10)  // invert for wrong read
      : (pers['determination'] ?? 10)

    if (determination >= 15) {
      pro(stablePick(DETERMINATION_HIGH, pid, 'det' + seedExtra))
    }

    const professionalism = pers['professionalism'] ?? 10
    if (professionalism >= 16 && highKnow) {
      pro(stablePick(PROFESSIONALISM_HIGH, pid, 'prof' + seedExtra))
    }

    const loyalty = pers['loyalty'] ?? 10
    if (loyalty >= 17 && (highKnow || !medKnow)) {
      pro(stablePick(LOYALTY_HIGH, pid, 'loy' + seedExtra))
    }

    if (flair >= 16) {
      pro(stablePick(FLAIR_HIGH, pid, 'flair' + seedExtra))
    }

    if (aggression >= AGGRESSION_NOTABLE) {
      pro(stablePick(AGGRESSION_HIGH, pid, 'agg' + seedExtra))
    }

    const pressure = (player as unknown as Record<string, number | undefined>)['pressure'] ?? 10
    if (pressure >= 16 && highKnow) {
      pro(stablePick(COMPOSURE_PERS_HIGH, pid, 'pres' + seedExtra))
    }
  }

  return clauses
}

/** A clause as what follows "he": "a slow skater" is "is a slow skater", "calm when it gets tense" is "is calm ...". */
function predicateOf(clause: string): string {
  const t = clause.charAt(0).toLowerCase() + clause.slice(1)
  if (/^he /.test(t)) return t.slice(3)
  return /^(a|an|the|rarely|hard|very|not|loyal|calm)\b/.test(t) ? `is ${t}` : t
}

function assembleProse(player: Player, knowledge: number, clauses: TonedClause[]): string {
  // ── Assemble ──
  if (clauses.length === 0) {
    if (knowledge < 25) {
      return `We haven't seen enough of ${player.name} to say much. Send somebody to watch him.`
    }
    return `${player.name} is ${withArticle(`${player.age}-year-old`)} ${ARCHETYPE_META[classifyArchetype(player).archetype].label.toLowerCase()}. Nothing in his game has stood out to us so far.`
  }

  // At low knowledge, prefix with a hedge opener
  const opener =
    knowledge < 25
      ? `Early looks suggest ${player.name} `
      : knowledge < 50
        ? `From what we've seen, ${player.name} `
        : `${player.name} `

  // The write-up is a paragraph, so every clause gets its subject. (The pros and cons on a find card are a list of
  // notes and stay clipped: reportProsCons.)
  const first = clauses[0]!.text
  const rest = clauses.slice(1)

  // The first clause has to read as a sentence after the name. Noun phrases
  // ("an exceptional skater…") need a verb, and "his skating is…" needs the
  // possessive: "Gustav Forsling an exceptional skater" shipped (audit 2026-10).
  const lower = first.charAt(0).toLowerCase() + first.slice(1)
  const firstSentence = /^his /.test(lower)
    ? `${opener.trimEnd()}${/s$/.test(opener.trimEnd()) ? "'" : "'s"} ${lower.slice(4)}.`
    : /^(a|an|the) /.test(lower)
      ? `${opener}is ${lower}.`
      : `${opener}${predicateOf(lower)}.`

  const said: string[] = []
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]!, b = rest[i + 1]
    // Two short ones make one sentence, the way a person says it: "He does not score enough and gets caught out of position."
    if (b && [a, b].every((c) => !/^his /i.test(c.text) && !/,| (and|who|because) /.test(c.text))) {
      said.push(`He ${predicateOf(a.text)}${a.tone === b.tone ? ' and ' : ', but he '}${predicateOf(b.text)}.`)
      i++
    } else said.push(/^his /i.test(a.text) ? `${a.text.charAt(0).toUpperCase()}${a.text.slice(1)}.` : `He ${predicateOf(a.text)}.`)
  }

  return [firstSentence, ...said].join(' ')
}
