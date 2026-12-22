/**
 * PersonTake — one person in the room and what he thinks: his face, his seat,
 * which side he is on, and the line itself. What the GM has learned about him
 * (his record, his lean) sits under it, quietly.
 */
import { PlayerFace } from '../PlayerFace'
import './meeting.css'

export interface MeetingPerson { name: string; title: string; faceId?: string; teamColor?: number }

export function PersonTake(props: {
  person: MeetingPerson
  text: string
  stance?: 'for' | 'against'
  /** What being for or against means here ("Pay", "Keep him"). */
  stanceLabel?: string
  /** His record so far, beside his title. */
  record?: string
  /** What the GM has learned about how he leans. */
  note?: string
  dim?: boolean
  /** Opens his page. */
  onOpen?: () => void
  /** What he adds later, or what the GM can ask him. */
  children?: React.ReactNode
}): JSX.Element {
  const { person } = props
  return (
    <div className={`mt-take${props.stance ? ` is-${props.stance}` : ''}${props.dim ? ' is-dim' : ''}`}>
      <PlayerFace faceId={person.faceId} name={person.name} size={34} teamColor={person.teamColor} />
      <div style={{ minWidth: 0 }}>
        <div className="mt-take-head">
          {props.onOpen ? <button type="button" className="player-link mt-take-name" onClick={props.onOpen}>{person.name}</button> : <b>{person.name}</b>}<span className="mt-take-who">{person.title}{props.record ? `, ${props.record}` : ''}</span>
          {props.stanceLabel && <span className="mt-take-side">{props.stanceLabel}</span>}
        </div>
        <div className="mt-take-text">{props.text}</div>
        {props.note && <div className="mt-take-note">{props.note}</div>}
        {props.children}
      </div>
    </div>
  )
}
