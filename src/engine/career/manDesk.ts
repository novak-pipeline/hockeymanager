/**
 * What is true about one of your men when you ring him (docs/PHONE.md, "You call a player"). Reads the club, changes nothing;
 * the words and the answers are in phone/manCalls.ts, the effects in career.ts (applyPhoneEffect).
 */
import type { Player } from '@domain'
import { FOCUS_WORDS, ROLE_SAID, WANT_WORDS, type ManAsk, type ManTopic } from '@engine/phone/manCalls'
import { dayGap, type PhoneFacts, type PhoneState } from '@engine/phone/types'
import { valuesInOrder } from '@engine/league/negotiation'
import { suggestPlayerFocus } from '@engine/league/practice'
import { effectiveRole, roleFits } from '@engine/league/roles'
import { mannerOf } from '@engine/league/moodReactions'
import type { LockerRoomState } from '@engine/league/lockerRoom'
import { stableSeed } from '@engine/story/prose'
import { numberWord } from '@engine/story/wrapped'

export interface ManHost {
  st: PhoneState
  today: string
  /** Everybody with the big club, and anybody else in the organisation by id. */
  roster: Player[]
  player: (id: string) => Player | undefined
  room: LockerRoomState | null
  captainId?: string
  /** The line, pair or net he has (1 = first), and where his game belongs. Absent: not dressed. */
  tier: (id: string) => number | undefined
  belongs: (id: string) => number | undefined
  tired: (p: Player) => boolean
  playing: boolean
  /** With the farm club (a signed kid can still be with his junior team). */
  farm: (id: string) => boolean
  signed: (id: string) => boolean
  /** Extra practice he has been given. */
  focus: (id: string) => string | undefined
  isMentor: (p: Player) => boolean
  mentorLoad: (id: string) => number
  hasMentor: (id: string) => boolean
  games: (p: Player) => number
  /** His last five games, and the club's run (above zero: wins). */
  lately: (id: string) => { pts: number; games: number }
  run: number
  lastGame: (id: string) => { date: string; pm: number } | undefined
  /** What he wants and where he stands, from his one mind (engine/mind). Absent: read from his mood and character. */
  future?: (p: Player) => { stay: 'yes' | 'maybe' | 'no'; first: string } | null
}

const WHY: Record<string, string> = {
  scratched: 'ice', buried: 'ice', movedDown: 'ice', brokenPromise: 'word', contractSnub: 'deal', ignored: 'unheard', dismissed: 'unheard', tradeRequestIgnored: 'unheard', grievance: 'side',
  friendTraded: 'friend', passedOver: 'letter', letterTaken: 'letter', outInMedia: 'media', calledOut: 'called', splitLine: 'line', roleForced: 'job', coachGone: 'coach', systemClash: 'system',
  movedUp: 'gIce', keptPromise: 'gWord', newDeal: 'gDeal',
}
/** The ones that were your doing: "it was right for the team" makes sense. */
const YOURS = new Set(['ice', 'deal', 'friend', 'letter', 'line', 'job'])
const last = (p: Player): string => p.name.split(' ').slice(1).join(' ') || p.name

/** How much he tells you: what stays with him from your handling, his years here, his nature. */
export function openness(p: Player, games: number): 'open' | 'plain' | 'wary' {
  const kept = (p.moraleMemory ?? []).reduce((n, m) => n + m.weight, 0)
  const x = kept * 3 + (p.personality.loyalty - 10) * 1.5 + Math.min(12, games / 25) + (p.morale - 55) / 4
  // A hothead tells you what is wrong whether he trusts you or not.
  return x >= 8 ? 'open' : x <= -14 && mannerOf(p) !== 'hot' ? 'wary' : 'plain'
}

/** Whether he sees himself here, and what counts most in his next deal. The only place a call reads his future: a deeper stance goes in here. */
export function futureOf(p: Player, h?: Pick<ManHost, 'future'>): { stay: 'yes' | 'maybe' | 'no'; first: string } {
  const mind = h?.future?.(p)
  if (mind) return mind
  const pull = (p.morale - 55) / 3 + (p.personality.loyalty - 10) + (p.moraleMemory ?? []).reduce((n, m) => n + m.weight, 0)
  return { stay: pull >= 5 ? 'yes' : pull <= -7 ? 'no' : 'maybe', first: valuesInOrder(p)[0]! }
}

