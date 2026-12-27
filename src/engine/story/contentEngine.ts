/**
 * The Content Engine — Narrative Engine layer 1 (docs/NARRATIVE-ENGINE.md §4).
 *
 * The Hades model, adapted: hand-authored variant pools, state-keyed selection
 * (the MOST SPECIFIC eligible variant wins, never a uniform roll), a per-save
 * no-repeat ledger (nothing repeats verbatim within a season — EXCELLENCE.md
 * B4.5), and graceful callback slots that cite real history when a hit exists
 * and drop silently when it doesn't (never invent facts).
 *
 * Pure + deterministic. Writers add variants to data pools; they never touch
 * engine code. Consumers build a ContentCtx from sim state and call select().
 */
import type { Rng } from '@engine/shared/rng'
import { localizeSlots, localizeVariant, translatedLanguageOf } from './l10n/localize'
import { expandPlurals } from './l10n/grammar'
import { falseRuleTalk } from '@engine/league/customRules'

/* ────────────────────────────── model ────────────────────────────── */

/** Scalar state a variant's conditions are checked against. */
export type ContentCtx = Record<string, string | number | boolean>

/**
 * One authored line/scene. Conditions are a partial view of the ctx:
 *  - `minFoo: 4`  matches when ctx.foo >= 4   (numeric floor)
 *  - `maxFoo: 2`  matches when ctx.foo <= 2   (numeric ceiling)
 *  - anything else matches by strict equality (ctx.key === value)
 * ALL conditions must hold for eligibility; the count of conditions is the
 * variant's SPECIFICITY. A generic line (no conditions) only wins when
 * nothing more specific is eligible.
 */
export interface ContentVariant {
  /** Stable id — the no-repeat ledger keys on it. */
  id: string
  conditions?: ContentCtx
  /** Template text. Slots: `{slot}` from the fill map; `{callback:…}` blocks
   *  render only when callback data is provided (may use `{cb.*}` inside). */
  text: string
  /** Optional second template (e.g. headline vs body). Same slot rules. */
  text2?: string
}

/** One use of a variant, persisted in the save. JSON-safe. */
export interface ContentUse {
  variantId: string
  year: number
  day: number
}

/* ─────────────────────────── selection ─────────────────────────── */

function condMatches(key: string, want: string | number | boolean, ctx: ContentCtx): boolean {
  if (key.startsWith('min') && key.length > 3 && typeof want === 'number') {
    const base = key[3].toLowerCase() + key.slice(4)
    const have = ctx[base]
    return typeof have === 'number' && have >= want
  }
  if (key.startsWith('max') && key.length > 3 && typeof want === 'number') {
    const base = key[3].toLowerCase() + key.slice(4)
    const have = ctx[base]
    return typeof have === 'number' && have <= want
  }
  return ctx[key] === want
}

export function isEligible(v: ContentVariant, ctx: ContentCtx): boolean {
  if (falseRuleTalk(v.text) || (v.text2 !== undefined && falseRuleTalk(v.text2))) return false
  if (!v.conditions) return true
  return Object.entries(v.conditions).every(([k, want]) => condMatches(k, want, ctx))
}

/**
 * Pick from a pool: most specific eligible variant not yet used this season;
 * seeded tie-break among equals. If every eligible variant has been used, the
 * least-recently-used one repeats rather than going silent (a season of heavy
 * play beats a missing beat — but fresh always outranks stale).
 */
export function selectVariant(args: {
  pool: ContentVariant[]
  ctx: ContentCtx
  rng: Rng
  /** The save's use history. Pass [] to disable no-repeat tracking. */
  ledger: ContentUse[]
  year: number
}): ContentVariant | null {
  const { pool, ctx, rng, ledger, year } = args
  const eligible = pool.filter((v) => isEligible(v, ctx))
  if (eligible.length === 0) return null
  const usedThisSeason = new Set(ledger.filter((u) => u.year === year).map((u) => u.variantId))
  const fresh = eligible.filter((v) => !usedThisSeason.has(v.id))
  if (fresh.length > 0) {
    const top = Math.max(...fresh.map((v) => Object.keys(v.conditions ?? {}).length))
    const best = fresh.filter((v) => Object.keys(v.conditions ?? {}).length === top)
    // Selection ran on the English pool (ids, conditions, ledger); only the words
    // come back in the prose language — per variant, English when untranslated.
    return localizeVariant(best[rng.int(best.length)]!)
  }
  // Exhausted: repeat the one whose last use is oldest. The ledger is append-
  // only, so a variant's POSITION is its recency — a day stamp is not: when a
  // pool is exhausted inside one day (eighteen free-agent offers on the first
  // morning of July), every stamp ties and the sort handed back the same first
  // variant every time.
  const lastUse = new Map<string, number>()
  ledger.forEach((u, i) => lastUse.set(u.variantId, i))
  return localizeVariant([...eligible].sort((a, b) => (lastUse.get(a.id) ?? -1) - (lastUse.get(b.id) ?? -1))[0]!)
}

