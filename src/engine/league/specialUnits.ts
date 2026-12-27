/**
 * Who goes out on the power play and the penalty kill, by position. A power play is four forwards and a defenceman (three
 * and two when the second defenceman is plainly the better man), a kill two forwards and two defencemen, and one of the
 * forwards takes the draw. (They used to be simply the five best scorers and the four best defenders: units of three and
 * four defencemen with no centre, and a defenceman on the dot - Max, 2026-12-27.)
 */
import type { Lines, Player, PlayerId } from '@domain'

export type SpecialKind = 'pp' | 'pk'
export const UNIT_SIZE: Record<SpecialKind, number> = { pp: 5, pk: 4 }
const UNITS = 2
/** The second defenceman takes the fourth forward's place when he is this much better (scoring + playmaking). */
const SECOND_D_MARGIN = 12

const isD = (p: Player): boolean => p.position === 'D'
const isC = (p: Player): boolean => p.position === 'C'
export const unitValue = (kind: SpecialKind, p: Player): number =>
  kind === 'pp' ? p.composites.scoring + p.composites.playmaking : p.composites.defensiveZone
const ranked = (kind: SpecialKind, men: Player[]): Player[] =>
  men.slice().sort((a, b) => unitValue(kind, b) - unitValue(kind, a) || (a.id < b.id ? -1 : 1))

/** The best unit out of `men` (each once). Order: [forward, the man on the draw, ...forwards, ...defencemen]; a 3-man kill sits index 1, a 4-man power play index 2. */
function pickUnit(kind: SpecialKind, men: Player[]): Player[] {
  const all = ranked(kind, men)
  const F = all.filter((p) => !isD(p))
  const D = all.filter(isD)
  let nF = kind === 'pp' ? 4 : 2
  if (kind === 'pp' && D[1] && (!F[3] || unitValue('pp', D[1]) > unitValue('pp', F[3]) + SECOND_D_MARGIN)) nF = 3
  const fwd = F.slice(0, nF)
  if (fwd.length > 0 && !fwd.some(isC)) {
    const c = F.find(isC)
    if (c) fwd[fwd.length - 1] = c
  }
  const def = D.slice(0, UNIT_SIZE[kind] - nF)
  // (a thin bench: whoever is left)
  for (const p of all) {
    if (fwd.length + def.length >= UNIT_SIZE[kind]) break
    if (!fwd.includes(p) && !def.includes(p)) (isD(p) ? def : fwd).push(p)
  }
  const draw = fwd.filter(isC).sort((a, b) => b.composites.faceoffWin - a.composites.faceoffWin || (a.id < b.id ? -1 : 1))[0]
  const rest = fwd.filter((p) => p !== draw)
  if (!draw) return [...fwd, ...def]
  if (kind === 'pk') return [draw, ...rest, ...def]
  const last = rest.length > 1 ? rest.pop()! : undefined
  return [...rest.slice(0, 1), draw, ...(last ? [last] : []), ...rest.slice(1), ...def]
}

/** Both units from the men dressed; a short bench sends some of the first out again with the second. */
export function buildUnits(kind: SpecialKind, men: Player[]): PlayerId[][] {
  const first = pickUnit(kind, men)
  const left = men.filter((p) => !first.includes(p))
  const again = ranked(kind, first).slice(0, Math.max(0, UNIT_SIZE[kind] - left.length))
  return [first, pickUnit(kind, [...left, ...again])].map((u) => u.map((p) => p.id))
}

/** A unit no coach would draw up: three defencemen or more, a kill that is not two and two, or nobody to take the draw. */
export function misshapen(kind: SpecialKind, unit: Player[]): boolean {
  const d = unit.filter(isD).length
  return (kind === 'pk' ? d !== 2 : d >= 3) || !unit.some(isC)
}

/**
 * The man to take `out`'s place on a unit: a forward for a forward, a defenceman for a defenceman, a centre when the unit has no
 * other; from outside the special teams first. Undefined when the bench is empty.
 */
export function standIn(kind: SpecialKind, out: Player | undefined, mates: Player[], busy: ReadonlySet<string>, men: Player[]): Player | undefined {
  const free = ranked(kind, men).filter((p) => !mates.includes(p))
  const d = mates.filter(isD).length
  const wantD = out ? isD(out) : d < (kind === 'pp' ? 1 : 2)
  const needC = !wantD && !mates.some(isC)
  const rank = (p: Player): number =>
    (isD(p) === wantD ? 0 : 4) + (needC && !isC(p) ? 2 : 0) + (busy.has(p.id as string) ? 1 : 0)
  return free.sort((a, b) => rank(a) - rank(b))[0]
}

const KEY = { pp: 'powerPlayUnits', pk: 'penaltyKillUnits' } as const

/** Units legal again: a man who cannot play is replaced like for like, the rest stay where they were put; built anew only where there are none. */
export function repairUnits(lines: Lines, kind: SpecialKind, men: Player[], players: ReadonlyMap<PlayerId, Player>): boolean {
  const size = UNIT_SIZE[kind]
  const by = new Map(men.map((p) => [p.id as string, p]))
  const was = lines[KEY[kind]]
  const fresh = buildUnits(kind, men)
  const next = Array.from({ length: UNITS }, (_, u): PlayerId[] => {
    const unit = was?.[u]
    if (!unit || unit.length !== size || new Set(unit).size !== size) return fresh[u]!
    return unit.slice()
  })
  next.forEach((unit) => {
    for (let i = 0; i < unit.length; i++) {
      if (by.has(unit[i] as string)) continue
      const mates = unit.filter((_, j) => j !== i).map((id) => by.get(id as string)).filter((p): p is Player => !!p)
      const p = standIn(kind, players.get(unit[i]!), mates, new Set(next.flat() as string[]), men)
      if (p) unit[i] = p.id
    }
  })
  // (nobody left to send: whoever there is)
  const done = next.map((unit, u) => (unit.every((id) => by.has(id as string)) ? unit : fresh[u]!))
  if (was?.length === done.length && was.every((u, i) => u.length === done[i]!.length && u.every((id, j) => id === done[i]![j]))) return false
  lines[KEY[kind]] = done
  return true
}

/** Units the game itself drew up badly (saves from before 2026-12-27): each misshapen one is built again from the men the other does not use. */
export function reshapeUnits(lines: Lines, men: Player[], players: ReadonlyMap<PlayerId, Player>): boolean {
  let changed = false
  const of = (unit: PlayerId[]): Player[] => unit.map((id) => players.get(id)).filter((p): p is Player => !!p)
  for (const kind of ['pp', 'pk'] as const) {
    const units = lines[KEY[kind]]
    units?.forEach((unit, u) => {
      const now = of(unit)
      if (now.length === 0 || !misshapen(kind, now)) return
      const other = new Set(units.filter((q, i) => i !== u && !misshapen(kind, of(q))).flat() as string[])
      const left = men.filter((p) => !other.has(p.id as string))
      const built = pickUnit(kind, left.length >= UNIT_SIZE[kind] ? left : men)
      if (built.length !== UNIT_SIZE[kind] || misshapen(kind, built)) return
      units[u] = built.map((p) => p.id)
      changed = true
    })
  }
  return changed
}
