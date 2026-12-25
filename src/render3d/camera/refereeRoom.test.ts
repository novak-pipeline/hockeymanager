import { describe, expect, it } from 'vitest'
import { boardsRoom } from '../rinkShape'
import { inHisPicture, REFEREE_ROOM, refereeLens, roomForReferee, signalStop } from './refereeRoom'

describe('the referee signalling a penalty is alone in his picture', () => {
  it('whoever stands in it, or was going through it, ends outside it, over the ice and not beside him', () => {
    for (const him of [{ x: 10, z: -36 }, { x: -60, z: -36 }, { x: 40, z: 10 }, { x: 82, z: 24 }]) {
      for (const facing of [0, 1.2, 3, 4.6]) {
        const lens = refereeLens(him, facing)
        for (let a = 0; a < 6.28; a += 0.5) for (const r of [6, 14, 24]) {
          const from = { x: him.x + Math.sin(a) * r, z: him.z + Math.cos(a) * r }
          if (boardsRoom(from.x, from.z) < 2) continue
          const to = roomForReferee(from, { x: him.x + 3, z: him.z - 2 }, [{ him, lens }])
          const say = `him ${him.x},${him.z} facing ${facing} from ${from.x.toFixed(0)},${from.z.toFixed(0)} to ${to.x.toFixed(0)},${to.z.toFixed(0)}`
          expect(inHisPicture(to, him, lens), say).toBe(false)
          expect(boardsRoom(to.x, to.z), say).toBeGreaterThanOrEqual(2)
          expect(Math.hypot(to.x - him.x, to.z - him.z), say).toBeGreaterThan(REFEREE_ROOM.ft - 3)
        }
      }
    }
  })
  it('stays out of it when the referee glides on along the boards while he signals', () => {
    const views = [{ x: -4, z: -36 }, { x: 22, z: -36 }].map((him) => ({ him, lens: refereeLens(him, 0) }))
    for (const from of [{ x: 4, z: -39 }, { x: 18, z: -34 }, { x: 30, z: -38 }, { x: 0, z: -10 }]) {
      const to = roomForReferee(from, { x: 10, z: -39 }, views)
      for (const v of views) expect(inHisPicture(to, v.him, v.lens), `from ${from.x} to ${to.x.toFixed(0)},${to.z.toFixed(0)}`).toBe(false)
    }
  })
  it('the referee stops to signal near where he called it, over the ice and off the box doors', () => {
    for (let x = -90; x <= 90; x += 6) for (let z = -39; z <= 39; z += 3) for (const [vx, vz] of [[0, 0], [18, 0], [-18, 4], [0, -15]] as const) {
      if (boardsRoom(x, z) < 3) continue
      const s = signalStop({ x, z }, vx, vz)
      expect(boardsRoom(s.x, s.z)).toBeGreaterThanOrEqual(3)
      expect(Math.hypot(s.x - x, s.z - z)).toBeLessThan(14)
      if (z < -34 && Math.abs(Math.abs(s.x) - 9) < 8) expect(s.z).toBeGreaterThan(-34)
    }
  })
  it('out of it too when the lens has to walk round him, if there is such a place', () => {
    const him = { x: 1, z: -28 }
    const lens = refereeLens(him, 0)
    const walks = [-0.8, 0.8].map((w) => refereeLens(him, 0, w))
    const to = roomForReferee({ x: 0, z: -39 }, { x: 2, z: -39 }, [{ him, lens, walks }])
    for (const l of [lens, ...walks]) expect(inHisPicture(to, him, l), `${to.x.toFixed(0)},${to.z.toFixed(0)}`).toBe(false)
  })
  it('one who is out of the way, on his way to a place out of the way, goes there', () => {
    const him = { x: 10, z: -36 }
    const lens = refereeLens(him, 0)
    const to = { x: -60, z: 30 }
    expect(roomForReferee({ x: -50, z: 20 }, to, [{ him, lens }])).toEqual(to)
  })
})
