/**
 * THE REVEAL — two seasons after a draft, what each scout said against what
 * the kids turned into (docs/SCOUTING-AUDIT.md, gap 4).
 *
 * On draft morning every scout's board goes on file: where he had each kid he
 * saw, on the whole board, next to the public book. When we pick, the pick goes
 * on file too. Two seasons later the class is judged on the real ratings: every
 * drafted kid ranked by what he is now and what he still projects to (true
 * values, no fog). For each scout: on the kids he ranked, was his order closer
 * to the truth than the public book's? That edge, summed over classes, is his
 * track record and decides how far the GM should trust his eye: the staff board
 * weighs him by it, and his profile says it plainly.
 *
 * PURE. The career gathers the facts; this judges and writes.
 */
import type { ContentVariant } from '@engine/story/contentEngine'
import { pickStable, renderStable } from '@engine/story/prose'

/** A scout's board on file: [playerId, rank on the whole board]. */
export type FiledBoard = Array<[string, number]>

export interface RevealInput {
  /** The scout's ranks on draft morning (kids he saw). */
  board: FiledBoard
  /** The public book's ranks on draft morning. */
  publicRanks: ReadonlyMap<string, number>
  /** The truth two seasons on: rank among the drafted class (1 = best). */
  outcome: ReadonlyMap<string, number>
}

export interface RevealCall {
  playerId: string
  /** His rank, the book's, and the truth, each as an order among the judged kids. */
  his: number
  book: number
  truth: number
  /** Raw ranks as filed (for the words). */
  hisRank: number
  bookRank: number
  truthRank: number
}

export interface ClassVerdict {
  /** Kids judged (he ranked them, the book ranked them, they were drafted). */
  n: number
  /** Mean places off the truth: his order, the book's. */
  err: number
  bookErr: number
  /** bookErr − err: + = he read the class better than the book. */
  edge: number
  /** His best call against the book (he was right where it was wrong), and his worst. */
  best?: RevealCall
  worst?: RevealCall
}

/** Fewer kids than this in a class and it's not a verdict, it's an anecdote. */
export const MIN_JUDGED = 6

/** Order a set of ids by a rank map (ties by id), as 1-based places. */
function orderOf(ids: string[], rank: ReadonlyMap<string, number>): Map<string, number> {
  const sorted = [...ids].sort((a, b) => (rank.get(a) ?? 9999) - (rank.get(b) ?? 9999) || (a < b ? -1 : 1))
  return new Map(sorted.map((id, i) => [id, i + 1] as const))
}

/** Judge one scout on one class. Null when there's too little to judge. */
export function judgeClass(input: RevealInput): ClassVerdict | null {
  const his = new Map(input.board)
  const ids = input.board.map(([id]) => id).filter((id) => input.outcome.has(id) && input.publicRanks.has(id))
  if (ids.length < MIN_JUDGED) return null
  const hisO = orderOf(ids, his)
  const bookO = orderOf(ids, input.publicRanks)
  const truthO = orderOf(ids, input.outcome)
  let err = 0, bookErr = 0
  const calls: RevealCall[] = []
  for (const id of ids) {
    const h = hisO.get(id)!, b = bookO.get(id)!, t = truthO.get(id)!
    err += Math.abs(h - t); bookErr += Math.abs(b - t)
    calls.push({ playerId: id, his: h, book: b, truth: t, hisRank: his.get(id)!, bookRank: input.publicRanks.get(id)!, truthRank: input.outcome.get(id)! })
  }
  err /= ids.length; bookErr /= ids.length
  // A call is his when he was a real distance from the book: the gain is how
  // much closer to the truth he was than the book on that kid.
  const gain = (c: RevealCall): number => Math.abs(c.book - c.truth) - Math.abs(c.his - c.truth)
  const apart = calls.filter((c) => Math.abs(c.his - c.book) >= 3)
  const best = apart.filter((c) => gain(c) >= 3).sort((a, b) => gain(b) - gain(a) || (a.playerId < b.playerId ? -1 : 1))[0]
  const worst = apart.filter((c) => gain(c) <= -3).sort((a, b) => gain(a) - gain(b) || (a.playerId < b.playerId ? -1 : 1))[0]
  return {
    n: ids.length, err: round1(err), bookErr: round1(bookErr), edge: round1(bookErr - err),
    ...(best ? { best } : {}), ...(worst ? { worst } : {}),
  }
}

