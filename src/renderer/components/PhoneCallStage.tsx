/**
 * One call on the Phone page (docs/PHONE.md, "The call view"): it rings with his face, you
 * pick up or let it go, a clock runs, his lines come one at a time (a click hurries him),
 * and you see him hang up. The engine owns every word; this only paces them.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { PhoneConversation } from '@engine/phone/view'
import { Icon } from './primitives'
import { Icons } from './icons'
import { Linkify } from './Linkify'
import { t } from '../i18n'

/** A breath, then about as long as it takes to say it. */
const beat = (text: string): number => Math.min(2400, 550 + text.length * 22)
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** The thread whose call fills the Phone page now. The strip stays away for that one: one phone, one Answer button. */
let onStage: string | null = null
const watchers = new Set<() => void>()
const setStage = (id: string | null): void => { onStage = id; for (const w of watchers) w() }
export const stageThread = (): string | null => onStage
export const watchStage = (w: () => void): (() => void) => { watchers.add(w); return () => { watchers.delete(w) } }

/** It is ringing on this page: not a call you let go, or one you owe him. */
export function isRinging(thread: PhoneConversation): boolean {
  return !!thread.ringing && !!thread.talk && !thread.talk.door && !thread.talk.promised && thread.msgs[thread.msgs.length - 1]?.call !== 'missed'
}

export function PhoneCallStage({ thread, face, busy, over, onTake, onLetGo, onClose, says }: {
  thread: PhoneConversation
  face: (size: number) => ReactNode
  busy: boolean
  /** The line is dead; the last words stay up until you put the phone down. */
  over: boolean
  onTake: () => void
  onLetGo: () => void
  onClose: () => void
  says: ReactNode
}): JSX.Element {
  const ringing = !over && isRinging(thread)
  const lines = thread.msgs.slice(thread.msgs.map((m) => m.call).lastIndexOf('taken') + 1).filter((m) => m.text)
  // Back on the page in the middle of a call: what was said before your last word is not said again.
  const [seen, setSeen] = useState(() => lines.map((m) => m.by === 'me').lastIndexOf(true) + 1)
  const [secs, setSecs] = useState(0)
  useEffect(() => { setStage(thread.threadId); return () => setStage(null) }, [thread.threadId])
  const boxRef = useRef<HTMLDivElement>(null)
  const next = ringing ? undefined : lines[seen]
  const talking = next !== undefined

  useEffect(() => {
    if (!next) return
    if (next.by === 'me' || next.note) { setSeen((n) => n + 1); return }
    const timer = window.setTimeout(() => setSeen((n) => n + 1), beat(next.text))
    return () => clearTimeout(timer)
  }, [next?.n, next?.text, seen])
  const ended = over && !talking
  useEffect(() => {
    if (ringing || ended) return
    const timer = window.setInterval(() => setSecs((s) => s + 1), 1000)
    return () => clearInterval(timer)
  }, [ringing, ended])
  useEffect(() => { const el = boxRef.current; if (el) el.scrollTop = el.scrollHeight }, [seen, talking])

  if (ringing) {
    return (
      <section className="phone-talk phone-stage-ring" data-testid="phone-stage">
        <div className="phone-face">{face(190)}</div>
        <div className="phone-stage-name">{thread.name}</div>
        <div className="muted">{t('phone.incoming')} · {thread.sub}</div>
        <div className="phone-stage-buttons">
          <button className="btn btn-primary" disabled={busy} onClick={onTake}><Icon size={16}><Icons.Phone /></Icon> {t('phone.answer')}</button>
          <button className="btn btn-ghost" disabled={busy} onClick={onLetGo}>{t('phone.letRing')}</button>
        </div>
      </section>
    )
  }
  const shown = lines.slice(0, seen)
  const hung = ended && [...lines].reverse().find((m) => m.by === '' && !m.note)?.act === 'hangs'
  return (
    <section className="phone-talk phone-stage" data-testid="phone-stage">
      <header className="phone-head">
        <div className={talking ? 'phone-stage-face on' : 'phone-stage-face'}>{face(92)}</div>
        <div className="phone-row-who">
          <div className="phone-stage-name">{thread.name}</div>
          <div className="muted small">{thread.sub}</div>
        </div>
        <span className={`phone-live${ended ? '' : ' on'}`}><Icon size={14}><Icons.Phone /></Icon> {t(hung ? 'phone.hungUp' : ended ? 'phone.callOver' : 'phone.onLine')} · <span className="phone-clock">{clock(secs)}</span></span>
      </header>
      <div ref={boxRef} className="phone-msgs phone-stage-lines" aria-live="polite" onClick={() => setSeen(lines.length)}>
        {shown.map((m) => (
          m.note ? <div key={m.n} className="phone-event"><Linkify text={m.text} /></div>
            : (
              <div key={m.n} className={m.by === 'me' ? 'phone-bubble-row me' : 'phone-bubble-row'}>
                {m.act && <div className="phone-act">{t(`phone.act.${m.act}`)}</div>}
                <div className="phone-bubble"><Linkify text={m.text} /></div>
              </div>
            )
        ))}
        {talking && <div className="phone-bubble-row"><div className="phone-bubble" aria-label={thread.name}>···</div></div>}
      </div>
      <footer className="phone-foot">
        {talking ? <button className="btn btn-sm btn-ghost" onClick={() => setSeen(lines.length)}>{t('phone.skip')}</button>
          : ended ? <button className="btn btn-sm btn-primary" onClick={onClose}>{t('phone.putDown')}</button>
          : says}
      </footer>
    </section>
  )
}
