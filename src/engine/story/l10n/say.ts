/**
 * say() — render one authored variant (a fixed mail, not a pool roll) in the prose language: the translation from pools/<lang>.json when there is one, the English otherwise. For literal mail moved out of career.ts into a pool so it can be translated.
 */
import { renderTemplate, type ContentVariant } from '../contentEngine'
import { localizeVariant } from './localize'
import { listIn } from './grammar'
import { getProseLanguage } from './lang'

export function say(v: ContentVariant, slots: Record<string, string> = {}): { headline: string; body: string } {
  const lv = localizeVariant(v)
  return {
    headline: renderTemplate(lv.text, slots),
    body: lv.text2 !== undefined ? renderTemplate(lv.text2, slots) : '',
  }
}

/** A list for a slot: the language's own "A, B and C"; English keeps the caller's join (default ", "). */
export function proseList(items: string[], englishJoin?: (xs: string[]) => string): string {
  return listIn(getProseLanguage(), items, englishJoin)
}
