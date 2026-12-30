/**
 * OFF-ICE STORYLINES (docs/STORYLINES.md) — short multi-beat arcs on the GM's
 * own club, built on state the game already keeps: contracts, the game log,
 * morale memory, the lines, the crease, arrivals, the beat writer.
 *
 * Every arc has the same shape:
 *   1. TRIGGER — a sim fact, checked on match days: a contract-year man well
 *      off (or well over) his pace, a scratched regular, a veteran and a rookie
 *      on the same line for weeks, a new arrival who has not found his game, a
 *      long goal drought on a scorer, a local kid signing with the club, a
 *      starter losing the net to his backup's numbers. Never a dice roll alone:
 *      the roll only decides WHICH true story gets told today.
 *   2. SCENE — delivered as a conversation on the GM's desk (the existing
 *      interaction machinery: inbox, office, phone) with two or three answers.
 *      Each answer does something real through an existing lever: morale,
 *      morale memory, form, fatigue, the extension table, the trade block, a
 *      mentorship, the starting goalie.
 *   3. CALLBACK — weeks later, a news beat that measures what happened since
 *      the answer and quotes it back with its date. Then the arc closes.
 *
 * Rate rules (measured over autopilot seasons, docs/STORYLINES.md): one new
 * arc at a time on the desk, a fortnight between spawns, at most six a season,
 * a kind at most twice a season, never the same man twice in one season for
 * the same kind. Unanswered scenes lapse to the staff's sensible default with
 * no cost: autopilot and delegation are never punished.
 *
 * Pure and JSON-safe: detection and words. The career layer
 * (storylineRunner.ts) owns delivery and effects.
 */
import type { ContentCtx, ContentUse, ContentVariant } from './contentEngine'
import { renderTemplate, selectVariant } from './contentEngine'
import type { Rng } from '@engine/shared/rng'
import { possessive } from './prose'

/* ─────────────────────────── types ─────────────────────────── */

export type StorylineKind =
  | 'contractYear'
  | 'brokenRole'
  | 'mentor'
  | 'homeMove'
  | 'slumpStory'
  | 'hometownHero'
  | 'goalieControversy'

export const STORYLINE_KINDS: readonly StorylineKind[] = [
  'contractYear', 'brokenRole', 'mentor', 'homeMove', 'slumpStory', 'hometownHero', 'goalieControversy',
]

export interface StorylineBeat {
  year: number
  day: number
  /** ISO date. */
  date: string
  headline: string
  text: string
}

export type StorylineStatus = 'awaiting' | 'running' | 'resolved'

export interface Storyline {
  id: string
  kind: StorylineKind
  /** Subject first; a second man where the arc has one (the veteran, the backup). */
  playerIds: string[]
  /** e.g. contractYear 'pressing' | 'thriving'. */
  variant?: string
  status: StorylineStatus
  startedYear: number
  startedDay: number
  startedDate: string
  /** The scene on the desk. */
  interactionId?: string
  /** The answer, the GM's own words, and when. */
  choice?: string
  choiceLabel?: string
  choiceDate?: string
  /** The staff answered (lapsed scene / delegated). */
  delegated?: true
  /** Facts frozen at the trigger, quoted later (numbers stay true to that day). */
  facts: Record<string, string | number>
  /** Season totals at the answer, for "since you said it" lines. */
  baseline?: { gp: number; goals: number; assists: number; saves: number; shotsAgainst: number; teamGames: number }
  beats: StorylineBeat[]
  resolution?: string
}

/** A man who joined the GM's NHL roster from somewhere else. */
export interface StorylineArrival {
  playerId: string
  year: number
  day: number
  date: string
  how: 'trade' | 'signing'
  fromTeam?: string
  fromCity?: string
}

export interface StorylineState {
  arcs: Storyline[]
  counter: number
  /** Last spawn (match-day clock). */
  lastSpawn: { year: number; day: number } | null
  arrivals: StorylineArrival[]
  /** Vet/rookie pairs sharing a line: key "vet|rookie" → games together, since. */
  pairs: Array<{ key: string; games: number; since: string }>
}

export function freshStorylineState(): StorylineState {
  return { arcs: [], counter: 0, lastSpawn: null, arrivals: [], pairs: [] }
}

export function hydrateStorylineState(raw: unknown): StorylineState {
  if (!raw || typeof raw !== 'object') return freshStorylineState()
  const r = raw as Partial<StorylineState>
  return {
    arcs: Array.isArray(r.arcs) ? r.arcs : [],
    counter: typeof r.counter === 'number' ? r.counter : 0,
    lastSpawn: r.lastSpawn ?? null,
    arrivals: Array.isArray(r.arrivals) ? r.arrivals : [],
    pairs: Array.isArray(r.pairs) ? r.pairs : [],
  }
}

/* ─────────────────────────── rate rules ─────────────────────────── */

/** Calendar days between two spawns. */
export const SPAWN_GAP_DAYS = 14
/** New arcs a season, all kinds. */
export const MAX_PER_SEASON = 6
/** Same kind, per season. */
export const MAX_KIND_PER_SEASON = 2
/** Same kind, days apart. */
export const KIND_GAP_DAYS = 40
/** Arcs open at once (awaiting + running). */
export const MAX_LIVE = 3
/** Games of the subject (or the team) between the answer and the callback. */
export const CALLBACK_GAMES: Record<StorylineKind, number> = {
  contractYear: 15,
  brokenRole: 10,
  mentor: 18,
  homeMove: 8,
  slumpStory: 10,
  hometownHero: 1,
  goalieControversy: 8,
}
/**
 * Chance a qualifying fact becomes today's story. Low on purpose: the facts
 * recur for days, so a low daily roll still tells most true stories, just not
 * the morning they first become true (and not all of them in one month).
 */
export const SPAWN_CHANCE: Record<StorylineKind, number> = {
  contractYear: 0.25,
  brokenRole: 0.2,
  mentor: 0.04,
  homeMove: 0.25,
  slumpStory: 0.25,
  hometownHero: 0.6,
  goalieControversy: 0.35,
}

const DAY_MS = 86_400_000
export function daysBetween(aISO: string, bISO: string): number {
  return Math.round((Date.parse(bISO) - Date.parse(aISO)) / DAY_MS)
}

/** May a new arc of this kind about this man start today? */
export function maySpawn(st: StorylineState, kind: StorylineKind, playerIds: readonly string[], year: number, todayISO: string): boolean {
  const live = st.arcs.filter((a) => a.status !== 'resolved')
  if (live.length >= MAX_LIVE) return false
  if (live.some((a) => a.status === 'awaiting')) return false
  if (live.some((a) => a.playerIds.some((p) => playerIds.includes(p)))) return false
  const season = st.arcs.filter((a) => a.startedYear === year)
  if (season.length >= MAX_PER_SEASON) return false
  const sameKind = season.filter((a) => a.kind === kind)
  if (sameKind.length >= MAX_KIND_PER_SEASON) return false
  if (sameKind.some((a) => daysBetween(a.startedDate, todayISO) < KIND_GAP_DAYS)) return false
  if (sameKind.some((a) => a.playerIds[0] === playerIds[0])) return false
  const last = [...season].sort((a, b) => b.startedDate.localeCompare(a.startedDate))[0]
  if (last && daysBetween(last.startedDate, todayISO) < SPAWN_GAP_DAYS) return false
  return true
}

