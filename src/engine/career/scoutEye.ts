/**
 * THE SCOUT'S EYE — why two scouts who watched the same kid come home with
 * different numbers (docs/SCOUTING-AUDIT.md, gap 1).
 *
 * Every scout has a seeded, stable way of watching hockey: one trait he pays
 * for (skating, compete, hockey sense, size, or the hands), one he does not
 * trust, and a home patch he knows best. His lean on a prospect is the kid's
 * TRUE tools filtered through that eye: a skating scout is high on the kid
 * whose skating is the best part of his game and cold on the one who can't
 * get around the ice; a scout who doesn't buy size marks down the big body
 * the rest of the room likes. Disagreement therefore comes from the player
 * (his real shape) meeting the man (his real taste), not from a dice roll.
 * A small judgment-scaled misread remains (a weak scout sees less clearly),
 * bounded well under the eye term.
 *
 * The same lean drives every scout read in the game: his own draft board, the
 * war-room tilts, the multi-scout panel on a profile, and the one-line reason
 * he gives for where he has the kid. PURE and deterministic: hash(scout id),
 * hash(scout id + player id), the player's ratings. Lines follow the
 * game-writing skill: claims are true by construction (a "strength" line only
 * fires when that trait is above the kid's own average, by a margin).
 */
import type { Player } from '@domain'
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderTemplate } from '@engine/story/contentEngine'
import { pickStable, stableSeed } from '@engine/story/prose'
import { canonicalLeagueKey } from '@engine/league/leagueStrength'

export type EyeLens = 'skating' | 'compete' | 'sense' | 'size' | 'skill'
export const EYE_LENSES: readonly EyeLens[] = ['skating', 'compete', 'sense', 'size', 'skill']

export type ScoutRegion = 'Canada' | 'USA' | 'Sweden' | 'Finland' | 'Russia' | 'Czechia & Slovakia' | 'Central Europe'
export const SCOUT_REGIONS: readonly ScoutRegion[] = ['Canada', 'USA', 'Sweden', 'Finland', 'Russia', 'Czechia & Slovakia', 'Central Europe']

/** The parts of a staff member the eye is built from (StaffMember fits). */
export interface EyeScout {
  id: string
  judgment: number
  specialty?: string
  attributes?: { judgingPlayers?: number; judgingPotential?: number }
}

export interface ScoutEye {
  scoutId: string
  /** Emphasis per trait: +1 he pays for it, negative he doesn't trust it. */
  weights: Record<EyeLens, number>
  loves: EyeLens
  doubts: EyeLens
  home: ScoutRegion
  /** 0..1, how far his read can wander off what he saw (judgment-scaled). */
  misread: number
}

/** Value-point caps (the draft board's own currency; ~15 points spans the first round). */
export const EYE_LEAN_CAP = 8
export const HOME_BONUS = 2.5
const MISREAD_MAX = 2.5
const LENS_SCALE = 0.2
/** A trait must sit this far off the kid's own average before a line names it. */
const REASON_MARGIN = 4

const h01 = (key: string): number => (stableSeed(key) % 10000) / 10000

/* ─────────────────────────── the eye ─────────────────────────── */

function specialtyLeans(spec: string): { loves: EyeLens[]; doubts: EyeLens[]; flat: boolean } {
  const s = spec.toLowerCase()
  if (s.includes('defen')) return { loves: ['sense', 'compete'], doubts: ['skill', 'skating'], flat: false }
  if (s.includes('goalt')) return { loves: ['sense', 'size'], doubts: ['skill'], flat: false }
  if (s.includes('prospect') || s.includes('college')) return { loves: ['skill', 'skating'], doubts: ['size', 'compete'], flat: false }
  if (s.includes('europe')) return { loves: ['skill', 'sense'], doubts: ['size', 'compete'], flat: false }
  if (s.includes('analytic')) return { loves: ['sense'], doubts: ['size'], flat: true }
  return { loves: [...EYE_LENSES], doubts: [...EYE_LENSES], flat: false }
}

const NATION_REGION: Record<string, ScoutRegion> = {
  'Canada': 'Canada', 'United States': 'USA', 'USA': 'USA', 'Sweden': 'Sweden', 'Finland': 'Finland',
  'Russia': 'Russia', 'Belarus': 'Russia', 'Kazakhstan': 'Russia',
  'Czechia': 'Czechia & Slovakia', 'Czech Republic': 'Czechia & Slovakia', 'Slovakia': 'Czechia & Slovakia',
  'Switzerland': 'Central Europe', 'Germany': 'Central Europe', 'Austria': 'Central Europe', 'Latvia': 'Central Europe',
  'Denmark': 'Central Europe', 'Norway': 'Central Europe', 'France': 'Central Europe', 'Slovenia': 'Central Europe',
}

