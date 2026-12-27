/**
 * Who has a reason to get in touch today, and what you could start yourself
 * (docs/PHONE.md). Reads a plain picture of the club the career hands over; every fact
 * a line can name comes from here. Also the volume rules: the phone rings now and then,
 * it never spams.
 */
import type { Rng } from '@engine/shared/rng'
import { injurySpell } from '@engine/story/injuryTime'
import { prosaicList, plural, stableSeed } from '@engine/story/prose'
import { agmTook, openTalkIn, receive, settle, type PhoneHost } from './desk'
import { TIRED_FATIGUE } from '@engine/league/condition'
import { unquote } from '@engine/league/moraleMemory'
import { closeStale } from './stale'
import { storyOf } from './stories'
import { addDays, dayGap, whenSaid, type PhoneFacts, type PhoneState } from './types'

/** What you told him, ready to stand between a line's own quote marks: the promise is kept as the answer you clicked,
 *  marks and full stop included. */
const myWords = (text: string): string => unquote(text.replace(/^Promised at the table: /, '')).replace(/\.$/, '')

export type Voice = 'quiet' | 'loud' | 'dry'
export interface PhoneMan {
  id: string
  name: string
  age: number
  pos: string
  goalie: boolean
  voice: Voice
  determined: boolean
  morale: number
  fatigue: number
  /** Tired by the staff's rule (condition.ts, isTired); in the playoffs he must stand out. Absent = the level alone. */
  worn?: boolean
  /** One of the club's best half-dozen. */
  top: boolean
  /** Games for this club, all seasons. */
  games: number
  agent: string
  hurt?: { what: string; days: number; total: number }
  last?: { date: string; opp: string; goals: number; assists: number; saves: number; shotsAgainst: number; won: boolean }
  /** Games in a row without a point (skaters). */
  dry: number
  /** His last seven days: games played, and minutes a night in them. */
  load?: { games: number; min: number }
  /** He has put his name on his next deal already. */
  signed?: true
  /** Extension or new deal can be talked about: his camp's own number, in words. */
  ask?: () => { ask: string; years: string; combative: boolean; leaker: boolean } | null
}
export interface PhoneGm { teamId: string; name: string; club: string; city: string; persona: 'shark' | 'stone' | 'straight'; rel: number; tight: boolean; /** The playoffs are on and he is not in them any more. */ out?: true }
export interface PhoneWorld {
  today: string
  /** Regular season or playoffs: games are being played. */
  playing: boolean
  trading: boolean
  club: { nick: string; city: string; games: number; place: string }
  names: { coach: string; agm: string; captain?: string; captainId?: string }
  men: PhoneMan[]
  /** The run they are on, and the day it began. */
  run: { kind: 'W' | 'L'; n: number; from: string } | null
  lastGame?: { date: string; teamId: string; us: number; them: number }
  next: Array<{ date: string; teamId: string }>
  /** Days to the trade deadline, while it is still ahead. */
  deadlineIn?: number
  /** The first days of free agency. */
  july?: true
  /** What our own roster is short of, in words. */
  myNeed?: string
  /** Our latest playoff series this spring. `on`: the last game in it. */
  series?: { id: string; opp: string; us: number; them: number; on: string; state: 'live' | 'won' | 'lost'; cup: boolean }
  /** Does the club still hold his rights, up here or on the farm? */
  own: (playerId: string) => boolean
  /** A boy a scout named: still open, on your watch list, or drafted. */
  kidIs: (playerId: string) => 'open' | 'watched' | 'gone'
  gms: PhoneGm[]
  board: { mood: 'high' | 'mid' | 'low'; mandate: string }
  roomMorale: number
  kept: Array<{ id: string; playerId: string; text: string; on: string }>
  scouts: Array<{ id: string; name: string }>
  /** Lazy looks, only asked for when the phone may ring. */
  feeler: (rng: Rng) => { teamId: string; playerId: string; need: string } | null
  freeAgent: (rng: Rng) => { id: string; name: string; age: number; pos: string; agent: string; ask: string; years: string; why: 'need' | 'hurt' | 'thin' | 'better' | 'july'; hurtLast?: string; bodies?: string } | null
  kid: (scoutId: string, rng: Rng) => { id: string; name: string; age: number; pos: string; club: string; reason: string; doubt?: string } | null
  trade: () => { id: string; teamId: string; ours: string; ourStat: string; theirs: string; theirStat: string; oursId: string; theirsId: string } | null
  needOf: (teamId: string) => { need: string; mover?: string } | null
  /** Where a man who left is now. */
  whereIs: (playerId: string) => { name: string; teamId?: string; club?: string; city?: string; stat?: string; retired: boolean; voice: Voice; agent: string } | null
  rng: (salt: number) => Rng
}

