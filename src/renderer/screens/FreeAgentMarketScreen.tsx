/**
 * The Free Agents screen (docs/WORK-QUEUE.md K) — the open market as the main
 * view: every man you can get this summer on one list, open-market UFAs and
 * rival RFAs (tagged, with the offer-sheet route and the picks it costs). Your
 * standing offers and camp tryouts sit in a compact strip above it; what the
 * roster needs is a side panel and a one-click "Fill my needs" filter. Quick
 * filters (position, age, ask, term, shot, role, player type, our read) plus
 * an attribute filter and saved searches. Lives in the sidebar year-round.
 */
import { HelpLink } from '../components/HelpLink'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { FinanceView } from '../../worker/protocol'
import type {
  RfaBoardView, FaHubView, DashboardView, OffseasonNeedsView, CampInvitesView, NeedCriteriaView,
} from '../../engine/career/views'
import { PlayerLink, useNav } from '../components/NavContext'
import { Notice, Panel, ScreenHeader, ScreenStateNotices } from '../components/ui'
import { fmtMoney } from '../components/format'
import { OverallStars } from '../components/Stars'
import { PlayerFace } from '../components/PlayerFace'
import { useClient, useScreenData } from '../hooks/useSim'
import { bumpRefresh, toast, useUiStore } from '../components/store'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { ARCHETYPE_META, type Archetype } from '../../engine/league/archetypes'
import { ATTRIBUTE_GROUPS, attrLabel, type KeyValueStore } from '../lib/playerSearchFilters'
import {
  DEFAULT_MARKET_FILTERS, activeFilterCount, deleteMarketSearch, filterMarket, liveMarketAttrs, loadMarketSearches,
  marketRows, needToMarketFilters, rowBase, rowCost, storeMarketSearch,
  type MarketFilters, type MarketRow, type SavedMarketSearch,
} from '../lib/faMarketFilters'
import { t } from '../i18n'

const PAGE = 60

const INTEREST_META: Record<'keen' | 'warm' | 'cold', { label: string; color: string }> = {
  keen: { label: 'Keen', color: 'var(--success, #4caf7d)' },
  warm: { label: 'Warm', color: 'var(--amber, #d6a056)' },
  cold: { label: 'Cold', color: 'var(--muted)' },
}

const STANDING_META: Record<'leading' | 'competitive' | 'trailing', { label: string; color: string }> = {
  leading: { label: 'Leading', color: 'var(--success, #4caf7d)' },
  competitive: { label: 'Contested', color: 'var(--amber, #d6a056)' },
  trailing: { label: 'Trailing', color: 'var(--danger, #e0575b)' },
}

const ROLE_RANK: Record<string, number> = { elite: 6, top: 5, middle: 4, bottom: 3, depth: 2, fringe: 1 }

/** The one market table: UFAs and RFAs share every column. */
const MARKET_COLS = sortColumns<MarketRow>()([
  { key: 'star', label: '', value: (r) => (r.kind === 'ufa' && r.fa.shortlisted ? 1 : 0), style: { width: 24 }, title: 'Shortlisted first' },
  { key: 'name', label: 'Player', value: (r) => rowBase(r).name },
  { key: 'posAge', label: 'Pos / Age', value: (r) => rowBase(r).age, initialDir: 'asc' },
  { key: 'hand', label: 'Shoots', value: (r) => rowBase(r).handedness ?? null },
  { key: 'read', label: 'Our read', value: (r) => rowBase(r).overall, title: "Your scouts' read. A range where they haven't seen enough" },
  { key: 'role', label: 'Role', value: (r) => ROLE_RANK[rowBase(r).roleTier?.key ?? ''] ?? null, title: 'Where our read slots him on a league depth chart' },
  { key: 'ask', label: 'Ask', value: (r) => rowCost(r).salary, title: "His ask; for an RFA, the offer sheet it takes" },
  { key: 'market', label: 'Market', value: (r) => (r.kind === 'ufa' ? (r.fa.interest === 'keen' ? 2 : r.fa.interest === 'warm' ? 1 : 0) : -1) },
  { key: 'clock', label: 'Clock', value: (r) => (r.kind === 'ufa' ? r.fa.decidesInDays : null), initialDir: 'asc', title: 'Days until he decides between the offers on the table' },
  { key: 'act', label: '' },
])

function safeStorage(): KeyValueStore | undefined {
  try { return window.localStorage } catch { return undefined }
}

/** The roster stop: what's holding the calendar and the GM's own emergency fill. */
function RosterStopNotice(): JSX.Element | null {
  const client = useClient()
  const bump = useUiStore((s) => s.bump)
  const { data: dash, refetch } = useScreenData<DashboardView>(
    () => client.getDashboard(),
    (r) => (r.type === 'dashboard' ? r.dashboard : null)
  )
  const [busy, setBusy] = useState(false)
  if (!dash?.rosterStop) return null
  const press = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    try {
      const res = await client.signEmergencyRoster()
      if (res.type === 'error') { toast(res.message, 'error'); return }
      if (res.type === 'emergencyCoverSigned') toast(res.message, 'success')
      bump()
      refetch()
    } finally {
      setBusy(false)
    }
  }
  return (
    <Notice kind="warn">
      <div style={{ display: 'flex', gap: 'var(--sp-3)', alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ flex: 1, minWidth: 260 }}>{dash.rosterStop}</span>
        <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => void press()} title="The cheapest bodies it takes to reach the legal minimum, one year each">
          {busy ? 'Signing…' : 'Sign the emergency bodies'}
        </button>
      </div>
    </Notice>
  )
}