const round1 = (x: number): number => Math.round(x * 10) / 10

export type TrustKey = 'trust' | 'book' | 'check'

/** Across judged classes: the kid-weighted mean edge decides the label. */
export function trustOf(verdicts: ClassVerdict[]): { key: TrustKey; label: string; edge: number; n: number; weight: number } | null {
  const judged = verdicts.filter((v) => v.n >= MIN_JUDGED)
  if (judged.length === 0) return null
  const n = judged.reduce((s, v) => s + v.n, 0)
  const edge = round1(judged.reduce((s, v) => s + v.edge * v.n, 0) / n)
  const key: TrustKey = edge >= TRUST_EDGE ? 'trust' : edge <= -TRUST_EDGE ? 'check' : 'book'
  // The board's weight on his eye: 0.6 (check his work) .. 1.6 (trust it).
  const weight = Math.max(0.6, Math.min(1.6, 1 + edge * 0.2))
  return { key, label: TRUST_LABEL[key], edge, n, weight: round1(weight) }
}

/** Places-per-kid better (or worse) than the book that earns a label. */
export const TRUST_EDGE = 1.5
export const TRUST_LABEL: Record<TrustKey, string> = {
  trust: 'Trust his eye',
  book: 'About the book',
  check: 'Check his work',
}

const ord = (n: number): string => {
  const v = n % 100
  return `${n}${v >= 11 && v <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}
const surname = (name: string): string => name.split(' ').slice(-1)[0] ?? name

/** One plain sentence on a scout's record, for his profile and the board card. */
export function trustLine(t: { key: TrustKey; edge: number; n: number }, classes: number): string {
  const places = Math.abs(t.edge).toFixed(1)
  const over = `${t.n} drafted kid${t.n === 1 ? '' : 's'} from ${classes} class${classes === 1 ? '' : 'es'}`
  return t.key === 'trust'
    ? `${TRUST_LABEL.trust}: his order beat the book by ${places} places a kid, on ${over}.`
    : t.key === 'check'
      ? `${TRUST_LABEL.check}: the book was ${places} places a kid closer than him, on ${over}.`
      : Math.abs(t.edge) < 0.5
        ? `${TRUST_LABEL.book}: level with the public book, on ${over}.`
        : `${TRUST_LABEL.book}: within ${places} places a kid of the public book, on ${over}.`
}

/** A named call in a line: "2026: had Larsen 12th, the book 30th; he's the 9th-best of the class now." */
export function callLine(year: number, name: string, c: RevealCall, hit: boolean): string {
  return hit
    ? `${year}: had ${surname(name)} ${ord(c.hisRank)}, the book ${ord(c.bookRank)}. He's the ${ord(c.truthRank)}-best of that class now.`
    : `${year}: had ${surname(name)} ${ord(c.hisRank)}, the book ${ord(c.bookRank)}. He's ${ord(c.truthRank)} in that class now.`
}

/* ───────────────────────── the "Two years on" mail ───────────────────────── */

export interface PickReveal {
  name: string
  overall: number
  /** Where he ranks in his class on the real ratings now. */
  truthRank: number
  classSize: number
  /** Each scout who had him on file: name and his rank. */
  takes: Array<{ scout: string; rank: number }>
}

export interface ScoutReveal {
  scout: string
  /** This class: his edge on the book (null = too few kids). */
  edge: number | null
  n: number
  label?: string
}

const HEAD: ContentVariant[] = [
  { id: 'rv.h.1', conditions: {}, text: 'Two years on: the {year} draft' },
  { id: 'rv.h.2', conditions: {}, text: 'The {year} class, two seasons later' },
  { id: 'rv.h.3', conditions: {}, text: 'How the {year} draft aged' },
  { id: 'rv.h.4', conditions: {}, text: '{year} draft: what our scouts got right' },
]