const LEAGUE_REGION: Record<string, ScoutRegion> = {
  OHL: 'Canada', WHL: 'Canada', QMJHL: 'Canada', BCHL: 'Canada',
  USHL: 'USA', NTDP: 'USA', NCAA: 'USA', NAHL: 'USA',
  SHL: 'Sweden', J20: 'Sweden', ALLSVENSKAN: 'Sweden',
  LIIGA: 'Finland', MESTIS: 'Finland', U20SM: 'Finland',
  KHL: 'Russia', VHL: 'Russia', MHL: 'Russia',
  EXTRALIGA: 'Czechia & Slovakia', CZEJR: 'Czechia & Slovakia', SVKJR: 'Czechia & Slovakia',
  DEL: 'Central Europe', NL: 'Central Europe', DNL: 'Central Europe',
}

/** The patch a player plays in: his league first, his passport second. */
export function regionOf(leagueAbbr?: string, nationality?: string): ScoutRegion | null {
  if (leagueAbbr) {
    const r = LEAGUE_REGION[canonicalLeagueKey(leagueAbbr, leagueAbbr)]
    if (r) return r
  }
  if (nationality) return NATION_REGION[nationality] ?? null
  return null
}

/** A scout's eye: seeded from his id, steered by his specialty and home nation. */
export function scoutEyeOf(scout: EyeScout, specialtyNation?: string): ScoutEye {
  const id = scout.id
  const lean = specialtyLeans(scout.specialty ?? '')
  const loves = lean.loves[Math.floor(h01(`${id}:eye:love`) * lean.loves.length)] ?? 'skating'
  const doubtPool = lean.doubts.filter((l) => l !== loves)
  const doubts = doubtPool[Math.floor(h01(`${id}:eye:doubt`) * doubtPool.length)] ?? (loves === 'size' ? 'skill' : 'size')
  const weights = {} as Record<EyeLens, number>
  for (const l of EYE_LENSES) {
    if (l === loves) weights[l] = 1
    else if (l === doubts) weights[l] = -0.8
    else weights[l] = Math.round((h01(`${id}:eye:${l}`) * 0.6 - 0.3) * 100) / 100
  }
  if (lean.flat) for (const l of EYE_LENSES) weights[l] = Math.round(weights[l] * 0.5 * 100) / 100
  const homeNation = specialtyNation ? NATION_REGION[specialtyNation] : undefined
  // Most scouts in a North American front office came up through Canadian junior.
  const roll = h01(`${id}:eye:home`)
  const home: ScoutRegion = homeNation
    ?? (roll < 0.34 ? 'Canada' : roll < 0.52 ? 'USA' : roll < 0.64 ? 'Sweden' : roll < 0.74 ? 'Finland' : roll < 0.84 ? 'Russia' : roll < 0.93 ? 'Czechia & Slovakia' : 'Central Europe')
  // Judgment sets the misread; a real "judging potential" grade (1–20) sharpens it a little more.
  const jp = scout.attributes?.judgingPotential
  const sharp = jp !== undefined ? Math.max(0, Math.min(1, (jp - 1) / 19)) : null
  const base = 1 - Math.max(0, Math.min(100, scout.judgment)) / 100
  const misread = Math.round((sharp === null ? base : base * 0.7 + (1 - sharp) * 0.3) * 100) / 100
  return { scoutId: id, weights, loves, doubts, home, misread: lean.flat ? misread * 0.6 : misread }
}

/* ─────────────────────────── the player ─────────────────────────── */

const avg = (...xs: number[]): number => xs.reduce((s, x) => s + x, 0) / Math.max(1, xs.length)

