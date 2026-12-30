/**
 * THE DESK on deadline day: what the two insiders say on air, block by block.
 *
 * Every report names a sim fact: a talk that is open (heard and read through
 * the same insiders, with the same odds, as the Wire), how a talk he already
 * reported ended, a club's most pressing need, a man his club would move, a
 * club out of cap room, or a name the GM put out himself. A report on an open
 * talk is one man's read and can be wrong; it never says when a deal lands.
 * No fact, no report: a quiet block stays quiet.
 */
import { capSentences, stableSeed, theClub } from '@engine/story/prose'
import { renderTemplate, type ContentVariant } from '@engine/story/contentEngine'
import { chanceFor, insiderFor, posWord, termWords, wireMoney, WIRE_INSIDERS, type WireBlockFacts, type WireClubFacts, type WireTalkFacts } from '@engine/story/wire'
import { pickFresh } from './staffMeetingLines'
import { clockLabel } from './deadlineClock'
import { AIR_BLOCK_POOL, AIR_CAP_POOL, AIR_FOLLOW_POOL, AIR_NEED_POOL, AIR_SHOP_POOL, AIR_TALK_POOL } from './deadlineRoomLines'

export type AirKind = 'talk' | 'follow' | 'need' | 'block' | 'cap' | 'shop'

export interface AirReport {
  minute: number
  kind: AirKind
  insiderId: string
  text: string
  /** The man it is about, by name. */
  name?: string
  /** The players and clubs named, for links. */
  playerIds: string[]
  teamIds: string[]
  /** The sim record behind it (talk id, player id or club id). */
  source: string
  claim?: 'close' | 'far'
  /** A follow-up: was his earlier read right? */
  right?: boolean
}

/** How a talk ended today, written by the clock when it settles. */
export interface TalkEnd { talkId: string; out: 'done' | 'dead'; minute: number }

/** Blocks in which the desk fills the air with standing facts. */
const STANDING_BLOCKS: readonly number[] = [0, 3, 7, 11]

export interface AirInput {
  seed: number
  year: number
  minute: number
  tick: number
  air: readonly AirReport[]
  ends: readonly TalkEnd[]
  talks: readonly WireTalkFacts[]
  clubs: ReadonlyMap<string, WireClubFacts>
  /** The block, with men who have moved today already taken off. */
  block: readonly WireBlockFacts[]
  /** Clubs that have dealt today: their morning needs and cap no longer stand. */
  dealt: ReadonlySet<string>
  /** Names the GM put out today, not yet reported. */
  shopped: ReadonlyArray<{ playerId: string; name: string; minute: number }>
  user: { teamId: string; name: string; city: string }
  /** Talks the Wire already reported this season. */
  heard: ReadonlySet<string>
  /** The window has shut: he closes out the stories he opened, and opens none. */
  signOff?: boolean
  used: Set<string>
}

const slotsClub = (name: string, k: string): Record<string, string> => ({ [k]: theClub(name), [k[0]!.toUpperCase() + k.slice(1)]: theClub(name, true) })

