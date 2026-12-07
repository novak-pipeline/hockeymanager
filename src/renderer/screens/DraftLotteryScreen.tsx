/**
 * The draft lottery show. A glass drum of balls, each carrying a club's crest
 * in that club's colours, one ball per point of its share of the draw. The
 * board beside it is revealed the way the night runs: from the last pick up,
 * slot by slot, until a club is missing from where its record put it, and then
 * the ball comes out.
 *
 * The sim has already drawn the lottery (Career.getDraftLottery). Nothing here
 * decides anything: the physics picks WHICH of the winner's balls leaves the
 * drum and nothing else. Skippable at any point.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DraftLotteryView, LotteryClubView } from '../../engine/career/views'
import { CrestView } from '../components/Crest'
import { useNav } from '../components/NavContext'
import { useShellActions } from '../components/ActionsContext'
import { Notice, ScreenHeader } from '../components/ui'
import { useClient, useScreenData } from '../hooks/useSim'

const hex = (n: number): string => `#${(n >>> 0).toString(16).padStart(6, '0').slice(-6)}`
const ordinal = (n: number): string => {
  const v = n % 100
  if (v >= 11 && v <= 13) return `${n}th`
  return `${n}${n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}
/** "the worst record", "the 4th-worst record". */
const worst = (seed: number): string => (seed === 1 ? 'worst' : `${ordinal(seed)}-worst`)

/** Mix a colour toward white (t > 0) or black (t < 0). */
function shade(n: number, t: number): string {
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255
  const to = t >= 0 ? 255 : 0
  const k = Math.abs(t)
  const m = (c: number): number => Math.round(c + (to - c) * k)
  return `rgb(${m(r)},${m(g)},${m(b)})`
}

/* ─────────────────────────── the drum ─────────────────────────── */

const DRUM_R = 205
const BALL_R = 14
const STAGE_W = 500
const TUBE_H = 76
const CX = STAGE_W / 2
const CY = TUBE_H + DRUM_R + 8

interface Ball {
  x: number; y: number; vx: number; vy: number
  rot: number; vr: number
  club: number
  state: 'in' | 'rising' | 'tube' | 'gone'
  el: HTMLDivElement | null
}

/** One ball per point of a club's share of the draw. */
function ballsFor(pool: LotteryClubView[]): number[] {
  return pool.map((c) => Math.max(1, Math.round(c.odds ?? 1)))
}

