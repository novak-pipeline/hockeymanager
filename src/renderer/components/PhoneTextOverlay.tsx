/**
 * PhoneTextOverlay — a text thread on the living phone.
 *
 * Ask a rival GM about one of his men and he texts back; shop one of your own
 * and your assistant GM texts what the league said. Same corner of the screen
 * and the same card as an incoming call (PhoneCallOverlay), because it is the
 * same phone: his face and name at the top, your messages on the right, his on
 * the left, and when he has named a price a button that loads exactly that
 * package into the trade builder.
 *
 * The overlay draws; it decides nothing. Every word and every asset id comes
 * from the engine (`askAboutPlayer`, `shopPlayerAround`).
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useNav } from './NavContext'
import { PlayerFace } from './PlayerFace'
import { Icon } from './primitives'
import { Icons } from './icons'
import { closePhoneTexts, currentPhoneTexts, subscribePhoneTexts } from '../lib/phoneTexts'

/** How long he "types" before a fresh reply lands. */
const TYPING_MS = 900

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function dayLabel(iso: string): string {
  const [, m, d] = iso.split('-')
  const mi = parseInt(m ?? '', 10)
  return Number.isFinite(mi) && mi >= 1 && mi <= 12 ? `${MONTHS[mi - 1]} ${parseInt(d ?? '1', 10)}` : iso
}

export function PhoneTextOverlay(props: { onLive?: (live: boolean) => void } = {}): JSX.Element | null {
  const open = useSyncExternalStore(subscribePhoneTexts, currentPhoneTexts, currentPhoneTexts)
  const nav = useNav()
  const [typing, setTyping] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)

  const onLive = props.onLive
  const isOpen = open !== null
  useEffect(() => { onLive?.(isOpen) }, [onLive, isOpen])

  // A fresh question: he types for a beat, then the reply lands.
  useEffect(() => {
    if (!open?.fresh) { setTyping(false); return }
    setTyping(true)
    const t = window.setTimeout(() => setTyping(false), TYPING_MS)
    return () => clearTimeout(t)
  }, [open?.nonce, open?.fresh])

  // Keep the newest message in view.
  useEffect(() => {
    const el = bodyRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [open?.nonce, typing])

  if (!open) return null
  const { thread } = open
  const shown = typing ? thread.messages.slice(0, -1) : thread.messages
  const offer = typing ? undefined : thread.offer

  const build = (o: { givePlayerIds: string[]; givePickIds: string[] }): void => {
    if (!offer) return
    closePhoneTexts()
    nav.navigate('trades', {
      playerId: offer.playerId,
      teamId: thread.teamId,
      ...(o.givePlayerIds.length > 0 ? { give: o.givePlayerIds.join(',') } : {}),
      ...(o.givePickIds.length > 0 ? { givePicks: o.givePickIds.join(',') } : {}),
    })
  }

  let lastDay = ''
  return (
    <div style={OVERLAY} data-testid="phone-texts">
      <div style={CARD}>
        <div className="row" style={{ gap: 10, alignItems: 'center' }}>
          <PlayerFace name={thread.gmName} size={40} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 800 }}>{thread.gmName}</div>
            <div className="muted" style={{ fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              <Icon size={14}><Icons.Phone /></Icon> {thread.teamName}{thread.gmStyle ? ` · ${thread.gmStyle}` : ''}
            </div>
          </div>
          <button className="btn btn-sm btn-ghost" title="Put the phone down" onClick={() => closePhoneTexts()}>
            <Icon size={14}><Icons.Close /></Icon>
          </button>
        </div>

        <div ref={bodyRef} style={BODY}>
          {shown.map((m, i) => {
            const day = dayLabel(m.dateISO)
            const stamp = day !== lastDay
            lastDay = day
            return (
              <div key={i}>
                {stamp && <div className="muted" style={{ fontSize: 10.5, textAlign: 'center', margin: '6px 0 4px' }}>{day}</div>}
                <div style={{ display: 'flex', justifyContent: m.from === 'me' ? 'flex-end' : 'flex-start', marginBottom: 6 }}>
                  <div style={m.from === 'me' ? BUBBLE_ME : BUBBLE_THEM}>{m.text}</div>
                </div>
              </div>
            )
          })}
          {typing && (
            <div style={{ display: 'flex', justifyContent: 'flex-start', marginBottom: 6 }}>
              <div style={{ ...BUBBLE_THEM, letterSpacing: 2 }} aria-label={`${thread.gmName} is typing`}>···</div>
            </div>
          )}
        </div>

        {!typing && thread.action && (
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <button
              className="btn btn-sm btn-primary"
              onClick={() => { const a = thread.action!; closePhoneTexts(); nav.navigate(a.screen) }}
            >
              {thread.action.label}
            </button>
          </div>
        )}
        {offer && (
          <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            {offer.options.map((o, i) => (
              <button
                key={i}
                className={i === 0 ? 'btn btn-sm btn-primary' : 'btn btn-sm'}
                title={`Opens the trade builder with ${o.label} offered for ${offer.playerName}`}
                onClick={() => build(o)}
              >
                {offer.options.length === 1 ? 'Build that offer' : `Offer ${o.label}`}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// The same corner and the same card as an incoming call: it is the same phone.
const OVERLAY: React.CSSProperties = { position: 'fixed', right: 20, bottom: 20, zIndex: 900 }
const CARD: React.CSSProperties = {
  width: 340,
  background: 'linear-gradient(180deg, var(--panel, #161a24) 0%, var(--bg1, #0f121a) 100%)',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: 18,
  padding: '14px 14px 12px',
  boxShadow: '0 18px 50px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.06)',
}
const BODY: React.CSSProperties = { marginTop: 10, maxHeight: 300, overflowY: 'auto', paddingRight: 2 }
const BUBBLE: React.CSSProperties = { maxWidth: '84%', padding: '7px 10px', fontSize: 13, lineHeight: 1.45, borderRadius: 14, whiteSpace: 'pre-wrap' }
const BUBBLE_ME: React.CSSProperties = { ...BUBBLE, background: 'var(--accent, #f5b301)', color: '#111', borderBottomRightRadius: 4 }
const BUBBLE_THEM: React.CSSProperties = { ...BUBBLE, background: 'rgba(255,255,255,0.08)', borderBottomLeftRadius: 4 }