/* ─────────────────────────── the world, as detectors see it ─────────────────────────── */

export interface SlGame {
  date: string
  goals: number
  assists: number
  saves: number
  shotsAgainst: number
  gf: number
  ga: number
  opp: string
  home: boolean
}

export interface SlPlayer {
  id: string
  name: string
  last: string
  age: number
  group: 'F' | 'D' | 'G'
  /** Contract years left including this season (1 = the final year). */
  yearsRemaining: number
  /** "$4.5 million". */
  capHit: string
  /** Unrestricted when this deal ends. */
  ufaNext: boolean
  gp: number
  goals: number
  assists: number
  saves: number
  shotsAgainst: number
  /** Last NHL season (zeros when none). */
  lastGp: number
  lastGoals: number
  lastPoints: number
  /** NHL games before this season. */
  careerGp: number
  /** Points a game the club should expect from him (role-aware). */
  expectedPpg: number
  /** His recent games, oldest first (window ~15). */
  log: SlGame[]
  morale: number
  /** Personality, 1–20. */
  determination: number
  professionalism: number
  /** Morale-memory pulls (negative = sore). */
  scratchedWeight: number
  buriedWeight: number
  /** The profile note behind the strongest of those ("Healthy-scratched 3 times since Nov 12"). */
  roleNote?: string
  /** EV line (forwards) / pair (D) index, 1-based, when dressed. */
  evTier?: number
  /** The club's number-one goalie. */
  isStarter: boolean
  birthplace?: string
  injured: boolean
  /** Signed development direction this season. */
  devTrend: number
  /** A conversation with him (or about him) is already on the desk. */
  busy: boolean
  /** Already under a mentorship (as mentee). */
  mentored: boolean
}

export interface SlWorld {
  year: number
  day: number
  date: string
  /** 0–100 through the regular season. */
  seasonPct: number
  teamGames: number
  teamName: string
  teamCity: string
  coach: string
  agm: string
  writer: string
  outlet: string
  /** Nothing open on the desk: a scene may be raised. */
  deskFree: boolean
  players: SlPlayer[]
  /** Same EV line or pair today. */
  shareLine: (a: string, b: string) => boolean
}

/** A true story the club could tell today. */
export interface SlCandidate {
  kind: StorylineKind
  playerIds: string[]
  variant?: string
  facts: Record<string, string | number>
}