/** This block's reports, oldest first. At most one follow-up and one new item. */
export function airBlock(i: AirInput): AirReport[] {
  const out: AirReport[] = []
  const key = `${i.seed}|${i.year}|air|${i.tick}`
  const said = new Set(i.air.map((a) => `${a.kind}|${a.source}`))
  const say = (pool: ContentVariant[], ctx: Record<string, string | number | boolean>, k: string, slots: Record<string, string>): string => {
    const v = pickFresh(pool, ctx, `${key}|${k}`, i.used, i.used)
    return v ? capSentences(renderTemplate(v.text, slots)) : ''
  }
  const push = (r: Omit<AirReport, 'minute'>): boolean => {
    if (!r.text) return false
    out.push({ minute: i.minute, ...r })
    return true
  }

  /* 1. He owns what he said earlier. */
  for (const a of i.air) {
    if (a.kind !== 'talk' || said.has(`follow|${a.source}`)) continue
    const end = i.ends.find((e) => e.talkId === a.source)
    if (!end) continue
    const [sellerId, buyerId] = a.teamIds
    const seller = i.clubs.get(sellerId ?? '')
    const buyer = i.clubs.get(buyerId ?? '')
    if (!seller || !buyer) continue
    const right = (a.claim === 'close') === (end.out === 'done')
    const name = a.name ?? 'him'
    if (push({
      kind: 'follow', insiderId: a.insiderId, source: a.source, ...(a.name ? { name: a.name } : {}), playerIds: a.playerIds, teamIds: a.teamIds, right,
      text: say(AIR_FOLLOW_POOL, { out: end.out, called: right ? 'right' : 'wrong' }, a.source, {
        name, at: clockTime(a.minute), ...slotsClub(seller.name, 'seller'), ...slotsClub(buyer.name, 'buyer'),
      }),
    }) && (!i.signOff || out.length >= 3)) break
  }
  if (i.signOff) return out

  /* 2. One new thing, the freshest first. */
  const shop = i.shopped.find((s) => s.minute < i.minute && !said.has(`shop|${s.playerId}`))
  if (shop && push({
    kind: 'shop', insiderId: WIRE_INSIDERS[1]!.id, source: shop.playerId, name: shop.name, playerIds: [shop.playerId], teamIds: [i.user.teamId],
    text: say(AIR_SHOP_POOL, {}, shop.playerId, { name: shop.name, city: i.user.city, ...slotsClub(i.user.name, 'club') }),
  })) return out

  for (const t of i.talks) {
    if (!t.notable || t.shape === 'pickSwap' || i.heard.has(t.id) || said.has(`talk|${t.id}`)) continue
    const ins = insiderFor(i.seed, t.id)
    const seller = i.clubs.get(t.sellerTeamId)
    const buyer = i.clubs.get(t.buyerTeamId)
    if (!ins || !seller || !buyer) continue
    // The same draw the Wire makes: he reads it right as often as he does all year.
    const reads = chanceFor(i.seed, `read|${t.id}|${ins.id}`, ins.read)
    const claim: 'close' | 'far' = reads === t.willClose ? 'close' : 'far'
    if (push({
      kind: 'talk', insiderId: ins.id, source: t.id, claim, name: t.main.name, playerIds: [t.main.id], teamIds: [t.sellerTeamId, t.buyerTeamId],
      text: say(AIR_TALK_POOL, { claim }, t.id, { name: t.main.name, ...slotsClub(seller.name, 'seller'), ...slotsClub(buyer.name, 'buyer') }),
    })) return out
  }

  if (!STANDING_BLOCKS.includes(i.tick)) return out
  const ins = WIRE_INSIDERS[i.tick % WIRE_INSIDERS.length]!.id
  const fresh = [...i.clubs.values()].filter((c) => !i.dealt.has(c.teamId))
  const pick = <T>(xs: T[], k: string): T | undefined => xs.length ? xs[stableSeed(`${key}|${k}`) % xs.length] : undefined
  const order = [['need', 'block', 'cap'], ['block', 'need', 'cap'], ['cap', 'block', 'need']][STANDING_BLOCKS.indexOf(i.tick) % 3]!
  for (const kind of order) {
    if (kind === 'need') {
      const c = pick(fresh.filter((x) => x.need && x.posture === 'contend' && !said.has(`need|${x.teamId}`)), 'need')
      if (c && push({ kind: 'need', insiderId: ins, source: c.teamId, playerIds: [], teamIds: [c.teamId], text: say(AIR_NEED_POOL, {}, 'need', { need: c.need!.label, city: c.city, ...slotsClub(c.name, 'club') }) })) return out
    } else if (kind === 'block') {
      const b = i.block.find((x) => !said.has(`block|${x.player.id}`) && !i.dealt.has(x.teamId) && i.clubs.has(x.teamId))
      const c = b && i.clubs.get(b.teamId)
      if (b && c && push({
        kind: 'block', insiderId: ins, source: b.player.id, name: b.player.name, playerIds: [b.player.id], teamIds: [b.teamId],
        text: say(AIR_BLOCK_POOL, { why: b.reason, asked: b.asked === true }, 'block', {
          name: b.player.name, ask: b.ask, Ask: b.ask[0]!.toUpperCase() + b.ask.slice(1), cap: wireMoney(b.player.salary), age: String(b.player.age), Age: String(b.player.age),
          pos: posWord(b.player.pos), term: termWords(b.player.years), city: c.city, ...slotsClub(c.name, 'club'),
        }),
      })) return out
    } else {
      const c = pick(fresh.filter((x) => x.squeezed && x.cap > x.capUsed && x.cap - x.capUsed < 2_000_000 && !said.has(`cap|${x.teamId}`)), 'cap')
      if (c && push({ kind: 'cap', insiderId: ins, source: c.teamId, playerIds: [], teamIds: [c.teamId], text: say(AIR_CAP_POOL, {}, 'cap', { room: wireMoney(c.cap - c.capUsed), city: c.city, ...slotsClub(c.name, 'club') }) })) return out
    }
  }
  return out
}

const clockTime = (m: number): string => clockLabel(m).replace(/ [AP]M$/, '')
