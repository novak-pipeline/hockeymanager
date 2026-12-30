/** Shootout playback in attacking coordinates (feet). The overtime clock stays stopped. */
import type { ShootoutFinish, ShootoutTry, SkaterSnapshot, XY } from '@domain'
import type { TeamSim } from '../full/fullSim'
import type { Ctx } from '../full/types'
import { Rng } from '../shared/rng'
import { netminder, resolveTries, type Attempt } from '../shared/watchedShootout'
import { HALF_X, HALF_Y, GOAL_X, NET_HALF_W } from './rink'

function ease(u: number): number {
  const v = Math.max(0, Math.min(1, u))
  return v * v * (3 - 2 * v)
}

// Motion draws are separate from conversion rolls. Wrist and slap ratings
// stand in for placement and power in the current attribute model.
export function chooseFinish(shooter: Attempt['shooter'], rng: Rng, previous?: ShootoutFinish): ShootoutFinish {
  const { technical, physical } = shooter.ratings
  const hands = (shooter.composites.puckControl + physical.agility) / 2
  const shot = (technical.wristShot + technical.slapShot) / 2
  const close = Math.max(.45, Math.min(1.65, 1 + (hands - shot) / 55 + (hands - 65) / 120))
  const skill = ease((hands - 35) / 55)
  const weights: Record<ShootoutFinish, number> = {
    shotInStride: 16 - 4 * skill, slowWaitAndPick: 12, fiveHole: 15 - 4 * skill,
    toeDragShot: 4 + 11 * skill, forehandTuck: 14 * close, backhandTuck: 13 * close,
    forehandRoof: (7 + 7 * skill) * close, backhandRoof: (6 + 8 * skill) * close,
    oneHandReach: (.5 + 3 * skill) * close,
  }
  if (previous) weights[previous] = 0
  let roll = rng.next() * Object.values(weights).reduce((a, b) => a + b)
  for (const key of Object.keys(weights) as ShootoutFinish[]) {
    if ((roll -= weights[key]) < 0) return key
  }
  throw Error('Empty finish selection')
}

export function playShootout(ctx: Ctx, home: TeamSim, away: TeamSim, period: number, t: number, seed: number, dt: number): TeamSim {
  const { tries, winner } = resolveTries(ctx.rng, home, away)
  const motion = new Rng(seed ^ 0x53484f54)
  let cursor = ctx.stream.at(-1)?.playT ?? t
  let finish: ShootoutFinish | undefined
  for (const attempt of tries) {
    const bench = netminder(attempt.side === 'home' ? home : away)
    finish = chooseFinish(attempt.shooter, motion, finish)
    cursor = stage(ctx, attempt, finish, { player: bench.id, pos: { x: attempt.side === 'home' ? -.12 : .12, y: 1.07 } }, period, t, cursor + dt, dt, motion)
  }
  return winner
}

