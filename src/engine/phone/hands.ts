/**
 * How each person types. The same words come out of a 21-year-old's thumb and an
 * owner's differently: capitals, full stops, one long message or three short ones.
 * Only punctuation and capitals change here; the words belong to the pools.
 */
import { stableSeed } from '@engine/story/prose'

export interface Hand {
  /** "ok see you there": no capital at the start of a message. */
  lower: boolean
  /** No full stop at the end of a message. */
  bare: boolean
  /** Sends each sentence on its own. */
  bursts: boolean
}

export type HandKind = 'kid' | 'player' | 'vet' | 'boss' | 'family'

export function handOf(kind: HandKind, key: string): Hand {
  const r = stableSeed(`hand|${key}`) % 100
  switch (kind) {
    case 'kid': return { lower: r < 60, bare: true, bursts: r % 2 === 0 }
    case 'player': return { lower: r < 22, bare: r < 75, bursts: r % 5 === 0 }
    case 'vet': return { lower: false, bare: r < 35, bursts: false }
    case 'family': return { lower: false, bare: r < 40, bursts: r % 2 === 0 }
    case 'boss': return { lower: false, bare: false, bursts: false }
  }
}

const ABBREV = /\b(?:St|Mr|Dr|Jr|J|P|vs)\.$/

/** Split into sentences, without breaking "St. Louis" or ".921". */
function sentences(text: string): string[] {
  const out: string[] = []
  let cur = ''
  for (const part of text.split(/(?<=[.!?])\s+/)) {
    cur = cur ? `${cur} ${part}` : part
    if (ABBREV.test(cur)) continue
    out.push(cur)
    cur = ''
  }
  if (cur) out.push(cur)
  return out
}

/** `names`: words that keep their capital wherever they stand. */
export function typed(text: string, hand: Hand, names: ReadonlySet<string>): string[] {
  const low = (s: string): string => {
    const first = /^[A-Za-z'’]+/.exec(s)?.[0] ?? ''
    if (!first || first === 'I' || /^I['’]/.test(first) || names.has(first.replace(/['’]s$/, '')) || first.toUpperCase() === first) return s
    return s.charAt(0).toLowerCase() + s.slice(1)
  }
  const bits = sentences(text)
  // At most three bubbles: a man who sends eight is a bug, not a character.
  const msgs = hand.bursts && bits.length > 1 && bits.length <= 3 ? bits : [text]
  return msgs.map((m) => {
    let t = m
    if (hand.lower) t = sentences(t).map(low).join(' ')
    if (hand.bare) t = t.replace(/(?<!\.)\.$/, '')
    return t
  })
}
