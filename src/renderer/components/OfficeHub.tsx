/**
 * The Office — the GM's room as a hub (docs/THE-OFFICE.md).
 *
 * A loaded career opens at the desk (the normal UI); the office is one click away (the topbar's Office button or O).
 * Everything that can be pressed carries a pin (officePins.ts), a real button, so the mouse and the keyboard reach the
 * same places; the dock along the bottom goes straight to any view, and the arrow keys step along it:
 *   computer → back to the desk        phone → the call that waits, else the call log
 *   in-tray  → the inbox               paper → the story it prints
 *   board    → the coming games, the lines     television → the last game, the table
 *   door     → the meeting room (a shape behind the glass and a reason when someone is waiting)
 *   wall     → the collectibles the career earned; hover for the plaque, click for the card
 * The light, the weather over the street and how the room is dressed follow the career (officeMood.ts).
 * Fixed composed shots, smooth glides (a short fade with reduced motion), no avatar. The renderer only runs while the
 * office is open and is disposed three minutes after it is closed (the art itself stays cached for the session).
 *
 * Missing art never blanks the game: the button is disabled with the reason, and a failed load
 * closes the office with a toast.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DashboardView, InboxView, OfficeItemView, OfficeView, OwnerRequestView } from '../../worker/protocol'
import type { StaffView, TacticsView, TradesView } from '@engine/career/views'
import { OfficeViewer, type PlacedItem } from '@render3d/office/officeViewer'
import type { OfficeShotName } from '@render3d/office/officeGlide'
import { officeMood } from '@render3d/office/officeMood'
import { DOCK, dockStep, pinsFrom, spread, type OfficePinId } from '@render3d/office/officePins'
import type { TvBoard } from '@render3d/office/officeBoards'
import { crestArt, drawCrest } from '@render2d/clubArt/crest'
import { useClient, useScreenData } from '../hooks/useSim'
import { loadOfficeArt } from '../lib/officeArt'
import { loadArenaArt } from '@render3d/arenaArt'
import { viewerProbeEnabled } from '@render3d/viewerProbe'
import { t } from '../i18n'
import { pickCall } from '../lib/phoneCalls'
import type { PhoneView } from '@engine/phone/view'
import { seenSet } from './PhoneCallOverlay'
import type { NavParams, ScreenId } from './NavContext'
import { fmtDate } from './format'
import { toast } from './store'
import { clubLogoUrl, useClubIdentity } from './Crest'
import { useA11y } from '../lib/accessibility'
import { takeTurn } from '../lib/idlePace'
import { CardBinder } from './cards/CardBinder'
import { titleYear } from '@engine/shared/seasonLabel'

type Panel = 'none' | 'wall' | 'door' | 'calls' | 'challenges' | 'binder' | 'case'

/** The trophy wall proper: the puck case, the honours, the top row, the centre and wide niches. */
const WALL_SLOT = /^(case|trophy|top|centre|wide)/
/** Pucks per page in the puck case list. */
const CASE_PAGE = 12

/** The dock's names for the views. */
const VIEW: Record<OfficeShotName, string> = {
  hero: 'The room', computer: 'The desk', phone: 'Phone', trophies: 'Trophy wall', window: 'The rink', board: 'Whiteboard', door: 'Meeting room', tv: 'TV', lounge: 'Lounge',
}

/** The club's crest as a picture the room can print: the mod logo or the shipped art, else the drawn crest. */
async function crestPicture(name: string, id: ReturnType<typeof useClubIdentity>, abbr: string, colors: { primary: number; secondary: number } | undefined): Promise<HTMLCanvasElement | null> {
  const c = document.createElement('canvas'); c.width = c.height = 512
  const g = c.getContext('2d')
  if (!g) return null
  const url = await clubLogoUrl(name, id?.identity ?? null).catch(() => null)
  if (url) {
    const img = new Image(); img.src = url
    try {
      await img.decode()
      const k = 512 / Math.max(img.naturalWidth || 512, img.naturalHeight || 512), w = (img.naturalWidth || 512) * k, h = (img.naturalHeight || 512) * k
      g.drawImage(img, (512 - w) / 2, (512 - h) / 2, w, h)
      return c
    } catch { /* a broken logo file: the drawn crest */ }
  }
  // a modded club without a logo in the pack: a plain shield in its colours with its letters
  const palette = id?.colors ?? colors
  if (!palette) return null
  drawCrest(g, crestArt({ abbr, palette, ...(id ? { crest: id.identity.crest } : {}) }, 'full'), 0, 0, 512)
  return c
}

/** The week's games still to play. */
const gamesAhead = (d: DashboardView | undefined | null): NonNullable<DashboardView['week']>['games'] => {
  const from = d?.nextGame?.date
  return from ? (d?.week?.games ?? []).filter((g) => g.dateISO >= from) : []
}

const lastName = (n: string | undefined): string => (n ?? '').trim().split(/\s+/).pop() ?? ''

