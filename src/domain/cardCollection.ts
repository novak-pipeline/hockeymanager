/**
 * The All Careers binder (docs/CARD-PACKS.md): every card pulled in any career on this machine, kept in
 * one file that no save owns. Pure: the shape of the file, and how a career's cards are folded into it.
 * The main process reads and writes the file (src/main/cardCollection.ts); the renderer draws it.
 *
 * A card is filed once. Two things make it "the same card", and either is enough:
 *  - its key: career + player + season + print, so opening the same pack again adds nothing;
 *  - its slot: career + which card of which earned pack it is, so going back to an old save and playing a
 *    season over cannot fill the same pack twice with different men. The first one filed stays.
 */

/** One card as a career reports it. `view` is the card as drawn (CardView), opaque here. */
export interface CollectionCardIn {
  key: string
  slot: string
  value: number
  view: Record<string, unknown>
}

/** What the loaded career sends: who it is, and every card in its binder. */
export interface CollectionReport {
  career: { id: string; club: string; abbr: string; colors: { primary: number; secondary: number }; gm?: string; firstYear: number; year: number }
  cards: CollectionCardIn[]
}

export interface CollectionCareer {
  id: string
  club: string
  abbr: string
  colors: { primary: number; secondary: number }
  gm?: string
  firstYear: number
  lastYear: number
  /** when this career last reported (ISO) */
  seen: string
}

export interface CollectedCard {
  /** career id */
  career: string
  key: string
  slot: string
  /** the club the GM ran when it was filed, and the season */
  club: string
  year: number
  /** last known book value; frozen while the career is not loaded */
  value: number
  /** the most it was ever worth */
  peak: number
  /** filed on (ISO) */
  added: string
  view: Record<string, unknown>
}

export interface CardCollection {
  version: 1
  careers: CollectionCareer[]
  cards: CollectedCard[]
}

export function emptyCollection(): CardCollection { return { version: 1, careers: [], cards: [] } }

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const str = (x: unknown, max = 200): x is string => typeof x === 'string' && x.length > 0 && x.length <= max
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const okColors = (x: unknown): x is { primary: number; secondary: number } => isObj(x) && num(x['primary']) && num(x['secondary'])

/** The file as read from disk, or null when it is not one. Single bad rows are dropped, not the file. */
export function parseCollection(raw: unknown): CardCollection | null {
  if (!isObj(raw) || raw['version'] !== 1 || !Array.isArray(raw['careers']) || !Array.isArray(raw['cards'])) return null
  return {
    version: 1,
    careers: (raw['careers'] as unknown[]).filter((c): c is CollectionCareer & Record<string, unknown> =>
      isObj(c) && str(c['id']) && str(c['club']) && okColors(c['colors']) && num(c['firstYear']) && num(c['lastYear'])),
    cards: (raw['cards'] as unknown[]).filter((c): c is CollectedCard & Record<string, unknown> =>
      isObj(c) && str(c['career']) && str(c['key']) && str(c['slot']) && num(c['value']) && num(c['peak']) && okView(c['view'])),
  }
}

/** The least a card needs to be drawn. */
function okView(v: unknown): v is Record<string, unknown> {
  return isObj(v) && str(v['id']) && str(v['name']) && num(v['tier']) && str(v['print']) && Array.isArray(v['lines']) && Array.isArray(v['bio'])
}

/** A report from the renderer is checked before it touches the file. */
export function parseReport(raw: unknown): CollectionReport | null {
  if (!isObj(raw) || !isObj(raw['career']) || !Array.isArray(raw['cards'])) return null
  const c = raw['career']
  if (!str(c['id']) || !str(c['club']) || !okColors(c['colors']) || !num(c['firstYear']) || !num(c['year'])) return null
  const cards = (raw['cards'] as unknown[]).filter((x): x is CollectionCardIn & Record<string, unknown> =>
    isObj(x) && str(x['key']) && str(x['slot']) && num(x['value']) && okView(x['view']))
  return { career: c as unknown as CollectionReport['career'], cards }
}

/** Fold a career's binder into the collection. Returns how many cards are new, and whether anything moved. */
export function mergeReport(col: CardCollection, r: CollectionReport, nowISO: string): { added: number; changed: boolean } {
  const id = r.career.id
  const byKey = new Map<string, CollectedCard>()
  const slots = new Set<string>()
  for (const c of col.cards) if (c.career === id) { byKey.set(c.key, c); slots.add(c.slot) }
  let added = 0, changed = false
  for (const c of r.cards) {
    const old = byKey.get(c.key)
    if (old) {
      // the same man off another timeline in another finish is another print: what was filed stays as it was
      if (old.view['finish'] !== c.view['finish'] || old.view['tier'] !== c.view['tier']) continue
      if (old.value === c.value && JSON.stringify(old.view) === JSON.stringify(c.view)) continue
      old.value = c.value
      old.peak = Math.max(old.peak, c.value)
      old.view = c.view
      changed = true
      continue
    }
    if (slots.has(c.slot)) continue
    const row: CollectedCard = { career: id, key: c.key, slot: c.slot, club: r.career.club, year: num(c.view['year']) ? c.view['year'] : r.career.year, value: c.value, peak: c.value, added: nowISO, view: c.view }
    // the marks on the card know what it was worth before this file existed
    if (Array.isArray(c.view['marks'])) for (const m of c.view['marks']) if (num(m) && m > row.peak) row.peak = m
    col.cards.push(row)
    byKey.set(c.key, row)
    slots.add(c.slot)
    added++
  }
  if (added === 0 && !changed && !col.careers.some((c) => c.id === id)) {
    if (r.cards.length === 0) return { added: 0, changed: false } // nothing collected yet: not on the shelf
  }
  const prev = col.careers.find((c) => c.id === id)
  const row: CollectionCareer = {
    id, club: r.career.club, abbr: r.career.abbr, colors: r.career.colors, ...(r.career.gm ? { gm: r.career.gm } : {}),
    firstYear: Math.min(prev?.firstYear ?? r.career.firstYear, r.career.firstYear), lastYear: r.career.year, seen: nowISO,
  }
  if (!prev) { col.careers.push(row); changed = true }
  else if (prev.club !== row.club || prev.lastYear !== row.lastYear || prev.gm !== row.gm) { Object.assign(prev, row); changed = true }
  return { added, changed: changed || added > 0 }
}
