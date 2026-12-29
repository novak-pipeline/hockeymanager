/**
 * STORY OVERLAYS — the career's story on the watched game (liveStory.ts) and
 * the live game flow (gameFlow.ts), drawn over either renderer:
 *
 *  - StoryLowerThird: the TV graphic for a story beat (reuses the broadcast
 *    package's story card so it reads as the same network).
 *  - BenchCam: a bench-camera vignette from the GM's own bench.
 *  - FlowStrip: the compact momentum bar and live shot map.
 *
 * Read-only: nothing here changes the game.
 */
import type { CSSProperties } from 'react'
import type { BroadcastContext } from '@engine/story/broadcastStorylines'
import type { LiveBeat } from '@engine/story/liveStory'
import type { BigChance, FlowShot, PlanLine } from '../../lib/gameFlow'
import { t } from '../../i18n'
import { FaceCutout, StoryCard, teamInk } from './BroadcastOverlays'
import './story.css'

/** A club's colour for lines, dots and letters on the dark panel: its bright one (a navy or black club takes its second colour). */
const ink = (c: { primary: number; secondary: number }): string => teamInk(c).edge

export function StoryLowerThird(props: { ctx: BroadcastContext; beat: LiveBeat }): JSX.Element {
  const { beat } = props
  return (
    <StoryCard ctx={props.ctx} title={beat.title} detail={beat.text} side={beat.side} {...(beat.playerId ? { playerId: beat.playerId } : {})} />
  )
}

export function BenchCam(props: { ctx: BroadcastContext; beat: LiveBeat }): JSX.Element {
  const { ctx, beat } = props
  const p = beat.playerId ? ctx.players[beat.playerId] : undefined
  const color = ink(beat.side === 'home' ? ctx.homeColors : ctx.awayColors)
  return (
    <div className="st-bench" style={{ '--st-team': color } as CSSProperties} role="status" aria-live="polite">
      <div className="tag"><i className="rec" aria-hidden /> BENCH CAM</div>
      <div className="body">
        {p && <FaceCutout player={p} color={color} className="face" />}
        <div className="txt">{beat.text}</div>
      </div>
    </div>
  )
}

/* ─────────────────────────── flow strip ─────────────────────────── */

const MAP_W = 200
const MAP_H = 85

function MiniRink(props: { shots: FlowShot[]; absT: number; homeInk: string; awayInk: string }): JSX.Element {
  const px = (x: number): number => MAP_W / 2 + x * (MAP_W / 2 - 4)
  const py = (y: number): number => MAP_H / 2 + y * (MAP_H / 2 - 4)
  return (
    <svg className="rink" viewBox={`0 0 ${MAP_W} ${MAP_H}`} aria-label="Shot map">
      <rect x={1} y={1} width={MAP_W - 2} height={MAP_H - 2} rx={20} className="boards" />
      <line x1={MAP_W / 2} x2={MAP_W / 2} y1={2} y2={MAP_H - 2} className="red" />
      <line x1={px(-0.25)} x2={px(-0.25)} y1={2} y2={MAP_H - 2} className="blue" />
      <line x1={px(0.25)} x2={px(0.25)} y1={2} y2={MAP_H - 2} className="blue" />
      <line x1={px(-0.89)} x2={px(-0.89)} y1={6} y2={MAP_H - 6} className="goal" />
      <line x1={px(0.89)} x2={px(0.89)} y1={6} y2={MAP_H - 6} className="goal" />
      {props.shots.map((s, i) => {
        const fresh = props.absT - s.absT < 150
        const c = s.side === 'home' ? props.homeInk : props.awayInk
        const cx = px(s.x)
        const cy = py(s.y)
        if (s.result === 'goal') {
          return <circle key={i} cx={cx} cy={cy} r={4.2} fill={c} stroke="#fff" strokeWidth={1.4} />
        }
        if (s.result === 'miss' || s.result === 'block') {
          return <circle key={i} cx={cx} cy={cy} r={1.9} fill="none" stroke={c} strokeWidth={1} opacity={fresh ? 0.8 : 0.3} />
        }
        return <circle key={i} cx={cx} cy={cy} r={1.6 + s.danger * 2.2} fill={c} opacity={fresh ? 0.95 : 0.4} />
      })}
    </svg>
  )
}

/** Two inks too close to tell apart on a thumbnail rink. */
function near(a: string, b: string): boolean {
  const v = (s: string, i: number): number => parseInt(s.slice(i, i + 2), 16)
  return [1, 3, 5].reduce((d, i) => d + Math.abs(v(a, i) - v(b, i)), 0) < 130
}

export function FlowStrip(props: {
  ctx: BroadcastContext
  momentum: number
  shots: FlowShot[]
  absT: number
  /** A big chance in the last few seconds (full mode flash). */
  flash: BigChance | null
  /** What a coach has just told his bench about the score (full mode only). */
  plan: PlanLine | null
}): JSX.Element {
  const { ctx } = props
  const homeInk = ink(ctx.homeColors)
  const away0 = ink(ctx.awayColors)
  const awayInk = near(homeInk, away0) ? '#dfe6f2' : away0
  const m = Math.max(-1, Math.min(1, props.momentum))
  const lean = Math.abs(m) < 0.15 ? 'EVEN' : m > 0 ? ctx.homeAbbr : ctx.awayAbbr
  return (
    <div className="st-flow" aria-label="Game flow">
      <div className="hd">
        <span className="t">MOMENTUM</span>
        <span className="lean bc-num" style={{ color: lean === 'EVEN' ? undefined : m > 0 ? homeInk : awayInk }}>{lean}</span>
      </div>
      <div className="mbar">
        <span className="ab" style={{ color: awayInk }}>{ctx.awayAbbr}</span>
        <div className="track">
          <div className="fill away" style={{ width: `${Math.max(0, -m) * 50}%`, background: awayInk }} />
          <div className="fill home" style={{ width: `${Math.max(0, m) * 50}%`, background: homeInk }} />
          <i className="mid" />
        </div>
        <span className="ab" style={{ color: homeInk }}>{ctx.homeAbbr}</span>
      </div>
      <MiniRink shots={props.shots} absT={props.absT} homeInk={homeInk} awayInk={awayInk} />
      {props.flash && <div className="foot"><span className="flash">BIG CHANCE · {props.flash.label.toUpperCase()}</span></div>}
      {!props.flash && props.plan && (
        <div className="foot"><span style={{ color: props.plan.side === 'home' ? homeInk : awayInk }}>{t(`flow.plan.${props.plan.plan}`, { club: props.plan.side === 'home' ? ctx.homeAbbr : ctx.awayAbbr })}</span></div>
      )}
    </div>
  )
}
