/**
 * The old broadcasts a career can be shown as (Settings, Match; a classic database asks for one in `rules.era`): three
 * periods, which one a season belongs to, and what the player's setting makes of the database's wish. Pure.
 */
export const CLASSIC_ERAS = ['film', 'earlyColour', 'videotape'] as const
export type ClassicEra = (typeof CLASSIC_ERAS)[number]
/** What a database may ask for: one look for good, or the look of whatever season the career has reached. */
export const ERA_WISHES = [...CLASSIC_ERAS, 'byYear'] as const
export type EraWish = (typeof ERA_WISHES)[number]
/** What the player may choose: `auto` = as the database asks. */
export const ERA_CHOICES = ['auto', 'off', ...CLASSIC_ERAS] as const
export type EraChoice = (typeof ERA_CHOICES)[number]

export const isEraWish = (v: unknown): v is EraWish => typeof v === 'string' && (ERA_WISHES as readonly string[]).includes(v)

/** The look of a season, by the year it starts: black and white, then colour from the late sixties, then tape; today's from 1998. */
export function eraOfYear(year: number): ClassicEra | null {
  return year < 1967 ? 'film' : year < 1980 ? 'earlyColour' : year < 1998 ? 'videotape' : null
}

/** What tonight is shown as; null = today's picture, untouched. */
export function eraShown(choice: EraChoice, wish: EraWish | undefined, year: number): ClassicEra | null {
  if (choice === 'off') return null
  if (choice !== 'auto') return choice
  return wish === 'byYear' ? eraOfYear(year) : wish ?? null
}
