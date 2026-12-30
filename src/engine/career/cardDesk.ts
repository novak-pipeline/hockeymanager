/**
 * The card desk (docs/CARD-PACKS.md): which career events earn a pack, and the binder as the UI draws
 * it. career.ts calls three hooks (after a sim day, at the season's end, once the draft closes the
 * year) and posts the mail they return; everything else is decided here. Reads only.
 *
 * Most triggers are the Office's: a collectible the wall has just earned (a milestone puck, a
 * challenge, an award, a retired number) is what a pack is for, and its rules are already strict.
 */
import { albumPages, settleAlbum } from './cardAlbum'
import { Rng, deriveSeed } from '@engine/shared/rng'
import { plural, prosaicList, stableSeed } from '@engine/story/prose'
import { PACK_BLURB, PACK_NAMES, packMail, reachHint, spikeMail, storyOfOne } from '@engine/story/cardCopy'
import type { CollectibleItem } from './office'
import { ordinalOf } from '@engine/story/officeCopy'
import type { CollectionReport } from '@domain/cardCollection'
import type { PlayoffLine } from '@engine/story/hockeySoul'
import {
  FINISH_NAMES, TIER_NAMES, bookValue, cardTrend, notePeaks, finishOf, isRookieCard, cupGoalNote, debutNote, draftNote, findSpikes, foilNote, grantPack, markValues,
  playoffNote, queueInsert, weightedOrder,
  type Card, type CardLine, type CardState, type CardWorld, type LegendPrint, type PackOrder, type PackTheme, type SealedPack, type ThemePick,
} from './cardPacks'
import { finishMissions, missionList, wantedPlayers, type MissionDef, type MissionWorld } from './cardMissions'
import { chaseFor, openSets, setsOfSeason, sourceOf, SET_PACKS_PER_SEASON, type ChasePick } from './cardSets'
import type { CardBinderView, CardLineView, CardPackView, CardView } from './views'

/** A season rarely brings more than this many milestone packs; the pucks themselves are not capped. */
export const MILESTONE_PACKS_PER_SEASON = 3

export interface CardMail {
  headline: string
  body: string
  pack: boolean
  playerId?: string
}

export interface CardDesk {
  state: CardState
  world: CardWorld
  missions: MissionWorld
  userTeamId: string
  clubName: string
}

const seasonOf = (y: number): string => `${y}-${String((y + 1) % 100).padStart(2, '0')}`

function pay(d: CardDesk, o: PackOrder, mail: CardMail[]): SealedPack | null {
  if (d.state.keys.includes(o.key)) return null
  const list = missionList(d.state, d.missions, d.world)
  const wanted = wantedPlayers(d.state, list)
  const pack = grantPack(d.state, d.world, { ...o, wanted, chase: chaseOf(d, list) })
  if (!pack) return null
  const m = packMail({ theme: pack.theme, reason: pack.reason, key: `${d.world.seed}:${o.key}`, waiting: d.state.packs.length })
  mail.push({ ...m, pack: true })
  return pack
}

/** The set the next pack leans to, and the men it could bring. */
function chaseOf(d: CardDesk, list: readonly MissionDef[]): { odds: number; picks: ChasePick[] } | null {
  return chaseFor(d.state, d.world, list.filter((m) => m.men && d.state.missions[m.id] === undefined))
}

/** Curated sets start with the club you run and the last seasons played. Called whenever a desk is set up. */
export function readySets(d: CardDesk, closed: readonly number[]): void {
  if (d.world.sets) openSets(d.state, d.world.sets, closed)
}

/** Is a finished set waiting for its pack, with room for it this season? */
export function setPackDue(s: CardState, year: number): boolean {
  return (s.due?.length ?? 0) > 0 && (s.setPaid?.[0] === year ? s.setPaid[1] : 0) < SET_PACKS_PER_SEASON
}

/** Packs for finished sets, two a season at most; the rest keep until the next one. */
function paySets(d: CardDesk, mail: CardMail[]): void {
  const s = d.state, y = d.world.year
  while (setPackDue(s, y)) {
    const id = s.due!.shift()!
    const set = s.sets?.find((x) => x.id === id)
    if (!set) continue
    s.setPaid = [y, (s.setPaid?.[0] === y ? s.setPaid[1] : 0) + 1]
    const rare = missionList(s, d.missions, d.world).find((m) => m.id === id)?.kind === 'rare'
    const rng = new Rng(deriveSeed(d.world.seed, 0xca2df, stableSeed(id)))
    pay(d, {
      theme: rare ? 'set' : 'mission', key: `mission:${id}`, reason: { kind: 'mission', name: set.name },
      ...(rare ? { rare: true, themed: 2, picks: weightedOrder(rng, set.men.filter((m) => d.world.candidate(m.pid)), () => 1).map((m) => ({ pid: m.pid })) } : {}),
    }, mail)
  }
  if (s.due?.length === 0) delete s.due
}

