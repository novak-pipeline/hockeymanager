import { writeFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import type { GameStream, Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { agentSimGame } from '../../engine/agent/agentSim'
import { deadWindowsOf } from '../camera/stoppages'
import { nightAt, planNight, type Night } from './night'
import { standAt } from './footwork'

/** The goalie's plan on a whole game: no sliding without a push, the save where the puck is, no two alike running. */
describe('the goalie\'s night', () => {
  let stream: GameStream, nights: Night[]
  beforeAll(() => {
    const data = generateLeague({ seed: 99 }), team = (i: number) => data.teams.get(data.league.teams[i]!)!
    stream = agentSimGame(team(0), team(1), (id: PlayerId): Player => data.players.get(id)!, { seed: 5000 }).stream
    const t0 = performance.now()
    nights = (['home', 'away'] as const).map((side) => {
      const ids = new Set<string>()
      for (const e of stream) if (e.type === 'frame') { ids.add((side === 'home' ? e.homeGoalie : e.awayGoalie).player as string); for (const m of side === 'home' ? e.home : e.away) ids.add(m.player as string) }
      const frame = stream.find((e) => e.type === 'frame')!
      return planNight({ stream, side, id: (side === 'home' ? frame.homeGoalie : frame.awayGoalie).player as string, mine: (id) => ids.has(id), dead: deadWindowsOf(stream) })
    })
    console.log('dead s', deadWindowsOf(stream).map((d) => Math.round(d.to - d.from)).join(' '))
    console.log('plan ms', Math.round(performance.now() - t0), nights.map((n) => [n.steps.length, n.acts.length, n.body.length]))
  }, 120000)

  it('plans every save', () => {
    const saves = stream.filter((e) => e.type === 'save')
    const got = nights.flatMap((n) => n.acts.filter((a) => a.what === 'save'))
    expect(got.length).toBe(saves.length)
  })

  it('keeps a standing skate still whenever he is not in a step', () => {
    for (const n of nights) for (let t = 5; t < 1200; t += 0.37) {
      const a = standAt(n.steps, n.track, t), b = standAt(n.steps, n.track, t + 0.02)
      if (a.u !== null || b.u !== null) continue
      expect(Math.hypot(a.L.x - b.L.x, a.L.z - b.L.z)).toBeLessThan(1e-6)
      expect(Math.hypot(a.R.x - b.R.x, a.R.z - b.R.z)).toBeLessThan(1e-6)
    }
  })

  // NIGHT_LOG=<file>: what was planned, for a look at the whole game at once
  it.skipIf(!process.env.NIGHT_LOG)('writes the night down', () => {
    const f = (v: readonly number[]): string => v.map((x) => x.toFixed(1)).join(',')
    const rows = nights.flatMap((n, i) => n.acts.map((a) => ({ t: a.t, s: `${a.t.toFixed(1)} ${i ? 'away' : 'home'} ${a.what} ${a.how}${a.hit ? ` hit ${f(a.hit)}` : ''}` }))).sort((a, b) => a.t - b.t)
    const steps = nights.flatMap((n) => n.steps), by: Record<string, number> = {}
    for (const s of steps) by[s.kind] = (by[s.kind] ?? 0) + 1
    writeFileSync(process.env.NIGHT_LOG!, JSON.stringify(by) + '\n' + rows.map((r) => r.s).join('\n'))
  })

  it('never jumps: hips, hands and ankles move no faster than a man can', () => {
    const worst: Array<[number, number, string]> = []
    for (const n of nights) {
      let was: ReturnType<typeof nightAt> | null = null
      for (let t = 5; t < 1200; t += 1 / 60) {
        const s = nightAt(n, t)
        if (was && !(s.stand.step?.kind === 'jump')) {
          const v = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) * 60
          for (const [k, x] of [['hip', v(s.shape.hip, was.shape.hip)], ['glove', v(s.shape.glove.p, was.shape.glove.p)], ['ankle', v(s.shape.L.a, was.shape.L.a)]] as const) worst.push([x, t, k])
        }
        was = s
      }
    }
    worst.sort((a, b) => b[0] - a[0])
    console.log('fastest', worst.slice(0, 8).map((w) => `${w[2]} ${w[0].toFixed(0)}ft/s @${w[1].toFixed(2)}`).join(' | '))
    expect(worst[0]![0]).toBeLessThan(60)
  })

  it('never makes the same save twice running', () => {
    for (const n of nights) {
      const s = n.acts.filter((a) => a.what === 'save')
      const same = s.filter((a, i) => i > 0 && a.how === s[i - 1]!.how && Math.sign(a.hit![0]) === Math.sign(s[i - 1]!.hit![0])).length
      console.log('saves', s.length, 'same way running', same, s.map((a) => a.how).join(' '))
      expect(same / s.length).toBeLessThan(0.2)
    }
  })
})

// NIGHT_SCAN=<file> [NIGHT_SEEDS=1-24] [NIGHT_ALL=1: every save]: the harness's own games (?seed=n) by what the goalies do in them, to find a moment to watch without drawing any
describe.skipIf(!process.env.NIGHT_SCAN)('the moments worth watching', () => {
  it('lists them', () => {
    const [a, b] = (process.env.NIGHT_SEEDS ?? '1-24').split('-').map(Number), rows: string[] = []
    let wide = 0
    for (let seed = a!; seed <= b!; seed++) {
      const data = generateLeague({ seed }), team = (i: number) => data.teams.get(data.league.teams[i]!)!
      const stream = agentSimGame(team(0), team(1), (id: PlayerId): Player => data.players.get(id)!, { seed: seed * 7 }).stream
      const frame = stream.find((e) => e.type === 'frame')!
      for (const side of ['home', 'away'] as const) {
        const id = (side === 'home' ? frame.homeGoalie : frame.awayGoalie).player as string
        const n = planNight({ stream, side, id, mine: (x) => x === id, dead: deadWindowsOf(stream) }), st = n.style
        rows.push(`${seed} ${side} style old ${st.old.toFixed(2)} hip ${st.set.hip[1].toFixed(2)} glove ${st.set.glove.p.map((v) => v.toFixed(2)).join(',')} likes ${Object.entries(st.fav).sort((x, y) => y[1] - x[1]).slice(0, 3).map((x) => x[0]).join(',')} ${st.glove} ${st.life}`)
        const saves = n.acts.filter((x) => x.what === 'save')
        for (const x of n.acts) {
          const again = x.what === 'save' && saves.some((y) => y.t < x.t && x.t - y.t < 2.2)
          if (x.what === 'save' && x.how.startsWith('pad') && Math.abs(x.hit![0]) > 1.2) wide++
          if (x.what === 'poke' && x.how === 'poke' || x.how.includes('stack') || again || (process.env.NIGHT_ALL && x.what === 'save')) rows.push(`${seed} ${side} ${x.t.toFixed(1)} ${again ? 'again ' : ''}${x.what} ${x.how} at ${x.hit?.map((v) => v.toFixed(1)).join(',')}`)
        }
      }
    }
    console.log('wide pad saves', wide)
    writeFileSync(process.env.NIGHT_SCAN!, rows.join('\n'))
  }, 3600000)
})
