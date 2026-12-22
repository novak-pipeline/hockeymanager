/**
 * MEETING TAKES SAMPLE — the owner's sheet for the meetings redesign (step 1,
 * words only). Sims a real career on the autopilot, catches every convened
 * staff meeting and the pre-draft war room with the live facts behind them
 * (snapshotted that day), and builds the same arguments as takes
 * (meetingTakes.ts): who speaks, the one reason from the sim, the bias behind
 * it, history only when the save holds it. Writes
 * docs/autopilot/meetings-sample.md with the old lines next to the new, and
 * the facts behind each exchange so a reader can check every claim.
 *
 * Self-excluded from the suite (it sims seasons):
 *   MT_RUN=1 MT_MOD=<mods/nhl-ehm/database.json> npx vitest run src/engine/career/meetingTakes.harness.test.ts --no-file-parallelism
 * Env: MT_SEED (2031) · MT_SEASONS (2) · MT_TEAM (team index, 4) · MT_MOD (an imported league; the
 * generated league has no amateur leagues, so its scouts have no class to watch before the draft)
 */
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import { validateModDatabase, loadModDatabase } from '@data'
import type { Player } from '@domain'
import { requiresWaivers } from '@engine/league/contracts'
import type { StaffMember } from '@engine/league/staff'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'
import { scoutEyeOf, scoutEyeVoice, regionOf } from './scoutEye'
import type { PreDraftInput, PreDraftProspect, PreDraftScene } from './preDraftMeeting'
import type { StaffFinding, StaffMeetingScene } from './staffMeetingScene'
import {
  speakExchange, scoutPitch, eyeTake, callWasRight, registerOf, firstNameOf, lastNameOf,
  type Take, type TakeSpeaker, type SpokenTake, type VoiceRole, type PitchEvidence,
} from './meetingTakes'

const SEED = Number(process.env.MT_SEED ?? 2031)
const SEASONS = Number(process.env.MT_SEASONS ?? 2)
const TEAM = Number(process.env.MT_TEAM ?? 4)
const MOD = process.env.MT_MOD ?? join(process.cwd(), 'mods', 'nhl-ehm', 'database.json')

type Any = any // eslint-disable-line @typescript-eslint/no-explicit-any

interface Exchange {
  kind: string
  title: string
  old: Array<{ who: string; text: string }>
  takes: Take[]
  facts: string[]
}
interface Snap { gp: number; pm: number; pk: number; blocks: number; hits: number; pts: number; age: number; name: string; waivers: boolean }
interface Cast { hc: TakeSpeaker; ac: TakeSpeaker | null; agm: TakeSpeaker; ana: TakeSpeaker | null; youth: number }
interface Callback { caller: string; name: string; young: boolean; right: boolean; stat: string }

const ROLE_WORD: Record<VoiceRole, string> = {
  headScout: 'head scout', areaScout: 'area scout', headCoach: 'head coach', devCoach: 'development coach', analytics: 'analytics', agm: 'AGM',
}
const KINDS = {
  pitch: 'War room: a scout pushes his guy',
  split: 'War room: two scouts who saw him, split',
  // (a scout's case argued by the head scout is KINDS.pitch)
  sleeper: 'War room: the sleeper pitch',
  callup: 'Weekly huddle: the call-up dilemma',
  cold: 'Roster take, three staff: the slumping top-six forward',
  payoff: 'Payoff: a past call comes back',
}

