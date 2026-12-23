/**
 * What the GM has learned about one of his staff: how he leans, how often he
 * was right, and the last things he argued for, with how each turned out.
 */
import type { StaffNotesView } from '../../engine/career/views'
import { PlayerLink } from './NavContext'
import { fmtDate } from './format'
import '../screens/staffMeeting.css'

const WORD = { open: 'Too early to say', right: 'He had it right', wrong: 'He had it wrong', mixed: 'Too close to call' }

export function StaffNotes(props: { notes: StaffNotesView | undefined }): JSX.Element {
  const { notes } = props
  return !notes ? (
    <div className="muted">Nothing yet. When he argues for something in a meeting, it is kept here, with how it turned out.</div>
  ) : (
    <>
      <ul className="sp-reads">
        {notes.right + notes.wrong > 0 && <li>Right on {notes.right} of {notes.right + notes.wrong} calls in meetings.</li>}
        {notes.deadlineRight + notes.deadlineWrong > 0 && <li>Right on {notes.deadlineRight} of {notes.deadlineRight + notes.deadlineWrong} calls on deadline day.</li>}
        {notes.reads.map((r) => <li key={r}>{r}</li>)}
      </ul>
      {notes.calls.map((c, i) => (
        <div key={i} className="sp-call">
          <div className="sp-call-head">
            <b>{c.playerId ? <PlayerLink playerId={c.playerId} name={c.title} /> : c.title}</b>
            <span className="muted small">{fmtDate(c.date)}</span>
            <span className={`is-${c.verdict}`}>{WORD[c.verdict]}</span>
          </div>
          <div>“{c.line}”</div>
          {c.stat && <div className="muted small">Since then: {c.stat}.</div>}
        </div>
      ))}
    </>
  )
}
