/** Highlights so far: everything the bar has revealed, newest first, and the way to My Replays. */
import { isMinor, MARK, type PlaybackMark } from '../../../render2d/playback/marks'
import { MarkIcon } from './MarkIcon'
import { markText } from './markText'

export function EventList({ marks, names, abbrs, inks, onPick, onReplays }: {
  marks: readonly PlaybackMark[]
  names: Record<string, string>
  abbrs: { home: string; away: string }
  inks: { home: string; away: string }
  onPick(from: number): void
  onReplays(): void
}): JSX.Element {
  const list = marks.filter((m) => m.kind !== 'period').slice().reverse()
  return (
    <>
      <h4>Highlights so far</h4>
      {list.length === 0 ? <p className="pb-note">Goals, penalties, big hits and big saves are listed here once you have seen them.</p> : (
        <div className="pb-list">
          {list.map((m) => {
            const t = markText(m, names, abbrs)
            return (
              <button key={m.id} type="button" onClick={() => onPick(Math.max(0, m.t - MARK.leadS[m.kind]))} style={isMinor(m.kind) ? { opacity: 0.85 } : undefined}>
                <span style={m.side ? { color: inks[m.side] } : undefined}><MarkIcon kind={m.kind} size={15} /></span>
                <span>{t.title}{t.detail && <small>{t.detail}</small>}</span>
                <em>{t.when}</em>
              </button>
            )
          })}
        </div>
      )}
      <button type="button" className="btn btn-sm" onClick={onReplays}>My Replays</button>
    </>
  )
}
