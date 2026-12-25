import { describe, expect, it } from 'vitest'
import { CREW_WAY, crewWay, lookAhead } from './crewWay'
import { newWalk, walkTo } from './officials'
import type { OnIce } from './wayRound'

const DT = 1 / 60

/** He stands at (x, z); `man` skates past as given: how near they come, and how far he ends from his place. */
const passes = (x: number, z: number, man: (t: number) => { x: number; z: number }, secs = 3): number => {
  const w = newWalk(x, z, 0)
  let near = Infinity
  for (let t = 0; t < secs; t += DT) {
    const at = man(t), next = man(t + DT)
    const o: OnIce = { ...at, vx: (next.x - at.x) / DT, vz: (next.z - at.z) / DT, path: [0.2, 0.4, 0.6, 0.8, 1, 1.2].map((s) => ({ t: s, ...man(t + s) })) }
    walkTo(w, x, z, 8, false, 2.5, DT, [], [lookAhead(o)])
    near = Math.min(near, Math.hypot(w.x - at.x, w.z - at.z))
  }
  return near
}

describe('an official sees the play coming', () => {
  it('up by the boards, a man skating along them at any speed goes by with room: he does not back into the boards and stay there', () => {
    for (const v of [12, 18, 25, 30]) for (const lane of [34, 37, 39.5]) expect(passes(24, 38.5, (t) => ({ x: 24 - v * 1.6 + v * t, z: lane })), `${v} ft/s along z ${lane}`).toBeGreaterThan(3)
  })
  it('nobody near: he goes where he wants to', () => {
    expect(crewWay({ x: 0, z: 38, vx: 5, vz: 0 }, 8, 0, [lookAhead({ x: 0, z: -20, vx: 10, vz: 0 })])).toBeNull()
  })
  it('off the puck when it comes along the boards at him', () => {
    const way = crewWay({ x: 20, z: 38, vx: 0, vz: 0 }, 0, 0, [lookAhead({ x: 0, z: 38, vx: 20, vz: 0 }, CREW_WAY.puckFt, 3, 0.5)])
    expect(way).not.toBeNull()
    expect(Math.hypot(way!.x, way!.z)).toBeGreaterThan(5)
  })
})