export const last = (n: string): string => n.trim().split(/\s+/).slice(1).join(' ') || n
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const num = (n: number): string => NUM[n] ?? String(n)
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function lineWords(l: NonNullable<PhoneMan['last']>, goalie: boolean): string {
  if (goalie) return l.saves === l.shotsAgainst ? `${l.saves} saves and nothing past you` : `${l.saves} saves`
  const bits = [l.goals > 0 ? plural(l.goals, 'goal').replace(/^\d+/, (n) => (n === '1' ? 'a' : num(Number(n)))) : '', l.assists > 0 ? plural(l.assists, 'assist').replace(/^\d+/, (n) => (n === '1' ? 'an' : num(Number(n)))) : ''].filter(Boolean)
  return prosaicList(bits)
}
/** The same line told by somebody else: nothing past HIM. */
const lineAbout = (l: NonNullable<PhoneMan['last']>, goalie: boolean): string => lineWords(l, goalie).replace(' and nothing past you', ' and a shutout')

export function goodNight(m: PhoneMan, today: string): boolean {
  const l = m.last
  if (!l || dayGap(l.date, today) > 4 || m.hurt) return false
  return m.goalie ? l.won && l.shotsAgainst >= 25 && l.shotsAgainst - l.saves <= 2 : l.goals + l.assists >= 2
}

function manFacts(m: PhoneMan): PhoneFacts {
  return {
    playerId: m.id, name: m.name, last: last(m.name), age: m.age, pos: m.pos, voice: m.voice, determined: m.determined, goalie: m.goalie, agent: m.agent, games: m.games,
    ...(m.hurt ? { injury: m.hurt.what, left: injurySpell(m.hurt.days) } : {}),
    ...(m.last ? { opp: m.last.opp, line: lineAbout(m.last, m.goalie) } : {}),
    ...(m.load ? { load: `${num(m.load.games)} games in seven nights`, min: m.load.min } : {}),
    ...(m.dry >= 5 ? { dry: `${num(m.dry)} games without a point` } : {}),
  }
}
const gmFacts = (g: PhoneGm): PhoneFacts => ({ teamId: g.teamId, gmName: g.name, club: g.club, city: g.city, persona: g.persona, voice: g.persona, warm: g.rel >= 60, tight: g.tight })

/* ─────────────────────────── somebody has a reason ─────────────────────────── */

export interface Candidate { story: string; threadId: string; f: PhoneFacts; key?: string; /** May come the day after another one. */ soon?: true }

const since = (st: PhoneState, key: string, today: string): number => (st.lastOf[key] ? dayGap(st.lastOf[key]!, today) : 9999)

function may(st: PhoneState, c: { story: string; threadId: string; key?: string }, today: string, hot = false): boolean {
  const def = storyOf(c.story)!
  if (c.key && st.done.includes(c.key)) return false
  if (openTalkIn(st, c.threadId)) return false
  return since(st, c.story, today) >= (hot ? def.hotEvery ?? def.every : def.every) && since(st, `${c.story}|${c.threadId}`, today) >= def.everyMan
}

/** In a season a skater lives between 0 and about 25: eight a game, minus twelve a day off. Two nights in a row at the
 *  end of a full week leaves him up here. */
export const TIRED_AT = TIRED_FATIGUE
const TIRED_GAMES = 4

/** Something big is on: the phone may be livelier (docs/PHONE.md). */
export function hotOf(w: PhoneWorld): 'deadline' | 'july' | 'playoffs' | 'streak' | null {
  if (w.deadlineIn !== undefined && w.deadlineIn <= 7) return 'deadline'
  if (w.july) return 'july'
  if (w.series?.state === 'live') return 'playoffs'
  return w.playing && (w.run?.n ?? 0) >= 5 ? 'streak' : null
}