/** His tools, one number per trait, from his TRUE current ratings (what a scout sees on the ice). */
export function playerTraits(p: Player): Record<EyeLens, number> {
  const r = p.ratings
  const ph = r.physical
  const sizeFromCm = p.heightCm !== undefined ? Math.max(20, Math.min(95, 20 + (p.heightCm - 170) * 2.4)) : null
  const size = sizeFromCm !== null ? sizeFromCm * 0.6 + ph.strength * 0.4 : ph.height * 0.6 + ph.strength * 0.4
  if (p.position === 'G' && r.goalie) {
    const g = r.goalie
    return {
      skating: avg(g.recovery, ph.agility),
      compete: avg(r.mental.composure, r.mental.workRate),
      sense: avg(g.positioningG, g.reboundControl),
      size,
      skill: avg(g.glove, g.blocker, g.reflexes),
    }
  }
  return {
    skating: avg(ph.speed, ph.acceleration, ph.agility, ph.balance),
    compete: avg(r.mental.workRate, r.mental.aggression, r.defensive.checking),
    sense: avg(r.mental.offensiveIQ, r.mental.defensiveIQ, r.mental.vision, r.mental.anticipation, r.mental.positioning),
    size,
    skill: avg(r.technical.wristShot, r.technical.stickhandling, r.technical.passing),
  }
}

/** The shape of his game: each trait against his own average (the eye reads shape, not level). */
export function traitShape(p: Player): Record<EyeLens, number> {
  const t = playerTraits(p)
  const mean = avg(...EYE_LENSES.map((l) => t[l]))
  const out = {} as Record<EyeLens, number>
  for (const l of EYE_LENSES) out[l] = t[l] - mean
  return out
}

/* ─────────────────────────── the read ─────────────────────────── */

export type EyeMode = 'love+' | 'love-' | 'doubt+' | 'doubt-' | 'home' | 'flat'

export interface EyeRead {
  /** Value points vs the room (+ higher). Bounded by EYE_LEAN_CAP + HOME_BONUS + misread. */
  lean: number
  /** What moved him most, for the reason line. */
  mode: EyeMode
  lens: EyeLens | null
}

/** A scout's lean on a player: the kid's real shape through the man's eye. */
export function scoutEyeRead(eye: ScoutEye, p: Player, region: ScoutRegion | null): EyeRead {
  const shape = traitShape(p)
  let eyeSum = 0
  const parts: Array<{ lens: EyeLens; c: number }> = []
  for (const l of EYE_LENSES) {
    const c = eye.weights[l] * shape[l] * LENS_SCALE
    eyeSum += c
    parts.push({ lens: l, c })
  }
  eyeSum = Math.max(-EYE_LEAN_CAP, Math.min(EYE_LEAN_CAP, eyeSum))
  const home = region !== null && region === eye.home ? HOME_BONUS : 0
  const misread = (h01(`${eye.scoutId}:${p.id as string}:misread`) * 2 - 1) * MISREAD_MAX * eye.misread
  const lean = Math.round((eyeSum + home + misread) * 10) / 10
  // The reason is the biggest term pushing the SAME way as his overall lean
  // (a scout who is higher on a kid never explains it with a knock), and only
  // when the trait really stands out in the kid's game, so the line is true.
  const sign = Math.sign(lean)
  let top: { lens: EyeLens; c: number } | null = null
  for (const q of parts) if ((sign === 0 || Math.sign(q.c) === sign) && (!top || Math.abs(q.c) > Math.abs(top.c))) top = q
  let mode: EyeMode = 'flat'
  let lens: EyeLens | null = null
  if (top && Math.abs(top.c) >= 1.2 && Math.abs(shape[top.lens]) >= REASON_MARGIN && Math.abs(top.c) >= home * 0.8) {
    const w = eye.weights[top.lens]
    const d = shape[top.lens]
    if (w > 0.5) mode = d > 0 ? 'love+' : 'love-'
    else if (w < -0.5) mode = d > 0 ? 'doubt+' : 'doubt-'
    else mode = 'flat'
    lens = mode === 'flat' ? null : top.lens
  } else if (home > 0 && lean > 0) {
    mode = 'home'
  }
  return { lean, mode, lens }
}

/**
 * What a scout SAYS in the room, from the same eye (meeting takes). scoutEyeRead
 * picks the reason that agrees with his whole lean, home bump included, so a man
 * from the region nearly always sounds like a booster. Out loud, his eye talks
 * first: when what he buys or doubts in the kid's game is bigger than the home
 * pull, that is his take, even against a kid from his own backyard. The home line
 * is left for when his eye has nothing strong to say. The lean (what moves the
 * board) is unchanged; only the spoken reason and its side.
 */
