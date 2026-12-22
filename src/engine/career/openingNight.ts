/**
 * OPENING NIGHT — the hook the first session ends on (EXCELLENCE B1.2,
 * docs/FIRST-HOUR.md). Camp has broken, the board has had its say, and the
 * next press of Continue jumps a week to the opener: that is the moment a new
 * GM puts the game down. This builds the reason to come back from the save
 * itself — a promise he made with a date on it, a crisis on his roster, or
 * the story already waiting in the first game (a kid's debut, a man facing
 * the club he left, the rival in the other room) — never a generic tease.
 *
 * Pure and JSON-safe: the career gathers the facts (career.ts →
 * getOpeningNight) and this module picks and words them. Every line names a
 * real player, a real club or the GM's own words. Voice: the beat writer's
 * desk preview (game-writing §3), short, specific, no AI tells.
 */
import { theClub } from '@engine/story/prose'

/** A promise the GM made out loud: to the owner in the boardroom, or to a player. */
export interface OpeningPromise {
  /** 'board' = said in the preseason board meeting; 'player' = to a player's face. */
  to: 'board' | 'player'
  /** The GM's words as the save recorded them ("Finish 8th or better"). */
  text: string
  /** The player it was made to (player promises). */
  playerId?: string
  playerName?: string
  /** "January 14" when the promise has an in-season due date. */
  dueDate?: string
}

export interface OpeningNightFacts {
  /** ISO date of the opener. */
  date: string
  opponentTeamId: string
  opponentName: string
  home: boolean
  /** Regular-season games per club. */
  seasonGames: number
  /** The rivalry label for this pairing ("Rivalry Night" / "Grudge Match"), if any. */
  rivalryLabel: string | null
  /** The owner's mandate in his words. */
  mandateText?: string
  promises: OpeningPromise[]
  /** Hurt men on the big-club roster; `key` = one of the club's best six. */
  injured: Array<{ playerId: string; name: string; description: string; gamesRemaining: number; key: boolean }>
  /** Players who have formally asked out, or are openly unhappy, right now. */
  unsettled: Array<{ playerId: string; name: string; kind: 'tradeRequest' | 'unhappy' | 'feud' | 'iceTime' }>
  /** Dressed tonight, no game at this level yet. */
  debuts: Array<{ playerId: string; name: string; age: number; position: string }>
  /** One of ours faces the club he left. */
  oldClub: Array<{ playerId: string; name: string; via: 'trade' | 'signing' }>
  /** One of theirs left our organisation. */
  revenge: Array<{ playerId: string; name: string; via: 'trade' | 'signing'; year: number }>
}

export type OpeningThreadKind = 'promise' | 'crisis' | 'story' | 'stakes'

export interface OpeningThread {
  kind: OpeningThreadKind
  text: string
  /** Deep link to the man it is about. */
  playerId?: string
}