/** Twenty-four stamps buy nothing outside the binder. Each full row earns a Collector pack. */
export function stampPacks(d: CardDesk): void {
  const s = d.state
  while ((s.credit ?? 0) >= 24) {
    s.credit! -= 24
    s.rewards = (s.rewards ?? 0) + 1
    const seen = new Set([...s.cards,...s.packs.flatMap(p => p.cards),...s.inserts].map(c => c.pid))
    const fresh = d.world.pool().filter(p => !seen.has(p.pid))
    const rng = new Rng(deriveSeed(d.world.seed,0xca83,s.rewards))
    const pick = fresh[Math.floor(rng.next() * fresh.length)]
    pay(d,{ theme:'mission', key:'album:' + s.rewards, reason:{kind:'mission',name:'24/24'}, themed:1, picks:pick ? [{pid:pick.pid}] : [] },[])
  }
}

/** Finished collections pay out; a finished draft class comes with a signed card of its first pick. */
export function settleMissions(d: CardDesk): CardMail[] {
  settleAlbum(d)
  const mail: CardMail[] = []
  for (const m of finishMissions(d.state, missionList(d.state, d.missions, d.world), d.world.year)) {
    if (d.state.chase === m.id) delete d.state.chase
    if (m.curated) { (d.state.due ??= []).push(m.id); continue }
    if (m.kind === 'signed' && m.star) {
      const f = d.world.facts(m.star)
      queueInsert(d.state, d.world, m.star, 'auto', `Signed. ${f?.draft ? draftNote(f.draft) : 'Your pick.'}`, 1)
    }
    pay(d, {
      theme: m.kind === 'legends' ? 'legends' : 'mission', key: `mission:${m.id}`, reason: { kind: 'mission', name: m.name },
      themed: m.kind === 'legends' ? 3 : 0,
    }, mail)
  }
  paySets(d, mail)
  stampPacks(d)
  return mail
}

/* ────────────────────────── hook: after a sim day ────────────────────────── */

export interface SeriesWin { round: number; final: boolean; roundName: string; oppId: string; opp: string; score: string }

export interface CupGoal { pid: string; game: number; score: string; date: string; overtime: boolean }

export interface CardDay {
  /** the club played today */
  played: boolean
  /** games this GM has managed (the opening pack says so) */
  gamesManaged: number
  officeItems: readonly CollectibleItem[]
  /** series the club won (already-paid ones are ignored by key) */
  seriesWon: readonly SeriesWin[]
  playoffLines: readonly PlayoffLine[]
  cupName: string
  cupGoal: CupGoal | null
  cupRoster: readonly string[]
  /** time for the monthly look at the price guide */
  checkSpikes: boolean
  awardsThisYear: ReadonlyArray<{ pid: string; award: string }>
  /** this autumn's Hall class, once it is in, when one of them played for you */
  hallNight?: { year: number; men: ReadonlyArray<{ pid: string; name: string }> }
}

const lineScore = (l: PlayoffLine): number =>
  l.position === 'G' ? (l.shotsAgainst >= 60 ? (l.saves / l.shotsAgainst - 0.88) * 180 + l.gp * 0.3 : 0) : l.goals * 1.3 + l.assists

function heroPicks(d: CardDesk, lines: readonly PlayoffLine[], teamId: string, n: number, rng: Rng): ThemePick[] {
  const best = lines.filter((l) => l.teamId === teamId && lineScore(l) > 0).sort((a, b) => lineScore(b) - lineScore(a) || (a.id < b.id ? -1 : 1)).slice(0, n)
  return weightedOrder(rng, best, lineScore).map((l) => ({
    pid: l.id, print: 'playoff',
    note: playoffNote({ y: d.world.year, gp: l.gp, g: l.goals, a: l.assists, ...(l.position === 'G' && l.shotsAgainst > 0 ? { goalie: { sv: Math.round((l.saves / l.shotsAgainst) * 1000) } } : {}) }),
  }))
}