export function scoutEyeVoice(eye: ScoutEye, p: Player, region: ScoutRegion | null): EyeRead {
  const base = scoutEyeRead(eye, p, region)
  const shape = traitShape(p)
  const parts = EYE_LENSES.map((l) => ({ lens: l, c: eye.weights[l] * shape[l] * LENS_SCALE }))
  const home = region !== null && region === eye.home ? HOME_BONUS : 0
  const core = base.lean - home
  let top: { lens: EyeLens; c: number } | null = null
  for (const q of parts) if (Math.abs(shape[q.lens]) >= REASON_MARGIN && (!top || Math.abs(q.c) > Math.abs(top.c))) top = q
  if (top && Math.abs(top.c) >= 1.2 && (home === 0 || Math.abs(top.c) >= home * 0.6 || Math.sign(top.c) === Math.sign(core))) {
    const w = eye.weights[top.lens]
    const d = shape[top.lens]
    const mode: EyeMode = w > 0.5 ? (d > 0 ? 'love+' : 'love-') : w < -0.5 ? (d > 0 ? 'doubt+' : 'doubt-') : 'flat'
    if (mode !== 'flat') return { lean: base.lean, mode, lens: top.lens }
  }
  return base
}

/* ─────────────────────────── the words ─────────────────────────── */

const TOOL_SKATER: Record<EyeLens, string> = {
  skating: 'the skating', compete: 'the compete', sense: 'the hockey sense', size: 'the frame', skill: 'the hands',
}
const TOOL_GOALIE: Record<EyeLens, string> = {
  skating: 'his movement in the crease', compete: 'his compete', sense: 'his reads', size: 'his size', skill: 'his glove and blocker',
}

const vv = (id: string, mode: EyeMode, lens: EyeLens | null, text: string): ContentVariant =>
  ({ id, conditions: lens ? { mode, lens } : { mode }, text })

/** Generic lines per mode, cloned onto every trait so siblings stay equally specific. */
const GENERIC: Record<'love+' | 'love-' | 'doubt+' | 'doubt-', string[]> = {
  'love+': [
    '{Tool} {is} the strength, and that\'s what I pay for.',
    'I keep coming back to {tool}. That part of his game plays at our level now.',
    'Start with {tool}. The rest of {last} I can live with.',
    '{Tool} {is} why I\'d take him. The rest is a bonus.',
  ],
  'love-': [
    '{Tool} {isnt} there yet, and that\'s the first thing I look at.',
    'I can\'t get past {tool}. That\'s the weak spot in his game.',
    'Everything good he does, {tool} {gives} some of it back.',
    'I need more from {tool} before I put him any higher.',
  ],
  'doubt+': [
    'Everybody\'s selling {tool}. I want to see what else he brings.',
    '{Tool} {gets} {last} noticed. I don\'t draft on that.',
    'Take away {tool} and I\'m not sure what\'s left.',
    '{Tool} {is} the selling point. I\'m not buying it on its own.',
  ],
  'doubt-': [
    'People knock him for {tool}. I don\'t.',
    '{Tool} {is} the knock on {last}, and that\'s the one I care least about.',
    'Fine, {tool} {is} behind. The rest of his game isn\'t.',
    'The book docks him for {tool}. I won\'t.',
  ],
}