/** The reasons that are plain facts today, strongest first. */
export function reasons(st: PhoneState, w: PhoneWorld): Candidate[] {
  const out: Candidate[] = []
  const t = w.today
  const staff = { coach: w.names.coach, agm: w.names.agm }
  // A man you traded away writes the day after; the boy at home the same week.
  for (const g of st.gone) {
    const age = dayGap(g.on, t)
    const at = age <= 200 ? w.whereIs(g.id) : null
    if (!at) continue
    if (g.how === 'traded' && at.club && !at.retired) {
      if (st.favourite === g.id && age <= 10) {
        const fresh = w.men.filter((m) => m.top && !m.goalie && m.id !== g.id)[0]
        out.push({ story: 'favGone', threadId: 'family:nephew', key: `favgone:${g.id}`, soon: true, f: { playerId: g.id, name: at.name, last: last(at.name), ...(fresh ? { newFav: last(fresh.name), newFavId: fresh.id } : {}) } })
      }
      const base: PhoneFacts = { playerId: g.id, name: at.name, last: last(at.name), club: at.club, city: at.city ?? at.club, games: g.games, voice: at.voice, agent: at.agent, playing: w.playing }
      if (age >= 1 && age <= 8 && g.games >= 60) out.push({ story: 'bye', threadId: `player:${g.id}`, key: `bye:${g.id}:${g.on}`, soon: true, f: base })
      const said = [...st.memory].reverse().find((m) => m.threadId === `player:${g.id}` && m.story === 'bye')
      const meet = w.next.find((n) => n.teamId === at.teamId)
      if (said && meet && dayGap(t, meet.date) <= 2 && dayGap(said.on, t) >= 5) {
        const gap = dayGap(t, meet.date)
        out.push({ story: 'face', threadId: `player:${g.id}`, key: `face:${g.id}`, soon: true, f: { ...base, said: said.said.replace(/\.$/, ''), remembers: true, when: whenSaid(said.on, t), whenBare: whenSaid(said.on, t).replace(/^in /, ''), gameOn: meet.date, day: gap <= 0 ? 'tonight' : gap === 1 ? 'tomorrow' : WEEKDAY[new Date(`${meet.date}T12:00:00Z`).getUTCDay()]! } })
      }
    }
    if (g.how === 'retired' && g.games >= 60 && age >= 20) {
      out.push({ story: 'old', threadId: `friend:${g.id}`, f: { playerId: g.id, name: at.name, last: last(at.name), days: age, voice: at.voice, ...(w.names.captain ? { capt: last(w.names.captain) } : {}) } })
    }
  }
  for (const m of w.men) {
    if (w.playing && m.hurt && m.top && m.hurt.total >= 14 && m.hurt.days >= m.hurt.total - 3) out.push({ story: 'down', threadId: 'staff', key: `down:${m.id}:${addDays(t, m.hurt.days - m.hurt.total).slice(0, 7)}`, soon: true, f: { ...manFacts(m), ...staff } })
  }
  if (w.playing && w.run?.kind === 'L' && w.run.n >= 4 && w.next.length > 0) out.push({ story: 'skid', threadId: 'staff', key: `skid:${w.run.from}`, f: { streak: num(w.run.n), from: w.run.from, games: w.club.games, place: w.club.place, ...staff } })
  if (w.playing && w.run?.kind === 'L' && w.run.n >= 6) out.push({ story: 'ownLoss', threadId: 'owner', key: `ownloss:${w.run.from}`, f: { streak: num(w.run.n), from: w.run.from } })
  if (w.playing && w.run?.kind === 'W' && w.run.n >= 6) out.push({ story: 'ownWin', threadId: 'owner', key: `ownwin:${w.run.from}`, f: { streak: num(w.run.n), from: w.run.from } })
  if (w.playing) {
    const beat = w.men.filter((m) => m.top && !m.hurt && !m.goalie && m.fatigue >= TIRED_AT && m.worn !== false && (m.load?.games ?? 0) >= TIRED_GAMES).sort((a, b) => b.fatigue - a.fatigue)[0]
    const soon = w.next[0] && dayGap(t, w.next[0].date) <= 2
    if (beat && soon) out.push({ story: 'tired', threadId: 'coach', soon: true, f: manFacts(beat) })
  }
  for (const k of w.kept) {
    const m = w.men.find((x) => x.id === k.playerId)
    if (m) out.push({ story: 'kept', threadId: `player:${m.id}`, key: `kept:${k.id}`, f: { ...manFacts(m), promise: myWords(k.text), when: whenSaid(k.on, t) } })
  }
  // The big days bring their own people.
  if (w.deadlineIn !== undefined && w.deadlineIn >= 1 && w.deadlineIn <= 7) {
    const left = plural(w.deadlineIn, 'day').replace(/^\d+/, (n) => num(Number(n)))
    if (w.myNeed) out.push({ story: 'dlCoach', threadId: 'coach', key: `dlc:${t.slice(0, 7)}`, f: { left, need: w.myNeed } })
    const asks = w.gms.filter((x) => x.rel >= 45).sort((a, b) => stableSeed(`dl|${t.slice(0, 7)}|${a.teamId}`) - stableSeed(`dl|${t.slice(0, 7)}|${b.teamId}`))
    for (const gm of asks.slice(0, 3)) {
      const n = w.needOf(gm.teamId)
      out.push({ story: 'dlGm', threadId: `gm:${gm.teamId}`, key: `dlgm:${gm.teamId}:${t.slice(0, 7)}`, f: { ...gmFacts(gm), left, ...(n?.mover && gm.rel >= 50 ? { mover: n.mover } : {}) } })
    }
  }
  const capt = w.men.find((m) => m.id === w.names.captainId)
  if (capt && !capt.hurt && w.playing && w.run && w.run.n >= 5) out.push({ story: 'capt', threadId: `player:${capt.id}`, key: `capt:${w.run.from}`, f: { ...manFacts(capt), kind: w.run.kind, streak: num(w.run.n), from: w.run.from } })
  const s = w.series
  if (s) {
    const f: PhoneFacts = { opp: s.opp, us: s.us, them: s.them, lead: s.us > s.them ? 'up' : s.us < s.them ? 'down' : 'even' }
    if (capt && s.state === 'live' && s.us + s.them >= 2 && dayGap(s.on, t) <= 1) out.push({ story: 'poCapt', threadId: `player:${capt.id}`, key: `pocapt:${s.id}:${s.us + s.them}`, f: { ...manFacts(capt), ...f, games: s.us + s.them } })
    if (s.state === 'won' && dayGap(s.on, t) <= 3) out.push({ story: 'poOwn', threadId: 'owner', key: `poown:${s.id}`, soon: true, f: { ...f, cup: s.cup } })
    if (s.state === 'live') {
      const pal = w.gms.filter((x) => x.out && x.rel >= 50).sort((a, b) => b.rel - a.rel || (a.teamId < b.teamId ? -1 : 1))[0]
      if (pal) out.push({ story: 'poGm', threadId: `gm:${pal.teamId}`, key: `pogm:${pal.teamId}:${t.slice(0, 4)}`, f: { ...gmFacts(pal), series: s.id } })
    }
  }
  const g = w.lastGame
  if (g && Math.abs(g.us - g.them) >= 3 && dayGap(g.date, t) <= 2) {
    const gm = w.gms.find((x) => x.teamId === g.teamId)
    // A man who does not like you does not text you after games.
    if (gm && gm.rel >= 45 && gm.persona !== 'stone') out.push({ story: 'rib', threadId: `gm:${gm.teamId}`, key: `rib:${g.date}`, f: { ...gmFacts(gm), gameOn: g.date, won: g.us > g.them, us: g.us, them: g.them, less: Math.max(1, g.us - 2) } })
  }
  for (const m of w.men) {
    if (w.playing && m.hurt && m.hurt.total >= 10 && m.hurt.days >= 3 && m.hurt.days <= m.hurt.total * 0.6) out.push({ story: 'hurt', threadId: `player:${m.id}`, key: `hurt:${m.id}:${addDays(t, m.hurt.days).slice(0, 7)}`, f: { ...manFacts(m), playing: true } })
  }
  const fav = w.men.find((m) => m.id === st.favourite)
  if (fav && goodNight(fav, t)) out.push({ story: 'neph', threadId: 'family:nephew', key: `neph:${fav.last!.date}`, f: manFacts(fav) })
  const md = t.slice(5)
  if (md >= '12-16' && md <= '12-23') out.push({ story: 'mom', threadId: 'family:mom', key: `xmas:${t.slice(0, 4)}`, f: { when: 'xmas' } })
  // What everybody is talking about comes before an ordinary week.
  return [...out.filter((c) => BIG.has(c.story)), ...out.filter((c) => !BIG.has(c.story))]
}
const BIG = new Set(['poOwn', 'poCapt', 'dlCoach', 'dlGm', 'capt', 'tired', 'ownWin', 'ownLoss', 'poGm'])

