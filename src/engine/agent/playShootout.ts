/** Shootout playback in attacking coordinates (feet). The overtime clock stays stopped. */
import type { ShootoutTry, SkaterSnapshot, XY } from '@domain'
import type { TeamSim } from '../full/fullSim'
import type { Ctx } from '../full/types'
import { moveOnGoalie } from './deke'
import { Rng } from '../shared/rng'
import { netminder, resolveTries, type Attempt } from '../shared/watchedShootout'
import { HALF_X, HALF_Y, GOAL_X, NET_HALF_W } from './rink'

function ease(u: number): number {
  const v = Math.max(0, Math.min(1, u))
  return v * v * (3 - 2 * v)
}

export function playShootout(ctx: Ctx, home: TeamSim, away: TeamSim, period: number, t: number, seed: number, dt: number): TeamSim {
  const { tries, winner } = resolveTries(ctx.rng, home, away)
  const motion = new Rng(seed ^ 0x53484f54)
  let cursor = ctx.stream.at(-1)?.playT ?? t
  for (const attempt of tries) {
    const bench = netminder(attempt.side === 'home' ? home : away)
    cursor = stage(ctx, attempt, { player: bench.id, pos: { x: attempt.side === 'home' ? -.12 : .12, y: 1.07 } }, period, t, cursor + dt, dt, motion)
  }
  return winner
}