function CapLine({ finance }: { finance: FinanceView | null }): JSX.Element | null {
  if (!finance) return null
  const pct = Math.min(100, (finance.capUsed / finance.salaryCap) * 100)
  const over = finance.capUsed > finance.salaryCap
  return (
    <div>
      <div className="row-between small" style={{ marginBottom: 3 }}>
        <span className="muted">Cap space</span>
        <span className="mono" style={{ color: over ? 'var(--danger)' : undefined }}>
          {fmtMoney(finance.salaryCap - finance.capUsed)}
        </span>
      </div>
      <div style={{ height: 5, background: 'var(--bg0)', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: over ? 'var(--danger)' : 'rgb(var(--accent-rgb, 108,92,231))' }} />
      </div>
    </div>
  )
}

/** The compact strip at the very top: offers you have out (and offer sheets
 *  waiting on a match), each with a way straight back into the talks, plus the
 *  men coming to camp on a tryout. Hidden when there is nothing out. */
function TopStrip(props: { hub: FaHubView | null; rfa: RfaBoardView | null; camp: CampInvitesView | null; onCampChanged: () => void }): JSX.Element | null {
  const nav = useNav()
  const client = useClient()
  const [busy, setBusy] = useState(false)
  const offers = (props.hub?.rows ?? []).filter((r) => r.pendingOffer)
  const sheets = (props.rfa?.rows ?? []).filter((r) => r.pending)
  const invited = props.camp?.invited ?? []
  if (offers.length === 0 && sheets.length === 0 && invited.length === 0) return null

  const withdraw = async (playerId: string, name: string): Promise<void> => {
    if (busy) return
    setBusy(true)
    try {
      const r = await client.toggleCampInvite(playerId)
      if (r.type === 'campInviteResult') {
        if (!r.ok) toast(r.message ?? 'That did not go through.', 'error')
        else toast(`${name} is off the camp list.`, 'success')
        props.onCampChanged()
        bumpRefresh()
      } else if (r.type === 'error') toast(r.message, 'error')
    } finally { setBusy(false) }
  }

  const cell: CSSProperties = { padding: '4px 8px', fontSize: 12, whiteSpace: 'nowrap' }
  return (
    <div className="panel fa-strip" style={{ padding: '8px 10px' }}>
      {(offers.length > 0 || sheets.length > 0) && (
        <>
          <div className="stat-tile-k" style={{ marginBottom: 4 }}>Your standing offers ({offers.length + sheets.length})</div>
          <table className="table" style={{ marginBottom: invited.length > 0 ? 8 : 0 }}>
            <tbody>
              {offers.map((r) => {
                const po = r.pendingOffer!
                const meta = STANDING_META[po.standing]
                return (
                  <tr key={r.playerId}>
                    <td style={cell}><PlayerLink playerId={r.playerId} name={r.name} /> <span className="muted">{r.position} · {r.age}</span></td>
                    <td style={cell} className="mono">You: {fmtMoney(po.salary)} × {po.years}</td>
                    <td style={cell} className="mono muted">His ask: {fmtMoney(r.askSalary)} × {r.askYears}</td>
                    <td style={cell}><span className="chip" style={{ fontSize: 10, color: meta.color, borderColor: meta.color }}>{meta.label}</span></td>
                    <td style={cell} className="muted">{po.decidesInDays > 0 ? `decides in ~${po.decidesInDays}d` : 'decides today'}</td>
                    <td style={{ ...cell, whiteSpace: 'normal', maxWidth: 360 }} className="muted" title={po.standingNote}>
                      <span style={{ display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{po.standingNote}</span>
                    </td>
                    <td style={{ ...cell, textAlign: 'right' }}>
                      <button className="btn btn-sm btn-primary" onClick={() => nav.navigate('negotiation', { playerId: r.playerId })}>Back to the table</button>
                    </td>
                  </tr>
                )
              })}
              {sheets.map((s) => (
                <tr key={s.playerId}>
                  <td style={cell}><PlayerLink playerId={s.playerId} name={s.name} /> <span className="chip" style={{ fontSize: 9, marginLeft: 4 }}>RFA</span></td>
                  <td style={cell} className="mono">Sheet: {fmtMoney(s.pending!.salary)} × {s.pending!.years}</td>
                  <td style={cell} className="mono muted">His ask: {fmtMoney(s.askSalary)} × {s.askYears}</td>
                  <td style={cell}><span className="chip" style={{ fontSize: 10, color: 'var(--amber, #d6a056)', borderColor: 'var(--amber, #d6a056)' }}>Signed, {s.teamAbbr} deciding</span></td>
                  <td style={cell} className="muted">{s.pending!.daysLeft > 0 ? `${s.pending!.daysLeft}d to match` : 'deciding today'}</td>
                  <td style={cell} className="muted">If they let him go: {s.compLabel}</td>
                  <td style={cell} />
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {invited.length > 0 && (
        <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="stat-tile-k" style={{ marginRight: 4 }}>Coming to camp on a tryout ({invited.length})</span>
          {invited.map((p) => (
            <span key={p.playerId} className="chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
              <PlayerLink playerId={p.playerId} name={p.name} />
              <span className="muted">{p.position} · {p.kind === 'amateur' ? 'amateur tryout' : 'PTO'}</span>
              {!props.camp?.locked && !props.camp?.closedReason && (
                <button
                  className="btn btn-ghost"
                  style={{ padding: '0 4px', fontSize: 11, lineHeight: 1 }}
                  title="Withdraw the invite"
                  disabled={busy}
                  onClick={() => void withdraw(p.playerId, p.name)}
                >×</button>
              )}
            </span>
          ))}
          {props.camp?.locked && <span className="muted small">Camp is set. The list is locked.</span>}
        </div>
      )}
    </div>
  )
}

/** "What you need", compact: each slot need is a one-click filter, and "Fill my
 *  needs" keeps anyone who answers any of them. */
function NeedsSide(props: {
  needs: OffseasonNeedsView | null
  active: boolean
  onFill: () => void
  onNeed: (c: NeedCriteriaView) => void
}): JSX.Element | null {
  const n = props.needs
  if (!n) return null
  const room = n.capCeiling - n.committed
  const slots = n.needs.filter((x) => x.kind === 'slot' && x.criteria)
  const cap = n.needs.find((x) => x.kind === 'cap')
  const sev = (s: 1 | 2 | 3): string => (s === 3 ? 'var(--danger, #e0575b)' : s === 2 ? 'var(--amber, #d6a056)' : 'var(--muted)')
  return (
    <div className="panel" style={{ padding: 10 }}>
      <div className="stat-tile-k">What you need</div>
      <div className="small muted" style={{ marginBottom: 6 }}>Next season, {fmtMoney(room)} of room</div>
      {slots.length === 0 && !cap && <div className="small muted">The roster has no holes worth filling.</div>}
      <div className="stack" style={{ gap: 4 }}>
        {slots.map((x) => (
          <button
            key={x.id}
            className="btn btn-ghost btn-sm"
            style={{ justifyContent: 'flex-start', textAlign: 'left', whiteSpace: 'normal', display: 'flex', gap: 6, alignItems: 'baseline' }}
            title={`${x.why} Click to show the market's answers.`}
            onClick={() => props.onNeed(x.criteria!)}
          >
            <span style={{ width: 6, height: 6, borderRadius: 3, background: sev(x.severity), flex: '0 0 auto', alignSelf: 'center' }} />
            <span>{x.label.charAt(0).toUpperCase() + x.label.slice(1)}</span>
          </button>
        ))}
        {cap && <div className="small" style={{ color: 'var(--danger, #e0575b)' }} title={cap.why}>{cap.label.charAt(0).toUpperCase() + cap.label.slice(1)} to clear</div>}
      </div>
      {slots.length > 0 && (
        <button
          className={`btn btn-sm ${props.active ? 'btn-primary' : ''}`}
          style={{ marginTop: 8, width: '100%' }}
          onClick={props.onFill}
          title="Keep only the men who answer one of these needs"
        >
          {props.active ? 'Filling my needs ✓' : 'Fill my needs'}
        </button>
      )}
    </div>
  )
}

function SavedSearches(props: {
  careerKey: string | null
  filters: MarketFilters
  onLoad: (f: MarketFilters) => void
}): JSX.Element | null {
  const [list, setList] = useState<SavedMarketSearch[]>([])
  const [name, setName] = useState('')
  useEffect(() => {
    if (props.careerKey) setList(loadMarketSearches(safeStorage(), props.careerKey))
  }, [props.careerKey])
  if (!props.careerKey) return null
  const key = props.careerKey
  const save = (): void => {
    const n = name.trim()
    if (!n) return
    setList(storeMarketSearch(safeStorage(), key, list, { name: n, filters: props.filters }))
    setName('')
    toast(`Saved "${n}".`, 'success')
  }
  return (
    <div className="panel" style={{ padding: 10 }}>
      <div className="stat-tile-k" style={{ marginBottom: 6 }}>Saved searches</div>
      {list.length === 0 && <div className="small muted" style={{ marginBottom: 6 }}>Set the filters, name it, save it.</div>}
      <div className="stack" style={{ gap: 3, marginBottom: 6 }}>
        {list.map((s) => (
          <div key={s.name} className="row" style={{ gap: 4, alignItems: 'center' }}>
            <button className="btn btn-ghost btn-sm" style={{ flex: 1, justifyContent: 'flex-start' }} onClick={() => props.onLoad(s.filters)}>{s.name}</button>
            <button className="btn btn-ghost btn-sm" aria-label={`Delete ${s.name}`} title="Delete" onClick={() => setList(deleteMarketSearch(safeStorage(), key, list, s.name))}>×</button>
          </div>
        ))}
      </div>
      <div className="row" style={{ gap: 4 }}>
        <input className="input" placeholder="Name this search" value={name} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') save() }}
          style={{ flex: 1, minWidth: 0, padding: '3px 8px', fontSize: 12 }} />
        <button className="btn btn-sm" disabled={!name.trim()} onClick={save}>Save</button>
      </div>
    </div>
  )
}

const SELECT: CSSProperties = { fontSize: 12, padding: '3px 6px', width: 'auto', flex: '0 0 auto' }

export function FreeAgentMarketScreen(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const version = useUiStore((s) => s.version)
  const [f, setF] = useState<MarketFilters>(DEFAULT_MARKET_FILTERS)
  const [shown, setShown] = useState(PAGE)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const set = (patch: Partial<MarketFilters>): void => { setF((x) => ({ ...x, ...patch })); setShown(PAGE) }

  const { data: hub, loading, error, refetch: refetchHub } = useScreenData(
    () => client.getFaHub(),
    (r) => (r.type === 'faHub' ? r.faHub : null)
  )
  const { data: finance } = useScreenData<FinanceView>(
    () => client.getFinances(),
    (r) => (r.type === 'finances' ? r.finances : null)
  )
  const { data: rfa, refetch: refetchRfa } = useScreenData<RfaBoardView>(
    () => client.getRfaBoard(),
    (r) => (r.type === 'rfaBoard' ? r.board : null)
  )
  const { data: needs } = useScreenData<OffseasonNeedsView>(
    () => client.getOffseasonNeeds(),
    (r) => (r.type === 'offseasonNeeds' ? r.needs : null)
  )
  const { data: camp, refetch: refetchCamp } = useScreenData<CampInvitesView>(
    () => client.getCampInvites(),
    (r) => (r.type === 'campInvites' ? r.invites : null)
  )

  const all = useMemo(() => marketRows(hub?.rows ?? [], rfa?.windowOpen ? rfa.rows.filter((r) => !r.pending) : []), [hub, rfa])
  const needCriteria = useMemo(() => (needs?.needs ?? []).flatMap((n) => (n.kind === 'slot' && n.criteria ? [n.criteria] : [])), [needs])
  const capRoom = hub?.capSpace ?? 0

  // The attribute filter runs in the worker, on our read (the same fog the
  // Players search keeps), restricted to the market's own names.
  const attrs = liveMarketAttrs(f)
  const attrKey = JSON.stringify(attrs) + `|${all.length}|${version}`
  const [attrPass, setAttrPass] = useState<{ ids: Set<string>; unread: number } | null>(null)
  const [careerKey, setCareerKey] = useState<string | null>(null)
  const ids = useRef<string[]>([])
  ids.current = all.map((r) => r.id)
  useEffect(() => {
    let live = true
    if (attrs.length === 0) {
      setAttrPass(null)
      if (!careerKey) {
        void client.searchPlayers({ ids: [], limit: 1 }).then((r) => {
          if (live && r.type === 'playerSearch' && r.playerSearch.careerKey) setCareerKey(r.playerSearch.careerKey)
        })
      }
      return () => { live = false }
    }
    const timer = setTimeout(() => {
      const run = async (): Promise<void> => {
        const pass = new Set<string>()
        let unread = 0
        for (let offset = 0; offset < 2000; offset += 200) {
          const r = await client.searchPlayers({ ids: ids.current, attributes: attrs, limit: 200, offset })
          if (r.type !== 'playerSearch') break
          if (r.playerSearch.careerKey) setCareerKey(r.playerSearch.careerKey)
          for (const row of r.playerSearch.rows) pass.add(row.playerId)
          unread = r.playerSearch.attrUnread ?? 0
          if (offset + 200 >= r.playerSearch.total) break
        }
        if (live) setAttrPass({ ids: pass, unread })
      }
      void run()
    }, 160)
    return () => { live = false; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attrKey, client])

  const filtered = useMemo(() => {
    const quick = filterMarket(all, f, { capRoom, needs: needCriteria })
    return attrPass ? quick.filter((r) => attrPass.ids.has(r.id)) : quick
  }, [all, f, capRoom, needCriteria, attrPass])
  const sort = useTableSort(filtered, MARKET_COLS, { key: null })
  const page = sort.sorted.slice(0, shown)

  const typeOptions = useMemo(() => {
    const seen = new Set(all.map((r) => rowBase(r).archetype?.key).filter((k): k is string => !!k))
    return (Object.keys(ARCHETYPE_META) as Archetype[]).filter((k) => seen.has(k)).map((k) => [k, ARCHETYPE_META[k].label] as const)
  }, [all])

  const star = async (playerId: string): Promise<void> => {
    const r = await client.toggleFaShortlist(playerId)
    if (r.type === 'error') toast(r.message, 'error')
    else refetchHub()
  }

  const askAgent = async (playerId: string): Promise<void> => {
    const r = await client.askFaAgent(playerId)
    if (r.type === 'agentRead') toast(r.text, 'info')
    else if (r.type === 'error') toast(r.message, 'error')
  }

  const offerSheet = async (playerId: string, salary: number, years: number): Promise<void> => {
    const r = await client.submitOfferSheet(playerId, salary, years)
    if (r.type === 'offerSheetResult') {
      toast(r.message, r.ok ? (r.pending ? 'info' : 'success') : 'error')
      refetchRfa()
      refetchHub()
    } else if (r.type === 'error') toast(r.message, 'error')
  }

  const tableOffer = async (playerId: string, salary: number, years: number): Promise<void> => {
    const r = await client.submitFaOffer(playerId, salary, years)
    if (r.type === 'faOfferResult') { toast(r.message, r.ok ? 'success' : 'error'); refetchHub() }
    else if (r.type === 'error') toast(r.message, 'error')
  }

  const offseasonFa = hub?.windowOpen ?? false
  const rfaCount = all.filter((r) => r.kind === 'rfa').length
  const nActive = activeFilterCount(f)

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.freeAgents')} help="rfaUfa">
        <span className="muted small">Every man you can get, one list. Every talk starts with his agent.</span>
      </ScreenHeader>
      <ScreenStateNotices loading={loading && !hub} error={error} empty={false} emptyText="" />

      <RosterStopNotice />

      <TopStrip hub={hub} rfa={rfa} camp={camp} onCampChanged={refetchCamp} />

      <div className="fa-layout" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 250px', gap: 'var(--sp-3)', alignItems: 'start' }}>
        <Panel title={`The open market: ${all.length} available${rfaCount > 0 ? `, ${rfaCount} of them RFAs` : ''}`}>
          {/* quick filters */}
          <div className="row" style={{ gap: 6, marginBottom: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            {(['all', 'F', 'C', 'W', 'D', 'G'] as const).map((p) => (
              <button key={p} className={`chip${f.pos === p ? ' chip-accent' : ''}`} style={{ cursor: 'pointer', border: 'none', fontSize: 11 }} onClick={() => set({ pos: p })}>
                {p === 'all' ? 'All' : p === 'F' ? 'Forwards' : p === 'C' ? 'Centres' : p === 'W' ? 'Wingers' : p === 'D' ? 'Defence' : 'Goalies'}
              </button>
            ))}
            <span style={{ width: 1, height: 16, background: 'var(--line)' }} />
            {(['all', 'ufa', 'rfa', 'shortlist'] as const).map((s) => (
              <button key={s} className={`chip${f.status === s ? ' chip-accent' : ''}`} style={{ cursor: 'pointer', border: 'none', fontSize: 11 }} onClick={() => set({ status: s })}>
                {s === 'all' ? 'UFA + RFA' : s === 'ufa' ? 'UFAs' : s === 'rfa' ? 'RFAs (offer sheet)' : 'Shortlist'}
              </button>
            ))}
            <span style={{ flex: 1 }} />
            <input className="input" placeholder="Search name…" value={f.text} onChange={(e) => set({ text: e.target.value })}
              style={{ width: 170, padding: '4px 10px', fontSize: 12 }} />
          </div>
          <div className="row" style={{ gap: 6, marginBottom: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <select className="select" style={SELECT} value={f.age} onChange={(e) => set({ age: e.target.value as MarketFilters['age'] })} aria-label="Age">
              <option value="any">Any age</option><option value="u23">Under 23</option><option value="23-27">23 to 27</option>
              <option value="28-31">28 to 31</option><option value="32+">32 and up</option>
            </select>
            <select className="select" style={SELECT} value={f.ask} onChange={(e) => set({ ask: e.target.value as MarketFilters['ask'] })} aria-label="Ask">
              <option value="any">Any ask</option><option value="1">Up to $1M</option><option value="2.5">Up to $2.5M</option>
              <option value="5">Up to $5M</option><option value="room">Fits my cap room</option>
            </select>
            <select className="select" style={SELECT} value={f.term} onChange={(e) => set({ term: e.target.value as MarketFilters['term'] })} aria-label="Term">
              <option value="any">Any term</option><option value="1">One year</option><option value="2-3">2 to 3 years</option><option value="4+">4 years or more</option>
            </select>
            <select className="select" style={SELECT} value={f.hand} onChange={(e) => set({ hand: e.target.value as MarketFilters['hand'] })} aria-label="Shoots">
              <option value="">Shoots either</option><option value="L">Shoots left</option><option value="R">Shoots right</option>
            </select>
            <select className="select" style={SELECT} value={f.role} onChange={(e) => set({ role: e.target.value as MarketFilters['role'] })} aria-label="Role">
              <option value="any">Any role</option><option value="elite">Elite</option>
              <option value="top">Top six, top pair, No. 1</option><option value="middle">Third line, second pair, 1B</option>
              <option value="bottom">Fourth line, third pair, backup</option><option value="depthOrFringe">Depth or fringe</option>
            </select>
            <select className="select" style={SELECT} value={f.type} onChange={(e) => set({ type: e.target.value })} aria-label="Player type">
              <option value="">Any type</option>
              {typeOptions.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              <option value="unread">Not typed yet</option>
            </select>
            <select className="select" style={SELECT} value={f.read} onChange={(e) => set({ read: e.target.value })} aria-label="Our scouts' read">
              <option value="">Any read</option><option value="2">Our read 2★ and up</option><option value="2.5">2½★ and up</option>
              <option value="3">3★ and up</option><option value="3.5">3½★ and up</option><option value="4">4★ and up</option>
            </select>
            <button className={`btn btn-sm${showAdvanced || attrs.length > 0 ? ' btn-primary' : ' btn-ghost'}`} onClick={() => setShowAdvanced((v) => !v)}>
              Attributes{attrs.length > 0 ? ` (${attrs.length})` : ''}
            </button>
            {nActive > 0 && <button className="btn btn-ghost btn-sm" onClick={() => { setF(DEFAULT_MARKET_FILTERS); setShown(PAGE) }}>Clear filters</button>}
          </div>

          {showAdvanced && (
            <div className="panel" style={{ padding: 8, marginBottom: 8, background: 'var(--bg1, var(--bg0))' }}>
              <div className="small muted" style={{ marginBottom: 6 }}>
                Any attribute, on the 1 to 20 scale the profile shows, read by your scouts. A man they haven't seen enough of can't pass.
              </div>
              {f.attrs.map((r, i) => (
                <div key={i} className="row" style={{ gap: 6, alignItems: 'center', marginBottom: 4 }}>
                  <select className="select" value={r.key} style={{ ...SELECT, width: 190 }}
                    onChange={(e) => set({ attrs: f.attrs.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)) })}>
                    {ATTRIBUTE_GROUPS.map((g) => (
                      <optgroup key={g.group} label={g.group}>
                        {g.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </optgroup>
                    ))}
                  </select>
                  <select className="select" value={r.op} style={{ ...SELECT, width: 56 }}
                    onChange={(e) => set({ attrs: f.attrs.map((x, j) => (j === i ? { ...x, op: e.target.value as 'gte' | 'lte' } : x)) })}>
                    <option value="gte">≥</option><option value="lte">≤</option>
                  </select>
                  <input className="input" value={r.value} inputMode="numeric" placeholder="1–20" style={{ width: 52, padding: '3px 6px', fontSize: 12 }}
                    onChange={(e) => set({ attrs: f.attrs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} />
                  <button className="btn btn-ghost btn-sm" aria-label={`Remove ${attrLabel(r.key)}`} onClick={() => set({ attrs: f.attrs.filter((_, j) => j !== i) })}>×</button>
                </div>
              ))}
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <button className="btn btn-ghost btn-sm" onClick={() => set({ attrs: [...f.attrs, { key: 'speed', op: 'gte', value: '' }] })}>+ Add attribute</button>
                {attrPass && attrPass.unread > 0 && (
                  <span className="small muted">{attrPass.unread} more might fit, but your scouts haven't seen enough of them to say.</span>
                )}
              </div>
            </div>
          )}

          {all.length === 0 ? (
            <Notice kind="info">
              The board is momentarily clear. The league's unsigned depth has all found homes.
              More names hit the market as clubs make cuts and clear cap space.
            </Notice>
          ) : (
            <>
              {f.needs && <div className="small" style={{ marginBottom: 6, color: 'var(--accent)' }}>Showing the men who answer one of your needs. <button className="btn btn-ghost btn-sm" onClick={() => set({ needs: false })}>Show everyone</button></div>}
              <div className="table-wrap">
                <table className="table fa-market">
                  <thead>
                    <tr>
                      <SortHeaders columns={MARKET_COLS} sortKey={sort.sortKey} dir={sort.dir} onSort={sort.sortBy} />
                    </tr>
                  </thead>
                  <tbody>
                    {page.map((r) => r.kind === 'ufa'
                      ? <UfaRow key={r.id} row={r} capSpace={capRoom} offseasonFa={offseasonFa}
                          onStar={star} onAsk={askAgent} onTable={tableOffer} onTalk={(id) => nav.navigate('negotiation', { playerId: id })} />
                      : <RfaRow key={r.id} row={r} capSpace={finance ? finance.salaryCap - finance.capUsed : 0} onSheet={offerSheet} />)}
                    {filtered.length === 0 && (
                      <tr><td colSpan={MARKET_COLS.length} className="muted small" style={{ padding: 12 }}>No names match the filters.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              {filtered.length > shown && (
                <div style={{ display: 'flex', justifyContent: 'center', gap: 8, alignItems: 'center', marginTop: 8 }}>
                  <span className="small muted">Showing {shown} of {filtered.length}</span>
                  <button className="btn btn-sm" onClick={() => setShown((n) => n + PAGE)}>Show {Math.min(PAGE, filtered.length - shown)} more</button>
                </div>
              )}
              {rfaCount > 0 && f.status !== 'ufa' && (
                <p className="muted small" style={{ marginTop: 8, marginBottom: 0 }}>
                  An RFA is another club's man, unsigned to terms. Your offer sheet is the only way to him: he signs it, his club has
                  five market days to match, or he's yours and your own picks go to them. <HelpLink topic="offerSheets" />
                </p>
              )}
            </>
          )}
        </Panel>

        <div className="stack fa-side" style={{ gap: 'var(--sp-3)', position: 'sticky', top: 8 }}>
          <div className="panel" style={{ padding: 10 }}><CapLine finance={finance ?? null} /></div>
          <NeedsSide
            needs={needs}
            active={f.needs}
            onFill={() => set({ needs: !f.needs })}
            onNeed={(c) => { setF(needToMarketFilters(c)); setShown(PAGE) }}
          />
          <SavedSearches careerKey={careerKey} filters={f} onLoad={(x) => { setF(x); setShown(PAGE); if (x.attrs.length > 0) setShowAdvanced(true) }} />
        </div>
      </div>
    </section>
  )
}

/** Player cell: face, name, the type chip (as the roster shows it) and tags. */
function NameCell({ row, tags }: { row: MarketRow; tags: JSX.Element | null }): JSX.Element {
  const b = rowBase(row)
  return (
    <td>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <PlayerFace faceId={b.faceId} name={b.name} size={22} />
        <PlayerLink playerId={b.playerId} name={b.name} />
        {b.archetype
          ? <span className="squad-arch" title={b.archetype.descriptors.length > 0 ? b.archetype.descriptors.join(' · ') : b.archetype.label}>{b.archetype.label}</span>
          : <span className="muted" style={{ fontSize: 10, fontStyle: 'italic' }} title="Your scouts haven't seen enough of him to type him">not typed</span>}
        {tags}
      </span>
    </td>
  )
}

function ReadCell({ row }: { row: MarketRow }): JSX.Element {
  const b = rowBase(row)
  return (
    <td title={b.scouted ? `Your scouts' read. ${b.scouted.knowledge < 50 ? 'Thin: they have barely seen him.' : 'A fair look.'}` : "Your scouts' read"}>
      {b.scouted ? <OverallStars value={b.overall} lo={b.scouted.overallLo} hi={b.scouted.overallHi} /> : <OverallStars value={b.overall} />}
      {/* Narrow windows drop the Role column and say it here. */}
      {b.roleTier && <div className="fa-role-under">{b.roleTier.label}</div>}
    </td>
  )
}

function UfaRow(props: {
  row: Extract<MarketRow, { kind: 'ufa' }>
  capSpace: number
  offseasonFa: boolean
  onStar: (id: string) => Promise<void>
  onAsk: (id: string) => Promise<void>
  onTable: (id: string, salary: number, years: number) => Promise<void>
  onTalk: (id: string) => void
}): JSX.Element {
  const fa = props.row.fa
  const im = INTEREST_META[fa.interest]
  const capTight = fa.askSalary > props.capSpace
  const tags = (
    <>
      {fa.hot && <span className="chip chip-danger" style={{ fontSize: 9 }} title="Multiple clubs circling: he negotiates from strength">HOT</span>}
      {fa.inTalks && <span className="chip chip-violet" style={{ fontSize: 9 }}>in talks</span>}
      {fa.campInvited && <span className="chip" style={{ fontSize: 9 }} title="Invited to your camp on a tryout">camp invite</span>}
    </>
  )
  return (
    <tr style={fa.shortlisted ? { background: 'rgba(var(--accent-rgb, 108,92,231), 0.06)' } : undefined}>
      <td>
        <button
          title={fa.shortlisted ? 'Remove from shortlist' : 'Track this player: you get told if someone signs him'}
          onClick={() => void props.onStar(fa.playerId)}
          style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: fa.shortlisted ? 'var(--amber, #d6a056)' : 'var(--line)' }}
        >
          <Icon size={16}>{fa.shortlisted ? <Icons.Star /> : <Icons.StarOutline />}</Icon>
        </button>
      </td>
      <NameCell row={props.row} tags={tags} />
      <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fa.position} · {fa.age}</td>
      <td className="muted small">{fa.handedness ?? ''}</td>
      <ReadCell row={props.row} />
      <td className="small" style={{ whiteSpace: 'nowrap' }}>{fa.roleTier?.label ?? ''}</td>
      <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
        {fmtMoney(fa.askSalary)} × {fa.askYears}yr
        {fa.askSoftened && <span className="chip fa-softening" style={{ fontSize: 9, marginLeft: 6, color: 'var(--success)', borderColor: 'var(--success)' }} title="His camp is dropping the ask as the summer drags on">softening</span>}
        {capTight && <div style={{ color: 'var(--danger)', fontSize: 10 }}>over your cap</div>}
      </td>
      <td style={{ fontSize: 11.5, maxWidth: 260, whiteSpace: 'normal' }}>
        <span style={{ color: im.color, fontWeight: 700 }} title={[fa.interestNote, fa.wants].filter(Boolean).join(' ')}>{im.label}</span>
        {fa.bids && fa.bids.length > 0 && (
          <div style={{ marginTop: 2, fontSize: 11, color: 'var(--muted)', lineHeight: 1.45 }} title={props.offseasonFa ? 'Real offers from AI clubs, in the order he ranks them' : 'The clubs that would step in with these terms if you table him an offer'}>
            <span style={{ color: props.offseasonFa && fa.bids.length >= 3 ? 'var(--danger)' : 'var(--muted)', fontWeight: 700 }}>{props.offseasonFa ? 'On the table: ' : 'Would step in: '}</span>
            {fa.bids.slice(0, 2).map((b) => `${b.teamAbbr} ${fmtMoney(b.salary)}×${b.years}`).join(' · ')}{(fa.rivals?.length ?? 0) > 2 ? ` +${(fa.rivals?.length ?? 0) - 2}` : ''}
            {fa.lean && <div style={{ color: 'var(--text)' }}>{fa.lean}</div>}
          </div>
        )}
        <button
          onClick={() => void props.onAsk(fa.playerId)}
          title="Ask his agent what the market looks like (he won't always say)"
          style={{ display: 'block', background: 'none', border: 'none', padding: 0, marginTop: 1, cursor: 'pointer', fontSize: 11, color: 'var(--accent)' }}
        >
          ask {fa.agentName} →
        </button>
      </td>
      <td>
        {!props.offseasonFa
          ? <span className="muted" style={{ fontSize: 10 }} title="Out of the July market he decides only when someone tables an offer, the next day">on an offer</span>
          : fa.decidesInDays <= 0
          ? <span className="chip chip-danger" style={{ fontSize: 10 }}>any day</span>
          : <span className={`chip${fa.decidesInDays <= 2 ? ' chip-warn' : ''}`} style={{ fontSize: 10 }}>~{fa.decidesInDays}d</span>}
      </td>
      <td>
        <div className="stack" style={{ gap: 3, alignItems: 'flex-end' }}>
          <button className="btn btn-primary" style={{ padding: '3px 12px', fontSize: 12, whiteSpace: 'nowrap' }} onClick={() => props.onTalk(fa.playerId)}>
            {fa.inTalks || fa.pendingOffer ? 'Back to the table' : 'Open talks →'}
          </button>
          {fa.pendingOffer ? (
            <span className="chip" style={{ fontSize: 9, whiteSpace: 'nowrap', color: STANDING_META[fa.pendingOffer.standing].color, borderColor: STANDING_META[fa.pendingOffer.standing].color }} title={fa.pendingOffer.standingNote}>
              {STANDING_META[fa.pendingOffer.standing].label} · {fmtMoney(fa.pendingOffer.salary)}×{fa.pendingOffer.years}
            </span>
          ) : props.offseasonFa ? (
            <button className="btn btn-ghost" style={{ padding: '2px 10px', fontSize: 10, whiteSpace: 'nowrap' }}
              title="Table a standing offer at his ask. He'll weigh it against rivals and get back to you"
              onClick={() => void props.onTable(fa.playerId, fa.askSalary, fa.askYears)}>
              Table offer (his ask)
            </button>
          ) : null}
        </div>
      </td>
    </tr>
  )
}

function RfaRow(props: { row: Extract<MarketRow, { kind: 'rfa' }>; capSpace: number; onSheet: (id: string, salary: number, years: number) => Promise<void> }): JSX.Element {
  const r = props.row.rfa
  const capTight = r.offerSalary > props.capSpace
  const tags = <span className="chip chip-warn" style={{ fontSize: 9 }} title={`${r.teamAbbr} hold his rights. An offer sheet is the way to him`}>RFA · {r.teamAbbr}</span>
  return (
    <tr>
      <td />
      <NameCell row={props.row} tags={tags} />
      <td className="muted" style={{ whiteSpace: 'nowrap' }}>{r.position} · {r.age}</td>
      <td className="muted small">{r.handedness ?? ''}</td>
      <ReadCell row={props.row} />
      <td className="small" style={{ whiteSpace: 'nowrap' }}>{r.roleTier?.label ?? ''}</td>
      <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
        <div title="The sheet it takes to pry him loose">Sheet {fmtMoney(r.offerSalary)} × {r.offerYears}yr</div>
        <div className="muted" style={{ fontSize: 10 }}>his ask {fmtMoney(r.askSalary)} × {r.askYears}</div>
        {capTight && <div style={{ color: 'var(--danger)', fontSize: 10 }}>over your cap</div>}
      </td>
      <td style={{ fontSize: 11.5, maxWidth: 280 }}>
        <span style={{ fontWeight: 700 }}>Offer sheet</span>
        <span className="muted" style={{ marginLeft: 6 }}>If {r.teamAbbr} don't match, you send {r.compLabel}.</span>
      </td>
      <td><span className="muted" style={{ fontSize: 10 }} title="Once he signs, his club has five market days to match">5d to match</span></td>
      <td>
        <div className="stack" style={{ gap: 3, alignItems: 'flex-end' }}>
          <button
            className="btn btn-primary"
            style={{ padding: '3px 12px', fontSize: 12, whiteSpace: 'nowrap' }}
            title={capTight ? 'You may not have the cap room to fit this sheet' : `Tender ${fmtMoney(r.offerSalary)} × ${r.offerYears}. ${r.teamAbbr} then have five market days to match`}
            onClick={() => void props.onSheet(r.playerId, r.offerSalary, r.offerYears)}
          >
            Offer sheet
          </button>
        </div>
      </td>
    </tr>
  )
}