/* ─────────────────────────── the day ─────────────────────────── */

/** Days between two people getting in touch; a few reasons may follow sooner. */
export const GAP_DAYS = 3
export const GAP_SOON = 1
export const CALL_GAP = 8
/** The same while something big is on, and the most people in any seven days, quiet or not. */
export const HOT = { gap: 2, call: 4, chance: 0.9, week: 3 }
export const WEEK = 2

function allowed(st: PhoneState, story: string): boolean {
  const w = storyOf(story)!.weight
  return st.reach === 'all' || w === 'answer' || (st.reach === 'work' && w === 'work')
}

/** Who left the club since the last look. */
export function watchRoster(st: PhoneState, w: { today: string; now: Array<{ id: string; games: number }>; org: (id: string) => boolean; retired: (id: string) => boolean; elsewhere: (id: string) => boolean; gamesOf: (id: string) => number }): void {
  const now = new Set(w.now.map((m) => m.id))
  for (const id of st.roster) {
    if (now.has(id) || w.org(id) || st.gone.some((g) => g.id === id && dayGap(g.on, w.today) < 300)) continue
    if (w.retired(id)) st.gone.push({ id, on: w.today, how: 'retired', games: w.gamesOf(id) })
    else if (w.elsewhere(id)) st.gone.push({ id, on: w.today, how: 'traded', games: w.gamesOf(id) })
  }
  if (st.gone.length > 40) st.gone.splice(0, st.gone.length - 40)
  // A man out of contract stays on the list: he may retire or sign elsewhere in a month.
  const loose = st.roster.filter((id) => !now.has(id) && !w.org(id) && !w.retired(id) && !w.elsewhere(id))
  st.roster = [...now, ...loose.slice(-30)]
}