export function cardsAfterDay(d: CardDesk, x: CardDay): CardMail[] {
  const mail: CardMail[] = []
  const { state: s, world: w } = d
  if (x.played && !s.keys.includes('opening')) {
    pay(d, { theme: 'opening', key: 'opening', reason: x.gamesManaged <= 1 ? { kind: 'opening', club: d.clubName } : { kind: 'start' } }, mail)
  }
  const cup = x.seriesWon.find((r) => r.final && !s.keys.includes(`cup:${w.year}`))
  officePacks(d, x.officeItems, mail, !!cup)

  for (const r of x.seriesWon) {
    if (r.final) continue
    const key = `series:${w.year}:${r.round}`
    if (s.keys.includes(key)) continue
    const rng = new Rng(deriveSeed(w.seed, 0xca2d6, stableSeed(key)))
    const ours = heroPicks(d, x.playoffLines, d.userTeamId, 7, rng)
    const theirs = heroPicks(d, x.playoffLines, r.oppId, 5, rng)
    const picks: ThemePick[] = []
    for (let i = 0; i < Math.max(ours.length, theirs.length); i++) { if (ours[i]) picks.push(ours[i]!); if (theirs[i]) picks.push(theirs[i]!) }
    pay(d, { theme: 'playoff', key, reason: { kind: 'series', opp: r.opp, score: r.score, round: r.roundName }, picks, themed: 4 }, mail)
  }
  if (cup) {
    if (x.cupGoal) {
      queueInsert(s, w, x.cupGoal.pid, 'one', cupGoalNote({ cup: x.cupName, game: x.cupGoal.game, score: x.cupGoal.score, opp: cup.opp, date: x.cupGoal.date, overtime: x.cupGoal.overtime }), 2)
    }
    s.cups.push({ y: w.year, pids: [...x.cupRoster], name: x.cupName })
    const rng = new Rng(deriveSeed(w.seed, 0xca2d7, w.year))
    pay(d, {
      theme: 'cup', key: `cup:${w.year}`, reason: { kind: 'cup', cup: x.cupName, opp: cup.opp, score: cup.score },
      picks: heroPicks(d, x.playoffLines, d.userTeamId, 12, rng), themed: 4,
    }, mail)
  }
  if (x.hallNight) {
    pay(d, {
      theme: 'legends', key: `hall:${x.hallNight.year}`, reason: { kind: 'hall', names: x.hallNight.men.map((m) => m.name), year: x.hallNight.year },
      honour: x.hallNight.men.flatMap((m) => [m.pid, m.name]), themed: 3,
    }, mail)
  }
  if (x.checkSpikes) mail.push(...spikes(d, x.awardsThisYear))
  paySets(d, mail)
  stampPacks(d)
  return mail
}

/** Feats worth a pack: pucks, records, titles, long runs, and an early pick's first goal (never a
 *  late pick's, which the Office files straight into the archive). */
function isMark(it: CollectibleItem): boolean {
  switch (it.kind) {
    case 'milestonePuck': case 'recordBroken': case 'divisionTitle': case 'bestRecord': case 'streak': return true
    case 'firstGoal': return it.affinity.length > 0
    default: return false
  }
}

/** "Jonas Oborin, 100th career goal, Dec 20, 2029" from the collectible's own facts. */
function markText(it: CollectibleItem): string {
  const f = it.facts
  const date = f['date'] ? `, ${String(f['date'])}` : ''
  if (it.kind === 'milestonePuck' && f['nth'] && f['stat']) return `${String(f['name'])}, ${String(f['nth'])} career ${String(f['stat'])}${date}`
  // an older save kept the whole headline as the label
  if (it.kind === 'recordBroken' && f['name'] && f['label']) return `${String(f['label']).includes(' broke ') ? String(f['label']) : `${String(f['name'])}, ${String(f['label'])} record`}${f['value'] ? ` (${String(f['value'])})` : ''}${date}`
  if (it.kind === 'firstGoal' && f['name']) return `${String(f['name'])}, first career goal${date}`
  if (it.kind === 'divisionTitle' && f['two']) return `First in ${String(f['division'])}, ${String(f['season'])}`
  if (it.kind === 'divisionTitle' && f['division']) return `${String(f['division'])} champions, ${String(f['season'])}`
  if (it.kind === 'bestRecord' && f['trophy']) return `${String(f['trophy'])}, ${String(f['season'])}`
  if (it.kind === 'streak' && f['plaqueLine']) return String(f['plaqueLine']).replace(/ · /g, ', ')
  return it.plaque
}

