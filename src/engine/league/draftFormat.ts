/**
 * How many rounds the entry draft runs in the career being played: seven, unless the career chose its own number
 * (src/data/careerRules.ts). The Career installs it when it is built and at every load; stateless helpers (projected
 * rounds, scouting copy) read it, the same way they read the season length.
 */
export const REAL_DRAFT_ROUNDS = 7

let current = REAL_DRAFT_ROUNDS

export function setDraftRounds(rounds: number | undefined): void {
  current = rounds !== undefined && Number.isInteger(rounds) && rounds >= 1 && rounds <= REAL_DRAFT_ROUNDS ? rounds : REAL_DRAFT_ROUNDS
}

export function draftRounds(): number {
  return current
}