/** One new day. `world` is only built when somebody could get in touch. */
export function phoneDay(st: PhoneState, host: PhoneHost, world: () => PhoneWorld): void {
  if (st.lastTick === host.today) return
  const first = st.lastTick === ''
  st.lastTick = host.today
  let seen: PhoneWorld | undefined
  const look = (): PhoneWorld => (seen ??= world())
  // Before an answer arrives or a clock runs out: is the question still one?
  if (st.talks.some((t) => t.state !== 'done')) closeStale(st, host, look())
  settle(st, host)
  if (first) {
    // The phone starts today: old promises are not news.
    const w = look()
    for (const k of w.kept) st.done.push(`kept:${k.id}`)
    pickFavourite(st, w)
    st.lastOf['*'] = addDays(host.today, -1)
    return
  }
  const gap = since(st, '*', host.today)
  if (gap < GAP_SOON) return
  const w = look()
  const hot = hotOf(w)
  st.came = (st.came ?? []).filter((d) => dayGap(d, host.today) < 7)
  if (!w.men.some((m) => m.id === st.favourite) && !st.gone.some((g) => g.id === st.favourite && dayGap(g.on, host.today) <= 10)) pickFavourite(st, w)
  // A week that is full stays full, whatever happens in it.
  if (st.came.length >= HOT.week) return
  const take = (c: Candidate): boolean => {
    if (!allowed(st, c.story) || !may(st, c, host.today, hot !== null)) return false
    if (!receive(st, host, c.story, c.threadId, c.f, c.key)) return false
    st.lastOf['*'] = host.today
    st.came!.push(host.today)
    if (storyOf(c.story)!.medium === 'call') st.lastOf['call'] = host.today
    if (c.story === 'favGone' && typeof c.f.newFavId === 'string') st.favourite = c.f.newFavId
    return true
  }
  const plain = reasons(st, w)
  for (const c of plain) if (c.soon && take(c)) return
  if (gap < (hot ? HOT.gap : GAP_DAYS) || (!hot && st.came.length >= WEEK)) return
  const rng = w.rng(1)
  const market = hot === 'deadline' || hot === 'july'
  const lineFree = since(st, 'call', host.today) >= (market ? HOT.call : CALL_GAP)
  // An agent with a man at home watches your roster: when he has a reason he does not wait long.
  if (lineFree && !st.agmTakesCalls && since(st, 'fa', host.today) >= (market ? storyOf('fa')!.hotEvery! : storyOf('fa')!.every) && rng.chance(0.5)) {
    const c = agentCall(w, rng)
    if (c && take(c)) return
  }
  // Not every quiet day ends with a message.
  if (!rng.chance(hot ? HOT.chance : 0.75)) return
  // A call first, when one is due: that is what the phone is for.
  if (lineFree && rng.chance(market ? 0.6 : 0.4)) {
    const c = callToday(st, w, rng)
    if (c) {
      if (!st.agmTakesCalls) { if (take(c)) return } else if (c.story === 'feeler' && may(st, c, host.today, hot !== null)) {
        agmTook(st, host, c.f, `agm:${c.threadId}:${host.today}`)
        st.lastOf['feeler'] = st.lastOf['call'] = st.lastOf['*'] = host.today
        return
      }
    }
  }
  const open = plain.filter((c) => allowed(st, c.story) && may(st, c, host.today, hot !== null))
  if (open.length > 0 && take(open[rng.int(Math.min(3, open.length))]!)) return
  // Nothing happened: the trade you made, a boy a scout likes, home.
  const quiet: Array<() => Candidate | null> = [
    () => { const x = w.trade(); const gm = x && w.gms.find((q) => q.teamId === x.teamId); return x && gm ? { story: 'look', threadId: `gm:${gm.teamId}`, key: `look:${x.id}`, f: { ...gmFacts(gm), ...x } } : null },
    () => { const s = w.scouts[rng.int(Math.max(1, w.scouts.length))]; const k = s && w.playing ? w.kid(s.id, rng) : null; return s && k ? { story: 'kid', threadId: `scout:${s.id}`, key: `kid:${k.id}`, f: kidFacts(k) } : null },
    () => ({ story: 'mom', threadId: 'family:mom', f: { when: 'any', playing: w.playing } }),
  ]
  const start = rng.int(quiet.length)
  for (let i = 0; i < quiet.length; i++) {
    const c = quiet[(start + i) % quiet.length]!()
    if (c && take(c)) return
  }
}