function stage(ctx: Ctx, a: Attempt, off: SkaterSnapshot, period: number, t: number, start: number, dt: number, rng: Rng): number {
  const { side, round, shooter, goalie, made } = a
  const home = side === 'home'
  const attack = home === (period % 2 === 0) ? -1 : 1
  const info: ShootoutTry = { side, round, attack, shooter: shooter.id, goalie: goalie.id }
  const xy = (x: number, y: number): XY => ({ x: attack * x / HALF_X, y: attack * y / HALF_Y })
  const { puckControl, scoring } = shooter.composites
  const hand = shooter.handedness === 'R' ? 1 : -1
  const deke = rng.chance(Math.max(0.1, Math.min(0.9, 0.46 + (puckControl - scoring) / 50)))
    ? moveOnGoalie({ y: hand }, () => rng.next()).move : undefined
  const back = deke === 'forehandBackhand'
  const aim = hand * (back ? -1 : 1) * (rng.chance(0.75) ? 1 : -1)
  const read = (goalie.ratings.goalie?.positioningG ?? goalie.composites.goaltending) / 100
  const fail = rng.next()
  const result = made ? 'goal' : deke && fail < 0.18 * read ? 'poked'
    : fail > 0.94 ? 'post' : fail > 0.77 ? 'missed' : 'saved'
  const poke = result === 'poked'
  const save = result === 'saved'
  const bite = !!deke && !poke && rng.chance((made ? 0.95 : 0.5) - read * 0.4)
  const high = !poke && rng.chance(back ? 0.25 : 0.57) && !(save && bite)
  const glove = aim === (goalie.handedness === 'L' ? 1 : -1)
  const spot = poke ? 'ice' : high ? glove ? 'topGlove' : 'topBlocker' : glove ? 'lowGlove' : 'lowPad'
  const spotZ = poke ? 0 : high ? rng.float(2.7, 3.6) : rng.float(0.15, 0.85)
  const gx = GOAL_X - (poke ? 6 : deke ? 2 : 4)
  const gy = aim * (save ? 1.55 : poke ? 0.6 : bite ? -2.1 : 0.15)
  const endX = poke ? gx - 3 : save ? gx : GOAL_X + (result === 'post' ? 0 : 0.6)
  const endY = poke || save ? gy : aim * (result === 'post' ? NET_HALF_W : result === 'missed' ? 5 : rng.float(2.35, 2.75))
  const releaseX = poke ? endX : GOAL_X - (deke ? 11 : rng.float(19, 25))
  const steps = rng.range(deke ? 22 : 20, 31)
  const last = steps + (poke ? 0 : 1)
  const target = xy(endX, endY)
  let from = target
  ctx.stream.push({ type: 'shootoutStart', period, t, playT: start, ...info })
  const lane = hand * rng.float(9, 17)
  for (let i = 0; i <= last; i++) {
    const u = i / steps
    const flight = i > steps
    // Accelerate off the dot, coast through release. A smooth arc closes on the slot.
    const push = u * Math.max(0, 1 - u / .18) ** 2
    const wait = deke === 'shoulderFake' ? .082 : back ? .05 : .026
    const x = releaseX * (u - wait * Math.sin(2 * Math.PI * u) - (1 - 2 * Math.PI * wait) * push)
    const y = lane * Math.sin(Math.PI * u) ** 2 + (back ? -hand * 2.6 * ease((u - .82) / .17) : deke ? aim * 2 * ease((u - .75) * 4) : 0)
    const facing = Math.atan2(attack * lane * Math.PI * Math.sin(2 * Math.PI * u), attack * releaseX)
    const elapsed = (steps - i) * dt
    const act = deke ? 'deke' : 'windup'
    const duration = deke ? 1 : 0.5
    const man: SkaterSnapshot = { player: shooter.id, pos: xy(x - 3, y), facing,
      ...(flight ? { act: 'shoot', actT: dt } : elapsed <= duration ? { act, actT: duration - elapsed } : { job: 'carry' }) }
    const depth = 14 * ease(u * 2) - (14 - (GOAL_X - gx)) * ease((u - 0.5) * 2)
    const track = (bite ? hand * 1.9 * ease((u - .76) / .14) * (1 - ease((u - .91) / .09)) : 0) + y * 0.24 * (1 - ease((u - 0.65) / 0.35)) + gy * ease((u - 0.72) / 0.28)
    const keeper: SkaterSnapshot = { player: goalie.id, pos: xy(GOAL_X - depth, track), facing: home === (period % 2 === 0) ? 0 : Math.PI,
      ...(i === last && (save || poke) ? { act: poke ? 'poke' : 'save', actT: 0 } : {}) }
    const sway = hand * Math.sin(Math.PI * u) * Math.sin((6 + round % 3) * Math.PI * u)
    const cross = back ? hand * 1.8 * (1 - 2 * ease((u - 0.87) / 0.13)) * ease((u - 0.7) / 0.17) : 0
    const puck = flight || (poke && i === last) ? target : xy(x, y + sway + cross)
    if (i === steps) from = puck
    ctx.stream.push({ type: 'frame', shootout: info, period, t, playT: start + i * dt,
      home: home ? [man] : [], away: home ? [] : [man], homeGoalie: home ? off : keeper, awayGoalie: home ? keeper : off,
      puck, puckZ: flight ? spotZ : 0, puckCarrier: i < steps ? shooter.id : null })
  }
  const playT = start + last * dt
  ctx.stream.push({ type: 'shootoutEnd', period, t, playT, ...info, made, result, spot, spotZ, target, from,
    releasePlayT: start + steps * dt, goalieRead: poke ? 'poke' : bite ? 'bite' : 'hold',
    ...(deke ? { deke } : {}), ...(poke ? {} : { shotType: back ? 'backhand' : rng.chance(0.5) ? 'snap' : 'wrist' }) })
  // Coast away from the crease while the clock remains stopped.
  const tail = Math.round(2.5 / dt)
  for (let i = 1; i <= tail; i++) {
    const s = i * dt
    const glide = 1 - Math.exp(-s * 0.92)
    const man = { player: shooter.id, pos: xy(releaseX - 3 + 7 * glide,
      (back ? -hand * 2.6 : deke ? aim * 2 : 0) + aim * (made ? 4 : 13) * glide * glide), facing: (attack < 0 ? Math.PI : 0) + aim * (made ? 1 : 2.2) * ease(s / 1.6) }
    const keeper = { player: goalie.id, pos: xy(gx, gy), facing: attack > 0 ? Math.PI : 0 }
    ctx.stream.push({ type: 'frame', shootout: info, period, t, playT: playT + s,
      home: home ? [man] : [], away: home ? [] : [man], homeGoalie: home ? off : keeper, awayGoalie: home ? keeper : off,
      puck: made ? xy(GOAL_X + 1.6 + .65 * glide, endY * (1 - .5 * glide))
        : save ? target : xy(endX + (result === 'missed' ? 7 : 0) * glide, endY + aim * 4 * glide),
      puckZ: Math.max(0, spotZ - 16 * s * s), puckCarrier: null })
  }
  return playT + tail * dt
}
