/**
 * WHERE THE ROOM SPLITS — the staff board built from the scouts' views
 * (docs/SCOUTING-AUDIT.md, gap 3).
 *
 * The staff board starts from the department's value and moves each kid by
 * the scouts who actually saw him (their eyes, scoutEye.ts), weighted by how
 * far the GM trusts each man. When two of them are far apart on a kid the
 * board says so in a line ("Lindqvist has him 9th, Bergstrom 31st") and the
 * pre-draft war room argues it out: each scout gives his reason, the GM goes
 * with one of them or leaves it to the room.
 *
 * PURE. The numbers come from career.getDraftRankings; this holds the knobs,
 * the split line, and the war-room words.
 */
import type { ContentVariant } from '@engine/story/contentEngine'

/** How hard the room's mean lean moves a kid off the department value (value
 *  points per lean point, before the knowledge damp). A scout's own board uses
 *  his lean at full strength; the room's is a mean, so it is gentler. */
export const ROOM_LEAN_SCALE = 0.75

/** Two scouts this many places apart on a kid is a split worth naming. */
export const SPLIT_GAP = 8

/** The staff board names at most this many splits (the widest). */
export const MAX_SPLITS = 10

/** A sunk name (the GM sided with the low scout) drops this many places on draft day. */
export const SINK_PLACES = 5

const ord = (n: number): string => {
  const v = n % 100
  return `${n}${v >= 11 && v <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}
const surname = (name: string): string => name.split(' ').slice(-1)[0] ?? name

export interface SplitTake { scoutName: string; rank: number }

/** "Lindqvist has him 9th, Bergstrom 31st". */
export function splitLine(hi: SplitTake, lo: SplitTake): string {
  return `${surname(hi.scoutName)} has him ${ord(hi.rank)}, ${surname(lo.scoutName)} ${ord(lo.rank)}`
}

/* ─────────────────────── the war room argues it ─────────────────────── */

/** The high scout makes his case. Slots: {last} kid's surname, {rank} his
 *  place on the high scout's board, {reason} his one-line reason (a sentence). */
export const SPLIT_FOR: ContentVariant[] = [
  { id: 'sp.for.1', conditions: {}, text: `I have {last} {rank}, and I'll defend it. {reason}` },
  { id: 'sp.for.2', conditions: {}, text: `{last} is {rank} on my sheet. {reason} I'd take him there and sleep fine.` },
  { id: 'sp.for.3', conditions: {}, text: `Put me down for {last} at {rank}. {reason}` },
  { id: 'sp.for.4', conditions: {}, text: `I'm the high man on {last}, {rank}. {reason} Somebody in this room has to say it.` },
  { id: 'sp.for.5', conditions: {}, text: `{rank} for {last}, and that's me being careful. {reason}` },
]

/** The low scout answers. Slots: {last}, {rank} his place, {reason}, {hi} the high scout's first name. */
export const SPLIT_AGAINST: ContentVariant[] = [
  { id: 'sp.ag.1', conditions: {}, text: `I've got him {rank}. {reason}` },
  { id: 'sp.ag.2', conditions: {}, text: `{hi}, I saw the same kid. {reason} He's {rank} for me.` },
  { id: 'sp.ag.3', conditions: {}, text: `{rank} on mine, and I'm not moving. {reason}` },
  { id: 'sp.ag.4', conditions: {}, text: `I like him fine at {rank}. Not before. {reason}` },
  { id: 'sp.ag.5', conditions: {}, text: `{reason} That's why he's {rank} for me, not higher.` },
]

/** The head scout frames it when the two men are the only ones who saw him,
 *  or when the room has a third opinion. Slots: {last}, {n} scouts who saw him, {room} our board's rank. */
export const SPLIT_FRAME: ContentVariant[] = [
  { id: 'sp.fr.1', conditions: { many: false }, text: `Only the two of them saw {last}, so it's their call against each other. He sits {room} on the board until you pick a side.` },
  { id: 'sp.fr.2', conditions: { many: false }, text: `Two looks, two answers. {last} is {room} for now, splitting the difference.` },
  { id: 'sp.fr.3', conditions: { many: false }, text: `Nobody else of ours got to {last}. The board has him {room}, between them.` },
  { id: 'sp.fr.4', conditions: { many: true }, text: `{n} of us saw {last} and these two are the ends of it. The room has him {room}.` },
  { id: 'sp.fr.5', conditions: { many: true }, text: `{last} has {n} reads on file. These two are furthest apart. He's {room} on the board as it stands.` },
  { id: 'sp.fr.6', conditions: { many: true }, text: `The rest of us are in the middle on {last}. {room} on the board. Your call which way it breaks.` },
]

export const SPLIT_POOLS = { SPLIT_FOR, SPLIT_AGAINST, SPLIT_FRAME }