function callToday(st: PhoneState, w: PhoneWorld, rng: Rng): Candidate | null {
  const due = (story: string): boolean => since(st, story, w.today) >= (hotOf(w) ? storyOf(story)!.hotEvery! : storyOf(story)!.every)
  // The two kinds of call take turns: whoever is due, the rival GM a little more often.
  if (w.trading && due('feeler') && (!due('fa') || rng.chance(w.july ? 0.35 : 0.6))) {
    const x = w.feeler(rng)
    const gm = x && w.gms.find((g) => g.teamId === x.teamId)
    const m = x && w.men.find((p) => p.id === x.playerId)
    if (x && gm && m) return { story: 'feeler', threadId: `gm:${gm.teamId}`, f: { ...manFacts(m), ...gmFacts(gm), need: x.need } }
  }
  return due('fa') ? agentCall(w, rng) : null
}

function agentCall(w: PhoneWorld, rng: Rng): Candidate | null {
  const p = w.freeAgent(rng)
  return p ? { story: 'fa', threadId: `agent:${p.agent}`, key: `fa:${p.id}:${w.today.slice(0, 7)}`, f: { playerId: p.id, name: p.name, last: last(p.name), age: p.age, pos: p.pos, agent: p.agent, ask: p.ask, years: p.years, why: p.why, july: p.why === 'july', ...(p.hurtLast ? { hurtLast: p.hurtLast } : {}), ...(p.bodies ? { bodies: p.bodies } : {}) } } : null
}

const kidFacts = (k: { id: string; name: string; age: number; pos: string; club: string; reason: string; doubt?: string }): PhoneFacts =>
  ({ playerId: k.id, name: k.name, last: last(k.name), age: k.age, pos: k.pos, club: k.club, reason: k.reason, ...(k.doubt ? { doubt: k.doubt } : {}) })