/** Packs for what the Office has just put on the wall. */
function officePacks(d: CardDesk, items: readonly CollectibleItem[], mail: CardMail[], cupTonight: boolean): void {
  const { state: s, world: w } = d
  const fresh = items.slice(s.officeSeen)
  if (fresh.length === 0) return
  s.officeSeen = items.length
  const str = (it: CollectibleItem, k: string): string => String(it.facts[k] ?? '')

  for (const it of fresh) {
    const pid = it.playerIds[0]
    if (it.kind === 'firstGame' && pid) {
      const opp = str(it, 'opp')
      queueInsert(s, w, pid, 'rookie', debutNote({ club: d.clubName, date: str(it, 'date'), ...(opp ? { opp } : {}) }))
    }
  }

  // one foil a man, with everything he won on it
  const wins = new Map<string, CollectibleItem[]>()
  for (const it of fresh) if (it.kind === 'award' && it.playerIds[0]) wins.set(it.playerIds[0], [...(wins.get(it.playerIds[0]) ?? []), it])
  for (const [pid, its] of wins) {
    const value = its.length === 1 ? str(its[0]!, 'value') : ''
    queueInsert(s, w, pid, 'foil', foilNote({ award: prosaicList(its.map((i) => str(i, 'award'))), y: its[0]!.year, ...(value ? { value } : {}) }), 2)
  }
  // the playoff MVP's foil goes into the Champions pack won the same night
  if (wins.size > 0 && !cupTonight) {
    pay(d, {
      slot: `awards:${w.year}:${s.keys.filter((k) => k.startsWith(`awards:${w.year}:`)).length}`,
      theme: 'awards', key: `awards:${w.year}:${[...wins.values()][0]![0]!.id}`,
      reason: { kind: 'awards', wins: [...wins.values()].map((its) => ({ name: str(its[0]!, 'name'), awards: its.map((i) => str(i, 'award')) })) },
    }, mail)
  }

  const marks = fresh.filter(isMark)
  const paid = s.keys.filter((k) => k.startsWith(`milestone:${w.year}:`)).length
  if (marks.length > 0 && paid < MILESTONE_PACKS_PER_SEASON) {
    pay(d, {
      slot: `milestone:${w.year}:${paid}`,
      theme: 'milestone', key: `milestone:${w.year}:${marks[0]!.id}`, reason: { kind: 'milestone', marks: marks.map(markText) },
      picks: marks.flatMap((i) => (i.playerIds[0] ? [{ pid: i.playerIds[0], note: `${markText(i)}.` }] : [])), themed: 1,
    }, mail)
  }

  const challenges = fresh.filter((i) => i.kind === 'challenge')
  if (challenges.length > 0) {
    pay(d, {
      theme: 'challenge', key: `challenge:${challenges.map((i) => i.challengeId ?? i.id).join('+')}`,
      reason: { kind: 'challenge', names: challenges.map((i) => str(i, 'challengeName') || i.plaque) },
      picks: challenges.flatMap((i) => i.playerIds.slice(0, 1).map((pid) => ({ pid }))), themed: 1,
    }, mail)
  }

  for (const it of fresh) {
    if (it.kind !== 'retiredNumber') continue
    pay(d, { theme: 'legends', key: `retired:${it.id}`, reason: { kind: 'retired', name: str(it, 'name'), number: str(it, 'number') }, themed: 3,
      slot: `retired:${str(it, 'number')}:${str(it, 'name')}`, honour: [...it.playerIds, str(it, 'name')] }, mail)
  }
}

/** The price guide's rare callout. */
function spikes(d: CardDesk, awards: ReadonlyArray<{ pid: string; award: string }>): CardMail[] {
  const { state: s, world: w } = d
  if (s.cards.length === 0) return []
  notePeaks(s, w)
  const hits = findSpikes(s, w)
  if (hits.length === 0) return []
  const top = Math.max(...s.cards.map((c) => bookValue(c, w)))
  return hits.map(({ card, from, to }) => {
    const award = awards.find((a) => a.pid === card.pid)?.award
    const live = w.facts(card.pid)
    const l = live?.line
    const line = l && l.y === w.year && !l.lg && l.g !== undefined ? { gp: l.gp, g: l.g, a: l.a ?? 0 } : undefined
    return {
      ...spikeMail({
        name: card.name, card: cardShort(card), from, to, best: to >= top, key: `${card.id}:${w.year}`,
        ...(award ? { award } : {}), ...(line ? { line } : {}),
      }),
      pack: false, playerId: card.pid,
    }
  })
}

/* ────────────────────────── hook: the season's end (awards are in) ────────────────────────── */

export interface CardSeasonEnd {
  officeItems: readonly CollectibleItem[]
  awards: ReadonlyArray<{ pid: string; award: string }>
}

