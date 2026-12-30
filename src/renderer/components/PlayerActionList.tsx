import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import type { ListAct, ListPurpose, WorkerResponse } from '../../worker/protocol'
import type { PracticeFocus } from '../../engine/league/practice'
import { useClient } from '../hooks/useSim'
import { useNav } from './NavContext'
import { toast, bumpRefresh } from './store'
import { openPhoneTexts } from '../lib/phoneTexts'
import { askChoice, askText } from './ChoiceDialog'
import { fmtMoney } from './format'
import { Icon } from './primitives'
import { Icons } from './icons'
import {
  buildPlayerActions,
  FOCUS_OPTIONS,
  MEETING_TOPICS,
  SQUAD_OPTIONS,
  TRADE_OPTIONS,
  type PlayerAction,
  type PlayerActionGroup,
  type PlayerActionSubject,
  type PlayerSubmenu,
} from './playerActions'

/**
 * The player action menu body: one shared list (playerActions.ts) rendered
 * as a keyboard-navigable menu, with the handlers that run each move. Used by
 * the right-click PlayerActionMenu and the profile's Actions button.
 *
 * Keys: ↑/↓ move, Home/End jump, → or Enter opens a submenu, ← goes back,
 * Esc goes back or closes.
 */
export interface PlayerActionListProps {
  subject: PlayerActionSubject
  onProfile: boolean
  initialSub?: PlayerSubmenu | null
  onClose: () => void
  /** Called after a move lands (refetch the profile). */
  onChanged?: () => void
  onViewContract?: () => void
  onCompare?: () => void
}

const GROUP_LABEL: Record<PlayerActionGroup, string> = {
  view: 'Player',
  contract: 'Contract',
  trade: 'Trade',
  roster: 'Roster',
  scouting: 'Staff & scouting',
  staff: 'Staff',
}

const SUB_TITLE: Record<PlayerSubmenu, string> = {
  squad: 'Squad role',
  trade: 'Trade status',
  focus: 'Training focus',
  meeting: 'Raise at staff meeting',
  scout: 'Send a scout',
  staffJob: 'Offer a staff job',
  list: 'Add to list',
}

