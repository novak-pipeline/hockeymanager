/**
 * Kept salary, in words: what a rival GM says when he would do the deal if we
 * went on paying part of the man's contract, and what the assistant GM says
 * about it on the trade desk. The figures come from the deal itself.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderStable } from '@engine/story/prose'

/** He likes the player and not the contract. Slots {name} {kept} {hit}. */
const ASK_VALUE: ContentVariant[] = [
  { id: 'rt.v1', text: `I like {name}. I don't like him at {hit}. Keep {kept} of it and we have a deal.` },
  { id: 'rt.v2', text: `The player's fine, it's the number. You hang on to {kept} and I'll take the rest.` },
  { id: 'rt.v3', text: `I can't bring {name} in at {hit}. If {kept} stays on your books, yes.` },
  { id: 'rt.v4', text: `Same deal, but you keep {kept} of {name}'s contract. That's what gets me there.` },
]

/** The hockey is fine and his cap is not. */
const ASK_CAP: ContentVariant[] = [
  { id: 'rt.c1', text: `I'd do it today, I just can't fit {hit}. Keep {kept} of it and he fits.` },
  { id: 'rt.c2', text: `My cap won't take {name} at {hit}. It will if you hold on to {kept}.` },
  { id: 'rt.c3', text: `I don't have the room for all of {name}'s contract. Keep {kept} and send me the papers.` },
]

/** The same terms on his last word. */
const ASK_FINAL: ContentVariant[] = [
  { id: 'rt.f1', text: `Last offer. You keep {kept} of {name}'s contract or I'm out.` },
  { id: 'rt.f2', text: `I've gone as far as I'm going. {kept} of {name}'s money stays with you, or we leave it there.` },
  { id: 'rt.f3', text: `This is it from me. {name}, with {kept} still on your books.` },
]

export function retentionAskLine(
  kind: 'value' | 'cap', final: boolean, slots: { name: string; kept: string; hit: string }, key: string,
): string {
  return renderStable(final ? ASK_FINAL : kind === 'cap' ? ASK_CAP : ASK_VALUE, {}, `${key}#retain`, slots)
}

/** Every line, for the tests. */
export function retentionPool(): string[] {
  return [...ASK_VALUE, ...ASK_CAP, ...ASK_FINAL].map((v) => v.text)
}
