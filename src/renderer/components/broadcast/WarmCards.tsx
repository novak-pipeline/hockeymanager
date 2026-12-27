/**
 * WARM CARDS — every TV graphic a goal, a penalty or a replay brings, drawn once at 0.4% of its strength (one step of 255: at 1% the names could be made out over the dark stands) while the match opens.
 * The first time Chromium draws a kind of shape (a leaning panel, a soft shadow, a cut-out face) it stops the picture until the graphics
 * driver's compiler has made the program for it: 23 programs for the first goal's tag and 38 for its lower third held the picture 0.1 and
 * 0.27 s (Electron 42, trace in docs/handoff/arena.md). Here they are made before anything is watched. The real components with sample
 * cues, so a graphic that changes is warmed as it is.
 */
import { useEffect, useMemo, useState } from 'react'
import type { BroadcastContext } from '@engine/story/broadcastStorylines'
import type { OverlayCue, OverlayData } from '../../../render2d/broadcast/types'
import { BroadcastOverlayLayer, ReplayWipe } from './BroadcastOverlays'
import { BenchCam } from './StoryOverlays'

/** On unless localStorage hockeyMatchWarmCards says off. (Quiet PC, longest picture at the first goal's lower third: 96 and 104 ms without, 12.6 with, as with the cards hidden.) */
export const warmCardsOn = (): boolean => { try { return localStorage.getItem('hockeyMatchWarmCards') !== 'off' } catch { return true } }
/** Each step up this long (ms): in, still, and out with the next one's coming, as in the game (a graphic that shares its layer with others is drawn with other programs). */
const STEP_MS = 450
/** The programs stay with the graphics process until the game is closed: once a start is enough. */
let warmed = false

/** The cues, step by step: the pregame's first (they may come within a second of the click), then a goal's, then the rest. */
export function warmCues(ctx: BroadcastContext): OverlayCue[][] {
  const ids = Object.keys(ctx.players), on = (side: 'home' | 'away'): string[] => ids.filter((id) => ctx.players[id]!.side === side).slice(0, 5)
  const home = on('home'), away = on('away'), man = home[0] ?? away[0]
  if (!man) return []
  const vs = away[0] ?? man, rows: Array<[string, string, string]> = [['Points', '1', '1']]
  const steps: OverlayData[][] = [
    [{ kind: 'showTitle' }],
    [{ kind: 'manPlate', playerId: man, kicker: 'Starting', facts: [['GP', '1']] }],
    [{ kind: 'headToHead', title: 'Leading scorers', awayId: vs, homeId: man, rows }],
    [{ kind: 'headToHead', title: 'Coming in', form: { away: 'WLO', home: 'WLO' }, rows }],
    [{ kind: 'storyCard', storylineId: 'warm', title: 'DEBUT', detail: 'First game', playerId: man, side: 'home' }],
    [{ kind: 'playerTag', playerId: man, role: 'goal', label: 'GOAL', stat: '1' }, { kind: 'playerTag', playerId: home[1] ?? man, role: 'assist1', label: '1ST ASSIST' }],
    [{ kind: 'lowerThird', goal: { scorerId: man, assistIds: home.slice(1, 3), strength: 'pp', elapsed: '0:00', period: 1, goalsTonight: 1, side: 'home' } }],
    [{ kind: 'penaltyCall', playerId: vs, infraction: 'Tripping', minutes: 2 }],
    [{ kind: 'faceoffLines', home, away }],
    [{ kind: 'milestone', playerId: man, title: 'GOAL', detail: '1' }],
    [{ kind: 'periodSummary', summary: { period: 1, home: { goals: 1, shots: 1 }, away: { goals: 0, shots: 1 }, goals: [{ playerId: man, side: 'home', elapsed: '0:00', strength: 'pp' }], final: false } }],
  ]
  return steps.map((d, i) => d.map((data, k) => ({ channel: 'overlay', id: `warm${i}.${k}`, clock: 'game', at: 0, holdMs: STEP_MS, priority: 1, data })))
}

export function WarmCards(props: { ctx: BroadcastContext; bounds: { w: number; h: number } }): JSX.Element | null {
  const { ctx, bounds } = props
  const [on] = useState(() => warmCardsOn() && !warmed)
  const [step, setStep] = useState(0)
  const cues = useMemo(() => (on ? warmCues(ctx) : []), [on, ctx])
  // (after the last: the bench cam and the replay's wipe)
  const last = step === cues.length, ready = on && step <= cues.length && bounds.w > 0 && Object.keys(ctx.players).length > 0
  useEffect(() => {
    if (on && cues.length > 0 && step > cues.length) warmed = true
    if (!ready) return
    // (the clock starts when it has been drawn: opening a match keeps the page busy for seconds)
    let t: ReturnType<typeof setTimeout> | undefined
    let raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => { t = setTimeout(() => setStep((s) => s + 1), STEP_MS) }) })
    return () => { cancelAnimationFrame(raf); clearTimeout(t) }
  }, [on, ready, step, cues.length])
  if (!ready) return null
  return (
    <div aria-hidden data-warm-cards={step} style={{ position: 'absolute', inset: 0, opacity: 0.004, willChange: 'opacity', pointerEvents: 'none' }}>
      <div className="bc-layer">
        <BroadcastOverlayLayer ctx={ctx} live={cues[step] ?? []} projector={null} bounds={bounds} tagFallback={() => ({ x: bounds.w / 2, y: bounds.h / 2 })} />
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
