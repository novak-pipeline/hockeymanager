/**
 * My Replays, renderer side: building a replay from the game being watched, and the bridge to its file
 * (src/main/replays.ts). What a replay holds: src/render2d/playback/clip.ts.
 */
import { create } from 'zustand'
import { MatchTimeline } from '@render2d'
import type { WatchedGame } from '../../worker/protocol'
import { playAbsT, streamPeriodBases, type GameStream } from '@domain'
import { cutGoal, partsLength, partsOf, periodSeconds, PART, playOn, type ClipPart, type GoalTape } from '@engine/highlights/parts'
import { thirdGoals } from '../../render2d/highlights'
import { clipRange, CLIP_VERSION, isSavedReplay, menIn, packReplay, sliceStream, unpackReplay, type ClipCamera, type ReplayMeta, type SavedReplay } from '../../render2d/playback/clip'

interface ReplayBridge {
  list(): Promise<unknown[]>
  read(id: string): Promise<string>
  write(id: string, json: string): Promise<void>
  rename(id: string, name: string): Promise<void>
  delete(id: string): Promise<void>
  export(name: string, video: Uint8Array): Promise<string | null>
}
/** Null outside the app (a browser harness has no disk). */
export function replayBridge(): ReplayBridge | null {
  return (window as unknown as { hockey?: { replays?: ReplayBridge } }).hockey?.replays ?? null
}

export interface ClipAsk {
  name: string
  from: number
  to: number
  at: number | null
  camera: ClipCamera
  /** The sweater colours the 3D view dressed them in. */
  kits: { home: number; away: number }
}

/**
 * A replay of a man's third goal keeps his night: the first two, this one from where the player began it, and the hats. Null when
 * there is no such goal in it.
 */
function hatParts(game: WatchedGame, tl: MatchTimeline, from: number, to: number): { stream: GameStream; from: number; to: number; at: number; parts: ClipPart[] } | null {
  const bases = streamPeriodBases(game.stream)
  const third = [...thirdGoals(game.stream)].find((e) => { const t = playAbsT(e, bases); return t >= from && t <= to })
  if (!third || third.type !== 'goal') return null
  const home = game.homePlayerIds.includes(third.scorer as string)
  // (an overtime game's playoff periods are 20 minutes: longer than five is one)
  const long = game.stream.some((e) => e.period > 3 && e.t > 300)
  let main: GoalTape['cut'] | null = null
  const tapes: GoalTape[] = []
  for (const e of game.stream) {
    if (e.type !== 'goal' || e.scorer !== third.scorer) continue
    const at = playAbsT(e, bases)
    const n = tapes.length + 1
    let cut: GoalTape['cut']
    if (e === third) {
      const s = sliceStream(game.stream, from, Math.max(to, at + PART.hatsUntil))
      cut = main = { stream: playOn(s.stream, at - s.shift, at - s.shift + PART.hatsUntil + 1), from: from - s.shift, to: at + PART.hatsUntil - s.shift, at: at - s.shift }
    } else cut = cutGoal(game.stream, at, n)
    tapes.push({ n, cut, period: e.period, t: e.t, periodS: periodSeconds(e.period, long), homeSide: home, scoreAfter: tl.scoreAt(at + 0.001) })
    if (e === third) break
  }
  return main ? { ...main, parts: partsOf(tapes) } : null
}

export function buildReplay(game: WatchedGame, duration: number, ask: ClipAsk, now = Date.now()): SavedReplay {
  const { from, to } = clipRange(ask.from, ask.to, duration)
  const home = new Set<string>(game.homePlayerIds)
  const tl = new MatchTimeline(game.stream, (id) => home.has(id))
  const hat = hatParts(game, tl, from, to)
  const { stream, shift } = hat ? { stream: hat.stream, shift: from - hat.from } : sliceStream(game.stream, from, to)
  const men = [...menIn(hat ? hat.parts.flatMap((p) => p.stream ?? []) : stream)]
  const pick = <T,>(m: Record<string, T> | undefined): Record<string, T> => Object.fromEntries(men.flatMap((id) => (m?.[id] !== undefined ? [[id, m[id] as T]] : [])))
  const clock = tl.displayClockAt(from)
  return {
    v: CLIP_VERSION,
    id: `r${now.toString(36)}-${Math.round(from)}`,
    name: ask.name.trim().slice(0, 80) || 'Replay',
    savedAt: now,
    home: { name: game.homeName, abbr: game.homeAbbr, kit: ask.kits.home, colors: game.homeColors, ...(game.homeIdentity ? { identity: game.homeIdentity } : {}) },
    away: { name: game.awayName, abbr: game.awayAbbr, kit: ask.kits.away, colors: game.awayColors, ...(game.awayIdentity ? { identity: game.awayIdentity } : {}) },
    clock: `${clock.period > 3 ? 'OT' : `P${clock.period}`} ${clock.text}`,
    score: tl.scoreAt(Math.max(0, from - 0.001)),
    lengthS: Math.round((hat ? partsLength(hat.parts) : to - from) * 10) / 10,
    camera: ask.camera,
    from: from - shift,
    to: to - shift,
    at: ask.at !== null && ask.at >= from && ask.at <= to ? ask.at - shift : null,
    homePlayerIds: men.filter((id) => home.has(id)),
    names: pick(game.playerNames),
    numbers: pick(game.playerNumbers),
    hands: pick(game.playerHands),
    letters: pick(game.playerLetters),
    skinTones: pick(game.playerSkinTones),
    sizes: pick(game.playerSizes),
    builds: pick(game.playerBuilds),
    heads: pick(game.playerHeads),
    looks: pick(game.playerLooks),
    marks: pick(game.playerMarks),
    ...(game.night ? { night: game.night } : {}),
    stream,
    ...(hat ? { parts: hat.parts } : {}),
  }
}

export async function saveReplay(r: SavedReplay): Promise<void> {
  const b = replayBridge()
  if (!b) throw new Error('Replays can only be saved in the app')
  await b.write(r.id, packReplay(r))
}
export async function listReplays(): Promise<ReplayMeta[]> {
  return ((await replayBridge()?.list()) ?? []) as ReplayMeta[]
}
export async function readReplay(id: string): Promise<SavedReplay | null> {
  const raw = await replayBridge()?.read(id)
  if (!raw) return null
  const r = unpackReplay(raw)
  return isSavedReplay(r) ? r : null
}

/** My Replays is one overlay for the whole app: the title screen, the palette and a watched game all open it. */
export const useMyReplays = create<{ open: boolean; show(): void; hide(): void }>((set) => ({
  open: false,
  show: () => set({ open: true }),
  hide: () => set({ open: false }),
}))