export function manAsk(h: ManHost, id: string): ManAsk | null {
  const p = h.player(id)
  if (!p || p.retiredYear !== undefined) return null
  const here = h.roster.some((x) => x.id === p.id)
  const goalie = p.position === 'G', D = p.position === 'D'
  const rel = (a: string, b: string): { kind: string; strength: number } | undefined => h.room?.relationships.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a))
  const fam = (a: string, b: string): number => { const k = a < b ? `${a}|${b}` : `${b}|${a}`; return h.room?.familiarity.find(([x]) => x === k)?.[1] ?? 0 }
  const mates = h.roster.filter((x) => x.id !== p.id)
  const open = openness(p, h.games(p))
  const topics: ManTopic[] = []
  const f: PhoneFacts = { playerId: id, name: p.name, last: last(p), age: p.age, open, pro: p.personality.professionalism >= 12, determined: p.personality.determination >= 13, playing: h.playing, sore: false }

  // How he is: the heaviest thing on his mind, if something is.
  const mem = [...(p.moraleMemory ?? [])].filter((m) => WHY[m.kind]).sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
  const sore = mem.find((m) => m.weight <= -1.5), glad = mem.find((m) => m.weight >= 1.5)
  f.mood = p.morale < 45 ? 'low' : p.morale < 66 ? 'mid' : 'high'
  if (sore) { f.why = WHY[sore.kind]!; f.kind = sore.kind; f.sore = true; f.yours = YOURS.has(f.why) } else if (glad && f.mood === 'high') f.why = WHY[glad.kind]!
  const l = here && !goalie && h.playing && p.position !== 'D' ? h.lately(id) : { pts: 0, games: 0 }
  f.form = l.games >= 4 && l.pts >= l.games ? 'hot' : l.games >= 5 && l.pts === 0 ? 'cold' : 'even'
  if (here && h.playing && !f.why && f.mood !== 'low' && Math.abs(h.run) >= 3) f.run = h.run > 0 ? 'won' : 'lost'
  topics.push('mcMood')

  // His ice.
  const tier = here ? h.tier(id) : undefined, fits = h.belongs(id)
  if (!here) f.want = 'farm'
  else if (goalie) f.want = tier === 1 ? 'net' : 'backup'
  else if (tier === undefined) f.want = 'out'
  else {
    f.want = fits === undefined || tier === fits ? 'ok' : tier > fits ? 'more' : 'up'
    f.place = `${['first', 'second', 'third', 'fourth'][tier - 1] ?? 'last'} ${D ? 'pair' : 'line'}`
    if (f.want === 'more') f.higher = tier - 2
  }
  if (!p.injuryStatus && h.playing && (here || h.farm(id))) topics.push('mcRole')

  // His body. A proud or wary man does not say it.
  if (here && !p.injuryStatus && h.playing) {
    f.body = h.tired(p) ? 'worn' : (p.rustGames ?? 0) > 0 ? 'back' : 'fine'
    f.admits = open === 'open' || (open !== 'wary' && p.personality.professionalism >= 11 && p.personality.determination < 16)
    topics.push('mcBody')
  }

  // Who he likes: a friend he also knows on the ice, the man he has played with most, a friend, or whom he does not want.
  if (here && !goalie) {
    const kin = mates.filter((x) => x.position !== 'G' && (x.position === 'D') === D)
    const friend = kin.map((x) => ({ x, r: rel(id, x.id as string) })).filter((x) => x.r?.kind === 'friendship').sort((a, b) => b.r!.strength - a.r!.strength)[0]?.x
    const used = kin.map((x) => ({ x, v: fam(id, x.id as string) })).filter((x) => x.v >= 40 && rel(id, x.x.id as string)?.kind !== 'feud').sort((a, b) => b.v - a.v)[0]?.x
    const foe = mates.find((x) => rel(id, x.id as string)?.kind === 'feud')
    const foeKin = foe && kin.includes(foe) ? foe : undefined
    const pick = friend && fam(id, friend.id as string) >= 40 ? friend : used ?? friend
    if (foeKin && tier !== undefined && h.tier(foeKin.id as string) === tier) Object.assign(f, { tie: 'not', foe: last(foeKin), foeId: foeKin.id as string })
    else if (pick) Object.assign(f, { mate: last(pick), tie: pick === friend ? (fam(id, pick.id as string) >= 40 ? 'both' : 'friend') : 'used', mateId: pick.id as string, beside: tier !== undefined && h.tier(pick.id as string) === tier })
    else if (foeKin) Object.assign(f, { tie: 'not', foe: last(foeKin), foeId: foeKin.id as string })
    else f.tie = 'none'
    topics.push('mcMates')
  }

  // The room, through his eyes: his own quarrel, one between two others, a friend who is down, anybody who is down.
  if (here) {
    const myFoe = mates.find((x) => rel(id, x.id as string)?.kind === 'feud')
    const names = new Map(h.roster.map((x) => [x.id as string, x]))
    const quarrel = h.room?.relationships.find((r) => r.kind === 'feud' && r.a !== id && r.b !== id && names.has(r.a) && names.has(r.b))
    const down = [...mates].filter((x) => x.morale < 45).sort((a, b) => a.morale - b.morale || (a.id < b.id ? -1 : 1))
    const pal = down.find((x) => rel(id, x.id as string)?.kind === 'friendship')
    const mood = h.room?.roomMorale ?? 60
    if (pal) { f.room = 'pal'; f.a = last(pal) } else if (myFoe) { f.room = 'mine'; f.b = last(myFoe) } else {
      // What there is to tell; which of it he thinks of first is his.
      const voice = [...(h.room?.influence ?? [])].filter(([x, v]) => x !== id && names.has(x) && v >= 65).sort((a, b) => b[1] - a[1])[0]?.[0]
      const pals = (h.room?.relationships ?? []).filter((r) => r.kind === 'friendship' && r.strength >= 50 && r.a !== id && r.b !== id && names.has(r.a) && names.has(r.b))
      const two = pals[stableSeed(`pals|${id}`) % Math.max(1, pals.length)]
      const tales: PhoneFacts[] = [
        ...(quarrel ? [{ room: 'feud', a: last(names.get(quarrel.a)!), b: last(names.get(quarrel.b)!) }] : []), ...(down[0] ? [{ room: 'sore', a: last(down[0]) }] : []),
        ...(voice ? [{ room: 'voice', a: last(names.get(voice)!) }] : []), ...(two ? [{ room: 'pals', a: last(names.get(two.a)!), b: last(names.get(two.b)!) }] : []),
        { room: mood >= 66 ? 'good' : mood >= 48 && !quarrel ? 'ok' : quarrel && mood >= 48 ? 'feud' : 'bad', ...(quarrel ? { a: last(names.get(quarrel.a)!), b: last(names.get(quarrel.b)!) } : {}) },
      ]
      Object.assign(f, tales[stableSeed(`room|${id}`) % tales.length])
    }
    topics.push('mcRoom')

    // Somebody who counts in the room can go and talk to a man who is down.
    const infl = h.room?.influence.find(([x]) => x === id)?.[1] ?? 0
    const low = down[0]
    if (low && (h.captainId === id || (h.room?.alternateIds ?? []).includes(id) || infl >= 65) && !p.injuryStatus) {
      const r = rel(id, low.id as string)?.kind
      const lately = h.st.lastOf[`word|${low.id as string}`]
      Object.assign(f, { low: last(low), lowId: low.id as string, leadTook: lately && dayGap(lately, h.today) < 30 ? 'done' : r === 'feud' ? 'no' : r === 'friendship' ? 'pal' : 'yes' })
      topics.push('mcLead')
    }
    // A kid of his kind without anybody.
    if (h.isMentor(p) && h.mentorLoad(id) < 2) {
      const kid = mates.filter((x) => x.age <= 23 && !h.hasMentor(x.id as string) && (x.position === 'G') === goalie && (x.position === 'D') === D && rel(id, x.id as string)?.kind !== 'feud').sort((a, b) => a.age - b.age || (a.id < b.id ? -1 : 1))[0]
      if (kid) { Object.assign(f, { kid: last(kid), kidId: kid.id as string, mentorTook: p.personality.professionalism >= 7 && open !== 'wary' }); topics.push('mcMentor') }
    }
    const g = h.lastGame(id)
    if (g && !goalie && !p.injuryStatus && g.pm <= -3 && dayGap(g.date, h.today) <= 3) { f.minus = numberWord(-g.pm); topics.push('mcNight') }
  }

  // The next deal: what counts most with him, and whether he sees himself here.
  if (p.contract.yearsRemaining <= 2 && !h.signed(id)) {
    const next = futureOf(p, h)
    f.stay = next.stay
    f.want1 = WANT_WORDS[next.first]![stableSeed(`want|${id}`) % 3]!
    topics.push('mcDeal')
  }

  if (!goalie) {
    const now = h.focus(id), weak = suggestPlayerFocus(p)
    f.busy = false
    if (now && FOCUS_WORDS[now]) { f.focus = now; f.now = FOCUS_WORDS[now]!; f.busy = true }
    f.known = FOCUS_WORDS[weak] !== undefined
    if (f.known) f.weak = FOCUS_WORDS[weak]!
    topics.push('mcWork')
    if (here) {
      const is = effectiveRole(p)
      roleFits(p).filter((r) => r.role !== is && r.role !== 'enforcer').slice(0, 3).forEach((r, i) => { const x = 'abc'[i]!; f[`role_${x}`] = ROLE_SAID[r.role]!; f[`id_${x}`] = r.role })
      topics.push('mcJob')
    }
  }
  return { f, topics }
}