export function PlayerActionList(props: PlayerActionListProps): JSX.Element {
  const { subject: p, onClose } = props
  const client = useClient()
  const nav = useNav()
  const ref = useRef<HTMLDivElement>(null)
  const [sub, setSub] = useState<PlayerSubmenu | null>(props.initialSub ?? null)
  const [busy, setBusy] = useState(false)
  const [scouts, setScouts] = useState<Array<{ scoutId: string; name: string; rating: number }> | null>(null)

  const [lists, setLists] = useState<Array<{ id: string; name: string; purpose: ListPurpose; on: boolean; exists: boolean }> | null>(null)

  const actions = buildPlayerActions(p, { onProfile: props.onProfile })
  const f = p.actionFacts

  // Focus the first item whenever the view (root / a submenu) changes.
  useEffect(() => {
    const first = ref.current?.querySelector<HTMLElement>('[role^="menuitem"]')
    first?.focus()
  }, [sub, scouts, lists])

  // Scouts load on demand for the "Send a scout" submenu.
  useEffect(() => {
    if (sub !== 'scout' || scouts !== null) return
    let live = true
    void client.getScouting().then((res) => {
      if (!live) return
      setScouts(res.type === 'scouting' ? res.scouting.scouts.map((s) => ({ scoutId: s.scoutId, name: s.name, rating: s.rating })) : [])
    })
    return () => { live = false }
  }, [sub, scouts, client])

  // So do the lists he can go on.
  useEffect(() => {
    if (sub !== 'list' || lists !== null) return
    let live = true
    void client.getListMenu(p.playerId).then((res) => { if (live) setLists(res.type === 'listMenu' ? res.listMenu : []) })
    return () => { live = false }
  }, [sub, lists, client])

  /** Put him on a list or take him off, starting the list if it is not there yet. */
  async function setList(a: ListAct, okMsg: string): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const res = await client.listAct(a)
      if (res.type === 'error') toast(res.message, 'error')
      else if (res.type === 'listActed') {
        toast(res.message ?? (res.ok ? okMsg : 'That didn\'t go through.'), res.ok ? 'success' : 'error')
        if (res.ok) { bumpRefresh(); props.onChanged?.() }
      }
    } finally { setBusy(false); onClose() }
  }

  async function run(fn: () => Promise<WorkerResponse>, okMsg?: string): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const res = await fn()
      if (res.type === 'error') toast(res.message ?? 'That didn\'t go through.', 'error')
      else if (res.type === 'leadership' && !res.ok) toast(res.message ?? 'That didn\'t go through.', 'error')
      else {
        const note = res.type === 'ok' ? res.note : undefined
        if (note) toast(note, 'success')
        else if (okMsg) toast(okMsg, 'success')
        bumpRefresh()
        props.onChanged?.()
      }
    } finally { setBusy(false); onClose() }
  }

  function go(screen: Parameters<typeof nav.navigate>[0], params: Parameters<typeof nav.navigate>[1]): void {
    onClose()
    nav.navigate(screen, params)
  }

  /** Hire him through the same staff routes the Job Market uses. A job with a
   *  man in it asks first: the GM is the only one who changes his staff. */
  async function offerJob(role: NonNullable<PlayerActionSubject['retiree']>['roles'][number]): Promise<void> {
    if (busy) return
    if (role.replaces !== undefined) {
      onClose()
      const ok = await askChoice({
        title: `Hire ${p.name} as ${role.label.toLowerCase()}?`,
        body: `${role.replaces} loses the job.`,
        confirmLabel: 'Hire him', cancelLabel: 'Keep the staff as it is',
      })
      if (!ok) return
    }
    const res = await client.hireRetiree(p.playerId, role.role)
    if (res.type === 'coachHireResult') {
      toast(res.message, res.ok ? 'success' : 'error')
      if (res.ok) { bumpRefresh(); props.onChanged?.() }
    } else if (res.type === 'error') toast(res.message, 'error')
    onClose()
  }

  async function act(a: PlayerAction): Promise<void> {
    if (a.disabledReason || busy) return
    if (a.submenu) { setSub(a.submenu); return }
    const id = p.playerId
    const name = p.name
    switch (a.id) {
      case 'viewProfile': return go('player', { playerId: id })
      case 'viewContract': onClose(); props.onViewContract?.(); return
      case 'compare': onClose(); props.onCompare?.(); return
      case 'phoneHim': return go('phone', { threadId: `player:${id}` })
      case 'callOldPlayer': {
        const r = await client.callOldPlayer(id)
        if (r.type === 'phoneThread' && r.thread) { bumpRefresh(); return go('phone', { threadId: r.thread.threadId }) }
        if (r.type === 'error') toast(r.message, 'error')
        onClose()
        return
      }
      case 'contract': return go('negotiation', { playerId: id })
      case 'campInvite': {
        if (busy) return
        setBusy(true)
        try {
          const res = await client.toggleCampInvite(id)
          if (res.type === 'campInviteResult') {
            if (!res.ok) toast(res.message ?? 'That didn\'t go through.', 'error')
            else {
              toast(res.message ?? (res.invited ? `${name} is invited to camp.` : `${name} is off the camp list.`), 'success')
              bumpRefresh()
              props.onChanged?.()
            }
          } else if (res.type === 'error') toast(res.message, 'error')
        } finally { setBusy(false); onClose() }
        return
      }
      case 'elcLeave': return run(() => client.setProspectLeftUnsigned(id, !f?.entryLevel?.leftUnsigned))
      case 'shopTrade': return go('trades', { playerId: id })
      case 'makeOffer': return go('trades', { playerId: id, ...(f?.tradePartnerId ? { teamId: f.tradePartnerId } : {}) })
      case 'buyout': {
        const per = f?.buyoutDeadCapPerYear
        const yrs = f?.buyoutDeadCapYears
        const body = per !== undefined && yrs !== undefined
          ? `He becomes a free agent. ${fmtMoney(per)} of dead cap sits on your books for each of the next ${yrs} seasons. A buyout can't be undone.`
          : 'He becomes a free agent and part of his deal stays on your cap as dead money. A buyout can\'t be undone.'
        onClose()
        if (!(await askChoice({ title: `Buy out ${name}?`, body, confirmLabel: 'Buy him out', cancelLabel: 'Keep him', danger: true }))) return
        const res = await client.buyoutPlayer(id)
        if (res.type === 'error') toast(res.message, 'error')
        else { toast(res.type === 'ok' && res.note ? res.note : `${name} bought out.`, 'success'); bumpRefresh(); props.onChanged?.() }
        return
      }
      case 'shopAround': {
        if (busy) return
        setBusy(true)
        try {
          const res = await client.shopAround(id)
          if (res.type === 'tradeTexts') { openPhoneTexts(res.thread); bumpRefresh(); props.onChanged?.() }
          else if (res.type === 'error') toast(res.message, 'error')
        } finally { setBusy(false); onClose() }
        return
      }
      case 'askAbout': {
        if (busy) return
        setBusy(true)
        try {
          const res = await client.askAboutPlayer(id)
          if (res.type === 'tradeTexts') { openPhoneTexts(res.thread); bumpRefresh() }
          else if (res.type === 'error') toast(res.message, 'error')
        } finally { setBusy(false); onClose() }
        return
      }
      case 'askNtcWaive': {
        if (busy) return
        setBusy(true)
        try {
          const res = await client.askAgentWaiveNtc(id)
          if (res.type === 'ntcNegotiation') {
            toast(res.message, res.verdict === 'granted' ? 'success' : res.verdict === 'refused' ? 'error' : 'info')
            bumpRefresh(); props.onChanged?.()
          } else if (res.type === 'error') toast(res.message, 'error')
        } finally { setBusy(false); onClose() }
        return
      }
      case 'sendLower': return run(() => client.sendLower(id), `${name} sent to ${f?.lowerFarm?.club ?? 'the club below'}.`)
      case 'recallLower': return run(() => client.recallLower(id), `${name} is back on the farm.`)
      case 'recall': return run(() => client.callUp(id), `${name} called up.`)
      case 'sendDown': {
        if (f?.juniorTicket) {
          const club = f.juniorTicket.club
          onClose()
          const ok = await askChoice({
            title: `Return ${name} to ${club}?`,
            body: `Under twenty, a player signed out of major junior can't be assigned to the minors. He goes back to ${club} and plays there for the rest of the season. His entry-level deal stays in place.`,
            confirmLabel: `Return him to ${club}`, cancelLabel: 'Keep him up', danger: true,
          })
          if (!ok) return
          const res = await client.sendDown(id)
          if (res.type === 'error') toast(res.message, 'error')
          else { toast(res.type === 'ok' && res.note ? res.note : `${name} returned to ${club}.`, 'success'); bumpRefresh(); props.onChanged?.() }
          return
        }
        if (f?.needsWaivers) {
          onClose()
          const ok = await askChoice({
            title: `Waive ${name}?`,
            body: 'He has to clear waivers to go down. Any club with the room can claim him, and his contract goes with him.',
            confirmLabel: 'Put him on waivers', cancelLabel: 'Keep him up', danger: true,
          })
          if (!ok) return
          const res = await client.sendDown(id)
          if (res.type === 'error') toast(res.message, 'error')
          else { toast(res.type === 'ok' && res.note ? res.note : `${name} cleared and went down.`, 'success'); bumpRefresh(); props.onChanged?.() }
          return
        }
        return run(() => client.sendDown(id), `${name} sent to the farm.`)
      }
      case 'captain':
        return p.captaincy === 'C'
          ? run(() => client.setCaptain(null), `${name} no longer wears the C.`)
          : run(() => client.setCaptain(id), `${name} is your captain.`)
      case 'alternate':
        return run(() => client.toggleAlternate(id), p.captaincy === 'A' ? `${name} gives up the A.` : `${name} wears an A.`)
      case 'watch':
        return run(() => client.toggleWatching(id), (p.onWatching ?? p.watched) ? `${name} off your Watching list.` : `${name} on your Watching list.`)
      case 'pin':
        return run(() => client.toggleWatchPlayer(id), p.watched ? `${name} unpinned.` : `${name} pinned: your scouts put him first.`)
      case 'shortlist':
        if (f?.freeAgent) return run(() => client.toggleFaShortlist(id), f.shortlisted ? `${name} off your shortlist.` : `${name} on your shortlist.`)
        return f?.shortlisted
          ? run(() => client.unshortlistProspect(id), `${name} off your shortlist.`)
          : run(() => client.shortlistProspect(id), `${name} on your shortlist.`)
      case 'interview':
        return run(() => client.requestInterview(id), 'Interview booked. The report lands in your inbox in four days.')
      default:
        return
    }
  }

  function onKeyDown(e: ReactKeyboardEvent<HTMLDivElement>): void {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])]
    const idx = items.indexOf(document.activeElement as HTMLElement)
    const focusAt = (i: number): void => { items[(i + items.length) % items.length]?.focus() }
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); focusAt(idx + 1); break
      case 'ArrowUp': e.preventDefault(); focusAt(idx < 0 ? items.length - 1 : idx - 1); break
      case 'Home': e.preventDefault(); focusAt(0); break
      case 'End': e.preventDefault(); focusAt(items.length - 1); break
      case 'ArrowRight': {
        const el = items[idx]
        if (el?.dataset.submenu) { e.preventDefault(); el.click() }
        break
      }
      case 'ArrowLeft':
        if (sub !== null && !props.initialSub) { e.preventDefault(); setSub(null) }
        break
      case 'Escape':
        e.preventDefault(); e.stopPropagation()
        if (sub !== null && !props.initialSub) setSub(null)
        else onClose()
        break
      case 'Tab':
        onClose()
        break
    }
  }

  const back = sub !== null && !props.initialSub
    ? <Item onClick={() => setSub(null)} icon={<Icons.ChevronLeft />}>Back</Item>
    : null

  let body: ReactNode
  if (sub === null) {
    let lastGroup: PlayerActionGroup | null = null
    body = actions.map((a) => {
      const head = a.group !== lastGroup
        ? <div key={`g-${a.group}`} className="pa-group" role="presentation">{GROUP_LABEL[a.group]}</div>
        : null
      lastGroup = a.group
      return (
        <div key={a.id} role="none">
          {head}
          <Item
            onClick={() => void act(a)}
            disabledReason={a.disabledReason}
            title={a.disabledReason ?? a.hint}
            danger={a.destructive}
            value={a.value}
            submenu={a.submenu !== undefined}
            busy={busy}
          >{a.label}</Item>
          {a.disabledReason && <div className="pa-reason" aria-hidden="true">{a.disabledReason}</div>}
        </div>
      )
    })
  } else if (sub === 'squad') {
    body = (
      <>
        {SQUAD_OPTIONS.map((o) => (
          <Item key={o.value} checked={p.squadStatus === o.value} title={o.hint} busy={busy}
            onClick={() => void run(() => client.setSquadStatus(p.playerId, o.value), `${p.name}: ${o.label}`)}>{o.label}</Item>
        ))}
        <Item muted busy={busy} onClick={() => void run(() => client.setSquadStatus(p.playerId, null), 'Role cleared')}>Clear role</Item>
      </>
    )
  } else if (sub === 'trade') {
    body = (
      <>
        {TRADE_OPTIONS.map((o) => (
          <Item key={o.value} checked={p.tradeStatus === o.value} busy={busy}
            onClick={() => void run(() => client.setTradeStatus(p.playerId, o.value), `Trade status: ${o.label}`)}>{o.label}</Item>
        ))}
        <Item muted busy={busy} onClick={() => void run(() => client.setTradeStatus(p.playerId, null), 'Trade status cleared')}>Clear</Item>
      </>
    )
  } else if (sub === 'focus') {
    const isG = p.position === 'G'
    body = (
      <>
        {FOCUS_OPTIONS.filter((o) => (isG ? !o.skater : !o.goalie)).map((o) => (
          <Item key={o.value} checked={f?.trainingFocus === o.value} busy={busy}
            onClick={() => void run(() => client.setPlayerFocusDrill(p.playerId, o.value as PracticeFocus), `${p.name}: ${o.label.toLowerCase()} focus`)}>{o.label}</Item>
        ))}
        <Item muted checked={!f?.trainingFocus} busy={busy}
          onClick={() => void run(() => client.setPlayerFocusDrill(p.playerId, null), `${p.name} back on the team plan`)}>Team plan</Item>
      </>
    )
  } else if (sub === 'staffJob') {
    body = (p.retiree?.roles ?? []).map((r) => (
      <div key={r.role} role="none">
        <Item busy={busy} disabledReason={r.shutReason}
          title={r.shutReason ?? (r.replaces !== undefined ? `Replaces ${r.replaces}` : undefined)}
          onClick={() => void offerJob(r)}>{r.label}</Item>
        {r.shutReason && <div className="pa-reason" aria-hidden="true">{r.shutReason}</div>}
      </div>
    ))
  } else if (sub === 'list') {
    body = lists === null
      ? <div className="pa-reason" style={{ padding: '8px 12px' }}>Loading your lists…</div>
      : <>
          {lists.map((l) => (
            <Item key={l.id} {...(l.exists ? { checked: l.on } : { value: 'new' })} busy={busy}
              onClick={() => void setList(
                l.on ? { do: 'remove', listId: l.id, playerIds: [p.playerId] }
                  : l.exists ? { do: 'add', listId: l.id, playerIds: [p.playerId] }
                    : { do: 'create', purpose: l.purpose as 'draft' | 'trade' | 'freeAgents', playerIds: [p.playerId] },
                l.on ? `${p.name} off ${l.name}.` : `${p.name} on ${l.name}.`)}>{l.name}</Item>
          ))}
          <Item muted busy={busy} onClick={() => {
            onClose()
            void askText({ title: 'Name the list', body: `${p.name} goes on it first.`, confirmLabel: 'Start it', cancelLabel: 'Never mind', input: { placeholder: 'Goalies to ask about' } })
              .then((name) => { if (name) void setList({ do: 'create', purpose: 'custom', name, playerIds: [p.playerId] }, `${p.name} on ${name}.`) })
          }}>New list…</Item>
        </>
  } else if (sub === 'meeting') {
    body = MEETING_TOPICS.map((t) => (
      <Item key={t.id} busy={busy}
        onClick={() => void run(() => client.markForMeeting(p.playerId, t.id), 'On the staff-meeting agenda.')}>{t.label}</Item>
    ))
  } else {
    body = scouts === null
      ? <div className="pa-reason" style={{ padding: '8px 12px' }}>Loading scouts…</div>
      : scouts.length === 0
        ? <div className="pa-reason" style={{ padding: '8px 12px' }}>No scouts on staff. Hire one in Staff › Job Market.</div>
        : scouts.map((s) => (
          <Item key={s.scoutId} busy={busy} value={String(s.rating)}
            onClick={() => void run(() => client.assignScout(s.scoutId, { kind: 'player', playerId: p.playerId }, 'all'), `${s.name} is on him.`)}>{s.name}</Item>
        ))
  }

  return (
    <div ref={ref} className="pa-menu" role="menu" aria-label={sub ? SUB_TITLE[sub] : `Actions for ${p.name}`} onKeyDown={onKeyDown}>
      {sub !== null && <div className="pa-subhead" role="presentation">{SUB_TITLE[sub]}</div>}
      {back}
      {body}
    </div>
  )
}

