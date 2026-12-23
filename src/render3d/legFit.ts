/**
 * Two repairs where the owner skater's legs meet his skates, done once in the shared template.
 * The sock's unwrap runs a little askew, so a stripe stepped at the seam behind the knee: it is laid level round the leg.
 * The top of the boot (cuff, tongue, tendon guard) turned with the foot alone, so the guard stood off the calf like a
 * spike whenever the ankle bent: it follows the shin, as a laced boot does.
 */
import type { AthleteTemplate } from './gltfAthlete'

export const LEG_FIT = { on: true }

/** Sheet height (v, down the picture) of the sock at a height up the leg (ft): the straight line through its unwrap. */
const SOCK_V = { at0: 0.422, perFt: -0.15855 }
/** The boot from the ankle joint up (ft): the foot's own below, this share the shin's above. */
export const BOOT_CUFF = { from: 0.02, to: 0.3, share: 1 }

export function levelSocks(t: AthleteTemplate): void {
  const g = t.groups?.find((x) => x.group === 'clothes')
  if (!g) return
  for (let i = g.start; i < g.start + g.count; i++) {
    const u = t.uvLocal[i * 2]!, v = 1 - t.uvLocal[i * 2 + 1]!
    if (v < 0.3 && Math.abs(u - 0.5) > 0.18) t.uvLocal[i * 2 + 1] = 1 - Math.max(0.004, SOCK_V.at0 + SOCK_V.perFt * t.position.getY(i))
  }
}

export function cuffBoot(t: AthleteTemplate, foot: number, shin: number, ankleY: number): number {
  const { position: p, skinIndex: si, skinWeight: sw } = t
  let moved = 0
  for (let i = 0; i < p.count; i++) {
    const k = Math.min(1, Math.max(0, (p.getY(i) - ankleY - BOOT_CUFF.from) / (BOOT_CUFF.to - BOOT_CUFF.from)))
    if (k <= 0) continue
    let from = -1, to = -1
    for (let c = 0; c < 4; c++) {
      if (sw.getComponent(i, c) <= 0) { if (to < 0) to = c } else if (si.getComponent(i, c) === foot) from = c
      else if (si.getComponent(i, c) === shin) to = c
    }
    if (from < 0 || to < 0 || from === to) continue
    const give = sw.getComponent(i, from) * k * k * (3 - 2 * k) * BOOT_CUFF.share
    const had = si.getComponent(i, to) === shin ? sw.getComponent(i, to) : 0
    si.setComponent(i, to, shin)
    sw.setComponent(i, to, had + give)
    sw.setComponent(i, from, sw.getComponent(i, from) - give)
    moved++
  }
  return moved
}
