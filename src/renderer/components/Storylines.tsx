/**
 * Off-ice storylines (docs/STORYLINES.md) as a list: the dashboard's live
 * threads (compact: the latest beat of each) and a player's own on his
 * profile (full: every beat, the answer, how it ended). A story waiting on
 * the GM links to the inbox, where the scene is answered.
 */
import type { StorylineView } from '../../engine/story/storylines'
import { fmtDate } from './format'
import { useNav } from './NavContext'

export function StorylineList(props: { items: StorylineView[]; compact?: boolean; max?: number }): JSX.Element {
  const nav = useNav()
  const items = props.items.slice(0, props.max ?? props.items.length)
  return (
    <div className="sl-list">
      {items.map((s) => {
        const latest = s.beats[s.beats.length - 1]
        const beats = props.compact ? (latest ? [latest] : []) : s.beats
        return (
          <div key={s.id} className={`sl-item ${s.awaitingAnswer ? 'awaiting' : s.status}`} data-storyline={s.kind}>
            <div className="sl-head">
              <span
                className="sl-title"
                role="link"
                tabIndex={0}
                style={{ cursor: 'pointer' }}
                onClick={() => s.players[0] && nav.navigate('player', { playerId: s.players[0].playerId })}
                onKeyDown={(e) => { if (e.key === 'Enter' && s.players[0]) nav.navigate('player', { playerId: s.players[0].playerId }) }}
              >
                {s.title}
              </span>
              <span className="sl-label">{s.label}</span>
            </div>
            {beats.map((b, i) => (
              <div key={i} className="sl-beat" style={props.compact ? { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } : undefined}>
                <span className="sl-beat-date">{fmtDate(b.date)}</span>
                {props.compact ? b.headline : <><strong style={{ color: 'var(--text)', fontWeight: 600 }}>{b.headline}.</strong> {b.text}</>}
              </div>
            ))}
            {s.awaitingAnswer && (
              <div className="sl-answer">
                <button className="btn btn-sm" onClick={() => nav.navigate('phone', s.threadId ? { threadId: s.threadId } : undefined)}>Waiting on your answer</button>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
