/** Round other people: where a man climbs over the boards beside the others who are at them. Pure math. */

/** Where along the boards he climbs over: as near `x` as leaves `apart` ft to everybody else who is at them. */
export function doorSpot(x: number, taken: readonly number[], apart: number): number {
  const free = (at: number): boolean => taken.every((q) => Math.abs(q - at) >= apart - 1e-6)
  if (free(x)) return x
  return taken.flatMap((q) => [q - apart, q + apart]).filter(free).sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0] ?? x
}