const ppg = (pts: number, gp: number): number => (gp > 0 ? pts / gp : 0)
export function svPct(saves: number, shots: number): string {
  if (shots <= 0) return '.000'
  const v = saves / shots
  return v >= 1 ? '1.000' : `.${Math.round(v * 1000).toString().padStart(3, '0')}`
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "2026-11-12" → "Nov 12". */
export function slDate(iso: string): string {
  const m = Number(iso.slice(5, 7))
  const d = Number(iso.slice(8, 10))
  return m >= 1 && m <= 12 && d >= 1 ? `${MONTHS[m - 1]} ${d}` : iso
}
/** "2G 3A" as a fan reads a line. */
export function lineOf(goals: number, assists: number): string {
  if (goals === 0 && assists === 0) return 'no points'
  return `${goals}G ${assists}A`
}

/** Games since his last goal, from the log (oldest first). Capped at the log length. */
export function goalless(log: readonly SlGame[]): { games: number; lastGoal?: SlGame } {
  let n = 0
  for (let i = log.length - 1; i >= 0; i--) {
    const g = log[i]!
    if (g.goals > 0) return { games: n, lastGoal: g }
    n++
  }
  return { games: n }
}

/** Is `birthplace` this city? "Kitchener, ON, CAN" / "Kitchener" vs "Kitchener". */
export function isHometown(birthplace: string | undefined, city: string): boolean {
  if (!birthplace || city.trim().length < 4) return false
  const first = birthplace.split(',')[0]!.trim().toLowerCase()
  return first === city.trim().toLowerCase()
}

/**
 * Every true story on the roster today, in a stable order. The career rolls
 * SPAWN_CHANCE on each in turn and tells the first that passes and the rate
 * rules allow.
 */
export function detectCandidates(w: SlWorld, st: StorylineState): SlCandidate[] {
  const out: SlCandidate[] = []
  const healthy = w.players.filter((p) => !p.injured && !p.busy)

  /* contract year: well off, or well over, last season's pace */
  if (w.seasonPct >= 20 && w.seasonPct <= 70) {
    for (const p of healthy) {
      if (p.group === 'G' || p.yearsRemaining !== 1 || p.age < 24 || p.gp < 15 || p.lastGp < 40) continue
      const now = ppg(p.goals + p.assists, p.gp)
      const before = ppg(p.lastPoints, p.lastGp)
      if (before >= 0.4 && now <= before * 0.62) {
        out.push({ kind: 'contractYear', playerIds: [p.id], variant: 'pressing', facts: contractFacts(p) })
      } else if (now >= 0.6 && now >= before * 1.3 && before > 0) {
        out.push({ kind: 'contractYear', playerIds: [p.id], variant: 'thriving', facts: contractFacts(p) })
      }
    }
  }

  /* a regular with no role: scratched or buried, and sore about it */
  if (w.seasonPct >= 12 && w.seasonPct <= 85) {
    for (const p of healthy) {
      if (p.age < 22 || p.expectedPpg < 0.35 && p.group !== 'G') continue
      const sore = p.scratchedWeight <= -6 || p.buriedWeight <= -4
      if (!sore || p.morale > 56 || !p.roleNote) continue
      // ("{gp} of {teamGames}" is only fair to a man who was here for all of them)
      if (st.arrivals.some((a) => a.playerId === p.id && a.year === w.year && a.day > 0)) continue
      out.push({
        kind: 'brokenRole', playerIds: [p.id],
        facts: { roleNote: lowerFirst(p.roleNote), gp: p.gp, teamGames: w.teamGames },
      })
    }
  }

  /* a veteran and a rookie, weeks on the same line */
  for (const pr of st.pairs) {
    if (pr.games < 10) continue
    const [vetId, kidId] = pr.key.split('|') as [string, string]
    const vet = healthy.find((p) => p.id === vetId)
    const kid = healthy.find((p) => p.id === kidId)
    if (!vet || !kid || kid.mentored) continue
    // Offered once per kid, ever: "let it happen on its own" is an answer.
    if (st.arcs.some((a) => a.kind === 'mentor' && a.playerIds[0] === kidId)) continue
    out.push({
      kind: 'mentor', playerIds: [kidId, vetId],
      facts: { games: pr.games, since: slDate(pr.since), unit: kid.group === 'D' ? 'pair' : 'line', tier: tierName(kid.evTier, kid.group) },
    })
  }

  /* a new arrival who has not found his game */
  for (const a of st.arrivals) {
    // In-season moves only: a summer signing (or a camp call) had time to settle.
    if (a.year !== w.year || a.day <= 0) continue
    const age = daysBetween(a.date, w.date)
    if (age < 7 || age > 50) continue
    const p = healthy.find((x) => x.id === a.playerId)
    if (!p || p.age < 23) continue
    const since = p.log.filter((g) => g.date >= a.date)
    if (since.length < 5) continue
    if (p.group === 'G') {
      const sv = since.reduce((n, g) => n + g.saves, 0)
      const sa = since.reduce((n, g) => n + g.shotsAgainst, 0)
      if (sa < 80 || sv / sa >= 0.89) continue
      out.push({ kind: 'homeMove', playerIds: [p.id], facts: { ...arrivalFacts(a), games: since.length, sv: svPct(sv, sa) } })
    } else {
      const pts = since.reduce((n, g) => n + g.goals + g.assists, 0)
      if (p.expectedPpg < 0.35 || pts > Math.floor(since.length * p.expectedPpg * 0.45)) continue
      out.push({ kind: 'homeMove', playerIds: [p.id], facts: { ...arrivalFacts(a), games: since.length, points: pts } })
    }
  }

  /* a scorer's drought turns into a press story */
  for (const p of healthy) {
    if (p.group === 'G' || p.expectedPpg < 0.55 || p.gp < 12) continue
    const d = goalless(p.log)
    if (d.games < 12 || !d.lastGoal) continue
    out.push({
      kind: 'slumpStory', playerIds: [p.id],
      facts: { games: d.games, lastDate: slDate(d.lastGoal.date), lastOpp: d.lastGoal.opp, goals: p.goals, gp: p.gp },
    })
  }

  /* a local kid in his hometown club's sweater */
  for (const a of st.arrivals) {
    const p = healthy.find((x) => x.id === a.playerId)
    if (!p || !isHometown(p.birthplace, w.teamCity)) continue
    if (st.arcs.some((s) => s.kind === 'hometownHero' && s.playerIds[0] === p.id)) continue
    if (daysBetween(a.date, w.date) > 120) continue
    out.push({ kind: 'hometownHero', playerIds: [p.id], facts: { ...arrivalFacts(a), city: w.teamCity } })
  }

  /* the crease: the starter is losing it on the numbers */
  if (w.seasonPct >= 15 && w.seasonPct <= 90) {
    const gs = healthy.filter((p) => p.group === 'G')
    const starter = gs.find((p) => p.isStarter)
    const backup = gs.filter((p) => !p.isStarter).sort((a, b) => b.gp - a.gp)[0]
    if (starter && backup && starter.gp >= 8 && backup.gp >= 4) {
      const recent = starter.log.slice(-6).filter((g) => g.shotsAgainst > 0)
      const rs = recent.reduce((n, g) => n + g.saves, 0)
      const ra = recent.reduce((n, g) => n + g.shotsAgainst, 0)
      const sSv = starter.shotsAgainst > 0 ? starter.saves / starter.shotsAgainst : 0
      const bSv = backup.shotsAgainst > 0 ? backup.saves / backup.shotsAgainst : 0
      if (recent.length >= 5 && ra > 0 && rs / ra < 0.89 && bSv >= sSv + 0.012) {
        out.push({
          kind: 'goalieControversy', playerIds: [starter.id, backup.id],
          facts: {
            starts: recent.length, recentSv: svPct(rs, ra),
            starterSv: svPct(starter.saves, starter.shotsAgainst), backupSv: svPct(backup.saves, backup.shotsAgainst),
            backupGp: backup.gp, starterGp: starter.gp,
          },
        })
      }
    }
  }
  return out
}

function lowerFirst(s: string): string {
  return s ? s[0]!.toLowerCase() + s.slice(1) : s
}
function contractFacts(p: SlPlayer): Record<string, string | number> {
  return {
    gp: p.gp, goals: p.goals, assists: p.assists, points: p.goals + p.assists,
    lastPoints: p.lastPoints, lastGp: p.lastGp, capHit: p.capHit, status: p.ufaNext ? 'unrestricted' : 'restricted',
  }
}
function arrivalFacts(a: StorylineArrival): Record<string, string | number> {
  return {
    arrived: slDate(a.date), how: a.how,
    ...(a.fromTeam ? { fromTeam: a.fromTeam } : {}),
    ...(a.fromCity ? { fromCity: a.fromCity } : {}),
  }
}
const ORD = ['', 'first', 'second', 'third', 'fourth']
export function tierName(tier: number | undefined, group: 'F' | 'D' | 'G'): string {
  const t = ORD[tier ?? 0]
  if (!t) return group === 'D' ? 'the same pair' : 'the same line'
  return group === 'D' ? `the ${t} pair` : `the ${t} line`
}

/* ─────────────────────────── options & effects ─────────────────────────── */

/**
 * What an answer does. Every field maps onto an existing lever; the career
 * runner applies them (storylineRunner.ts). No answer is a trap: the worst a
 * choice does is cost a little morale or a missed chance, and each one buys
 * something.
 */
export interface SlEffects {
  /** Subject's morale (points, 0–100 scale). */
  morale?: number
  /** The second man's morale (the veteran, the backup). */
  otherMorale?: number
  /** Subject's form (−5…5 scale). */
  form?: number
  /** Personality split: determined men (≥ 13) take the challenge one way, others another. */
  challenge?: { determinedForm: number; otherwiseMorale: number }
  /** Fatigue change (negative = rested). */
  fatigue?: number
  /** Room mood. */
  roomMorale?: number
  /** A dated memory on the subject's profile. */
  memory?: 'backed' | 'grievance'
  /** The agent holds an early-extension number (multiplier < 1) for the season. */
  extensionDiscount?: number
  /** Real roster acts on the subject. */
  act?: 'dress' | 'untouchable'
  /** The second man takes the net (goalie arcs). */
  otherStarter?: true
  /** Put him on the trade block, openly. */
  list?: true
  /** Make the veteran the rookie's mentor (the Development Center pairing). */
  mentorship?: true
}

export interface SlOption {
  id: string
  label: string
  effects: SlEffects
  /** The receipt. Slots as the scene. */
  outcome: string
  /** What the staff pick when the GM lets the scene lapse (exactly one per scene). */
  staffDefault?: true
}

/* ─────────────────────────── words ─────────────────────────── */

/** Slots every storyline text may use. */
export interface SlSlots {
  name: string
  last: string
  /** Second man. */
  name2: string
  last2: string
  coach: string
  agm: string
  writer: string
  outlet: string
  team: string
  city: string
  [k: string]: string
}

export function slotsFor(w: Pick<SlWorld, 'coach' | 'agm' | 'writer' | 'outlet' | 'teamName' | 'teamCity'>, a: SlPlayer | undefined, b: SlPlayer | undefined, facts: Record<string, string | number>): SlSlots {
  const s: SlSlots = {
    name: a?.name ?? 'He', last: a?.last ?? 'He',
    name2: b?.name ?? 'his teammate', last2: b?.last ?? 'his teammate',
    coach: w.coach, agm: w.agm, writer: w.writer, outlet: w.outlet, team: w.teamName, city: w.teamCity,
    lastPoss: possessive(a?.last ?? 'his'), last2Poss: possessive(b?.last ?? 'his'),
  }
  for (const [k, v] of Object.entries(facts)) s[k] = String(v)
  if (typeof facts.roleNote === 'string') s.RoleNote = facts.roleNote[0]!.toUpperCase() + facts.roleNote.slice(1)
  s.fromCityClause = typeof facts.fromCity === 'string' && facts.fromCity
    ? ` from ${facts.fromCity}`
    : typeof facts.fromTeam === 'string' && facts.fromTeam ? ` from the ${facts.fromTeam}` : ''
  // Nouns only: the number is already in the template ("{points} {pointsWord}").
  const noun = (n: number, one: string): string => (n === 1 ? one : `${one}s`)
  if (typeof facts.points === 'number') s.pointsWord = noun(facts.points, 'point')
  if (typeof facts.games === 'number') s.gamesWord = noun(facts.games, 'game')
  if (typeof facts.goals === 'number') s.goalsWord = noun(facts.goals, 'goal')
  if (typeof facts.lastPoints === 'number') s.lastPointsWord = noun(facts.lastPoints, 'point')
  if (typeof facts.status === 'string') s.aStatus = facts.status === 'unrestricted' ? 'an unrestricted' : 'a restricted'
  return s
}

/** One scene: who brings it, the pool of openings, the answers. */
export interface SlSceneDef {
  speaker: 'player' | 'agent' | 'press' | 'coach'
  /** Variants (text = scene, text2 = inbox headline). Conditions read `variant`. */
  pool: ContentVariant[]
  options: (facts: Record<string, string | number>, variant: string | undefined) => SlOption[]
}

const V = (id: string, text2: string, text: string, conditions?: ContentCtx): ContentVariant =>
  ({ id, text, text2, ...(conditions ? { conditions } : {}) })

export const STORYLINE_SCENES: Record<StorylineKind, SlSceneDef> = {
  contractYear: {
    speaker: 'agent',
    pool: [
      V('sl.cy.press.1', `{lastPoss} agent calls about the slump`,
        `{lastPoss} agent rings before the morning skate. "{points} {pointsWord} in {gp} games. He had {lastPoints} last year. You know what this is: it's the last year of his deal and he's squeezing the stick. ` +
        `I'm not asking for a number today. I'm asking whether he's got a future here, because he needs to hear it."`,
        { variant: 'pressing' }),
      V('sl.cy.press.2', `{name} is pressing in a contract year`,
        `{coach} closes the door. "{last} is gripping it. {points} {pointsWord} in {gp}, and every shift he's trying to win his next contract by himself. ` +
        `His agent's been on the phone to him twice a day. If you've got something to tell him about his future, now would help."`,
        { variant: 'pressing' }),
      V('sl.cy.press.3', `{lastPoss} contract year is getting heavy`,
        `{name} is {points} {pointsWord} into his walk year after {lastPoints} last season, and his agent wants a meeting. ` +
        `"He's {aStatus} free agent in the summer and he's playing like it. Every bad shift he thinks the number is going down. Tell me what you want me to tell him."`,
        { variant: 'pressing' }),
      V('sl.cy.thrive.1', `{lastPoss} agent: "The number is going up"`,
        `{lastPoss} agent doesn't waste the call. "{points} {pointsWord} in {gp} games, on a {capHit} deal that ends this year. Last season he had {lastPoints}. ` +
        `I'll be honest with you: every week we wait, the ask goes up. If you want to talk now, I'll take the call. If not, see you on July 1."`,
        { variant: 'thriving' }),
      V('sl.cy.thrive.2', `{name} is playing for his next deal`,
        `{name} has {points} {pointsWord} through {gp} games in the last year of his contract. He had {lastPoints} all last season. ` +
        `His agent sent a one-line email: "Happy to start talks whenever you are. The market will start them for us otherwise."`,
        { variant: 'thriving' }),
      V('sl.cy.thrive.3', `Contract-year heater: {name}`,
        `{agm} drops a note on your desk. "{last}: {points} {pointsWord} in {gp}, and he's {status} in the summer. ` +
        `His camp asked if we want to talk before it gets expensive. I said I'd ask you."`,
        { variant: 'thriving' }),
    ],
    options: (_f, variant) => variant === 'thriving'
      ? [
          { id: 'talkNow', label: `"Let's talk now, before July."`, effects: { morale: 5, extensionDiscount: 0.96 },
            outcome: `His agent will hold a number a little under market for the rest of the season. Open extension talks from his profile when you're ready.` },
          { id: 'wait', label: `"We'll talk in the summer."`, effects: { morale: -2 }, staffDefault: true,
            outcome: `"Your call," his agent says. "July 1 is a busy day." {last} keeps playing for his next contract, wherever it is.` },
        ]
      : [
          { id: 'future', label: `"Tell him he has a future here."`, effects: { morale: 6, form: 1, memory: 'backed', extensionDiscount: 0.95 },
            outcome: `{last} heard it from you, and his agent will take a slightly smaller number to get it done before the summer. Extension talks open from his profile.` },
          { id: 'play', label: `"The contract takes care of itself. He just plays."`, effects: { morale: 1 }, staffDefault: true,
            outcome: `Nothing promised, nothing taken away. {last} goes back to work with the same deal and the same question.` },
          { id: 'challenge', label: `"His next 20 games are his negotiation."`, effects: { challenge: { determinedForm: 1.5, otherwiseMorale: -4 } },
            outcome: `Put that way, it's a challenge. Some men answer one. Some men grip the stick harder.` },
        ],
  },

  brokenRole: {
    speaker: 'agent',
    pool: [
      V('sl.role.1', `{lastPoss} agent wants a role or a trade`,
        `{lastPoss} agent calls, polite and very clear. "{RoleNote}. He's played {gp} of {teamGames}. ` +
        `He's not asking for the first power play. He's asking to play. If there's no role for him here, help us find one somewhere else."`),
      V('sl.role.2', `{name} is tired of watching`,
        `{name} catches you in the corridor after practice. "{RoleNote}. I've been a good soldier. ` +
        `Either I'm in your plans or I'm not, and if I'm not, I'd rather go play somewhere."`),
      V('sl.role.3', `{lastPoss} camp asks where he stands`,
        `{agm} has {lastPoss} agent on hold. "His camp's line is simple: {roleNote}, {gp} games played out of {teamGames}. They want to know if that's the plan. ` +
        `I told him you'd decide. He mentioned the word trade twice."`),
    ],
    options: () => [
      { id: 'role', label: `"He's back in the lineup tomorrow."`, effects: { act: 'dress', morale: 6, form: 0.5 },
        outcome: `{last} dresses next game. What happens after that is up to him and {coach}.` },
      { id: 'shop', label: `"We'll find him a fit elsewhere."`, effects: { list: true, morale: 3 },
        outcome: `{last} goes on the trade block, openly. His agent will make his own calls too.` },
      { id: 'earn', label: `"Nobody's owed a sweater. He earns it."`, effects: { morale: -2, roomMorale: 1 }, staffDefault: true,
        outcome: `It's the answer he expected. The room hears that minutes are earned here, and {last} has to go earn them.` },
    ],
  },

  mentor: {
    speaker: 'coach',
    pool: [
      V('sl.mentor.1', `{last2} and {last}: {games} games together`,
        `{coach} has an idea. "{name2} and {name} have been together for {games} games, since {since}. ` +
        `I'd like to make it formal: video together, rooming on the road, {last2} gets to tell him the things I can't."`),
      V('sl.mentor.2', `A mentor for {name}?`,
        `{games} games now, {name2} beside the rookie since {since}. {coach} thinks it should be more than a {unit}. ` +
        `"{last2} has seen everything this league does to a young player. Let him take {last} under his wing."`),
      V('sl.mentor.3', `{last2} could take {last} under his wing`,
        `{agm} passes on a suggestion from {coach}: {name2}, who has skated with {name} for {games} games, as the kid's mentor. ` +
        `"Veterans like being asked. Kids like being looked after. Worst case, nothing changes."`),
    ],
    options: () => [
      { id: 'formal', label: `"Make it official."`, effects: { mentorship: true, morale: 3, otherMorale: 5 },
        outcome: `{name2} takes {name} under his wing. The development staff will see whether it shows up in his game.` },
      { id: 'natural', label: `"Let it happen on its own."`, effects: { morale: 1 }, staffDefault: true,
        outcome: `No titles. If {last2} looks after the kid, he does it because he wants to.` },
    ],
  },

  homeMove: {
    speaker: 'player',
    pool: [
      V('sl.move.1', `{name} asks for a minute`,
        `{name} knocks on the office door. Since the {how} on {arrived}{fromCityClause} he's played {games} games here, and it shows. ` +
        `"I'm living out of a bag. Half my stuff is still in boxes. I'm not making excuses, I just need my feet under me."`),
      V('sl.move.2', `{name} hasn't found his feet yet`,
        `{coach} brings it up first. "{last} came in on {arrived}{fromCityClause} and he's still not settled. {games} games and he looks like he's thinking about everything except hockey. ` +
        `He asked me if he could have a couple of days to sort his life out."`),
      V('sl.move.3', `{lastPoss} move is catching up with him`,
        `{agm} has heard from {lastPoss} agent: the move{fromCityClause} happened in a day and nothing off the ice is sorted yet. ` +
        `{games} games since {arrived}, and the numbers say what the agent is too polite to.`),
    ],
    options: () => [
      { id: 'days', label: `"Take two days. Get settled."`, effects: { fatigue: -15, form: 1.5, morale: 5 },
        outcome: `{last} is excused from practice for two days. He comes back rested and with an address.` },
      { id: 'help', label: `"The club will handle the move."`, effects: { form: 1, morale: 4 }, staffDefault: true,
        outcome: `Hockey operations takes the house hunt and the paperwork off his plate. He goes straight to the rink.` },
      { id: 'ice', label: `"We need you on the ice. The rest can wait."`, effects: { challenge: { determinedForm: 1, otherwiseMorale: -3 } },
        outcome: `He nods. Whether the boxes wait as well as he does is another question.` },
    ],
  },

  slumpStory: {
    speaker: 'press',
    pool: [
      V('sl.slump.1', `{writer} asks about {last}`,
        `{writer} of {outlet} catches you outside the room. "{name} hasn't scored in {games} games. His last goal was {lastDate} against {lastOpp}. ` +
        `Is his spot safe? What are you telling him?"`),
      V('sl.slump.2', `The drought is a story now: {name}`,
        `It's the first question at the availability. "{games} games without a goal for {last}, {goals} {goalsWord} in {gp} this season. ` +
        `Does he need a night in the press box to clear his head?" {writer} has the recorder out.`),
      V('sl.slump.3', `{outlet} on {lastPoss} drought`,
        `{outlet} ran the number this morning: {games} straight without a goal for {name}, the last one {lastDate} against {lastOpp}. ` +
        `{writer} wants a comment from you before it goes in tomorrow's notebook.`),
    ],
    options: () => [
      { id: 'back', label: `"He's our guy. He'll score, and he'll score a lot."`, effects: { morale: 5, form: 0.5, memory: 'backed' },
        outcome: `It runs word for word in {outlet}. {last} read it.` },
      { id: 'challenge', label: `"He knows he has to be better. So does everybody in that room."`, effects: { challenge: { determinedForm: 1.5, otherwiseMorale: -3 } },
        outcome: `The quote is the headline. {last} won't need anyone to read it to him.` },
      { id: 'deflect', label: `"I'm not talking about one player. We win and lose together."`, effects: { roomMorale: 1 }, staffDefault: true,
        outcome: `{writer} writes that the club wouldn't single him out. The room noticed that too.` },
    ],
  },

  hometownHero: {
    speaker: 'press',
    pool: [
      V('sl.home.1', `{name} comes home`,
        `{name} grew up in {city}, and now he plays here. {outlet} wants to know how you'll handle his first home game. ` +
        `"Half of {city} is going to want a ticket," {writer} says. "Is it a homecoming, or just another game?"`),
      V('sl.home.2', `A {city} kid in a {team} sweater`,
        `The phones lit up when {name} signed: a {city} kid, back in his hometown. Tickets for his first home game are moving. ` +
        `Marketing wants a pregame introduction. {coach} wants a normal night. They both want your call.`),
      V('sl.home.3', `{city} wants to see {last}`,
        `{agm} forwards a request from the business side: {name}, born in {city}, plays his first home game for {team} soon, and they'd like to make an occasion of it. ` +
        `"The kid hasn't said a word about it. Doesn't mean it isn't on his mind."`),
    ],
    options: () => [
      { id: 'spotlight', label: `"Give him the night. Introduce him before the anthem."`, effects: { morale: 6 },
        outcome: `He'll get the pregame introduction. The building will be loud, and every touch he makes will be noticed.` },
      { id: 'lowkey', label: `"Let him settle in. It's one game of eighty-two."`, effects: { morale: 2, form: 0.5 }, staffDefault: true,
        outcome: `No ceremony. {last} gets a quiet first night at home, or as quiet as {city} lets it be.` },
    ],
  },

  goalieControversy: {
    speaker: 'coach',
    pool: [
      V('sl.crease.1', `{coach} wants to talk about the crease`,
        `{coach} has the save numbers on a sheet of paper. "{name} is at {recentSv} over his last {starts}. {name2} is at {backupSv} on the year in {backupGp} games. ` +
        `The room knows who's playing better. I need to know who you want in there."`),
      V('sl.crease.2', `Who's the starter? {last} or {last2}`,
        `{writer} asked at the morning skate and it's in {outlet} by lunch. Who gets the net, {name} at {recentSv} in his last {starts} appearances or {name2} at {backupSv} on the season? ` +
        `{coach} would like the answer from you before the next game.`),
      V('sl.crease.3', `{lastPoss} grip on the net is slipping`,
        `{agm} isn't one for drama, but he flags it anyway. "{last}: {recentSv} over {starts}. {last2}: {backupSv} in {backupGp} appearances. ` +
        `Goalies feel it when the net's in question. Make the call or the room will make it for you."`),
    ],
    options: () => [
      { id: 'ride', label: `"{last} is our starter. We ride him."`, effects: { morale: 5, otherMorale: -2 }, staffDefault: true,
        outcome: `{last} keeps the net, with the club behind him. {last2} goes back to waiting.` },
      { id: 'switch', label: `"{last2} has earned the net."`, effects: { otherStarter: true, morale: -3, otherMorale: 6 },
        outcome: `{name2} starts next game. {last} is the backup until he takes it back.` },
    ],
  },
}

/** Render a scene for an arc. Picks fresh (no-repeat ledger), most specific first. */
export function renderScene(
  kind: StorylineKind,
  variant: string | undefined,
  slots: SlSlots,
  rng: Rng,
  ledger: ContentUse[],
  year: number,
): { id: string; headline: string; text: string } | null {
  const def = STORYLINE_SCENES[kind]
  const v = selectVariant({ pool: def.pool, ctx: { ...(variant ? { variant } : {}) }, rng, ledger, year })
  if (!v) return null
  return { id: v.id, text: renderTemplate(v.text, slots), headline: renderTemplate(v.text2 ?? '', slots) }
}

export function renderOption(o: SlOption, slots: SlSlots): SlOption {
  return { ...o, label: renderTemplate(o.label, slots), outcome: renderTemplate(o.outcome, slots) }
}

/* ─────────────────────────── callbacks ─────────────────────────── */

/** What happened since the answer, for the callback beat. */
export interface SlSince {
  /** Subject's games / goals / assists since the answer. */
  gp: number
  goals: number
  assists: number
  saves: number
  shotsAgainst: number
  /** Team games since. */
  teamGames: number
  /** The second man's line since (goalie arcs). */
  other?: { gp: number; saves: number; shotsAgainst: number }
  /** Subject still on the club. */
  stillHere: boolean
  /** Where he went, when he left. */
  leftFor?: string
  /** Subject's season development direction now. */
  devTrend: number
  /** First home game for the club (hometown): that night. */
  homeNight?: SlGame
  /** Scored since the answer (slump): the game. */
  firstGoal?: SlGame
  /** Who starts in goal now. */
  starterId?: string
}

/** The callback pools: one beat each, quoting the answer and the date. */
const CALLBACK: Record<string, ContentVariant[]> = {
  // ── contract year ──
  'contractYear.up': [
    V('sl.cb.cy.up.1', `{name} since {your} answer: {sinceLine}`,
      `On {choiceDate} {you} told {lastPoss} camp: {quote} Since then he has {sinceLine} in {sinceGp} games. Whatever the next contract says, he's earning it.`),
    V('sl.cb.cy.up.2', `{last} answers the contract question`,
      `{sinceLine} in {sinceGp} games since {choiceDate}, when {you} said {quote} That's a good stretch to take into contract talks.`),
  ],
  'contractYear.down': [
    V('sl.cb.cy.down.1', `{last} is still pressing`,
      `It's been {sinceGp} games since {you} told his camp {quote} on {choiceDate}. {name} has {sinceLine} in them. The summer is going to be an interesting conversation.`),
    V('sl.cb.cy.down.2', `No relief yet for {name}`,
      `{sinceLine} in {sinceGp} games since {choiceDate}. {Your} words to his agent that day: {quote} {last} is still waiting for the season to turn.`),
  ],
  // ── broken role ──
  'brokenRole.playing': [
    V('sl.cb.role.play.1', `{name} is playing again`,
      `{last} has dressed for {sinceGp} of the last {sinceTeamGames} since {choiceDate}, with {sinceLine}. His agent hasn't called back, which in that business is a thank-you.`),
    V('sl.cb.role.play.2', `{lastPoss} role, three weeks on`,
      `{sinceGp} games in the lineup out of {sinceTeamGames} since {you} answered his camp on {choiceDate}: {quote} {sinceLine} so far. The trade talk has gone quiet.`),
  ],
  'brokenRole.sitting': [
    V('sl.cb.role.sit.1', `{name} is still watching`,
      `Since {choiceDate}, {last} has dressed {sinceGp} times in {sinceTeamGames} games. {You} said {quote} His agent is keeping a list of who calls him.`),
    V('sl.cb.role.sit.2', `{lastPoss} camp is counting games`,
      `{sinceGp} of {sinceTeamGames} since {choiceDate}. That's what {name} has played since {you} gave his agent {your} answer: {quote}`),
  ],
  'brokenRole.gone': [
    V('sl.cb.role.gone.1', `{name} gets his fresh start`,
      `{name} is a member of the {leftFor} now. He asked for a role on {startedDate}; he'll get one somewhere else.`),
    V('sl.cb.role.gone.2', `{last} moves on to {leftFor}`,
      `{name} asked for a role on {startedDate}. He plays for the {leftFor} now, and his agent's last message to {agm} was two words: "Thanks, everybody."`),
  ],
  // ── mentor ──
  'mentor.formal': [
    V('sl.cb.mentor.f.1', `{last2} and {last}: how the mentorship is going`,
      `{sinceGp} games since {you} made {name2} his mentor on {choiceDate}: {name} has {sinceLine}, and the development staff {devClause}. {last2} has been in a good mood all month.`),
    V('sl.cb.mentor.f.2', `The kid and the veteran, a month on`,
      `Since {choiceDate}, {name} has {sinceLine} in {sinceGp} games with {name2} looking after him. The development staff {devClause}.`),
  ],
  'mentor.natural': [
    V('sl.cb.mentor.n.1', `{name}, a month on`,
      `{You} left {name2} and {name} to work it out on their own on {choiceDate}. The rookie has {sinceLine} in {sinceGp} games since, and the development staff {devClause}.`),
    V('sl.cb.mentor.n.2', `No title, same {unit}?`,
      `{sinceGp} games since {choiceDate}, when {you} passed on a formal mentorship. {name} has {sinceLine}, and the development staff {devClause}.`),
  ],
  // ── home move ──
  'homeMove.better': [
    V('sl.cb.move.b.1', `{name} has found his feet`,
      `{sinceLine} in {sinceGp} games since {choiceDate}, when {you} told him {quote} {last} looks like the player the club {howVerb}.`),
    V('sl.cb.move.b.2', `{lastPoss} game has caught up with the move`,
      `{name} has {sinceLine} in {sinceGp} games since {choiceDate}, which is closer to what the club {howVerb} him for.`),
  ],
  'homeMove.same': [
    V('sl.cb.move.s.1', `{name} is still finding his way`,
      `{sinceLine} in {sinceGp} games since {choiceDate}. {You} told him {quote} The production hasn't followed yet.`),
    V('sl.cb.move.s.2', `{last} is still looking for his game`,
      `{sinceGp} games since {choiceDate} and {name} has {sinceLine}. {coach} says the work is there and the bounces aren't.`),
  ],
  'homeMove.betterGoalie': [
    V('sl.cb.move.bg.1', `{name} has found his feet`,
      `He's stopped {sinceSv} in {sinceGp} games since {choiceDate}, when {you} told him {quote} {last} looks like the goalie the club {howVerb}.`),
    V('sl.cb.move.bg.2', `{lastPoss} game has caught up with the move`,
      `{name} is at {sinceSv} in {sinceGp} games since {choiceDate}, which is closer to what the club {howVerb} him for.`),
  ],
  'homeMove.sameGoalie': [
    V('sl.cb.move.sg.1', `{name} is still finding his way`,
      `{name} is at {sinceSv} in {sinceGp} games since {choiceDate}. {You} told him {quote} The saves haven't followed yet.`),
    V('sl.cb.move.sg.2', `{last} is still looking for his game`,
      `{sinceGp} games since {choiceDate} and {name} is at {sinceSv}. {coach} says the work is there.`),
  ],
  // ── slump ──
  'slumpStory.scored': [
    V('sl.cb.slump.s.1', `{name} ends the drought`,
      `{last} scored on {goalDate} against {goalOpp}, his first in {droughtTotal} games. On {choiceDate} {you} told {outlet}: {quote} {writer} printed both.`),
    V('sl.cb.slump.s.2', `{droughtTotal} games, and then a goal: {name}`,
      `It finally went in for {name} on {goalDate} against {goalOpp}. {writer} closed his notebook with {your} line from {choiceDate}: {quote}`),
  ],
  'slumpStory.dry': [
    V('sl.cb.slump.d.1', `Still no goal for {name}`,
      `{droughtTotal} games now. {outlet} reran what {you} said on {choiceDate}: {quote} {last} has {sinceLine} in {sinceGp} games since.`),
    V('sl.cb.slump.d.2', `{outlet} quotes {you} back on {last}`,
      `"On {choiceDate} {gmTitle} told us {quoteBare}" {writer} wrote this morning. {name} hasn't scored since. That's {droughtTotal} games.`),
  ],
  // ── hometown ──
  'hometownHero.big': [
    V('sl.cb.home.big.1', `{name} comes home with {nightLine}`,
      `{nightLine} against {nightOpp} in his first home game for {team}. {city} got the night it wanted, and {last} got the puck.`),
    V('sl.cb.home.big.2', `A homecoming in {city}: {nightLine} for {last}`,
      `{name} played his first home game for his hometown club and finished with {nightLine} against {nightOpp}. {writer} called it the loudest the building has been all year.`),
  ],
  'hometownHero.quiet': [
    V('sl.cb.home.q.1', `{lastPoss} first home game`,
      `No points for {name} against {nightOpp} in his first home game for {team}. {coach} said the kid had the jitters, and that {city} will see better.`),
    V('sl.cb.home.q.2', `A quiet homecoming for {name}`,
      `{name} was held off the scoresheet in his first home game in {city}, a {nightScore} night against {nightOpp}. There are forty more at home.`),
  ],
  // ── crease ──
  'goalieControversy.held': [
    V('sl.cb.crease.held.1', `{last} keeps the net`,
      `Since {choiceDate}, {name} is at {sinceSv} in {sinceGp} games. {You} said {quote} The question has gone away.`),
    V('sl.cb.crease.held.2', `The crease has settled: {name}`,
      `{sinceSv} in {sinceGp} games since {you} answered {coach} on {choiceDate}. {last} is the starter, and nobody is asking any more.`),
  ],
  'goalieControversy.switched': [
    V('sl.cb.crease.sw.1', `{last2} has kept the net`,
      `{name2} is at {otherSv} in {otherGp} games since {choiceDate}, when {you} told {coach} {quote} {last} has played {sinceGp} since, and the crease belongs to {last2} for now.`),
    V('sl.cb.crease.sw.2', `The switch to {last2}, two weeks on`,
      `Since {choiceDate}: {last2} {otherSv} in {otherGp}, {last} {sinceSv} in {sinceGp}. {Your} call that day was {quote} Nobody in the room is arguing with it.`),
  ],
  'goalieControversy.open': [
    V('sl.cb.crease.open.1', `The crease question is back`,
      `{name} is at {sinceSv} in {sinceGp} games since {choiceDate}. {name2} is at {otherSv}. {You} told {coach} {quote} {writer} has started asking again.`),
    V('sl.cb.crease.open.2', `{last} and {last2}, two weeks on`,
      `Since {choiceDate}: {last} {sinceSv} in {sinceGp}, {last2} {otherSv} in {otherGp}. {Your} call that day was {quote} The numbers haven't settled it.`),
  ],
}

/** All storyline pools, for audits and tests. */
export function allStorylinePools(): ContentVariant[] {
  return [...Object.values(STORYLINE_SCENES).flatMap((d) => d.pool), ...Object.values(CALLBACK).flat()]
}
export const CALLBACK_POOLS = CALLBACK

/** Ready for the callback beat today? */
export function callbackDue(arc: Storyline, since: SlSince): boolean {
  if (arc.status !== 'running') return false
  if (!since.stillHere) return true
  switch (arc.kind) {
    case 'hometownHero': return !!since.homeNight
    case 'slumpStory': return !!since.firstGoal || since.gp >= CALLBACK_GAMES.slumpStory
    case 'brokenRole': return since.teamGames >= CALLBACK_GAMES.brokenRole
    case 'goalieControversy': return since.teamGames >= CALLBACK_GAMES.goalieControversy
    default: return since.gp >= CALLBACK_GAMES[arc.kind]
  }
}

/**
 * Pick the callback branch and its extra slots from what happened since.
 * Returns null when the arc ends without a beat (he left before it mattered).
 */
export function callbackBranch(arc: Storyline, since: SlSince, subject: SlPlayer | undefined): { key: string; slots: Record<string, string> } | null {
  const sinceLine = lineOf(since.goals, since.assists)
  const base: Record<string, string> = {
    sinceLine, sinceGp: String(since.gp), sinceTeamGames: String(since.teamGames),
    choiceDate: slDate(arc.choiceDate ?? arc.startedDate), startedDate: slDate(arc.startedDate),
    quote: quoteOf(arc.choiceLabel), quoteBare: bareQuote(arc.choiceLabel),
    sinceSv: svPct(since.saves, since.shotsAgainst),
    devClause: since.devTrend > 0 ? 'have him trending up' : since.devTrend < 0 ? 'say he has levelled off' : 'say he is holding his own',
  }
  const ppgNow = since.gp > 0 ? (since.goals + since.assists) / since.gp : 0
  switch (arc.kind) {
    case 'contractYear': {
      if (!since.stillHere) return null
      const before = Number(arc.facts.points) / Math.max(1, Number(arc.facts.gp))
      const up = arc.variant === 'thriving' ? ppgNow >= before * 0.8 : ppgNow >= before * 1.4 && ppgNow >= 0.4
      return { key: up ? 'contractYear.up' : 'contractYear.down', slots: base }
    }
    case 'brokenRole': {
      if (!since.stillHere) return since.leftFor ? { key: 'brokenRole.gone', slots: { ...base, leftFor: since.leftFor } } : null
      return { key: since.gp >= Math.ceil(since.teamGames * 0.6) ? 'brokenRole.playing' : 'brokenRole.sitting', slots: base }
    }
    case 'mentor':
      if (!since.stillHere) return null
      // made official and not in place any more (traded, or it never took): nothing to report on
      if (arc.choice === 'formal' && !subject?.mentored) return null
      return { key: arc.choice === 'formal' ? 'mentor.formal' : 'mentor.natural', slots: base }
    case 'homeMove': {
      if (!since.stillHere) return null
      const exp = subject?.expectedPpg ?? 0.5
      const better = subject?.group === 'G'
        ? since.shotsAgainst > 0 && since.saves / since.shotsAgainst >= 0.905
        : ppgNow >= exp * 0.75
      return { key: `${better ? 'homeMove.better' : 'homeMove.same'}${subject?.group === 'G' ? 'Goalie' : ''}`, slots: { ...base, howVerb: arc.facts.how === 'trade' ? 'traded for' : 'signed' } }
    }
    case 'slumpStory': {
      if (!since.stillHere) return null
      const pre = Number(arc.facts.games)
      if (since.firstGoal) {
        const gamesBefore = since.gp // games since answer including the goal game
        return { key: 'slumpStory.scored', slots: { ...base, goalDate: slDate(since.firstGoal.date), goalOpp: since.firstGoal.opp, droughtTotal: String(pre + Math.max(0, gamesBefore - 1)) } }
      }
      return { key: 'slumpStory.dry', slots: { ...base, droughtTotal: String(pre + since.gp) } }
    }
    case 'hometownHero': {
      if (!since.stillHere || !since.homeNight) return null
      const n = since.homeNight
      const pts = n.goals + n.assists
      return {
        key: pts > 0 ? 'hometownHero.big' : 'hometownHero.quiet',
        slots: { ...base, nightLine: lineOf(n.goals, n.assists), nightOpp: n.opp, nightScore: `${n.gf}–${n.ga}` },
      }
    }
    case 'goalieControversy': {
      if (!since.stillHere) return null
      const o = since.other ?? { gp: 0, saves: 0, shotsAgainst: 0 }
      const mine = since.shotsAgainst > 0 ? since.saves / since.shotsAgainst : 0
      const theirs = o.shotsAgainst > 0 ? o.saves / o.shotsAgainst : 0
      const slots = { ...base, otherSv: svPct(o.saves, o.shotsAgainst), otherGp: String(o.gp) }
      // a man who hasn't played since has no numbers to compare
      if (since.shotsAgainst === 0 || o.shotsAgainst === 0) return null
      if (arc.choice === 'switch') {
        const kept = since.starterId === arc.playerIds[1] && theirs >= 0.895
        return { key: kept ? 'goalieControversy.switched' : 'goalieControversy.open', slots }
      }
      const settled = since.starterId === arc.playerIds[0] && mine >= 0.905 && mine >= theirs - 0.005
      return { key: settled ? 'goalieControversy.held' : 'goalieControversy.open', slots }
    }
  }
}

/** The GM's words, as the callback quotes them: "“He's our guy.”" with closing period handled. */
function quoteOf(label: string | undefined): string {
  if (!label) return `nothing on the record.`
  const t = label.trim()
  return /[.!?]["”]$/.test(t) ? t : `${t}.`
}
/** The words without the outer quotes, ending in a period and closing quote, for nesting in a quote. */
function bareQuote(label: string | undefined): string {
  if (!label) return `nothing.”`
  const inner = label.trim().replace(/^["“]/, '').replace(/["”]$/, '')
  return `‘${inner.replace(/[.!?]$/, '')}.’`
}

export function renderCallback(key: string, slots: Record<string, string>, rng: Rng, ledger: ContentUse[], year: number): { id: string; headline: string; text: string } | null {
  const pool = CALLBACK[key]
  if (!pool) return null
  const v = selectVariant({ pool, ctx: {}, rng, ledger, year })
  if (!v) return null
  return { id: v.id, text: renderTemplate(v.text, slots), headline: renderTemplate(v.text2 ?? '', slots) }
}

/* ─────────────────────────── view ─────────────────────────── */

export interface StorylineView {
  id: string
  kind: StorylineKind | 'feud'
  /** Short label: "Contract year", "Goalie controversy". */
  label: string
  /** One-line title naming who it is about. */
  title: string
  players: Array<{ playerId: string; name: string }>
  status: StorylineStatus
  /** The scene on the desk is waiting for the GM. */
  awaitingAnswer: boolean
  interactionId?: string
  /** Whose thread the talk is in, while it waits. */
  threadId?: string
  startedDate: string
  /** Newest last. */
  beats: Array<{ date: string; headline: string; text: string }>
  resolution?: string
}

export const STORYLINE_LABEL: Record<StorylineKind | 'feud', string> = {
  contractYear: 'Contract year',
  brokenRole: 'Wants a role',
  mentor: 'Mentor and rookie',
  homeMove: 'New in town',
  slumpStory: 'Slump in the papers',
  hometownHero: 'Hometown kid',
  goalieControversy: 'The crease',
  feud: 'Room feud',
}
