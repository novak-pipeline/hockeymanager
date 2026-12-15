/** The first few seconds of a goal. Keep each arrival on the same shoulder until the line leaves. */
import { clampToRink } from './math'
import { hash01 } from './animCatalog'

type Goal = { side: string; scorer?: string; period?: number; clock?: number }
export function goalEnergy(goals: Goal[], i: number): number {
  const g = goals[i]
  if (!g) return 1
  let lead = 0, low = 0, own = 0
  for (let k = 0; k <= i; k++) {
    lead += goals[k].side === g.side ? 1 : -1
    low = Math.min(low, lead)
    if (goals[k].scorer === g.scorer) own++
  }
  if (lead <= -4) return 0
  if ((g.period ?? 0) > 3 || own === 3 || (lead >= 0 && low <= -3) ||
      (lead === 1 && g.period === 3 && (g.clock ?? 0) >= 1080)) return 1.3
  return i === 0 ? 1.1 : lead < -1 ? 0.65 : 1
}

export function rise(x: number): number {
  const u = Math.max(0, Math.min(1, x))
  return u * u * (3 - 2 * u)
}

// Stay on the ice side of the glass even in the corners.
export function goalAngle(x: number, z: number): number {
  return Math.atan2(-Math.sign(x || 1), Math.max(-0.58, Math.min(0.75, -z / 25)))
}

type Man = { id: string; x: number; z: number }
export class GoalGather {
  private slots = new Map<string, number>()
  readonly offsets = new Map<string, { dx: number; dz: number; face: number }>()
  readonly gesture: number
  constructor(readonly scorer: string, readonly energy: number, readonly passer?: string) {
    this.gesture = Math.floor(hash01(scorer + '#finish') * 4)
  }

  step(men: Man[], t: number): void {
    this.offsets.clear()
    const s = men.find(p => p.id === this.scorer)
    if (!s || t <= 0 || t >= 5.2) return
    const a = goalAngle(s.x, s.z)
    const fx = Math.sin(a), fz = Math.cos(a)
    const centre = clampToRink(s.x, s.z, 6)
    if (Math.abs(centre.z) < 10 && Math.abs(centre.x) > 79) {
      centre.x += (Math.sign(centre.x) * 79 - centre.x) * rise((10 - Math.abs(centre.z)) / 4)
    }
    const w = rise(t / 1.25) * (1 - rise((t - 3.55) / 1.05))
    const distance = (p: Man) => Math.hypot(p.x - s.x, p.z - s.z)
    const targets = men.slice().sort((p, q) => distance(p) - distance(q)).map(p => {
      const d = distance(p)
      let k = this.slots.get(p.id)
      if (p !== s && k === undefined && d < 13 && t < 3.5) {
        const sign = (p.x - s.x) * fz - (p.z - s.z) * fx > 0 ? 1 : -1
        const taken = [...this.slots.values()]
        k = [sign, -sign, 2 * sign, -2 * sign, 0].find(v => !taken.includes(v))
        if (k !== undefined) this.slots.set(p.id, k)
      }
      const lateral = k ? Math.sign(k) * (Math.abs(k) === 1 ? 2.85 : 3.5) : 0
      const back = p === s ? 0 : Math.abs(k ?? 0) === 1 ? 0.55 : 3.75
      const mix = p === s ? w : k === undefined ? 0 : w * rise((13 - d) / 7)
      const x = p.x + mix * (centre.x + lateral * fz - back * fx - p.x)
      const z = p.z + mix * (centre.z - lateral * fx - back * fz - p.z)
      return { p, x, z, face: a + Math.sign(lateral) * 0.14 }
    })
    // Hold a little room even on the way in and out, before the renderer's follow spring.
    for (let pass = 0; pass < 3; pass++) for (const [i, p] of targets.entries()) {
      for (let j = 0; j < i; j++) {
        const q = targets[j], dx = p.x - q.x, dz = p.z - q.z
        const d = Math.hypot(dx, dz)
        if (d >= 2.85) continue
        const angle = d ? Math.atan2(dx, dz) : hash01(p.p.id) * Math.PI * 2
        p.x += Math.sin(angle) * (2.85 - d) * w
        p.z += Math.cos(angle) * (2.85 - d) * w
      }
    }
    for (const { p, x, z, face } of targets) {
      const q = clampToRink(x, z, 1.8)
      this.offsets.set(p.id, { dx: q.x - p.x, dz: q.z - p.z, face })
    }
  }
}
