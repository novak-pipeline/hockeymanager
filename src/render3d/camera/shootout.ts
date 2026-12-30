/** A single axis for each approach, chosen before the result is known. */
export function tryAngle(index: number) {
  if (index === 2 || index === 7) return 'shooter'
  if (index === 5) return 'goalie'
  return (['trail', 'side', 'trail', 'net'] as const)[index % 4]!
}

export function tryCamera(angle: ReturnType<typeof tryAngle>, dir: number, x: number, z: number, hand = 1) {
  const gap = Math.max(0, 89 - dir * x)
  const lx = x + dir * gap * .44, lz = z * .56
  const near = Math.max(0, Math.min(1, (29 - gap) / 18))
  // Bisect the sight lines to the goal line and the shooter, including long releases.
  if (angle === 'net') {
    const depth = 15 - near * 4
    const pitch = (Math.atan2(depth, 9) + Math.atan2(depth, gap + 9)) / 2
    return { px: dir * 98, py: depth + 1, pz: -7 * dir, lx: dir * (98 - depth / Math.tan(pitch)),
      ly: 1, lz: z * .32, fov: 68 - near * 23 }
  }
  if (angle === 'side') return { px: lx - dir * 18, py: 19, pz: 46, lx, ly: 1, lz, fov: 18 + .46 * gap }
  const close = Math.max(0, Math.min(1, (50 - gap) / 25))
  return { px: x - dir * (19 - 10 * close), py: 18 - 4 * close, pz: z + hand * dir * (19 - 8 * close), lx: x + dir * Math.min(14, gap * .47), ly: 1, lz: z * (.74 - .27 * near), fov: 40 + near * 4 }
}
