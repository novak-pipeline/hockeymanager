/**
 * Prose utilities — the small, shared craft layer under everything the game
 * says out loud.
 *
 * Two jobs:
 *
 *  1. **Mechanics** — punctuation, lists, hedging. Boring, and the reason a
 *     line reads "…after this call-up.." instead of "…after this call-up."
 *
 *  2. **Stable authored variation.** The Content Engine (contentEngine.ts) is
 *     the right tool for a beat that happens ONCE at a moment in time: it
 *     rolls a seeded pick and burns the variant in a no-repeat ledger. It is
 *     the wrong tool for text a VIEW rebuilds on every render — a scouting
 *     card must read the same each time the GM opens it, and a ledger write
 *     per render would both churn the save and make the prose flicker.
 *
 *     {@link pickStable} is the view-safe sibling: identical authored pools,
 *     identical most-specific-wins selection, but the tie-break is a stable
 *     hash of a caller-supplied key (a player id, a matchup, a draft year)
 *     instead of an Rng. Same subject → same sentence, forever. Different
 *     subjects → different sentences, which is the whole point: it is what
 *     stops one phrasing ("the board", "the board", "the board") from being
 *     the only phrasing the player ever sees.
 */
import { isEligible, markUsed, renderTemplate, type ContentCtx, type ContentUse, type ContentVariant } from './contentEngine'
import { localizeVariant } from './l10n/localize'

/** Regular-season talk that is false in a playoff game (points, the table, three-on-three). */
export const REGULAR_SEASON_TALK = /\b(two points|both points|(?<!at )one point|a point (?:salvaged|from)|extra point|points? (?:in the bank|gone)|standings|league table|three-on-three|shootout|skills competition)\b/i

/* ────────────────────────── mechanics ────────────────────────── */

/**
 * Exactly one terminator. Authored reason strings usually end in a full stop,
 * so interpolating one into `${reason}.` printed a double period; strings that
 * do NOT end in one need it added. Both cases, one call.
 */
export function oneSentence(s: string): string {
  const t = s.trim().replace(/[.!?]+$/, '')
  if (t.length === 0) return ''
  return /[!?]$/.test(s.trim()) ? `${t}${s.trim().slice(-1)}` : `${t}.`
}

/** "A", "A and B", "A, B and C" — no Oxford comma, matching the house voice. */
export function prosaicList(items: string[], conj = 'and'): string {
  const xs = items.filter((x) => x.trim().length > 0)
  if (xs.length === 0) return ''
  if (xs.length === 1) return xs[0]!
  return `${xs.slice(0, -1).join(', ')} ${conj} ${xs[xs.length - 1]}`
}

/**
 * The possessive of a name. English gives a name that already ends in *s* a
 * bare apostrophe — "the Stingrays' best player", not "the Stingrays's". Team
 * names ending in s are the norm in hockey, so a template that hard-codes
 * `{team}'s` gets it wrong most of the time. Use the `{teamPoss}` /
 * `{namePoss}` slots instead.
 */
export function possessive(name: string): string {
  const t = name.trim()
  if (t.length === 0) return ''
  return /[sS]$/.test(t) ? `${t}'` : `${t}'s`
}

/** "1 point", "3 points". `many` defaults to `one` + "s". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`
}

/**
 * "a" or "an" for the word or number that follows, by SOUND: "an 8-game",
 * "an 11-game", "an 18-year-old", "an A+", "an F", "a 1st", "a B".
 */
export function aOrAn(next: string): string {
  const t = next.trim()
  if (/^(8|11|18)(\D|$)|^8\d/.test(t)) return 'an'
  if (/^\d/.test(t)) return 'a'
  if (/^[AEFHILMNORSX](\+|-|\b|$)(?![a-z])/.test(t)) return 'an' // letter grades / initialisms said as letters
  if (/^(hour|honest|heir)/i.test(t)) return 'an'
  if (/^(uni|use|usu|euro|one\b|once)/i.test(t)) return 'a'
  return /^[aeiou]/i.test(t) ? 'an' : 'a'
}

/** `aOrAn(word) + ' ' + word`. */
export function withArticle(next: string): string {
  return `${aOrAn(next)} ${next}`
}

/**
 * A club's full name as it reads mid-sentence: "the Boston Bruins", "the Colorado
 * Avalanche". North American club names take "the"; a template that drops it reads
 * like a box score ("scored against San Jose Sharks", Max 2026-12-21). European
 * names that stand alone keep none: "Lukko", "Frölunda HC", "HC Davos", "SKA St.
 * Petersburg". An already-articled name ("The Rink Rats") is left as it is. Use it
 * for any {opp}/{club} slot filled with a full club name; at the start of a sentence
 * capitalise it (`theClub(name, true)`).
 */
export function theClub(name: string, sentenceStart = false): string {
  const t = name.trim()
  if (t.length === 0) return ''
  let out: string
  if (/^the\s/i.test(t)) out = t.replace(/^the/i, 'the')
  else if (/^[a-z]/.test(t)) out = t // not a name: a fallback like "his old club" or "the other bench"
  else if (!/\s/.test(t)) out = t // one word: a European club ("Lukko") or a nation
  else if (/^(HC|HK|SC|EHC|EV|SKA|CSKA|IK|IF|ZSC|EC|SK|Team)\s/.test(t) || /\s(HC|HK|IF|IK|SK|BK|HF|EHC|SC|71)$/.test(t)) out = t
  else out = `the ${t}`
  return sentenceStart ? out.charAt(0).toUpperCase() + out.slice(1) : out
}

