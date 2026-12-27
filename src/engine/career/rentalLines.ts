/**
 * What a rival GM says when the deal on the table would send his signed young
 * regular away for a pending free agent (docs/VALUE.md, "Young, signed and
 * already good"). He says why not, and names something he would do.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { renderStable } from '@engine/story/prose'

/** He keeps his man and offers something else. Slots {young} {rental} {offer}. */
const SWAP: ContentVariant[] = [
  { id: 'rn.s1', text: `I'm keeping {young}. For {rental} I'd do {offer}.` },
  { id: 'rn.s2', text: `{rental} could walk this summer and {young} is signed. Take {offer} instead and we have a deal.` },
  { id: 'rn.s3', text: `Not {young}, not for a rental. {offer} for {rental}, yes.` },
  { id: 'rn.s4', text: `{young} stays here. You can have {offer} for {rental}.` },
  { id: 'rn.s5', text: `I want {rental}, but I'm not giving up {young} for a man I might lose in July. How about {offer}?` },
]

/** He would move his man if something that lasts came too. Slots {young} {rental} {ask}. */
const ADD: ContentVariant[] = [
  { id: 'rn.a1', text: `{rental}'s deal is up and {young} is signed. Add {ask} and I'll do it.` },
  { id: 'rn.a2', text: `I can't move {young} for a rental alone. Put {ask} in with {rental} and you've got him.` },
  { id: 'rn.a3', text: `If {rental} leaves in July I have nothing to show for {young}. {ask} on top fixes that.` },
  { id: 'rn.a4', text: `{young} goes if I get something I can keep. {rental} and {ask}, and it's done.` },
]

export function rentalCounterLine(kind: 'swap' | 'add', slots: { young: string; rental: string; assets: string }, key: string): string {
  return renderStable(kind === 'swap' ? SWAP : ADD, {}, `${key}#rental`, { young: slots.young, rental: slots.rental, offer: slots.assets, ask: slots.assets })
    .replace(/(^|[.?!] )([a-z])/g, (_m, lead: string, ch: string) => lead + ch.toUpperCase())
}

/** Every line, for the tests. */
export function rentalPool(): string[] {
  return [...SWAP, ...ADD].map((v) => v.text)
}
