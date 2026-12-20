/**
 * The grammar a translated template needs from its slots: ICU-style plural blocks chosen with Intl.PluralRules per locale, and per-language forms of the English-built derived slots ({namePoss}, {roleA}) so case-heavy languages never inflect a name.
 *
 * Plural block, inside a translated text only:
 *   `{goals, plural, one {# gól} few {# góly} many {# gólu} other {# gólů}}`
 * `#` is the slot's value as the engine formatted it; `=0 {…}` matches exactly.
 * A branch may hold other {slots}. Unknown category → `other`.
 *
 * Derived slots arrive English-shaped ("Smith's", "a centre"). For a translated
 * text they are reshaped: `…Poss` loses the English possessive and takes the
 * language's own (German "Smiths"/"Jones'", Swedish "Smiths"/"Jones"), or stays a
 * bare name where the language would have to inflect it (fr, fi, cs, ru — the
 * translation phrases around it: "le tour du chapeau de {namePoss}", "hráč {namePoss}").
 */
import { PROSE_LOCALE, type ProseLang } from './lang'

const rulesCache = new Map<string, Intl.PluralRules>()
function rules(locale: string): Intl.PluralRules {
  let r = rulesCache.get(locale)
  if (!r) { r = new Intl.PluralRules(locale); rulesCache.set(locale, r) }
  return r
}

/** "1,234" → 1234, ".934" → 0.934, "3" → 3; anything else → NaN. */
export function slotNumber(value: string | undefined): number {
  if (value === undefined) return NaN
  const m = /-?\d[\d,]*(?:\.\d+)?|-?\.\d+/.exec(value.replace(/ /g, ''))
  return m ? Number(m[0].replace(/,/g, '')) : NaN
}

/** The CLDR category for a number in a language ('one', 'few', 'many', 'other'…). */
export function pluralCategory(lang: ProseLang, n: number): Intl.LDMLPluralRule {
  if (!Number.isFinite(n)) return 'other'
  return rules(PROSE_LOCALE[lang]).select(n)
}

interface PluralBlock { start: number; end: number; slot: string; branches: Map<string, string> }

