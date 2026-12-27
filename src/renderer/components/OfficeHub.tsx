/**
 * The Office — the GM's room as a hub (docs/THE-OFFICE.md, Phase 1).
 *
 * A loaded career opens at the desk (the normal UI); the office is one click away (the topbar's
 * Office button or O) and is where calls and meetings can be taken:
 *   computer → glide to the seat, then back to the desk (the normal UI)
 *   phone    → the existing call overlay when someone is on the line, else the call log
 *   door     → the meeting room's doors (board, staff, scouts, agents); the sidelight glows when
 *              someone is waiting
 *   wall     → the collectibles the career earned; hover for the plaque, click for the card
 * Fixed composed shots, smooth glides, no avatar. The renderer only runs while the office is open
 * and is disposed a minute after it is closed (the art itself stays cached for the session).
 *
 * Missing art never blanks the game: the button is disabled with the reason, and a failed load
 * closes the office with a toast.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DashboardView, InboxView, OfficeItemView, OfficeView, OwnerRequestView } from '../../worker/protocol'
import type { StaffView, TacticsView, TradesView } from '@engine/career/views'
import { OfficeViewer, type PlacedItem } from '@render3d/office/officeViewer'
import type { OfficeShotName } from '@render3d/office/officeGlide'
import { useClient, useScreenData } from '../hooks/useSim'
import { loadOfficeArt } from '../lib/officeArt'
import { loadArenaArt } from '@render3d/arenaArt'
import { viewerProbeEnabled } from '@render3d/viewerProbe'
import { t } from '../i18n'
import { pickCall } from '../lib/phoneCalls'
import type { PhoneView } from '@engine/phone/view'
import { readCallLog, seenSet } from './PhoneCallOverlay'
import type { NavParams, ScreenId } from './NavContext'
import { fmtDate } from './format'
import { toast } from './store'
import { CardBinder } from './cards/CardBinder'
import { titleYear } from '@engine/shared/seasonLabel'

type Panel = 'none' | 'wall' | 'door' | 'calls' | 'challenges' | 'binder' | 'case'

/** The trophy wall proper: the puck case, the honours, the top row, the centre and wide niches. */
const WALL_SLOT = /^(case|trophy|top|centre|wide)/
/** Pucks per page in the puck case list. */
const CASE_PAGE = 12

const HINT: Record<OfficeShotName, string> = {
  hero: 'The computer, the phone, the trophy wall, the door, the window or the lounge behind you · drag to look around, scroll to zoom',
  computer: 'Back to the desk',
  phone: 'The phone',
  trophies: 'Hover an item for its plaque, click to read it',
  door: 'The meeting room',
  window: 'The building',
  lounge: 'The lounge',
}