function Item(props: {
  children: ReactNode
  onClick: () => void
  disabledReason?: string | undefined
  title?: string | undefined
  danger?: boolean | undefined
  value?: string | undefined
  submenu?: boolean
  checked?: boolean
  muted?: boolean
  busy?: boolean
  icon?: ReactNode
}): JSX.Element {
  const disabled = props.disabledReason !== undefined
  const cls = ['pa-item', props.danger ? 'pa-danger' : '', props.muted ? 'pa-muted' : ''].filter(Boolean).join(' ')
  return (
    <button
      type="button"
      role={props.checked !== undefined ? 'menuitemradio' : 'menuitem'}
      {...(props.checked !== undefined ? { 'aria-checked': props.checked } : {})}
      aria-disabled={disabled || props.busy ? true : undefined}
      {...(props.submenu ? { 'aria-haspopup': 'menu' as const, 'data-submenu': '1' } : {})}
      className={cls}
      title={props.title}
      onClick={() => { if (!disabled && !props.busy) props.onClick() }}
    >
      {props.icon && <Icon size={14}>{props.icon}</Icon>}
      {props.checked !== undefined && <span className="pa-radio" aria-hidden="true">{props.checked ? '●' : '○'}</span>}
      <span className="pa-label">{props.children}</span>
      {props.value && <span className="pa-value">{props.value}</span>}
      {props.submenu && <span className="pa-caret" aria-hidden="true"><Icon size={14}><Icons.ChevronRight /></Icon></span>}
    </button>
  )
}

/**
 * A button that opens the action menu as a dropdown under it. Used for the
 * profile's primary Actions button and for the Role / Trade pills (which open
 * straight into their submenu).
 */
export function PlayerActionsDropdown(props: Omit<PlayerActionListProps, 'onClose'> & {
  className: string
  children: ReactNode
  title?: string
  ariaLabel?: string
  align?: 'left' | 'right'
}): JSX.Element {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLSpanElement>(null)
  const btn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open])

  const close = (): void => { setOpen(false); btn.current?.focus() }
  const { className, children, title, ariaLabel, align, ...listProps } = props

  return (
    <span ref={wrap} className="pa-anchor">
      <button
        ref={btn}
        type="button"
        className={className}
        aria-haspopup="menu"
        aria-expanded={open}
        {...(ariaLabel ? { 'aria-label': ariaLabel } : {})}
        title={title}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true) } }}
      >
        {children}
      </button>
      {open && (
        <div className={`pa-pop pa-pop-${align ?? 'right'}`}>
          <PlayerActionList {...listProps} onClose={close} />
        </div>
      )}
    </span>
  )
}
