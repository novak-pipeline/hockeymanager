/**
 * I18N — the in-house translation layer (no dependency). `t(key, vars)` looks a key up in the active language, fills {slots} and picks plural forms; English is the source and the fallback, and a missing key never shows raw.
 *
 * - Language files are flat maps under this folder (en.ts is the source of truth,
 *   one file per language). A value is either a string or a plural set
 *   `{ one, other, few?, many?, … }` chosen with Intl.PluralRules on `vars.count`.
 * - The language is an APP setting (localStorage, next to the theme), never part
 *   of a career save, and switching it re-renders live: components read it with
 *   `useLanguage()` / `useT()`, which subscribe to changes.
 * - Engine-generated prose (inbox, news, Feed, reports) is translated on the
 *   worker side per variant (src/engine/story/l10n); the renderer tells the worker
 *   the language with the `setLanguage` message — see docs/LOCALIZATION.md.
 */
import { useSyncExternalStore } from 'react'
import { en, type MessageKey } from './en'
import { de } from './de'
import { fr } from './fr'
import { sv } from './sv'
import { fi } from './fi'
import { cs } from './cs'
import { ru } from './ru'

export type { MessageKey } from './en'

/** A plural set. `other` is required; the rest follow CLDR categories. */
export interface PluralForms {
  zero?: string
  one?: string
  two?: string
  few?: string
  many?: string
  other: string
}
export type Message = string | PluralForms
/** A complete language file: every English key present. */
export type Messages = Record<MessageKey, Message>
/** A language in progress: missing keys fall back to English. */
export type PartialMessages = Partial<Record<MessageKey, Message>>

export type Lang = 'en' | 'de' | 'fr' | 'sv' | 'fi' | 'cs' | 'ru'

export interface LanguageInfo {
  id: Lang
  /** The language's own name for itself, as the picker shows it. */
  name: string
  /** BCP-47 tag for Intl (plurals, dates) and <html lang>. */
  locale: string
}

export const LANGUAGES: readonly LanguageInfo[] = [
  { id: 'en', name: 'English', locale: 'en-CA' },
  { id: 'de', name: 'Deutsch', locale: 'de-DE' },
  { id: 'fr', name: 'Français', locale: 'fr-CA' },
  { id: 'sv', name: 'Svenska', locale: 'sv-SE' },
  { id: 'fi', name: 'Suomi', locale: 'fi-FI' },
  { id: 'cs', name: 'Čeština', locale: 'cs-CZ' },
  { id: 'ru', name: 'Русский', locale: 'ru-RU' },
]

const TABLES: Record<Lang, PartialMessages> = { en, de, fr, sv, fi, cs, ru }

/** Every language table, for the completeness test and the overflow checker. */
export function languageTable(lang: Lang): PartialMessages {
  return TABLES[lang]
}

const LS_KEY = 'hm.language'

function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && LANGUAGES.some((l) => l.id === v)
}

function readStored(): Lang {
  try {
    const v = globalThis.localStorage?.getItem(LS_KEY)
    return isLang(v) ? v : 'en'
  } catch {
    return 'en'
  }
}

let current: Lang = readStored()
const listeners = new Set<() => void>()

function applyDocumentLang(): void {
  try {
    if (typeof document !== 'undefined') document.documentElement.lang = localeOf(current)
  } catch { /* no DOM (tests) */ }
}
applyDocumentLang()

export function getLanguage(): Lang {
  return current
}

export function localeOf(lang: Lang = current): string {
  return LANGUAGES.find((l) => l.id === lang)?.locale ?? 'en-CA'
}

/** Switch language: persisted with the app settings, applied without a restart. */
export function setLanguage(lang: Lang): void {
  if (!isLang(lang) || lang === current) return
  current = lang
  try { globalThis.localStorage?.setItem(LS_KEY, lang) } catch { /* storage blocked: lasts this session */ }
  applyDocumentLang()
  for (const fn of [...listeners]) fn()
}

export function subscribeLanguage(fn: () => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** React: the active language; the component re-renders when it changes. */
export function useLanguage(): Lang {
  return useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage)
}

/** React: `t`, subscribed — use in any component that shows translated text. */
export function useT(): typeof t {
  useLanguage()
  return t
}

export type Vars = Record<string, string | number | null | undefined>

const pluralRules = new Map<string, Intl.PluralRules>()
function pluralCategory(lang: Lang, n: number): Intl.LDMLPluralRule {
  const loc = localeOf(lang)
  let pr = pluralRules.get(loc)
  if (!pr) { pr = new Intl.PluralRules(loc); pluralRules.set(loc, pr) }
  return pr.select(n)
}

function pick(msg: Message, lang: Lang, vars?: Vars): string {
  if (typeof msg === 'string') return msg
  const n = Number(vars?.count ?? 0)
  const cat = pluralCategory(lang, Number.isFinite(n) ? n : 0)
  return msg[cat] ?? msg.other
}

/** Fill {slot}s. A slot with no value renders empty rather than as "{slot}". */
export function interpolate(text: string, vars?: Vars): string {
  if (!text.includes('{')) return text
  return text.replace(/\{(\w+)\}/g, (_m, name: string) => {
    const v = vars?.[name]
    return v === undefined || v === null ? '' : String(v)
  })
}

/** "nav.clubInfo" → "Club info": the last-resort label, so a raw key never shows. */
function humanize(key: string): string {
  const last = key.split('.').pop() ?? key
  const words = last.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

function lookup(key: string, lang: Lang): { msg: Message; lang: Lang } | null {
  const own = ((TABLES[lang] ?? {}) as Record<string, Message | undefined>)[key]
  if (own !== undefined && own !== '') return { msg: own, lang }
  const src = (en as Record<string, Message | undefined>)[key]
  if (src !== undefined) return { msg: src, lang: 'en' }
  return null
}

/** Translate a key in the active language (English fallback; never the raw key). */
export function t(key: MessageKey, vars?: Vars): string {
  return tIn(current, key, vars)
}

/** Translate in an explicit language (tests, the overflow checker). */
export function tIn(lang: Lang, key: MessageKey | string, vars?: Vars): string {
  const hit = lookup(key, lang)
  if (!hit) return humanize(key)
  return interpolate(pick(hit.msg, hit.lang, vars), vars)
}

/** For keys built at runtime: translate if the key exists, else return `fallback`. */
export function tMaybe(key: string, fallback: string, vars?: Vars): string {
  const hit = lookup(key, current)
  if (!hit) return interpolate(fallback, vars)
  return interpolate(pick(hit.msg, hit.lang, vars), vars)
}

/** Slot names used by a message (all plural forms merged) — for the parity test. */
export function slotsOf(msg: Message | undefined): string[] {
  if (msg === undefined) return []
  const texts = typeof msg === 'string' ? [msg] : Object.values(msg).filter((s): s is string => typeof s === 'string')
  const set = new Set<string>()
  for (const s of texts) for (const m of s.matchAll(/\{(\w+)\}/g)) set.add(m[1]!)
  return [...set].sort()
}

/** Short day + month in the active language ("14 Oct" / "14. Okt."). */
export function fmtDayMonth(month1: number, day: number, lang: Lang = current): string {
  try {
    return new Intl.DateTimeFormat(localeOf(lang), { day: 'numeric', month: 'short', timeZone: 'UTC' })
      .format(new Date(Date.UTC(2001, month1 - 1, day)))
  } catch {
    return `${day}/${month1}`
  }
}
