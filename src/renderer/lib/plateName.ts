/** A man's surname on a broadcast plate, with his first initial when another man dressed tonight has the same one ("O. Jaatinen"). */
const parts = (full: string): { first: string; last: string } => {
  const p = full.trim().split(/\s+/)
  return { first: p.length > 1 ? p[0]! : '', last: p[p.length - 1] ?? full }
}

export function plateName(id: string, names: Readonly<Record<string, string | undefined>>): string {
  const mine = parts(names[id] ?? id)
  const shared = Object.keys(names).some((k) => k !== id && names[k] !== undefined && parts(names[k]!).last === mine.last)
  return shared && mine.first ? `${mine.first[0]}. ${mine.last}` : mine.last
}