/** The opening-night preview the dashboard and the camp-break screen show. */
export interface OpeningNightView {
  date: string
  /** "Thursday, October 1". */
  dateLabel: string
  opponentTeamId: string
  opponentName: string
  home: boolean
  /** "Home to the Edmonton Klondikers" / "At the Boston Bears". */
  matchup: string
  /** The hook: the most specific thing riding on night one. */
  headline: string
  headlineKind: OpeningThreadKind
  /** Up to three more, each a different kind of thing where the save has them. */
  threads: OpeningThread[]
  /** The headline is about this player (deep link). */
  playerId?: string
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** "2026-10-01" → "Thursday, October 1". */
export function openerDateLabel(iso: string): string {
  const y = Number(iso.slice(0, 4))
  const m = Number(iso.slice(5, 7))
  const d = Number(iso.slice(8, 10))
  if (!(m >= 1 && m <= 12 && d >= 1)) return iso
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return `${WEEKDAYS[wd]}, ${MONTHS[m - 1]} ${d}`
}

const weekday = (label: string): string => label.split(',')[0] ?? label

/** Strip a trailing full stop so a quote can sit inside a sentence. */
const bare = (s: string): string => s.trim().replace(/[.\s]+$/, '')
/**
 * The promise itself, without the record's gloss: "Finish 1st or better — your
 * own raised bar" is quoted as "Finish 1st or better".
 */
const said = (s: string): string => bare(s.split(/\s+[—–]\s+/)[0] ?? s)

/* "the Edmonton Klondikers": club names read with the article in prose (prose.theClub, shared with the Feed and inbox). */

const gamesLabel = (n: number): string => (n === 1 ? '1 game' : `${n} games`)

/**
 * Pick the hook and the supporting threads. Order of claim: a promise with
 * the GM's own words, then a crisis, then the stories the opener carries,
 * then the owner's bar as plain stakes.
 */
export function buildOpeningNight(f: OpeningNightFacts): OpeningNightView {
  const dateLabel = openerDateLabel(f.date)
  const day = weekday(dateLabel)
  const opp = theClub(f.opponentName)
  const matchup = f.home ? `Home to ${opp}` : `At ${opp}`
  const where = f.home ? `home to ${opp}` : `at ${opp}`

  type Cand = OpeningThread & { headline: string; rank: number }
  const cands: Cand[] = []

  // ── promises ──
  for (const p of f.promises) {
    if (p.to === 'board') {
      cands.push({
        kind: 'promise', rank: 0,
        text: `Your word to the owner: "${said(p.text)}". Night one of ${f.seasonGames} is ${day}.`,
        headline: `You told the owner "${said(p.text)}". The count starts ${day}, ${where}.`,
      })
    } else if (p.playerName) {
      const due = p.dueDate ? `, due by ${p.dueDate}` : ''
      cands.push({
        kind: 'promise', rank: 1, ...(p.playerId ? { playerId: p.playerId } : {}),
        text: `${p.playerName} has your promise on the record: "${bare(p.text)}"${due}.`,
        headline: `${p.playerName} has your word: "${bare(p.text)}"${due}. He'll be watching the lineup ${day}.`,
      })
    }
  }

  // ── crisis ──
  const hurt = [...f.injured].sort((a, b) => Number(b.key) - Number(a.key) || b.gamesRemaining - a.gamesRemaining)
  const keyHurt = hurt.filter((h) => h.key)
  if (keyHurt.length > 0) {
    const h = keyHurt[0]!
    const out = h.gamesRemaining > 1 ? `out about ${gamesLabel(h.gamesRemaining)}` : 'a game-time decision at best'
    cands.push({
      kind: 'crisis', rank: 2, playerId: h.playerId,
      text: `${h.name} (${h.description.toLowerCase()}) is ${out}.`,
      headline: `${h.name} won't be in the lineup ${day}: ${h.description.toLowerCase()}, ${out}. Somebody has to fill his minutes ${where}.`,
    })
  } else if (hurt.length >= 2) {
    cands.push({
      kind: 'crisis', rank: 4,
      text: `${hurt.length} men are on the injury list for the opener, ${hurt.slice(0, 2).map((h) => h.name).join(' and ')} among them.`,
      headline: `${hurt.length} men start the season hurt, ${hurt.slice(0, 2).map((h) => h.name).join(' and ')} among them.`,
    })
  }
  const asks = f.unsettled.find((u) => u.kind === 'tradeRequest')
  if (asks) {
    cands.push({
      kind: 'crisis', rank: 2, playerId: asks.playerId,
      text: `${asks.name} has asked to be traded, and he's still in the room.`,
      headline: `${asks.name} wants out, and the season starts ${day} with him still in your room.`,
    })
  } else {
    const sore = f.unsettled.find((u) => u.kind === 'feud' || u.kind === 'unhappy' || u.kind === 'iceTime')
    if (sore) {
      const what = sore.kind === 'feud' ? 'has a problem with a teammate'
        : sore.kind === 'iceTime' ? 'wants a bigger role'
          : 'is unsettled'
      cands.push({
        kind: 'crisis', rank: 5, playerId: sore.playerId,
        text: `${sore.name} ${what} and is waiting on your answer.`,
        headline: `${sore.name} ${what}, and he's waiting on your answer before the opener.`,
      })
    }
  }

  // ── the stories in the game itself ──
  const old = f.oldClub[0]
  if (old) {
    const left = old.via === 'trade' ? 'the club that traded him' : 'the club he left'
    cands.push({
      kind: 'story', rank: 3, playerId: old.playerId,
      text: `${old.name} opens against ${opp}, ${left}.`,
      headline: `${old.name} starts his season against ${opp}, ${left}. ${day}, ${f.home ? 'in your building' : 'in theirs'}.`,
    })
  }
  const rev = f.revenge[0]
  if (rev) {
    const how = rev.via === 'trade' ? `traded away in ${rev.year}` : `walked from your organisation in ${rev.year}`
    cands.push({
      kind: 'story', rank: 3, playerId: rev.playerId,
      text: `${rev.name} is on the other side, ${how}.`,
      headline: `${rev.name}, ${how}, is in ${opp}'s lineup ${day}.`,
    })
  }
  if (f.debuts.length > 0) {
    const d = f.debuts[0]!
    const more = f.debuts.length > 1 ? ` ${f.debuts[1]!.name} too.` : ''
    cands.push({
      kind: 'story', rank: 3, playerId: d.playerId,
      text: `${d.name}, ${d.age}, plays his first big-league game.${more}`,
      headline: `${d.name} is in the opening-night lineup. ${day}, ${where}, the ${d.age}-year-old plays his first big-league game.`,
    })
  }
  if (f.rivalryLabel) {
    cands.push({
      kind: 'story', rank: 6,
      text: `${f.rivalryLabel} on the schedule: ${opp}.`,
      headline: `The season opens with ${f.rivalryLabel === 'Grudge Match' ? 'a grudge match' : 'a rivalry night'}, ${where}, ${day}.`,
    })
  }

  // ── plain stakes: the owner's bar ──
  if (f.mandateText) {
    cands.push({
      kind: 'stakes', rank: 7,
      text: `The owner's bar for the year: "${bare(f.mandateText)}".`,
      headline: `The owner's bar is "${bare(f.mandateText)}". Night one of ${f.seasonGames} is ${day}, ${where}.`,
    })
  }

  cands.sort((a, b) => a.rank - b.rank)
  const head = cands[0]
  if (!head) {
    return {
      date: f.date, dateLabel, opponentTeamId: f.opponentTeamId, opponentName: f.opponentName, home: f.home, matchup,
      headline: `Night one of ${f.seasonGames} is ${day}, ${where}.`, headlineKind: 'stakes', threads: [],
    }
  }
  // Threads: one of each other kind first, then whatever is left, three at most.
  // One word to the owner is enough: a second ("A playoff berth" under "first overall") reads as filler.
  const boardHead = head.kind === 'promise' && head.rank === 0
  const rest = cands.slice(1).filter((c) => !(boardHead && c.kind === 'promise' && c.rank === 0))
  const threads: OpeningThread[] = []
  const used = new Set<Cand>()
  const kinds: OpeningThreadKind[] = ['promise', 'crisis', 'story', 'stakes']
  for (const k of kinds) {
    if (threads.length >= 3) break
    const c = rest.find((x) => x.kind === k && x.kind !== head.kind)
    if (c) { threads.push(strip(c)); used.add(c) }
  }
  for (const c of rest) {
    if (threads.length >= 3) break
    if (!used.has(c)) { threads.push(strip(c)); used.add(c) }
  }
  return {
    date: f.date, dateLabel, opponentTeamId: f.opponentTeamId, opponentName: f.opponentName, home: f.home, matchup,
    headline: head.headline, headlineKind: head.kind, threads,
    ...(head.playerId ? { playerId: head.playerId } : {}),
  }
}

function strip(c: OpeningThread & { headline: string; rank: number }): OpeningThread {
  return { kind: c.kind, text: c.text, ...(c.playerId ? { playerId: c.playerId } : {}) }
}
