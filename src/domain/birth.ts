/**
 * When a man was born, for the entry draft's own calendar: a player goes in the year he is 18 by 15 September. The game keeps ages by
 * the year (everybody turns one older in the summer), so only the day decides who waits: born later than that, he goes a year after the
 * others his age. A real man's day stands at the end of his photo's name (name_day_month_year); a made-up man's comes from his id
 * alone, so no other roll moves. Nothing is saved.
 */
interface Man { id: unknown; faceId?: string }

/** The last day a man may turn 18 and still go that June. */
export const DRAFT_CUTOFF = { month: 9, day: 15 } as const
/** Births by month among the 12,000 men of the imported world, in a hundred: hockey picks the older boys of a year. */
const MONTHS = [11, 10, 11, 10, 9, 9, 9, 8, 7, 6, 5, 5] as const
const LENGTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const
const PHOTO = /_(\d{1,2})_(\d{1,2})_\d{4}$/

export function birthdayOf(p: Man): { month: number; day: number } {
  const m = p.faceId === undefined ? null : PHOTO.exec(p.faceId)
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[1]) >= 1 && Number(m[1]) <= 31) return { month: Number(m[2]), day: Number(m[1]) }
  let h = 2166136261
  for (const c of `born:${String(p.id)}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  h = (h ^ (h >>> 16)) >>> 0
  let roll = h % 100, month = 0
  while (roll >= MONTHS[month]!) roll -= MONTHS[month++]!
  return { month: month + 1, day: 1 + (Math.floor(h / 100) % LENGTH[month]!) }
}

/** Born after the draft's day in September: his first draft is a year later than the others' of his age. */
export function lateBorn(p: Man): boolean {
  const { month, day } = birthdayOf(p)
  return month > DRAFT_CUTOFF.month || (month === DRAFT_CUTOFF.month && day > DRAFT_CUTOFF.day)
}
