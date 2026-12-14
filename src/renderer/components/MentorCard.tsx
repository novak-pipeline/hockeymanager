/**
 * The first-season mentor's note (docs/MENTOR.md): one short card from the
 * assistant GM in the bottom-right corner, at the moment something first
 * matters. Never modal, never a gate: the Continue button does not know it is
 * there. "Show me" opens the screen it is about and leaves the note up so the
 * GM can read it beside the screen; "Got it" files it. Several notes due on
 * one day queue ("1 of 3"). "Turn off" switches the mentor off (Settings can
 * switch it back on).
 */
import { useState } from 'react'
import type { MentorView } from '../../engine/career/mentor'
import { useClient } from '../hooks/useSim'
import { useNav, type NavParams, type ScreenId } from './NavContext'
import { Icon } from './primitives'
import { Icons } from './icons'
import { bumpRefresh } from './store'

export function MentorCard(props: { mentor: MentorView | undefined; hidden?: boolean }): JSX.Element | null {
  const client = useClient()
  const nav = useNav()
  const [busy, setBusy] = useState(false)
  const tips = props.mentor?.tips ?? []
  const tip = tips[0]
  if (!tip || props.hidden) return null

  const dismiss = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    try { await client.dismissMentorTip(tip.id); bumpRefresh() } finally { setBusy(false) }
  }
  const turnOff = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    try { await client.setMentorEnabled(false); bumpRefresh() } finally { setBusy(false) }
  }
  const showMe = tip.showMe
  const onShowMe = (): void => {
    if (!showMe) return
    nav.navigate(showMe.screen as ScreenId, (showMe.params ?? {}) as NavParams)
  }

  return (
    <aside className="mentor-card" role="complementary" aria-label={`Note from ${tip.speaker}, assistant GM`} data-mentor-tip={tip.id}>
      <header className="mentor-card-head">
        <span className="mentor-card-badge" aria-hidden><Icon size={14}><Icons.Briefcase /></Icon></span>
        <span className="mentor-card-who">
          <span className="mentor-card-name">{tip.speaker}</span>
          <span className="mentor-card-role">Assistant GM</span>
        </span>
        {tips.length > 1 && <span className="mentor-card-count">1 of {tips.length}</span>}
      </header>
      <div className="mentor-card-title">{tip.title}</div>
      <p className="mentor-card-body">{tip.body}</p>
      <footer className="mentor-card-actions">
        {showMe && (
          <button className="btn btn-sm mentor-card-show" onClick={onShowMe} disabled={busy}>
            {showMe.label} <Icon size={14}><Icons.ChevronRight /></Icon>
          </button>
        )}
        <button className="btn btn-primary btn-sm" onClick={() => void dismiss()} disabled={busy}>
          {tips.length > 1 ? 'Got it, next' : 'Got it'}
        </button>
        <button className="mentor-card-off" onClick={() => void turnOff()} disabled={busy} title="Switch the first-season notes off. Settings can switch them back on.">
          Turn off notes
        </button>
      </footer>
    </aside>
  )
}
