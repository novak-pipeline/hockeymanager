import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { AthleteRig } from './athlete'
import { skaterPose } from './pose'
import { HitPhysics } from './hitPhysics'
import { DOWN_KICK, PUNCH_HOLD_S, applyFightBlow, fightBlowImpact, type BlowActor } from './fightPhysics'
import { FightStager, type StagedFight } from './fightChoreo'

function actor(x: number, z: number): BlowActor {
  const rig = new AthleteRig(false, 0, new THREE.MeshStandardMaterial())
  rig.apply(x, z, 0, skaterPose(0, 0.3, 0), { mode: 'carry' })
  return { rig, worldX: { pos: x }, worldZ: { pos: z }, vx: 0, vz: 0, layer: { span: () => 1.6 }, faceOverride: null }
}

describe('fight blows → hit physics', () => {
  it('a punch is a powered blow to the head from the puncher; the fall is a knockdown', () => {
    const on = actor(0, 0)
    const by = actor(0, -3)
    const punch = fightBlowImpact({ kind: 'punch', on: 'a', by: 'b', heavy: true }, on, by)
    expect(punch).toMatchObject({ punch: true, knockdown: false, force: 1, holdS: PUNCH_HOLD_S, dirX: 0, dirZ: 3 })
    expect(fightBlowImpact({ kind: 'punch', on: 'a', by: 'b', heavy: false }, on, by).force).toBeLessThan(1)
    const down = fightBlowImpact({ kind: 'down', on: 'a', by: 'b', heavy: true }, on, by, 10)
    expect(down).toMatchObject({ punch: false, knockdown: true })
    expect(down.holdS).toBeCloseTo(1.45, 6)
    expect(down.other).toBe(by.rig)
    // a man dropped in a fight is not thrown across the ice; a takedown hauls him over sideways
    expect(down.kick).toBe(DOWN_KICK.punch)
    const hauled = fightBlowImpact({ kind: 'down', on: 'a', by: 'b', heavy: true, takedown: true }, on, by, 10)
    expect(hauled.kick).toBe(DOWN_KICK.takedown)
    expect(DOWN_KICK.takedown).toBeLessThan(DOWN_KICK.punch)
    expect(Math.abs(hauled.dirX)).toBeGreaterThan(Math.abs(hauled.dirZ))
    expect(punch.kick).toBeUndefined()
    // once he is down the get-up is turned to the way he lies: head behind him
    down.onGather!(0)
    expect(Math.abs(on.faceOverride!.angle)).toBeCloseTo(Math.PI, 6)
    expect(on.faceOverride!.until).toBeCloseTo(13.2, 6)
  })

  it('the ragdoll takes the blows; no physics or no man = the clip alone', async () => {
    const phys = (await HitPhysics.create())!
    const on = actor(0, 0)
    const by = actor(0, -3)
    const find = (id: string) => (id === 'a' ? on : id === 'b' ? by : null)
    expect(applyFightBlow(null, find, { kind: 'punch', on: 'a', by: 'b', heavy: true })).toBe(false)
    expect(applyFightBlow(phys, find, { kind: 'punch', on: 'nobody', by: 'b', heavy: true })).toBe(false)
    expect(applyFightBlow(phys, find, { kind: 'punch', on: 'a', by: 'b', heavy: true })).toBe(true)
    expect(phys.isDown(on.rig)).toBe(false)
    expect(applyFightBlow(phys, find, { kind: 'down', on: 'a', by: 'b', heavy: true })).toBe(true)
    expect(phys.isDown(on.rig)).toBe(true)
    phys.dispose()
  })

  it('the stager reports a landed punch and the fall at their moments', () => {
    const fight: StagedFight = {
      absT: 100, home: 'h', away: 'a', x: 0, z: 0,
      beats: [
        { kind: 'drop', at: 0 }, { kind: 'grab', at: 1, by: 'home' },
        { kind: 'punch', at: 2, by: 'home', hand: 'R', landed: true, heavy: true },
        { kind: 'punch', at: 3, by: 'away', hand: 'R', landed: false },
        { kind: 'down', at: 4, by: 'away' },
      ] as StagedFight['beats'],
      separateAt: 6, boxAt: 8, durationS: 8, down: 'away',
      dropAt: { home: { x: 0, z: 0 }, away: { x: 0, z: 0 } }, clearAt: 120,
    }
    const layer = { play: () => true, stop: () => {}, playing: [] as string[] }
    const stager = new FightStager(() => ({ layer }), () => 0.6)
    stager.setFights([fight])
    const blows: Array<{ kind: string; on: string; by: string; heavy: boolean }> = []
    stager.onBlow = (b) => blows.push(b)
    for (let t = 99; t < 106; t += 1 / 60) stager.tick(t, t + 1 / 60)
    expect(blows).toEqual([
      { kind: 'punch', on: 'a', by: 'h', heavy: true },
      { kind: 'down', on: 'a', by: 'h', heavy: true },
    ])
  })
})