/** Record a use (mutates the ledger array; caller persists it). Bounded. */
export function markUsed(ledger: ContentUse[], variantId: string, year: number, day: number): void {
  ledger.push({ variantId, year, day })
  // Sized for a full season of inbox beats (every result, injury and coach
  // line marks a use): too small and the no-repeat window shrinks to weeks.
  if (ledger.length > 2000) ledger.splice(0, ledger.length - 1500)
}

/* ─────────────────────────── rendering ─────────────────────────── */

/**
 * Fill a template. `{slot}` substitutes from `slots`; a `{callback:…}` block
 * renders its contents (with `{cb.*}` slots) only when `callback` is provided —
 * otherwise the whole block vanishes and surrounding spacing is tidied. This is
 * how a line cites the chronicle when there IS history and reads cleanly when
 * there isn't, without ever fabricating a fact.
 */
export function renderTemplate(
  text: string,
  slots: Record<string, string>,
  callback?: Record<string, string>
): string {
  // A translated template (l10n/pools) gets its language's grammar: plural
  // blocks chosen per locale, derived slots ({namePoss}) reshaped, and none of
  // the English-only tidying below ("a 8" → "an 8" would break Czech "a" = and).
  const lang = translatedLanguageOf(text)
  if (lang) {
    slots = localizeSlots(slots, lang)
    text = expandPlurals(text, slots, lang)
  }
  let out = text.replace(/\{callback:([^{}]*(?:\{cb\.[^}]+\}[^{}]*)*)\}/g, (_m, inner: string) => {
    if (!callback) return ''
    return inner.replace(/\{cb\.([a-zA-Z0-9_]+)\}/g, (_m2, key: string) => callback[key] ?? '')
  })
  out = out.replace(/\{([a-zA-Z0-9_.]+)\}/g, (_m, key: string) => slots[key] ?? `{${key}}`)
  if (lang) return out.replace(/ {2,}/g, ' ').replace(/ ([,.](?!\d))/g, '$1').trim()
  // a space before a decimal ('put up .934') is real; only a stray space before punctuation goes
  return tidyProse(out.replace(/ {2,}/g, ' ').replace(/ ([,;!?]|\.(?!\d))/g, '$1').trim())
}

const SINGULAR: Record<string, string> = {
  points: 'point', goals: 'goal', games: 'game', assists: 'assist', wins: 'win', losses: 'loss',
  seasons: 'season', days: 'day', weeks: 'week', starts: 'start', nights: 'night', shots: 'shot',
  saves: 'save', years: 'year', minutes: 'minute', penalties: 'penalty', shutouts: 'shutout',
}

/** What "the NHL" can stand in front of: "the NHL roster" is a roster, "in the NHL with two minutes left" is the league. */
const LEAGUE_NOUN = '(?:rosters?|drafts?|clubs?|teams?|games?|goals?|assists?|points?|seasons?|playoffs?|level|deals?|contracts?|free agen\\w+|records?|minimum|bench(?:es)?|schedule|trades?|cap|players?|jobs?|ice|awards?|regulars?|debuts?|careers?|minutes|ladder|calendar|side|sweaters?|jersey|coach(?:es)?|GMs?|rookies?|veterans?|scouts?|season|camps?|lineups?|spots?|markets?|forwards?|defencem[ae]n|goalies?|numbers|pace|average|leaders?|pay|money|standard|size|rink|starts?|shifts?|nights?|scoring|title|hockey)\\b'
const THE_LEAGUE = new RegExp(`\\b([Tt])he NHL\\b(?!'s)(?!-)(?!\\s+${LEAGUE_NOUN})`, 'g')

/** "29 NHL games" → "29 big-league games", "in the NHL" → "in the big league": for a league that isn't the NHL. */
export function plainLeagueWords(s: string): string {
  return s
    .replace(THE_LEAGUE, '$1he big league')
    .replace(/\bthe NHL's\b/g, "the league's").replace(/\bThe NHL's\b/g, "The league's")
    .replace(/\bAn NHL\b/g, 'A big-league')
    .replace(/\ban NHL\b/g, 'a big-league')
    .replace(/(^|[.!?]\s+)NHL\b/g, '$1Big-league')
    .replace(/\bNHL\b/g, 'big-league')
}

/**
 * The mechanical safety net under every rendered template: a slot filled with
 * a number can't know the noun after it. "a 8-game streak" → "an 8-game
 * streak", "as a A+" → "as an A+", "1 points" → "1 point". Templates should
 * still be written right; this catches what a slot does to them.
 */
export function tidyProse(s: string): string {
  return s
    .replace(/\b([Aa]) (8\d*|11|18)(?=[\s\-–.,;:)%]|$)/g, (_m, a: string, n: string) => `${a}n ${n}`)
    .replace(/\b([Aa]) ([AEF][+-]?)(?=[\s.,;:)]|$)/g, (_m, a: string, g: string) => `${a}n ${g}`)
    .replace(/(?<![\d.,])\b1 (points|goals|games|assists|wins|losses|seasons|days|weeks|starts|nights|shots|saves|years|minutes|penalties|shutouts)\b/g,
      (_m, w: string) => `1 ${SINGULAR[w] ?? w}`)
}
