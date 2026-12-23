/**
 * RankRuler — places on one line, best on the left. On the draft board: how far
 * apart everybody has a kid, scouts by face above it, our board and the public
 * lists below. In the owner's room: his number, last season, and what you offer.
 */
import { PlayerFace } from '../PlayerFace'
import './meeting.css'

export function RankRuler(props: { ranks: ReadonlyArray<{ name: string; rank: number; faceId?: string; mark?: 'ours' | 'book' }>; ends?: readonly [string, string]; label?: string }): JSX.Element {
  const all = props.ranks.map((r) => r.rank)
  const lo = Math.max(1, Math.min(...all) - 2)
  const hi = Math.max(...all) + 2
  const at = (r: number): number => 5 + ((r - lo) / Math.max(1, hi - lo)) * 90
  // Neighbours too close to read step up a row.
  const lay = (rows: typeof props.ranks, gap: number): Array<{ r: (typeof rows)[number]; x: number; row: number }> => {
    const ends: number[] = []
    return [...rows].sort((a, b) => a.rank - b.rank).map((r) => {
      const x = at(r.rank)
      let row = ends.findIndex((e) => x - e >= gap)
      if (row < 0) { row = ends.length; ends.push(x) } else ends[row] = x
      return { r, x, row }
    })
  }
  const men = lay(props.ranks.filter((r) => !r.mark), 15)
  const marks = lay(props.ranks.filter((r) => r.mark), props.ends ? 34 : 24)
  const rows = Math.max(props.ends ? 0 : 1, ...men.map((m) => m.row + 1))
  const under = Math.max(1, ...marks.map((m) => m.row + 1))
  return (
    <div className="mt-ruler" role="img" aria-label={`${props.label ?? 'Where they have him'}: ${props.ranks.map((r) => `${r.name} ${r.rank}`).join(', ')}`} style={{ paddingTop: rows * 58, paddingBottom: under * 21 + 2 }}>
      <div className="mt-ruler-line" aria-hidden />
      <span className="mt-ruler-end" aria-hidden>{props.ends?.[0] ?? 'Earlier'}</span>
      <span className="mt-ruler-end is-late" aria-hidden>{props.ends?.[1] ?? 'Later'}</span>
      {men.map(({ r, x, row }) => (
        <div key={r.name} className="mt-ruler-man" aria-hidden style={{ left: `${x}%`, bottom: `calc(100% - ${rows * 58}px + ${row * 58}px)` }}>
          <PlayerFace faceId={r.faceId} name={r.name} size={28} />
          <b>{r.rank}</b>
          <span>{r.name.split(' ').slice(-1)[0]}</span>
        </div>
      ))}
      {marks.map(({ r, x, row }) => (
        <div key={r.name} className={`mt-ruler-mark is-${r.mark}${x < 18 ? ' at-start' : x > 82 ? ' at-end' : ''}`} aria-hidden style={{ left: `${x}%`, top: rows * 58 + 3 + row * 21 }}>{r.name} <b>{r.rank}</b></div>
      ))}
    </div>
  )
}
