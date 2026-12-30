/** Finds the names of the world in free text: the longest run of capitalized words the index knows, wherever it stands in the sentence. */
const RUN = /\p{Lu}[\p{L}'’.\-]*(?:\s\p{Lu}[\p{L}'’.\-]*)+/gu

export interface FoundName { start: number; end: number; name: string; id: string }

export function findNames(text: string, index: ReadonlyMap<string, string>): FoundName[] {
  const out: FoundName[] = []
  for (const m of text.matchAll(RUN)) {
    const words = [...m[0].matchAll(/\S+/g)].map((w) => ({ at: m.index + w.index, end: m.index + w.index + w[0].length }))
    for (let i = 0; i < words.length - 1; i++) {
      for (let j = words.length - 1; j > i; j--) {
        const raw = text.slice(words[i]!.at, words[j]!.end)
        // As written ("Ty Jr."), without the full stop, without the possessive.
        const bare = raw.replace(/[.'’\-]+$/u, '')
        const name = [raw, bare, bare.replace(/['’]s$/u, '')].find((n) => index.has(n.toLowerCase()))
        if (name === undefined) continue
        out.push({ start: words[i]!.at, end: words[i]!.at + name.length, name, id: index.get(name.toLowerCase())! })
        i = j
        break
      }
    }
  }
  return out
}
