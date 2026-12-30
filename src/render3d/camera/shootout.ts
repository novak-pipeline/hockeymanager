/** A single axis for each approach, chosen before the result is known. */
export function tryAngle(index: number) {
  if (index === 2 || index === 7) return 'shooter'
  if (index === 5) return 'goalie'
  return (['trail', 'side', 'trail', 'net'] as const)[index % 4]!
}

export function tryCamera(angle: ReturnType<typeof tryAngle>, dir: number, x: number, z: number) {
  const gap = Math.max(0, 89 - dir * x)
  const lx = x + dir * gap * .44, lz = z * .56
  if (angle === 'net') return { px: dir * 97, py: 10, pz: -5 * dir, lx, ly: 1, lz, fov: 58 }
  if (angle === 'side') return { px: lx - dir * 7, py: 24, pz: -57, lx, ly: 1, lz, fov: 18 + .46 * gap }
  return { px: x - dir * 23, py: 16, pz: z + dir * 15, lx: x + dir * Math.min(19, gap * .5), ly: 1, lz: z * .55, fov: 38 }
}