export function cardsSeasonEnd(d: CardDesk, x: CardSeasonEnd): CardMail[] {
  const mail: CardMail[] = []
  officePacks(d, x.officeItems, mail, false)
  mail.push(...spikes(d, x.awards))
  return mail
}

/* ────────────────────────── hook: the draft closes the year ────────────────────────── */

export interface CardYearClose {
  officeItems: readonly CollectibleItem[]
  classYear: number
  /** the whole draft in order; `mine` marks the club's own picks */
  draft: ReadonlyArray<{ pid: string; name: string; overall: number; mine: boolean }>
  /** the season's award winners and leaders across the league, best first */
  honours: ReadonlyArray<{ pid: string; note?: string }>
  rank: number
}

export function cardsYearClose(d: CardDesk, x: CardYearClose): CardMail[] {
  const mail: CardMail[] = []
  const { world: w } = d
  officePacks(d, x.officeItems, mail, false)
  if (w.sets) setsOfSeason(d.state, w.sets, w.year)
  if (x.draft.length > 0) {
    const rng = new Rng(deriveSeed(w.seed, 0xca2d8, x.classYear))
    const card = (p: { pid: string }): ThemePick => {
      const f = w.facts(p.pid)
      return { pid: p.pid, print: 'draft', ...(f?.draft ? { note: draftNote(f.draft) } : {}) }
    }
    const mine = x.draft.filter((p) => p.mine)
    const rest = rng.shuffle(mine.slice(1)).slice(0, 2)
    const top = weightedOrder(rng, x.draft.filter((p) => !p.mine).slice(0, 12), (p) => 1 / (3 + p.overall))
    pay(d, {
      theme: 'draft', key: `draft:${x.classYear}`, reason: { kind: 'draft', classYear: x.classYear, picks: mine.map((p) => p.name) },
      picks: [...mine.slice(0, 1), ...rest, ...top].map(card), themed: 4,
    }, mail)
  }
  const rng = new Rng(deriveSeed(w.seed, 0xca2d9, w.year))
  pay(d, {
    theme: 'wrapped', key: `wrapped:${w.year}`, reason: { kind: 'wrapped', y: w.year, rank: x.rank },
    picks: weightedOrder(rng, [...x.honours], () => 1).map((h) => ({ pid: h.pid, ...(h.note ? { note: h.note } : {}) })), themed: 2,
  }, mail)
  markValues(d.state, w)
  return mail
}

/* ────────────────────────── the binder ────────────────────────── */

const PRINT_LABEL: Record<Card['print'], string> = {
  base: '', draft: 'Draft day', rookie: 'Rookie card', playoff: 'Playoffs', foil: 'Award foil', legend: 'Legend', auto: 'Signed', one: 'One of one',
}

function setOf(c: Card): { id: string; label: string } {
  switch (c.print) {
    case 'draft': { const y = c.draft?.y ?? c.y + 1; return { id: `draft-${y}`, label: `${y} draft class` } }
    case 'playoff': return { id: `playoff-${c.y}`, label: `${c.y + 1} playoffs` }
    case 'foil': return { id: 'foil', label: 'Award foils' }
    case 'legend': return { id: 'legend', label: 'Legends' }
    case 'auto': return { id: 'auto', label: 'Signed' }
    case 'one': return { id: 'one', label: 'One of one' }
    case 'rookie': return { id: 'rookie', label: 'Rookie cards' }
    default: if (c.rc) return { id: 'rookie', label: 'Rookie cards' }
      return { id: `base-${c.y}`, label: `${seasonOf(c.y)} league set` }
  }
}

/** "2028 draft card", "2027–28 Bronze card" */
export function cardShort(c: Card): string {
  switch (c.print) {
    case 'draft': return `${c.draft?.y ?? c.y + 1} draft card`
    case 'rookie': return `${seasonOf(c.y)} rookie card`
    case 'playoff': return `${c.y + 1} playoff card`
    case 'foil': return `${seasonOf(c.y)} award foil`
    case 'legend': return 'Legends card'
    case 'auto': return 'signed card'
    case 'one': return 'one of one'
    default: if (c.rc) return `${seasonOf(c.y)} rookie card`
      return `${seasonOf(c.y)} ${TIER_NAMES[c.tier]} card`
  }
}

const sv = (n: number): string => (n >= 1000 ? '1.000' : `.${String(n).padStart(3, '0')}`)
function lineView(l: CardLine, label: string): CardLineView {
  return {
    label, gp: l.gp, ...(l.lg ? { league: l.lg } : {}),
    ...(l.g !== undefined ? { g: l.g } : {}), ...(l.a !== undefined ? { a: l.a } : {}),
    ...(l.w !== undefined ? { w: l.w } : {}), ...(l.so !== undefined ? { so: l.so } : {}),
    ...(l.sv !== undefined ? { sv: sv(l.sv) } : {}), ...(l.pts !== undefined ? { pts: l.pts } : {}),
  }
}