/** A fixed-seed generator: where the balls start is the same every viewing. */
function rngOf(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

class Drum {
  balls: Ball[] = []
  air = 0
  /** Index of the ball being drawn, or -1. */
  drawing = -1
  onOut: (() => void) | null = null
  private rand: () => number
  private raf = 0
  private last = 0

  constructor(counts: number[], seed: number) {
    this.rand = rngOf(seed)
    const order: number[] = []
    counts.forEach((n, club) => { for (let i = 0; i < n; i++) order.push(club) })
    // Shuffle so the clubs are mixed through the pile.
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1))
      const t = order[i]!; order[i] = order[j]!; order[j] = t
    }
    for (const club of order) {
      const a = this.rand() * Math.PI * 2
      const d = Math.sqrt(this.rand()) * (DRUM_R - BALL_R - 4)
      this.balls.push({ x: Math.cos(a) * d, y: Math.abs(Math.sin(a) * d) * 0.9, vx: 0, vy: 0, rot: this.rand() * 360, vr: 0, club, state: 'in', el: null })
    }
  }

  start(): void {
    this.last = performance.now()
    const tick = (now: number): void => {
      const dt = Math.min(0.033, (now - this.last) / 1000)
      this.last = now
      for (let i = 0; i < 2; i++) this.step(dt / 2)
      this.paint()
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  stop(): void {
    cancelAnimationFrame(this.raf)
  }

  /** Pull one of this club's balls: the one already nearest the mouth. */
  draw(club: number): void {
    let best = -1
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i]!
      if (b.club !== club || b.state !== 'in') continue
      if (best < 0 || b.y < this.balls[best]!.y) best = i
    }
    this.drawing = best
    if (best >= 0) this.balls[best]!.state = 'rising'
    else this.onOut?.()
  }

  private step(dt: number): void {
    const R = DRUM_R - BALL_R
    for (const b of this.balls) {
      if (b.state === 'gone') continue
      if (b.state === 'tube') {
        b.x += (0 - b.x) * Math.min(1, dt * 14)
        b.vy = -520
        b.y += b.vy * dt
        b.rot += 300 * dt
        if (b.y < -DRUM_R - TUBE_H + BALL_R) { b.state = 'gone'; this.onOut?.() }
        continue
      }
      b.vy += 1150 * dt
      if (this.air > 0) {
        // Air from the floor of the drum, strongest in the middle, and a slow
        // swirl so the pile turns over instead of fountaining in place.
        const depth = Math.max(0, (b.y + DRUM_R * 0.1) / DRUM_R)
        const centre = 1 - Math.min(1, Math.abs(b.x) / DRUM_R)
        b.vy -= this.air * (1250 + 3000 * depth * (0.35 + centre)) * dt * (0.5 + this.rand())
        b.vx += (this.rand() - 0.5) * 2600 * this.air * dt
        b.vx += -b.y * 1.7 * this.air * dt
        b.vy += b.x * 1.7 * this.air * dt
      }
      if (b.state === 'rising') {
        // The drawn ball is carried to the mouth at the top of the drum.
        const dx = 0 - b.x, dy = -DRUM_R - b.y
        const d = Math.hypot(dx, dy) || 1
        b.vx += (dx / d) * 5200 * dt
        b.vy += (dy / d) * 5200 * dt - 1150 * dt
        b.vx *= 0.94; b.vy *= 0.94
      }
      b.vx *= 0.9985; b.vy *= 0.9985
      b.x += b.vx * dt
      b.y += b.vy * dt
      b.rot += b.vr * dt
      const d = Math.hypot(b.x, b.y)
      if (b.state === 'rising' && Math.abs(b.x) < BALL_R * 0.9 && b.y < -R + 4) { b.state = 'tube'; continue }
      if (d > R) {
        const nx = b.x / d, ny = b.y / d
        b.x = nx * R; b.y = ny * R
        const vn = b.vx * nx + b.vy * ny
        if (vn > 0) {
          b.vx -= (1 + 0.62) * vn * nx
          b.vy -= (1 + 0.62) * vn * ny
          // Rolling along the glass turns the ball.
          b.vr = (b.vx * -ny + b.vy * nx) * 3.2
        }
      }
    }
    const n = this.balls.length
    const min = BALL_R * 2
    for (let i = 0; i < n; i++) {
      const a = this.balls[i]!
      if (a.state === 'gone' || a.state === 'tube') continue
      for (let j = i + 1; j < n; j++) {
        const b = this.balls[j]!
        if (b.state === 'gone' || b.state === 'tube') continue
        const dx = b.x - a.x, dy = b.y - a.y
        const d2 = dx * dx + dy * dy
        if (d2 >= min * min || d2 === 0) continue
        const d = Math.sqrt(d2)
        const nx = dx / d, ny = dy / d
        const push = (min - d) / 2
        a.x -= nx * push; a.y -= ny * push
        b.x += nx * push; b.y += ny * push
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
        if (rel < 0) {
          const imp = -(1 + 0.78) * rel / 2
          a.vx -= imp * nx; a.vy -= imp * ny
          b.vx += imp * nx; b.vy += imp * ny
        }
      }
    }
  }

  private paint(): void {
    for (const b of this.balls) {
      if (!b.el) continue
      if (b.state === 'gone') { b.el.style.opacity = '0'; continue }
      b.el.style.transform = `translate3d(${(CX + b.x - BALL_R).toFixed(1)}px, ${(CY + b.y - BALL_R).toFixed(1)}px, 0) rotate(${b.rot.toFixed(0)}deg)`
    }
  }
}

