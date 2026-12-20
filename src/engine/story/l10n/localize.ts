/**
 * Per-variant prose translation: a selected ContentVariant is swapped for its translation in the active prose language (pools/<lang>.json, keyed by variant id), falling back to English per variant, so ids, conditions and the no-repeat ledger never change.
 *
 * The format (docs/LOCALIZATION.md §Prose):
 *   pools/fr.json = { "lang": "fr", "variants": { "<variant id>": {
 *       "text": "…", "text2": "…",          // same {slots} as the English source
 *       "src": "1a2b3c4d",                  // hash of the English it was translated from
 *       "review": "why a native should look" // optional: machine-uncertain line
 *   } } }
 * A translator edits only these JSON files. Selection runs on the English pool,
 * so conditions cannot be touched from a translation; a translation whose slots
 * differ from its English source is never used at runtime (English shows instead),
 * and scripts/dev/l10n-check.mjs fails it.
 */
import type { ContentVariant } from '../contentEngine'
import { getProseLanguage, onProseLanguage, type ProseLang } from './lang'
import { localizeSlotValues, templateSlots } from './grammar'
import deFile from './pools/de.json'
import frFile from './pools/fr.json'
import svFile from './pools/sv.json'
import fiFile from './pools/fi.json'
import csFile from './pools/cs.json'
import ruFile from './pools/ru.json'

export interface PoolEntry {
  text: string
  text2?: string
  /** Hash of the English text(s) this was translated from — stale when it no longer matches. */
  src: string
  /** Present when a native speaker should review the line; the reason. */
  review?: string
}
export interface PoolFile {
  lang: string
  /** Words the engine puts INTO slots (positions, terms, injury areas), per slot name: English value → this language. */
  slotValues?: Record<string, Record<string, string>>
  variants: Record<string, PoolEntry>
}

const FILES: Record<Exclude<ProseLang, 'en'>, PoolFile> = {
  de: deFile as unknown as PoolFile,
  fr: frFile as unknown as PoolFile,
  sv: svFile as unknown as PoolFile,
  fi: fiFile as unknown as PoolFile,
  cs: csFile as unknown as PoolFile,
  ru: ruFile as unknown as PoolFile,
}

export function poolFile(lang: Exclude<ProseLang, 'en'>): PoolFile {
  return FILES[lang]
}

/** FNV-1a over the English text(s), 8 hex digits — the `src` stamp of a translation. */
export function sourceHash(text: string, text2?: string): string {
  const s = `${text}\u0000${text2 ?? ''}`
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/** Same slot set on both sides (text and text2 each). */
export function slotsMatch(v: Pick<ContentVariant, 'text' | 'text2'>, e: Pick<PoolEntry, 'text' | 'text2'>): boolean {
  if ((v.text2 === undefined) !== (e.text2 === undefined)) return false
  return templateSlots(v.text).join(',') === templateSlots(e.text).join(',')
    && templateSlots(v.text2).join(',') === templateSlots(e.text2).join(',')
}

/* ─────────────────────────── runtime ─────────────────────────── */

const cache = new Map<ProseLang, WeakMap<ContentVariant, ContentVariant>>()
/** Every translated string of the active language — renderTemplate applies the language's grammar only to these. */
let translated = new Set<string>()
let translatedLang: ProseLang = 'en'

function rebuildTranslated(lang: ProseLang): void {
  translatedLang = lang
  translated = new Set()
  if (lang === 'en') return
  for (const e of Object.values(FILES[lang].variants)) {
    translated.add(e.text)
    if (e.text2 !== undefined) translated.add(e.text2)
  }
}
onProseLanguage(rebuildTranslated)

/** The language a template string is written in, if it is one of the active language's translations. */
export function translatedLanguageOf(text: string): ProseLang | null {
  if (translatedLang === 'en') return null
  if (translatedLang !== getProseLanguage()) rebuildTranslated(getProseLanguage())
  return translated.has(text) ? translatedLang : null
}

/**
 * Slot values for a template written in `lang`: the glossary first (exact
 * English value → translation, per slot name), then the grammar's reshaping
 * (possessives, articles, money, dates, decimals).
 */
export function localizeSlots(slots: Record<string, string>, lang: ProseLang): Record<string, string> {
  if (lang === 'en') return slots
  const gloss = FILES[lang].slotValues
  let out = slots
  if (gloss) {
    for (const [k, v] of Object.entries(slots)) {
      const tr = gloss[k]?.[v]
      if (tr !== undefined && tr !== v) { if (out === slots) out = { ...slots }; out[k] = tr }
    }
  }
  return localizeSlotValues(out, lang)
}

export type VariantObserver = (v: ContentVariant, lang: ProseLang, translated: boolean) => void
let observer: VariantObserver | null = null
/** Harnesses only: see every variant the game selects, and whether it came out translated. */
export function setVariantObserver(fn: VariantObserver | null): void {
  observer = fn
}

/**
 * The variant as the active language says it. English (or a missing, partial
 * or slot-broken translation) returns the variant itself. Identity is stable
 * per language, so callers may compare picks.
 */
export function localizeVariant<V extends ContentVariant>(v: V): V
export function localizeVariant<V extends ContentVariant>(v: V | null): V | null
export function localizeVariant<V extends ContentVariant>(v: V | null): V | null {
  if (!v) return v
  const lang = getProseLanguage()
  if (lang === 'en') { observer?.(v, lang, false); return v }
  let byLang = cache.get(lang)
  if (!byLang) { byLang = new WeakMap(); cache.set(lang, byLang) }
  const hit = byLang.get(v)
  if (hit) { observer?.(v, lang, hit !== v); return hit as V }
  const e = FILES[lang].variants[v.id]
  const out: V = e && e.text && slotsMatch(v, e)
    ? { ...v, text: e.text, ...(e.text2 !== undefined ? { text2: e.text2 } : {}) }
    : v
  byLang.set(v, out)
  observer?.(v, lang, out !== v)
  return out
}