export interface BinderSource {
  desk: CardDesk
  team(id: string): { abbr: string; name: string; colors: { primary: number; secondary: number } } | null
  hasProfile(pid: string): boolean
  retired(pid: string): boolean
}

function heightOf(cm: number): string {
  const inches = Math.round(cm / 2.54)
  return `${Math.floor(inches / 12)}'${inches % 12}"`
}

/** "1998–2014", from first and last season start years */
function yearsOf(l: LegendPrint | undefined): string | undefined {
  if (!l || l.to === undefined) return undefined
  return l.from !== undefined ? `${l.from}–${l.to + 1}` : `Retired ${l.to + 1}`
}

export function cardView(b: BinderSource, c: Card): CardView {
  const w = b.desk.world
  const leg = c.leg
  const legend = c.print === 'legend' || leg !== undefined || (c.print === 'auto' && c.age === undefined)
  const value = bookValue(c, w)
  const team = c.tid ? b.team(c.tid) : null
  const set = setOf(c)
  const lines: CardLineView[] = []
  if (c.line && !legend) lines.push(lineView(c.line, c.line.y !== undefined ? seasonOf(c.line.y) : 'Season'))
  const sameLine = (a: CardLine, z: CardLine): boolean => a.gp === z.gp && a.g === z.g && a.a === z.a && a.w === z.w
  if (leg?.club && !(c.career && sameLine(c.career, leg.club))) lines.push(lineView(leg.club, 'With the club'))
  // a Rookie Card's career is its rookie season, and that has a line of its own
  if (c.career && !isRookieCard(c)) lines.push(lineView(c.career, 'Career'))
  const rc = isRookieCard(c)
  // his first season in the league: this one as it is played, then what was written down when it closed
  const played = rc ? (c.rl && c.rl.y !== w.year ? c.rl : (c.print === 'draft' ? c.rl : w.seasonLine?.(c.pid, c.y) ?? c.rl)) : undefined
  const fin = finishOf(c)
  const draftLine = c.draft ? draftNote(c.draft).slice(0, -1) : undefined
  const details: Array<[string, string]> = []
  if (c.born) details.push(['Born', c.born])
  if (draftLine && !c.note.includes(draftLine) && !rc) details.push(['Drafted', `${c.draft!.y}, round ${c.draft!.r}, ${ordinalOf(c.draft!.o)} overall`])
  if (c.hand) details.push([c.pos === 'G' ? 'Catches' : 'Shoots', c.pos === 'G' ? (c.hand === 'L' ? 'Left' : 'Right') : c.hand === 'L' ? 'Left' : 'Right'])
  const now = b.hasProfile(c.pid) && !legend ? (w.albumFacts ?? w.facts)(c.pid) : null
  let today: string | undefined
  if (b.hasProfile(c.pid) && !legend) {
    if (b.retired(c.pid)) today = 'Retired.'
    else {
      const f = now
      const l = f?.line
      const where = f?.team ? `with the ${f.team}` : 'without a club'
      const stat = l && l.y !== undefined ? (l.g !== undefined ? ` ${l.g + (l.a ?? 0)} points in ${plural(l.gp, 'game')}, ${seasonOf(l.y)}.` : l.sv !== undefined ? ` ${sv(l.sv)} in ${plural(l.gp, 'game')}, ${seasonOf(l.y)}.` : '') : ''
      if (f) today = `${f.age ? `${f.age}, ` : ''}${where}.${stat}`
    }
  }

  const since: Array<[string, string, string]> = []
  if (now && w.year > c.y) {
    const n = (v: number | undefined): string => (v ?? 0).toLocaleString('en-US')
    const gone = b.retired(c.pid)
    if (c.age !== undefined && now.age !== undefined) since.push(['Age', String(c.age), String(now.age)])
    since.push(['Club', c.team ?? 'None', gone ? 'Retired' : now.team ?? 'None'])
    if (now.career) {
      since.push(['Games', n(c.career?.gp), n(now.career.gp)])
      if (c.pos === 'G') since.push(['Shutouts', n(c.career?.so), n(now.career.so)])
      else since.push(['Goals', n(c.career?.g), n(now.career.g)], ['Points', n((c.career?.g ?? 0) + (c.career?.a ?? 0)), n((now.career.g ?? 0) + (now.career.a ?? 0))])
    }
  }
  const story = fin === 'one' ? storyOfOne({
    earned: c.print === 'one', pack: PACK_NAMES[c.from], season: seasonOf(c.y), goalie: c.pos === 'G', retired: b.retired(c.pid),
    ...(c.career && now?.career ? { games: now.career.gp - c.career.gp, points: (now.career.g ?? 0) + (now.career.a ?? 0) - (c.career.g ?? 0) - (c.career.a ?? 0), shutouts: (now.career.so ?? 0) - (c.career.so ?? 0) } : {}),
    ...(now?.team ? { club: now.team } : {}), ...(c.team ? { then: c.team } : {}),
  }) : undefined
  return {
    ...(since.length > 0 ? { since } : {}), ...(story ? { story } : {}),
    id: c.id, playerId: c.pid, hasProfile: b.hasProfile(c.pid), name: c.name, pos: c.pos,
    ...(c.age !== undefined ? { age: c.age } : {}), ...(c.num !== undefined ? { number: c.num } : {}),
    // (a legend printed before he had a portrait gets it now)
    ...((face) => (face ? { faceId: face } : {}))(c.faceId ?? (legend ? w.legend?.(c.pid)?.facts.faceId : undefined)),
    ...(c.tid ? { teamId: c.tid } : {}), ...(c.team ? { team: c.team } : {}),
    ...(team ? { teamAbbr: team.abbr, colors: { ...team.colors } } : {}),
    year: c.y, seasonLabel: legend ? (yearsOf(leg) ?? 'Legends') : seasonOf(c.y),
    tier: c.tier, tierName: TIER_NAMES[c.tier], print: c.print, printLabel: PRINT_LABEL[c.print] || (rc ? 'Rookie card' : ''),
    ...(fin ? { finish: fin, finishName: FINISH_NAMES[fin] } : {}), ...(c.sn ? { serial: `${String(c.sn[0]).padStart(String(c.sn[1]).length, '0')}/${c.sn[1]}` } : {}),
    ...(rc ? { rc: true as const } : {}), ...(played ? { rookieLine: lineView(played, seasonOf(played.y ?? c.y)) } : {}),
    ...(draftLine ? { draftLine } : {}), ...(c.scout ? { scout: c.scout } : {}), ...(details.length > 0 ? { details } : {}),
    ...(legend ? { legend: {
      honours: leg?.honours ?? [], ...(yearsOf(leg) ? { years: yearsOf(leg)! } : {}), ...(leg?.hall ? { hall: leg.hall } : {}),
      ...(/Hall of Fame/.test(c.note) ? { inHall: true as const } : {}), ...(leg?.rafters !== undefined ? { rafters: leg.rafters } : {}),
    } } : {}),
    setId: set.id, setLabel: set.label, note: c.note,
    bio: [c.ht ? heightOf(c.ht) : '', c.wt ? `${Math.round(c.wt * 2.20462)} lb` : '', c.nat ?? ''].filter(Boolean),
    ...(c.hand ? { shoots: c.hand } : {}), lines, fromLabel: `${PACK_NAMES[c.from]} pack`,
    value, trend: cardTrend(c, value), marks: [...c.marks], ...(today ? { today } : {}), isNew: c.fresh === 1,
  }
}

