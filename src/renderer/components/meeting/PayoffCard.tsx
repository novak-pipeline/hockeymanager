/**
 * PayoffCard — a call coming back: what the GM decided, what happened, and who
 * in the room has something to say about it.
 */
import './meeting.css'

export function PayoffCard(props: {
  title: React.ReactNode
  when?: string
  /** Did the results favour his side? Absent while it is still open. */
  verdict?: 'right' | 'wrong' | 'mixed'
  children?: React.ReactNode
  said?: Array<{ name: string; text: string }>
}): JSX.Element {
  const v = props.verdict
  return (
    <div className={`mt-payoff${v && v !== 'mixed' ? ` is-${v}` : ''}`}>
      <div className="mt-payoff-head"><b>{props.title}</b>{props.when && <span className="mt-payoff-when">{props.when}</span>}</div>
      {props.children}
      {props.said?.map((s, i) => <div key={i} className="mt-payoff-said"><b>{s.name}:</b> “{s.text}”</div>)}
    </div>
  )
}
