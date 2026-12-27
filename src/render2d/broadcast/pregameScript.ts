/**
 * The running order of the pregame show: which parts, how long, and which graphic is up when. The 3D view builds its show on
 * the same times (render3d/pregame/show.ts), so a man's name is up while he is the one skating out. Pure and seeded.
 */
import type { GameStream } from '@domain'
import type { BroadcastContext, BroadcastPlayer, BroadcastStoryline } from '@engine/story/broadcastStorylines'
import type { OverlayData } from './types'

export type ShowLength = 'full' | 'short' | 'key'
export type ShowPartName = 'rookie' | 'warmup' | 'lights' | 'banner' | 'ceremony'
/** Seconds of each part; the ceremony is introductions, anthem, and the way to the dots. */
export const SHOW_SECS: Record<ShowLength, { rookie: number; warmup: number; warmupAfterRookie: number; lights: number; ceremony: readonly [number, number, number] | null }> = {
  full: { rookie: 10, warmup: 24, warmupAfterRookie: 14, lights: 10, ceremony: [14.2, 5.5, 6] },
  short: { rookie: 4.5, warmup: 5, warmupAfterRookie: 4, lights: 4, ceremony: null },
  key: { rookie: 0, warmup: 0, warmupAfterRookie: 0, lights: 3.5, ceremony: null },
}
/** Banner night (render3d/pregame/bannerNight.ts): every way of watching has it. */
export const BANNER_S: Record<ShowLength, number> = { full: 15, short: 9, key: 8 }
export interface PartTime { name: ShowPartName; from: number; to: number }

/** `night`: the game's seed; the light show runs up to two seconds longer on some nights, taken off the warm-up, so that no two shows cut at the same seconds. */
export function runningOrder(length: ShowLength, rookie: boolean, night?: number, banner = false): PartTime[] {
  const more = night === undefined || length !== 'full' || rookie ? 0 : (Math.imul((night ^ (night >>> 13)) >>> 0, 0x5bd1e995) >>> 0) % 3
  const P = SHOW_SECS[length], out: PartTime[] = []
  const add = (name: ShowPartName, secs: number): void => { const from = out[out.length - 1]?.to ?? 0; if (secs > 0) out.push({ name, from, to: from + secs }) }
  // (short modes open on the lights: the picture that says it is game night)
  if (length !== 'full') { add('lights', P.lights); if (banner) add('banner', BANNER_S[length]) }
  if (rookie) add('rookie', P.rookie)
  add('warmup', (rookie ? P.warmupAfterRookie : P.warmup) - more)
  if (length === 'full') { add('lights', P.lights + more); if (banner) add('banner', BANNER_S.full); if (P.ceremony) add('ceremony', P.ceremony.reduce((a, b) => a + b, 0)) }
  return out
}
/** The long lap: out of the gate, round, and from here (share of its time) the picture is on his team-mates. */
export const MATES_AT = 0.7
/** When each man's name is called, seconds into the introductions. */
export const callAt = (i: number, n: number, intros: number): number => 0.5 + (i * (intros - 3.4)) / Math.max(1, n - 1)

/** The first man in his first game who can skate a lap (a goalie's debut gets a card instead). */
export function rookieOf(ctx: BroadcastContext): { id: string; side: 'home' | 'away'; story: BroadcastStoryline } | null {
  for (const s of ctx.storylines) {
    const p = s.playerId ? ctx.players[s.playerId] : undefined
    if (s.kind === 'debut' && p && p.position !== 'G') return { id: p.id, side: s.side, story: s }
  }
  return null
}

/** The banner that goes up tonight, if one does: the home club's own opener after it won. */
export const bannerOf = (ctx: BroadcastContext): BroadcastStoryline | null => ctx.storylines.find((s) => s.kind === 'bannerNight') ?? null

export interface ShowGraphic { at: number; hold: number; data: OverlayData }

const ordinal = (n: number): string => { const t = n % 100; return `${n}${t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}` }
const points = (p: BroadcastPlayer): number => p.seasonGoals + p.seasonAssists
const skaters = (ctx: BroadcastContext, side: 'home' | 'away'): BroadcastPlayer[] =>
  Object.values(ctx.players).filter((p) => p.side === side && p.position !== 'G').sort((a, b) => points(b) - points(a) || a.id.localeCompare(b.id))
const pct = (v: number): string => `${(v * 100).toFixed(1)}%`