export function packView(b: BinderSource, p: SealedPack): CardPackView {
  const t = b.team(b.desk.userTeamId)
  return {
    id: p.id, theme: p.theme, name: PACK_NAMES[p.theme as PackTheme], blurb: PACK_BLURB[p.theme as PackTheme], date: p.date,
    seasonLabel: seasonOf(p.y), reason: p.reason,
    colors: t ? { ...t.colors } : { primary: 0x1f3a6b, secondary: 0x8a8f99 }, teamId: b.desk.userTeamId, teamAbbr: t?.abbr ?? '',
  }
}

export function binderView(b: BinderSource): CardBinderView {
  const { state: s, world: w } = b.desk
  const cards = s.cards.map((c) => cardView(b, c))
  const byTier: [number, number, number, number] = [0, 0, 0, 0]
  const sets = new Map<string, { id: string; label: string; count: number }>()
  let totalValue = 0, totalTrend = 0
  let best: CardView | null = null
  for (const c of cards) {
    byTier[c.tier]++
    totalValue += c.value
    totalTrend += c.trend
    if (!best || c.value > best.value) best = c
    const set = sets.get(c.setId)
    if (set) set.count++
    else sets.set(c.setId, { id: c.setId, label: c.setLabel, count: 1 })
  }
  const list = missionList(s, b.desk.missions, w)
  const lean = chaseOf(b.desk, list)?.picks[0]?.set
  const newest = new Map<string, Card>()
  for (const c of s.cards) newest.set(c.pid, c)
  const missions = list.map((m: MissionDef) => {
    const done = s.missions[m.id]
    const own = s.due?.includes(m.id) ? { owed: true as const } : {}
    // when any ten will do, the ones you have come first
    const men = m.men && m.need < m.men.length && !m.curated ? [...m.men].sort((x, y) => Number(y.reach === 'owned') - Number(x.reach === 'owned')) : m.men
    const slots = men?.map((x) => {
      const mine = newest.get(x.pid)
      const from = x.reach === 'sealed' ? sourceOf(w, x.pid, m.y, m.draft) : x.reach
      const hint = mine ? '' : reachHint(x.reach === 'sealed' && from === 'gone' ? 'late' : from, seasonOf(m.y))
      return { playerId: x.pid, name: x.name, pos: x.pos || (mine?.pos ?? w.facts(x.pid)?.pos ?? ''), ...(x.why ? { why: x.why } : {}), ...(mine ? { cardId: mine.id } : {}), ...(hint ? { hint } : {}), ...(x.reach === 'gone' ? { gone: true as const } : {}) }
    })
    return {
      id: m.id, name: m.name, blurb: m.blurb, reward: m.reward, have: done !== undefined ? m.need : m.have, need: m.need,
      ...own, ...(slots ? { slots } : {}), ...(m.curated ? { curated: true as const } : {}), ...(s.chase === m.id ? { chased: true as const } : {}), ...(!s.chase && lean === m.name ? { lean: true as const } : {}),
      missing: done !== undefined ? [] : m.missing, done: done !== undefined, ...(done !== undefined ? { doneLabel: seasonOf(done) } : {}),
    }
  })
  const t = b.team(b.desk.userTeamId)
  return {
    clubName: b.desk.clubName, clubId: b.desk.userTeamId, colors: t ? { ...t.colors } : { primary: 0x1f3a6b, secondary: 0x8a8f99 },
    packs: s.packs.map((p) => packView(b, p)), cards, totalValue, totalTrend, bestId: best?.id ?? null, byTier,
    album: albumPages(b.desk), stamps: s.credit ?? 0,
    ...(s.board ? {board:s.board} : {}),
    sets: [...sets.values()], missions, packsThisSeason: s.earned.find(([y]) => y === w.year)?.[1] ?? 0,
    showcase: (s.showcase ?? []).filter((id) => s.cards.some((c) => c.id === id)),
  }
}

