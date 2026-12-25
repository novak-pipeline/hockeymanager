/**
 * WARM CARDS — every TV graphic a goal, a penalty or a replay brings, drawn once at a hundredth of its strength while the match opens.
 * The first time Chromium draws a kind of shape (a leaning panel, a soft shadow, a cut-out face) it stops the picture until the graphics
 * driver's compiler has made the program for it: 23 programs for the first goal's tag and 38 for its lower third held the picture 0.1 and
 * 0.27 s (Electron 42, trace in docs/handoff/arena.md). Here they are made before anything is watched. The real components with sample
 * cues, so a graphic that changes is warmed as it is.
 */
import { useEffect, useState } from 'react'
import type { BroadcastContext } from '@engine/story/broadcastStorylines'
import type { OverlayCue, OverlayData } from '../../../render2d/broadcast/types'
import { BroadcastOverlayLayer, ReplayWipe } from './BroadcastOverlays'
import { BenchCam } from './StoryOverlays'

/** Off until the quiet run has measured it: localStorage hockeyMatchWarmCards = on. */
export const warmCardsOn = (): boolean => { try { return localStorage.getItem('hockeyMatchWarmCards') === 'on' } catch { return false } }
/** Each step up this long (ms): in, still, and out with the next one's coming, as in the game (a graphic that shares its layer with others is drawn with other programs). */
const STEP_MS = 700
/** Which cues are up at each step (their places in warmCues); after the last the bench cam and the replay's wipe. */
const STEPS: readonly (readonly number[])[] = [[0, 1], [2], [3], [4], [5]]

export function warmCues(ctx: BroadcastContext): OverlayCue[] {
  const ids = Object.keys(ctx.players), on = (side: 'home' | 'away'): string[] => ids.filter((id) => ctx.players[id]!.side === side).slice(0, 5)
  const home = on('home'), away = on('away'), man = home[0] ?? away[0]
  if (!man) return []
  const data: OverlayData[] = [
    { kind: 'playerTag', playerId: man, role: 'goal', label: 'GOAL', stat: '1' },
    { kind: 'playerTag', playerId: home[1] ?? man, role: 'assist1', label: '1ST ASSIST' },
    { kind: 'lowerThird', goal: { scorerId: man, assistIds: home.slice(1, 3), strength: 'pp', elapsed: '0:00', period: 1, goalsTonight: 1, side: 'home' } },
    { kind: 'penaltyCall', playerId: away[0] ?? man, infraction: 'Tripping', minutes: 2 },
    { kind: 'milestone', playerId: man, title: 'GOAL', detail: '1' },
    { kind: 'faceoffLines', home, away },
  ]
  return data.map((d, i) => ({ channel: 'overlay', id: `warm${i}`, clock: 'game', at: 0, holdMs: STEP_MS, priority: 1, data: d }))
}

export function WarmCards(props: { ctx: BroadcastContext; bounds: { w: number; h: number } }): JSX.Element | null {
  const { ctx, bounds } = props
  const [step, setStep] = useState(() => (warmCardsOn() ? 0 : STEPS.length + 1))
  const ready = step <= STEPS.length && bounds.w > 0 && Object.keys(ctx.players).length > 0
  useEffect(() => {
    if (!ready) return
    // (the clock starts when it has been drawn: opening a match keeps the page busy for seconds)
    let t: ReturnType<typeof setTimeout> | undefined
    let raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => { t = setTimeout(() => setStep((s) => s + 1), STEP_MS) }) })
    return () => { cancelAnimationFrame(raf); clearTimeout(t) }
  }, [ready, step])
  if (!ready) return null
  const cues = warmCues(ctx), last = step === STEPS.length
  return (
    <div aria-hidden data-warm-cards style={{ position: 'absolute', inset: 0, opacity: 0.01, willChange: 'opacity', pointerEvents: 'none' }}>
      <div className="bc-layer">
        <BroadcastOverlayLayer ctx={ctx} live={(STEPS[step] ?? []).flatMap((i) => cues[i] ?? [])} projector={null} bounds={bounds} tagFallback={() => ({ x: bounds.w / 2, y: bounds.h / 2 })} />
        {last && (
          <div className="st-in">
            <BenchCam ctx={ctx} beat={{ id: 'warm', channel: 'bench', kind: 'debut', at: 0, holdS: 1, side: 'home', title: 'BENCH', text: 'First shift', playerId: Object.keys(ctx.players)[0]! }} />
          </div>
        )}
      </div>
      {last && <ReplayWipe ctx={ctx} side="home" onStart={() => undefined} onDone={() => undefined} />}
    </div>
  )
}