function stage(ctx: Ctx, a: Attempt, finish: ShootoutFinish, off: SkaterSnapshot, period: number, t: number, start: number, dt: number, rng: Rng): number {
  const { side, round, shooter, goalie, made } = a
  const home = side === 'home'
  const attack = home === (period % 2 === 0) ? -1 : 1
  const info: ShootoutTry = { side, round, attack, shooter: shooter.id, goalie: goalie.id }
  const xy = (x: number, y: number): XY => ({ x: attack * x / HALF_X, y: attack * y / HALF_Y })
  const hand = shooter.handedness === 'R' ? 1 : -1
  const reach = finish === 'oneHandReach'
  const roof = finish.endsWith('Roof')
  const tight = roof || reach || finish.endsWith('Tuck')
  const back = finish.startsWith('backhand') || reach
  const drag = finish === 'toeDragShot'
  const five = finish === 'fiveHole'
  const deke = back ? 'forehandBackhand' : tight || drag ? 'shoulderFake' : undefined
  const aim = hand * (back ? -1 : tight || rng.chance(.6) ? 1 : -1)
  const read = (goalie.ratings.goalie?.positioningG ?? goalie.composites.goaltending) / 100
  const fail = rng.next()
  const result = made ? 'goal' : tight && fail < .22 * read ? 'poked'
    : fail > .92 ? 'post' : fail > .73 ? 'missed' : 'saved'
  const poke = result === 'poked'
  const save = result === 'saved'
  const bite = tight && !poke && !save
  const high = !poke && !five && (roof || (!tight && rng.chance(.57)))
  const glove = aim === (goalie.handedness === 'L' ? 1 : -1)
  const spot = poke ? 'ice' : five ? 'fiveHole' : high ? glove ? 'topGlove' : 'topBlocker' : glove ? 'lowGlove' : 'lowPad'
  const spotZ = poke ? 0 : roof && result === 'missed' ? 5.1 : high ? rng.float(3.28, 3.68) : tight || five ? .12 : .62
  const gap = tight ? poke ? 5 : reach ? 2.2 : roof ? rng.float(3.6, 4.5) : rng.float(2.5, 3.2)
    : finish === 'shotInStride' ? rng.float(21, 30) : rng.float(12, 21)
  const releaseX = GOAL_X - gap
  const gx = GOAL_X - (poke ? 2 : tight ? 1.45 : 4)
  const gy = aim * (poke ? 1.45 : save ? five ? 0 : 2.25 : bite ? -2.15 : five ? 0 : -.72)
  const endX = poke ? releaseX : save ? gx : GOAL_X + (result === 'post' ? 0 : roof ? .15 : .6)
  const endY = poke || save ? gy : aim * (result === 'post' ? NET_HALF_W : result === 'missed' ? roof ? 3.12 : 5.4 : five ? 0 : tight ? 1.86 : 2.6)
  const steps = rng.range(tight ? 26 : 21, 31)
  const last = steps + (poke ? 0 : 1)
  const target = xy(endX, endY)
  let from = target
  ctx.stream.push({ type: 'shootoutStart', period, t, playT: start, ...info })
  const lane = (tight ? -aim : hand) * rng.float(9, 15)
  const exit = tight ? aim * (reach ? 2 : 3) : 0
  for (let i = 0; i <= last; i++) {
    const u = Math.min(1, i / steps)
    const flight = i > steps
    // Accelerate off the dot, coast through release. A smooth arc closes on the slot.
    const push = u * Math.max(0, 1 - u / .18) ** 2
    const wait = finish === 'slowWaitAndPick' ? .105 : tight ? .074 : drag ? .06 : .025
    const x = releaseX * (u - wait * Math.sin(2 * Math.PI * u) - (1 - 2 * Math.PI * wait) * push)
    const pullTime = tight && !roof ? .155 : .126
    const pull = ease(1 - (1 - u) / pullTime)
    const y = lane * Math.sin(Math.PI * u) ** 2 + exit * ease((u - .85) / .15)
    const facing = Math.atan2(attack * lane * Math.PI * Math.sin(2 * Math.PI * u), attack * releaseX)
    const elapsed = (steps - i) * dt
    const act = deke ? 'deke' : 'windup'
    const duration = deke ? 1 : 0.5
    const man: SkaterSnapshot = { player: shooter.id, pos: xy(x - 4.6, y), facing,
      ...(flight ? { act: 'shoot', actT: dt } : elapsed <= duration ? { act, actT: duration - elapsed } : { job: 'carry' }) }
    const retreat = ease((x - 36) / (releaseX - 36))
    const depth = 14 * ease(u * 2) - (14 - (GOAL_X - gx)) * retreat
    const track = y * .2 * (1 - retreat) + gy * retreat
      - (tight && !bite ? aim * (Math.abs(gy) + 1.2) * ease((u - .65) / .2) * (1 - pull) : 0)
    const keeper: SkaterSnapshot = { player: goalie.id, pos: xy(GOAL_X - depth, track), facing: home === (period % 2 === 0) ? 0 : Math.PI,
      ...(i === last && (save || poke) ? { act: poke ? 'poke' : 'save', actT: 0 } : {}) }
    const sway = hand * Math.sin(Math.PI * u) * Math.sin((6 + round % 3) * Math.PI * u)
    const rolled = tight && !roof && result === 'missed' && elapsed <= dt
    const cross = tight ? aim * (-2.3 + (poke ? .75 : reach ? 5.5 : 4.1) * pull) * ease((u - .71) / .15)
      : drag ? hand * (3.2 - 4.6 * pull) * ease((u - .72) / .15) : 0
    const puck = flight || (poke && i === last) ? target : xy(x, y + sway + cross + (rolled ? aim * .55 : 0))
    if (i === steps) from = puck
    ctx.stream.push({ type: 'frame', shootout: info, period, t, playT: start + i * dt,
      home: home ? [man] : [], away: home ? [] : [man], homeGoalie: home ? off : keeper, awayGoalie: home ? keeper : off,
      puck, puckZ: flight ? spotZ : 0, puckCarrier: i < steps && !rolled ? shooter.id : null })
  }
  const playT = start + last * dt
  ctx.stream.push({ type: 'shootoutEnd', period, t, playT, ...info, finish, made, result, spot, spotZ, target, from,
    puckControl: shooter.composites.puckControl,
    releasePlayT: start + steps * dt, goalieRead: poke ? 'poke' : bite ? 'bite' : 'hold',
    ...(deke ? { deke } : {}), ...(poke ? {} : { shotType: back ? 'backhand' : rng.chance(0.5) ? 'snap' : 'wrist' }) })
  // Coast away from the crease while the clock remains stopped.
  const tail = Math.round(2.5 / dt)
  for (let i = 1; i <= tail; i++) {
    const s = i * dt
    const glide = 1 - Math.exp(-s * 0.92)
    const man = { player: shooter.id, pos: xy(releaseX - 4.6 + (tight ? 13 : 7) * glide,
      exit + aim * (tight ? 14 * glide : (made ? 4 : 13) * glide * glide)), facing: (attack < 0 ? Math.PI : 0) + aim * (tight ? 1.05 * ease(s / .6) : (made ? 1 : 2.2) * ease(s / 1.6)) }
    const keeper = { player: goalie.id, pos: xy(gx, gy), facing: attack > 0 ? Math.PI : 0 }
    ctx.stream.push({ type: 'frame', shootout: info, period, t, playT: playT + s,
      home: home ? [man] : [], away: home ? [] : [man], homeGoalie: home ? off : keeper, awayGoalie: home ? keeper : off,
      puck: made ? xy(GOAL_X + 1.6 + .65 * glide, endY * (1 - .5 * glide))
        : save ? target : xy(endX + (result === 'missed' ? 7 : 0) * glide, endY + aim * (poke ? -5 : 4) * glide),
      puckZ: Math.max(0, spotZ - 16 * s * s), puckCarrier: null })
  }
  return playT + tail * dt
}