/** Skater-only lines, two per trait and mode. */
const SKATER_SPECIFIC: Record<EyeLens, Record<'love+' | 'love-' | 'doubt+' | 'doubt-', string[]>> = {
  skating: {
    'love+': ['First three strides win him the race to most loose pucks.', 'Beats people wide, and he does it at full speed with the puck.', 'Edges like a pro. He turns up ice without losing a step.', 'He gets back on the backcheck faster than anybody on his team.'],
    'love-': ['Heavy feet. He\'s a step late at this level, and the pros are faster.', 'Short, choppy stride. That gets fixed before anything else does.', 'He loses races he should win. That doesn\'t get easier up a level.', 'Slow out of his turns. Good players will pass him by.', 'He gets caught flat-footed on the rush too often.'],
    'doubt+': ['Fast, sure. I want to know what he does when he gets there.', 'He skates around the play as often as into it.', 'Lots of speed, not much arriving with it.', 'He flies through the neutral zone and dumps it in.'],
    'doubt-': ['The stride can be coached. The reads he makes can\'t.', 'He isn\'t quick, and he still ends up where the puck goes.'],
  },
  compete: {
    'love+': ['Wins his battles on the wall, shift after shift.', 'Finishes his checks and he\'s first back on the backcheck.', 'Down a goal late, he\'s the one dragging his line into it.', 'He blocks shots in a junior game. Coaches notice that.'],
    'love-': ['He drifts when the game gets heavy.', 'Too many shifts watching the battle instead of joining it.', 'He loses the puck on the wall and doesn\'t go get it back.', 'When his team is down two, he disappears.', 'He takes shifts off. I counted.'],
    'doubt+': ['He works hard. Every fourth line in the league works hard.', 'Effort is nice. I want some hands to go with it.', 'Coaches love him. Coaches love a lot of kids who top out in the minors.', 'A grinder at eighteen is usually a grinder at twenty-five.'],
    'doubt-': ['He won\'t run anybody over. He doesn\'t need to.', 'Not a banger, and I\'m not drafting a banger.'],
  },
  sense: {
    'love+': ['A step ahead of the play. He sees the second pass before it opens.', 'Finds the right spot without the puck, every shift I watched.', 'He slows the game down when everyone else speeds it up.', 'Never forces it. The right play, over and over.'],
    'love-': ['He chases the puck instead of reading it.', 'Wrong decision with it at the blue line too often.', 'He turns it over in the middle of the ice. That gets you scored on.', 'Puck on his stick, he panics under pressure.', 'He\'s late to see the open man.'],
    'doubt+': ['Smart player. Smart doesn\'t carry you if the tools don\'t.', 'He reads junior hockey fine. Junior reads don\'t always travel.', 'He knows where to go. He can\'t always get there.', 'High hockey IQ, low ceiling. I\'ve seen that kid before.'],
    'doubt-': ['The decisions are a work in progress. The tools are there to learn them.', 'He makes mistakes. I\'ll take the mistakes with these tools.'],
  },
  size: {
    'love+': ['{Frame}, and still filling out. You can\'t teach that.', 'He\'s going to get bigger, and he\'s already hard to move off the puck.', 'Long reach. He takes pucks off people without moving his feet.', 'Grown men will have trouble with him in front of the net.'],
    'love-': ['Undersized, and I\'ve watched him get pushed off pucks.', 'Small, and he plays smaller. The pros find that out fast.', 'Light. He gets knocked off the puck along the boards.', 'He won\'t win many net-front battles against men.', 'Not much frame to fill out. What you see is about it.'],
    'doubt+': ['Big kid. Big alone doesn\'t make this league anymore.', 'The frame gets him on lists. The rest of it doesn\'t convince me.', 'Size is the first thing on his file. It shouldn\'t be.', 'He\'s big in junior. Everyone\'s big up a level.'],
    'doubt-': ['Undersized. I stopped caring about that years ago.', 'He\'s small, and it hasn\'t mattered in a game I\'ve seen.'],
  },
  skill: {
    'love+': ['Pro hands already. He makes plays in a phone booth.', 'He can beat a goalie from the top of the circles. Not many his age can.', 'He catches anything you put near his stick and it\'s already gone.', 'Soft hands in tight. He finishes the chances other kids miss.', 'The release is quick. Goalies in his league don\'t see it.'],
    'love-': ['The hands don\'t keep up with his feet.', 'Too many passes off his stick. The skill lags the rest of him.', 'He gets to good spots and can\'t finish.', 'Fumbles passes at speed. That costs you chances.', 'Not much touch in tight.'],
    'doubt+': ['Pretty hands. I\'ve watched a lot of pretty hands wash out.', 'A highlight reel in junior. Show me it against men.', 'Skilled, sure. Skill gets coached out of kids who won\'t compete.', 'He\'ll make the highlight. He won\'t always make the play.'],
    'doubt-': ['He won\'t dangle anybody. He\'ll still get on the scoresheet.', 'Not much flash. I don\'t need flash.'],
  },
}

const HOME_LINES = [
  'I know {region} hockey. I\'d take him earlier than the book does.',
  '{Region} is my patch, and I\'ve seen kids like {last} turn into pros.',
  'I trust what I see in {region}. I\'m higher on him than most of you.',
  'My patch. The book doesn\'t watch {region} the way I do.',
  'I\'ve watched him in {region} since he was fifteen. He\'s better than the list says.',
  'Ask anyone who covers {region}. He\'s the one they talk about.',
  'I go to more {region} games than anyone in this building. He\'s a player.',
]
const FLAT_LINES = [
  'About where the room has him. No argument from me.',
  'Nothing in his game moves me off the consensus.',
  'I see what everybody sees. He belongs where he is.',
  'Right where he should be on my list.',
]

