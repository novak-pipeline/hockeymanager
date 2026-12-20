/**
 * The prose language of the engine (worker side): which language new inbox mail, news and reports are written in. Set by the renderer through the worker's `setLanguage` message; English by default and in every test.
 *
 * Text already written stays in the language it was written in (it is saved as
 * finished strings); only text composed after a switch uses the new language.
 */

export type ProseLang = 'en' | 'de' | 'fr' | 'sv' | 'fi' | 'cs' | 'ru'

export const PROSE_LANGS: readonly ProseLang[] = ['en', 'de', 'fr', 'sv', 'fi', 'cs', 'ru']

/** BCP-47 tag per language — the same tags the renderer's i18n uses (plural rules, numbers). */
export const PROSE_LOCALE: Record<ProseLang, string> = {
  en: 'en-CA', de: 'de-DE', fr: 'fr-CA', sv: 'sv-SE', fi: 'fi-FI', cs: 'cs-CZ', ru: 'ru-RU',
}

let current: ProseLang = 'en'
const listeners = new Set<(lang: ProseLang) => void>()

export function isProseLang(v: unknown): v is ProseLang {
  return typeof v === 'string' && (PROSE_LANGS as readonly string[]).includes(v)
}

export function getProseLanguage(): ProseLang {
  return current
}

/** Unknown tags fall back to English rather than throwing (an older renderer, a typo). */
export function setProseLanguage(lang: string): ProseLang {
  current = isProseLang(lang) ? lang : 'en'
  for (const fn of [...listeners]) fn(current)
  return current
}

export function onProseLanguage(fn: (lang: ProseLang) => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
