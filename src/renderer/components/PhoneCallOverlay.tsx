/**
 * PhoneCallOverlay — the "living phone".
 *
 * When somebody needs the GM's ear, the phone rings in a strip along the bottom of
 * the shell. The strip takes its own room (the screen above gets shorter), so it
 * never lies over a button. You answer and it shows what the caller says — only what he'd actually say — and you can
 * take it into the room (deep-links to where you respond) or hang up. Calls are
 * text only (synthesised voices were removed 2026-12-13); the ring is a soft SFX.
 * Callers ring in priority order:
 *   • the club OWNER, when he has a directive (rare, top stakes);
 *   • a rival GM with a BLOCKBUSTER trade offer (a deal touching a ≥78-OVR
 *     piece — routine offers stay in the Trades tab, only these ring); and
 *   • a PLAYER (or his agent, the owner, a reporter) with something to say.
 *
 * Two rules keep it honest, both enforced in lib/phoneCalls.ts:
 *   1. It rings only when someone is genuinely on the line. An authored dilemma
 *      that is pure narration ("Two clubs have called about him…") is a scene in
 *      your office, not a call, and stays in the inbox where its news item points.
 *   2. It shows only spoken words — never the card's narration or its UI hints.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { InboxView, OwnerRequestView } from '../../worker/protocol'
import type { StaffView, TradesView } from '@engine/career/views'
import { useClient, useScreenData } from '../hooks/useSim'
import { useNav } from './NavContext'
import { PlayerFace } from './PlayerFace'
import { Icon } from './primitives'
import { Icons } from './icons'
import { pickCall, type PhoneCall } from '../lib/phoneCalls'
import type { PhoneConversation, PhoneView } from '@engine/phone/view'
import type { PhoneLink } from '@engine/phone/types'
import { fallbackReactionLine } from '@engine/story/reactionVoice'
import { bumpRefresh, toast } from './store'
import { t, useT } from '../i18n'

const SEEN_KEY = 'hockey.phone.seen'

/** Quiet time after you put the handset down before anyone else may ring. Without
 *  it, hanging up on one caller instantly rang the next in priority order — which
 *  is how three open items turned into the phone never leaving your ear. */
const COOLDOWN_MS = 45_000

/**
 * Call ids are per-career counters (`i0`, `o1`, …) that restart from zero every
 * time you begin a new game — so a seen-set carried across careers silently
 * swallowed the new one's calls. Cleared when a career starts (see App).
 */
export function resetPhoneSeen(): void {
  try { localStorage.removeItem(SEEN_KEY) } catch { /* ignore */ }
}

/** The calls already answered or declined (the office reads it to know whether the phone rings). */
export function seenSet(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}
const LOG_KEY = 'hockey.phone.log'

/** The office's call log: the last ten calls taken or declined, newest first. */
export interface CallLogEntry { id: string; callerName: string; callerRole: string; answered: boolean; at: number }
export function readCallLog(): CallLogEntry[] {
  try { return JSON.parse(localStorage.getItem(LOG_KEY) ?? '[]') as CallLogEntry[] } catch { return [] }
}
function logCall(e: CallLogEntry): void {
  try { localStorage.setItem(LOG_KEY, JSON.stringify([e, ...readCallLog().filter((x) => x.id !== e.id)].slice(0, 10))) } catch { /* ignore */ }
}

function markSeen(id: string): void {
  const s = seenSet()
  s.add(id)
  try {
    // Keep the set bounded so it can't grow forever.
    localStorage.setItem(SEEN_KEY, JSON.stringify([...s].slice(-200)))
  } catch { /* ignore */ }
}

/** A gentle two-note "brring" via WebAudio — no asset, deliberately soft and
 *  short (a few rings, then silence) so it signals without nagging. Returns a
 *  stop function to call on answer / dismiss / unmount. */