/** Find `{slot, plural, …}` blocks with balanced braces. Malformed blocks are left alone. */
export function findPluralBlocks(text: string): PluralBlock[] {
  const out: PluralBlock[] = []
  const head = /\{\s*([a-zA-Z0-9_.]+)\s*,\s*plural\s*,/g
  let m: RegExpExecArray | null
  while ((m = head.exec(text)) !== null) {
    let i = m.index + m[0].length
    const branches = new Map<string, string>()
    let ok = false
    while (i < text.length) {
      while (i < text.length && /\s/.test(text[i]!)) i++
      if (text[i] === '}') { ok = true; i++; break }
      const sel = /^(=\d+|zero|one|two|few|many|other)\s*\{/.exec(text.slice(i))
      if (!sel) break
      i += sel[0].length
      let depth = 1
      const bodyStart = i
      while (i < text.length && depth > 0) {
        if (text[i] === '{') depth++
        else if (text[i] === '}') depth--
        i++
      }
      if (depth !== 0) break
      branches.set(sel[1]!, text.slice(bodyStart, i - 1))
    }
    if (ok && branches.has('other')) {
      out.push({ start: m.index, end: i, slot: m[1]!, branches })
      head.lastIndex = i
    }
  }
  return out
}

/** Replace every plural block with its chosen branch (`#` → the slot's value). */
export function expandPlurals(text: string, slots: Record<string, string>, lang: ProseLang): string {
  if (!text.includes('plural')) return text
  const blocks = findPluralBlocks(text)
  if (blocks.length === 0) return text
  let out = ''
  let at = 0
  for (const b of blocks) {
    const raw = slots[b.slot]
    const n = slotNumber(raw)
    const exact = Number.isFinite(n) ? b.branches.get(`=${n}`) : undefined
    const branch = exact ?? b.branches.get(pluralCategory(lang, n)) ?? b.branches.get('other')!
    out += text.slice(at, b.start) + branch.replace(/#/g, raw ?? '')
    at = b.end
  }
  return out + text.slice(at)
}

/** The slot names a template uses: plain {slot}, {cb.x} callback slots, the slot a plural block counts on, and a `callback:` marker. */
export function templateSlots(text: string | undefined): string[] {
  if (!text) return []
  const set = new Set<string>()
  let flat = text
  // plural blocks count as their slot; their branches may hold more slots
  for (const b of findPluralBlocks(text).reverse()) {
    set.add(b.slot)
    flat = flat.slice(0, b.start) + [...b.branches.values()].join(' ') + flat.slice(b.end)
  }
  if (/\{callback:/.test(flat)) set.add('callback:')
  for (const m of flat.matchAll(/\{([a-zA-Z0-9_.]+)\}/g)) set.add(m[1]!)
  return [...set].sort()
}

/* ───────────────────────── derived slots ───────────────────────── */

/** "Smith's" / "Jones'" → "Smith" / "Jones". */
export function stripEnglishPossessive(v: string): string {
  return v.replace(/[’']s$/, '').replace(/(s)[’']$/, '$1')
}

/** The language's own possessive of a bare name, or the bare name where it must not inflect. */
export function possessiveIn(lang: ProseLang, name: string): string {
  const n = name.trim()
  if (!n) return n
  if (lang === 'de') return /[sßxz]$/i.test(n) ? `${n}'` : `${n}s`
  if (lang === 'sv') return /[sxz]$/i.test(n) ? n : `${n}s`
  if (lang === 'en') return /s$/i.test(n) ? `${n}'` : `${n}'s`
  return n
}

type Forms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }
/**
 * Counted nouns the engine writes as "6 games", "1 week": the language's own
 * form per plural category (Czech/Russian few/many, Finnish partitive after a
 * number). The form is the one that reads after a bare number, so a translation
 * places the slot where that case is right ("Odhad: {games}.", "Срок — {games}.").
 */
const COUNT_NOUNS: Record<Exclude<ProseLang, 'en'>, Record<string, Forms>> = {
  de: {
    game: { one: 'Spiel', other: 'Spiele' }, week: { one: 'Woche', other: 'Wochen' }, day: { one: 'Tag', other: 'Tage' },
    goal: { one: 'Tor', other: 'Tore' }, assist: { one: 'Vorlage', other: 'Vorlagen' }, point: { one: 'Punkt', other: 'Punkte' },
    save: { one: 'Parade', other: 'Paraden' }, shot: { one: 'Schuss', other: 'Schüsse' }, season: { one: 'Saison', other: 'Saisons' },
    year: { one: 'Jahr', other: 'Jahre' }, minute: { one: 'Minute', other: 'Minuten' },
  },
  fr: {
    game: { one: 'match', other: 'matchs' }, week: { one: 'semaine', other: 'semaines' }, day: { one: 'jour', other: 'jours' },
    goal: { one: 'but', other: 'buts' }, assist: { one: 'aide', other: 'aides' }, point: { one: 'point', other: 'points' },
    save: { one: 'arrêt', other: 'arrêts' }, shot: { one: 'tir', other: 'tirs' }, season: { one: 'saison', other: 'saisons' },
    year: { one: 'an', other: 'ans' }, minute: { one: 'minute', other: 'minutes' },
  },
  sv: {
    game: { one: 'match', other: 'matcher' }, week: { one: 'vecka', other: 'veckor' }, day: { one: 'dag', other: 'dagar' },
    goal: { one: 'mål', other: 'mål' }, assist: { one: 'assist', other: 'assist' }, point: { one: 'poäng', other: 'poäng' },
    save: { one: 'räddning', other: 'räddningar' }, shot: { one: 'skott', other: 'skott' }, season: { one: 'säsong', other: 'säsonger' },
    year: { one: 'år', other: 'år' }, minute: { one: 'minut', other: 'minuter' },
  },
  fi: {
    game: { one: 'ottelu', other: 'ottelua' }, week: { one: 'viikko', other: 'viikkoa' }, day: { one: 'päivä', other: 'päivää' },
    goal: { one: 'maali', other: 'maalia' }, assist: { one: 'syöttö', other: 'syöttöä' }, point: { one: 'piste', other: 'pistettä' },
    save: { one: 'torjunta', other: 'torjuntaa' }, shot: { one: 'laukaus', other: 'laukausta' }, season: { one: 'kausi', other: 'kautta' },
    year: { one: 'vuosi', other: 'vuotta' }, minute: { one: 'minuutti', other: 'minuuttia' },
  },
  cs: {
    game: { one: 'zápas', few: 'zápasy', many: 'zápasu', other: 'zápasů' }, week: { one: 'týden', few: 'týdny', many: 'týdne', other: 'týdnů' },
    day: { one: 'den', few: 'dny', many: 'dne', other: 'dní' }, goal: { one: 'gól', few: 'góly', many: 'gólu', other: 'gólů' },
    assist: { one: 'asistence', few: 'asistence', many: 'asistence', other: 'asistencí' }, point: { one: 'bod', few: 'body', many: 'bodu', other: 'bodů' },
    save: { one: 'zákrok', few: 'zákroky', many: 'zákroku', other: 'zákroků' }, shot: { one: 'střela', few: 'střely', many: 'střely', other: 'střel' },
    season: { one: 'sezona', few: 'sezony', many: 'sezony', other: 'sezon' }, year: { one: 'rok', few: 'roky', many: 'roku', other: 'let' },
    minute: { one: 'minuta', few: 'minuty', many: 'minuty', other: 'minut' },
  },
  ru: {
    game: { one: 'матч', few: 'матча', many: 'матчей', other: 'матча' }, week: { one: 'неделя', few: 'недели', many: 'недель', other: 'недели' },
    day: { one: 'день', few: 'дня', many: 'дней', other: 'дня' }, goal: { one: 'гол', few: 'гола', many: 'голов', other: 'гола' },
    assist: { one: 'передача', few: 'передачи', many: 'передач', other: 'передачи' }, point: { one: 'очко', few: 'очка', many: 'очков', other: 'очка' },
    save: { one: 'сейв', few: 'сейва', many: 'сейвов', other: 'сейва' }, shot: { one: 'бросок', few: 'броска', many: 'бросков', other: 'броска' },
    season: { one: 'сезон', few: 'сезона', many: 'сезонов', other: 'сезона' }, year: { one: 'год', few: 'года', many: 'лет', other: 'года' },
    minute: { one: 'минута', few: 'минуты', many: 'минут', other: 'минуты' },
  },
}

/** "6 games" → "6 Spiele" / "6 zápasů" / "6 матчей" / "6 ottelua"; null when the value is not a counted noun we know. */
export function countNounIn(lang: ProseLang, v: string): string | null {
  if (lang === 'en') return null
  const m = /^(\d+) (game|week|day|goal|assist|point|save|shot|season|year|minute)s?$/.exec(v)
  if (!m) return null
  const forms = COUNT_NOUNS[lang][m[2]!]
  if (!forms) return null
  const n = Number(m[1])
  return `${m[1]} ${forms[pluralCategory(lang, n)] ?? forms.other}`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/**
 * A slot value the engine formatted the English way, re-formatted for the
 * language when the WHOLE value is one of these shapes (never a substring, so a
 * name or a score is never touched):
 *   money   "$8.4 million" / "$159M" / "$4.17M" / "$850K" → "8,4 millions $", "159 M $"
 *   date    "Oct 4"   → "4 oct." / "4. Okt." / "4 окт."
 *   decimal ".934" / "3.5" → ",934" / "3,5"
 *   grouped "1,234"  → "1 234" / "1.234"
 *   counted "6 games" → "6 Spiele" / "6 zápasů" / "6 матчей" (countNounIn)
 */
export function formatValueIn(lang: ProseLang, v: string): string {
  if (lang === 'en' || v.length > 24) return v
  const loc = PROSE_LOCALE[lang]
  const counted = countNounIn(lang, v)
  if (counted) return counted
  try {
    const money = /^(-)?\$(\d[\d,]*(?:\.\d+)?)(M| million| thousand|K)?$/.exec(v)
    if (money) {
      const unit = money[3] === 'M' || money[3] === ' million' ? 1e6 : money[3] === 'K' || money[3] === ' thousand' ? 1e3 : 1
      const amount = Number(money[2]!.replace(/,/g, '')) * unit * (money[1] ? -1 : 1)
      const decimals = (money[2]!.split('.')[1] ?? '').length
      return new Intl.NumberFormat(loc, {
        style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol',
        notation: unit > 1 ? 'compact' : 'standard', compactDisplay: money[3]?.startsWith(' ') ? 'long' : 'short',
        maximumFractionDigits: decimals,
      }).format(amount)
    }
    const date = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})$/.exec(v)
    if (date) {
      return new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short', timeZone: 'UTC' })
        .format(new Date(Date.UTC(2001, MONTHS.indexOf(date[1]!), Number(date[2]))))
    }
    if (/^-?\d*\.\d+$/.test(v)) {
      const sep = new Intl.NumberFormat(loc).formatToParts(1.5).find((p) => p.type === 'decimal')?.value ?? ','
      return v.replace('.', sep)
    }
    if (/^\d{1,3}(,\d{3})+$/.test(v)) return new Intl.NumberFormat(loc).format(Number(v.replace(/,/g, '')))
  } catch { /* Intl gap: leave the English shape */ }
  return v
}

/**
 * Reshape English-built slot values for a translated text: `…Poss` slots take
 * the language's possessive, `…A` slots ("a centre") lose the English article,
 * money, dates and decimals take the language's format, and {score} its separator. Words in a slot
 * are the glossary's job (localize.ts `localizeSlots`), not this function's.
 */
export function localizeSlotValues(slots: Record<string, string>, lang: ProseLang): Record<string, string> {
  if (lang === 'en') return slots
  let out: Record<string, string> | null = null
  for (const [k, v] of Object.entries(slots)) {
    if (typeof v !== 'string') continue
    let nv = v
    if (/Poss$/.test(k)) nv = possessiveIn(lang, stripEnglishPossessive(v))
    else if (/[a-z]A$/.test(k) && /^(a|an) /i.test(v)) nv = v.replace(/^(a|an) /i, '')
    else if (k === 'score' && /^\d{1,2}-\d{1,2}$/.test(v)) nv = v.replace('-', SCORE_SEP[lang])
    else nv = formatValueIn(lang, v)
    if (nv !== v) { out ??= { ...slots }; out[k] = nv }
  }
  return out ?? slots
}

/** How a score is printed: "4:3" in German, Czech and Russian, "4–3" in Swedish and Finnish, "4-3" in French. */
const SCORE_SEP: Record<Exclude<ProseLang, 'en'>, string> = { de: ':', cs: ':', ru: ':', sv: '–', fi: '–', fr: '-' }

/** "A, B and C" in the language (Intl.ListFormat); English keeps the caller's own join. */
export function listIn(lang: ProseLang, items: string[], englishJoin: (xs: string[]) => string = (xs) => xs.join(', ')): string {
  if (lang === 'en') return englishJoin(items)
  try {
    return new Intl.ListFormat(PROSE_LOCALE[lang], { type: 'conjunction', style: 'long' }).format(items)
  } catch {
    return items.join(', ')
  }
}