describe.skipIf(!process.env.MT_RUN)('meeting takes sample', () => {
  it('writes the sample sheet from a real career', () => {
    const modded = existsSync(MOD)
    const data = modded ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(MOD, 'utf8'))), { seed: SEED }) : generateLeague({ seed: SEED })
    const career = new Career(data, SEED, data.league.teams[TEAM]!)
    const c = career as Any
    if (process.env.MT_PROBE) {
      // Which clubs' head coaches lean veteran (youth leaning from attributes, as staffLeanings reads it)?
      const rows = data.league.teams.map((t, i) => {
        const hc = c.getTeamStaff(t as Any).headCoach as StaffMember
        return `${i} ${(data as Any).teams.get(t)?.name}: ${hc.name} youth ${hc.attributes?.developingYoungsters ?? `(${hc.demeanor})`}`
      })
      writeFileSync(process.env.MT_PROBE, rows.join('\n') + '\n')
      return
    }
    career.setStaffMeetingMode('weekly')
    const an = c.getDataAnalyst().candidates[0]
    if (an) c.hireDataAnalyst(an.id)
    // A full scouting department sent at the draft class: a GM building toward June.
    for (const cand of c.getScouting().scoutMarket ?? []) if (!c.hireScoutFromMarket(cand.id).ok) break
    // Coverage the way a GM spreads it: a few on the class as a whole, most on the countries the class
    // comes from (Canada heaviest). Scouts on the same country see the same kids: two reads to argue.
    const plan = [{ kind: 'draftClass' }, { kind: 'nation', nation: 'Canada' }, { kind: 'nation', nation: 'Canada' }, { kind: 'nation', nation: 'United States' },
      { kind: 'nation', nation: 'Canada' }, { kind: 'nation', nation: 'Sweden' }, { kind: 'nation', nation: 'Finland' }, { kind: 'nation', nation: 'Russia' }]
    c.scouting.assignments.forEach((a: Any, i: number) => c.assignScoutTarget(a.scoutId, plan[i % plan.length], 'youth'))
    // Trips, as a GM books them: two scouts to the World Juniors, one to the U18 Worlds, each season.
    let tripYear = -1
    const bookTrips = () => {
      if (tripYear === c.year) return
      tripYear = c.year
      const area = (c.getTeamStaff(c.userTeamId).scouts as StaffMember[]).slice(1)
      const plan: Array<[string, number]> = [['worldJuniors', 0], ['worldJuniors', 1], ['u18Worlds', 2]]
      for (const [ev, i] of plan) { const m = area[(i + c.year) % Math.max(1, area.length)]; if (m) c.bookScoutTrip(m.id, ev) }
    }
    bookTrips()

    const speaker = (m: StaffMember | null | undefined, id: string, role: VoiceRole): TakeSpeaker | null =>
      m ? { id, name: m.name, role, ...(m.demeanor ? { demeanor: m.demeanor } : {}) } : null
    const castNow = (): Cast => {
      const ts = c.getTeamStaff(c.userTeamId)
      return {
        hc: speaker(ts.headCoach, 'hc', 'headCoach')!, ac: speaker(ts.assistantCoaches[0], 'ac', 'devCoach'),
        agm: speaker(ts.assistantGM, 'agm', 'agm')!, ana: speaker(c.dataAnalyst, 'an', 'analytics'), youth: c.staffLeanings().hcYouth,
      }
    }
    const castId = (k: string): string => (k === 'headCoach' ? 'hc' : k === 'asstGM' ? 'agm' : k === 'physio' ? 'py' : 'ac')
    const snap = (pid: string): Snap | null => {
      const p = c.data.players.get(pid) as Player | undefined
      if (!p) return null
      const t = c.totals.get(pid)
      return { gp: c.gp.get(pid) ?? 0, pm: t?.plusMinus ?? 0, pk: t?.pkToi ?? 0, blocks: t?.blockedShots ?? 0, hits: t?.hits ?? 0, pts: (t?.goals ?? 0) + (t?.assists ?? 0), age: p.age, name: p.name, waivers: requiresWaivers(p) }
    }

    /* ── catch the staff meetings, with the day's facts ── */
    const scenes: Array<{ findings: StaffFinding[]; scene: StaffMeetingScene; day: number; cast: Cast; snaps: Map<string, Snap>; callbacks: Callback[] }> = []
    const origCompose = c.composeStaffScene.bind(career)
    c.composeStaffScene = (findings: StaffFinding[], day: number) => {
      bookTrips()
      const scene = origCompose(findings, day)
      // Only meetings that convene (the dashboard's daily read builds findings too): the delegate below marks them.
      const st = c.standings.get(c.userTeamId)
      const callbacks: Callback[] = []
      for (const d of c.staffMemory.decisions) {
        if (d.year !== c.year || c.currentDay - d.day < 10) continue
        const f = c.followUpFor(d, st)
        if (!f || !f.stat || f.plan || !f.backed) continue
        const right = callWasRight(f.backed, f.verdict)
        if (right === null) continue
        const p = d.playerId ? c.data.players.get(d.playerId) : undefined
        callbacks.push({ caller: castId(d.speaker), name: f.name, young: (p?.age ?? 30) <= 21, right, stat: f.stat })
      }
      const snaps = new Map<string, Snap>()
      const ids = new Set<string>(c.userTeam.roster)
      for (const f of findings) if ('playerId' in f && f.playerId) ids.add(f.playerId)
      for (const id of ids) { const s = snap(id); if (s) snaps.set(id, s) }
      scenes.push({ findings, scene, day, cast: castNow(), snaps, callbacks })
      return scene
    }
    // Real calls, so the save builds history: back the staff twice, go the other way once.
    let k = 0
    career.delegateStaffMeeting = () => {
      const scene = c.staffMeetingScene as StaffMeetingScene | null
      if (!scene) return { applied: [], summary: 'none' }
      const choices: Record<string, string> = {}
      for (const p of scene.proposals) {
        if (p.options.length === 0) continue
        const mine = p.proposedOptionId ?? p.defaultOptionId
        choices[p.id] = k++ % 3 === 2 ? (p.options.find((o) => o.id !== mine)?.id ?? mine) : mine
      }
      return career.submitStaffMeeting(choices)
    }

    /* ── catch the war room, with the board and the scouts that day ── */
    type KidEv = Partial<PitchEvidence> & { facts: string[] }
    type Comp = { name: string; group: string; went: 'good' | 'bad'; line: string }
    const rooms: Array<{ input: PreDraftInput; scene: PreDraftScene; scouts: StaffMember[]; players: Map<string, Player>; clubs: Map<string, { leagueAbbr: string }>; nations: Map<string, string | undefined>; cast: Cast
      kidEv: Map<string, KidEv>; trips: Array<{ scoutId: string; label: string; backDate?: string; seen: string[] }>; comps: Map<string, Comp[]>; homeUsed: Set<string> }> = []
    const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    /** What the save holds about each kid on the board the day of the room (stats reset at rollover). */
    const kidEvidence = (board: PreDraftProspect[]): Map<string, KidEv> => {
      const wt = c.worldSim.totals as Map<string, Any>, wg = c.worldSim.gp as Map<string, number>
      const clubsNow = c.worldClubInfoByPid() as Map<string, { leagueAbbr: string; club: string }>
      const teamOf = new Map<string, { tid: string; comp: Any }>()
      for (const cp of c.data.league.competitions ?? []) for (const tid of cp.teamIds) for (const pid of c.data.teams.get(tid)?.roster ?? []) teamOf.set(pid, { tid, comp: cp })
      const pts = (pid: string) => { const t = wt.get(pid); return t ? t.goals + t.assists : 0 }
      const out = new Map<string, KidEv>()
      for (const b of board) {
        const p = c.data.players.get(b.playerId) as Player | undefined
        if (!p) continue
        const e: KidEv = { facts: [], age: b.age }
        const gp = wg.get(b.playerId) ?? 0, t = wt.get(b.playerId)
        const g = b.statLine?.match(/^(\d+) goals, \d+ points in (\d+) games/)
        if (g && !/last season/.test(b.statLine ?? '')) e.goals = { goals: Number(g[1]), games: Number(g[2]) }
        const club = clubsNow.get(b.playerId)
        if (club) e.league = club.leagueAbbr
        if (b.interview === 'impressive' || b.interview === 'concerning') e.interview = b.interview
        const tm = teamOf.get(b.playerId)
        // Said the way people in the room say it: the city ("London plays him 21 minutes").
        if (tm) { const T = c.data.teams.get(tm.tid); e.team = T?.city || T?.name }
        if (t && gp >= 10) {
          const all = t.toi / gp / 60
          if (all >= 5) { e.minutes = { all, pp: (t.ppToi ?? 0) / gp / 60, pk: (t.pkToi ?? 0) / gp / 60 }; e.facts.push(`${e.minutes.all.toFixed(1)} min a night (PP ${e.minutes.pp.toFixed(1)}, PK ${e.minutes.pk.toFixed(1)})`) }
          // Last season, not this one: by draft time the finished season is already in the history.
          const nowPts = pts(b.playerId)
          const hist = [...(p.careerHistory ?? [])]
            .filter((h) => h.gamesPlayed >= 20 && !(h.gamesPlayed === gp && h.goals + h.assists === nowPts))
            .sort((a, x) => x.year - a.year)[0]
          if (hist) { e.trend = { lastPts: hist.goals + hist.assists, lastGp: hist.gamesPlayed, pts: pts(b.playerId), gp }; e.facts.push(`last season (${hist.year}, ${hist.league}) ${hist.goals + hist.assists} points in ${hist.gamesPlayed}; this season ${pts(b.playerId)} in ${gp}`) }
          if (tm) {
            const st = [...(c.worldSim.standings.get(tm.comp.id)?.values() ?? [])].sort((a: Any, x: Any) => x.points - a.points)
            const rank = st.findIndex((x: Any) => x.teamId === tm.tid) + 1
            const roster = (c.data.teams.get(tm.tid)?.roster ?? []) as string[]
            const top = [...roster].sort((a, x) => pts(x) - pts(a))[0]
            const mate = top && top !== b.playerId && pts(top) > pts(b.playerId) ? (c.data.players.get(top) as Player | undefined)?.name : undefined
            if (rank > 0) {
              e.teamCtx = { bad: rank > (st.length * 2) / 3, ...(mate ? { mate } : {}) }
              e.facts.push(`${e.team} ${rank} of ${st.length} in the ${tm.comp.abbrev}; ${mate ? `top scorer ${mate} (${pts(top!)})` : `he leads them (${pts(b.playerId)})`}`)
            }
          }
        }
        out.set(b.playerId, e)
      }
      return out
    }
    /** Kids each scout watched in an earlier room who have since been drafted, and how it has gone. */
    const compsNow = (): Map<string, Comp[]> => {
      const out = new Map<string, Comp[]>()
      const wt = c.worldSim.totals as Map<string, Any>, wg = c.worldSim.gp as Map<string, number>
      const clubsNow = c.worldClubInfoByPid() as Map<string, { leagueAbbr: string }>
      for (const r of rooms) for (const b of r.input.board) {
        const p = c.data.players.get(b.playerId) as Player | undefined
        if (!p || p.draftYear !== r.input.draftYear) continue
        const lines: Array<{ gp: number; pts: number; lg: string; pro: boolean }> = []
        const add = (gp: number, t: Any, lg: string, pro: boolean) => { if (gp >= 10 && t) lines.push({ gp, pts: t.goals + t.assists, lg, pro }) }
        add(c.gp.get(b.playerId) ?? 0, c.totals.get(b.playerId), 'NHL', true)
        add(c.ahlGp.get(b.playerId) ?? 0, c.ahlTotals.get(b.playerId), 'AHL', true)
        add(wg.get(b.playerId) ?? 0, wt.get(b.playerId), clubsNow.get(b.playerId)?.leagueAbbr ?? '', false)
        const l = lines.sort((a, x) => x.gp - a.gp)[0]
        if (!l || b.group === 'G') continue
        const ppg = l.pts / l.gp
        const went = l.pro ? (ppg >= 0.5 ? 'good' : ppg < 0.2 ? 'bad' : null) : (ppg >= 1.1 ? 'good' : ppg < 0.5 ? 'bad' : null)
        if (!went) continue
        for (const n of b.watchedBy) out.set(n, [...(out.get(n) ?? []), { name: b.name, group: b.group, went, line: `${l.pts} points in ${l.gp} ${l.lg} games` }])
      }
      return out
    }
    const origInput = c.preDraftInputNow.bind(career)
    let lastInput: PreDraftInput | null = null
    c.preDraftInputNow = () => { lastInput = origInput(); return lastInput }
    const origDelegatePD = c.delegatePreDraftMeeting.bind(career)
    c.delegatePreDraftMeeting = () => {
      if (c.preDraftScene && lastInput) {
        const scouts: StaffMember[] = [...c.getTeamStaff(c.userTeamId).scouts]
        const players = new Map<string, Player>()
        for (const b of lastInput.board) { const p = c.data.players.get(b.playerId); if (p) players.set(b.playerId, structuredClone(p)) }
        const comps = compsNow()
        rooms.push({
          input: lastInput, scene: c.preDraftScene, scouts, players, clubs: c.worldClubInfoByPid(), cast: castNow(),
          nations: new Map(scouts.map((m) => [m.id, c.scoutNationOf(m.id)])),
          kidEv: kidEvidence(lastInput.board), comps, homeUsed: new Set(),
          trips: (c.scouting.trips ?? []).filter((t: Any) => t.status === 'done' && t.seen).map((t: Any) => ({ scoutId: t.scoutId, label: t.label, backDate: t.backDate, seen: [...t.seen] })),
        })
      }
      return origDelegatePD()
    }

    runAutopilot(career, { seasons: SEASONS, source: 'meeting-takes' })

    const exchanges: Exchange[] = []
    const dbg: string[][] = []
    const oldLines = (cast: Array<{ id: string; name: string; title?: string }>, it: { intro: Array<{ speakerId: string; text: string }>; replies?: Array<{ speakerId: string; text: string }> }) =>
      [...it.intro, ...(it.replies ?? [])].map((l) => {
        const s = cast.find((x) => x.id === l.speakerId)
        return { who: s ? `${s.name} (${s.title ?? l.speakerId})` : l.speakerId, text: l.text }
      })
    const seenKey = new Set<string>()
    const once = (key: string): boolean => { if (seenKey.has(key)) return false; seenKey.add(key); return true }
    const pm = (n: number) => `${n > 0 ? '+' : ''}${n}`

    /* ── the weekly huddle ── */
    for (const s of scenes) {
      const { cast, snaps } = s
      for (const f of s.findings) {
        // The call-up: the AGM's case against the man in the spot, argued by the coaches and the sheet.
        // The AGM's case has to stand on the farm numbers (the farm reason's own bar), or he would have nothing to open with.
        if (f.kind === 'prospectReady' && f.weakestName && (f.ahlGames ?? 0) >= 10 && (f.ahlPoints ?? 0) >= 0.6 * f.ahlGames!) {
          const kid = snaps.get(f.playerId)
          const vetId = [...snaps.entries()].find(([, v]) => v.name === f.weakestName)?.[0]
          const vet = vetId ? snaps.get(vetId) : undefined
          if (!kid || !vet || vet.gp < 10 || !once(`up:${f.playerId}`)) continue
          const kidL = lastNameOf(kid.name), vetL = lastNameOf(vet.name)
          const youthy = cast.youth >= 14, vety = cast.youth <= 11
          const cbAgm = s.callbacks.find((x) => x.caller === 'agm')
          const cb = cbAgm ? { callback: { callerId: 'agm', name: cbAgm.name, young: cbAgm.young, right: cbAgm.right, stat: cbAgm.stat } } : {}
          const vetFact = vet.pk / vet.gp >= 60 ? { kind: 'vetRole' as const, vet: vetL, what: 'pk' as const, value: vet.pk / vet.gp / 60 }
            : vet.blocks >= vet.hits && vet.blocks >= 8 ? { kind: 'vetRole' as const, vet: vetL, what: 'blocks' as const, value: vet.blocks }
            : vet.hits >= 8 ? { kind: 'vetRole' as const, vet: vetL, what: 'hits' as const, value: vet.hits } : null
          const takes: Take[] = [{ speaker: cast.agm, stance: 'for', fact: { kind: 'farm', kid: kidL, points: f.ahlPoints ?? 0, games: f.ahlGames! } }]
          if (youthy) {
            // A coach who plays kids sides with the AGM; the dissent has to come from somewhere real.
            if (kid.age <= 23) takes.push({ speaker: cast.hc, stance: 'for', fact: { kind: 'youth', kid: kidL, age: kid.age }, replyTo: 'agm', bias: { kind: 'kids' } })
            const to = takes[takes.length - 1]!.speaker.id
            if (cast.ana && vet.pm > 0) takes.push({ speaker: cast.ana, stance: 'against', fact: { kind: 'onIce', name: vetL, plusMinus: vet.pm, games: vet.gp }, replyTo: to, bias: { kind: 'numbers' } })
            else if (cast.ac && kid.age <= 21) takes.push({ speaker: cast.ac, stance: 'against', fact: { kind: 'youth', kid: kidL, age: kid.age }, replyTo: to })
            else continue // the staff agree: no question this week
          } else {
            takes.push({ speaker: cast.hc, stance: 'against', fact: vetFact ?? { kind: 'farm', kid: kidL, points: f.ahlPoints ?? 0, games: f.ahlGames! }, replyTo: 'agm', ...(vety ? { bias: { kind: 'vets' as const } } : {}), ...cb })
            if (cast.ana && vet.pm < 0) takes.push({ speaker: cast.ana, stance: 'for', fact: { kind: 'onIce', name: vetL, plusMinus: vet.pm, games: vet.gp }, replyTo: 'hc', bias: { kind: 'numbers' } })
            else if (cast.ac && kid.age <= 22) takes.push({ speaker: cast.ac, stance: 'for', fact: { kind: 'youth', kid: kidL, age: kid.age }, replyTo: 'hc', ...(cast.ac.demeanor === 'motivator' ? { bias: { kind: 'kids' as const } } : {}) })
            if (!kid.waivers) takes.push({ speaker: cast.agm, stance: 'for', fact: { kind: 'waivers', name: kidL, exempt: true }, replyTo: 'hc' })
          }
          const prop = s.scene.proposals.find((p) => p.subject?.kind === 'prospectReady' && p.subject.playerId === f.playerId)
          exchanges.push({
            kind: KINDS.callup, title: `${kid.name} (AHL) for ${vet.name}? Day ${s.day}`,
            old: prop ? oldLines(s.scene.cast, prop) : [],
            takes,
            facts: [
              `${kid.name}, ${kid.age}: ${f.ahlPoints} points in ${f.ahlGames} AHL games, ${kid.waivers ? 'needs waivers' : 'waiver-exempt'}`,
              `${vet.name}, ${vet.age}: ${vet.pts} point${vet.pts === 1 ? '' : 's'} in ${vet.gp} GP, ${pm(vet.pm)}, ${vet.blocks} blocks, ${vet.hits} hits, ${(vet.pk / Math.max(1, vet.gp) / 60).toFixed(1)} PK min a game, ${vet.waivers ? 'needs waivers' : 'waiver-exempt'}`,
              `head coach's youth leaning ${cast.youth}/20${vety ? ' (trusts veterans)' : youthy ? ' (plays kids)' : ''}`,
              ...(cbAgm && !youthy ? [`history: the AGM's earlier call on ${cbAgm.name}, proven ${cbAgm.right ? 'right' : 'wrong'} (${cbAgm.stat})`] : []),
            ],
          })
        }
        // The cold top-six man: the sheet, the head coach, the development coach.
        if (f.kind === 'coldTopSix' && cast.ana) {
          const p = snaps.get(f.playerId)
          if (!p || p.gp < 10 || p.pm === 0 || !once(`cold:${f.playerId}`)) continue
          const L = lastNameOf(p.name)
          const takes: Take[] = [
            { speaker: cast.ana, stance: p.pm > 0 ? 'for' : 'against', fact: { kind: 'onIce', name: L, plusMinus: p.pm, games: p.gp }, bias: { kind: 'numbers' } },
            { speaker: cast.hc, stance: 'for', fact: { kind: 'form', name: L, points: p.pts, games: p.gp }, replyTo: 'an', ...(cast.youth <= 11 ? { bias: { kind: 'vets' as const } } : {}) },
            ...(cast.ac ? [{ speaker: cast.ac, stance: 'against' as const, fact: { kind: 'form' as const, name: L, points: p.pts, games: p.gp }, replyTo: 'hc' }] : []),
          ]
          const prop = s.scene.proposals.find((x) => x.subject?.playerId === f.playerId)
          exchanges.push({
            kind: KINDS.cold, title: `${p.name}, day ${s.day}`, old: prop ? oldLines(s.scene.cast, prop) : [], takes,
            facts: [`${p.name}, ${p.age}: ${p.pts} points in ${p.gp} games, ${pm(p.pm)}; the staff's form read says cold`, `head coach's youth leaning ${cast.youth}/20`],
          })
        }
        // A call comes back.
        if (f.kind === 'followUpInfo' && !f.plan && f.stat && once(`fu:${f.key}`)) {
          const right = callWasRight(f.backed, f.verdict)
          if (right === null) continue
          const all = [cast.hc, cast.agm, ...(cast.ac ? [cast.ac] : [])]
          const caller = all.find((x) => x.id === castId(f.speaker))
          if (!caller) continue
          const other = caller.id === 'hc' ? cast.agm : cast.hc
          const p = [...s.snaps.values()].find((x) => x.name === f.name)
          const fact = { kind: 'payoff' as const, name: f.name, young: (p?.age ?? 30) <= 21, stat: f.stat, callerId: caller.id, right, backed: f.backed }
          const prop = s.scene.proposals.find((x) => x.followKey === f.key)
          exchanges.push({
            kind: KINDS.payoff, title: `${f.what}, ${f.weeksAgo} week${f.weeksAgo === 1 ? '' : 's'} ago`,
            old: prop ? oldLines(s.scene.cast, prop) : [],
            takes: [{ speaker: caller, stance: 'for', fact }, { speaker: other, stance: 'for', fact, replyTo: caller.id }],
            facts: [`${caller.name} (${ROLE_WORD[caller.role]}) pitched it; the GM ${f.backed ? 'backed him' : 'went the other way'}: ${f.what}`, `since: ${f.stat}; follow-up verdict "${f.verdict}", so ${firstNameOf(caller.name)} ${right ? 'was right' : 'was wrong'}`],
          })
        }
      }
    }

    /* ── the war room ── */
    for (const room of rooms) {
      const { input, scene, scouts, players, clubs, nations, cast } = room
      const hsM = scouts[0]
      if (!hsM) continue
      const sp = (m: StaffMember): TakeSpeaker => speaker(m, m === hsM ? 'hs' : `sc:${m.id}`, m === hsM ? 'headScout' : 'areaScout')!
      const hs = sp(hsM)
      const byName = new Map(scouts.map((m) => [m.name, m]))
      const read = (m: StaffMember, kid: PreDraftProspect) => {
        const p = players.get(kid.playerId)
        if (!p) return null
        const eye = scoutEyeOf(m, nations.get(m.id))
        const region = regionOf(clubs.get(kid.playerId)?.leagueAbbr, p.nationality)
        return { r: scoutEyeVoice(eye, p, region), eye, region }
      }
      // A scout speaks about a kid only if he watched him, and argues from what he saw (scoutPitch).
      const take = (m: StaffMember, kid: PreDraftProspect, stance: 'for' | 'against' = 'for', answeringFor = false): { take: Take; note: string } | null => {
        if (!kid.watchedBy.includes(m.name)) return null
        const x = read(m, kid)
        if (!x) return null
        const base = room.kidEv.get(kid.playerId) ?? { facts: [] }
        const trip = room.trips.find((t) => t.scoutId === m.id && t.seen.includes(kid.playerId))
        const where = trip ? `the ${trip.label.replace(/^\d{4} /, '')}${trip.backDate ? ` in ${M[Number(trip.backDate.slice(5, 7)) - 1]}` : ''}` : undefined
        const comp = (room.comps.get(m.name) ?? []).find((q) => q.group === kid.group && q.name !== kid.name && (q.went === 'good') === (stance === 'for'))
        const { facts: kf, ...rest } = base
        const ev: PitchEvidence = {
          ...rest, name: kid.name, goalie: kid.group === 'G', eye: x.r,
          ...(where ? { where } : {}), ...(x.eye.home ? { region: x.eye.home } : {}), ...(comp ? { comp: { other: comp.name, went: comp.went, line: comp.line } } : {}),
        }
        let t = scoutPitch(sp(m), ev, { stance, key: `${SEED}:${input.draftYear}:${m.id}:${kid.playerId}:${stance}`, homeUsed: room.homeUsed })
        if (!t && stance === 'against' && answeringFor) t = eyeTake(sp(m), { name: kid.name, goalie: kid.group === 'G' }, x.r, undefined, true)
        if (!t) return null
        const said = t.fact.kind === 'eye' ? `his eye (${x.r.mode}, ${x.r.lens})${where ? ` at ${where} (trip on record)` : ''}`
          : t.fact.kind === 'comp' ? `a kid he watched before: ${comp!.name}, ${comp!.line}` : t.fact.kind
        return { take: t, note: `${m.name} watched him; his eye pays for ${x.eye.loves}, doubts ${x.eye.doubts}, home ${x.eye.home}; spoke from: ${said}${kf.length ? `; sheet: ${kf.join('; ')}` : ''}` }
      }
      const goalsOf = (kid: PreDraftProspect) => {
        const g = kid.statLine?.match(/^(\d+) goals, \d+ points in (\d+) games/)
        return g ? { goals: Number(g[1]), games: Number(g[2]) } : null
      }
      const kidFacts = (kid: PreDraftProspect): string =>
        `${kid.name} (${kid.position}, ${kid.club}): our ${kid.ourRank}, public ${kid.consensusRank}; watched by ${kid.watchedBy.join(', ') || 'nobody'}${kid.statLine ? `; ${kid.statLine}` : ''}${kid.interview ? `; interview ${kid.interview}` : ''}`
      const picks = [...input.picks].sort((a, b) => a.overall - b.overall)
      const firstPick = picks[0]?.overall ?? 999
      const need = (['D', 'F', 'G'] as const).filter((g) => input.deficit[g] > 0).sort((a, b) => input.deficit[b] - input.deficit[a])[0]
      const named = (title: string) => input.board.find((p) => title.includes(p.name))
      const done = new Set<string>()

      // a. the area scouts' pitches, argued by the head scout
      for (const it of scene.items.filter((x) => /'s guy: /.test(x.title))) {
        const kid = named(it.title)
        const pitcherName = scene.cast.find((x) => x.id === it.speakerId)?.name
        const m = pitcherName ? byName.get(pitcherName) : undefined
        // The head scout's own pitch is argued by the room, not by himself: those are the splits and sleepers below.
        if (!kid || !m || m === hsM) continue
        const pitch = take(m, kid, 'for')
        const g = goalsOf(kid)
        const t1: Take | null = pitch ? pitch.take : null
        if (!t1) continue
        const notes = [kidFacts(kid), ...(pitch ? [pitch.note] : [])]
        let t2: Take
        if (kid.watchedBy.length <= 1) t2 = { speaker: hs, stance: 'against', fact: { kind: 'thin', kid: lastNameOf(kid.name), onlyScout: kid.watchedBy[0] ?? m.name }, replyTo: t1.speaker.id }
        else if (kid.consensusRank > kid.ourRank + 5) t2 = { speaker: hs, stance: 'against', fact: { kind: 'lists', kid: lastNameOf(kid.name), publicRank: kid.consensusRank }, replyTo: t1.speaker.id }
        else {
          const own = take(hsM, kid, 'against')
          if (own) { t2 = { ...own.take, replyTo: t1.speaker.id }; notes.push(own.note) }
          else t2 = { speaker: hs, stance: 'against', fact: { kind: 'goals', kid: lastNameOf(kid.name), goals: g?.goals ?? 0, games: g?.games ?? 0 }, replyTo: t1.speaker.id, bias: { kind: 'eyeTest' } }
        }
        const takes = [t1, t2]
        if (need && kid.group === need) takes.push({ speaker: cast.agm, stance: 'for', fact: { kind: 'need', group: need, count: input.depth[need] }, replyTo: 'hs' })
        exchanges.push({ kind: KINDS.pitch, title: `${it.title} (draft ${input.draftYear})`, old: oldLines(scene.cast, it), takes, facts: notes })
        done.add(kid.playerId)
      }
      // b. two scouts who both watched a kid we can reach, reading him opposite ways
      let splits = 0
      const splitDbg: string[] = []
      dbg.push(splitDbg)
      for (const kid of input.board) {
        if (splits >= 6) break
        if (done.has(kid.playerId) || !kid.seen || kid.consensusRank < firstPick - 2) continue
        const watchers = kid.watchedBy.map((n) => byName.get(n)).filter((m): m is StaffMember => !!m)
        const pro = watchers.map((m) => take(m, kid, 'for')).find((x) => !!x)
        splitDbg.push(`${lastNameOf(kid.name)}:${watchers.length}w`)
        if (!pro) continue
        const g = goalsOf(kid)
        // The pushback: a second scout who saw him the other way, or the head scout on the evidence.
        const other = watchers.filter((m) => sp(m).id !== pro.take.speaker.id).map((m) => take(m, kid, 'against', true)).find((x) => !!x)
        const kidL = lastNameOf(kid.name)
        const con: { take: Take; note: string } | null = other
          ?? (kid.watchedBy.length === 1 ? { take: { speaker: hs, stance: 'against', fact: { kind: 'thin', kid: kidL, onlyScout: kid.watchedBy[0]! } }, note: 'only one of our scouts watched him' }
            : kid.consensusRank > kid.ourRank + 5 ? { take: { speaker: hs, stance: 'against', fact: { kind: 'lists', kid: kidL, publicRank: kid.consensusRank } }, note: `the public has him ${kid.consensusRank}` }
            : null)
        // Nobody argues with himself: the head scout's own read needs another man's dissent.
        if (!con || con.take.speaker.id === pro.take.speaker.id) continue
        const takes: Take[] = [pro.take, { ...con.take, replyTo: pro.take.speaker.id }]
        if (kid.interview === 'concerning') takes.push({ speaker: hs, stance: 'against', fact: { kind: 'interview', kid: lastNameOf(kid.name), read: 'concerning' }, replyTo: pro.take.speaker.id })
        else if (g && g.goals >= 15 && cast.ana) takes.push({ speaker: cast.ana, stance: 'for', fact: { kind: 'goals', kid: lastNameOf(kid.name), goals: g.goals, games: g.games }, replyTo: con.take.speaker.id, bias: { kind: 'numbers' } })
        else if (kid.watchedBy.length >= 3 && kid.consensusRank > firstPick + 2) takes.push({ speaker: hs, stance: 'against', fact: { kind: 'lists', kid: lastNameOf(kid.name), publicRank: kid.consensusRank }, replyTo: pro.take.speaker.id })
        const existing = scene.items.find((x) => x.title.includes(kid.name))
        exchanges.push({ kind: other ? KINDS.split : KINDS.pitch, title: `${kid.name}, our ${kid.ourRank} (draft ${input.draftYear})`, old: existing ? oldLines(scene.cast, existing) : [], takes, facts: [kidFacts(kid), pro.note, con.note] })
        done.add(kid.playerId)
        splits++
      }
      // c. the sleeper: a kid we rate far above the public, really there at one of our later picks
      const sleepers = input.board
        .filter((p) => p.seen && !done.has(p.playerId) && p.consensusRank - p.ourRank >= 12)
        .map((p) => ({ p, at: [...picks].reverse().find((k) => k.overall > firstPick && p.consensusRank > k.overall + 2 && p.ourRank < k.overall) }))
        .filter((x) => x.at)
        .sort((a, b) => (b.p.consensusRank - b.p.ourRank) - (a.p.consensusRank - a.p.ourRank))
      for (const { p: kid, at } of sleepers.slice(0, 2)) {
        const takes: Take[] = [{ speaker: hs, stance: 'for', fact: { kind: 'lists', kid: lastNameOf(kid.name), publicRank: kid.consensusRank, pick: at!.overall } }]
        const notes = [kidFacts(kid), `our picks ${picks.map((x) => x.overall).join(', ')}; the public has him after ${at!.overall}`]
        const w = kid.watchedBy.map((n) => byName.get(n)).filter((m): m is StaffMember => !!m && m !== hsM).map((m) => take(m, kid, 'for')).find((x) => !!x)
        if (w) { takes.push({ ...w.take, replyTo: 'hs' }); notes.push(w.note) }
        takes.push({ speaker: cast.agm, stance: 'for', fact: { kind: 'lists', kid: lastNameOf(kid.name), publicRank: kid.consensusRank, pick: at!.overall }, replyTo: w ? w.take.speaker.id : 'hs', bias: { kind: 'picks' } })
        const sl = scene.items.find((x) => /sleeper/i.test(x.title) && x.intro.some((l) => l.text.includes(lastNameOf(kid.name))))
        exchanges.push({ kind: KINDS.sleeper, title: `${kid.name}, the public ${kid.consensusRank}, ours ${kid.ourRank} (draft ${input.draftYear})`, old: sl ? oldLines(scene.cast, sl) : [], takes, facts: notes })
      }
    }

    /* ── speak it: one meeting at a time, with the room's ledger rolling across meetings ── */
    const avoid: string[] = []
    const spoken: Array<{ ex: Exchange; lines: SpokenTake[] }> = []
    exchanges.forEach((ex, i) => {
      const lines = speakExchange(ex.takes, { key: `${SEED}:${i}:${ex.title}`, avoid: new Set(avoid.slice(-48)) })
      avoid.push(...lines.flatMap((l) => l.ids))
      if (lines.length >= 2) spoken.push({ ex, lines })
    })

    /* ── the sheet ── */
    const want: Array<[string, number]> = [[KINDS.pitch, 5], [KINDS.split, 4], [KINDS.sleeper, 2], [KINDS.callup, 4], [KINDS.cold, 4], [KINDS.payoff, 6]]
    // Payoffs: one per caller first, so the sheet hears more than one voice come back.
    const payoffs = spoken.filter((s) => s.ex.kind === KINDS.payoff)
    const byCaller = new Map<string, typeof payoffs>()
    for (const s of payoffs) { const id = s.ex.takes[0]!.speaker.id + String((s.ex.takes[0]!.fact as Any).right); byCaller.set(id, [...(byCaller.get(id) ?? []), s]) }
    const payoffPick = [...byCaller.values()].map((v) => v[0]!).concat(payoffs).filter((v, i, a) => a.indexOf(v) === i)
    // Within a kind: the fullest exchanges first (all the staff it names have a real case), then one per
    // opening voice before any repeats, so the sheet hears the whole department.
    const varied = (xs: typeof spoken) => {
      const full = [...xs].sort((a, b) => b.lines.length - a.lines.length)
      const seen = new Set<string>()
      const first = full.filter((x) => { const k = x.lines[0]!.speakerId; if (seen.has(k)) return false; seen.add(k); return true })
      return [...first, ...full.filter((x) => !first.includes(x))]
    }
    const chosen = want.flatMap(([kind, n]) => (kind === KINDS.payoff ? payoffPick : varied(spoken.filter((s) => s.ex.kind === kind))).slice(0, n))
    const castOf = rooms.at(-1)?.cast ?? scenes.at(-1)?.cast
    const L: string[] = []
    L.push(`# Meetings sample: staff who talk like people`, '')
    L.push(`Generated ${new Date().toISOString().slice(0, 10)} by \`src/engine/career/meetingTakes.harness.test.ts\` from a real career: ${modded ? 'the imported league (mods/nhl-ehm)' : 'a generated league'}, seed ${SEED}, ${c.userTeam.name}, ${SEASONS} season${SEASONS === 1 ? '' : 's'} on the autopilot with weekly staff meetings (real calls made, two backed for every one overruled, so the save has history) and the scouts sent at the draft class. Every take is built from the facts listed under it, read from the save the day of the meeting; nothing is hand-written per exchange. Voices: \`docs/MEETINGS-VOICES.md\`. Step 1 is words only: no screen shows these yet.`, '')
    L.push(`How to read it: **Old** is what today's meeting says for the same item, where it has one. **New** is the take model. The italic note after a line is the GM's learned note about that man's bias, shown only once the GM has learned it (design step 2). The small print is the sim facts behind every claim.`, '')
    if (castOf) {
      L.push(`The cast (demeanour from the save → how he talks):`, '')
      const line = (s: TakeSpeaker | null, extra = '') => s ? `- **${s.name}**, ${ROLE_WORD[s.role]}, ${s.demeanor ?? 'none on file'} → *${registerOf(s.demeanor)}*${extra}` : ''
      L.push(line(castOf.hc, `; plays kids ${castOf.youth}/20`), line(castOf.ac), line(castOf.agm), line(castOf.ana))
      const room = rooms.at(-1)
      if (room?.scouts[0]) {
        const eye = scoutEyeOf(room.scouts[0], room.nations.get(room.scouts[0].id))
        L.push(`${line(speaker(room.scouts[0], 'hs', 'headScout'))}; his eye pays for ${eye.loves}, doubts ${eye.doubts}`)
        L.push(`- area scouts: whoever watched the kid in question (the club has ${room.scouts.length}); each one's eye is given under his exchange`)
      }
      L.push('')
    }
    let n = 0
    for (const { ex, lines } of chosen) {
      n++
      L.push(`## ${n}. ${ex.kind}`, '', `*${ex.title}*`, '')
      if (ex.old.length > 0) {
        L.push('**Old:**', '')
        for (const o of ex.old) L.push(`> ${o.who}: ${o.text}  `)
        L.push('')
      }
      L.push('**New:**', '')
      for (const l of lines) L.push(`> **${l.speaker}** (${ROLE_WORD[l.role]}): ${l.text}${l.biasNote ? ` *(${firstNameOf(l.speaker)} ${l.biasNote})*` : ''}  `)
      L.push('', `<sub>Facts: ${ex.facts.join(' · ')}</sub>`, '')
    }
    const all = spoken.flatMap((s) => s.lines.map((l) => l.text))
    const count = (re: RegExp) => all.reduce((a, t) => a + (t.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'))?.length ?? 0), 0)
    const words = all.reduce((a, t) => a + t.split(/\s+/).length, 0)
    const reasonIds = spoken.flatMap((s) => s.lines.flatMap((l) => l.ids)).filter((id) => !/^tk\.(rb|ag|ld|tr)\./.test(id))
    L.push('## Run notes and gates', '')
    L.push(`- staff meetings read ${scenes.length}; war rooms ${rooms.length}${rooms.map((r) => ` (draft ${r.input.draftYear}: picks ${r.input.picks.map((p) => p.overall).join(', ')}; ${r.scouts.length} scouts; ${r.input.board.filter((b) => b.seen).length} of ${r.input.board.length} on the board seen)`).join(';')}`)
    L.push(`- split candidates (kid:watchers/reads): ${dbg.map((d) => d.slice(0, 30).join(' ')).join(' | ')}`)
    L.push(`- exchanges built: ${Object.entries(spoken.reduce((m: Record<string, number>, x) => { m[x.ex.kind] = (m[x.ex.kind] ?? 0) + 1; return m }, {})).map(([a, b]) => `${a} ${b}`).join('; ')}`)
    L.push(`- every built exchange: ${all.length} lines, ${words} words, ${(words / Math.max(1, all.length)).toFixed(1)} words a line; identical lines ${all.length - new Set(all).size}; reason/tell variants reused ${reasonIds.length - new Set(reasonIds).size} of ${reasonIds.length} (the ledger avoids the last 48 ids, as the staff meeting does)`)
    const scoutLines = spoken.flatMap((x) => x.lines).filter((l) => l.role === 'areaScout' || l.role === 'headScout')
    const regionLines = scoutLines.filter((l) => l.ids.some((id) => id.startsWith('tk.hm.')))
    const sawLines = scoutLines.filter((l) => l.ids.some((id) => /^tk\.(wh|td|ro|tm|cp|ct)\./.test(id)))
    L.push(`- scout lines: ${scoutLines.length}; home-region reasons ${regionLines.length} (${Math.round((100 * regionLines.length) / Math.max(1, scoutLines.length))}%); from a trip, trend, role, team, past kid or contacts ${sawLines.length}`)
    L.push(`- unfilled slots ${count(/\{[a-zA-Z]+\}/)}, undefined/NaN ${count(/\bundefined\b|\bNaN\b/)}, raw ratings or percentages ${count(/\boverall\b|\brating\b|%/)}, cut-offs ${count(/—/)}`)
    mkdirSync(join(process.cwd(), 'docs', 'autopilot'), { recursive: true })
    writeFileSync(join(process.cwd(), 'docs', 'autopilot', 'meetings-sample.md'), L.join('\n') + '\n')
    // The full dump, for the prose audit's repeat count.
    writeFileSync(join(process.cwd(), 'docs', 'autopilot', 'meetings-sample-all.json'), JSON.stringify(spoken.map((s) => ({ kind: s.ex.kind, lines: s.lines.map((l) => ({ who: l.speaker, role: l.role, text: l.text, ids: l.ids })) })), null, 1))
    expect(spoken.length).toBeGreaterThan(0)
    expect(count(/\{[a-zA-Z]+\}/)).toBe(0)
  }, 3_600_000)
})
