import { expect, it } from 'vitest'
import { MeshStandardMaterial, Vector3 } from 'three'
import { AthleteRig } from './athlete'
import { bareHands } from './officialHands'

// Rest pose: arms at the sides, palms forward (+z). Each thumb must point away
// from the body's midline, as on a real hand; a swapped mirror puts it inside.
it("an official's thumbs sit on the outside of each hand", () => {
  const rig = new AthleteRig(false, 1, [new MeshStandardMaterial(), new MeshStandardMaterial()])
  bareHands(rig)
  rig.mesh.updateMatrixWorld(true)
  for (const s of ['L', 'R'] as const) {
    const h = rig.mesh.getObjectByName('official-hand-' + s)!
    const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z).applyMatrix4(h.matrixWorld)
    const thumb = at(0.06, -0.29, 0.07), pinky = at(-0.032, -0.29, 0.04)
    const wrist = rig.bones[`hand_${s}`].getWorldPosition(new Vector3())
    // outward = the side of the body this hand is on
    expect(Math.sign(thumb.x - pinky.x)).toBe(Math.sign(wrist.x))
  }
})