const OPEN: ContentVariant[] = [
  { id: 'rv.o.1', conditions: { picks: true }, text: 'Two seasons is long enough to stop guessing about the {year} class. Here is what we said on draft morning, next to what they turned into.' },
  { id: 'rv.o.2', conditions: { picks: true }, text: 'I pulled our {year} draft boards out of the file and laid them against the kids as they are now. No excuses either way.' },
  { id: 'rv.o.3', conditions: { picks: true }, text: 'The {year} class has two pro seasons behind it. Time to see whose board held up.' },
  { id: 'rv.o.4', conditions: { picks: false }, text: 'We had no picks that stuck from {year}, but the boards are still on file. Here is how each of our scouts read the class, against how it turned out.' },
  { id: 'rv.o.5', conditions: { picks: false }, text: 'Two seasons on from the {year} draft. Nobody of ours to grade, but the scouts\' boards are worth a look.' },
  { id: 'rv.o.6', conditions: { picks: false }, text: 'The {year} boards, two years later. We didn\'t keep anyone from that class, so this one is about the scouts.' },
]

const PICK_CLOSER: ContentVariant[] = [
  { id: 'rv.p.1', conditions: {}, text: '{who} was closest.' },
  { id: 'rv.p.2', conditions: {}, text: 'Closest call: {who}.' },
  { id: 'rv.p.3', conditions: {}, text: 'Give that one to {who}.' },
]

const SCOUT_LINE: ContentVariant[] = [
  { id: 'rv.s.up.1', conditions: { side: 'up' }, text: '{scout} read the class better than the book, about {places} places a kid.' },
  { id: 'rv.s.up.2', conditions: { side: 'up' }, text: '{scout} beat the public board by {places} places a kid.' },
  { id: 'rv.s.up.3', conditions: { side: 'up' }, text: '{scout}\'s order held up: {places} places a kid closer than the book.' },
  { id: 'rv.s.dn.1', conditions: { side: 'down' }, text: '{scout} was {places} places a kid further off than the book.' },
  { id: 'rv.s.dn.2', conditions: { side: 'down' }, text: 'The book beat {scout} by {places} places a kid on this class.' },
  { id: 'rv.s.dn.3', conditions: { side: 'down' }, text: '{scout} missed more than the public board did, {places} places a kid.' },
  { id: 'rv.s.lv.1', conditions: { side: 'level' }, text: '{scout} finished level with the book.' },
  { id: 'rv.s.lv.2', conditions: { side: 'level' }, text: '{scout} was about as close as the public board.' },
  { id: 'rv.s.lv.3', conditions: { side: 'level' }, text: '{scout}: no better and no worse than the book.' },
]

/** The summer mail from the head scout, two seasons after a draft. */
export function revealMail(input: { year: number; picks: PickReveal[]; scouts: ScoutReveal[]; key: string }): { headline: string; body: string } {
  const k = input.key
  const headline = renderStable(HEAD, {}, `${k}:h`, { year: String(input.year) })
  const parts: string[] = [renderStable(OPEN, { picks: input.picks.length > 0 }, `${k}:o`, { year: String(input.year) })]
  for (const p of input.picks.slice(0, 4)) {
    const takes = [...p.takes].sort((a, b) => a.rank - b.rank)
    const said = takes.length === 0
      ? 'None of our scouts had him on file.'
      : takes.map((t) => `${surname(t.scout)} had him ${ord(t.rank)}`).join(', ') + '.'
    let line = `We took ${p.name} ${ord(p.overall)} overall. ${said} Two years on he's the ${ord(p.truthRank)}-best of ${p.classSize} drafted.`
    if (takes.length >= 2) {
      const closest = takes.reduce((b, t) => (Math.abs(t.rank - p.truthRank) < Math.abs(b.rank - p.truthRank) ? t : b))
      const v = pickStable(PICK_CLOSER, {}, `${k}:p:${p.name}`)
      if (v) line += ` ${v.text.replace('{who}', surname(closest.scout))}`
    }
    parts.push(line)
  }
  const judged = input.scouts.filter((s) => s.edge !== null)
  for (const s of judged.slice(0, 5)) {
    const side = s.edge! >= 1 ? 'up' : s.edge! <= -1 ? 'down' : 'level'
    const v = pickStable(SCOUT_LINE, { side }, `${k}:s:${s.scout}`)
    if (!v) continue
    parts.push(v.text.replace('{scout}', s.scout).replace('{places}', Math.abs(s.edge!).toFixed(1)) + (s.label ? ` Over his career: ${s.label.toLowerCase()}.` : ''))
  }
  if (judged.length === 0) parts.push('Too few of the kids our scouts filed on were drafted to grade anyone this year.')
  return { headline, body: parts.join('\n\n') }
}

export const REVEAL_POOLS = { HEAD, OPEN, PICK_CLOSER, SCOUT_LINE }
