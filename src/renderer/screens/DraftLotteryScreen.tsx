/**
 * The draft lottery show. A glass drum of balls, each carrying a club's crest
 * in that club's colours, two balls per point of its share of the draw. Only
 * the clubs in the lottery (the ones that missed the playoffs) have balls, a
 * row on the board or a line in the odds table. The board is revealed the way
 * the night runs: from the last lottery pick up, slot by slot, and when the
 * slot belongs to a club that won a draw its ball comes out first.
 *
 * The sim has already drawn the lottery (Career.getDraftLottery). Nothing here
 * decides anything: the physics picks WHICH of the winner's balls leaves the
 * drum and nothing else. Skippable at any point.
 */
import { momentSound, openMomentSounds } from '../lib/momentSounds'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { DraftLotteryView, LotteryClubView } from '../../engine/career/views'
import { bumpRefresh } from '../components/store'
import { CrestView } from '../components/Crest'
import { useNav } from '../components/NavContext'
import { useShellActions } from '../components/ActionsContext'
import { Notice, ScreenHeader } from '../components/ui'
import { useClient, useScreenData } from '../hooks/useSim'
import { t } from '../i18n'

const hex = (n: number): string => `#${(n >>> 0).toString(16).padStart(6, '0').slice(-6)}`
const ordinal = (n: number): string => {
  const v = n % 100
  if (v >= 11 && v <= 13) return `${n}th`
  return `${n}${n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}
/** "the worst record", "the 4th-worst record". */
const worst = (seed: number): string => (seed === 1 ? 'worst' : `${ordinal(seed)}-worst`)
/** The same with its noun: "4th-worst record", or "4th-best odds" when the league gave a new club its place. */
const claim = (seed: number, seeded?: boolean): string => (seeded ? (seed === 1 ? 'best odds' : `${ordinal(seed)}-best odds`) : `${worst(seed)} record`)

/** The club that makes this pick: the one that owns it, not the one whose record earned it. */
type Picker = Pick<LotteryClubView, 'teamId' | 'name' | 'abbr' | 'colors' | 'isUser'>
const picker = (c: LotteryClubView): Picker => c.owner ?? c
/** The pick is the GM's, by his own record or by a trade. */
const isMine = (c: LotteryClubView): boolean => picker(c).isUser
/** "Chicago's ..." */
const poss = (n: string): string => (/s$/i.test(n) ? `${n}'` : `${n}'s`)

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
const BALL_R = 10
const STAGE_W = 500
const TUBE_H = 76
const CX = STAGE_W / 2
const CY = TUBE_H + DRUM_R + 8
/** The machine's full height: tube, drum and the two draw trays under it. */
const MACHINE_H = CY + DRUM_R + 150
/** The board and odds columns' floors when the machine is scaled to fit. */
const BOARD_MIN = 300
const ODDS_W = 370
const ODDS_COMPACT_W = 330

interface Ball {
  x: number; y: number; vx: number; vy: number
  rot: number; vr: number
  club: number
  state: 'in' | 'rising' | 'tube' | 'gone'
  el: HTMLDivElement | null
}

/** Two balls per point of a club's share of the draw, so the drum holds the
 *  clubs in proportion to their odds (0.5% is one ball). */
function ballsFor(pool: LotteryClubView[]): number[] {
  return pool.map((c) => Math.max(1, Math.round((c.odds ?? 0.5) * 2)))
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

  /** Take one of this club's balls out with no ceremony (the show was skipped). */
  remove(club: number): void {
    const b = this.balls.find((x) => x.club === club && x.state === 'in') ?? this.balls.find((x) => x.club === club && x.state !== 'gone')
    if (b) b.state = 'gone'
  }

  /** Every drawn ball goes back in the drum (watching the show again). */
  reset(): void {
    this.drawing = -1
    for (const b of this.balls) {
      if (b.state === 'in') continue
      b.state = 'in'
      b.x = 0; b.y = 0; b.vx = 0; b.vy = 0
      if (b.el) b.el.style.opacity = ''
    }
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
function BallFace({ club, size, marked, plain = false }: { club: LotteryClubView; size: number; marked: boolean; plain?: boolean }): JSX.Element {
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
          teamId={club.teamId} abbr={plain ? '' : club.abbr} colors={club.colors}
          style={{ width: '86%', height: '86%', borderRadius: '50%', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: Math.max(6, size * 0.2), letterSpacing: size > 40 ? 0.5 : 0, lineHeight: 1 }}
        />
      </div>
      <div style={{ position: 'absolute', left: '18%', top: '10%', width: '34%', height: '22%', borderRadius: '50%', background: 'rgba(255,255,255,0.55)', filter: `blur(${Math.max(1, size * 0.05)}px)` }} />
    </div>
  )
}

/* ─────────────────────────── the show ─────────────────────────── */

type Phase = 'idle' | 'tumble' | 'reveal' | 'draw' | 'done'

const pct = (n: number | undefined): string => (n === undefined ? '' : n === 0 ? '0%' : `${n}%`)

/** How a club's pick compares with where its record had it. */
function moveNote(club: LotteryClubView, wonDraw: boolean): { text: string; kind: '' | 'up' | 'down' } {
  if (club.pick < club.seed) return { text: `up from ${ordinal(club.seed)}`, kind: 'up' }
  if (club.pick > club.seed) return { text: club.pick - club.seed === 1 ? 'down one' : `down ${club.pick - club.seed}`, kind: 'down' }
  return wonDraw ? { text: club.pick === 1 ? 'kept the first pick' : 'won a draw, holds', kind: 'up' } : { text: '', kind: '' }
}

function LotteryShow({ data }: { data: DraftLotteryView }): JSX.Element {
  const actions = useShellActions()
  const nav = useNav()
  const total = data.order.length
  const draws = useMemo(() => (data.draws ?? []).filter((d) => data.pool.some((c) => c.teamId === d.teamId)), [data.draws, data.pool])
  const drawOf = useMemo(() => new Map(draws.map((d, i) => [d.teamId, i])), [draws])
  const poolIdx = useMemo(() => new Map(data.pool.map((c, i) => [c.teamId, i])), [data.pool])
  const user = data.order.find((c) => c.isUser) ?? null
  const mine = useMemo(() => data.order.filter(isMine).sort((a, b) => a.seed - b.seed), [data.order])
  const bySeed = useMemo(() => new Map(data.order.map((c) => [c.seed, c])), [data.order])
  const counts = useMemo(() => ballsFor(data.pool), [data.pool])
  const ballTotal = counts.reduce((n, v) => n + v, 0)
  const twoDraws = draws.length > 1
  const canWinFirst = data.pool.filter((c) => (c.oddsFirst ?? c.odds ?? 0) > 0).length

  const [phase, setPhase] = useState<Phase>('idle')
  /** Picks numbered this or higher are on the board. */
  const [shownFrom, setShownFrom] = useState(total + 1)
  /** Which draws' balls are out of the drum (by draw index). */
  const [out, setOut] = useState<boolean[]>(() => draws.map(() => false))
  const [caption, setCaption] = useState(`${data.pool.length} clubs missed the playoffs. All ${data.pool.length} are in the drum, ${ballTotal} balls between them.`)

  // The result is out once the board is full: the engine sends the mail and sets
  // the order then, never before (Max: "i got a message about who won the lottery
  // before i even started the event").
  const client = useClient()
  const revealed = useRef(!data.unseen)
  useEffect(() => {
    if (phase !== 'done' || revealed.current) return
    revealed.current = true
    void client.revealLottery().then((r) => { if (r.type !== 'error') bumpRefresh() })
  }, [phase, client])

  const drumRef = useRef<Drum | null>(null)
  if (!drumRef.current) drumRef.current = new Drum(counts, data.year * 7919 + total)
  const run = useRef(0)
  const outRef = useRef<boolean[]>(draws.map(() => false))

  // Fit the machine to the window: as wide as the board and odds columns allow,
  // as tall as the shell pane below the grid (minus the caption) allows.
  const stageRef = useRef<HTMLDivElement | null>(null)
  const [scale, setScale] = useState(1)
  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el) return
    const fit = (): void => {
      const grid = el.querySelector('.lottery-grid')
      if (!grid) return
      const shell = el.closest('.shell-main')
      const bottom = shell ? shell.getBoundingClientRect().bottom - 18 : window.innerHeight - 18
      const top = grid.getBoundingClientRect().top
      const tall = (bottom - top - 16 - 44) / MACHINE_H
      const fitWith = (odds: number, gaps: number): number =>
        Math.round(Math.max(0.5, Math.min(1, tall, (grid.clientWidth - BOARD_MIN - odds - gaps) / STAGE_W)) * 100) / 100
      // A small window gets the compact board: no balls column in the odds,
      // tighter gaps, so the names keep their room beside a smaller drum.
      const full = fitWith(ODDS_W, 44)
      // (capped so the order column keeps whole club names beside it)
      const next = full >= 0.85 ? full : Math.min(0.66, fitWith(ODDS_COMPACT_W, 32))
      setScale((prev) => (prev === next ? prev : next))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    window.addEventListener('resize', fit)
    return () => { ro.disconnect(); window.removeEventListener('resize', fit) }
  }, [])

  useEffect(() => {
    const drum = drumRef.current!
    drum.start()
    return () => { drum.stop(); run.current++ }
  }, [])

  const markOut = useCallback((i: number): void => {
    outRef.current = outRef.current.map((v, k) => v || k === i)
    setOut(outRef.current)
  }, [])

  const finish = useCallback((): void => {
    run.current++
    const drum = drumRef.current!
    drum.air = 0
    drum.onOut = null
    // Skipped: every winning ball that is still in the drum leaves it.
    draws.forEach((d, i) => {
      if (!outRef.current[i]) drum.remove(poolIdx.get(d.teamId) ?? -1)
    })
    outRef.current = draws.map(() => true)
    setOut(outRef.current)
    setShownFrom(1)
    setPhase('done')
    setCaption(resultLine(data))
  }, [data, draws, poolIdx])

  const play = useCallback((): void => {
    openMomentSounds(['drum_air', 'ball_pop', 'reveal', 'crowd_cheer', 'crowd_groan', 'card_flip'])
    const me = ++run.current
    const drum = drumRef.current!
    const live = (): boolean => run.current === me
    const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
    const drawBall = async (club: LotteryClubView, drawIdx: number): Promise<void> => {
      setPhase('draw')
      setCaption(`A ball is coming out: the ${drawIdx === 0 ? 'first' : 'second'} draw.`)
      drum.air = 1.25
      momentSound('drum_air', 1)
      await wait(1500)
      if (!live()) return
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, 5000)
        drum.onOut = () => { clearTimeout(t); resolve() }
        drum.draw(poolIdx.get(club.teamId) ?? -1)
      })
      if (!live()) return
      drum.onOut = null
      drum.air = 0.6
      momentSound('ball_pop', 1)
      markOut(drawIdx)
    }
    void (async () => {
      if (outRef.current.some(Boolean)) {
        // Watching again: the balls go back in the drum.
        drumRef.current!.reset()
      }
      outRef.current = draws.map(() => false)
      setOut(outRef.current)
      setShownFrom(total + 1)
      setPhase('tumble')
      setCaption('The air is on.')
      drum.air = 1
      momentSound('drum_air', 0.8, false, 1200)
      await wait(2400)
      if (!live()) return
      setPhase('reveal')
      for (let pick = total; pick >= 1; pick--) {
        if (!live()) return
        const club = data.order[pick - 1]!
        const di = drawOf.get(club.teamId)
        if (di !== undefined) {
          if (pick <= 2) { setCaption(pick === 1 ? 'One pick left on the board: first overall.' : 'Two picks left.'); await wait(1400); if (!live()) return }
          await drawBall(club, di)
          if (!live()) return
          setPhase('reveal')
        }
        setShownFrom(pick)
        if (pick === 1) {
          momentSound('reveal', 1)
          if (isMine(club)) momentSound('crowd_cheer', 0.8, true)
        } else momentSound('card_flip', di !== undefined ? 1 : 0.55)
        const where = pick === 1 ? 'First overall' : `Pick ${pick}`
        if (di !== undefined) {
          const drawName = di === 0 ? 'first' : 'second'
          setCaption(club.owner
            ? `${where}: ${poss(club.name)} ball won the ${drawName} draw, and the pick belongs to ${club.owner.isUser ? 'you' : club.owner.name}.`
            : club.pick < club.seed
            ? `${where}: ${club.name} won the ${drawName} draw, up from ${ordinal(club.seed)}${club.seed - club.pick === (data.maxJump ?? 99) && club.pick > 1 ? `, the ${data.maxJump} places a winner is allowed` : ''}.`
            : club.pick === club.seed
              ? `${where}: ${club.name} won the ${drawName} draw and hold the pick ${data.seeded ? 'they started with' : 'their record gave them'}.`
              : `${where}: ${club.name} won the ${drawName} draw. They had the ${data.seeded ? 'best odds' : 'worst record'} and pick ${ordinal(club.pick)}.`)
          await wait(2600)
        } else if (club.seed === pick) {
          setCaption(club.owner
            ? `${where}: ${club.owner.isUser ? 'yours' : club.owner.name}, from ${club.name}. Where ${data.seeded ? 'it started' : 'their record put it'}.`
            : `${where}: ${club.name}. Where ${data.seeded ? 'they started' : 'their record put them'}.`)
          await wait(pick <= 3 ? 1500 : pick <= 8 ? 900 : 480)
        } else {
          setCaption(`${where}: ${club.owner ? `${club.owner.isUser ? 'yours' : club.owner.name}, from ` : ''}${club.name}, ${club.pick - club.seed === 1 ? 'down a spot' : `down ${club.pick - club.seed} spots`}. A club below them won a draw.`)
          await wait(pick <= 3 ? 1900 : 1300)
        }
      }
      if (!live()) return
      drum.air = 0
      setPhase('done')
      setCaption(resultLine(data))
    })()
  }, [data, draws, drawOf, poolIdx, total, markOut])

  const skipKey = useRef(finish)
  skipKey.current = finish
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') skipKey.current() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const running = phase !== 'idle' && phase !== 'done'
  const o = data.userOutside
  const pickLine = (c: LotteryClubView): string => {
    const from = c.owner ? `, from ${c.name}` : ''
    if (shownFrom <= c.pick) {
      if (c.pick === 1) return `You pick first${from}.`
      if (c.owner) return `You pick ${ordinal(c.pick)}${from}.`
      return `You pick ${ordinal(c.pick)}${c.pick > c.seed ? `, ${c.pick - c.seed === 1 ? 'a spot' : `${c.pick - c.seed} spots`} lower than ${data.seeded ? 'you started' : 'your record'}` : c.pick < c.seed ? `, up from ${ordinal(c.seed)}` : ''}.`
    }
    const odds = `${pct(c.oddsFirst ?? c.odds)} to pick first${c.oddsSecond !== undefined ? `, ${pct(c.oddsSecond)} to pick second` : ''}`
    if (data.seeded) return `${c.owner ? `You own ${poss(c.name)} pick` : `You start ${ordinal(c.seed)} in the draw`}: ${odds}.`
    return c.owner ? `You own ${poss(c.name)} pick (${worst(c.seed)} record): ${odds}.` : `Your record: ${worst(c.seed)}. ${odds}.`
  }
  // The best pick he holds in the draw speaks for him; any others are marked on the board.
  const shownMine = mine.filter((c) => c.pick >= shownFrom)
  const lead = (shownMine.length === mine.length ? [...mine].sort((a, b) => a.pick - b.pick)[0] : mine.find((c) => c.pick < shownFrom)) ?? null
  const more = mine.length > 1 ? ` You hold ${mine.length} picks in this lottery.` : ''
  const userLine = lead
    ? `${pickLine(lead)}${more}`
    : user
      ? `Your first-round pick belongs to ${user.owner?.name ?? 'another club'}. You have nothing in the drum.`
      : o
        ? o.ownsPick
          ? `You made the playoffs, so you are not in the lottery. You pick ${ordinal(o.slot)} in the first round.`
          : `You made the playoffs, so you are not in the lottery. Your first-round pick, ${ordinal(o.slot)} overall, was traded away.`
        : 'Your club is not in the lottery.'
  const first = data.order[0]
  const won = phase === 'done' && !!first && isMine(first)

  return (
    <div className={`lottery-stage${scale < 0.85 ? ' compact' : ''}`} data-testid="lottery-show" data-phase={phase} ref={stageRef}>
      <style>{LOTTERY_CSS}</style>

      <div className="lottery-head">
        <div>
          <div className="lottery-kicker">The league office</div>
          <div className="lottery-title">{data.year} Draft Lottery</div>
        </div>
        <div className="lottery-user" data-testid="lottery-user">
          {(lead ?? user) && <BallFace club={(lead ?? user)!} size={34} marked />}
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
        {/* Scaled as one piece to fit the window (QA 1366x768: the fixed 500x644
            machine pushed the odds off the right edge and the trays below the
            fold). zoom scales its layout box too, so the columns reflow; the
            physics keeps running in the machine's own pixels. */}
        <div className="lottery-machine" style={{ width: STAGE_W, height: MACHINE_H, zoom: scale }}>
          <div className="lottery-tube" style={{ left: CX - BALL_R - 7, top: 0, width: BALL_R * 2 + 14, height: TUBE_H + 22 }} />
          <div className={`lottery-drum${phase === 'tumble' || phase === 'draw' || phase === 'reveal' ? ' on' : ''}`} style={{ left: CX - DRUM_R - 8, top: CY - DRUM_R - 8, width: DRUM_R * 2 + 16, height: DRUM_R * 2 + 16 }} />
          {drumRef.current.balls.map((b, i) => (
            <div key={i} ref={(el) => { b.el = el }} className="lottery-ball" data-club={data.pool[b.club]!.teamId} style={{ width: BALL_R * 2, height: BALL_R * 2 }}>
              <BallFace club={data.pool[b.club]!} size={BALL_R * 2} marked={isMine(data.pool[b.club]!)} plain />
            </div>
          ))}
          <div className="lottery-glass" style={{ left: CX - DRUM_R - 8, top: CY - DRUM_R - 8, width: DRUM_R * 2 + 16, height: DRUM_R * 2 + 16 }} />
          <div className="lottery-base" style={{ left: CX - 190, top: CY + DRUM_R - 6, width: 380 }}>
            <div className="lottery-trays">
              {draws.map((d, i) => {
                const club = data.pool[poolIdx.get(d.teamId) ?? 0]!
                return (
                  <div key={i} className="lottery-traybox" data-testid={`lottery-draw-${i + 1}`}>
                    <div className="lottery-plate">{twoDraws ? (i === 0 ? 'FIRST DRAW' : 'SECOND DRAW') : 'FIRST OVERALL'}</div>
                    <div className="lottery-tray">
                      {out[i] ? (
                        <div className="lottery-won" key={`${d.teamId}-${run.current}`} data-testid={i === 0 ? 'lottery-winner' : undefined}>
                          <BallFace club={club} size={84} marked={isMine(club)} />
                        </div>
                      ) : (
                        <div className="lottery-tray-empty">?</div>
                      )}
                    </div>
                    <div className="lottery-won-name" style={{ visibility: out[i] ? 'visible' : 'hidden' }}>{club.name}</div>
                    <div className="lottery-won-sub" style={{ visibility: out[i] ? 'visible' : 'hidden' }}>{club.owner ? `${ordinal(d.pick)}, owned by ${club.owner.isUser ? 'you' : club.owner.abbr}` : `picks ${ordinal(d.pick)}`}</div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* ── the board ── */}
        <div className="lottery-board">
          <div className="lottery-col-head">
            <span>The order</span>
            <span className="muted">picks 1 to {total}, revealed from {total} up</span>
          </div>
          <div className="lottery-rows">
            {data.order.map((club, i) => {
              const pick = i + 1
              const shown = pick >= shownFrom
              const expected = bySeed.get(pick)
              const note = moveNote(club, drawOf.has(club.teamId))
              const by = picker(club)
              return (
                <div key={pick} className={`lottery-row${shown ? ' shown' : ''}${shown && by.isUser ? ' user' : ''}${pick === 1 && shown ? ' first' : ''}`} data-pick={pick} data-club={shown ? club.teamId : undefined} data-owner={shown ? by.teamId : undefined}>
                  <span className="lottery-pick">{pick}</span>
                  {shown ? (
                    <>
                      <CrestView teamId={by.teamId} abbr={by.abbr} colors={by.colors} className="lottery-crest" />
                      <span className="lottery-name split"><span>{by.name}</span>{club.owner && <span className="lottery-from">from {club.abbr}</span>}</span>
                      {by.isUser && <span className="lottery-you">YOU</span>}
                      <span className={`lottery-note${note.kind ? ` ${note.kind}` : ''}`}>{note.text}</span>
                    </>
                  ) : (
                    <>
                      <span className="lottery-crest lottery-hidden">?</span>
                      <span className="lottery-name muted">{pick === shownFrom - 1 && running ? 'next' : ''}</span>
                      <span className="lottery-note">{data.seeded ? 'by odds' : 'by record'}: {expected?.abbr ?? ''}</span>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* ── the odds ── */}
        <div className="lottery-odds">
          <div className="lottery-col-head"><span>The odds</span><span className="muted">{data.pool.length} clubs · {ballTotal} balls</span></div>
          <div className="lottery-odds-head">
            <span style={{ flex: 1 }}>{data.seeded ? 'Club, best odds first' : 'Club, worst record first'}</span>
            <span className="lottery-odds-num lottery-balls-col">Balls</span>
            <span className="lottery-odds-num">1st</span>
            {twoDraws && <span className="lottery-odds-num">2nd</span>}
          </div>
          <div className="lottery-odds-rows" data-testid="lottery-odds">
            {data.pool.map((club, i) => {
              const placed = club.pick >= shownFrom
              return (
                <div key={club.teamId} data-club={club.teamId} className={`lottery-odd${isMine(club) ? ' user' : ''}${placed && club.pick === 1 ? ' first' : ''}${placed && club.pick !== 1 ? ' out' : ''}`} title={`${club.name}: ${claim(club.seed, data.seeded)}, ${pct(club.odds)} of each draw${club.owner ? `. ${club.owner.name} own the pick` : ''}`}>
                  <span className="lottery-odd-seed">{club.seed}</span>
                  <BallFace club={club} size={22} marked={isMine(club)} />
                  <div className="lottery-odd-name split"><span>{club.name}</span>{club.owner && <span className="lottery-from">to {club.owner.isUser ? 'you' : club.owner.abbr}</span>}</div>
                  <span className="lottery-odds-num muted lottery-balls-col">{counts[i]}</span>
                  <span className="lottery-odds-num strong">{pct(club.oddsFirst ?? club.odds)}</span>
                  {twoDraws && <span className="lottery-odds-num">{pct(club.oddsSecond)}</span>}
                </div>
              )
            })}
          </div>
          <div className="lottery-rule">
            {twoDraws
              ? `${data.seeded ? `${data.pool.length} clubs are in the lottery, and a new club starts no lower than third.` : 'Only clubs that missed the playoffs are in the lottery.'} Two balls are drawn: one for first overall, one for second. A winner moves up ${data.maxJump ?? 10} places at most, so ${canWinFirst === data.pool.length ? 'any of these clubs' : `only the ${data.seeded ? `top ${canWinFirst}` : `${canWinFirst} worst records`}`} can pick first. No club drops more than two places.`
              : `One ball is drawn, for the first pick. Only these ${data.pool.length} clubs can win it.`}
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

      {won && (
        <div className="lottery-yours" data-testid="lottery-yours">
          <span className="lottery-yours-head">First overall is yours</span>
          <span>{first!.owner ? `${first!.name} had the ${claim(first!.seed, data.seeded)}. You own the pick.` : first!.seed === 1 ? (data.seeded ? 'The best odds held up.' : 'The worst record held up.') : `Up from the ${claim(first!.seed, data.seeded)}.`}{data.topProspect ? ` ${data.topProspect.name} is first on the public lists.` : ''}</span>
        </div>
      )}
      <div className="lottery-caption" aria-live="polite" data-testid="lottery-caption">{caption}</div>
    </div>
  )
}

function resultLine(data: DraftLotteryView): string {
  const first = data.order[0]
  if (!first) return ''
  const second = data.order[1]
  const head = first.owner
    ? `${first.owner.isUser ? 'You' : first.owner.name} pick first, with ${poss(first.name)} pick.`
    : first.seed === 1
    ? `${first.name} keep the first pick.`
    : `${first.name} pick first, up from the ${claim(first.seed, data.seeded)}.`
  if (!second || (data.draws ?? []).length < 2) return head
  if (second.owner) return `${head} ${second.owner.isUser ? 'You' : second.owner.name} pick second, with ${poss(second.name)} pick.`
  return `${head} ${second.name} pick second${second.seed > 2 ? `, up from ${ordinal(second.seed)}` : second.seed < 2 ? ', down one' : ''}.`
}

const LOTTERY_CSS = `
.lottery-stage { position: relative; border-radius: 14px; padding: 18px 22px 16px; color: #eef2f8; overflow: hidden;
  background: radial-gradient(1100px 620px at 22% 46%, rgba(64,110,190,0.30), transparent 62%), radial-gradient(700px 420px at 86% 8%, rgba(255,210,74,0.10), transparent 60%), linear-gradient(180deg, #0b1322 0%, #070b14 100%);
  border: 1px solid rgba(255,255,255,0.08); box-shadow: inset 0 1px 0 rgba(255,255,255,0.06); }
.lottery-head { display: flex; align-items: center; justify-content: space-between; gap: 18px; margin-bottom: 10px; }
.lottery-head > :first-child { flex: none; }
.lottery-user { min-width: 0; flex: 0 1 auto; }
.lottery-head > .row { flex: none; }
.lottery-kicker { font-size: 11.5px; letter-spacing: 2.4px; text-transform: uppercase; color: #ffd24a; font-weight: 700; }
.lottery-title { font-family: var(--display); text-transform: uppercase; font-size: 42px; font-weight: 800; letter-spacing: 0.01em; line-height: 1.05; white-space: nowrap; }
@media (max-width: 1500px) { .lottery-title { font-size: 33px; } .lottery-user { font-size: 14px; } }
.lottery-user { display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 600; padding: 7px 14px 7px 9px; border-radius: 6px; background: rgba(255,210,74,0.10); border: 1px solid rgba(255,210,74,0.45); }
.lottery-grid { display: grid; grid-template-columns: auto minmax(${BOARD_MIN}px, 1fr) minmax(300px, ${ODDS_W}px); gap: 22px; align-items: start; }
.lottery-machine { position: relative; }
.lottery-tube { position: absolute; border-radius: 14px 14px 0 0; border: 2px solid rgba(255,255,255,0.28); border-bottom: none; background: linear-gradient(90deg, rgba(255,255,255,0.16), rgba(255,255,255,0.03) 45%, rgba(255,255,255,0.12)); }
.lottery-drum { position: absolute; border-radius: 50%; background: radial-gradient(circle at 50% 62%, rgba(20,34,60,0.55), rgba(8,13,24,0.85) 70%); box-shadow: 0 30px 60px rgba(0,0,0,0.55), inset 0 0 60px rgba(0,0,0,0.6); transition: box-shadow .6s; }
.lottery-drum.on { box-shadow: 0 30px 60px rgba(0,0,0,0.55), inset 0 0 60px rgba(0,0,0,0.6), 0 0 70px rgba(90,150,255,0.28); }
.lottery-glass { position: absolute; border-radius: 50%; pointer-events: none; border: 4px solid rgba(215,228,250,0.42);
  background: radial-gradient(circle at 30% 22%, rgba(255,255,255,0.30) 0%, rgba(255,255,255,0.07) 22%, transparent 46%), radial-gradient(circle at 72% 82%, rgba(140,180,255,0.16), transparent 42%);
  box-shadow: inset 0 0 0 2px rgba(255,255,255,0.06), inset 0 -26px 50px rgba(0,0,0,0.35); }
.lottery-ball { position: absolute; left: 0; top: 0; will-change: transform; }
.lottery-base { position: absolute; display: flex; flex-direction: column; align-items: center; }
.lottery-trays { display: flex; gap: 14px; width: 100%; justify-content: center; }
.lottery-traybox { flex: 1; max-width: 220px; display: flex; flex-direction: column; align-items: center; min-width: 0; }
.lottery-won-sub { font-size: 12.5px; color: #ffd24a; font-weight: 700; }
.lottery-odds-head { display: flex; align-items: center; gap: 8px; padding: 0 8px 4px; font-size: 11px; letter-spacing: 0.6px; text-transform: uppercase; color: rgba(238,242,248,0.62); }
.lottery-odds-num { width: 42px; text-align: right; font-variant-numeric: tabular-nums; font-size: 13px; flex: none; }
.lottery-odds-head .lottery-odds-num { font-size: 11px; }
.lottery-odds-num.strong { font-weight: 800; font-size: 14px; }
.lottery-odds-num.muted { color: rgba(238,242,248,0.55); }
.lottery-odd-seed { width: 16px; text-align: right; font-size: 11.5px; color: rgba(238,242,248,0.62); font-variant-numeric: tabular-nums; flex: none; }
.lottery-plate { width: 100%; text-align: center; font-size: 11.5px; letter-spacing: 3px; font-weight: 800; color: #0b1322; padding: 5px 0; border-radius: 6px 6px 0 0; background: linear-gradient(180deg, #ffe07a, #e0a92a); box-shadow: 0 2px 0 rgba(0,0,0,0.35); }
.lottery-tray { width: 100%; height: 98px; display: grid; place-items: center; background: linear-gradient(180deg, #1a2740, #0d1526); border: 1px solid rgba(255,255,255,0.14); border-top: none; border-radius: 0 0 16px 16px; box-shadow: inset 0 10px 24px rgba(0,0,0,0.6); }
.lottery-tray-empty { width: 78px; height: 78px; border-radius: 50%; display: grid; place-items: center; font-size: 40px; font-weight: 900; color: rgba(255,255,255,0.5); border: 2px dashed rgba(255,255,255,0.16); }
.lottery-won { animation: lottery-drop .9s cubic-bezier(.2,1.5,.45,1) both; filter: drop-shadow(0 0 22px rgba(255,210,74,0.55)); }
@keyframes lottery-drop { 0% { transform: translateY(-190px) scale(.28) rotate(-200deg); opacity: 0 } 55% { opacity: 1 } 100% { transform: none; opacity: 1 } }
.lottery-won-name { margin-top: 6px; font-size: 15px; font-weight: 900; text-align: center; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
.lottery-col-head { display: flex; justify-content: space-between; align-items: baseline; font-size: 12px; letter-spacing: 1.2px; text-transform: uppercase; font-weight: 800; margin-bottom: 6px; } .lottery-col-head > :first-child { font-family: var(--display); font-size: 16px; }
.lottery-col-head .muted { letter-spacing: 0; text-transform: none; font-weight: 500; font-size: 12.5px; color: rgba(238,242,248,0.55); }
.lottery-rows { display: flex; flex-direction: column; gap: 3px; }
.lottery-row { display: flex; align-items: center; gap: 10px; height: 32px; padding: 0 10px; border-radius: 7px; font-size: 14.5px; background: rgba(255,255,255,0.035); border: 1px solid rgba(255,255,255,0.06); }
.lottery-row.pool { background: rgba(255,255,255,0.06); }
.lottery-row.shown { animation: lottery-flip .45s ease both; background: rgba(255,255,255,0.10); border-color: rgba(255,255,255,0.16); }
.lottery-row.user { border-color: #ffd24a; box-shadow: 0 0 0 1px #ffd24a inset; background: rgba(255,210,74,0.14); }
.lottery-row.first { height: 46px; font-size: 17px; background: linear-gradient(90deg, rgba(255,210,74,0.32), rgba(255,210,74,0.08)); border-color: #ffd24a; }
@keyframes lottery-flip { 0% { transform: rotateX(88deg); opacity: 0 } 100% { transform: none; opacity: 1 } }
.lottery-pick { width: 26px; text-align: right; font-weight: 900; font-variant-numeric: tabular-nums; color: rgba(238,242,248,0.7); }
.lottery-row.first .lottery-pick { color: #ffd24a; font-size: 20px; }
.lottery-crest { width: 26px; height: 26px; border-radius: 6px; display: grid; place-items: center; font-size: 8.5px; font-weight: 800; flex: none; }
.lottery-hidden { background: rgba(255,255,255,0.07); color: rgba(255,255,255,0.62); font-size: 14px; border: 1px dashed rgba(255,255,255,0.2); }
.lottery-name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 650; }
.lottery-you { font-size: 10px; font-weight: 900; letter-spacing: 1px; color: #0b1322; background: #ffd24a; padding: 1px 6px; border-radius: 4px; margin-left: 6px; }
.lottery-note { font-size: 12.5px; color: rgba(238,242,248,0.62); white-space: nowrap; }
.lottery-note.down { color: #ff9d6b; font-weight: 700; }
.lottery-note.up { color: #ffd24a; font-weight: 800; }
.lottery-odds-rows { display: flex; flex-direction: column; gap: 3px; }
.lottery-odd { display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 8px; border-radius: 8px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.07); transition: opacity .5s, background .5s; }
.lottery-odd.user { border-color: #ffd24a; }
.lottery-odd.out { opacity: 0.45; }
.lottery-odd.first { background: linear-gradient(90deg, rgba(255,210,74,0.30), rgba(255,210,74,0.06)); border-color: #ffd24a; }
.lottery-odd-name { flex: 1; min-width: 0; font-size: 13.5px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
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
.lottery-stage.compact .lottery-grid { grid-template-columns: auto minmax(${BOARD_MIN}px, 1fr) ${ODDS_COMPACT_W}px; gap: 16px; }
.lottery-stage.compact .lottery-balls-col { display: none; }
.lottery-stage.compact .lottery-row.first { font-size: 16px; }
.lottery-stage.compact .lottery-note { font-size: 11.5px; }
.lottery-stage.compact .lottery-rule { font-size: 12px; }
.lottery-from { flex: none; font-size: 12px; font-weight: 600; color: rgba(238,242,248,0.66); }
/* On a narrow row the club's name gives way, never whose pick it was. */
.lottery-name.split, .lottery-odd-name.split { display: flex; align-items: baseline; gap: 6px; }
.lottery-name.split > :first-child, .lottery-odd-name.split > :first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.lottery-yours { margin-top: 12px; display: flex; align-items: baseline; justify-content: center; gap: 14px; flex-wrap: wrap; padding: 12px 18px; border-radius: 10px; font-size: 15px;
  color: #0b1322; background: linear-gradient(90deg, #ffe07a, #ffc93c 50%, #ffe07a); background-size: 200% 100%; animation: lottery-gold 1.1s ease both; }
.lottery-yours-head { font-family: var(--display); font-size: 26px; font-weight: 800; text-transform: uppercase; line-height: 1; }
@keyframes lottery-gold { 0% { background-position: 100% 0; transform: scale(.96); opacity: 0 } 100% { background-position: 0 0; transform: none; opacity: 1 } }
@media (prefers-reduced-motion: reduce) { .lottery-yours { animation: none; } }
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
        <ScreenHeader title={t('screen.lottery')} help="draft" />
        <Notice kind={error ? 'warn' : 'info'}>
          {error ?? (loading ? 'Loading…' : 'The lottery has not been drawn. It is held in the days after the Final.')}
        </Notice>
      </section>
    )
  }
  return <LotteryShow key={`${data.year}-${data.winnerTeamId}`} data={data} />
}