export function OfficeHub(props: {
  active: boolean
  dashboard: DashboardView | null
  onClose: () => void
  onNavigate: (screen: ScreenId, params?: NavParams) => void
  /** someone is on the line and the GM picked up in the office: release the call overlay */
  onTakeCall: () => void
  /** The game is not working (no day being played, no match on): a room nobody is in may use the time. */
  quiet: boolean
}): JSX.Element {
  const client = useClient()
  const hostRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<OfficeViewer | null>(null)
  const [ready, setReady] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => { performance.mark('office-mount') }, [])
  const [shot, setShot] = useState<OfficeShotName>('hero')
  const [panel, setPanel] = useState<Panel>('none')
  const [card, setCard] = useState<OfficeItemView | null>(null)
  const [hover, setHover] = useState<{ item: OfficeItemView; x: number; y: number } | null>(null)
  const [hotHover, setHotHover] = useState<string | null>(null)
  const busyRef = useRef(false)
  const [fading, setFading] = useState(false)
  // the room is built and dressed, and its first frames are drawn
  const [lit, setLit] = useState(false)
  const [blink, setBlink] = useState(false)
  const [step, setStep] = useState('Unlocking the door')
  const [pinOn, setPinOn] = useState<OfficePinId | null>(null)
  const pinRefs = useRef(new Map<OfficePinId, HTMLButtonElement>())
  const shotRef = useRef(shot)
  shotRef.current = shot
  const a11y = useA11y()
  const still = a11y.reducedMotion || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)

  // a room nobody is in sleeps while the game works, and reads the career again a moment after it is done
  const [calm, setCalm] = useState(true)
  useEffect(() => {
    if (!props.quiet) { setCalm(false); return }
    const id = window.setTimeout(() => setCalm(true), 2500)
    return () => clearTimeout(id)
  }, [props.quiet])
  const asleep = !props.active && !(props.quiet && calm)
  const { data: office, refetch: refetchOffice } = useScreenData<OfficeView>(() => client.getOffice(), (r) => (r.type === 'office' ? r.office : null), asleep)
  const refetchRef = useRef(refetchOffice)
  refetchRef.current = refetchOffice
  // the same callers the phone overlay ranks — the office only changes where the ring is heard
  const { data: inbox } = useScreenData<InboxView>(() => client.getInbox(), (r) => (r.type === 'inbox' ? r.inbox : null), asleep)
  const { data: ownerReq } = useScreenData<OwnerRequestView | null>(() => client.getOwnerRequest(), (r) => (r.type === 'ownerRequest' ? r.ownerRequest : null), asleep)
  const { data: staff } = useScreenData<StaffView>(() => client.getTeamStaff(), (r) => (r.type === 'teamStaff' ? r.staff : null), asleep)
  const { data: trades } = useScreenData<TradesView>(() => client.getTrades(), (r) => (r.type === 'trades' ? r.trades : null), asleep)
  // the whiteboard on the door wall carries the club's current lines
  const { data: tactics } = useScreenData<TacticsView>(() => client.getTactics(), (r) => (r.type === 'tactics' ? r.tactics : null), asleep)
  const { data: phone } = useScreenData<PhoneView>(() => client.getPhone(), (r) => (r.type === 'phone' ? r.phone : null), asleep)
  const call = useMemo(() => pickCall({ ownerReq: ownerReq ?? null, trades, inbox, staff, phone, seen: seenSet(), atTradeDesk: false }), [inbox, ownerReq, staff, trades, phone])

  const d = props.dashboard
  const meetingWaiting = !!(d?.boardMeetingPending || d?.reviewPending || d?.staffMeetingDue || d?.scoutMeetingDue)
  const itemsById = useMemo(() => new Map((office?.items ?? []).map((i) => [i.id, i])), [office])

  /* ── the day in the room ── */
  const clubId = useClubIdentity(office?.teamId)
  const nextHome = !!d?.nextGame?.home && !!office?.gameDay
  const mood = useMemo(() => (office && d ? officeMood({
    date: d.date, city: office.city ?? '', homeGameNext: nextHome, streak: d.userTeam.standing?.streak ?? '',
    inSeason: d.phase === 'regularSeason' || d.phase === 'playoffs',
    cupSummer: d.phase === 'offseason' && d.championTeamName === office.clubName, boxes: office.evolution.boxes,
  }) : null), [office, d, nextHome])
  const moodRef = useRef(mood)
  moodRef.current = mood
  const cityRef = useRef('')
  cityRef.current = office?.city ?? ''
  const known = !!mood
  const openRef = useRef({ hurry: props.active, quiet: props.quiet })
  openRef.current = { hurry: props.active, quiet: props.quiet }
  const turns = useMemo(() => ({ hurry: () => openRef.current.hurry, quiet: () => openRef.current.quiet }), [])
  const officeRef = useRef(office)
  officeRef.current = office
  const levelRef = useRef(1)
  // full and bright only before a home game; otherwise the bowl waits with the house lights down
  levelRef.current = nextHome || (!!office?.gameDay && !d) ? 1 : 0.55

  /* ── create the viewer once, when the day is known (art cached for the session) ── */
  useEffect(() => {
    if (!known) return
    let disposed = false
    void (async () => {
      try {
        performance.mark('office-start')
        const [art, arenaArt] = await Promise.all([loadOfficeArt(), loadArenaArt()])
        performance.mark('office-read')
        if (disposed) return
        if (!art || !hostRef.current) { toast('The office art is not installed — staying at the desk.', 'info'); props.onClose(); return }
        // the club's own arena through the window (the match renderer's, at true scale); the arena
        // art (impostor crowd, rafter banners) when it is installed, the procedural crowd when not
        setStep('Turning the lights on')
        const v = await OfficeViewer.create(hostRef.current, {
          glbUrl: art.glbUrl, manifest: art.manifest, probeUrls: art.probeUrls, city: cityRef.current, light: moodRef.current?.light ?? 'day',
          ...(art.envUrl ? { envUrl: art.envUrl } : {}), ...(art.lightFiles ? { lightFiles: art.lightFiles } : {}),
          ...(art.itemsUrl ? { itemsUrl: art.itemsUrl } : {}),
          width: window.innerWidth, height: window.innerHeight,
          windowArena: { colors: { home: officeRef.current?.clubColors?.primary ?? 0x1f3a6b, away: 0x8a8f99 }, art: arenaArt, level: levelRef.current },
          pace: () => takeTurn(turns),
          hurry: turns.hurry, ...(art.firstLook ? { firstLook: art.firstLook } : {}),
        })
        if (disposed) { v.dispose(); return }
        v.renderer.domElement.style.display = 'block'
        performance.mark('office-built')
        viewerRef.current = v
        hung.current.clear()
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
  }, [known])

  /* ── the render loop runs only while the office is on screen ── */
  useEffect(() => {
    if (!lit || !props.active) return
    let raf = 0
    const loop = (): void => { viewerRef.current?.tick(); placePins(); raf = requestAnimationFrame(loop) }
    raf = requestAnimationFrame(loop)
    const onResize = (): void => viewerRef.current?.resize(window.innerWidth, window.innerHeight)
    window.addEventListener('resize', onResize)
    onResize()
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize) }
  }, [lit, props.active])

  // every time the office opens, it reads the career fresh and starts at the establishing shot
  useEffect(() => {
    if (!props.active) return
    if (props.active && lit) refetchRef.current()
    setFading(false)
    setPanel('none'); setCard(null)
    if (viewerRef.current) { viewerRef.current.setShot('hero'); setShot('hero'); viewerRef.current.arriveNow() }
  }, [props.active, lit])

  useEffect(() => { if (viewerRef.current) { viewerRef.current.still = still; if (still) viewerRef.current.setPointer(0, 0) } }, [still, ready])

  const crestKey = office ? JSON.stringify([office.clubName, office.clubColors, clubId?.identity, d?.userTeam.abbreviation]) : ''
  const [crest, setCrest] = useState<HTMLCanvasElement | null | undefined>(undefined) // undefined = still being drawn
  useEffect(() => {
    if (!office) return
    let live = true
    void crestPicture(office.clubName, clubId, d?.userTeam.abbreviation ?? '', office.clubColors).then((c) => { if (live) setCrest(c) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crestKey])

  useEffect(() => { if (mood && ready) hang('mood', mood, (m) => { void viewerRef.current?.setMood(m).catch(() => toast('The office lights did not change.', 'info')) }) }, [mood, ready])

  /* ── dress the room from the career ── */
  // only what changed since it was hung: making every print and plate again was most of the wait at the door
  const hung = useRef(new Map<string, { as: string; crest: unknown }>())
  const hanging = useRef<Promise<void>>(Promise.resolve())
  function hang<T>(what: string, v: T, put: (v: T) => void, wears = false): void {
    const as = JSON.stringify(wears ? [v, office?.clubName, office?.clubColors] : [v]), was = hung.current.get(what), c = wears ? crest : null
    if (was && was.as === as && was.crest === c) return
    hung.current.set(what, { as, crest: c })
    // one thing a turn while nobody is in the room; all at once when somebody is
    const room = viewerRef.current
    hanging.current = hanging.current.then(() => takeTurn(turns)).then(() => { if (viewerRef.current === room) put(v) }).catch((e: unknown) => console.warn('the office:', e))
  }
  useEffect(() => {
    const v = viewerRef.current
    if (!v || !ready || !office || crest === undefined) return
    const placed: PlacedItem[] = office.items.filter((i) => i.slotId).map((i) => ({
      id: i.id, slotId: i.slotId!, model: i.model, kind: i.kind, plaque: i.plaque, card: i.card, seasonLabel: i.seasonLabel,
      ...(i.badge ? { badge: i.badge } : {}), ...(i.variant ? { variant: i.variant } : {}), ...(i.colors ?? office.clubColors ? { colors: i.colors ?? office.clubColors! } : {}),
      ...(i.sticker ? { sticker: { gold: i.sticker.gold, text: i.sticker.text } } : {}),
    }))
    if (office.clubColors) hang('arena', { home: office.clubColors.primary, away: 0x8a8f99 }, (c) => v.setArenaColors(c))
    hang('club', office.clubColors ? { name: office.clubName, primary: office.clubColors.primary, secondary: office.clubColors.secondary } : null, (c) => v.setClub(c, crest ?? null), true)
    hang('items', placed, (x) => v.setItems(x), true)
    hang('plates', office.nameplates, (x) => v.setNameplates(x))
    hang('boxes', office.evolution.boxes, (x) => v.setBoxes(x))
    hang('dynasty', office.evolution.dynasty, (x) => v.setDynasty(x))
    hang('sweater', office.jersey ?? null, (x) => v.setSweater(x), true)
    hang('paper', office.paper ? { ...office.paper, date: fmtDate(office.paper.date) } : null, (x) => v.setPaper(x), true)
    hang('level', levelRef.current, (x) => v.setWindowLevel(x))
    v.setWarmth(office.playoffs)
    const r = office.rafters
    if (r) {
      hang('rafters', [
        ...r.titles.map((year) => ({ kind: 'title' as const, year: titleYear(year) })),
        ...r.retired.slice().sort((a, b) => a.number - b.number).map((x) => ({ kind: 'number' as const, number: x.number, name: x.player.trim().split(/\s+/).pop() ?? x.player })),
      ], (x) => v.setRafterBanners(x))
    }
  }, [office, ready, crest, nextHome])

  useEffect(() => {
    const v = viewerRef.current
    if (!v || !ready || crest === undefined) return
    v.ringing = !!call
    hang('phone', [call ? call.callerName : d ? fmtDate(d.date) : '', call ? `Incoming · ${call.callerRole}` : (phone?.rows?.[0] ? `Last: ${phone.rows[0].name}` : 'No missed calls')] as const, ([top, bottom]) => v.setPhoneDisplay(top, bottom))
    v.setDoorGlow(meetingWaiting)
    if (d) {
      const st = d.userTeam.standing
      const played = d.phase === 'regularSeason' || d.phase === 'playoffs'
      hang('monitor', {
        club: d.userTeam.name,
        date: fmtDate(d.date),
        next: d.nextGame ? `${d.nextGame.home ? 'vs' : '@'} ${d.nextGame.opponentName}, ${fmtDate(d.nextGame.date)}` : 'No game scheduled',
        cont: d.continueLabel,
        record: st && played ? `${st.wins}–${st.losses}–${st.overtimeLosses}, ${st.points} pts` : '',
        unread: d.unreadNews,
        mail: (inbox?.items ?? []).slice(0, 5).map((n) => ({ headline: n.headline, read: n.read })),
      }, (x) => v.setMonitor(x), true)
      hang('mail', d.unreadNews, (x) => v.setMail(x))
      hang('tv', tvOf(d, mood?.tone === 'cupSummer'), (x) => v.setTv(x), true)
    }
  }, [call, d, meetingWaiting, ready, inbox, crest, office, mood, phone])

  /* ── the whiteboard: the lines in marker, a heading for the time of year ── */
  useEffect(() => {
    const v = viewerRef.current
    if (!v || !ready || !tactics) return
    const row = (l: { player: { name: string } | null }[]): string[] => l.map((x) => lastName(x.player?.name)).filter(Boolean)
    const phase = d?.phase
    const heading = phase === 'playoffs' ? 'Playoffs: one game at a time'
      : d?.nextGame ? `${d.nextGame.home ? 'vs' : '@'} ${d.nextGame.opponentName} · ${fmtDate(d.nextGame.date)}`
        : 'Next year\'s lines'
    const race = d?.week?.race
    const ahead = gamesAhead(d)
    hang('board', {
      heading,
      // the week's plan keeps the games already played: the board is about the ones to come
      games: ahead.map((g) => ({ day: new Date(`${g.dateISO}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }), opp: g.opponentAbbr, home: g.home })),
      ...(race && race.status === 'alive' ? { note: race.inSpot ? `${race.gap} up on ${race.vsTeam}` : `${Math.abs(race.gap)} back of ${race.vsTeam}` } : {}),
      forwards: tactics.lines.forwards.map(row),
      defence: tactics.lines.defensePairs.map(row),
      goalies: tactics.lines.goalies.map((g) => lastName(g.player?.name)).filter(Boolean),
    }, (x) => v.setWhiteboard(x))
  }, [tactics, d, ready])

  /* ── moving between shots ── */
  const glide = useCallback(async (to: OfficeShotName): Promise<void> => {
    const v = viewerRef.current
    if (!v || busyRef.current || v.shotName === to || !v.hasShot(to)) return
    busyRef.current = true
    setPanel('none'); setCard(null); setHover(null); setPinOn(null); v.setCursor(null)
    setShot(to)
    if (still) {
      // no camera moves: the picture dips to black and comes back somewhere else
      setBlink(true)
      await new Promise((r) => window.setTimeout(r, 140))
      v.setShot(to)
      setBlink(false)
    } else await v.glideTo(to)
    busyRef.current = false
    if (to === 'computer') { setFading(true); window.setTimeout(() => props.onClose(), 320); return }
    if (to === 'door') setPanel('door')
    if (to === 'phone') {
      if (call) props.onTakeCall()
      else setPanel('calls')
    }
  }, [call, props, still])

  /* ── the pins: real buttons hung on real things, moved with the camera each frame ── */
  const pins = pinsFrom(shot).filter((p) => (!p.to || !viewerRef.current || viewerRef.current.hasShot(p.to))
    && (p.id !== 'paper' || !!office?.paper) && (p.id !== 'case' || (office?.puckCase?.length ?? 0) > 0)
    && (p.id !== 'tvResult' || !!d?.lastResult) && (p.id !== 'boardGames' || !!d?.nextGame))
  const pinsRef = useRef(pins)
  pinsRef.current = pins
  function placePins(): void {
    const v = viewerRef.current
    if (!v) return
    const hidden = busyRef.current
    const at = pinsRef.current.flatMap((p) => { const el = pinRefs.current.get(p.id); if (!el) return []; const q = v.project(p.at); return [{ el, x: q.x, y: q.y, w: el.offsetWidth + 10, on: q.visible && !hidden }] })
    for (const p of at) if (!p.on) { p.el.style.opacity = '0'; p.el.style.visibility = 'hidden' }
    for (const p of spread(at.filter((q) => q.on), 34)) { p.el.style.transform = `translate(-50%, -50%) translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`; p.el.style.visibility = 'visible'; p.el.style.opacity = '1' }
  }
  const point = (id: OfficePinId | null): void => {
    setPinOn(id)
    const p = id ? pins.find((x) => x.id === id) : undefined
    viewerRef.current?.setCursor(p ? p.glow : null)
  }

  // the shaders are made and the first frames drawn behind the opening card, once the room is dressed
  const dressed = ready && !!office && !!d && crest !== undefined
  useEffect(() => {
    const v = viewerRef.current
    if (!v || !dressed) return
    let live = true
    v.resize(window.innerWidth, window.innerHeight)
    void hanging.current.then(() => v.warm()).catch(() => undefined).then(() => { if (live) { performance.mark('office-lit'); setLit(true) } })
    return () => { live = false }
  }, [dressed])
  // the rest of the room (behind the camera, and what a new day hung) is made ready once the first view stands
  useEffect(() => {
    const v = viewerRef.current
    if (!v || !lit) return
    const id = window.setTimeout(() => { void hanging.current.then(() => v.settle()).catch(() => undefined) }, props.active ? 250 : 0)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lit, office, tactics])

  // DEV ONLY (the viewer probe flag, never in a packaged build): lets the capture script take the
  // composed shots without guessing pixel positions.
  useEffect(() => {
    if (!viewerProbeEnabled() || !lit) return
    const w = window as unknown as { __officeHub?: unknown }
    w.__officeHub = { frameMs: (n: number) => viewerRef.current?.measureFrameMs(n) ?? 0, timings: () => ({ ...viewerRef.current?.timings, read: performance.measure('r', 'office-start', 'office-read').duration, built: performance.measure('b', 'office-read', 'office-built').duration, dressed: performance.measure('l', 'office-built', 'office-lit').duration, sinceMount: performance.measure('m', 'office-mount', 'office-start').duration }), views: () => DOCK.filter((s) => viewerRef.current?.hasShot(s)), glide: (s: OfficeShotName) => glide(s), shot: () => viewerRef.current?.shotName ?? null, openCard: (id: string) => { const it = itemsById.get(id); if (it) setCard(it) }, panel: (p: Panel) => setPanel(p), visibility: () => viewerRef.current?.itemVisibility() ?? [], wall: () => (office?.items ?? []).filter((i) => i.slotId && WALL_SLOT.test(i.slotId)).map((i) => ({ id: i.id, slot: i.slotId, model: i.model, plaque: i.plaque })) }
    return () => { delete w.__officeHub }
  }, [lit, glide, itemsById, office])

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
    if (panel !== 'none' && panel !== 'door' && panel !== 'calls') { setPanel('none'); return }
    if (shot !== 'hero') { void glide('hero'); return }
    const h = v.pick(e.clientX, e.clientY)
    if (h) void glide(h)
    else if (itemId) { const it = itemsById.get(itemId); if (it) setCard(it) }
  }
  const onMove = (e: React.MouseEvent): void => {
    const v = viewerRef.current
    if (!v) return
    v.setPointer((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1)
    if (busyRef.current) return
    const drag = dragRef.current
    if (drag && (e.buttons & 1)) {
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) drag.moved = true
      if (drag.moved) { v.lookBy(e.movementX * 0.004, e.movementY * 0.004); setHover(null); setHotHover(null); return }
    }
    const itemId = v.pickItem(e.clientX, e.clientY)
    const it = itemId ? itemsById.get(itemId) : undefined
    setHover(it && shot !== 'hero' ? { item: it, x: e.clientX, y: e.clientY } : null)
    // pointing at the thing lights the thing, not only its label
    const hot = shot === 'hero' ? v.pick(e.clientX, e.clientY) : null
    setHotHover(hot)
    const pin = hot ? pins.find((p) => p.to === hot)?.id ?? null : null
    if (pin !== pinOn) point(pin)
  }

  useEffect(() => {
    if (!props.active) return
    const onKey = (e: KeyboardEvent): void => {
      const inField = (e.target as HTMLElement | null)?.tagName === 'INPUT'
      if (e.key === 'Tab' && rootRef.current) {
        // the shell is still there behind the room: Tab goes round the office, not down a menu nobody can see
        const root = rootRef.current, at = document.activeElement as HTMLElement | null
        if (at?.closest('[role="dialog"]')) return
        const stops = [...root.querySelectorAll<HTMLElement>('button, a[href], input, select, [tabindex="0"]')].filter((x) => !(x as HTMLButtonElement).disabled && getComputedStyle(x).visibility === 'visible')
        if (!stops.length) return
        const i = at ? stops.indexOf(at) : -1
        if (i < 0 || (e.shiftKey ? i === 0 : i === stops.length - 1)) {
          e.preventDefault()
          stops[i < 0 ? 0 : e.shiftKey ? stops.length - 1 : 0]!.focus()
        }
        return
      }
      if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !inField && !card && panel !== 'binder' && panel !== 'challenges') {
        e.preventDefault(); e.stopPropagation()
        const v = viewerRef.current
        if (v) void glide(dockStep(shotRef.current, e.key === 'ArrowRight' ? 1 : -1, (s) => v.hasShot(s)))
        return
      }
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
  const last = phone?.rows?.[0]
  const waiting = rooms.find((r) => r.waiting)
  const lr = d?.lastResult
  const PIN: Record<OfficePinId, { label: string; note?: string; alert?: boolean; act?: () => void }> = {
    computer: { label: 'The desk', note: d?.continueLabel ?? 'back to work' },
    phone: call ? { label: call.callerName, note: 'on the line', alert: true } : { label: 'Phone', note: last ? (last.waiting || last.ringing ? `${last.name} is waiting` : `last: ${last.name}`) : 'no calls yet', alert: !!(last?.waiting || last?.ringing) },
    mail: { label: 'In-tray', note: d?.unreadNews ? `${d.unreadNews} unread` : 'nothing new', alert: !!inbox?.needsMe?.length, act: () => go('inbox') },
    trophies: { label: 'Trophy wall', note: fresh.length ? `${fresh.length} new` : wallCount ? `${wallCount} up` : 'waiting for its first' },
    board: { label: 'Whiteboard', note: d?.nextGame ? `next: ${d.nextGame.home ? 'vs' : '@'} ${d.nextGame.opponentAbbr}` : 'lines' },
    window: { label: 'The rink', note: nextHome ? 'doors open tonight' : 'house lights down' },
    case: { label: 'Puck case', note: String(office?.puckCase?.length ?? 0), act: () => { setPanel('case'); setCasePage(0) } },
    wallList: { label: 'Everything on the wall', act: () => setPanel('wall') },
    boardGames: { label: 'Schedule', act: () => go('schedule') },
    boardLines: { label: 'Edit the lines', act: () => go('tactics') },
    door: { label: 'Meeting room', note: waiting ? waiting.who : 'nobody waiting', alert: !!waiting },
    tv: { label: 'TV', note: lr ? `${lr.awayAbbr} ${lr.awayGoals}, ${lr.homeAbbr} ${lr.homeGoals}` : 'the table' },
    tvResult: { label: 'Around the league', act: () => go('leagueScoreboard') },
    tvTable: { label: 'Standings', act: () => go('standings') },
    sweater: office && office.jersey
      ? { label: `No. ${office.jersey.number}, ${lastName(office.jersey.name)}`, note: office.jersey.why === 'retired' ? 'retired' : 'your captain', act: () => (office.jersey!.playerId ? go('player', { playerId: office.jersey!.playerId }) : go('teamHistory')) }
      : { label: 'The club sweater', note: 'name a captain', act: () => go('leadership') },
    paper: { label: office?.paper?.outlet ?? 'The paper', note: 'read the story', act: () => { if (office?.paper) go('inbox', { newsId: office.paper.newsId }) } },
    street: { label: 'The street' },
  }

  return (
    <div ref={rootRef} style={{ ...ROOT, opacity: props.active && !fading ? 1 : 0, pointerEvents: props.active ? 'auto' : 'none', visibility: props.active ? 'visible' : 'hidden' }} aria-label="The office" data-office-shot={shot}>
      <style>{CSS}</style>
      <div ref={hostRef} style={{ position: 'absolute', inset: 0, cursor: hotHover || hover ? 'pointer' : 'grab' }} onMouseDown={onDown} onClick={onClick} onMouseMove={onMove} onWheel={onWheel} />
      {!lit && <div style={LOADING}><div className="office-opening"><span>{step}…</span><i className={still ? 'still' : ''} /></div></div>}
      <div className="office-blink" style={{ opacity: blink ? 1 : 0 }} />
      {lit && office && (
        <>
          <div className="office-top">
            <div className="office-plate">
              <div className="office-title">{office.gmName}&apos;s office</div>
              <div className="office-sub">{[office.clubName, d ? fmtDate(d.date) : ''].filter(Boolean).join(', ')}</div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="office-btn" onClick={() => setPanel(panel === 'challenges' ? 'none' : 'challenges')}>Challenges {office.challengesDone}/{office.challenges.length}</button>
              <button className="office-btn" onClick={() => setPanel(panel === 'binder' ? 'none' : 'binder')}>Binder{d?.cardPacks ? ` · ${d.cardPacks} sealed ${d.cardPacks === 1 ? 'pack' : 'packs'}` : ''}</button>
              <button className="office-btn office-btn-primary" onClick={() => void glide('computer')}>Back to the desk <kbd>Esc</kbd></button>
            </div>
          </div>
          {/* the pins come after the title in the tab order, the dock last */}
          {!card && panel !== 'binder' && panel !== 'challenges' && pins.map((p) => {
            const t = PIN[p.id]
            return (
              <button key={p.id} ref={(el) => { if (el) pinRefs.current.set(p.id, el); else pinRefs.current.delete(p.id) }}
                className={`office-pin${t.alert ? ' alert' : ''}${pinOn === p.id ? ' on' : ''}`}
                onClick={() => { if (p.to) void glide(p.to); else t.act?.() }}
                onMouseEnter={() => point(p.id)} onMouseLeave={() => point(null)} onFocus={() => point(p.id)} onBlur={() => point(null)}>
                <i aria-hidden="true" /><strong>{t.label}</strong>{t.note && <span>{t.note}</span>}
              </button>
            )
          })}
          <nav className="office-dock" aria-label="Views of the office">
            {DOCK.filter((s) => viewerRef.current?.hasShot(s)).map((s) => (
              <button key={s} className={shot === s ? 'on' : ''} aria-current={shot === s ? 'true' : undefined} onClick={() => void glide(s)}>
                {VIEW[s]}{((s === 'phone' && call) || (s === 'door' && waiting)) ? <i aria-label="waiting" /> : null}
              </button>
            ))}
          </nav>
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

/** What the television shows: the last game and the table; the summer after a Cup, the Cup; before a game is played, opening night. */
function tvOf(d: DashboardView, champions: boolean): TvBoard {
  const table = d.phase === 'offseason' ? [] : d.divisionStandings.map((r) => ({ abbr: r.abbreviation, gp: r.gamesPlayed, pts: r.points, me: r.teamId === d.userTeam.teamId }))
  const next = d.nextGame ? `${d.nextGame.home ? 'vs' : '@'} ${d.nextGame.opponentName}, ${fmtDate(d.nextGame.date)}` : undefined
  if (champions) return { kicker: 'Champions', title: d.userTeam.name, sub: 'The Cup is ours', table: [] }
  const r = d.lastResult
  return {
    kicker: d.phase === 'playoffs' ? 'Playoffs' : d.phase === 'offseason' ? 'Offseason' : r ? 'Last game' : 'Opening night',
    ...(r && d.phase !== 'offseason'
      ? { result: { away: r.awayAbbr, home: r.homeAbbr, awayGoals: r.awayGoals, homeGoals: r.homeGoals, tag: r.decidedBy === 'overtime' ? 'FINAL / OT' : r.decidedBy === 'shootout' ? 'FINAL / SO' : 'FINAL', when: fmtDate(r.date) } }
      : { title: d.userTeam.name, ...(d.offseasonStageLabel ? { sub: d.offseasonStageLabel } : {}) }),
    ...(next ? { next } : {}), tableTitle: d.divisionName, table,
  }
}

const ROOT: React.CSSProperties = { position: 'fixed', inset: 0, zIndex: 700, background: '#050506', transition: 'opacity 0.3s ease' }
const LOADING: React.CSSProperties = { position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#c9cfdb', font: '500 15px Inter, sans-serif' }

const CSS = `
.office-top { position: absolute; left: 24px; right: 24px; top: 18px; display: flex; justify-content: space-between; align-items: flex-start; pointer-events: none; }
.office-top > * { pointer-events: auto; }
.office-plate { background: rgba(10,12,16,0.72); border: 1px solid rgba(255,255,255,0.1); border-radius: 10px; padding: 8px 14px 9px; backdrop-filter: blur(8px); } /* the arena lights shine right behind it */
.office-title { font: 700 20px Inter, sans-serif; color: #f2efe8; text-shadow: 0 2px 10px rgba(0,0,0,0.6); }
.office-sub { font: 500 12.5px Inter, sans-serif; color: rgba(242,239,232,0.75); margin-top: 2px; text-shadow: 0 1px 6px rgba(0,0,0,0.6); }
.office-btn { background: rgba(14,16,22,0.72); color: #eceff5; border: 1px solid rgba(255,255,255,0.14); border-radius: 9px; padding: 7px 12px; font: 600 12.5px Inter, sans-serif; cursor: pointer; backdrop-filter: blur(6px); }
.office-btn:hover { background: rgba(30,34,46,0.85); }
.office-btn-primary { background: rgba(var(--hero-rgb, 139,92,246), 0.9); border-color: transparent; color: var(--hero-ink, #fff); }
.office-btn kbd { font: 600 10px Inter, sans-serif; opacity: 0.75; margin-left: 6px; border: 1px solid rgba(255,255,255,0.35); border-radius: 4px; padding: 0 4px; }
.office-pin { position: absolute; left: 0; top: 0; display: flex; align-items: center; gap: 7px; white-space: nowrap; padding: 5px 11px 5px 8px; border-radius: 16px; border: 1px solid rgba(255,255,255,0.13); background: rgba(10,12,16,0.5); color: #f2f0ea; font: 13px Inter, sans-serif; cursor: pointer; opacity: 0; visibility: hidden; transition: opacity 0.22s ease, background 0.15s ease, border-color 0.15s ease; backdrop-filter: blur(5px); }
.office-pin strong { font-weight: 650; }
.office-pin span { color: rgba(242,240,234,0.66); max-width: 0; overflow: hidden; text-overflow: ellipsis; transition: max-width 0.22s ease; margin-left: -7px; }
.office-pin i { width: 7px; height: 7px; border-radius: 50%; background: rgba(242,240,234,0.75); flex: none; }
.office-pin.on, .office-pin:hover, .office-pin:focus-visible { background: rgba(10,12,16,0.86); border-color: rgba(255,217,160,0.75); z-index: 3; }
.office-pin.on span, .office-pin:hover span, .office-pin:focus-visible span, .office-pin.alert span { max-width: 320px; margin-left: 0; }
.office-pin.on i, .office-pin:hover i { background: #ffd9a0; }
.office-pin.alert { border-color: rgba(245,170,60,0.85); }
.office-pin.alert i { background: #f5aa3c; box-shadow: 0 0 8px rgba(245,170,60,0.9); }
.office-pin:focus-visible, .office-dock button:focus-visible, .office-btn:focus-visible { outline: 2px solid #ffd9a0; outline-offset: 2px; }
.office-dock { position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); display: flex; gap: 2px; padding: 4px; border-radius: 14px; background: rgba(10,12,16,0.62); border: 1px solid rgba(255,255,255,0.09); backdrop-filter: blur(7px); }
.office-dock button { position: relative; background: transparent; border: 0; border-radius: 10px; color: rgba(236,239,245,0.72); font: 600 13px Inter, sans-serif; padding: 8px 13px; cursor: pointer; white-space: nowrap; }
.office-dock button:hover { color: #fff; background: rgba(255,255,255,0.07); }
.office-dock button.on { color: #fff; background: rgba(255,255,255,0.15); }
.office-dock i { position: absolute; right: 5px; top: 5px; width: 7px; height: 7px; border-radius: 50%; background: #f5aa3c; }
.office-blink { position: absolute; inset: 0; background: #000; pointer-events: none; transition: opacity 0.13s linear; }
.office-opening { display: grid; gap: 12px; justify-items: center; }
.office-opening i { width: 150px; height: 2px; border-radius: 1px; background: linear-gradient(90deg, transparent, #ffd9a0, transparent); background-size: 60% 100%; background-repeat: no-repeat; animation: office-open 1.3s ease-in-out infinite; }
.office-opening i.still { animation: none; background-size: 100% 100%; }
@keyframes office-open { from { background-position: -160% 0 } to { background-position: 260% 0 } }
.office-plaque { position: fixed; pointer-events: none; background: linear-gradient(180deg,#d6ae69,#a8813f); color: #2c1f0e; font: 700 11.5px Bahnschrift, Inter, sans-serif; letter-spacing: 0.04em; padding: 6px 10px; border-radius: 3px; box-shadow: 0 6px 18px rgba(0,0,0,0.5); max-width: 380px; z-index: 2; }
.office-panel { position: absolute; top: 84px; background: rgba(12,14,19,0.86); border: 1px solid rgba(255,255,255,0.1); border-radius: 14px; padding: 14px 16px; color: #e9ecf2; font: 13px Inter, sans-serif; max-height: calc(100vh - 176px); overflow-y: auto; backdrop-filter: blur(8px); }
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
.office-fresh { position: absolute; left: 24px; bottom: 74px; width: 340px; background: rgba(12,14,19,0.86); border: 1px solid rgba(224,176,74,0.45); border-radius: 14px; padding: 12px 14px; color: #e9ecf2; font: 12.5px Inter, sans-serif; }
.office-fresh-row { padding: 5px 0; cursor: pointer; border-top: 1px solid rgba(255,255,255,0.06); }
.office-fresh .office-btn { margin-top: 8px; }
.office-card { position: absolute; left: 50%; top: 50%; transform: translate(-50%,-50%); width: min(520px, calc(100vw - 48px)); background: linear-gradient(180deg, #f4f0e6, #e8e2d3); color: #1e1b16; border-radius: 6px; padding: 22px 24px; box-shadow: 0 24px 70px rgba(0,0,0,0.6); }
.office-card .office-btn { background: #1e2230; }
.office-card-plaque { display: inline-block; background: linear-gradient(180deg,#d6ae69,#a8813f); color: #2c1f0e; font: 700 12px Bahnschrift, Inter, sans-serif; letter-spacing: 0.05em; padding: 6px 10px; border-radius: 3px; margin-bottom: 14px; }
.office-card-body { font: 15px/1.6 Georgia, 'Times New Roman', serif; }
.office-sticker { margin-top: 12px; font: 600 12px Inter, sans-serif; color: #59606b; }
.office-sticker.gold { color: #9a6d12; }
`
