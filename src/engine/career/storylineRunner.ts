/**
 * The storyline runner (docs/STORYLINES.md): the career-side half of
 * story/storylines.ts. It takes a narrow host the career builds (the world as
 * plain data plus a handful of effect callbacks) so that career.ts only wires
 * it in, and every rule here is testable without a career.
 *
 * Per match day: track vet/rookie pairs and arrivals, play out running arcs
 * (callback beats), then maybe raise one new scene when the desk is clear and
 * the rate rules allow. Answers and lapses come through answer/lapse below.
 */
import type { Rng } from '@engine/shared/rng'
import type { ContentUse } from '@engine/story/contentEngine'
import { markUsed } from '@engine/story/contentEngine'
import {
  CALLBACK_GAMES, SPAWN_CHANCE, STORYLINE_LABEL, STORYLINE_SCENES,
  callbackBranch, callbackDue, daysBetween, detectCandidates, maySpawn, renderCallback, renderOption, renderScene,
  slDate, slotsFor,
  type SlGame, type SlOption, type SlPlayer, type SlSince, type SlWorld,
  type Storyline, type StorylineArrival, type StorylineState, type StorylineView,
} from '@engine/story/storylines'
import { possessive } from '@engine/story/prose'

export interface SlTotals { gp: number; goals: number; assists: number; saves: number; shotsAgainst: number }

export interface StorylineHost {
  world: SlWorld
  rng: (...keys: number[]) => Rng
  ledger: ContentUse[]
  /** Put the scene on the GM's desk (and announce it in the inbox). Returns the interaction id. */
  raiseScene: (a: { subjectId: string; speaker: 'player' | 'agent' | 'press' | 'coach'; headline: string; text: string; options: SlOption[] }) => string
  news: (headline: string, body: string, playerId: string, salience?: number) => void
  chronicle: (headline: string, playerIds: string[]) => void
  totals: (playerId: string) => SlTotals
  /** The club he plays for now when it is not the GM's (null = still here / nowhere). */
  clubOf: (playerId: string) => { here: boolean; name: string | null }
  starterId: () => string | null
  /** Apply an answer's effects. Returns a refusal sentence if a real act was blocked. */
  apply: (arc: Storyline, option: SlOption) => string | null
  /** Close the scene on the desk with the receipt. */
  closeScene: (interactionId: string, optionId: string, outcome: string) => void
  /** The scene is still open on the desk. */
  isOpen: (interactionId: string) => boolean
}

/** How the career tells the runner about today. */
export interface StorylineDay {
  /** The user's club played today. */
  userPlayed: boolean
}

/* ─────────────────────────── per-day ─────────────────────────── */

/** Track vet (30+) and rookie (22-, fewer than 82 NHL games) sharing a line on game days. */
export function trackPairs(st: StorylineState, w: SlWorld): void {
  const vets = w.players.filter((p) => p.group !== 'G' && p.age >= 30 && p.evTier !== undefined && !p.injured)
  const kids = w.players.filter((p) => p.group !== 'G' && p.age <= 22 && p.careerGp < 82 && p.evTier !== undefined && !p.injured)
  const live = new Set<string>()
  for (const k of kids) {
    for (const v of vets) {
      if (v.group !== k.group || !w.shareLine(v.id, k.id)) continue
      const key = `${v.id}|${k.id}`
      live.add(key)
      const pr = st.pairs.find((x) => x.key === key)
      if (pr) pr.games++
      else st.pairs.push({ key, games: 1, since: w.date })
    }
  }
  // Split up (or a new season): the count starts again if they are put back together.
  st.pairs = st.pairs.filter((p) => live.has(p.key) && daysBetween(p.since, w.date) <= 200)
}

/** Record an arrival on the GM's NHL roster (called by the career's roster watch). */
export function noteArrival(st: StorylineState, a: StorylineArrival): void {
  st.arrivals = st.arrivals.filter((x) => x.playerId !== a.playerId)
  st.arrivals.push(a)
  if (st.arrivals.length > 24) st.arrivals = st.arrivals.slice(-24)
}

