/**
 * DEV-ONLY broadcast harness (not in the production build: the renderer's
 * rollup input is index.html only). Open /dev/broadcast-harness.html on the dev
 * server: it starts a career on a generated (fictional) league, watches the
 * user's first game on the full engine, fetches the REAL pregame context the
 * worker would send, and mounts MatchViewer with it — so the broadcast open,
 * overlays and cues can be seen without Electron or a save.
 *
 * ?story=demo adds harness-only storylines (labelled as such in the console) so
 * every ceremony can be screenshotted on one game. Never used by the app.
 * ?after=series|won|lost makes the game the last of a series (made-up names on the Cup's way), ?after=night opens the Cup's night alone, as after a
 * simulated final; ?banner=1 makes it banner night (?banner=2030: that year's, the club's first).
 * ?days=60 plays that much of the season first (so the numbers on the graphics are real ones), ?fixture=8 then watches
 * that seed between the user's club and the next (no result kept), ?at=231 starts there. scripts/dev/broadcast-film.mjs
 * films it.
 */
import { stoppageReplays } from '../../render2d/broadcast/replayPackage'
import { StrictMode, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import { generateLeague } from '@data/generate'
import { Career } from '@engine/career/career'
import type { BroadcastContext, BroadcastStoryline } from '@engine/story/broadcastStorylines'
import { afterGameTitle, endOfGame } from '@engine/story/afterGame'
import { MatchViewer } from '../MatchViewer'
import { MatchTimeline } from '@render2d'
import { crestImageReady, crestImageUrl } from '@render2d/clubArt/crestImages'
import { Rink3dRenderer } from '@render3d'
import { playAbsT } from '@domain'
import '../index.css'
import '../components/rinkside.css'

// The arena art through the bridge the app's preload gives (src/main/arenaArt.ts), served by the dev server.
Object.assign(((window as unknown as { hockey?: object }).hockey ??= {}), {
  arena: {
    file: async (name: string) => {
      if (!/^[a-z_]{1,24}\.(json|png|jpg)$/.test(name)) return null
      const r = await fetch(`/@fs/K:/arena-lab/export/${name}`)
      return r.ok ? new Uint8Array(await r.arrayBuffer()) : null
    },
  },
})

// (the film tool reads the camera and the clock off the 3D picture the viewer made)
const make = Rink3dRenderer.create.bind(Rink3dRenderer)
Rink3dRenderer.create = async (...a) => {
  const r = await make(...a)
  // (StrictMode makes two and drops one: the one on the page counts)
  const w = window as unknown as { __r3dAll?: Rink3dRenderer[]; __r3dViewer?: Rink3dRenderer }
  ;(w.__r3dAll ??= []).push(r)
  Object.defineProperty(w, '__r3dViewer', { configurable: true, get: () => w.__r3dAll!.find((q) => (q as unknown as { renderer?: { domElement: HTMLElement } }).renderer?.domElement.isConnected) })
  return r
}

// A saved game (?game=saved, the film tool serves the file): the same stream drawn by two versions of the picture.
const tag = (_k: string, v: unknown): unknown => (v instanceof Map ? { $map: [...v] } : v instanceof Set ? { $set: [...v] } : v === Infinity ? { $inf: 1 } : v)
const untag = (_k: string, v: unknown): unknown => {
  const q = v as { $map?: Array<[unknown, unknown]>; $set?: unknown[]; $inf?: 1 } | null
  return q && typeof q === 'object' ? (q.$map ? new Map(q.$map) : q.$set ? new Set(q.$set) : q.$inf ? Infinity : v) : v
}
const saved = new URLSearchParams(location.search).has('game') ? (JSON.parse(await (await fetch('/saved-game.json')).text(), untag) as { game: NonNullable<ReturnType<Career['watchNext']>>; ctx: BroadcastContext }) : null
// (the app has shown the clubs' crests long before a game; here the sweaters would be painted before the pictures are in)
if (saved) await Promise.all([saved.game.homeIdentity, saved.game.awayIdentity].map((i) => crestImageUrl(i?.crest, 'full')).filter((u): u is string => !!u).map(crestImageReady))

function Harness(): JSX.Element {
  const { game, ctx } = useMemo(() => {
    const params = new URLSearchParams(location.search)
    const seed = Number(params.get('seed') ?? 7)
    const data = generateLeague({ seed })
    const career = saved ? null! : new Career(data, seed, data.league.teams[Number(params.get('team') ?? 0)]!)
    const days = Number(params.get('days') ?? 0)
    if (days > 0 && !saved) career.advance(days)
    const fixture = params.get('fixture')
    const t0 = Number(params.get('team') ?? 0)
    let g = saved ? saved.game : fixture ? career.devExhibition(data.league.teams[t0]!, data.league.teams[(t0 + 1) % data.league.teams.length]!, Number(fixture), 'agent') : career.watchNext()
    for (let i = 0; i < 30 && !g; i++) g = career.watchNext()
    let c = saved ? saved.ctx : (career.getBroadcastContext() as BroadcastContext)
    if (params.get('story') === 'demo' && g) {
      // Harness-only: fabricate one of each ceremony so all graphics show.
      const pick = (side: 'home' | 'away', pos?: string): string =>
        Object.values(c.players).find((p) => p.side === side && (!pos || p.position === pos) && p.jerseyNumber !== 0)!.id
      const homeC = c.home.starters[0] ?? pick('home')
      const scorer = g.stream.find((e) => e.type === 'goal')
      const vet = scorer && scorer.type === 'goal' ? scorer.scorer : pick('away')
      const demo: BroadcastStoryline[] = [
        { id: `debut:${homeC}`, kind: 'debut', side: 'home', playerId: homeC, title: 'DEBUT', detail: `${c.players[homeC]!.name}, 19, plays his first big-league game`, priority: 90 },
        { id: `points:${vet}:1000`, kind: 'milestoneWatch', side: c.players[vet]!.side, playerId: vet, title: 'MILESTONE WATCH', detail: `${c.players[vet]!.name} is one point from 1,000`, priority: 62, milestone: { stat: 'points', before: 999, target: 1000 } },
      ]
      // (&back=1: a visitor whose old building this is, for the tribute on the board)
      const back = params.get('back') ? Object.values(c.players).find((p) => p.side === 'away' && p.position !== 'G' && p.id !== vet) : undefined
      if (back) demo.push({ id: `homecoming:${back.id}`, kind: 'homecoming', side: 'away', playerId: back.id, title: 'HOMECOMING', detail: `${back.name} returns to ${c.homeName} ice, 412 games in this sweater`, priority: 80, formerTeamName: c.homeName, tenure: { games: 412, goals: 96, assists: 188, years: '2020 to 2026' } })
      console.warn('[harness] ?story=demo — storylines below are FABRICATED for screenshots:', demo)
      c = { ...c, storylines: [...demo, ...c.storylines] }
    }
    const after = params.get('after')
    if (after && g) {
      const tl = new MatchTimeline(g.stream, (id) => g!.homePlayerIds.includes(id)), winner = tl.homeFinal > tl.awayFinal ? 'home' as const : 'away' as const, home = new Set<string>(g.homePlayerIds)
      const of = (side: 'home' | 'away'): string[] => Object.values(c.players).filter((p) => p.side === side && p.position !== 'G').map((p) => p.id), w = of(winner), end = tl.sampleAt(tl.duration)!
      const facts = [['Age', '34'], ['Career GP', '1,012']] as Array<[string, string]>, club = winner === 'home' ? c.homeName : c.awayName
      g = { ...g, after: { winner, dressed: { home: of('home'), away: of('away') }, captains: { home: of('home')[1]!, away: of('away')[1]! }, ...afterGameTitle(club, 4, 2, after === 'series' ? 'Second round' : 'The Final'),
        ...(after !== 'series' ? { cup: { year: 2030, ours: after === 'lost' ? 'lost' as const : 'won' as const, captain: { id: w[1]!, kicker: 'His first Cup', facts }, mvp: { id: w[2]!, side: winner, award: 'Playoff MVP', facts: [['GP', '22'], ['Goals', '11'], ['Points', '27']] as Array<[string, string]> }, lap: [w[4]!, w[6]!, w[9]!].map((id) => ({ id, kicker: 'His first Cup', facts })) } } : {}) } }
      if (after === 'night') g = { ...g, stream: endOfGame(g.stream, { home: String(end.homeGoalieId ?? [...home][0]), away: String(end.awayGoalieId) }) }
    }
    if (params.get('banner') && g) {
      const year = Number(params.get('banner'))
      g = { ...g, homeRafters: { titles: year > 1 ? [year] : [2029, 2024], retired: [] } }
      c = { ...c, storylines: [{ id: 'banner:home', kind: 'bannerNight', side: 'home', title: 'BANNER NIGHT', detail: `${c.homeName} raise the ${year > 1 ? year : 2030} championship banner`, priority: 100 }, ...c.storylines] }
    }
    // (&number=1: a number goes up; one of the home men stands in for the retired one. &number=gone: only his banner)
    const num = params.get('number')
    if (num && g) {
      const p = Object.values(c.players).filter((q) => q.side === 'home' && q.position !== 'G')[9]!, id = `old:${p.id}`, copy = <T,>(m: Record<string, T> | undefined): Record<string, T> | undefined => (m && m[p.id] !== undefined ? { ...m, [id]: m[p.id]! } : m)
      const sizes = copy(g.playerSizes), tones = copy(g.playerSkinTones), heads = copy(g.playerHeads)
      if (heads?.[id]) heads[id] = `${heads[id]!.split('@')[0]}@36`
      g = { ...g, honoured: { id, name: p.name, number: 9 }, homeRafters: { titles: [2024], retired: [{ number: 9, player: p.name }, { number: 17, player: 'Jan Novotny' }] }, ...(sizes ? { playerSizes: sizes } : {}), ...(tones ? { playerSkinTones: tones } : {}), ...(heads ? { playerHeads: heads } : {}) }
      c = { ...c, storylines: [{ id: `jersey:${id}`, kind: 'jerseyRetirement', side: 'home', title: 'NUMBER RETIREMENT', detail: `No. 9 goes to the rafters for ${p.name}`, priority: 95 }, ...c.storylines],
        numberNight: { storylineId: `jersey:${id}`, playerId: id, name: p.name, number: 9, position: p.position, here: num !== 'gone', years: '2009 to 2028', club: [['Games', '1,012'], ['Goals', '377'], ['Points', '861']], career: [['Games', '1,214'], ['Goals', '412'], ['Points', '988']], ...(p.faceId ? { faceId: p.faceId } : {}) } }
    }
    try { localStorage.setItem('hockeyMatchRenderer', params.get('r') === '3d' ? '3d' : '2d') } catch { /* ignore */ }
    // Expose goal positions (as scrubber fractions) for the screenshot script.
    const tl = new MatchTimeline(g!.stream, (id) => g!.homePlayerIds.includes(id))
    Object.assign(window, { __bcSave: () => JSON.stringify({ game: g, ctx: c }, tag) })
    ;(window as unknown as { __bc: unknown }).__bc = {
      goals: g!.stream.filter((e) => e.type === 'goal').map((e) => playAbsT(e) / tl.duration),
      duration: tl.duration,
      whistleReplays: stoppageReplays(g!.stream).map((r) => [r.startAt, r.clip.kind, r.clip.at]),
      goalTimes: g!.stream.filter((e) => e.type === 'goal').map((e) => playAbsT(e)),
      penalties: g!.stream.filter((e) => e.type === 'penalty').map((e) => playAbsT(e)),
      draws: g!.stream.filter((e) => e.type === 'faceoff').map((e) => [playAbsT(e), e.pos.x, e.pos.y]),
    }
    return { game: g!, ctx: c }
  }, [])
  // (memory-test.mjs opens and leaves the match screen through this)
  const [open, setOpen] = useState(true)
  ;(window as unknown as { __bcOpen: (on: boolean) => void }).__bcOpen = setOpen
  return (
    <div style={{ padding: 16, background: 'var(--bg0, #0b0e14)', minHeight: '100vh' }}>
      {open && <MatchViewer game={game} broadcast={ctx} cupOnly={new URLSearchParams(location.search).get('after') === 'night'} onClose={() => { Object.assign(window, { __bcClosed: true }); setOpen(false) }}
        startAtAbsT={Number(new URLSearchParams(location.search).get('at') ?? 0)} />}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <Harness />
    </MotionConfig>
  </StrictMode>,
)