/** A league as people say it. A database names itself for the menu ("NHL (EHM import, dev) - 2026-27"); a sentence
 *  wants "NHL". */
export function spokenLeague(name: string): string {
  return name.replace(/\s*\([^)]*\)/g, '').replace(/\s*[-–—]?\s*\b\d{4}\s*[-–—/]\s*\d{2,4}\s*$/, '').trim() || name
}

/** Capitalise a "the" that a filled `theClub` slot left at the start of a sentence: "the Sharks win it." → "The
 *  Sharks win it." Only the article is touched, so names and the rest of the text stay as written. */
export function capSentences(text: string): string {
  return text.replace(/(^|[.!?]\s+)the\b/g, (_, lead: string) => `${lead}The`)
}

/**
 * Subject-verb agreement for a club name: "the Florida Panthers have", but
 * "Lukko has". Plural nicknames (ending in s) take the plural verb.
 */
export function clubVerb(team: string, singular: string, pluralForm: string): string {
  return /s$/i.test(team.trim()) ? pluralForm : singular
}

/**
 * An inbox subject for a social post: who said it, then the first sentence of
 * what they said, trimmed on a word boundary. A bare "@CarverNotes" subject
 * told the GM nothing about the story (audit F9).
 */
export function feedPostHeadline(author: string, text: string, max = 72): string {
  // "St. Louis" is not the end of a sentence.
  const first = (text.split(/(?<=[.!?])(?<!\bSt\.)\s+|\n+/)[0] ?? text).trim().replace(/[.]+$/, '')
  let body = first
  if (body.length > max) {
    const cut = body.slice(0, max)
    body = cut.slice(0, Math.max(cut.lastIndexOf(' '), Math.floor(max * 0.6))).replace(/[,;:\-–—\s]+$/, '') + '…'
  }
  return body ? `${author}: ${body}` : author
}

/* ────────────────────────── stable selection ────────────────────────── */

/** FNV-1a-ish string hash. Stable across runs and machines. */
export function stableSeed(key: string): number {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * Most-specific eligible variant, tie-broken by a stable hash of `key`.
 *
 * Selection matches contentEngine.selectVariant exactly — the count of a
 * variant's conditions is its specificity, and a generic line only wins when
 * nothing more specific is eligible — minus the Rng and the ledger. Returns
 * null when nothing is eligible (author an unconditional fallback if you never
 * want that).
 */
export function pickStable(pool: ContentVariant[], ctx: ContentCtx, key: string): ContentVariant | null {
  const eligible = pool.filter((v) => isEligible(v, ctx))
  if (eligible.length === 0) return null
  const top = Math.max(...eligible.map((v) => Object.keys(v.conditions ?? {}).length))
  const best = eligible.filter((v) => Object.keys(v.conditions ?? {}).length === top)
  return localizeVariant(best[stableSeed(key) % best.length]!)
}

/** True when every {slot} a variant uses has a value: a line whose fact is missing is not eligible. */
export function fillable(v: ContentVariant, slots: Record<string, string>): boolean {
  for (const m of `${v.text} ${v.text2 ?? ''}`.matchAll(/\{([a-zA-Z0-9_]+)\}/g)) if (slots[m[1]!] === undefined) return false
  return true
}

/**
 * For one-time beats: {@link pickStable} plus the shared no-repeat ledger. Among
 * the most specific eligible variants whose slots are all filled, the ones not
 * used this season come first (tie broken by the stable key); once every one has
 * been used, the least recently used repeats. Marks the use. No Rng, so adding a
 * line to a pool never moves a sim roll. Returns null when nothing is eligible.
 */
export function pickFresh(
  pool: ContentVariant[], ctx: ContentCtx, key: string, slots: Record<string, string>,
  use: { ledger: ContentUse[]; year: number; day: number },
): ContentVariant | null {
  const eligible = pool.filter((v) => isEligible(v, ctx) && fillable(v, slots))
  if (eligible.length === 0) return null
  const top = Math.max(...eligible.map((v) => Object.keys(v.conditions ?? {}).length))
  const best = eligible.filter((v) => Object.keys(v.conditions ?? {}).length === top)
  const last = new Map<string, number>()
  use.ledger.forEach((u, i) => { if (u.year === use.year) last.set(u.variantId, i) })
  const fresh = best.filter((v) => !last.has(v.id))
  const v = fresh.length > 0
    ? fresh[stableSeed(key) % fresh.length]!
    : [...best].sort((a, b) => (last.get(a.id) ?? -1) - (last.get(b.id) ?? -1))[0]!
  markUsed(use.ledger, v.id, use.year, use.day)
  return localizeVariant(v)
}

/** {@link pickStable}, rendered. Returns '' when nothing is eligible. */
export function renderStable(
  pool: ContentVariant[],
  ctx: ContentCtx,
  key: string,
  slots: Record<string, string>
): string {
  const v = pickStable(pool, ctx, key)
  return v ? renderTemplate(v.text, slots) : ''
}

/**
 * A pool fit for a playoff game: every variant whose words only hold in the
 * regular season (points, the standings, three-on-three, the shootout) is left
 * out. Falls back to the whole pool if nothing would survive.
 */
export function playoffSafePool(pool: ContentVariant[], playoff: boolean): ContentVariant[] {
  if (!playoff) return pool
  const kept = pool.filter((v) => !REGULAR_SEASON_TALK.test(v.text) && !(v.text2 !== undefined && REGULAR_SEASON_TALK.test(v.text2)))
  return kept.length > 0 ? kept : pool
}