function pickFavourite(st: PhoneState, w: PhoneWorld): void {
  const top = w.men.filter((m) => m.top && !m.goalie)
  const m = top[stableSeed(`fav|${w.club.nick}`) % Math.max(1, top.length)]
  if (m) st.favourite = m.id
}

/* ─────────────────────────── you start ─────────────────────────── */

export interface Topic { story: string; label: string; f: PhoneFacts }

/** What you could write to this person today. Empty when there is nothing to say or he owes you an answer. */
export function topicsFor(st: PhoneState, w: PhoneWorld, threadId: string): Topic[] {
  if (openTalkIn(st, threadId)) return []
  const [kind, id = ''] = [threadId.split(':')[0]!, threadId.split(':').slice(1).join(':')]
  const out: Topic[] = []
  const add = (story: string, f: PhoneFacts): void => {
    if (since(st, `${story}|${threadId}`, w.today) >= storyOf(story)!.everyMan) out.push({ story, label: storyOf(story)!.mine!.label, f })
  }
  if (kind === 'player') {
    const m = w.men.find((x) => x.id === id)
    if (m) {
      const f = manFacts(m)
      if (m.hurt && m.hurt.days >= 4) add('askHurt', { ...f, playing: w.playing })
      if (goodNight(m, w.today)) add('praise', { ...f, line: lineWords(m.last!, m.goalie), again: since(st, `praise|${threadId}`, w.today) < 25 })
      if (m.dry >= 5 && !m.hurt) { add('slump', f); if (since(st, `slump|${threadId}`, w.today) >= 14) add('slumpPush', f) }
    } else {
      const at = w.whereIs(id)
      if (at && at.club && at.stat && !at.retired) add('hi', { playerId: id, name: at.name, last: last(at.name), club: at.club, city: at.city ?? at.club, stat: at.stat, voice: at.voice, agent: at.agent })
    }
  } else if (kind === 'agent') {
    for (const m of w.men) {
      if (m.agent !== id) continue
      const a = m.ask?.()
      if (a) { add('ask', { ...manFacts(m), ...a }); if (out.length) { out[out.length - 1]!.label = `Ask what it would take to sign ${m.name}`; break } }
    }
  } else if (kind === 'gm') {
    const g = w.gms.find((x) => x.teamId === id)
    if (g && w.trading) { const n = w.needOf(id); add('sound', { ...gmFacts(g), cold: g.rel < 35, hasMover: !!n?.mover && g.rel >= 50, ...(n ? { need: n.need, ...(n.mover && g.rel >= 50 ? { mover: n.mover } : {}) } : {}) }) }
  } else if (kind === 'coach') {
    const low = [...w.men].filter((m) => m.morale < 58).sort((a, b) => a.morale - b.morale)[0]
    if (w.playing) add('room', { room: w.roomMorale >= 66 ? 'good' : w.roomMorale >= 48 ? 'ok' : 'bad', ...(low ? { low: true, lowName: last(low.name) } : { low: false }), fed: fedLately(st, w.today) })
  } else if (kind === 'scout') {
    const k = w.kid(id, w.rng(stableSeed(threadId) % 9973))
    if (k) add('kidAsk', { ...kidFacts(k), playing: w.playing })
  } else if (kind === 'owner') add('how', { mood: w.board.mood, mandate: w.board.mandate })
  else if (threadId === 'family:mom') add('home', {})
  return out
}

function fedLately(st: PhoneState, today: string): boolean {
  return st.memory.some((m) => m.story === 'room' && m.key === 'dinner' && dayGap(m.on, today) < 45)
}

/** Everyone in the phone book with something to say to today. */
export function contacts(st: PhoneState, w: PhoneWorld): Array<{ threadId: string; topics: Topic[] }> {
  const ids = ['coach', 'owner', 'family:mom', ...w.scouts.map((s) => `scout:${s.id}`), ...w.men.map((m) => `player:${m.id}`),
    ...st.gone.filter((g) => g.how === 'traded' && g.games >= 60).map((g) => `player:${g.id}`),
    ...new Set(w.men.map((m) => `agent:${m.agent}`)), ...w.gms.map((g) => `gm:${g.teamId}`)]
  return [...new Set(ids)].map((threadId) => ({ threadId, topics: topicsFor(st, w, threadId) })).filter((c) => c.topics.length > 0)
}
