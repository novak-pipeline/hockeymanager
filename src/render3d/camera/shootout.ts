/** A single axis for each approach, chosen before the result is known. */
export function tryAngle(index: number) {
  if (index === 2 || index === 7) return 'shooter'
  if (index === 5) return 'goalie'
  return (['trail', 'side', 'trail', 'net'] as const)[index % 4]!
}

export function tryCamera(angle: ReturnType<typeof tryAngle>, dir: number, x: number, z: number, hand = 1) {
  const gap = Math.max(0, 89 - dir * x)
  const lx = x + dir * gap * .44, lz = z * .56
  if (angle === 'net') return { px: dir * 98, py: 14, pz: -11 * dir, lx: x + dir * gap * .28, ly: 1, lz: z * .72, fov: 36 }
  if (angle === 'side') return { px: lx - dir * 18, py: 19, pz: 46, lx, ly: 1, lz, fov: 18 + .46 * gap }
  const close = Math.max(0, Math.min(1, (50 - gap) / 25))
  return { px: x - dir * (19 - 10 * close), py: 18 + 3 * close, pz: z + hand * dir * (19 + 5 * close), lx: x + dir * Math.min(14, gap * .47), ly: 1, lz: z * .74, fov: 40 }
}
