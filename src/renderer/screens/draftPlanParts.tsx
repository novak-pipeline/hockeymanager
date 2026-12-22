/**
 * Small pieces the draft plan shares between the war room and the draft screen (docs/DRAFT-PLAN-DESIGN.md):
 * the spread dots (where each of our scouts has a kid) and the "whose list" chip.
 */
import './draftPlan.css'

/** Each scout's rank of a kid as dots on a short line, our board's rank as a ring. Wide = the room is split. */
export function SpreadDots(props: { ranks: number[]; ours?: number | null | undefined; width?: number }): JSX.Element | null {
  const { ranks } = props
  if (ranks.length < 2) return null
  const w = props.width ?? 64
  const all = [...ranks, ...(props.ours ? [props.ours] : [])]
  const lo = Math.min(...all)
  const hi = Math.max(...all)
  // A fixed window of at least 20 places, so a tight read looks tight and a wide one looks wide.
  const span = Math.max(20, hi - lo)
  const mid = (lo + hi) / 2
  const x = (r: number): number => 4 + ((r - (mid - span / 2)) / span) * (w - 8)
  const spreadPlaces = Math.max(...ranks) - Math.min(...ranks)
  const title = `Our scouts have him between ${Math.min(...ranks)} and ${Math.max(...ranks)}${spreadPlaces >= 15 ? ': the room is split' : ''}`
  return (
    <svg className="dp-spread" width={w} height={12} role="img" aria-label={title} data-testid="dp-spread">
      <title>{title}</title>
      <line x1={2} y1={6} x2={w - 2} y2={6} />
      {ranks.map((r, i) => <circle key={i} cx={x(r)} cy={6} r={2.6} />)}
      {props.ours ? <circle className="ours" cx={x(props.ours)} cy={6} r={4} /> : null}
    </svg>
  )
}

/** Whose list a kid came from: yours, a scout's, or only the public's. */
export function SourceChip(props: { source?: 'yours' | 'staff' | 'public' | undefined; name?: string | undefined }): JSX.Element | null {
  if (!props.source) return null
  const label = props.source === 'yours' ? 'Your list' : props.source === 'staff' ? (props.name ? `${props.name.split(' ').slice(-1)[0]}'s` : 'Scouts') : 'Public'
  const title = props.source === 'yours'
    ? 'On your own list (Watching, a pin, or your shortlist)'
    : props.source === 'staff' ? `${props.name ?? 'Our scouts'} put him on the list` : 'Only the public lists have him: none of ours has seen him'
  return <span className={`dp-src ${props.source}`} title={title}>{label}</span>
}

export function PlanInterviewChip(props: { interview?: 'impressive' | 'solid' | 'concerning' | undefined }): JSX.Element | null {
  if (props.interview === 'impressive') return <span className="dp-chip good" title="Our interview at the combine">Impressive</span>
  if (props.interview === 'concerning') return <span className="dp-chip bad" title="Our interview at the combine">Concerning</span>
  return null
}

export function CombineMark(props: { move?: 'riser' | 'faller' | undefined }): JSX.Element | null {
  if (props.move === 'riser') return <span className="dp-chip good" title="Testing at the combine moved him up">▲ Combine</span>
  if (props.move === 'faller') return <span className="dp-chip bad" title="Testing at the combine moved him down">▼ Combine</span>
  return null
}

export const ordinal = (n: number): string => {
  const v = n % 100
  return `${n}${v >= 11 && v <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}