/** The comparisons there are true numbers for tonight. */
function tapes(ctx: BroadcastContext): Array<Extract<OverlayData, { kind: 'headToHead' }>> {
  const out: Array<Extract<OverlayData, { kind: 'headToHead' }>> = []
  const a = skaters(ctx, 'away')[0], h = skaters(ctx, 'home')[0]
  if (a && h && points(a) > 0 && points(h) > 0) out.push({
    kind: 'headToHead', title: 'Leading scorers', awayId: a.id, homeId: h.id,
    rows: [['Goals', String(a.seasonGoals), String(h.seasonGoals)], ['Assists', String(a.seasonAssists), String(h.seasonAssists)], ['Points', String(points(a)), String(points(h))]],
  })
  const ga = ctx.away.goalieId ? ctx.players[ctx.away.goalieId] : undefined, gh = ctx.home.goalieId ? ctx.players[ctx.home.goalieId] : undefined
  if (ga && gh) {
    const [as, ar] = ga.seasonLine.split(' · '), [hs, hr] = gh.seasonLine.split(' · ')
    const played = (ga.seasonSaves ?? 0) > 0 && (gh.seasonSaves ?? 0) > 0
    out.push({ kind: 'headToHead', title: 'In goal tonight', awayId: ga.id, homeId: gh.id, rows: played ? [['Save pct', as!.replace(' SV%', ''), hs!.replace(' SV%', '')], ['Won-lost', ar ?? '', hr ?? '']] : [] })
  }
  const A = ctx.away, H = ctx.home
  if ((A.form?.length ?? 0) >= 3 && (H.form?.length ?? 0) >= 3) out.push({ kind: 'headToHead', title: 'Coming in', form: { away: A.form!.slice(0, 5), home: H.form!.slice(0, 5) }, rows: [['Record', A.record, H.record]] })
  if (A.special && H.special) out.push({ kind: 'headToHead', title: 'Special teams', rows: [['Power play', pct(A.special.pp), pct(H.special.pp)], ['Penalty kill', pct(A.special.pk), pct(H.special.pk)]] })
  return out
}

/** The men a graphic is about, in the order they are shown: the camera is on them while it is up. */
export function aboutWhom(d: OverlayData): string[] {
  if (d.kind === 'headToHead') return [d.awayId, d.homeId].filter((x): x is string => !!x)
  if ((d.kind === 'storyCard' || d.kind === 'manPlate') && d.playerId) return [d.playerId]
  return []
}

/** The long light show (s): the scoreboard counts it in, then the whole bowl with the two clubs' names until BOWL_TO; then it goes down among the men, with nothing over the picture. */
export const COUNT_S = 3, BOWL_TO = 6.1

/** Every graphic of the show, one at a time, on the show's clock (s). */
export function showGraphics(ctx: BroadcastContext, stream: GameStream, length: ShowLength, seed: number): ShowGraphic[] {
  const out: ShowGraphic[] = [], rookie = rookieOf(ctx), lap = length !== 'key' && rookie !== null, banner = bannerOf(ctx)
  let s = seed >>> 0
  const roll = (): number => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296 }
  for (const p of runningOrder(length, lap, seed, !!banner)) {
    const len = p.to - p.from
    if (p.name === 'lights') {
      const title = len > 6 ? COUNT_S + 0.7 : 0.3
      out.push({ at: p.from + title, hold: len > 6 ? BOWL_TO - title - 0.35 : len - title - 0.4, data: { kind: 'showTitle' } })
    } else if (p.name === 'banner' && banner) {
      out.push({ at: p.from + 1.2, hold: len * 0.62 - 1.8, data: { kind: 'storyCard', storylineId: banner.id, title: banner.title, detail: banner.detail, side: banner.side } })
    } else if (p.name === 'rookie' && rookie) {
      const d = ctx.liveStory?.players?.find((q) => q.id === rookie.id), dr = d?.drafted
      const facts: Array<[string, string]> = []
      if (dr) facts.push(['Drafted', `${ordinal(dr.overall)} overall, ${dr.year}`])
      if (d) facts.push(['Age', String(d.age)])
      out.push({ at: p.from + (len > 6 ? 1.2 : 0.4), hold: len > 6 ? len * MATES_AT - 1.5 : len - 0.8, data: { kind: 'manPlate', playerId: rookie.id, kicker: rookie.story.title, facts } })
    } else if (p.name === 'warmup') {
      // (a long warm-up opens on the club itself, with nothing over it)
      const lead = len > 12 ? 3.6 : 0.6, n = Math.max(1, Math.floor((len - lead) / 5)), each = (len - lead) / n
      const cards: OverlayData[] = ctx.storylines.filter((q) => !(lap && q.id === rookie?.story.id) && q !== banner).slice(0, n > 2 ? 2 : 1)
        .map((q) => ({ kind: 'storyCard', storylineId: q.id, title: q.title, detail: q.detail, side: q.side, ...(q.playerId ? { playerId: q.playerId } : {}) }))
      const T = tapes(ctx)
      while (cards.length < n && T.length) cards.push(T.splice(Math.floor(roll() * T.length), 1)[0]!)
      // (the story of the night first; the rest in a different order every night)
      cards.slice(0, n).forEach((data, i) => out.push({ at: p.from + lead + i * each, hold: Math.min(each - 0.7, 5), data }))
    } else if (p.name === 'ceremony') {
      const f = stream.find((e) => e.type === 'frame'), ids = f && f.type === 'frame' ? f.home.map((q) => q.player as string) : [], intros = SHOW_SECS.full.ceremony![0]
      ids.forEach((id, i) => {
        const man = ctx.players[id], from = callAt(i, ids.length, intros), to = i + 1 < ids.length ? callAt(i + 1, ids.length, intros) : intros
        // (gone before the picture cuts to the next man, which is 0.35 s ahead of his name)
        if (man) out.push({ at: p.from + from, hold: to - from - 0.65, data: { kind: 'manPlate', playerId: id, kicker: 'Starting for ' + ctx.homeName, facts: [] } })
      })
    }
  }
  return out
}