/** Cards the showcase page has room for. */
export const SHOWCASE_SIZE = 6

/** Put cards on the showcase page, in this order. */
export function setShowcase(s: CardState, ids: readonly string[]): void {
  s.showcase = [...new Set(ids)].filter((id) => s.cards.some((c) => c.id === id)).slice(0, SHOWCASE_SIZE)
}

/** Chase one unfinished collection with named men in it; null lets the printer pick the one nearest its end. */
export function chaseSet(d: CardDesk, id: string | null): void {
  if (id !== null && missionList(d.state, d.missions, d.world).some((m) => m.id === id && m.men && d.state.missions[m.id] === undefined)) d.state.chase = id
  else delete d.state.chase
}


/** This career's binder as the All Careers collection files it (src/domain/cardCollection.ts). */
export function collectionReport(b: BinderSource, career: { id: string; gm?: string }): CollectionReport {
  const { state: s, world: w } = b.desk
  const t = b.team(b.desk.userTeamId)
  return {
    career: {
      id: career.id, club: b.desk.clubName, abbr: t?.abbr ?? '', colors: t ? { ...t.colors } : { primary: 0x1f3a6b, secondary: 0x8a8f99 },
      ...(career.gm ? { gm: career.gm } : {}), firstYear: s.startYear, year: w.year,
    },
    cards: s.cards.map((c) => {
      // what only makes sense inside the career is left behind: his profile, today, the trend
      const { today: _t, isNew: _n, trend: _r, hasProfile: _p, since: _s, story: _o, ...view } = cardView(b, c)
      void _s; void _o; void _t; void _n; void _r; void _p
      return {
        key: `${c.pid}:${c.leg || c.print === 'legend' ? 'all' : c.y}:${c.print}${c.rc ? ':rc' : ''}`,
        slot: c.slot ?? `old:${c.id}`, value: view.value, view: view as unknown as Record<string, unknown>,
      }
    }),
  }
}