/** One match day of storylines. */
export function tickStorylines(st: StorylineState, host: StorylineHost, day: StorylineDay): void {
  const w = host.world
  if (day.userPlayed) trackPairs(st, w)
  // 0. A scene that left the desk without an answer reaching us (closed over the
  //    summer, the man traded away) ends quietly, so it can't hold the desk.
  for (const arc of st.arcs) {
    if (arc.status === 'awaiting' && (!arc.interactionId || !host.isOpen(arc.interactionId))) {
      arc.status = 'resolved'
      arc.resolution = 'The moment passed.'
    }
  }
  // 1. Running arcs play out.
  for (const arc of st.arcs) {
    if (arc.status !== 'running') continue
    const since = sinceOf(arc, host)
    if (!callbackDue(arc, since)) continue
    closeWithCallback(arc, host, since)
  }
  // 2. Maybe one new story.
  if (!w.deskFree) return
  const cands = detectCandidates(w, st)
  if (cands.length === 0) return
  // Rotate the starting kind by day so one kind of fact doesn't always win the morning.
  const start = w.day % cands.length
  const ordered = [...cands.slice(start), ...cands.slice(0, start)]
  for (const c of ordered) {
    if (!maySpawn(st, c.kind, c.playerIds, w.year, w.date)) continue
    const rng = host.rng(7720, w.day, hashId(c.playerIds[0]!))
    if (!rng.chance(SPAWN_CHANCE[c.kind])) continue
    if (spawn(st, host, c.kind, c.playerIds, c.variant, c.facts, rng)) return
  }
}

function hashId(id: string): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return Math.abs(h)
}

function playerIn(w: SlWorld, id: string | undefined): SlPlayer | undefined {
  return id ? w.players.find((p) => p.id === id) : undefined
}

function spawn(
  st: StorylineState, host: StorylineHost,
  kind: Storyline['kind'], playerIds: string[], variant: string | undefined,
  facts: Record<string, string | number>, rng: Rng,
): boolean {
  const w = host.world
  const a = playerIn(w, playerIds[0])
  const b = playerIn(w, playerIds[1])
  if (!a) return false
  const slots = slotsFor(w, a, b, facts)
  const scene = renderScene(kind, variant, slots, rng, host.ledger, w.year)
  if (!scene) return false
  const def = STORYLINE_SCENES[kind]
  const options = def.options(facts, variant).map((o) => renderOption(o, slots))
  const arc: Storyline = {
    id: `sl${st.counter++}`, kind, playerIds: [...playerIds], ...(variant ? { variant } : {}),
    status: 'awaiting', startedYear: w.year, startedDay: w.day, startedDate: w.date,
    facts: { ...facts, subjectName: a.name, ...(b ? { otherName: b.name } : {}) }, beats: [],
  }
  arc.interactionId = host.raiseScene({ subjectId: a.id, speaker: def.speaker, headline: scene.headline, text: scene.text, options })
  arc.beats.push({ year: w.year, day: w.day, date: w.date, headline: scene.headline, text: scene.text })
  markUsed(host.ledger, scene.id, w.year, w.day)
  st.arcs.push(arc)
  st.lastSpawn = { year: w.year, day: w.day }
  host.chronicle(`${a.name}: ${STORYLINE_LABEL[kind].toLowerCase()}, ${scene.headline}`, playerIds)
  // Keep the save small: resolved arcs older than two seasons go.
  if (st.arcs.length > 40) st.arcs = st.arcs.filter((x) => x.status !== 'resolved' || x.startedYear >= w.year - 1)
  return true
}

/* ─────────────────────────── answers ─────────────────────────── */

/** The arc a desk conversation belongs to, if it is a storyline scene. */
export function arcForInteraction(st: StorylineState, interactionId: string): Storyline | undefined {
  return st.arcs.find((a) => a.interactionId === interactionId && a.status === 'awaiting')
}

/**
 * The GM answered (or the scene lapsed and the staff answered for him: no cost,
 * the scene's sensible default). Applies the effects, closes the scene, starts
 * the clock on the callback. Returns the receipt.
 */