export function OfficeHub(props: {
  active: boolean
  dashboard: DashboardView | null
  onClose: () => void
  onNavigate: (screen: ScreenId, params?: NavParams) => void
  /** someone is on the line and the GM picked up in the office: release the call overlay */
  onTakeCall: () => void
}): JSX.Element {
  const client = useClient()
  const hostRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<OfficeViewer | null>(null)
  const [ready, setReady] = useState(false)
  const [shot, setShot] = useState<OfficeShotName>('hero')
  const [panel, setPanel] = useState<Panel>('none')
  const [card, setCard] = useState<OfficeItemView | null>(null)
  const [hover, setHover] = useState<{ item: OfficeItemView; x: number; y: number } | null>(null)
  const [hotHover, setHotHover] = useState<string | null>(null)
  const busyRef = useRef(false)
  const [fading, setFading] = useState(false)

  const { data: office, refetch: refetchOffice } = useScreenData<OfficeView>(() => client.getOffice(), (r) => (r.type === 'office' ? r.office : null))
  const refetchRef = useRef(refetchOffice)
  refetchRef.current = refetchOffice
  // the same callers the phone overlay ranks — the office only changes where the ring is heard
  const { data: inbox } = useScreenData<InboxView>(() => client.getInbox(), (r) => (r.type === 'inbox' ? r.inbox : null))
  const { data: ownerReq } = useScreenData<OwnerRequestView | null>(() => client.getOwnerRequest(), (r) => (r.type === 'ownerRequest' ? r.ownerRequest : null))
  const { data: staff } = useScreenData<StaffView>(() => client.getTeamStaff(), (r) => (r.type === 'teamStaff' ? r.staff : null))
  const { data: trades } = useScreenData<TradesView>(() => client.getTrades(), (r) => (r.type === 'trades' ? r.trades : null))
  // the whiteboard on the door wall carries the club's current lines
  const { data: tactics } = useScreenData<TacticsView>(() => client.getTactics(), (r) => (r.type === 'tactics' ? r.tactics : null))
  const { data: phone } = useScreenData<PhoneView>(() => client.getPhone(), (r) => (r.type === 'phone' ? r.phone : null))
  const call = useMemo(() => pickCall({ ownerReq: ownerReq ?? null, trades, inbox, staff, phone, seen: seenSet(), atTradeDesk: false }), [inbox, ownerReq, staff, trades, phone])

  const d = props.dashboard
  const meetingWaiting = !!(d?.boardMeetingPending || d?.reviewPending || d?.staffMeetingDue || d?.scoutMeetingDue)
  const itemsById = useMemo(() => new Map((office?.items ?? []).map((i) => [i.id, i])), [office])

  /* ── create the viewer once (art cached for the session) ── */
  useEffect(() => {
    let disposed = false
    void (async () => {
      try {
        const art = await loadOfficeArt()
        if (disposed) return
        if (!art || !hostRef.current) { toast('The office art is not installed — staying at the desk.', 'info'); props.onClose(); return }
        // the club's own arena through the window (the match renderer's, at true scale); the arena
        // art (impostor crowd, rafter banners) when it is installed, the procedural crowd when not
        const arenaArt = await loadArenaArt()
        if (disposed || !hostRef.current) return
        const v = await OfficeViewer.create(hostRef.current, {
          glbUrl: art.glbUrl, envUrl: art.envUrl, manifest: art.manifest, probeUrls: art.probeUrls,
          ...(art.itemsUrl ? { itemsUrl: art.itemsUrl } : {}),
          width: window.innerWidth, height: window.innerHeight,
          windowArena: { colors: { home: 0x1f3a6b, away: 0x8a8f99 }, art: arenaArt },
        })
        if (disposed) { v.dispose(); return }
        v.renderer.domElement.style.display = 'block'
        viewerRef.current = v
        setReady(true)
      } catch (e) {
        if (disposed) return
        toast(`The office could not load (${e instanceof Error ? e.message : String(e)}) — back at the desk.`, 'error')
        props.onClose()
      }
    })()
    return () => {
      disposed = true
      viewerRef.current?.dispose()
      viewerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* ── the render loop runs only while the office is on screen ── */
  useEffect(() => {
    if (!ready || !props.active) return
    let raf = 0
    const loop = (): void => { viewerRef.current?.frame(); raf = requestAnimationFrame(loop) }
    raf = requestAnimationFrame(loop)
    const onResize = (): void => viewerRef.current?.resize(window.innerWidth, window.innerHeight)
    window.addEventListener('resize', onResize)
    onResize()
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize) }
  }, [ready, props.active])

  // every time the office opens, it reads the career fresh and starts at the establishing shot
  useEffect(() => {
    if (!props.active) return
    refetchRef.current()
    setFading(false)
    setPanel('none'); setCard(null)
    if (viewerRef.current) { viewerRef.current.setShot('hero'); setShot('hero') }
  }, [props.active])

  /* ── dress the room from the career ── */
  useEffect(() => {
    const v = viewerRef.current
    if (!v || !ready || !office) return
    const placed: PlacedItem[] = office.items.filter((i) => i.slotId).map((i) => ({
      id: i.id, slotId: i.slotId!, model: i.model, kind: i.kind, plaque: i.plaque, card: i.card, seasonLabel: i.seasonLabel,
      ...(i.badge ? { badge: i.badge } : {}), ...(i.variant ? { variant: i.variant } : {}), ...(i.colors ?? office.clubColors ? { colors: i.colors ?? office.clubColors! } : {}),
      ...(i.sticker ? { sticker: { gold: i.sticker.gold, text: i.sticker.text } } : {}),
    }))
    v.setClub(office.clubColors ? { name: office.clubName, primary: office.clubColors.primary, secondary: office.clubColors.secondary } : null)
    v.setItems(placed)
    v.setNameplates(office.nameplates)
    v.setBoxes(office.evolution.boxes)
    v.setDynasty(office.evolution.dynasty)
    v.setWindowLevel(office.gameDay ? 1 : 0.55)
    v.setWarmth(office.playoffs)
    if (office.clubColors) v.setArenaColors({ home: office.clubColors.primary, away: 0x8a8f99 })
    const r = office.rafters
    if (r) {
      v.setRafterBanners([
        ...r.titles.map((year) => ({ kind: 'title' as const, year: titleYear(year) })),
        ...r.retired.slice().sort((a, b) => a.number - b.number).map((x) => ({ kind: 'number' as const, number: x.number, name: x.player.trim().split(/\s+/).pop() ?? x.player })),
      ])
    }
  }, [office, ready])

  useEffect(() => {
    const v = viewerRef.current
    if (!v || !ready) return
    v.ringing = !!call
    v.setPhoneDisplay(call ? call.callerName : d ? fmtDate(d.date) : '', call ? `Incoming · ${call.callerRole}` : (readCallLog()[0] ? `Last: ${readCallLog()[0]!.callerName}` : 'No missed calls'))
    v.setDoorGlow(meetingWaiting)
    if (d) {
      const st = d.userTeam.standing
      v.setMonitor({
        title: d.userTeam.name,
        sub: `${fmtDate(d.date)} · ${d.phase === 'regularSeason' ? 'Regular season' : d.phase === 'playoffs' ? 'Playoffs' : 'Offseason'}`,
        next: d.nextGame ? `${d.nextGame.home ? 'vs' : '@'} ${d.nextGame.opponentName}` : 'No game scheduled',
        cont: d.continueLabel,
        record: st ? `${st.wins}–${st.losses}–${st.overtimeLosses} · ${st.points} pts` : '',
      })
    }
  }, [call, d, meetingWaiting, ready])

  /* ── the whiteboard: the lines in marker, a heading for the time of year ── */
  useEffect(() => {
    const v = viewerRef.current
    if (!v || !ready || !tactics) return
    const sur = (n: string | undefined): string => (n ?? '').trim().split(/\s+/).pop() ?? ''
    const row = (l: { player: { name: string } | null }[]): string[] => l.map((x) => sur(x.player?.name)).filter(Boolean)
    const phase = d?.phase
    const heading = phase === 'playoffs' ? 'Playoffs: one game at a time'
      : d?.nextGame ? `${d.nextGame.home ? 'vs' : '@'} ${d.nextGame.opponentName} · ${fmtDate(d.nextGame.date)}`
        : 'Summer: next year\'s lines'
    v.setWhiteboard({
      heading,
      forwards: tactics.lines.forwards.map(row),
      defence: tactics.lines.defensePairs.map(row),
      goalies: tactics.lines.goalies.map((g) => sur(g.player?.name)).filter(Boolean),
    })
  }, [tactics, d, ready])

  /* ── moving between shots ── */
  const glide = useCallback(async (to: OfficeShotName): Promise<void> => {
    const v = viewerRef.current
    if (!v || busyRef.current || v.shotName === to) return
    busyRef.current = true
    setPanel('none'); setCard(null); setHover(null)
    await v.glideTo(to)
    busyRef.current = false
    setShot(to)
    if (to === 'computer') { setFading(true); window.setTimeout(() => props.onClose(), 320); return }
    if (to === 'door') setPanel('door')
    if (to === 'phone') {
      if (call) props.onTakeCall()
      else setPanel('calls')
    }
  }, [call, props])

  // DEV ONLY (the viewer probe flag, never in a packaged build): lets the capture script take the
  // composed shots without guessing pixel positions.
  useEffect(() => {
    if (!viewerProbeEnabled() || !ready) return
    const w = window as unknown as { __officeHub?: unknown }
    w.__officeHub = { glide: (s: OfficeShotName) => glide(s), shot: () => viewerRef.current?.shotName ?? null, openCard: (id: string) => { const it = itemsById.get(id); if (it) setCard(it) }, panel: (p: Panel) => setPanel(p), visibility: () => viewerRef.current?.itemVisibility() ?? [], wall: () => (office?.items ?? []).filter((i) => i.slotId && WALL_SLOT.test(i.slotId)).map((i) => ({ id: i.id, slot: i.slotId, model: i.model, plaque: i.plaque })) }
    return () => { delete w.__officeHub }
  }, [ready, glide, itemsById, office])

  // drag to look around, scroll to zoom; a drag is not a click
  const dragRef = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const onDown = (e: React.MouseEvent): void => { if (e.button === 0) dragRef.current = { x: e.clientX, y: e.clientY, moved: false } }
  const onWheel = (e: React.WheelEvent): void => {
    const v = viewerRef.current
    if (!v || busyRef.current) return
    v.zoomBy(e.deltaY > 0 ? 1.08 : 1 / 1.08)
  }
  const onClick = (e: React.MouseEvent): void => {
    const v = viewerRef.current
    const drag = dragRef.current
    dragRef.current = null
    if (drag?.moved) return
    if (!v || busyRef.current) return
    const itemId = v.pickItem(e.clientX, e.clientY)
    if (itemId && shot !== 'hero') { const it = itemsById.get(itemId); if (it) { setCard(it); return } }
    if (shot !== 'hero') { void glide('hero'); return }
    const h = v.pick(e.clientX, e.clientY)
    if (h) void glide(h)
    else if (itemId) { const it = itemsById.get(itemId); if (it) setCard(it) }
  }
  const onMove = (e: React.MouseEvent): void => {
    const v = viewerRef.current
    if (!v || busyRef.current) return
    const drag = dragRef.current
    if (drag && (e.buttons & 1)) {
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) drag.moved = true
      if (drag.moved) { v.lookBy(e.movementX * 0.004, e.movementY * 0.004); setHover(null); setHotHover(null); return }
    }
    const itemId = v.pickItem(e.clientX, e.clientY)
    const it = itemId ? itemsById.get(itemId) : undefined
    setHover(it && shot !== 'hero' ? { item: it, x: e.clientX, y: e.clientY } : null)
    setHotHover(shot === 'hero' ? v.pick(e.clientX, e.clientY) : null)
  }

  useEffect(() => {
    if (!props.active) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      if (card) setCard(null)
      else if (panel !== 'none' && panel !== 'wall' && panel !== 'door' && panel !== 'calls') setPanel('none')
      else if (shot !== 'hero') void glide('hero')
      else props.onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [props, card, panel, shot, glide])

  const [caseQuery, setCaseQuery] = useState('')
  const [casePage, setCasePage] = useState(0)
  const casePucks = useMemo(() => {
    const ids = office?.puckCase ?? []
    const q = caseQuery.trim().toLowerCase()
    return ids.map((id) => itemsById.get(id)).filter((i): i is OfficeItemView => !!i)
      .sort((a, b) => b.year - a.year || (a.id < b.id ? 1 : -1))
      .filter((i) => !q || i.plaque.toLowerCase().includes(q) || i.card.toLowerCase().includes(q))
  }, [office, itemsById, caseQuery])
  const casePages = Math.max(1, Math.ceil(casePucks.length / CASE_PAGE))
  const markSeen = (): void => { void client.markOfficeSeen().then(() => refetchRef.current()) }
  // the trophy wall proper (the built-in): pucks, honours, the top row, the centre and wide niches
  const wallCount = (office?.items ?? []).filter((i) => i.slotId && WALL_SLOT.test(i.slotId)).length
  const fresh = (office?.items ?? []).filter((i) => i.isNew).reverse()
  const go = (screen: ScreenId, params?: NavParams): void => { props.onClose(); props.onNavigate(screen, params) }

  const rooms: Array<{ label: string; who: string; screen: ScreenId; waiting: boolean }> = [
    d?.reviewPending
      ? { label: 'The board room', who: 'The season review is waiting', screen: 'seasonReview', waiting: true }
      : { label: 'The board room', who: d?.boardMeetingPending ? 'The preseason board meeting is waiting' : 'The owner and the board', screen: d?.boardMeetingPending ? 'boardMeeting' : 'board', waiting: !!d?.boardMeetingPending },
    { label: 'Staff meeting', who: d?.staffMeetingDue ? 'Your staff are waiting' : 'Coaches, trainers, the AGM', screen: d?.staffMeetingDue ? 'staffBriefing' : 'staffMeeting', waiting: !!d?.staffMeetingDue },
    { label: 'Scouts', who: d?.scoutMeetingDue ? 'The scouts have convened' : 'The scouting staff', screen: 'scoutMeeting', waiting: !!d?.scoutMeetingDue },
    { label: 'Agents', who: 'Contract talks', screen: 'negotiation', waiting: false },
  ]

  return (
    <div style={{ ...ROOT, opacity: props.active && !fading ? 1 : 0, pointerEvents: props.active ? 'auto' : 'none', visibility: props.active ? 'visible' : 'hidden' }} aria-label="The office" data-office-shot={shot}>
      <style>{CSS}</style>
      <div ref={hostRef} style={{ position: 'absolute', inset: 0, cursor: hotHover || hover ? 'pointer' : 'grab' }} onMouseDown={onDown} onClick={onClick} onMouseMove={onMove} onWheel={onWheel} />
      {!ready && <div style={LOADING}>Opening the office…</div>}
      {ready && office && (
        <>
          <div className="office-top">
            <div>
              <div className="office-title">{office.gmName}&apos;s office</div>
              <div className="office-sub">{office.clubName} · {office.evolution.tierLabel} · {wallCount} on the trophy wall · {office.items.filter((i) => i.slotId).length - wallCount} around the room</div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {shot === 'trophies' && <button className="office-btn" onClick={() => setPanel(panel === 'wall' ? 'none' : 'wall')}>On the wall ({wallCount})</button>}
              {shot === 'trophies' && <button className="office-btn" onClick={() => { setPanel(panel === 'case' ? 'none' : 'case'); setCasePage(0) }}>Puck case ({office.puckCase?.length ?? 0})</button>}
              <button className="office-btn" onClick={() => setPanel(panel === 'challenges' ? 'none' : 'challenges')}>Challenges {office.challengesDone}/{office.challenges.length}</button>
              <button className="office-btn" onClick={() => setPanel(panel === 'binder' ? 'none' : 'binder')}>Binder{d?.cardPacks ? ` · ${d.cardPacks} sealed ${d.cardPacks === 1 ? 'pack' : 'packs'}` : ''}</button>
              <button className="office-btn office-btn-primary" onClick={() => void glide('computer')}>Back to the desk <kbd>Esc</kbd></button>
            </div>
          </div>
          {shot === 'hero' && !hotHover && (
            <div className="office-hint">{HINT.hero}{call ? ' · the phone is ringing' : ''}{meetingWaiting ? ' · someone is waiting outside' : ''}</div>
          )}
          {shot === 'hero' && hotHover && <div className="office-hint">{hotHover === 'computer' ? 'Sit down at the desk' : hotHover === 'phone' ? (call ? `Pick up · ${call.callerName}` : 'The phone') : hotHover === 'door' ? 'The meeting room' : hotHover === 'window' ? 'Look out at the building' : hotHover === 'lounge' ? 'The lounge' : 'The trophy wall'}</div>}
          {shot !== 'hero' && <div className="office-hint">{HINT[shot]} · click anywhere else to step back</div>}
          {fresh.length > 0 && shot === 'hero' && panel === 'none' && !card && (
            <div className="office-fresh">
              <div className="office-kicker">New since you were last in</div>
              {fresh.slice(0, 3).map((i) => <div key={i.id} className="office-fresh-row" onClick={() => setCard(i)}>{i.plaque}</div>)}
              <button className="office-btn" onClick={markSeen}>Put it up</button>
            </div>
          )}
          {hover && !card && (
            <div className="office-plaque" style={{ left: hover.x + 14, top: hover.y + 14 }}>{hover.item.plaque}</div>
          )}
          {panel === 'wall' && (
            <div className="office-panel office-panel-right">
              <div className="office-kicker">The wall</div>
              {wallCount === 0 && <div className="office-empty">Nothing up yet. The career puts things here: milestones, titles, the deals that mattered.</div>}
              {office.items.filter((i) => i.slotId && WALL_SLOT.test(i.slotId)).sort((a, b) => b.year - a.year).map((i) => (
                <div key={i.id} className="office-row" onClick={() => setCard(i)}>
                  <span>{i.plaque}</span><span className="office-muted">{i.seasonLabel}</span>
                </div>
              ))}
            </div>
          )}
          {panel === 'case' && (
            <div className="office-panel office-panel-right">
              <div className="office-kicker">The puck case · {Math.min(32, office.puckCase?.length ?? 0)} on the stands{(office.puckCase?.length ?? 0) > 32 ? `, ${(office.puckCase?.length ?? 0) - 32} more in the drawer` : ''}</div>
              {(office.puckCase?.length ?? 0) === 0
                ? <div className="office-empty">No pucks yet. A player who reaches a career milestone mostly in your colours, a historic one in anyone&apos;s, or one of your early picks scoring his first goal: that puck comes here.</div>
                : <>
                    <input className="office-search" placeholder="Find a player or a milestone" value={caseQuery} onChange={(e) => { setCaseQuery(e.target.value); setCasePage(0) }} aria-label="Search the puck case" />
                    {casePucks.slice(casePage * CASE_PAGE, (casePage + 1) * CASE_PAGE).map((i) => (
                      <div key={i.id} className="office-row" onClick={() => setCard(i)}>
                        <span>{i.plaque}</span><span className="office-muted">{i.slotId ? 'on a stand' : 'in the drawer'}</span>
                      </div>
                    ))}
                    {casePucks.length === 0 && <div className="office-empty">Nothing matches.</div>}
                    {casePages > 1 && (
                      <div className="office-pager">
                        <button className="office-btn" disabled={casePage === 0} onClick={() => setCasePage(casePage - 1)}>Newer</button>
                        <span className="office-muted">Page {casePage + 1} of {casePages}</span>
                        <button className="office-btn" disabled={casePage >= casePages - 1} onClick={() => setCasePage(casePage + 1)}>Older</button>
                      </div>
                    )}
                  </>}
            </div>
          )}
          {panel === 'door' && (
            <div className="office-panel office-panel-right">
              <div className="office-kicker">The meeting room</div>
              {rooms.map((r) => (
                <button key={r.label} className={`office-room${r.waiting ? ' office-room-live' : ''}`} onClick={() => go(r.screen)}>
                  <strong>{r.label}</strong><span>{r.who}</span>
                </button>
              ))}
            </div>
          )}
          {panel === 'calls' && (
            <div className="office-panel office-panel-right">
              <div className="office-kicker">{t('nav.phone')}</div>
              {(phone?.rows ?? []).length === 0 && <div className="office-empty">{t('phone.empty')}</div>}
              {(phone?.rows ?? []).slice(0, 7).map((r) => (
                <div key={r.threadId} className="office-row" style={{ cursor: 'pointer' }} onClick={() => go('phone', { threadId: r.threadId })}><span>{r.name} <span className="office-muted">· {r.sub}</span></span><span className="office-muted">{r.waiting || r.ringing ? t('phone.waits') : r.unread > 0 ? t('phone.unread') : ''}</span></div>
              ))}
              <button className="office-btn" onClick={() => go('phone')}>{t('phone.open')}</button>
            </div>
          )}
          {panel === 'challenges' && (
            <div className="office-panel office-panel-wide">
              <div className="office-kicker">Challenges · {office.challengesDone} of {office.challenges.length}</div>
              <div className="office-grid">
                {office.challenges.map((c) => (
                  <div key={c.id} className={`office-ch${c.done ? ' office-ch-done' : ''}`} onClick={() => { const it = c.itemId ? itemsById.get(c.itemId) : undefined; if (it) setCard(it) }}>
                    <div className="office-ch-name">{c.done ? '✓ ' : ''}{c.name}{c.seasonLabel ? <span className="office-muted"> · {c.seasonLabel}</span> : null}</div>
                    <div className="office-ch-blurb">{c.blurb}</div>
                    <div className="office-muted">Unlocks: {c.reward}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {panel === 'binder' && (
            <div className="bn-sheet" role="dialog" aria-label="The binder">
              <CardBinder onNavigate={go} onClose={() => setPanel('none')} />
            </div>
          )}
          {card && (
            <div className="office-card" role="dialog" aria-label={card.plaque}>
              <div className="office-card-plaque">{card.plaque}</div>
              <div className="office-card-body">{card.card}</div>
              {card.sticker && <div className={`office-sticker${card.sticker.gold ? ' gold' : ''}`}>{card.sticker.text}</div>}
              <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
                {card.playerIds[0] && <button className="office-btn" onClick={() => go('player', { playerId: card.playerIds[0]! })}>Player profile</button>}
                <button className="office-btn" onClick={() => setCard(null)}>Close</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

const ROOT: React.CSSProperties = { position: 'fixed', inset: 0, zIndex: 700, background: '#050506', transition: 'opacity 0.3s ease' }
const LOADING: React.CSSProperties = { position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#c9cfdb', font: '500 15px Inter, sans-serif' }

const CSS = `
.office-top { position: absolute; left: 24px; right: 24px; top: 18px; display: flex; justify-content: space-between; align-items: flex-start; pointer-events: none; }
.office-top > * { pointer-events: auto; }
.office-title { font: 700 20px Inter, sans-serif; color: #f2efe8; text-shadow: 0 2px 10px rgba(0,0,0,0.6); }
.office-sub { font: 500 12.5px Inter, sans-serif; color: rgba(242,239,232,0.75); margin-top: 2px; text-shadow: 0 1px 6px rgba(0,0,0,0.6); }
.office-btn { background: rgba(14,16,22,0.72); color: #eceff5; border: 1px solid rgba(255,255,255,0.14); border-radius: 9px; padding: 7px 12px; font: 600 12.5px Inter, sans-serif; cursor: pointer; backdrop-filter: blur(6px); }
.office-btn:hover { background: rgba(30,34,46,0.85); }
.office-btn-primary { background: rgba(var(--hero-rgb, 139,92,246), 0.9); border-color: transparent; color: var(--hero-ink, #fff); }
.office-btn kbd { font: 600 10px Inter, sans-serif; opacity: 0.75; margin-left: 6px; border: 1px solid rgba(255,255,255,0.35); border-radius: 4px; padding: 0 4px; }
.office-hint { position: absolute; left: 50%; bottom: 26px; transform: translateX(-50%); background: rgba(10,12,16,0.6); color: #eef0f4; font: 500 13px Inter, sans-serif; padding: 8px 16px; border-radius: 20px; pointer-events: none; backdrop-filter: blur(6px); }
.office-plaque { position: fixed; pointer-events: none; background: linear-gradient(180deg,#d6ae69,#a8813f); color: #2c1f0e; font: 700 11.5px Bahnschrift, Inter, sans-serif; letter-spacing: 0.04em; padding: 6px 10px; border-radius: 3px; box-shadow: 0 6px 18px rgba(0,0,0,0.5); max-width: 380px; z-index: 2; }
.office-panel { position: absolute; top: 84px; background: rgba(12,14,19,0.86); border: 1px solid rgba(255,255,255,0.1); border-radius: 14px; padding: 14px 16px; color: #e9ecf2; font: 13px Inter, sans-serif; max-height: calc(100vh - 160px); overflow-y: auto; backdrop-filter: blur(8px); }
.office-panel-right { right: 24px; width: 360px; }
.office-panel-wide { left: 50%; transform: translateX(-50%); width: min(980px, calc(100vw - 48px)); }
.office-kicker { font: 700 11px Inter, sans-serif; letter-spacing: 0.08em; text-transform: uppercase; color: rgba(233,236,242,0.6); margin-bottom: 10px; }
.office-row { display: flex; justify-content: space-between; gap: 10px; padding: 7px 0; border-top: 1px solid rgba(255,255,255,0.06); cursor: pointer; font-size: 12.5px; }
.office-row:hover { color: #fff; }
.office-muted { color: rgba(233,236,242,0.55); white-space: nowrap; }
.office-empty { color: rgba(233,236,242,0.65); line-height: 1.5; }
.office-search { width: 100%; box-sizing: border-box; margin: 0 0 8px; padding: 7px 10px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.05); color: #eceff5; font: 12.5px Inter, sans-serif; }
.office-pager { display: flex; justify-content: space-between; align-items: center; margin-top: 10px; }
.office-pager .office-btn:disabled { opacity: 0.4; cursor: default; }
.office-room { display: flex; flex-direction: column; gap: 2px; width: 100%; text-align: left; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); color: #e9ecf2; border-radius: 10px; padding: 10px 12px; margin-bottom: 8px; cursor: pointer; font: 13px Inter, sans-serif; }
.office-room span { color: rgba(233,236,242,0.6); font-size: 12px; }
.office-room-live { border-color: rgba(245,170,60,0.8); box-shadow: 0 0 0 1px rgba(245,170,60,0.35) inset; }
.office-room-live span { color: #f5c06a; }
.office-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 10px; }
.office-ch { background: rgba(255,255,255,0.035); border: 1px solid rgba(255,255,255,0.07); border-radius: 10px; padding: 10px 12px; font-size: 12px; line-height: 1.45; }
.office-ch-done { border-color: rgba(224,176,74,0.6); background: rgba(224,176,74,0.08); cursor: pointer; }
.office-ch-name { font-weight: 700; font-size: 13px; margin-bottom: 3px; }
.office-ch-blurb { color: rgba(233,236,242,0.85); margin-bottom: 4px; }
.office-ch .office-muted { white-space: normal; }
.office-fresh { position: absolute; left: 24px; bottom: 26px; width: 340px; background: rgba(12,14,19,0.86); border: 1px solid rgba(224,176,74,0.45); border-radius: 14px; padding: 12px 14px; color: #e9ecf2; font: 12.5px Inter, sans-serif; }
.office-fresh-row { padding: 5px 0; cursor: pointer; border-top: 1px solid rgba(255,255,255,0.06); }
.office-fresh .office-btn { margin-top: 8px; }
.office-card { position: absolute; left: 50%; top: 50%; transform: translate(-50%,-50%); width: min(520px, calc(100vw - 48px)); background: linear-gradient(180deg, #f4f0e6, #e8e2d3); color: #1e1b16; border-radius: 6px; padding: 22px 24px; box-shadow: 0 24px 70px rgba(0,0,0,0.6); }
.office-card .office-btn { background: #1e2230; }
.office-card-plaque { display: inline-block; background: linear-gradient(180deg,#d6ae69,#a8813f); color: #2c1f0e; font: 700 12px Bahnschrift, Inter, sans-serif; letter-spacing: 0.05em; padding: 6px 10px; border-radius: 3px; margin-bottom: 14px; }
.office-card-body { font: 15px/1.6 Georgia, 'Times New Roman', serif; }
.office-sticker { margin-top: 12px; font: 600 12px Inter, sans-serif; color: #59606b; }
.office-sticker.gold { color: #9a6d12; }
`