/** A lottery ball: the club's colours as the shell, its crest on the face. */
function BallFace({ club, size, marked }: { club: LotteryClubView; size: number; marked: boolean }): JSX.Element {
  const p = club.colors.primary
  return (
    <div
      style={{
        width: size, height: size, borderRadius: '50%', position: 'relative',
        background: `radial-gradient(circle at 32% 26%, ${shade(p, 0.75)} 0%, ${shade(p, 0.25)} 22%, ${hex(p)} 58%, ${shade(p, -0.55)} 100%)`,
        boxShadow: `${marked ? '0 0 0 2px #ffd24a, ' : ''}inset 0 -${Math.max(1, size * 0.08)}px ${size * 0.2}px rgba(0,0,0,0.45), 0 ${size * 0.05}px ${size * 0.14}px rgba(0,0,0,0.5)`,
      }}
    >
      <div style={{ position: 'absolute', inset: `${size * 0.17}px`, borderRadius: '50%', background: '#f4f6fa', boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.35)', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
        <CrestView
          teamId={club.teamId} abbr={club.abbr} colors={club.colors}
          style={{ width: '86%', height: '86%', borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: Math.max(6, size * 0.2), letterSpacing: size > 40 ? 0.5 : 0, lineHeight: 1 }}
        />
      </div>
      <div style={{ position: 'absolute', left: '18%', top: '10%', width: '34%', height: '22%', borderRadius: '50%', background: 'rgba(255,255,255,0.55)', filter: `blur(${Math.max(1, size * 0.05)}px)` }} />
    </div>
  )
}

/* ─────────────────────────── the show ─────────────────────────── */

type Phase = 'idle' | 'tumble' | 'reveal' | 'draw' | 'done'

function LotteryShow({ data }: { data: DraftLotteryView }): JSX.Element {
  const actions = useShellActions()
  const nav = useNav()
  const total = data.order.length
  const winner = data.order.find((c) => c.teamId === data.winnerTeamId) ?? data.order[0]!
  const winnerPoolIdx = Math.max(0, data.pool.findIndex((c) => c.teamId === winner.teamId))
  const user = data.order.find((c) => c.isUser) ?? null
  const bySeed = useMemo(() => new Map(data.order.map((c) => [c.seed, c])), [data.order])
  const counts = useMemo(() => ballsFor(data.pool), [data.pool])
  const ballTotal = counts.reduce((n, v) => n + v, 0)

  const [phase, setPhase] = useState<Phase>('idle')
  /** Picks numbered this or higher are on the board. */
  const [shownFrom, setShownFrom] = useState(total + 1)
  const [drawn, setDrawn] = useState(false)
  const [caption, setCaption] = useState(`${data.pool.length} clubs are in the draw for the first pick. ${ballTotal} balls are in the drum.`)

  const drumRef = useRef<Drum | null>(null)
  if (!drumRef.current) drumRef.current = new Drum(counts, data.year * 7919 + total)
  const run = useRef(0)

  useEffect(() => {
    const drum = drumRef.current!
    drum.start()
    return () => { drum.stop(); run.current++ }
  }, [])

  const finish = useCallback((): void => {
    run.current++
    const drum = drumRef.current!
    drum.air = 0
    if (drum.drawing < 0) {
      // Skipped before the draw: the winner's ball still leaves the drum.
      drum.onOut = null
      drum.draw(winnerPoolIdx)
    }
    setShownFrom(2)
    setDrawn(true)
    setPhase('done')
    setCaption(resultLine(winner))
  }, [winner, winnerPoolIdx])

  const play = useCallback((): void => {
    const me = ++run.current
    const drum = drumRef.current!
    const live = (): boolean => run.current === me
    const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
    const drawBall = async (): Promise<void> => {
      setPhase('draw')
      setCaption('The ball for the first pick is coming out.')
      drum.air = 1.25
      await wait(1500)
      if (!live()) return
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, 5000)
        drum.onOut = () => { clearTimeout(t); resolve() }
        drum.draw(winnerPoolIdx)
      })
      if (!live()) return
      drum.air = 0.25
      setDrawn(true)
      setCaption(resultLine(winner))
      await wait(2600)
    }
    void (async () => {
      setShownFrom(total + 1)
      setDrawn(false)
      setPhase('tumble')
      setCaption('The air is on.')
      drum.air = 1
      await wait(2400)
      if (!live()) return
      setPhase('reveal')
      let ballOut = false
      for (let pick = total; pick >= 2; pick--) {
        if (!live()) return
        const club = data.order[pick - 1]!
        setShownFrom(pick)
        const inDraw = pick <= data.pool.length + 1
        if (club.seed === pick) {
          setCaption(`Pick ${pick}: ${club.name}. Where their record put them.`)
        } else if (!ballOut) {
          // A club is one lower than its record: somebody below this line won.
          setCaption(`Pick ${pick}: ${club.name}, down a spot. The club with the ${worst(pick)} record has jumped them.`)
          await wait(2600)
          if (!live()) return
          await drawBall()
          if (!live()) return
          ballOut = true
          setPhase('reveal')
          continue
        } else {
          setCaption(`Pick ${pick}: ${club.name}, down a spot.`)
        }
        await wait(ballOut ? 420 : inDraw ? 1150 : 300)
      }
      if (!live()) return
      if (!ballOut) await drawBall()
      if (!live()) return
      drum.air = 0
      setPhase('done')
    })()
  }, [data.order, data.pool.length, total, winner, winnerPoolIdx])

  const skipKey = useRef(finish)
  skipKey.current = finish
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') skipKey.current() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const running = phase !== 'idle' && phase !== 'done'
  const userLine = user
    ? user.teamId === winner.teamId && drawn
      ? `You pick first.`
      : shownFrom <= user.pick && user.pick > 1
        ? `You pick ${ordinal(user.pick)}${user.pick !== user.seed ? `, a spot lower than your record` : ''}.`
        : `Your record: ${worst(user.seed)}${user.odds !== undefined ? `, ${user.odds}% of the draw` : ', outside the draw'}.`
    : 'Your club made the playoffs and is not in the lottery.'

  return (
    <div className="lottery-stage" data-testid="lottery-show" data-phase={phase}>
      <style>{LOTTERY_CSS}</style>

      <div className="lottery-head">
        <div>
          <div className="lottery-kicker">Early May · the league office</div>
          <div className="lottery-title">{data.year} Draft Lottery</div>
        </div>
        <div className="lottery-user" data-testid="lottery-user">
          {user && <BallFace club={user} size={34} marked />}
          <span>{userLine}</span>
        </div>
        <div className="row" style={{ gap: 8 }}>
          {phase === 'idle' && <button className="btn btn-hero btn-lg" onClick={play}>Start the draw</button>}
          {running && <button className="btn" onClick={finish} title="Esc">Skip to the result</button>}
          {phase === 'idle' && <button className="btn btn-ghost" onClick={finish}>Just show the result</button>}
          {phase === 'done' && <button className="btn btn-ghost" onClick={play}>Watch it again</button>}
          {phase === 'done' && <button className="btn btn-hero btn-lg" disabled={actions.busy} onClick={actions.continueGame}>Continue</button>}
        </div>
      </div>

      <div className="lottery-grid">
        {/* ── the machine ── */}
        <div className="lottery-machine" style={{ width: STAGE_W, height: CY + DRUM_R + 150 }}>
          <div className="lottery-tube" style={{ left: CX - BALL_R - 7, top: 0, width: BALL_R * 2 + 14, height: TUBE_H + 22 }} />
          <div className={`lottery-drum${phase === 'tumble' || phase === 'draw' || phase === 'reveal' ? ' on' : ''}`} style={{ left: CX - DRUM_R - 8, top: CY - DRUM_R - 8, width: DRUM_R * 2 + 16, height: DRUM_R * 2 + 16 }} />
          {drumRef.current.balls.map((b, i) => (
            <div key={i} ref={(el) => { b.el = el }} className="lottery-ball" style={{ width: BALL_R * 2, height: BALL_R * 2 }}>
              <BallFace club={data.pool[b.club]!} size={BALL_R * 2} marked={!!data.pool[b.club]!.isUser} />
            </div>
          ))}
          <div className="lottery-glass" style={{ left: CX - DRUM_R - 8, top: CY - DRUM_R - 8, width: DRUM_R * 2 + 16, height: DRUM_R * 2 + 16 }} />
          <div className="lottery-base" style={{ left: CX - 150, top: CY + DRUM_R - 6, width: 300 }}>
            <div className="lottery-plate">FIRST OVERALL</div>
            <div className="lottery-tray">
              {drawn ? (
                <div className="lottery-won" key={`${winner.teamId}-${run.current}`} data-testid="lottery-winner">
                  <BallFace club={winner} size={104} marked={winner.isUser} />
                </div>
              ) : (
                <div className="lottery-tray-empty">?</div>
              )}
            </div>
            <div className="lottery-won-name" style={{ visibility: drawn ? 'visible' : 'hidden' }}>{winner.name}</div>
          </div>
        </div>

        {/* ── the board ── */}
        <div className="lottery-board">
          <div className="lottery-col-head">
            <span>The order</span>
            <span className="muted">revealed from pick {total} up</span>
          </div>
          <div className="lottery-rows">
            {data.order.map((club, i) => {
              const pick = i + 1
              const shown = pick === 1 ? drawn : pick >= shownFrom
              const expected = bySeed.get(pick)
              const note = pick === 1
                ? club.seed === 1 ? 'kept the first pick' : `up from ${ordinal(club.seed)}`
                : club.seed === pick ? '' : 'down one'
              return (
                <div key={pick} className={`lottery-row${shown ? ' shown' : ''}${shown && club.isUser ? ' user' : ''}${pick === 1 && shown ? ' first' : ''}${pick <= data.pool.length ? ' pool' : ''}`} data-pick={pick}>
                  <span className="lottery-pick">{pick}</span>
                  {shown ? (
                    <>
                      <CrestView teamId={club.teamId} abbr={club.abbr} colors={club.colors} className="lottery-crest" />
                      <span className="lottery-name">{club.name}</span>
                      {club.isUser && <span className="lottery-you">YOU</span>}
                      <span className={`lottery-note${note === 'down one' ? ' down' : note ? ' up' : ''}`}>{note}</span>
                    </>
                  ) : (
                    <>
                      <span className="lottery-crest lottery-hidden">?</span>
                      <span className="lottery-name muted">{pick === shownFrom - 1 && running ? 'next' : ''}</span>
                      <span className="lottery-note">by record: {expected?.abbr ?? ''}</span>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* ── the odds ── */}
        <div className="lottery-odds">
          <div className="lottery-col-head"><span>The draw</span><span className="muted">{ballTotal} balls</span></div>
          <div className="lottery-odds-rows">
            {data.pool.map((club, i) => {
              const placed = club.pick === 1 ? drawn : club.pick >= shownFrom
              const status = !placed ? 'in the drum' : club.pick === 1 ? 'FIRST OVERALL' : `picks ${ordinal(club.pick)}`
              return (
                <div key={club.teamId} className={`lottery-odd${club.isUser ? ' user' : ''}${placed && club.pick === 1 ? ' first' : ''}${placed && club.pick !== 1 ? ' out' : ''}`}>
                  <BallFace club={club} size={30} marked={club.isUser} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="lottery-odd-name">{club.name}{club.isUser && <span className="lottery-you">YOU</span>}</div>
                    <div className="lottery-odd-sub">{worst(club.seed)} record · {counts[i]} ball{counts[i] === 1 ? '' : 's'}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="lottery-odd-pct">{club.odds}%</div>
                    <div className="lottery-odd-status">{status}</div>
                  </div>
                </div>
              )
            })}
          </div>
          <div className="lottery-rule">
            One ball is drawn, for the first pick. Only these {data.pool.length} clubs can win it; every other club keeps the order of its record, a spot lower if it finished below the winner.
          </div>
          {data.topProspect && (
            <button type="button" className="lottery-prize" onClick={() => nav.navigate('player', { playerId: data.topProspect!.playerId })}>
              <span className="lottery-prize-label">Top of the public lists</span>
              <span className="lottery-prize-name">{data.topProspect.name}</span>
              <span className="lottery-prize-sub">{data.topProspect.position}{data.topProspect.club ? ` · ${data.topProspect.club}` : ''}</span>
            </button>
          )}
        </div>
      </div>

      <div className="lottery-caption" aria-live="polite" data-testid="lottery-caption">{caption}</div>
    </div>
  )
}

function resultLine(winner: LotteryClubView): string {
  return winner.seed === 1
    ? `${winner.name} keep the first pick. The worst record in the league held.`
    : `${winner.name} win the lottery, up from the ${worst(winner.seed)} record to first overall.`
}

const LOTTERY_CSS = `
.lottery-stage { position: relative; border-radius: 14px; padding: 18px 22px 16px; color: #eef2f8; overflow: hidden;
  background: radial-gradient(1100px 620px at 22% 46%, rgba(64,110,190,0.30), transparent 62%), radial-gradient(700px 420px at 86% 8%, rgba(255,210,74,0.10), transparent 60%), linear-gradient(180deg, #0b1322 0%, #070b14 100%);
  border: 1px solid rgba(255,255,255,0.08); box-shadow: inset 0 1px 0 rgba(255,255,255,0.06); }
.lottery-head { display: flex; align-items: center; justify-content: space-between; gap: 18px; margin-bottom: 10px; }
.lottery-kicker { font-size: 11.5px; letter-spacing: 2.4px; text-transform: uppercase; color: #ffd24a; font-weight: 700; }
.lottery-title { font-size: 34px; font-weight: 900; letter-spacing: -0.5px; line-height: 1.05; }
.lottery-user { display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 600; padding: 7px 14px 7px 9px; border-radius: 999px; background: rgba(255,210,74,0.10); border: 1px solid rgba(255,210,74,0.45); }
.lottery-grid { display: grid; grid-template-columns: ${STAGE_W}px minmax(340px, 1fr) minmax(300px, 360px); gap: 22px; align-items: start; }
.lottery-machine { position: relative; }
.lottery-tube { position: absolute; border-radius: 14px 14px 0 0; border: 2px solid rgba(255,255,255,0.28); border-bottom: none; background: linear-gradient(90deg, rgba(255,255,255,0.16), rgba(255,255,255,0.03) 45%, rgba(255,255,255,0.12)); }
.lottery-drum { position: absolute; border-radius: 50%; background: radial-gradient(circle at 50% 62%, rgba(20,34,60,0.55), rgba(8,13,24,0.85) 70%); box-shadow: 0 30px 60px rgba(0,0,0,0.55), inset 0 0 60px rgba(0,0,0,0.6); transition: box-shadow .6s; }
.lottery-drum.on { box-shadow: 0 30px 60px rgba(0,0,0,0.55), inset 0 0 60px rgba(0,0,0,0.6), 0 0 70px rgba(90,150,255,0.28); }
.lottery-glass { position: absolute; border-radius: 50%; pointer-events: none; border: 4px solid rgba(215,228,250,0.42);
  background: radial-gradient(circle at 30% 22%, rgba(255,255,255,0.30) 0%, rgba(255,255,255,0.07) 22%, transparent 46%), radial-gradient(circle at 72% 82%, rgba(140,180,255,0.16), transparent 42%);
  box-shadow: inset 0 0 0 2px rgba(255,255,255,0.06), inset 0 -26px 50px rgba(0,0,0,0.35); }
.lottery-ball { position: absolute; left: 0; top: 0; will-change: transform; }
.lottery-base { position: absolute; display: flex; flex-direction: column; align-items: center; }
.lottery-plate { width: 100%; text-align: center; font-size: 11.5px; letter-spacing: 3px; font-weight: 800; color: #0b1322; padding: 5px 0; border-radius: 6px 6px 0 0; background: linear-gradient(180deg, #ffe07a, #e0a92a); box-shadow: 0 2px 0 rgba(0,0,0,0.35); }
.lottery-tray { width: 100%; height: 118px; display: grid; place-items: center; background: linear-gradient(180deg, #1a2740, #0d1526); border: 1px solid rgba(255,255,255,0.14); border-top: none; border-radius: 0 0 16px 16px; box-shadow: inset 0 10px 24px rgba(0,0,0,0.6); }
.lottery-tray-empty { width: 96px; height: 96px; border-radius: 50%; display: grid; place-items: center; font-size: 40px; font-weight: 900; color: rgba(255,255,255,0.16); border: 2px dashed rgba(255,255,255,0.16); }
.lottery-won { animation: lottery-drop .9s cubic-bezier(.2,1.5,.45,1) both; filter: drop-shadow(0 0 22px rgba(255,210,74,0.55)); }
@keyframes lottery-drop { 0% { transform: translateY(-190px) scale(.28) rotate(-200deg); opacity: 0 } 55% { opacity: 1 } 100% { transform: none; opacity: 1 } }
.lottery-won-name { margin-top: 8px; font-size: 20px; font-weight: 900; text-align: center; white-space: nowrap; }
.lottery-col-head { display: flex; justify-content: space-between; align-items: baseline; font-size: 12px; letter-spacing: 1.6px; text-transform: uppercase; font-weight: 800; margin-bottom: 6px; }
.lottery-col-head .muted { letter-spacing: 0; text-transform: none; font-weight: 500; font-size: 12.5px; color: rgba(238,242,248,0.55); }
.lottery-rows { display: flex; flex-direction: column; gap: 3px; }
.lottery-row { display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 10px; border-radius: 7px; font-size: 14.5px; background: rgba(255,255,255,0.035); border: 1px solid rgba(255,255,255,0.06); }
.lottery-row.pool { background: rgba(255,255,255,0.06); }
.lottery-row.shown { animation: lottery-flip .45s ease both; background: rgba(255,255,255,0.10); border-color: rgba(255,255,255,0.16); }
.lottery-row.user { border-color: #ffd24a; box-shadow: 0 0 0 1px #ffd24a inset; background: rgba(255,210,74,0.14); }
.lottery-row.first { height: 46px; font-size: 17px; background: linear-gradient(90deg, rgba(255,210,74,0.32), rgba(255,210,74,0.08)); border-color: #ffd24a; }
@keyframes lottery-flip { 0% { transform: rotateX(88deg); opacity: 0 } 100% { transform: none; opacity: 1 } }
.lottery-pick { width: 26px; text-align: right; font-weight: 900; font-variant-numeric: tabular-nums; color: rgba(238,242,248,0.7); }
.lottery-row.first .lottery-pick { color: #ffd24a; font-size: 20px; }
.lottery-crest { width: 26px; height: 26px; border-radius: 6px; display: grid; place-items: center; font-size: 8.5px; font-weight: 800; flex: none; }
.lottery-hidden { background: rgba(255,255,255,0.07); color: rgba(255,255,255,0.35); font-size: 14px; border: 1px dashed rgba(255,255,255,0.2); }
.lottery-name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 650; }
.lottery-you { font-size: 10px; font-weight: 900; letter-spacing: 1px; color: #0b1322; background: #ffd24a; padding: 1px 6px; border-radius: 4px; margin-left: 6px; }
.lottery-note { font-size: 12.5px; color: rgba(238,242,248,0.5); white-space: nowrap; }
.lottery-note.down { color: #ff9d6b; font-weight: 700; }
.lottery-note.up { color: #ffd24a; font-weight: 800; }
.lottery-odds-rows { display: flex; flex-direction: column; gap: 4px; }
.lottery-odd { display: flex; align-items: center; gap: 10px; padding: 6px 10px; border-radius: 8px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.07); transition: opacity .5s, background .5s; }
.lottery-odd.user { border-color: #ffd24a; }
.lottery-odd.out { opacity: 0.45; }
.lottery-odd.first { background: linear-gradient(90deg, rgba(255,210,74,0.30), rgba(255,210,74,0.06)); border-color: #ffd24a; }
.lottery-odd-name { font-size: 14px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lottery-odd-sub { font-size: 12px; color: rgba(238,242,248,0.55); }
.lottery-odd-pct { font-size: 17px; font-weight: 900; font-variant-numeric: tabular-nums; }
.lottery-odd-status { font-size: 11px; letter-spacing: 0.4px; color: rgba(238,242,248,0.6); white-space: nowrap; }
.lottery-odd.first .lottery-odd-status { color: #ffd24a; font-weight: 800; }
.lottery-rule { font-size: 12.5px; line-height: 1.5; color: rgba(238,242,248,0.6); margin-top: 10px; }
.lottery-prize { margin-top: 10px; width: 100%; text-align: left; cursor: pointer; display: flex; flex-direction: column; gap: 1px; padding: 9px 12px; border-radius: 9px; color: inherit; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.12); }
.lottery-prize:hover { background: rgba(255,255,255,0.09); }
.lottery-prize-label { font-size: 11px; letter-spacing: 1.4px; text-transform: uppercase; color: #ffd24a; font-weight: 700; }
.lottery-prize-name { font-size: 17px; font-weight: 800; }
.lottery-prize-sub { font-size: 12.5px; color: rgba(238,242,248,0.6); }
.lottery-caption { margin-top: 12px; min-height: 30px; font-size: 18px; font-weight: 650; text-align: center; }
`

export function DraftLotteryScreen(): JSX.Element {
  const client = useClient()
  const { data, loading, error } = useScreenData<DraftLotteryView>(
    () => client.getDraftLottery(),
    (r) => (r.type === 'draftLottery' ? r.lottery : null)
  )
  if (!data || data.order.length === 0 || data.pool.length === 0) {
    return (
      <section className="stack">
        <ScreenHeader title="Draft Lottery" />
        <Notice kind={error ? 'warn' : 'info'}>
          {error ?? (loading ? 'Loading…' : 'The lottery has not been drawn. It is held in early May, once the playoffs are over.')}
        </Notice>
      </section>
    )
  }
  return <LotteryShow key={`${data.year}-${data.winnerTeamId}`} data={data} />
}