export function answerStoryline(st: StorylineState, host: StorylineHost, interactionId: string, optionId: string | null): string | null {
  const arc = arcForInteraction(st, interactionId)
  if (!arc) return null
  const w = host.world
  const a = playerIn(w, arc.playerIds[0])
  const b = playerIn(w, arc.playerIds[1])
  const slots = slotsFor(w, a, b, arc.facts)
  const all = STORYLINE_SCENES[arc.kind].options(arc.facts, arc.variant).map((o) => renderOption(o, slots))
  const delegated = optionId === null
  const opt = delegated ? all.find((o) => o.staffDefault) ?? all[0]! : all.find((o) => o.id === optionId)
  if (!opt) return null
  const refusal = host.apply(arc, opt)
  arc.status = 'running'
  arc.choice = opt.id
  arc.choiceLabel = opt.label
  arc.choiceDate = w.date
  if (delegated) arc.delegated = true
  const t = host.totals(arc.playerIds[0]!)
  arc.baseline = { gp: t.gp, goals: t.goals, assists: t.assists, saves: t.saves, shotsAgainst: t.shotsAgainst, teamGames: w.teamGames }
  if (arc.playerIds[1]) {
    const o = host.totals(arc.playerIds[1])
    arc.facts.otherGp0 = o.gp
    arc.facts.otherSaves0 = o.saves
    arc.facts.otherSa0 = o.shotsAgainst
  }
  const receipt = (delegated ? `You never answered, so ${w.agm} did: ${opt.label} ` : '') + (refusal ? refusal : opt.outcome)
  host.closeScene(interactionId, opt.id, receipt)
  host.chronicle(`${a?.name ?? 'He'}: ${delegated ? `${w.agm} answers for the GM` : 'the GM answers'}, ${opt.label}`, arc.playerIds)
  return receipt
}

/* ─────────────────────────── callbacks ─────────────────────────── */

function sinceOf(arc: Storyline, host: StorylineHost): SlSince {
  const id = arc.playerIds[0]!
  const t = host.totals(id)
  const base = arc.baseline ?? { gp: t.gp, goals: t.goals, assists: t.assists, saves: t.saves, shotsAgainst: t.shotsAgainst, teamGames: host.world.teamGames }
  const club = host.clubOf(id)
  const p = playerIn(host.world, id)
  const after = arc.choiceDate ?? arc.startedDate
  const log: SlGame[] = p?.log ?? []
  const since: SlSince = {
    gp: Math.max(0, t.gp - base.gp),
    goals: Math.max(0, t.goals - base.goals),
    assists: Math.max(0, t.assists - base.assists),
    saves: Math.max(0, t.saves - base.saves),
    shotsAgainst: Math.max(0, t.shotsAgainst - base.shotsAgainst),
    teamGames: Math.max(0, host.world.teamGames - base.teamGames),
    stillHere: club.here,
    ...(club.name ? { leftFor: club.name } : {}),
    devTrend: p?.devTrend ?? 0,
  }
  if (arc.playerIds[1]) {
    const o = host.totals(arc.playerIds[1])
    since.other = {
      gp: Math.max(0, o.gp - Number(arc.facts.otherGp0 ?? o.gp)),
      saves: Math.max(0, o.saves - Number(arc.facts.otherSaves0 ?? o.saves)),
      shotsAgainst: Math.max(0, o.shotsAgainst - Number(arc.facts.otherSa0 ?? o.shotsAgainst)),
    }
  }
  if (arc.kind === 'hometownHero') {
    const night = log.find((g) => g.home && g.date >= after)
    if (night) since.homeNight = night
  }
  if (arc.kind === 'slumpStory') {
    const goal = log.find((g) => g.goals > 0 && g.date > after)
    if (goal) since.firstGoal = goal
  }
  if (arc.kind === 'goalieControversy') {
    const s = host.starterId()
    if (s) since.starterId = s
  }
  return since
}