const cap = (s: string): string => (s ? s[0]!.toUpperCase() + s.slice(1) : s)

function buildPool(goalie: boolean): ContentVariant[] {
  const out: ContentVariant[] = []
  const modes = ['love+', 'love-', 'doubt+', 'doubt-'] as const
  for (const lens of EYE_LENSES) {
    for (const mode of modes) {
      GENERIC[mode].forEach((t, i) => out.push(vv(`eye.${goalie ? 'g' : 's'}.${lens}.${mode}.g${i}`, mode, lens, t)))
      if (!goalie) SKATER_SPECIFIC[lens][mode].forEach((t, i) => out.push(vv(`eye.s.${lens}.${mode}.x${i}`, mode, lens, t)))
    }
  }
  HOME_LINES.forEach((t, i) => out.push(vv(`eye.home.${i}`, 'home', null, t)))
  FLAT_LINES.forEach((t, i) => out.push(vv(`eye.flat.${i}`, 'flat', null, t)))
  return out
}
export const EYE_POOL_SKATER: ContentVariant[] = buildPool(false)
export const EYE_POOL_GOALIE: ContentVariant[] = buildPool(true)

function frameWords(p: Player): string {
  if (p.heightCm === undefined) return 'A big body'
  const inches = Math.round(p.heightCm / 2.54)
  return `${Math.floor(inches / 12)}'${inches % 12}"`
}

/** The scout's one-line reason for where he has the kid. Stable per scout + player. */
export function eyeReason(eye: ScoutEye, read: EyeRead, p: Player, region: ScoutRegion | null, used?: Map<string, number>): string {
  const goalie = p.position === 'G'
  const pool = goalie ? EYE_POOL_GOALIE : EYE_POOL_SKATER
  const ctx: Record<string, string> = read.lens ? { mode: read.mode, lens: read.lens } : { mode: read.mode }
  // One man's list (a board, a trip report) spreads his lines: the least-used
  // eligible line wins, the stable pick breaking ties.
  let v = pickStable(pool, ctx, `${eye.scoutId}:${p.id as string}:reason`)
  if (v && used) {
    const eligible = pool.filter((x) => Object.entries(x.conditions ?? {}).every(([k, val]) => ctx[k] === val) && Object.keys(x.conditions ?? {}).length === Object.keys(ctx).length)
    const least = Math.min(...eligible.map((x) => used.get(x.id) ?? 0))
    if ((used.get(v.id) ?? 0) > least) v = pickStable(eligible.filter((x) => (used.get(x.id) ?? 0) === least), ctx, `${eye.scoutId}:${p.id as string}:reason`) ?? v
    used.set(v.id, (used.get(v.id) ?? 0) + 1)
  }
  if (!v) return ''
  const tool = read.lens ? (goalie ? TOOL_GOALIE : TOOL_SKATER)[read.lens] : ''
  const last = p.name.split(' ').slice(-1)[0] ?? p.name
  const reg = region ?? eye.home
  // "the hands are", "his reads are", "the skating is".
  const plural = /\b(hands|reads|blocker)$/.test(tool)
  return cap(renderTemplate(v.text, {
    tool, Tool: cap(tool), last, region: reg, Region: reg, Frame: frameWords(p),
    is: plural ? 'are' : 'is', isnt: plural ? 'aren\'t' : 'isn\'t', gets: plural ? 'get' : 'gets', gives: plural ? 'give' : 'gives',
  }))
}

/* ─────────────────────────── the man ─────────────────────────── */

const LOVE_WORD: Record<EyeLens, string> = {
  skating: 'skating', compete: 'compete', sense: 'hockey sense', size: 'size and what it grows into', skill: 'hands and finish',
}
const DOUBT_WORD: Record<EyeLens, string> = {
  skating: 'speed for its own sake', compete: 'effort without skill', sense: 'junior hockey IQ', size: 'size', skill: 'junior dangles',
}

/** How the scout watches, in a line for his profile and the board. */
export function eyeSummary(eye: ScoutEye): { loves: string; doubts: string; home: string; line: string } {
  const loves = LOVE_WORD[eye.loves]
  const doubts = DOUBT_WORD[eye.doubts]
  return {
    loves, doubts, home: eye.home,
    line: `Pays for ${loves}. Doesn't buy ${doubts}. Knows ${eye.home} best.`,
  }
}
