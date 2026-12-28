/**
 * Why a man feels the way he does, and what would change it (the Dynamics
 * screen, WORK-QUEUE entry U).
 *
 * Reads the dated memories (moraleMemory.ts) together with the facts that move
 * his mood night to night: where he plays against where his game says he
 * belongs, results, his contract, the men he is close to. Every line is
 * something the sim really does to him. No numbers from the ratings.
 *
 * Pure. Own club only: nobody tells you what goes on in another room.
 */
import type { Lines, MoraleMemoryKind, Player } from '@domain'
import { moodFactorsView } from '@engine/league/moraleMemory'
import { friendsOf, moodTies, type MoodTie } from '@engine/league/moodSpread'
import { resultScale } from '@engine/league/moodReactions'
import type { LockerRoomState } from '@engine/league/lockerRoom'
import { prosaicList } from '@engine/story/prose'
import { belongsTiers, boardTiers, tierWord } from './moodDesk'

export interface MoodReason {
  tone: 'positive' | 'negative' | 'neutral'
  text: string
  /** How much a memory still weighs, in words ("Still raw"). */
  strength?: string
}

export interface MoodRead {
  reasons: MoodReason[]
  /** What would settle the worst of it. Absent = nothing to fix. */
  remedy?: {
    text: string
    /** Where to do it. `talk` = have a word with him, here. */
    go?: 'tactics' | 'leadership' | 'profile' | 'talk'
    /** Someone else's mood is the cause: look at him. */
    playerId?: string
  }
  /** The men whose mood rubs off on him most (moodSpread.ts), closest first. */
  around: Array<{ playerId: string; why: MoodTie['why'] }>
  /** You can call him in now. */
  canTalk: boolean
  /** Why not, when there is something to talk about. */
  talkNote?: string
  /** He is waiting on the phone: whose thread. */
  threadId?: string
}

export interface MoodFacts {
  roster: Player[]
  room: LockerRoomState | null
  lines: Lines | undefined
  /** +N won straight, −N without a win. */
  streak: number
  inSeason: boolean
  year: number
  /** A letter is free to give. */
  letterFree: boolean
  /** He has an extension in the drawer already. */
  extended: (id: string) => boolean
  /** Your open promises to him: "More ice time, due Jan 12". */
  promises: (id: string) => string[]
  talk: (p: Player) => { can: boolean; why?: string; threadId?: string }
}

type Entry = MoodReason & { weight: number; key: MoraleMemoryKind | 'role' | 'out' | 'losing' | 'contract' | 'feud' | 'friendDown' | 'other'; who?: Player }

function remedyFor(e: Entry, p: Player, belongs: number | undefined, plays: number | undefined, f: MoodFacts): MoodRead['remedy'] {
  const isD = p.position === 'D'
  const about = p.moraleMemory?.find((m) => m.kind === e.key)?.about ?? {}
  switch (e.key) {
    case 'scratched': case 'out':
      return { text: plays === undefined ? 'Put him back in the lineup.' : 'Keep him in the lineup.', go: 'tactics' }
    case 'buried': case 'movedDown': case 'role':
      return { text: belongs ? `A place on the ${tierWord(belongs, isD)} would settle it.` : 'More ice time would settle it.', go: 'tactics' }
    case 'splitLine':
      return { text: `Play him with ${about.mateFull ?? 'his old linemate'} again.`, go: 'tactics' }
    case 'roleForced': return { text: 'Let him go back to his own role.', go: 'tactics' }
    case 'systemClash': return { text: 'A role that suits him in the new system.', go: 'tactics' }
    case 'brokenPromise': return { text: 'Keep the next thing you tell him. That mends it faster than time does.' }
    case 'contractSnub': return { text: 'Go back to the table with his agent. A signed deal ends it.', go: 'profile' }
    case 'contract': return { text: 'An extension, if you want him here past this season.', go: 'profile' }
    case 'tradeRequestIgnored': return { text: 'A trade, which is what he asked for. Otherwise it takes months to fade.', go: 'profile' }
    case 'ignored': case 'dismissed': return { text: 'Sit down with him and hear him out.', go: 'talk' }
    case 'grievance': return { text: 'Hear his side of it. He thinks you never did.', go: 'talk' }
    case 'feud': return { text: `Keep him and ${e.who?.name ?? 'the other man'} off the same line for a while.`, go: 'tactics' }
    case 'friendTraded': return { text: 'A word from you helps. The rest is time.', go: 'talk' }
    case 'passedOver': case 'letterTaken':
      return f.letterFree
        ? { text: 'Give him an A. You have one to give.', go: 'leadership' }
        : { text: 'A word from you. There is no letter free to give him.', go: 'talk' }
    case 'coachGone': return { text: 'A word from you, and a few weeks with the new coach.', go: 'talk' }
    case 'outInMedia': return { text: 'Tell him where he stands. If he is staying, give him your word on it.', go: 'talk' }
    case 'calledOut': return { text: 'Back him the next time you are asked about him, or tell him yourself.', go: 'talk' }
    case 'losing': return { text: 'Wins. He will come up with the club.' }
    case 'friendDown': return { text: `Find out what is bothering ${e.who?.name ?? 'his friend'}.`, ...(e.who ? { playerId: e.who.id as string } : {}) }
    default: return undefined
  }
}

const MAX_REASONS = 5