function playPhoneRing(): () => void {
  let ctx: AudioContext | null = null
  const timers: number[] = []
  let stopped = false
  try {
    const AC = window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AC) return () => {}
    ctx = new AC()
    void ctx.resume?.()
  } catch { return () => {} }
  const c = ctx
  const ringOnce = (): void => {
    if (stopped || c.state === 'closed') return
    const at = c.currentTime + 0.01
    for (const [t, freq] of [[0, 660], [0.16, 520]] as const) {
      const osc = c.createOscillator()
      const gain = c.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      const start = at + t
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(0.1, start + 0.02) // soft peak
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22)
      osc.connect(gain).connect(c.destination)
      osc.start(start)
      osc.stop(start + 0.25)
    }
  }
  for (let i = 0; i < 3; i++) timers.push(window.setTimeout(ringOnce, i * 1700))
  return () => {
    stopped = true
    for (const id of timers) clearTimeout(id)
    try { void c.close() } catch { /* ignore */ }
  }
}

/**
 * Loop audit F4: never more than one modal layer. `hold` is set by the shell
 * while something else already owns the GM's attention (an open scene room,
 * the processing overlay, a press conference): the call waits, it is not lost.
 * `onLive` tells the shell when a call is on screen, so a presser waits too.
 */
export function PhoneCallOverlay(props: { hold?: boolean; onLive?: (live: boolean) => void; onDone?: (acted: boolean) => void; /** The office fills the window: the strip floats over its foot. */ floating?: boolean } = {}): JSX.Element | null {
  const client = useClient()
  const nav = useNav()
  const atTradeDesk = nav.screen === 'trades' || nav.screen === 'deadlineDay'
  const { data: inbox } = useScreenData<InboxView>(
    () => client.getInbox(),
    (r) => (r.type === 'inbox' ? r.inbox : null),
  )
  const { data: ownerReq } = useScreenData<OwnerRequestView | null>(
    () => client.getOwnerRequest(),
    (r) => (r.type === 'ownerRequest' ? r.ownerRequest : null),
  )
  const { data: staff } = useScreenData<StaffView>(
    () => client.getTeamStaff(),
    (r) => (r.type === 'teamStaff' ? r.staff : null),
  )
  const { data: trades } = useScreenData<TradesView>(
    () => client.getTrades(),
    (r) => (r.type === 'trades' ? r.trades : null),
  )
  const { data: phone } = useScreenData<PhoneView>(
    () => client.getPhone(),
    (r) => (r.type === 'phone' ? r.phone : null),
  )
  useT()
  // The line is open: this caller stays on the strip until somebody hangs up, whatever refreshes behind it.
  const [line, setLine] = useState<OpenLine | null>(null)
  const [busy, setBusy] = useState(false)
  const [dismissed, setDismissed] = useState<string[]>([])
  // Bumped when the cooldown expires so the next caller can come through.
  const [, setCooldownTick] = useState(0)
  const quietUntil = useRef(0)

  const call = useMemo<PhoneCall | null>(() => {
    const seen = seenSet()
    for (const id of dismissed) seen.add(id)
    return pickCall({ ownerReq: ownerReq ?? null, trades, inbox, staff, phone, seen, atTradeDesk })
  }, [inbox, ownerReq, staff, trades, phone, dismissed, atTradeDesk])

  // An offer the GM has read on the desk has been put to him: its call never
  // rings afterwards either (that was the duplicate on top of the open scene).
  useEffect(() => {
    if (!atTradeDesk) return
    for (const o of trades?.incoming ?? []) markSeen(`trade:${o.offerId}`)
  }, [atTradeDesk, trades])
  // The same for the board's offer once its own screen is open.
  const boardId = nav.screen === 'gmCareer' ? phone?.board?.id : undefined
  useEffect(() => { if (boardId) markSeen(boardId) }, [boardId])

  // Hold the line for the cooldown after a hang-up, then re-check.
  const now = Date.now()
  const quiet = now < quietUntil.current
  useEffect(() => {
    if (!quiet) return
    const t = window.setTimeout(() => setCooldownTick((n) => n + 1), quietUntil.current - Date.now() + 50)
    return () => clearTimeout(t)
  }, [quiet])

  const live = line ? line.call : quiet || props.hold ? null : call
  const onLive = props.onLive
  const isLive = live !== null
  useEffect(() => { onLive?.(isLive) }, [onLive, isLive])

  // Ring while it's unanswered.
  const ringStopRef = useRef<(() => void) | null>(null)
  const answered = line !== null
  useEffect(() => {
    ringStopRef.current?.()
    if (!live || answered) { ringStopRef.current = null; return }
    ringStopRef.current = playPhoneRing()
    return () => { ringStopRef.current?.(); ringStopRef.current = null }
  }, [live?.id, answered])

  // Keep the last thing said in view.
  const talkRef = useRef<HTMLDivElement>(null)
  useEffect(() => { const el = talkRef.current; if (el) el.scrollTop = el.scrollHeight }, [line])

  if (!live) return null

  const answer = async (): Promise<void> => {
    if (live.talkId) {
      const r = await client.phoneCall(live.talkId, 'take')
      if (r.type === 'phoneThread' && r.thread) setLine({ call: live, ...onTheLine(r.thread) })
      return
    }
    setLine({
      call: live, said: [{ me: false, text: live.spoken }],
      options: live.owner ? [{ id: 'yes', label: t('phone.ownerYes') }, { id: 'no', label: t('phone.ownerNo') }] : live.options ?? [],
    })
  }

  const reply = async (o: { id: string; label: string }): Promise<void> => {
    if (!line || busy) return
    setBusy(true)
    const add = (more: Said[], options: OpenLine['options']): void => setLine({ ...line, said: [...line.said, { me: true, text: o.label }, ...more], options })
    if (line.talkId) {
      const r = await client.phoneAnswer(line.talkId, o.id)
      if (r.type === 'phoneThread' && r.thread) setLine({ call: line.call, ...onTheLine(r.thread) })
    } else if (live.owner) {
      const r = await client.respondOwnerRequest(o.id === 'yes')
      if (r.type === 'error') toast(r.message ?? '', 'error')
      else add([{ me: false, text: r.type === 'ok' && r.note ? r.note : t(o.id === 'yes' ? 'phone.ownerGlad' : 'phone.ownerNoted'), note: r.type === 'ok' && !!r.note }], [])
    } else if (live.interactionId) {
      const r = await client.respondToInteraction(live.interactionId, o.id)
      if (r.type === 'error') toast(r.message ?? '', 'error')
      else {
        const spoken = r.type === 'ok' && r.reaction ? fallbackReactionLine(r.reaction) : ''
        const note = r.type === 'ok' ? r.note ?? '' : ''
        // A talk that goes on (a retiring man you asked to stay): the same call, the next question.
        const box = await client.getInbox()
        const still = box.type === 'inbox' ? box.inbox.interactions?.find((x) => x.id === live.interactionId) : undefined
        const own = `${live.callerName}: `
        add([
          ...(spoken ? [{ me: false, text: spoken }] : []),
          ...(note ? [note.startsWith(own) ? { me: false, text: note.slice(own.length).replace(/^["“]|["”]$/g, '') } : { me: false, text: note, note: true }] : []),
        ], still ? still.options.map((x) => ({ id: x.id, label: x.label })) : [])
      }
    }
    setBusy(false)
    bumpRefresh()
  }

  const hangUp = (act?: PhoneLink | 'go'): void => {
    markSeen(live.id)
    logCall({ id: live.id, callerName: live.callerName, callerRole: live.callerRole, answered, at: Date.now() })
    if (live.talkId && !answered) void client.phoneCall(live.talkId, 'letGo').then(() => bumpRefresh())
    if (line?.threadId) void client.phoneRead(line.threadId).then(() => bumpRefresh())
    setLine(null)
    setDismissed((d) => [...d, live.id])
    quietUntil.current = Date.now() + COOLDOWN_MS
    if (act === 'go') nav.navigate(live.actionTarget)
    else if (act) openPhoneLink(nav, act)
    props.onDone?.(act !== undefined)
  }

  const canSay = line?.options ?? []
  return (
    <div className={`phone-strip phone-card${answered ? ' phone-strip-talk' : ' phone-ringing'}${props.floating ? ' phone-strip-floating' : ''}`} data-testid="phone-call">
      <div className={answered ? '' : 'phone-face'}>
        <PlayerFace faceId={live.faceId} name={live.callerName} size={44} />
      </div>
      <div className="phone-strip-who">
        <div className="phone-strip-name">{live.callerName}</div>
        <div className="muted small">
          {answered
            ? `${live.callerRole} · ${canSay.length > 0 ? t('phone.onLine') : t('phone.callOver')}`
            : <><Icon size={14}><Icons.Phone /></Icon> {t('phone.incoming')} · {live.callerRole}</>}
        </div>
      </div>
      {line ? (
        <div className="phone-strip-call">
          <div ref={talkRef} className="phone-strip-lines" aria-live="polite">
            {line.said.map((m, i) => <div key={i} className={m.note ? 'phone-line-note' : m.me ? 'phone-line-me' : 'phone-line'}>{m.text}</div>)}
          </div>
          {canSay.length > 0 && (
            <div className="phone-strip-say">
              {canSay.map((o) => <button key={o.id} className="btn btn-sm" disabled={busy} onClick={() => void reply(o)}>{o.label}</button>)}
            </div>
          )}
        </div>
      ) : <div style={{ flex: 1 }} />}
      <div className="phone-strip-actions">
        {line ? (
          <>
            {line.link && canSay.length === 0 && <button className="btn btn-sm btn-primary" onClick={() => hangUp(line.link)}>{line.link.label}</button>}
            {!line.talkId && !live.interactionId && canSay.length === 0 && live.actionLabel && !live.owner && <button className="btn btn-sm btn-primary" onClick={() => hangUp('go')}>{live.actionLabel}</button>}
            <button className="btn btn-sm btn-ghost" onClick={() => hangUp()}>{canSay.length > 0 ? t('phone.later') : t('phone.hangUp')}</button>
          </>
        ) : (
          <>
            <button className="btn btn-sm btn-primary" onClick={() => void answer()}>{t('phone.answer')}</button>
            <button className="btn btn-sm btn-ghost" onClick={() => hangUp()}>{t('phone.letRing')}</button>
          </>
        )}
      </div>
    </div>
  )
}

interface Said { me: boolean; text: string; note?: boolean }
interface OpenLine { call: PhoneCall; said: Said[]; options: Array<{ id: string; label: string }>; talkId?: string; threadId?: string; link?: PhoneLink }

/** The part of the thread that belongs to the call on the line. */
function onTheLine(c: PhoneConversation): Omit<OpenLine, 'call'> {
  const from = c.msgs.map((m) => m.call).lastIndexOf('taken')
  return {
    said: c.msgs.slice(from + 1).filter((m) => m.text).map((m) => ({ me: m.by === 'me', text: m.text, ...(m.note ? { note: true } : {}) })),
    options: c.options.map((o) => ({ id: o.id, label: o.text })), threadId: c.threadId,
    ...(c.talkId ? { talkId: c.talkId } : {}), ...(c.link ? { link: c.link } : {}),
  }
}

export function openPhoneLink(nav: ReturnType<typeof useNav>, l: PhoneLink): void {
  nav.navigate(l.screen, { ...(l.playerId ? { playerId: l.playerId } : {}), ...(l.teamId ? { teamId: l.teamId } : {}) })
}