function closeWithCallback(arc: Storyline, host: StorylineHost, since: SlSince): void {
  const w = host.world
  const a = playerIn(w, arc.playerIds[0])
  const b = playerIn(w, arc.playerIds[1])
  arc.status = 'resolved'
  const branch = callbackBranch(arc, since, a)
  if (!branch) {
    arc.resolution = since.leftFor ? `${STORYLINE_LABEL[arc.kind]}: he left for the ${since.leftFor} before it played out.` : `It ran its course.`
    return
  }
  const you = arc.delegated ? w.agm : 'you'
  const slots = {
    ...slotsFor(w, a, b, arc.facts),
    // A subject who left is no longer in the world list: keep his name from the scene.
    ...(a ? {} : nameSlots(arc)),
    ...branch.slots,
    you, You: arc.delegated ? w.agm : 'You',
    your: arc.delegated ? `${w.agm}'s` : 'your', Your: arc.delegated ? `${w.agm}'s` : 'Your',
    gmTitle: arc.delegated ? `assistant GM ${w.agm}` : 'the general manager',
  }
  const rng = host.rng(7721, w.day, hashId(arc.id))
  const beat = renderCallback(branch.key, slots, rng, host.ledger, w.year)
  if (!beat) { arc.resolution = 'It ran its course.'; return }
  markUsed(host.ledger, beat.id, w.year, w.day)
  arc.beats.push({ year: w.year, day: w.day, date: w.date, headline: beat.headline, text: beat.text })
  arc.resolution = beat.headline
  host.news(beat.headline, beat.text, arc.playerIds[0]!, 58)
  host.chronicle(`${slots.name}: ${beat.headline}`, arc.playerIds)
}

function nameSlots(arc: Storyline): Record<string, string> {
  const n = typeof arc.facts.subjectName === 'string' ? arc.facts.subjectName : 'He'
  const last = n.split(' ').slice(-1)[0] ?? n
  return { name: n, last }
}

/* ─────────────────────────── view ─────────────────────────── */

export function storylineViews(
  st: StorylineState,
  nameOf: (id: string) => string,
  openInteraction: (id: string) => boolean,
  opts: { year: number; playerId?: string; includeResolved?: boolean },
): StorylineView[] {
  return st.arcs
    .filter((a) => (opts.playerId ? a.playerIds.includes(opts.playerId) : true))
    .filter((a) => (opts.includeResolved ? a.startedYear >= opts.year - 1 : a.status !== 'resolved' || a.startedYear === opts.year))
    .sort((a, b) => b.startedDate.localeCompare(a.startedDate))
    .map((a) => {
      const awaiting = a.status === 'awaiting' && !!a.interactionId && openInteraction(a.interactionId)
      const who = a.playerIds.map((id) => ({ playerId: id, name: nameOf(id) }))
      return {
        id: a.id,
        kind: a.kind,
        label: STORYLINE_LABEL[a.kind],
        title: titleOf(a, who.map((x) => x.name)),
        players: who,
        status: a.status,
        awaitingAnswer: awaiting,
        ...(a.interactionId ? { interactionId: a.interactionId } : {}),
        startedDate: a.startedDate,
        beats: a.beats.map((b) => ({ date: b.date, headline: b.headline, text: b.text })),
        ...(a.resolution ? { resolution: a.resolution } : {}),
      }
    })
}

function titleOf(a: Storyline, names: string[]): string {
  const n = names[0] ?? 'He'
  const m = names[1] ?? ''
  switch (a.kind) {
    case 'contractYear': return a.variant === 'thriving' ? `${n} is playing for his next deal` : `${n} is pressing in his walk year`
    case 'brokenRole': return `${n} wants a role`
    case 'mentor': return `${m} and ${n}`
    case 'homeMove': return `${n} is new in town`
    case 'slumpStory': return `${possessive(n)} drought, in the papers`
    case 'hometownHero': return `${n} comes home`
    case 'goalieControversy': return `${n} or ${m} in goal`
  }
}

export { CALLBACK_GAMES, daysBetween, slDate }