/** The read on every man in the room, by player id. */
export function readRoom(f: MoodFacts): Record<string, MoodRead> {
  const tiers = boardTiers(f.lines)
  const belongs = belongsTiers(f.roster)
  const byId = new Map(f.roster.map((p) => [p.id as string, p]))
  const arrived = new Map(f.room?.arrivals ?? [])
  const familiarity = new Map(f.room?.familiarity ?? [])
  const out: Record<string, MoodRead> = {}

  for (const p of f.roster) {
    const id = p.id as string
    const isD = p.position === 'D'
    const has = (...ks: MoraleMemoryKind[]): boolean => (p.moraleMemory ?? []).some((m) => ks.includes(m.kind))
    const list: Entry[] = moodFactorsView(p).filter((m) => m.kind !== 'movedDown' || !has('buried')).map((m) => ({
      tone: m.tone, text: m.note, strength: m.strength, key: m.kind,
      weight: Math.abs(p.moraleMemory?.find((x) => x.kind === m.kind)?.weight ?? 0),
    }))
    const add = (key: Entry['key'], tone: MoodReason['tone'], weight: number, text: string, who?: Player): void => {
      list.push({ key, tone, weight, text, ...(who ? { who } : {}) })
    }

    /* the job */
    const plays = tiers.get(id)
    const should = belongs.get(id)
    if (p.position !== 'G' && p.injuryStatus === null && should !== undefined && tiers.size > 0) {
      if (plays === undefined) {
        if (should <= 2 && !has('scratched')) add('out', 'negative', 3, `Out of the lineup, and good enough for the ${tierWord(should, isD)}`)
      } else if (plays > should && !has('buried', 'movedDown')) {
        add('role', plays - should >= 2 ? 'negative' : 'neutral', plays - should >= 2 ? 3.5 : 1.2,
          `On the ${tierWord(plays, isD)}. The staff think his game belongs on the ${tierWord(should, isD)}`)
      } else if (plays < should && !has('movedUp')) {
        add('other', 'positive', 1.6, `Trusted with a place on the ${tierWord(plays, isD)}`)
      }
    }

    /* results */
    if (f.inSeason && Math.abs(f.streak) >= 3) {
      const care = resultScale(p)
      if (f.streak > 0) add('other', 'positive', Math.min(5, f.streak * 0.8) * care, `${f.streak} wins in a row${care >= 1.15 ? ', and he lives for those' : ''}`)
      else add('losing', 'negative', Math.min(5, -f.streak * 0.8) * care, `${-f.streak} games without a win${care >= 1.15 ? ', and he takes losing hard' : ''}`)
    }

    /* his deal */
    if (p.contract.yearsRemaining <= 1 && !f.extended(id) && !has('contractSnub')) {
      add('contract', p.personality.ambition >= 12 && p.morale < 60 ? 'negative' : 'neutral', p.personality.ambition >= 12 ? 1.8 : 1.0, 'In the last year of his deal, with no extension signed')
    }

    /* the people around him */
    const friends = friendsOf(f.room, id).map((x) => byId.get(x.id)).filter((x): x is Player => !!x)
    const low = friends.find((x) => x.morale < 45)
    if (low) add('friendDown', p.morale < 55 ? 'negative' : 'neutral', 1.5, `${low.name}, a good friend, is unhappy, and it rubs off on him`, low)
    const close = friends.filter((x) => x !== low).slice(0, 2)
    if (close.length > 0) add('other', 'positive', 1.4, `Close with ${prosaicList(close.map((x) => x.name))}`)
    for (const r of f.room?.relationships ?? []) {
      if (r.a !== id && r.b !== id) continue
      const other = byId.get(r.a === id ? r.b : r.a)
      if (!other) continue
      if (r.kind === 'feud' && r.strength >= 25) add('feud', 'negative', 2 + r.strength / 40, `At odds with ${other.name}`, other)
      if (r.kind === 'mentorship') add('other', 'positive', 1.5, r.b === id ? `${other.name} looks out for him` : `Looking after ${other.name}`)
    }
    const wearsC = f.room?.captainId === id
    if (wearsC && !has('captainNamed')) add('other', 'positive', 1.5, 'Wears the C')
    else if (f.room?.alternateIds.includes(id)) add('other', 'positive', 1.2, 'Wears an A')
    for (const t of f.promises(id)) add('other', 'neutral', 1.3, `Holding you to a promise: ${t}`)
    if (arrived.get(id) === f.year) add('other', 'neutral', 0.8, 'New to the room this season')

    // What pulls his mood the way it is really going comes first.
    const sour = p.morale < 55
    list.sort((a, b) => {
      const lead = (e: Entry): number => (sour && e.tone === 'negative' ? 1 : 0)
      return lead(b) - lead(a) || b.weight - a.weight
    })
    const worst = list.filter((e) => e.tone === 'negative').sort((a, b) => b.weight - a.weight)[0]
    const shown = list.slice(0, MAX_REASONS)
    // The thing the remedy is about is always on the list.
    if (worst && !shown.includes(worst)) shown[shown.length - 1] = worst
    const remedy = worst ? remedyFor(worst, p, should, plays, f) : undefined
    const talk = f.talk(p)
    out[id] = {
      reasons: shown.length > 0
        ? shown.map(({ tone, text, strength }) => ({ tone, text, ...(strength ? { strength } : {}) }))
        : [{ tone: 'neutral', text: sour ? 'Down, and he has not said why' : 'Nothing he has brought to the staff' }],
      ...(remedy ? { remedy } : {}),
      around: (f.room ? moodTies(id, f.room, f.lines, familiarity) : [])
        .filter((t) => byId.has(t.id)).sort((a, b) => b.weight - a.weight || (a.id < b.id ? -1 : 1))
        .slice(0, 5).map((t) => ({ playerId: t.id, why: t.why })),
      canTalk: talk.can,
      ...(talk.why ? { talkNote: talk.why } : {}),
      ...(talk.threadId ? { threadId: talk.threadId } : {}),
    }
  }
  return out
}
