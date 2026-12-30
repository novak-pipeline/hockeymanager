import { useEffect, useMemo, useRef, useState } from 'react'
import type { TentpoleView, TradeEvaluation, TradesView } from '../../worker/protocol'
import type {
  ClubNeedView,
  ClubNeedsView,
  MyBlockRowView,
  PickAssetView,
  PlayerBadge,
  TradeAssessmentView,
  TradeDraftAsset,
  TradeDraftView,
  TradeInterestView,
  TradeOfferView,
  TradePartnerView,
  TradeRumorView,
} from '../../engine/career/views'
import { assetValueTier, marketPackageValue, type TierHint } from '../../engine/league/trades'
import { openPhoneTexts } from '../lib/phoneTexts'
import { PlayerLink, useNav } from '../components/NavContext'
import { NeedsBoard } from '../components/NeedsBoard'
import { PlayerFace } from '../components/PlayerFace'
import { TeamCrest } from '../components/Crest'
import { OverallStars, PotentialStars } from '../components/Stars'
import { Notice, Panel, ScreenHeader, ScreenStateNotices } from '../components/ui'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { fmtMoney } from '../components/format'
import { useClient, useScreenData } from '../hooks/useSim'
import { useUserTeamId } from '../components/UserTeamContext'
import { toast } from '../components/store'
import {
  DEFAULT_ASSET_FILTERS, activeAssetFilterCount, browseAssets,
  type AssetFilters, type AssetGroup, type AssetRow, type AssetSort,
} from '../lib/tradeAssets'
import { t } from '../i18n'

/** What a front office is after, in words. */
const PHILOSOPHY_LABEL: Record<string, string> = {
  WinNow: 'Win now', FavorYoung: 'Pays for youth', RebuildProspects: 'Collects prospects', RebuildDraft: 'Collects picks', Balanced: 'Balanced',
}

// ─── asset chips ──────────────────────────────────────────────────────────────

function OvrLabel({ badge }: { badge: PlayerBadge }): JSX.Element | null {
  if (badge.scouted && !badge.scouted.exact) {
    return (
      <OverallStars value={badge.overall} lo={badge.scouted.overallLo} hi={badge.scouted.overallHi} />
    )
  }
  if (!badge.scouted) return null
  return <OverallStars value={badge.overall} />
}

// ─── per-asset trade value ──────────────────────────────────────────────────

/**
 * Trade value, read as a METER rather than a decimal.
 *
 * A bare `22.9` reads like a spreadsheet and implies a precision the model does
 * not have, so the primary read is a tier word ("Core piece", "Star") over a
 * segmented bar, EA-NHL style.
 *
 * Playtest 2026-08-26 §D2: the number and the model's own factor list were
 * still one hover away — *"that information shouldn't be visible to the
 * player"* — which put the raw 0–100 overall back on screen (the one number
 * this game deliberately never shows; see components/Stars.tsx) alongside the
 * exact points the AI weighs. Replacing the decimal with a bar and then
 * smuggling the decimal back into its tooltip defeated the change. The hover
 * now says what the bar means in words and nothing more: a GM knows a Core
 * piece from a Depth piece; he does not get the engine's ledger.
 */
const TIER_COLOR = (tier: number): string =>
  tier >= 6 ? 'var(--success)'
  : tier >= 5 ? 'var(--accent, #f5b301)'
  : tier >= 3 ? 'var(--accent2, #e0b341)'
  : 'var(--muted)'

const METER_SEGMENTS = 6

/**
 * What each tier means around the league, in one clause. No figures.
 * Indexed by the tier number `assetValueTier` returns, so the clause always
 * elaborates the label beside it rather than quietly disagreeing with it
 * (6 Franchise · 5 Star · 4 Top-line · 3 Core piece · 2 Roster player ·
 * 1 Depth · 0 Fringe — see TIER_BANDS in engine/league/trades.ts).
 */
const TIER_BLURB: Record<number, string> = {
  6: 'the man you build a club around; it would take a haul',
  5: 'a bona fide star; clubs would empty the cupboard',
  4: 'drives a top line or a top pair',
  3: 'the sort of name a deal gets built around',
  2: 'an everyday body, not a centrepiece',
  1: 'a useful add-on to a bigger package',
  0: 'a throw-in',
}

/** The same tiers for a man priced on what he becomes. */
const PROSPECT_BLURB: Record<number, string> = {
  6: 'a once-a-decade talent; nobody moves him',
  5: 'projects as a star; it would take a haul',
  4: 'projects to the top of a lineup',
  3: 'projects as an everyday player, maybe more',
  2: 'a real chance to make it',
  1: 'a long way from the big club',
  0: 'a long way from the big club',
}

const pickHint = (round: number | undefined, slot: number | undefined): TierHint | undefined =>
  round === undefined ? undefined : { pick: { round, ...(slot !== undefined ? { slot } : {}) } }

function ValueMeter(props: {
  value?: number | undefined
  estimated?: boolean | undefined
  title?: string | undefined
  /** Hide the tier word — for tight rows where the bar alone carries it. */
  compact?: boolean | undefined
  /** What the number belongs to: a pick says its slot, a prospect what he
   *  projects to (docs/VALUE.md §4). */
  hint?: TierHint | undefined
}): JSX.Element | null {
  if (props.value === undefined) return null
  const { tier, label, fill } = assetValueTier(props.value, props.hint)
  const color = TIER_COLOR(tier)
  const lit = Math.max(1, Math.round(fill * METER_SEGMENTS))
  const hover = [
    props.title,
    props.hint?.pick
      ? label
      : `${label} — ${(props.hint?.prospect ? PROSPECT_BLURB[tier] : TIER_BLURB[tier]) ?? 'a throw-in'}${props.estimated ? '. Your scouts are still guessing at him.' : ''}`,
  ].filter(Boolean).join('\n')
  return (
    <span
      title={hover}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'help', whiteSpace: 'nowrap' }}
    >
      {!props.compact && (
        <span style={{ fontSize: 10, fontWeight: 700, color, letterSpacing: '0.2px' }}>
          {props.estimated ? '~' : ''}{label}
        </span>
      )}
      <span style={{ display: 'inline-flex', gap: 1.5, alignItems: 'center' }} aria-hidden>
        {Array.from({ length: METER_SEGMENTS }, (_, i) => (
          <span
            key={i}
            style={{
              width: 4,
              height: 9,
              borderRadius: 1,
              background: i < lit ? color : 'var(--line)',
              opacity: i < lit ? (props.estimated ? 0.6 : 1) : 0.55,
            }}
          />
        ))}
      </span>
    </span>
  )
}

function PlayerChip(props: {
  name: string
  playerId: string
  salary: number
  yearsRemaining: number
  noTradeClause?: boolean | undefined
  /** Trade value on the shared asset-value scale (same currency as pick value). */
  value?: number | undefined
  badge?: PlayerBadge | undefined
  /** Ceiling stars (outlined), shown beside the ability stars. */
  potentialStars?: number | undefined
}): JSX.Element {
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '3px 10px',
        background: 'var(--bg2)',
        border: '1px solid var(--line)',
        borderRadius: 6,
        fontSize: 12,
        whiteSpace: 'nowrap',
      }}
    >
      <PlayerLink playerId={props.playerId} name={props.name} />
      {props.badge && <OvrLabel badge={props.badge} />}
      {props.potentialStars !== undefined && <PotentialStars stars={props.potentialStars} />}
      <span style={{ color: 'var(--muted)' }}>
        {fmtMoney(props.salary)} / {props.yearsRemaining}yr
      </span>
      <ValueMeter value={props.value} compact title="Trade value" />
      {props.noTradeClause && <span className="chip chip-danger" style={{ fontSize: 10 }}>NTC</span>}
    </div>
  )
}

function PickChip(props: { pick: PickAssetView }): JSX.Element {
  const { pick } = props
  return (
    <span
      title={pick.viaAbbr ? `Originally ${pick.viaAbbr}'s pick` : undefined}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '3px 10px',
        background: 'rgba(var(--accent-rgb),0.10)',
        border: '1px solid rgba(var(--accent-rgb),0.35)',
        borderRadius: 6,
        fontSize: 12,
        color: 'var(--accent)',
        whiteSpace: 'nowrap',
      }}
    >
      {pick.label}
      {pick.viaAbbr && (
        <span style={{ color: 'var(--muted)', fontSize: 10 }}>(via {pick.viaAbbr})</span>
      )}
      <ValueMeter value={pick.value} compact hint={pickHint(pick.round, pick.pickSlot)} />
    </span>
  )
}

/** One selectable asset row in the builder. */
type TradeAssetRow = TradePartnerView['players'][number]

/** "AHL · WBS" / "JR · LDN" — where a non-roster asset actually plays. */
function FarmTag({ row }: { row: TradeAssetRow }): JSX.Element | null {
  const cls = row.assetClass ?? 'nhl'
  if (cls === 'nhl') return null
  const label = cls === 'ahl' ? 'FARM' : 'JR'
  return (
    <span
      className="chip"
      style={{ marginLeft: 6, fontSize: 9, opacity: 0.85 }}
      title={cls === 'ahl' ? 'On the farm club' : 'Rights held — still playing junior/abroad'}
    >
      {label}{row.clubAbbr ? ` · ${row.clubAbbr}` : ''}
    </span>
  )
}

// ─── club asset browser (grouped, filterable, collapsible) ─────────────────────

/** Row density, shared by both sides and kept across visits to the builder. */
let assetDensity: 'comfortable' | 'compact' = 'comfortable'

const ASSET_SORTS: Array<{ key: AssetSort; label: string }> = [
  { key: 'value', label: 'Value' },
  { key: 'rating', label: 'Rating' },
  { key: 'age', label: 'Age' },
  { key: 'cap', label: 'Cap hit' },
  { key: 'years', label: 'Years left' },
]

function AssetToggle(props: { on: boolean; label: string; title?: string; onClick: () => void }): JSX.Element {
  return (
    <button type="button" title={props.title} className={`chip${props.on ? ' chip-accent' : ''}`}
      style={{ cursor: 'pointer', border: 'none', fontSize: 11 }} onClick={props.onClick}>{props.label}</button>
  )
}

/**
 * One club's tradeable organisation as a few short groups: the big club by
 * position, then the AHL and the unsigned rights (collapsed, with counts), then
 * the picks as chips. Search, filter and sort sit on top. Clicking a row adds
 * it to the deal exactly as before.
 */
function TradeAssetBrowser(props: {
  rows: AssetRow[]
  picks: PickAssetView[]
  selectedPlayers: Set<string>
  selectedPicks: Set<string>
  onTogglePlayer: (id: string) => void
  onTogglePick: (id: string) => void
  /** Show our scouts' star read on each row (the other club's men). */
  showRead?: boolean
  /** Assets (player id / pick id) that answer a need of the club receiving
   *  them, with the need ("top-six centre"). */
  needTags?: Record<string, string>
  /** What the tag means on this list ("Buffalo need this" / "You need this"). */
  needTagTitle?: string
  /** The needs these tags are read against, shown above the list. */
  needs?: { title: string; view: ClubNeedsView }
  /** The other club's list only: ask them to take a no-trade man's case to
   *  his agent (would he waive to come to us?). */
  onAskNtc?: (id: string) => void
}): JSX.Element {
  const [f, setF] = useState<AssetFilters>(DEFAULT_ASSET_FILTERS)
  const [showFilters, setShowFilters] = useState(false)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [density, setDensity] = useState(assetDensity)
  const compact = density === 'compact'
  const groups = useMemo(() => browseAssets(props.rows, f, props.selectedPlayers), [props.rows, f, props.selectedPlayers])
  const shown = groups.reduce((n, g) => n + g.rows.length, 0)
  const active = activeAssetFilterCount(f)
  const set = (patch: Partial<AssetFilters>): void => setF((x) => ({ ...x, ...patch }))
  const isOpen = (g: AssetGroup): boolean =>
    // A search or filter opens every group it matched in: the point is to see the hits.
    open[g.id] ?? (active > 0 || g.rows.some((r) => props.selectedPlayers.has(r.playerId)) ? true : !g.collapsedByDefault)
  const inputStyle: React.CSSProperties = { padding: '3px 6px', fontSize: 12, background: 'var(--bg0)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 4 }

  return (
    <div className="stack trade-assets" style={{ gap: 8 }}>
      {props.needs && <NeedsStrip title={props.needs.title} view={props.needs.view} />}
      {/* controls */}
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={f.search} onChange={(e) => set({ search: e.target.value })} placeholder="Find a player…"
          style={{ ...inputStyle, flex: '1 1 120px', minWidth: 100 }} />
        <span className="row" style={{ gap: 2 }}>
          {(['all', 'F', 'D', 'G'] as const).map((p) => (
            <AssetToggle key={p} on={f.pos === p} label={p === 'all' ? 'All' : p} onClick={() => set({ pos: p })} />
          ))}
        </span>
        <select className="select" value={f.sort} onChange={(e) => set({ sort: e.target.value as AssetSort })} style={{ fontSize: 12, width: 'auto', padding: '3px 6px' }} aria-label="Sort by" title="Sort by">
          {ASSET_SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => set({ desc: !f.desc })} title="Flip the order">{f.desc ? '▼' : '▲'}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters}>
          Filters{active - (f.search.trim() ? 1 : 0) - (f.pos !== 'all' ? 1 : 0) > 0 ? ` (${active - (f.search.trim() ? 1 : 0) - (f.pos !== 'all' ? 1 : 0)})` : ''}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" title={compact ? 'Roomier rows, with faces' : 'One tight line per player'}
          onClick={() => { const d = compact ? 'comfortable' : 'compact'; assetDensity = d; setDensity(d) }}>
          {compact ? 'Comfortable' : 'Compact'}
        </button>
      </div>
      {showFilters && (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <AssetToggle on={f.tradeableOnly} label="Tradeable only" title="Hide players with a no-trade clause" onClick={() => set({ tradeableOnly: !f.tradeableOnly })} />
          <AssetToggle on={f.prospectsOnly} label="Prospects" title="Unsigned rights, young farm players, anyone 21 or under" onClick={() => set({ prospectsOnly: !f.prospectsOnly })} />
          <AssetToggle on={f.expiring} label="Expiring" title="Signed through this season or next" onClick={() => set({ expiring: !f.expiring })} />
          <label className="small muted" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
            Min ★ <input value={f.minRating} onChange={(e) => set({ minRating: e.target.value })} placeholder="any" inputMode="decimal" style={{ ...inputStyle, width: 40 }} />
          </label>
          <label className="small muted" style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
            Cap hit ≤ $<input value={f.maxCap} onChange={(e) => set({ maxCap: e.target.value })} placeholder="any" inputMode="decimal" style={{ ...inputStyle, width: 40 }} />M
          </label>
          {active > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setF({ ...DEFAULT_ASSET_FILTERS, sort: f.sort, desc: f.desc })}>Clear</button>}
        </div>
      )}

      {/* groups */}
      {shown === 0 && <div className="muted small">No player matches. Loosen a filter.</div>}
      {groups.map((g) => {
        const expanded = isOpen(g)
        const picked = g.rows.filter((r) => props.selectedPlayers.has(r.playerId)).length
        return (
          <div key={g.id}>
            <button type="button" onClick={() => setOpen((o) => ({ ...o, [g.id]: !expanded }))} aria-expanded={expanded}
              style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', background: 'none', border: 'none', padding: '2px 0', cursor: 'pointer', color: 'var(--text)' }}>
              <span style={{ width: 10, color: 'var(--muted)', fontSize: 10 }}>{expanded ? '▾' : '▸'}</span>
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.8, textTransform: 'uppercase' }}>{g.label}</span>
              <span className="muted small">{g.rows.length}</span>
              {picked > 0 && <span className="chip chip-accent" style={{ fontSize: 9 }}>{picked} in deal</span>}
            </button>
            {expanded && (
              <div className="stack" style={{ gap: compact ? 2 : 4, marginTop: 4 }}>
                {g.rows.map((p) => {
                  const row = (
                    <AssetRowButton key={p.playerId} p={p} selected={props.selectedPlayers.has(p.playerId)} compact={compact}
                      showRead={props.showRead === true} onToggle={() => props.onTogglePlayer(p.playerId)}
                      {...(props.needTags?.[p.playerId] ? { need: props.needTags[p.playerId]!, needTitle: props.needTagTitle ?? '' } : {})} />
                  )
                  if (!p.noTradeClause || !props.onAskNtc) return row
                  const ask = props.onAskNtc
                  return (
                    <div key={p.playerId} style={{ display: 'flex', gap: 4, alignItems: 'stretch' }}>
                      <div style={{ flex: 1, minWidth: 0 }}>{row}</div>
                      <button type="button" className="btn btn-ghost btn-sm" data-testid="ask-ntc"
                        title={`Ask them to take it to ${p.name}'s agent: would he waive his no-trade clause to come to you?`}
                        onClick={() => ask(p.playerId)}>Ask his agent</button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}

      {props.picks.length > 0 && (
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.8, textTransform: 'uppercase', margin: '4px 0 6px 16px' }}>
            Draft picks <span className="muted small" style={{ fontWeight: 400, letterSpacing: 0 }}>{props.picks.length}</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {props.picks.map((pk) => {
              const sel = props.selectedPicks.has(pk.id)
              return (
                <button
                  key={pk.id}
                  type="button"
                  onClick={() => props.onTogglePick(pk.id)}
                  style={{
                    padding: '3px 10px',
                    background: sel ? 'rgba(var(--accent-rgb),0.20)' : 'rgba(var(--accent-rgb),0.08)',
                    border: sel ? '1px solid rgba(var(--accent-rgb),0.6)' : '1px solid rgba(var(--accent-rgb),0.28)',
                    borderRadius: 6,
                    fontSize: 12,
                    color: 'var(--accent)',
                    cursor: 'pointer',
                  }}
                >
                  <span title={pk.viaAbbr ? `Originally ${pk.viaAbbr}'s pick` : undefined}>
                    {pk.label}
                    {pk.viaAbbr && <span style={{ opacity: 0.7, fontSize: 10 }}> (via {pk.viaAbbr})</span>}
                    <span style={{ marginLeft: 5, display: 'inline-flex', verticalAlign: 'middle' }}>
                      <ValueMeter value={pk.value} compact hint={pickHint(pk.round, pk.pickSlot)} />
                    </span>
                    {props.needTags?.[pk.id] && <NeedTag label={props.needTags[pk.id]!} title={`${props.needTagTitle ?? ''}: ${props.needTags[pk.id]}`} />}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

/** Current + potential stars for a trade-list player. Own players carry no
 *  `scouted` block (nothing is fogged), so they read as exact stars. */
function TradeStars(props: { p: PlayerBadge & { potentialStars?: number }; size?: number }): JSX.Element {
  const { p } = props
  const size = props.size ?? 11
  const unknown = p.scouted !== undefined && p.scouted.knowledge <= 0
  return (
    <span className="row" style={{ display: 'inline-flex', gap: 4, marginLeft: 6, alignItems: 'center', verticalAlign: 'middle' }}
      title="Ability (solid) and potential (outlined)">
      {p.scouted && !p.scouted.exact
        ? <OverallStars value={p.overall} lo={p.scouted.overallLo} hi={p.scouted.overallHi} size={size} {...(unknown ? { unknown } : {})} />
        : <OverallStars value={p.overall} size={size} />}
      {p.potentialStars !== undefined && <PotentialStars stars={p.potentialStars} size={size} {...(unknown ? { unknown } : {})} />}
    </span>
  )
}

/** One player in the browser: click to put him in (or take him out of) the deal. */
/** The small tag on an asset that answers a need of the club receiving it. */
function NeedTag(props: { label: string; title: string }): JSX.Element {
  return (
    <span
      data-testid="need-tag"
      title={props.title}
      style={{
        marginLeft: 6, padding: '0 5px', borderRadius: 3, fontSize: 9.5, fontWeight: 700, letterSpacing: 0.3,
        color: 'var(--success)', border: '1px solid var(--success)', whiteSpace: 'nowrap', verticalAlign: 'middle', textTransform: 'uppercase',
      }}
    >
      need · {props.label}
    </span>
  )
}

const NEED_URGENCY_COLOR: Record<ClubNeedView['urgency'], string> = {
  pressing: 'var(--danger)', real: 'var(--amber, #f59e0b)', mild: 'var(--muted)',
}

/** A club's needs in one tight block: what it is short of, most pressing
 *  first, each with the fact behind it; and the men it would move. */
function NeedsStrip(props: { title: string; view: ClubNeedsView; roomy?: boolean }): JSX.Element {
  const { view } = props
  return (
    <div data-testid="needs-strip" style={{ padding: props.roomy ? 0 : '6px 8px', border: props.roomy ? 'none' : '1px solid var(--line)', borderRadius: 6, background: props.roomy ? 'none' : 'var(--bg0)' }}>
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.7, textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 4 }}>
        {props.title} <span style={{ fontWeight: 500, letterSpacing: 0, textTransform: 'none' }}>· {view.stance}</span>
      </div>
      <div className="stack" style={{ gap: 2 }}>
        {view.needs.map((n) => (
          <div key={n.key} data-need={n.key} style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: props.roomy ? 13 : 12 }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: NEED_URGENCY_COLOR[n.urgency], flex: 'none', alignSelf: 'center' }} title={`${n.urgency} need`} />
            <span style={{ fontWeight: 650, whiteSpace: 'nowrap' }}>{n.label.replace(/^an? /, '').replace(/^./, (c) => c.toUpperCase())}</span>
            <span className="muted" style={{ fontSize: props.roomy ? 12 : 11, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={n.why}>{n.why}</span>
          </div>
        ))}
      </div>
      {view.wouldMove.length > 0 && (
        <div style={{ marginTop: 5, fontSize: props.roomy ? 12 : 11 }}>
          <span className="muted">Would move: </span>
          {view.wouldMove.map((m, i) => (
            <span key={m.playerId}>
              {i > 0 && ', '}
              <PlayerLink playerId={m.playerId} name={m.name} /> <span className="muted">({m.reason})</span>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function AssetRowButton(props: { p: AssetRow; selected: boolean; compact: boolean; showRead: boolean; onToggle: () => void; need?: string; needTitle?: string }): JSX.Element {
  const { p, selected, compact } = props
  const ntc = p.noTradeClause
  return (
    <button
      type="button"
      disabled={ntc}
      onClick={() => !ntc && props.onToggle()}
      title={ntc ? 'No-trade clause' : undefined}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
        padding: compact ? '2px 8px' : '5px 8px',
        background: selected ? 'rgba(var(--accent-rgb),0.14)' : 'var(--bg0)',
        border: selected ? '1px solid rgba(var(--accent-rgb),0.5)' : '1px solid var(--line)',
        borderRadius: 6,
        cursor: ntc ? 'not-allowed' : 'pointer',
        opacity: ntc ? 0.5 : 1,
        fontSize: compact ? 12 : 13,
        color: 'var(--text)',
        textAlign: 'left',
        gap: 8,
      }}
    >
      <span className="row" style={{ gap: 8, alignItems: 'center', minWidth: 0 }}>
        {!compact && <PlayerFace faceId={p.faceId} name={p.name} size={24} />}
        {/* wraps on a narrow list: the stars drop to a second line instead of vanishing */}
        <span style={{ minWidth: 0, overflow: 'hidden' }}>
          <PlayerLink playerId={p.playerId} name={p.name} />
          <span style={{ color: 'var(--muted)', marginLeft: 8, fontSize: 12 }}>
            {p.position} · {p.age}
          </span>
          <FarmTag row={p} />
          {/* Ability (solid) + ceiling (outlined) on BOTH lists: your own men
              read exactly, the other club's through your scouts. */}
          <TradeStars p={p} size={compact ? 10 : 11} />
          {props.need && <NeedTag label={props.need} title={`${props.needTitle ?? ''}: ${props.need}`} />}
        </span>
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        <span style={{ color: 'var(--muted)', fontSize: 12 }}>
          {p.salary > 0 ? `${fmtMoney(p.salary)} / ${p.yearsRemaining}yr` : 'unsigned'}
        </span>
        <ValueMeter
          value={p.tradeValue}
          estimated={p.valueEstimated}
          compact={compact}
          hint={p.prospect ? { prospect: true } : undefined}
          title={p.valueEstimated ? 'Your scouts’ estimate' : undefined}
        />
        {ntc && <span className="chip chip-danger" style={{ fontSize: 10 }}>NTC</span>}
      </span>
    </button>
  )
}

// ─── trade side summary (receive / give) ──────────────────────────────────────

function TradeSideChips(props: {
  players: Array<PlayerBadge & { salary: number; yearsRemaining: number; noTradeClause?: boolean; value?: number; potentialStars?: number; kept?: number }>
  picks: PickAssetView[]
  label: string
  labelColor?: string
  /** Who keeps the salary on this side, for the line under the chips. */
  keeper?: string
}): JSX.Element {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div
        style={{
          fontSize: 11,
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.6px',
          color: props.labelColor ?? 'var(--muted)',
          marginBottom: 6,
        }}
      >
        {props.label}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {props.players.map((p) => (
          <PlayerChip
            key={p.playerId}
            playerId={p.playerId}
            name={p.name}
            salary={p.salary}
            yearsRemaining={p.yearsRemaining}
            noTradeClause={p.noTradeClause}
            value={p.value}
            badge={p}
            potentialStars={p.potentialStars}
          />
        ))}
        {props.picks.map((pk) => (
          <PickChip key={pk.id} pick={pk} />
        ))}
        {props.players.length === 0 && props.picks.length === 0 && (
          <span style={{ color: 'var(--muted)', fontSize: 12 }}>—</span>
        )}
      </div>
      {props.players.filter((p) => p.kept).map((p) => (
        <div key={p.playerId} data-testid="offer-kept" style={{ marginTop: 6, fontSize: 12, color: 'var(--amber, #d6a056)' }}>
          {t('trade.keep.offer', { who: props.keeper ?? '', kept: fmtCapM2(p.kept!), name: p.name })}
        </div>
      ))}
    </div>
  )
}

// ─── incoming offer card ───────────────────────────────────────────────────────

function OfferCard(props: {
  offer: TradeOfferView
  currentDay: number
  onAction: () => void
  /** Open the builder pre-loaded with this deal to send a counter back. */
  onCounter: (offer: TradeOfferView) => void
}): JSX.Element {
  const { offer } = props
  const client = useClient()
  const [busy, setBusy] = useState(false)
  const [mutErr, setMutErr] = useState<string | null>(null)

  async function doAccept() {
    setBusy(true)
    setMutErr(null)
    const r = await client.acceptTrade(offer.offerId)
    setBusy(false)
    if (r.type === 'error') {
      setMutErr(r.message)
    } else {
      toast('Trade accepted.', 'success')
      props.onAction()
    }
  }

  async function doReject() {
    setBusy(true)
    setMutErr(null)
    const r = await client.rejectTrade(offer.offerId)
    setBusy(false)
    if (r.type === 'error') {
      setMutErr(r.message)
    } else {
      toast('Offer declined.')
      props.onAction()
    }
  }

  const daysLeft = offer.expiresOnDay - props.currentDay
  // Loop audit F4: the engine says when the offer really lapses (in season, on
  // your next Continue). The day count read 56–137d off a hardcoded day 0.
  const expLabel = offer.expiryLabel ?? (daysLeft <= 0 ? 'Expires today' : `Expires in ${daysLeft}d`)

  return (
    <Panel>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10, gap: 8 }}>
        <div>
          <span style={{ fontWeight: 700, fontSize: 14 }}>{offer.receive.teamName}</span>
          <span style={{ marginLeft: 8, color: 'var(--muted)', fontSize: 12 }}>
            {offer.receive.teamAbbr}
          </span>
        </div>
        <span
          className={daysLeft <= 2 ? 'chip chip-danger' : 'chip chip-warn'}
          style={{ fontSize: 10 }}
        >
          {expLabel}
        </span>
      </div>

      <div
        style={{
          background: 'var(--bg0)',
          border: '1px solid var(--line)',
          borderRadius: 6,
          padding: '8px 12px',
          marginBottom: 12,
          color: 'var(--muted)',
          fontSize: 13,
          fontStyle: 'italic',
        }}
      >
        "{offer.message}"
      </div>

      <div style={{ display: 'flex', gap: 16, marginBottom: 14 }}>
        <TradeSideChips
          players={offer.receive.players}
          keeper={offer.receive.teamAbbr}
          picks={offer.receive.picks}
          label="You receive"
          labelColor="var(--success)"
        />
        <div
          style={{
            width: 1,
            background: 'var(--line)',
            alignSelf: 'stretch',
          }}
        />
        <TradeSideChips
          players={offer.give.players}
          keeper={t('trade.keep.youWord')}
          picks={offer.give.picks}
          label="You give up"
          labelColor="var(--danger)"
        />
      </div>

      {mutErr && <Notice kind="warn">{mutErr}</Notice>}
      {/* A deal the club cannot legally complete stays on the desk — it may fit
          again once salary moves — but the button that would throw is closed. */}
      {offer.blockedReason && <Notice kind="warn">{offer.blockedReason}</Notice>}

      <div style={{ display: 'flex', gap: 8 }}>
        <button
          className="btn btn-primary"
          disabled={busy || !!offer.blockedReason}
          title={offer.blockedReason}
          onClick={doAccept}
        >
          Accept
        </button>
        <button
          className="btn"
          disabled={busy}
          onClick={() => props.onCounter(offer)}
          title="Open the builder with every player and pick from this deal already selected, so you can tweak it and send it back"
        >
          Counter
        </button>
        <button className="btn btn-danger" disabled={busy} onClick={doReject}>
          Decline
        </button>
      </div>
    </Panel>
  )
}

// ─── trade evaluation result ───────────────────────────────────────────────────

function EvalPanel(props: {
  evaluation: TradeEvaluation
  onAcceptCounter: (offer: TradeOfferView) => void
  onRejectCounter: (offerId: string) => void
  onDismiss: () => void
  currentDay: number
}): JSX.Element {
  const { evaluation } = props
  const client = useClient()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  if (evaluation.verdict === 'pending') {
    // #184: the GM took it under advisement — no instant handshake. The real
    // answer lands in the inbox after a day or two of sim time.
    return (
      <Panel>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 14px',
            background: 'rgba(214,160,86,0.12)',
            border: '1px solid rgba(214,160,86,0.4)',
            borderRadius: 6,
            marginBottom: 12,
          }}
        >
          <span style={{ fontSize: 20 }}>⏳</span>
          <span style={{ color: 'var(--amber, #d6a056)', fontWeight: 700, fontSize: 15 }}>
            Under advisement
          </span>
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '0 0 12px' }}>{evaluation.message}</p>
        <p style={{ color: 'var(--muted)', fontSize: 12, margin: '0 0 12px' }}>
          Sim forward — his answer (completed, a counter, or a pass) arrives in your inbox.
        </p>
        <button className="btn btn-ghost" onClick={props.onDismiss}>
          Done
        </button>
      </Panel>
    )
  }

  if (evaluation.verdict === 'accept') {
    return (
      <Panel>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 14px',
            background: 'rgba(95,208,104,0.1)',
            border: '1px solid rgba(95,208,104,0.35)',
            borderRadius: 6,
            marginBottom: 12,
          }}
        >
          <Icon size={20} color="var(--success)"><Icons.Check /></Icon>
          <span style={{ color: 'var(--success)', fontWeight: 700, fontSize: 15 }}>
            Trade accepted!
          </span>
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '0 0 12px' }}>{evaluation.message}</p>
        <button className="btn btn-ghost" onClick={props.onDismiss}>
          Done
        </button>
      </Panel>
    )
  }

  if (evaluation.verdict === 'reject') {
    return (
      <Panel>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 14px',
            background: 'rgba(224,108,117,0.1)',
            border: '1px solid rgba(224,108,117,0.35)',
            borderRadius: 6,
            marginBottom: 12,
          }}
        >
          <span style={{ fontSize: 20 }}>✗</span>
          <span style={{ color: 'var(--danger)', fontWeight: 700, fontSize: 15 }}>
            Proposal rejected
          </span>
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '0 0 12px' }}>{evaluation.message}</p>
        <button className="btn btn-ghost" onClick={props.onDismiss}>
          Back
        </button>
      </Panel>
    )
  }

  // counter-offer. On deadline day the answer comes back at once and lands in
  // the trade offers list instead of riding on this reply (counter is null), so
  // say so rather than reading a counter that isn't here.
  if (!evaluation.counter) {
    return (
      <Panel title="Their answer">
        <p style={{ color: 'var(--muted)', fontSize: 13, margin: '0 0 12px' }}>{evaluation.message}</p>
        <button className="btn btn-ghost" onClick={props.onDismiss}>
          Back
        </button>
      </Panel>
    )
  }
  const counter = evaluation.counter
  const daysLeft = counter.expiresOnDay - props.currentDay

  async function acceptCounter() {
    setBusy(true)
    setErr(null)
    const r = await client.acceptTrade(counter.offerId)
    setBusy(false)
    if (r.type === 'error') {
      setErr(r.message)
    } else {
      toast('Trade accepted.', 'success')
      props.onAcceptCounter(counter)
    }
  }

  async function rejectCounter() {
    setBusy(true)
    setErr(null)
    const r = await client.rejectTrade(counter.offerId)
    setBusy(false)
    if (r.type === 'error') {
      setErr(r.message)
    } else {
      props.onRejectCounter(counter.offerId)
    }
  }

  return (
    <Panel>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 14px',
          background: 'rgba(255,210,74,0.08)',
          border: '1px solid rgba(255,210,74,0.35)',
          borderRadius: 6,
          marginBottom: 12,
        }}
      >
        <span style={{ fontSize: 18 }}>↔</span>
        <span style={{ color: 'var(--accent2)', fontWeight: 700, fontSize: 15 }}>
          Counter-offer from {counter.receive.teamName}
        </span>
        <span className="chip chip-warn" style={{ fontSize: 10, marginLeft: 'auto' }}>
          {counter.expiryLabel ?? (daysLeft <= 0 ? 'Expires today' : `Expires in ${daysLeft}d`)}
        </span>
      </div>

      <p style={{ color: 'var(--muted)', fontSize: 13, margin: '0 0 14px', fontStyle: 'italic' }}>
        "{evaluation.message}"
      </p>

      <div style={{ display: 'flex', gap: 16, marginBottom: 14 }}>
        <TradeSideChips
          players={counter.receive.players}
          keeper={counter.receive.teamAbbr}
          picks={counter.receive.picks}
          label="You receive"
          labelColor="var(--success)"
        />
        <div style={{ width: 1, background: 'var(--line)', alignSelf: 'stretch' }} />
        <TradeSideChips
          players={counter.give.players}
          keeper={t('trade.keep.youWord')}
          picks={counter.give.picks}
          label="You give up"
          labelColor="var(--danger)"
        />
      </div>

      {err && <Notice kind="warn">{err}</Notice>}

      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-primary" disabled={busy} onClick={acceptCounter}>
          Accept counter
        </button>
        <button className="btn btn-danger" disabled={busy} onClick={rejectCounter}>
          Decline
        </button>
      </div>
    </Panel>
  )
}

// ─── partner dropdown (crest-rich, re-render-proof) ─────────────────────────────

function PartnerDropdown(props: {
  partners: TradePartnerView[]
  value: string
  onChange: (id: string) => void
}): JSX.Element {
  const { partners, value, onChange } = props
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open])
  const cur = partners.find((p) => p.teamId === value)
  const crestStyle = { width: 24, height: 24, fontSize: 8.5, flexShrink: 0 }
  return (
    <div ref={ref} style={{ position: 'relative', maxWidth: 360 }}>
      <button
        type="button"
        className="select"
        onClick={() => setOpen((o) => !o)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, cursor: 'pointer', textAlign: 'left' }}
      >
        <span className="row" style={{ gap: 8, alignItems: 'center', minWidth: 0 }}>
          {cur && <TeamCrest className="crest" teamId={cur.teamId} abbr={cur.teamAbbr} style={crestStyle} />}
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {cur ? `${cur.teamName} (${cur.teamAbbr})` : 'Select a team…'}
          </span>
        </span>
        <span className="muted" style={{ fontSize: 10 }}>▾</span>
      </button>
      {open && (
        <div
          style={{
            position: 'absolute', top: 'calc(100% + 4px)', left: 0, right: 0, zIndex: 50,
            maxHeight: 340, overflowY: 'auto', background: 'var(--bg1)',
            border: '1px solid var(--line)', borderRadius: 8, boxShadow: '0 12px 30px rgba(0,0,0,0.5)',
          }}
        >
          {partners.map((p) => (
            <button
              key={p.teamId}
              type="button"
              onClick={() => { onChange(p.teamId); setOpen(false) }}
              className="row"
              style={{
                width: '100%', gap: 8, alignItems: 'center', padding: '7px 12px',
                background: p.teamId === value ? 'rgba(var(--accent-rgb),0.12)' : 'transparent',
                border: 'none', color: 'var(--text)', cursor: 'pointer', textAlign: 'left', fontSize: 13,
              }}
            >
              <TeamCrest teamId={p.teamId} abbr={p.teamAbbr} style={crestStyle} />
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.teamName}</span>
              <span className="muted small">{p.teamAbbr}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── propose tab ──────────────────────────────────────────────────────────────

/**
 * A counter's starting point: the partner and EVERY asset from the offer being
 * countered — players and picks on both sides.
 *
 * Playtest 2026-08-26 §D1: *"countering should start from what was proposed."*
 * The picks were the hole: a deal built around a 1st and a 3rd re-opened with
 * only the bodies ticked, so countering a pick-heavy offer meant rebuilding it
 * from memory. `nonce` forces a re-seed if another counter comes in mid-edit.
 */
interface TradeSeed {
  /** Why the builder was pre-loaded — the banner reads differently for each. */
  reason: 'counter' | 'enquiry'
  partnerId: string
  myPlayerIds: string[]
  myPickIds: string[]
  theirPlayerIds: string[]
  theirPickIds: string[]
  /** Salary kept in the deal it was loaded from, by player id. */
  retain?: Record<string, number>
  nonce: number
}

function ProposeTab(props: {
  data: TradesView
  onRefetch: () => void
  currentDay: number
  /** When countering an incoming offer, the builder opens pre-loaded with that
   *  deal's players and partner so the GM can tweak it and send it back. */
  seed?: TradeSeed | null
}): JSX.Element {
  const client = useClient()
  const { data } = props

  const [partnerId, setPartnerId] = useState(props.seed?.partnerId ?? data.partners[0]?.teamId ?? '')
  const partner: TradePartnerView | undefined = data.partners.find((p) => p.teamId === partnerId)

  const [myPlayerIds, setMyPlayerIds] = useState<Set<string>>(new Set(props.seed?.myPlayerIds ?? []))
  const [myPickIds, setMyPickIds] = useState<Set<string>>(new Set(props.seed?.myPickIds ?? []))
  const [theirPlayerIds, setTheirPlayerIds] = useState<Set<string>>(new Set(props.seed?.theirPlayerIds ?? []))
  const [theirPickIds, setTheirPickIds] = useState<Set<string>>(new Set(props.seed?.theirPickIds ?? []))

  // Salary kept by the club sending each man (dollars a year, by player id).
  const [retain, setRetain] = useState<Record<string, number>>(props.seed?.retain ?? {})

  // True while the board on screen is still the one we were handed. Cleared the
  // moment the GM wipes it or picks a different club, so the banner explaining
  // where the board came from cannot outlive the board it describes.
  const [seedLive, setSeedLive] = useState(!!props.seed)

  // Re-seed when a NEW counter arrives while the builder is already mounted.
  const seedNonce = props.seed?.nonce
  useEffect(() => {
    if (!props.seed) return
    setPartnerId(props.seed.partnerId)
    setMyPlayerIds(new Set(props.seed.myPlayerIds))
    setTheirPlayerIds(new Set(props.seed.theirPlayerIds))
    setMyPickIds(new Set(props.seed.myPickIds))
    setTheirPickIds(new Set(props.seed.theirPickIds))
    setRetain(props.seed.retain ?? {})
    setSeedLive(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedNonce])

  const [busy, setBusy] = useState(false)
  const [evalResult, setEvalResult] = useState<TradeEvaluation | null>(null)
  const [err, setErr] = useState<string | null>(null)
  // Live per-asset value breakdown + verdicts (your AGM read, the market split,
  // the partner's projected answer) + the partner GM's non-binding "gauge
  // interest" read (only after you ask). All cleared as the deal changes.
  const [draft, setDraft] = useState<TradeDraftView | null>(null)
  const [interest, setInterest] = useState<TradeInterestView | null>(null)
  const [gauging, setGauging] = useState(false)

  const proposalPayload = (): {
    partnerTeamId: string; givePlayerIds: string[]; givePickIds: string[]
    receivePlayerIds: string[]; receivePickIds: string[]; retain?: Record<string, number>
  } => {
    // Only the men still in the deal: a figure set on one since taken out goes.
    const kept = Object.fromEntries(Object.entries(retain).filter(([id, v]) => v > 0 && (myPlayerIds.has(id) || theirPlayerIds.has(id))))
    return {
      partnerTeamId: partnerId,
      givePlayerIds: [...myPlayerIds],
      givePickIds: [...myPickIds],
      receivePlayerIds: [...theirPlayerIds],
      receivePickIds: [...theirPickIds],
      ...(Object.keys(kept).length > 0 ? { retain: kept } : {}),
    }
  }

  // Live assistant-GM read as you build. The partner's interest is stale the
  // moment the package changes, so drop it here — you re-gauge deliberately.
  useEffect(() => {
    setInterest(null)
    if (evalResult) return
    const anySide = myPlayerIds.size + myPickIds.size > 0 && theirPlayerIds.size + theirPickIds.size > 0
    if (!partnerId || !anySide) { setDraft(null); return }
    let cancelled = false
    const t = setTimeout(async () => {
      const r = await client.evaluateTradeDraft(proposalPayload())
      if (!cancelled && r.type === 'tradeDraft') setDraft(r.draft)
    }, 180)
    return () => { cancelled = true; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partnerId, myPlayerIds, myPickIds, theirPlayerIds, theirPickIds, retain, evalResult])

  async function handleGauge() {
    if (!partnerId) return
    setGauging(true)
    const r = await client.gaugeTradeInterest(proposalPayload())
    setGauging(false)
    if (r.type === 'tradeInterestRead') setInterest(r.read)
    else if (r.type === 'error') setErr(r.message)
  }

  function toggleSet<T>(set: Set<T>, val: T): Set<T> {
    const next = new Set(set)
    if (next.has(val)) next.delete(val)
    else next.add(val)
    return next
  }

  function resetSelections() {
    setMyPlayerIds(new Set())
    setMyPickIds(new Set())
    setTheirPlayerIds(new Set())
    setTheirPickIds(new Set())
    setRetain({})
    setEvalResult(null)
    setErr(null)
    setDraft(null)
    setInterest(null)
    setSeedLive(false)
  }

  async function handlePropose() {
    if (!partnerId) return
    setBusy(true)
    setErr(null)
    setEvalResult(null)
    const r = await client.proposeTrade(proposalPayload())
    setBusy(false)
    if (r.type === 'error') {
      setErr(r.message)
    } else if (r.type === 'tradeEvaluation') {
      setEvalResult(r.evaluation)
    } else {
      setErr('Unexpected response from worker.')
    }
  }

  // DEPTH 3: shop the single selected player around the whole league — every
  // club that needs him tables its best package, landing in the offers tab.
  async function handleShop(playerId: string) {
    setBusy(true)
    setErr(null)
    // The same round of calls as the player menu's "Shop him around": the
    // assistant GM texts back what the league said.
    const r = await client.shopAround(playerId)
    setBusy(false)
    if (r.type === 'error') { setErr(r.message); return }
    if (r.type === 'tradeTexts') {
      openPhoneTexts(r.thread)
      props.onRefetch()
    }
  }

  const hasSelections =
    myPlayerIds.size > 0 || myPickIds.size > 0 || theirPlayerIds.size > 0 || theirPickIds.size > 0

  // §D1: say out loud that the board was loaded from somewhere, so the ticked
  // boxes read as "their proposal" rather than as leftovers from a past session.
  const seededName = props.seed && seedLive
    ? data.partners.find((p) => p.teamId === props.seed!.partnerId)?.teamName
    : undefined

  return (
    <div className="stack">
      {seededName && (
        <Notice kind="info">
          {props.seed!.reason === 'counter' ? (
            <>
              Countering <b>{seededName}</b>'s offer — every player and pick they proposed is already
              on the board. Adjust what you like and send it back.
            </>
          ) : props.seed!.myPlayerIds.length + props.seed!.myPickIds.length > 0 ? (
            <>
              A suggested deal with <b>{seededName}</b> is on the board below. Nothing has been sent. Change it, then send it yourself.
            </>
          ) : (
            <>
              Enquiring with <b>{seededName}</b> — the man you clicked is already asked for.
              Put something of yours beside it.
            </>
          )}
        </Notice>
      )}
      {/* partner selector — custom dropdown (a native <select>'s popup gets
          closed by the screen's periodic re-renders, so it wouldn't open
          reliably in-season). */}
      <Panel title="Trade partner">
        <PartnerDropdown
          partners={data.partners}
          value={partnerId}
          onChange={(id) => { setPartnerId(id); resetSelections() }}
        />
      </Panel>

      {partner && (
        <Panel title={`${partner.teamName} profile`}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 13 }}>
            {partner.gmName && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <PlayerFace faceId={partner.gmFaceId} name={partner.gmName} size={40} />
                <div>
                  <span style={{ color: 'var(--muted)', fontSize: 11, display: 'block', marginBottom: 2 }}>General Manager</span>
                  <span style={{ fontWeight: 700 }}>{partner.gmName}</span>
                  {partner.gmStyle && <div className="muted" style={{ fontSize: 11 }}>{partner.gmStyle}</div>}
                </div>
              </div>
            )}
            {partner.posture && (
              <div>
                <span style={{ color: 'var(--muted)', fontSize: 11, display: 'block', marginBottom: 2 }}>Stance</span>
                <span
                  className="chip"
                  title={partner.postureReason}
                  style={{
                    fontSize: 11, textTransform: 'capitalize',
                    color: partner.posture === 'contend' ? 'var(--success)' : partner.posture === 'rebuild' ? 'var(--amber, #f59e0b)' : undefined,
                  }}
                >
                  {partner.posture}
                </span>
              </div>
            )}
            <div>
              <span style={{ color: 'var(--muted)', fontSize: 11, display: 'block', marginBottom: 2 }}>Philosophy</span>
              <span className="chip" style={{ fontSize: 11 }}>{PHILOSOPHY_LABEL[partner.philosophy] ?? partner.philosophy}</span>
            </div>
            <div>
              <span style={{ color: 'var(--muted)', fontSize: 11, display: 'block', marginBottom: 2 }}>Cap space</span>
              <span style={{
                fontWeight: 600,
                color: partner.capSpace >= 0 ? 'var(--success)' : 'var(--danger)'
              }}>
                {partner.capSpace >= 0 ? '+' : ''}{fmtMoney(partner.capSpace)}
              </span>
            </div>
          </div>
          {partner.needsDetail && (
            <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--line)' }} data-testid="partner-needs">
              <NeedsStrip title={`What ${partner.teamName} need`} view={partner.needsDetail} roomy />
            </div>
          )}
        </Panel>
      )}

      {partner && (
        <div className="grid grid-2">
          {/* my assets */}
          <Panel title="My assets">
            <div style={{ marginBottom: 10 }}>
              <TradeAssetBrowser
                rows={data.myPlayers}
                picks={data.myPicks}
                selectedPlayers={myPlayerIds}
                selectedPicks={myPickIds}
                onTogglePlayer={(id) => setMyPlayerIds(toggleSet(myPlayerIds, id))}
                onTogglePick={(id) => setMyPickIds(toggleSet(myPickIds, id))}
                {...(partner.myAssetsMeeting ? { needTags: partner.myAssetsMeeting, needTagTitle: `${partner.teamAbbr} need this` } : {})}
                {...(data.myNeeds ? { needs: { title: 'What you need', view: data.myNeeds } } : {})}
              />
              {/* DEPTH 3: shop the one selected player around the whole league */}
              {myPlayerIds.size === 1 && (() => {
                const shopId = [...myPlayerIds][0]!
                const shopRow = data.myPlayers.find((p) => p.playerId === shopId)
                const shopName = shopRow?.name ?? 'him'
                // A farm man or held rights can be shopped too (docs/VALUE.md §6):
                // the clubs that want young players answer.
                return (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy}
                    onClick={() => void handleShop(shopId)}
                    style={{ marginTop: 8, width: '100%', fontSize: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                    title="Solicit concrete offers for this player from every club that needs him"
                  >
                    <Icon size={14}><Icons.Megaphone /></Icon> Shop {shopName} around the league
                  </button>
                )
              })()}
            </div>
          </Panel>

          {/* partner assets */}
          <Panel title={`${partner.teamName} assets`}>
            <TradeAssetBrowser
              key={partner.teamId}
              rows={partner.players}
              picks={partner.picks}
              selectedPlayers={theirPlayerIds}
              selectedPicks={theirPickIds}
              onTogglePlayer={(id) => setTheirPlayerIds(toggleSet(theirPlayerIds, id))}
              onTogglePick={(id) => setTheirPickIds(toggleSet(theirPickIds, id))}
              onAskNtc={(id) => {
                void client.askClubApproachNtc(id).then((r) => {
                  if (r.type === 'error') toast(r.message, 'error')
                  else if (r.type === 'ntcNegotiation') toast(r.message, r.verdict === 'granted' ? 'success' : 'info')
                  props.onRefetch()
                })
              }}
              showRead
              {...(partner.theirAssetsMeeting ? { needTags: partner.theirAssetsMeeting, needTagTitle: 'You need this' } : {})}
            />
          </Panel>
        </div>
      )}

      {/* live deal balance: per-asset values, subtotals, verdicts + gauge */}
      {partner && !evalResult && (draft || interest) && (
        <DealDeskPanel
          draft={draft}
          interest={interest}
          gauging={gauging}
          canGauge={hasSelections && myPlayerIds.size + myPickIds.size > 0 && theirPlayerIds.size + theirPickIds.size > 0}
          onGauge={handleGauge}
          retain={retain}
          onRetain={(id, amount) => setRetain((r) => ({ ...r, [id]: amount }))}
        />
      )}

      {/* evaluation result */}
      {evalResult && (
        <EvalPanel
          evaluation={evalResult}
          currentDay={props.currentDay}
          onAcceptCounter={() => {
            setEvalResult(null)
            resetSelections()
            props.onRefetch()
          }}
          onRejectCounter={() => {
            setEvalResult(null)
          }}
          onDismiss={() => {
            setEvalResult(null)
            resetSelections()
            if (evalResult.verdict === 'accept') props.onRefetch()
          }}
        />
      )}

      {err && <Notice kind="warn">{err}</Notice>}

      {!evalResult && (
        <div className="stack" style={{ gap: 4 }}>
          <button
            className="btn btn-primary"
            disabled={busy || !hasSelections || !partnerId}
            onClick={handlePropose}
          >
            {busy ? 'Sending…' : 'Send official offer'}
          </button>
          {hasSelections && (
            <span className="muted" style={{ fontSize: 11 }}>
              {data.deadlineLive
                ? 'It is deadline day: they answer at once.'
                : "They'll take a day or two to weigh it — expect an acceptance, a counter, or a pass by inbox."}
            </span>
          )}
        </div>
      )}
    </div>
  )
}

// ─── the trade desk (assistant-GM read + gauge interest) ───────────────────────

const ASSESS_TONE: Record<TradeAssessmentView['tone'], string> = {
  love: 'var(--success)', good: 'var(--success)', fair: 'var(--muted)',
  caution: 'var(--amber, #f59e0b)', lopsided: 'var(--danger)', blocked: 'var(--danger)', empty: 'var(--muted)',
}
/** Market temperature colours: a hot market is a busy phone. */
const HEAT_TONE: Record<'hot' | 'warm' | 'quiet' | 'cold', string> = {
  hot: 'var(--danger)', warm: 'var(--amber, #f59e0b)', quiet: 'var(--muted)', cold: 'var(--muted)',
}

const INTEREST_TONE: Record<TradeInterestView['lean'], { color: string; label: string }> = {
  warm: { color: 'var(--success)', label: 'Interested' },
  tepid: { color: 'var(--amber, #f59e0b)', label: 'Wants more' },
  cool: { color: 'var(--muted)', label: 'Lukewarm' },
  blocked: { color: 'var(--danger)', label: 'Dealbreaker' },
}

/** A two-sided value gauge: how the package's value splits between what you give
 *  up (left) and what you get back (right). A rough read of who's winning the
 *  deal on paper — the AGM's line above says what to make of it. */
function ValueBalance({ give, color }: { give: number; receive: number; color?: string }): JSX.Element {
  const givePct = Math.round(give * 100)
  const receivePct = 100 - givePct
  // Green when we're getting the better of it, amber/red when we're overpaying.
  const rColor = color ?? (receivePct >= 56 ? 'var(--success)' : receivePct >= 44 ? 'var(--muted)' : 'var(--danger)')
  return (
    <div style={{ marginTop: 8 }}>
      <div className="row" style={{ justifyContent: 'space-between', fontSize: 10, color: 'var(--muted)', marginBottom: 2 }}>
        <span>You give</span>
        <span>You get</span>
      </div>
      <div style={{ display: 'flex', height: 6, borderRadius: 999, overflow: 'hidden', background: 'var(--bg0)' }} title="How the value splits, added up the way a GM adds up a package">
        <div style={{ width: `${givePct}%`, background: 'rgba(255,255,255,0.18)' }} />
        <div style={{ width: `${receivePct}%`, background: rColor }} />
      </div>
    </div>
  )
}

/** Headline tone per desk verdict — from the user's chair: short is red, a
 *  counter amber, a fair deal green, an overpay amber (it works, it costs). */
const DESK_TONE: Record<Exclude<NonNullable<TradeDraftView['deskVerdict']>, 'empty'>, { color: string; chip: string; title: string }> = {
  wellShort: { color: 'var(--danger)', chip: 'WELL SHORT', title: 'Well short of what they would take' },
  short: { color: 'var(--danger)', chip: 'SHORT', title: 'Not enough for them yet' },
  close: { color: 'var(--amber, #f59e0b)', chip: 'CLOSE', title: 'Near their price: expect a counter' },
  fair: { color: 'var(--success)', chip: 'FAIR', title: 'About their price' },
  overpay: { color: 'var(--amber, #f59e0b)', chip: 'OVERPAYING', title: 'More than they would ask' },
  blocked: { color: 'var(--danger)', chip: t('trade.desk.blocked'), title: t('trade.desk.blockedTitle') },
}

/** The bar for a deal a rule stops: not a price gap, a wall. */
function BlockedBar(): JSX.Element {
  return (
    <div style={{ marginTop: 8 }} title={t('trade.desk.blockedTitle')}>
      <div style={{
        height: 6, borderRadius: 999,
        background: 'repeating-linear-gradient(135deg, var(--danger) 0 6px, transparent 6px 11px)',
        opacity: 0.85,
      }} />
    </div>
  )
}

const fmtCapM = (v: number): string => `${v < 0 ? '−' : ''}$${(Math.abs(v) / 1e6).toFixed(1)}M`

/** Kept salary: to the nearest $50K, so two decimals when it needs them. */
const fmtCapM2 = (v: number): string => `$${(v / 1e6).toFixed(2).replace(/0$/, '')}M`

/** Both clubs' cap room now and after the deal, one line each. */
function CapSheet({ lines }: { lines: NonNullable<TradeDraftView['capSheet']> }): JSX.Element {
  return (
    <div data-testid="deal-cap" style={{ display: 'grid', gap: 2, marginBottom: 8, paddingBottom: 6, borderBottom: '1px solid var(--line)', fontSize: 11 }}>
      {lines.map((l) => {
        const overCap = l.capSpaceAfter < 0 && l.capSpaceAfter < l.capSpaceNow
        const overRoster = l.rosterMax !== undefined && l.rosterAfter > l.rosterMax
        const color = overCap || overRoster ? 'var(--danger)' : 'var(--muted)'
        return (
          <div key={l.side} className="row-between" style={{ color }}>
            <span style={{ fontWeight: 700, letterSpacing: '0.4px' }}>{l.abbr} {l.side === 'you' ? t('trade.cap.you') : ''}</span>
            <span>
              {t('trade.cap.line', { now: fmtCapM(l.capSpaceNow), after: fmtCapM(l.capSpaceAfter) })}
              {overCap && <b> · {t('trade.cap.over', { money: fmtCapM(-l.capSpaceAfter) })}</b>}
              {l.rosterMax !== undefined && (overRoster
                ? <b> · {t('trade.cap.rosterOver', { n: l.rosterAfter, max: l.rosterMax })}</b>
                : <span> · {t('trade.cap.roster', { n: l.rosterAfter, max: l.rosterMax })}</span>)}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/** The shares a GM talks in; the last is the NHL's limit. */
const KEEP_STEPS = [0, 0.1, 0.2, 0.3, 0.4, 0.5]

/** Salary kept: for each man in the deal, how much of his cap hit the club
 *  sending him goes on paying until the contract ends. */
function RetentionRows(props: {
  view: NonNullable<TradeDraftView['retention']>
  retain: Record<string, number>
  onRetain: (playerId: string, amount: number) => void
}): JSX.Element {
  const { view } = props
  return (
    <div data-testid="deal-retention" style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--line)' }}>
      <div className="row-between" style={{ marginBottom: 4 }}>
        <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.6px', color: 'var(--muted)' }}>{t('trade.keep.title')}</span>
        <span className="muted" style={{ fontSize: 11 }}>
          {t('trade.keep.slots', { you: view.yourSlots, them: view.theirSlots, abbr: view.partnerAbbr, max: view.maxSlots })}
        </span>
      </div>
      <div className="stack" style={{ gap: 5 }}>
        {view.rows.map((r) => {
          const kept = Math.min(props.retain[r.playerId] ?? 0, r.maxKept)
          const full = (r.side === 'give' ? view.yourSlots : view.theirSlots) >= view.maxSlots && kept <= 0
          const step = (share: number): number => Math.min(r.maxKept, Math.round((r.capHit * share) / 50_000) * 50_000)
          const at = KEEP_STEPS.reduce((best, s) => (Math.abs(step(s) - kept) < Math.abs(step(best) - kept) ? s : best), 0)
          return (
            <div key={r.playerId} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12, flexWrap: 'wrap' }}>
              <span style={{ flex: '1 1 170px', minWidth: 0 }}>
                <b>{r.name}</b> <span className="muted">{fmtCapM(r.capHit)} · {r.years}y</span>
              </span>
              <span role="group" aria-label={`${t('trade.keep.title')}: ${r.name}`} style={{ display: 'inline-flex', gap: 3 }}>
                {KEEP_STEPS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`btn btn-sm${s === at ? ' btn-primary' : ' btn-ghost'}`}
                    aria-pressed={s === at}
                    disabled={full && s > 0}
                    title={full && s > 0 ? t('trade.keep.full', { max: view.maxSlots }) : t('trade.keep.hint')}
                    onClick={() => props.onRetain(r.playerId, step(s))}
                    style={{ padding: '2px 7px', fontSize: 11 }}
                  >
                    {s === 0 ? t('trade.keep.none') : `${Math.round(s * 100)}%`}
                  </button>
                ))}
              </span>
              <span style={{ flex: '0 0 190px', textAlign: 'right', color: kept > 0 ? 'var(--text)' : 'var(--muted)' }}>
                {kept > 0
                  ? t(r.side === 'give' ? 'trade.keep.you' : 'trade.keep.them', { kept: fmtCapM2(kept), rest: fmtCapM2(r.capHit - kept), abbr: view.partnerAbbr })
                  : t(r.side === 'give' ? 'trade.keep.youNone' : 'trade.keep.themNone', { abbr: view.partnerAbbr })}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const MARKET_TONE: Record<TradeDraftView['marketVerdict'], string> = {
  fair: 'var(--muted)', overpay: 'var(--danger)', fleece: 'var(--success)', empty: 'var(--muted)',
}
const PARTNER_TONE: Record<TradeDraftView['partnerVerdict'], { color: string; label: string }> = {
  accept: { color: 'var(--success)', label: 'They’d accept' },
  counter: { color: 'var(--amber, #f59e0b)', label: 'They’d want more' },
  reject: { color: 'var(--danger)', label: 'They’d reject' },
  blocked: { color: 'var(--danger)', label: 'Blocked' },
  empty: { color: 'var(--muted)', label: '' },
}

/** One side of the deal-balance breakdown: each asset with its value + a
 *  subtotal. Player rows carry a face; picks their provenance. */
function DealColumn(props: {
  label: string
  color: string
  assets: TradeDraftAsset[]
  total: number
  /** What a need tag on this side means. */
  needTitle: string
}): JSX.Element {
  return (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div className="row-between" style={{ marginBottom: 4 }}>
        <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.6px', color: props.color }}>
          {props.label}
        </span>
        <ValueMeter value={props.total} title={`${props.label} — package total`} />
      </div>
      <div className="stack" style={{ gap: 3 }}>
        {props.assets.length === 0 && <span className="muted small">—</span>}
        {props.assets.map((a) => (
          <div key={a.key} className="row-between" style={{ gap: 6, fontSize: 12 }}>
            <span className="row" style={{ gap: 5, alignItems: 'center', minWidth: 0 }}>
              {a.kind === 'player'
                ? <PlayerFace faceId={a.faceId} name={a.name} size={18} />
                : <span style={{ display: 'inline-flex', color: 'var(--muted)' }}><Icon size={14}><Icons.Ticket /></Icon></span>}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {a.name}
                {a.viaAbbr && <span className="muted" style={{ fontSize: 10 }}> (via {a.viaAbbr})</span>}
                {a.meetsNeed && <NeedTag label={a.meetsNeed} title={`${props.needTitle}: ${a.meetsNeed}`} />}
              </span>
            </span>
            <span className="row" style={{ gap: 6, alignItems: 'center', flexShrink: 0 }}>
              <ValueMeter value={a.value} estimated={a.estimated} hint={a.kind === 'pick' ? pickHint(a.pickRound, a.pickSlot) : a.prospect ? { prospect: true } : undefined} />
              {/* A2: the partner's own read, shown only where it actually
                  differs — a silent agreement needs no annotation. */}
              {a.partnerValue !== undefined && Math.abs(a.partnerValue - a.value) / Math.max(a.value, 1) >= 0.08 && (
                <span
                  title={a.partnerValue > a.value ? 'They rate him higher than the market does' : 'They rate him lower than the market does'}
                  style={{
                    fontSize: 9,
                    fontWeight: 700,
                    padding: '0 4px',
                    borderRadius: 3,
                    cursor: 'help',
                    color: a.partnerValue > a.value ? 'var(--success)' : 'var(--danger)',
                    border: `1px solid ${a.partnerValue > a.value ? 'var(--success)' : 'var(--danger)'}`,
                    opacity: 0.85,
                  }}
                >
                  THEM {a.partnerValue > a.value ? '▲' : '▼'}
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * The deal desk. As you build a package, every asset's value (the same points
 * the AI weighs) is broken out per side with subtotals and a NET; a plain
 * market read ("Fair" / "You're overpaying by ~X%") sits alongside the
 * partner's projected answer ("They'd reject this") and your AGM's take. The
 * "Gauge interest" button still pulls the club's non-binding word before you
 * commit — a warm read is not a yes; a real offer still gets slept on.
 */
function DealDeskPanel(props: {
  draft: TradeDraftView | null
  interest: TradeInterestView | null
  gauging: boolean
  canGauge: boolean
  onGauge: () => void
  retain: Record<string, number>
  onRetain: (playerId: string, amount: number) => void
}): JSX.Element {
  const { draft, interest } = props
  // The bar splits the packages the way a GM adds them up (quality adds up,
  // spare parts barely do), the same sum the AGM read uses.
  const giveW = draft ? Math.max(0, marketPackageValue(draft.give)) : 0
  const receiveW = draft ? Math.max(0, marketPackageValue(draft.receive)) : 0
  const total = giveW + receiveW
  return (
    <Panel title="Deal balance">
      {draft && (
        <>
          {draft.capSheet && draft.capSheet.length > 0 && <CapSheet lines={draft.capSheet} />}
          <div style={{ display: 'flex', gap: 14 }}>
            <DealColumn label="You give" color="var(--danger)" assets={draft.give} total={draft.giveTotal} needTitle="They need this" />
            <div style={{ width: 1, background: 'var(--line)', alignSelf: 'stretch' }} />
            <DealColumn label="You get" color="var(--success)" assets={draft.receive} total={draft.receiveTotal} needTitle="You need this" />
          </div>

          {draft.retention && <RetentionRows view={draft.retention} retain={props.retain} onRetain={props.onRetain} />}

          {/* What they need, against this package: answered or still open. */}
          {draft.partnerNeeds && draft.partnerNeeds.length > 0 && (
            <div data-testid="deal-needs" style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--line)' }}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.6px', color: 'var(--muted)', marginBottom: 4 }}>THEIR NEEDS</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {draft.partnerNeeds.map((n) => (
                  <span key={n.key} className="chip" title={n.metBy ? `Answered by ${n.metBy}` : `Nothing in your side answers it (${n.urgency} need)`}
                    style={{ fontSize: 11, color: n.metBy ? 'var(--success)' : NEED_URGENCY_COLOR[n.urgency], borderColor: n.metBy ? 'var(--success)' : 'var(--line)' }}>
                    {n.metBy ? '✓ ' : ''}{n.label.replace(/^an? /, '')}{n.metBy ? <span className="muted" style={{ marginLeft: 5 }}>{n.metBy}</span> : null}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Market temperature: the clubs that would bid for each man today,
              off the real bid engine (a shopping round for yours; the clubs
              you are up against for theirs). */}
          {draft.marketHeat && draft.marketHeat.length > 0 && (
            <div data-testid="deal-heat" style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--line)' }}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.6px', color: 'var(--muted)', marginBottom: 4 }}>THE MARKET</div>
              {draft.marketHeat.map((h) => {
                const who = [...draft.give, ...draft.receive].find((a) => a.key === h.playerId)?.name ?? ''
                return (
                  <div key={`${h.side}-${h.playerId}`} style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 12, marginTop: 2 }}>
                    <span className="chip" title={`${h.clubs} club${h.clubs === 1 ? '' : 's'} would bid today`}
                      style={{ fontSize: 10, fontWeight: 700, color: HEAT_TONE[h.heat], borderColor: HEAT_TONE[h.heat], flexShrink: 0 }}>
                      {h.heat.toUpperCase()}
                    </span>
                    <span><b>{who}</b> <span className="muted">{h.line}</span></span>
                  </div>
                )
              })}
            </div>
          )}

          {/* THE HEADLINE is the partner's book (judgePackages), capped by the
              projected answer: a deal they'd reject is never headlined green. */}
          {(() => {
            const dv = draft.deskVerdict && draft.deskVerdict !== 'empty' ? draft.deskVerdict : null
            const tone = dv ? DESK_TONE[dv] : { color: MARKET_TONE[draft.marketVerdict], chip: draft.marketVerdict === 'fair' ? 'EVEN' : draft.marketVerdict === 'fleece' ? 'IN YOUR FAVOUR' : 'AGAINST YOU', title: 'The market read: no partner book available' }
            return (
              <div className="row-between" style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--line)' }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: tone.color }}>{draft.headline ?? draft.marketLine}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: tone.color }} title={tone.title}>{tone.chip}</span>
              </div>
            )
          })()}
          {draft.marketNote && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{draft.marketNote}</div>}
          {draft.block
            ? <>
                <BlockedBar />
                {draft.priceAside && <div data-testid="deal-price-aside" style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{draft.priceAside}</div>}
              </>
            : draft.partnerGiveTotal !== undefined && draft.partnerReceiveTotal !== undefined && draft.deskVerdict && draft.deskVerdict !== 'empty'
            ? (() => {
                const g = Math.max(0, draft.partnerGiveTotal)
                const r = Math.max(0, draft.partnerReceiveTotal)
                return g + r > 0 ? <ValueBalance give={g / (g + r)} receive={r / (g + r)} color={DESK_TONE[draft.deskVerdict].color} /> : null
              })()
            : total > 0 && <ValueBalance give={giveW / total} receive={receiveW / total} />}

          {/* A2: the same deal on the partner's book. A market-even package can
              still be a loser to a club whose posture prices your side down —
              this is the line that says so out loud. */}
          {draft.lensLine && draft.partnerGiveTotal !== undefined && draft.partnerReceiveTotal !== undefined && (
            <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px dashed var(--line)' }}>
              <div className="row-between" style={{ fontSize: 10, color: 'var(--muted)', marginBottom: 3 }}>
                <span style={{ fontWeight: 700, letterSpacing: '0.4px' }}>THEIR BOOK</span>
                <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                  <ValueMeter value={draft.partnerGiveTotal} compact title="What they think your side is worth" />
                  <span style={{ opacity: 0.5 }}>vs</span>
                  <ValueMeter value={draft.partnerReceiveTotal} compact title="What they think their side is worth" />
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{draft.lensLine}</div>
            </div>
          )}
          {/* Why they want more than the market says, in plain words. */}
          {draft.whyLine && (
            <div data-testid="deal-why" style={{ fontSize: 12, marginTop: 6 }}>{draft.whyLine}</div>
          )}

          {draft.marketVerdict !== 'empty' && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 10 }}>
              <span style={{ display: 'inline-flex', color: 'var(--muted)', marginTop: 1 }}><Icon size={16}><Icons.Waivers /></Icon></span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>{draft.agmName} · your read</div>
                <div style={{ fontSize: 13, color: ASSESS_TONE[draft.agmTone], fontWeight: 500 }}>{draft.agmLine}</div>
                {draft.needsLine && <div data-testid="agm-needs-line" style={{ fontSize: 13, marginTop: 2 }}>{draft.needsLine}</div>}
              </div>
            </div>
          )}

          {draft.partnerVerdict !== 'empty' && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
              <span
                className="chip"
                style={{ fontSize: 10, fontWeight: 700, color: PARTNER_TONE[draft.partnerVerdict].color, borderColor: PARTNER_TONE[draft.partnerVerdict].color }}
              >
                {PARTNER_TONE[draft.partnerVerdict].label}
              </span>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{draft.partnerLine}</span>
            </div>
          )}

          {draft.callsLine && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', marginTop: 6, fontSize: 12, color: draft.callsNear ? 'var(--amber)' : 'var(--muted)' }}>
              <Icon size={14} style={{ flexShrink: 0, marginTop: 1 }}><Icons.Phone /></Icon>
              <span>{draft.callsLine}</span>
            </div>
          )}
        </>
      )}

      {interest ? (
        <div style={{
          borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 10, display: 'flex', gap: 10, alignItems: 'flex-start',
        }}>
          <span style={{ display: 'inline-flex', color: 'var(--muted)', marginTop: 1 }}><Icon size={18}><Icons.Phone /></Icon></span>
          <div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 2 }}>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>you gauged their interest</span>
              <span className="chip" style={{ fontSize: 10, fontWeight: 700, color: INTEREST_TONE[interest.lean].color, borderColor: INTEREST_TONE[interest.lean].color }}>
                {INTEREST_TONE[interest.lean].label}
              </span>
            </div>
            <div style={{ fontSize: 13 }}>{interest.line}</div>
            {interest.lean !== 'blocked' && (
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4, fontStyle: 'italic' }}>
                Just a read — nothing's official until you send it, and they'll take a day or two to answer for real.
              </div>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-ghost"
          disabled={!props.canGauge || props.gauging}
          onClick={props.onGauge}
          style={{ fontSize: 12, width: '100%', marginTop: 10, borderTop: draft ? '1px solid var(--line)' : undefined }}
          title="Ask the other club how they feel about this package — without officially offering it"
        >
          {props.gauging ? 'Calling around…' : <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Icon size={14}><Icons.Phone /></Icon> Gauge their interest</span>}
        </button>
      )}
    </Panel>
  )
}

// ─── your own block ───────────────────────────────────────────────────────────

/**
 * THE GM'S BLOCK (docs/VALUE.md §6; owner 2026-12-20: "i have players in the
 * farm i want to shop at trade deadline but i have no way of shopping them or
 * showing i want to sell"). Every man he has listed, wherever he plays, with
 * the clubs that called and the best offer on the desk, and a button that
 * sends the assistant GM round the league.
 */
function MyBlockPanel(props: {
  rows: MyBlockRowView[]
  tradingOpen: boolean
  busy: boolean
  onShop: (playerId: string) => void
  onSeeOffers: () => void
}): JSX.Element {
  return (
    <Panel title={t('trade.block.mine')}>
      {props.rows.length === 0
        ? <div className="muted small">{t('trade.block.mineEmpty')}</div>
        : (
          <div className="stack" style={{ gap: 8 }} data-testid="my-block">
            {props.rows.map((r) => (
              <div key={r.playerId} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.3fr) auto minmax(0,1.6fr) auto', gap: 10, alignItems: 'center', fontSize: 12 }}>
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  <b>{r.name}</b> <span className="muted">{r.position} · {r.age}</span>
                  <span className="chip" style={{ fontSize: 9, marginLeft: 6 }}>{t(`trade.block.where.${r.where}`)}</span>
                </span>
                <ValueMeter value={r.tradeValue} hint={r.prospect ? { prospect: true } : undefined} />
                <span style={{ minWidth: 0 }}>
                  <span className="muted">
                    {r.calls > 0 ? `${t('trade.block.calls', { count: r.calls })}: ${r.clubs.join(', ')}` : t('trade.block.noCalls')}
                  </span>
                  {r.best && (
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={`${r.best.club}: ${r.best.pieces}`}>
                      {t('trade.block.best')}: <b>{r.best.club}</b> · {r.best.pieces}
                    </div>
                  )}
                </span>
                <span className="row" style={{ gap: 6 }}>
                  {r.best && <button type="button" className="btn btn-sm btn-ghost" onClick={props.onSeeOffers}>{t('trade.block.seeOffer')}</button>}
                  <button type="button" className="btn btn-sm" disabled={!props.tradingOpen || props.busy} onClick={() => props.onShop(r.playerId)}
                    title={t('trade.block.shopTitle')}>
                    {t('trade.block.shop')}
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}
    </Panel>
  )
}

// ─── rumor mill ───────────────────────────────────────────────────────────────

/** Heat bar for a trade rumor (0–100). Pulses red near the deadline. */
function HeatBar(props: { heat: number; nearDeadline: boolean }): JSX.Element {
  const { heat, nearDeadline } = props
  const pct = Math.min(100, Math.max(0, heat))
  const color =
    pct >= 70
      ? nearDeadline
        ? 'var(--red)'
        : 'var(--orange)'
      : pct >= 40
      ? 'var(--amber)'
      : 'var(--muted)'
  return (
    <div
      style={{
        width: 64,
        height: 6,
        background: 'var(--bg3)',
        borderRadius: 999,
        overflow: 'hidden',
        flexShrink: 0,
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: '100%',
          background: color,
          borderRadius: 999,
          transition: 'width 0.25s ease',
          ...(nearDeadline && pct >= 70
            ? { animation: 'rumor-pulse 1.4s ease-in-out infinite' }
            : {}),
        }}
      />
    </div>
  )
}

/* ── §D3: the trade block, browsable ──────────────────────────────────────
 *
 * Playtest 2026-08-26 §D3: *"the trade block is one long list."* It was: every
 * name in the league on the move, in a flat table sorted by heat, with the
 * player's position and age as the only facts about him. Nothing said what he
 * costs, how long he's signed for, whether he's a rental, or whether he plays
 * a position this club is short at — so the only way to shop was to click into
 * thirty profiles.
 *
 * The board now carries all of that on the card, and the list can be cut down
 * to the men worth a phone call: by position, by whether he fills a hole here,
 * by whether he's a rental, by whether he fits under the cap. What's left is
 * grouped by how live the name is, because "who is actually available right
 * now" is the first question at a deadline.
 */

/** How live a name is. The grouping a GM reads the block in. */
const HEAT_BANDS = [
  { key: 'hot', min: 70, title: 'Available now', blurb: "clubs are taking calls — these deals can happen today" },
  { key: 'warm', min: 40, title: 'Listening', blurb: 'the right offer would get a conversation' },
  { key: 'cool', min: 0, title: 'Quiet chatter', blurb: "his name is out there, but nobody's shopping him hard" },
] as const

type BlockFilter = 'all' | 'F' | 'D' | 'G'

function posGroup(position: string | undefined): BlockFilter {
  if (position === 'G') return 'G'
  if (position === 'D') return 'D'
  return 'F'
}

/** One name on the block, with everything a GM shops on. */
function BlockCard(props: {
  r: TradeRumorView
  nearDeadline: boolean
  capSpace: number | undefined
  onEnquire: (r: TradeRumorView) => void
  canEnquire: boolean
}): JSX.Element {
  const { r } = props
  const nav = useNav()
  const userTeamId = useUserTeamId()
  // The block is league-wide, so your own name can be on it — which is news in
  // itself. You cannot trade with yourself, so that row loses its Enquire.
  const isYours = r.teamId === userTeamId
  const overCap = props.capSpace !== undefined && r.salary !== undefined && r.salary > props.capSpace
  return (
    <div
      style={{
        display: 'flex', gap: 10, padding: '10px 12px', minWidth: 0,
        background: 'var(--bg2)', border: '1px solid var(--line)', borderRadius: 'var(--radius-sm)',
      }}
    >
      <PlayerFace faceId={r.faceId} name={r.playerName} size={40} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="row" style={{ gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="player-link" onClick={() => nav.navigate('player', { playerId: r.playerId })}>
            {r.playerName}
          </button>
          {r.overall !== undefined && (
            r.scouted && !r.scouted.exact
              ? <OverallStars value={r.overall} lo={r.scouted.overallLo} hi={r.scouted.overallHi} />
              : <OverallStars value={r.overall} />
          )}
          {r.potentialStars !== undefined && <PotentialStars stars={r.potentialStars} />}
          {isYours && (
            <span className="chip chip-warn" style={{ fontSize: 9 }} title="The league thinks you are shopping him">
              YOUR PLAYER
            </span>
          )}
          {r.fitsNeed && !isYours && (
            <span className="chip chip-success" style={{ fontSize: 9 }} title="He plays a position your club is thin at">
              FITS A NEED
            </span>
          )}
          {r.expiring && (
            <span className="chip chip-warn" style={{ fontSize: 9 }} title="Deal expires this summer — a rental unless you re-sign him">
              RENTAL
            </span>
          )}
        </div>
        <div className="muted small" style={{ marginTop: 2 }}>
          {r.position ?? '—'}{r.age !== undefined ? ` · ${r.age}` : ''} · {r.teamName ?? r.teamAbbr}
        </div>
        <div className="row" style={{ gap: 8, marginTop: 5, alignItems: 'center', flexWrap: 'wrap' }}>
          {r.salary !== undefined && (
            <span
              className="small"
              style={{ color: overCap ? 'var(--danger)' : 'var(--text)', whiteSpace: 'nowrap' }}
              title={overCap ? 'More than your cap space — you would have to send money back' : 'Cap hit'}
            >
              {fmtMoney(r.salary)}
              {r.yearsRemaining !== undefined && <span className="muted"> / {r.yearsRemaining}yr</span>}
            </span>
          )}
          <ValueMeter value={r.tradeValue} estimated={r.valueEstimated} compact title="What he costs to prise loose" />
          <HeatBar heat={r.heat} nearDeadline={props.nearDeadline} />
        </div>
      </div>
      {props.canEnquire && !isYours && (
        <button
          className="btn btn-ghost"
          style={{ alignSelf: 'center', fontSize: 11, whiteSpace: 'nowrap' }}
          onClick={() => props.onEnquire(r)}
          title={`Open the builder with ${r.teamAbbr} on the other side and ${r.playerName} already asked for`}
        >
          Enquire
        </button>
      )}
    </div>
  )
}

function RumorMillPanel(props: {
  rumors: TradeRumorView[]
  deadlineDay: number
  deadlinePassed: boolean
  currentDay: number
  lastDeadlineRecap: TentpoleView['lastDeadlineRecap']
  /** Cap space, so "can I even fit him" is a filter and not a guess. */
  capSpace?: number | undefined
  /** Open the builder against this club with the player already selected. */
  onEnquire?: ((r: TradeRumorView) => void) | undefined
}): JSX.Element {
  const { rumors, deadlineDay, deadlinePassed, currentDay, lastDeadlineRecap } = props
  const daysToDeadline = deadlineDay - currentDay

  const [pos, setPos] = useState<BlockFilter>('all')
  const [needsOnly, setNeedsOnly] = useState(false)
  const [rentalsOnly, setRentalsOnly] = useState(false)
  const [affordableOnly, setAffordableOnly] = useState(false)
  const [search, setSearch] = useState('')

  const shown = useMemo(() => rumors.filter((r) => {
    if (pos !== 'all' && posGroup(r.position) !== pos) return false
    if (needsOnly && !r.fitsNeed) return false
    if (rentalsOnly && !r.expiring) return false
    if (affordableOnly && props.capSpace !== undefined && (r.salary ?? 0) > props.capSpace) return false
    if (search && !r.playerName.toLowerCase().includes(search.toLowerCase())) return false
    return true
  }), [rumors, pos, needsOnly, rentalsOnly, affordableOnly, search, props.capSpace])

  const deadlineChipClass =
    deadlinePassed
      ? 'chip chip-danger'
      : daysToDeadline <= 3
      ? 'chip chip-danger'
      : daysToDeadline <= 7
      ? 'chip chip-warn'
      : 'chip chip-info'

  const deadlineLabel = deadlinePassed
    ? `Deadline passed (day ${deadlineDay})`
    : `Deadline: day ${deadlineDay} — ${daysToDeadline} day${daysToDeadline === 1 ? '' : 's'}`

  const nearDeadline = !deadlinePassed && daysToDeadline <= 5

  const bands = HEAT_BANDS.map((band, i) => {
    const upper = i === 0 ? Infinity : HEAT_BANDS[i - 1]!.min
    return { band, rows: shown.filter((r) => r.heat >= band.min && r.heat < upper).sort((a, b) => b.heat - a.heat) }
  }).filter((g) => g.rows.length > 0)

  const chip = (active: boolean, label: string, onClick: () => void, title: string): JSX.Element => (
    <button
      key={label}
      type="button"
      className={`chip${active ? ' chip-accent' : ''}`}
      style={{ cursor: 'pointer', border: 'none', fontSize: 11 }}
      onClick={onClick}
      title={title}
    >
      {label}
    </button>
  )

  return (
    <Panel title="The trade block">
      {/* deadline chip */}
      <div className="row" style={{ marginBottom: 'var(--sp-3)', gap: 'var(--sp-2)' }}>
        <span className={deadlineChipClass} style={{ fontSize: 11 }}>
          {deadlineLabel}
        </span>
        {nearDeadline && (
          <span className="chip chip-danger" style={{ fontSize: 11 }}>
            Deadline approaching
          </span>
        )}
      </div>

      {/* deadline recap */}
      {deadlinePassed && lastDeadlineRecap && lastDeadlineRecap.length > 0 && (
        <DeadlineRecapCard recap={lastDeadlineRecap} />
      )}

      {rumors.length === 0 ? (
        <span className="muted small">Nobody is on the block right now. Names appear as clubs give up on their seasons.</span>
      ) : (
        <>
          <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap', alignItems: 'center', marginBottom: 'var(--sp-3)' }}>
            {(['all', 'F', 'D', 'G'] as const).map((p) =>
              chip(pos === p, p === 'all' ? 'All' : p, () => setPos(p), p === 'all' ? 'Every name on the block' : `${p} only`))}
            <span style={{ width: 1, height: 16, background: 'var(--line)', margin: '0 4px' }} />
            {chip(needsOnly, 'Fits a need', () => setNeedsOnly((v) => !v), 'Only positions your club is thin at')}
            {chip(rentalsOnly, 'Rentals', () => setRentalsOnly((v) => !v), 'Only men whose deals expire this summer')}
            {props.capSpace !== undefined
              && chip(affordableOnly, 'Fits my cap', () => setAffordableOnly((v) => !v), `Only cap hits under ${fmtMoney(props.capSpace)}`)}
            <input
              className="input"
              placeholder="Search name…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ marginLeft: 'auto', width: 160, padding: '4px 10px', fontSize: 12 }}
            />
          </div>

          {shown.length === 0 ? (
            <span className="muted small">
              No name on the block matches that. Loosen a filter — the market is what it is.
            </span>
          ) : (
            <div className="stack" style={{ gap: 'var(--sp-4)' }}>
              {bands.map(({ band, rows }) => (
                <div key={band.key}>
                  <div className="row" style={{ gap: 8, alignItems: 'baseline', marginBottom: 'var(--sp-2)' }}>
                    <span style={{ fontWeight: 700, fontSize: 13 }}>{band.title}</span>
                    <span className="muted small">{rows.length} · {band.blurb}</span>
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
                      gap: 'var(--sp-2)',
                    }}
                  >
                    {rows.map((r) => (
                      <BlockCard
                        key={r.playerId}
                        r={r}
                        nearDeadline={nearDeadline}
                        capSpace={props.capSpace}
                        canEnquire={!!props.onEnquire}
                        onEnquire={(x) => props.onEnquire?.(x)}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Panel>
  )
}

/** Letter grade from a simple heuristic — more assets = better grade. */
function tradeGrade(gave: string[], received: string[]): string {
  const diff = received.length - gave.length
  if (diff >= 2) return 'A'
  if (diff === 1) return 'B+'
  if (diff === 0) return 'B'
  if (diff === -1) return 'C'
  return 'D'
}

function gradeColor(grade: string): string {
  if (grade.startsWith('A')) return 'var(--green)'
  if (grade.startsWith('B')) return 'var(--cyan)'
  if (grade.startsWith('C')) return 'var(--amber)'
  return 'var(--red)'
}

function DeadlineRecapCard(props: {
  recap: NonNullable<TentpoleView['lastDeadlineRecap']>
}): JSX.Element {
  return (
    <div style={{ marginBottom: 'var(--sp-3)' }}>
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.8px',
          color: 'var(--violet-h)',
          marginBottom: 'var(--sp-2)',
        }}
      >
        Deadline recap — {props.recap.length} trade{props.recap.length !== 1 ? 's' : ''}
      </div>
      <div
        style={{
          display: 'grid',
          gap: 'var(--sp-2)',
          maxHeight: 280,
          overflowY: 'auto',
        }}
      >
        {props.recap.map((t, i) => {
          const gradeA = tradeGrade(t.aGave, t.bGave)
          const gradeB = tradeGrade(t.bGave, t.aGave)
          return (
            <div
              key={i}
              style={{
                background: 'var(--bg0)',
                border: '1px solid var(--line)',
                borderRadius: 'var(--radius-sm)',
                padding: '8px 12px',
                fontSize: 12,
              }}
            >
              <div
                className="row-between"
                style={{ marginBottom: 6, fontWeight: 600, fontSize: 13 }}
              >
                <span>
                  <span style={{ color: 'var(--text)' }}>{t.teamAAbbr}</span>
                  <span className="muted" style={{ margin: '0 6px' }}>↔</span>
                  <span style={{ color: 'var(--text)' }}>{t.teamBAbbr}</span>
                </span>
                <span className="row" style={{ gap: 6 }}>
                  <span style={{ color: gradeColor(gradeA), fontWeight: 700, fontSize: 12 }}>
                    {t.teamAAbbr}: {gradeA}
                  </span>
                  <span style={{ color: gradeColor(gradeB), fontWeight: 700, fontSize: 12 }}>
                    {t.teamBAbbr}: {gradeB}
                  </span>
                </span>
              </div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <span className="muted" style={{ fontSize: 10 }}>{t.teamAAbbr} gives: </span>
                  {t.aGave.length > 0 ? (
                    t.aGave.map((asset, j) => (
                      <span
                        key={j}
                        className="chip"
                        style={{ fontSize: 10, marginRight: 3, marginBottom: 2 }}
                      >
                        {asset}
                      </span>
                    ))
                  ) : (
                    <span className="muted" style={{ fontSize: 11 }}>—</span>
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <span className="muted" style={{ fontSize: 10 }}>{t.teamBAbbr} gives: </span>
                  {t.bGave.length > 0 ? (
                    t.bGave.map((asset, j) => (
                      <span
                        key={j}
                        className="chip"
                        style={{ fontSize: 10, marginRight: 3, marginBottom: 2 }}
                      >
                        {asset}
                      </span>
                    ))
                  ) : (
                    <span className="muted" style={{ fontSize: 11 }}>—</span>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ─── main screen ──────────────────────────────────────────────────────────────

type Tab = 'needs' | 'offers' | 'build' | 'block'

export function TradesScreen(): JSX.Element {
  const client = useClient()
  const { data, loading, error, refetch } = useScreenData<TradesView>(
    () => client.getTrades(),
    (r) => (r.type === 'trades' ? r.trades : null)
  )

  const { data: tentpoles } = useScreenData<TentpoleView>(
    () => client.getTentpoles(),
    (r) => (r.type === 'tentpoles' ? r.tentpoles : null)
  )

  const [tab, setTab] = useState<Tab>('offers')
  const [seed, setSeed] = useState<TradeSeed | null>(null)
  const nav = useNav()

  // Offseason 3.0: open on the NEEDS unless offers are waiting on the desk.
  const [tabChosen, setTabChosen] = useState(false)
  useEffect(() => {
    if (!data || tabChosen) return
    setTabChosen(true)
    if (nav.params.playerId || nav.params.counterOffer) return // a deep link below picks the tab
    setTab(data.incoming.length > 0 ? 'offers' : 'needs')
  }, [data, tabChosen, nav.params.playerId])

  // Deep link from the needs board: "Enquire" opens the builder on his club
  // with him asked for; "Shop him" opens it with your man on the table.
  useEffect(() => {
    const pid = nav.params.playerId
    const tid = nav.params.teamId
    // A package a rival GM named in a text comes pre-loaded on my side.
    const ids = (s: string | undefined): string[] => (s ? s.split(',').filter(Boolean) : [])
    // The pre-draft war room's "make the call": a pick swap with one club.
    if (!pid && tid && nav.params.receivePicks && data?.tradingOpen) {
      setSeed({ reason: 'enquiry', partnerId: tid, myPlayerIds: [], myPickIds: ids(nav.params.givePicks), theirPlayerIds: [], theirPickIds: ids(nav.params.receivePicks), nonce: Date.now() })
      setTab('build')
      return
    }
    if (!pid || !data?.tradingOpen) return
    setSeed(tid
      ? { reason: 'enquiry', partnerId: tid, myPlayerIds: ids(nav.params.give), myPickIds: ids(nav.params.givePicks), theirPlayerIds: [pid], theirPickIds: [], nonce: Date.now() }
      : { reason: 'enquiry', partnerId: data.partners[0]?.teamId ?? '', myPlayerIds: [pid], myPickIds: [], theirPlayerIds: [], theirPickIds: [], nonce: Date.now() })
    setTab('build')
  }, [nav.params.playerId, nav.params.teamId, nav.params.give, nav.params.givePicks, nav.params.receivePicks, data?.tradingOpen])

  // Deadline day's "Counter": his offer, laid out in the builder. The offer stays
  // on the phone until a new deal is done, so looking costs nothing.
  const seededOffer = useRef<string | null>(null)
  useEffect(() => {
    const id = nav.params.counterOffer
    const offer = id && seededOffer.current !== id && data?.tradingOpen ? data.incoming.find((o) => o.offerId === id) : undefined
    if (!offer) return
    seededOffer.current = id!
    seedCounter(offer)
  }, [nav.params.counterOffer, data])

  // The block's "Shop him": the assistant GM calls round and texts back.
  const [shopping, setShopping] = useState(false)
  async function shopFromBlock(playerId: string): Promise<void> {
    setShopping(true)
    const r = await client.shopAround(playerId)
    setShopping(false)
    if (r.type === 'tradeTexts') openPhoneTexts(r.thread)
    refetch()
  }

  /** Counter an incoming offer: preload the builder with its players + partner,
   *  switch to the build tab, and clear the original offer off the desk. */
  function counterOffer(offer: TradeOfferView): void {
    seedCounter(offer)
    void client.rejectTrade(offer.offerId).then(refetch)
  }

  function seedCounter(offer: TradeOfferView): void {
    setSeed({
      reason: 'counter',
      partnerId: offer.receive.teamId,
      myPlayerIds: offer.give.players.map((p) => p.playerId),
      myPickIds: offer.give.picks.map((pk) => pk.id),
      theirPlayerIds: offer.receive.players.map((p) => p.playerId),
      theirPickIds: offer.receive.picks.map((pk) => pk.id),
      retain: Object.fromEntries([...offer.give.players, ...offer.receive.players].filter((p) => p.kept).map((p) => [p.playerId, p.kept!])),
      nonce: Date.now(),
    })
    setTab('build')
  }

  /** §D3: pick a name off the block and the builder opens on his club with him
   *  already asked for — the block is a shopping list, so it has to buy. */
  function enquireOn(r: TradeRumorView): void {
    setSeed({
      reason: 'enquiry',
      partnerId: r.teamId,
      myPlayerIds: [],
      myPickIds: [],
      theirPlayerIds: [r.playerId],
      theirPickIds: [],
      nonce: Date.now(),
    })
    setTab('build')
  }

  /** A6 escape (bar B2.2): the AGM works the phones and passes on the lot, so a
   *  desk full of offers can be cleared without answering each card. */
  const [declining, setDeclining] = useState(false)
  async function declineAll(): Promise<void> {
    setDeclining(true)
    const r = await client.declineAllTradeOffers()
    setDeclining(false)
    if (r.type === 'error') toast(r.message, 'error')
    else if (r.type === 'shopResult') toast(r.message)
    refetch()
  }

  // Today's day index: the deadline countdown and every offer's "expires in"
  // read it (it was a hard 0, so day 113 read "138 days" to a day-138 deadline).
  const currentDay = tentpoles?.currentDay ?? 0
  const incomingCount = data?.incoming.length ?? 0
  const rumorCount = tentpoles?.rumors.length ?? 0

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.tradeCentre')} help="trades">
        {data?.deadlineLive && (
          <button className="btn btn-primary" onClick={() => nav.navigate('deadlineDay')}>
            ← Back to Deadline Day · {data.deadlineLive.label}
          </button>
        )}
        {data && (
          <span className={data.tradingOpen ? 'chip chip-success' : 'chip chip-danger'}>
            {data.tradingOpen ? 'Trading open' : data.tradeClosedReason ?? 'Trades are closed'}
          </span>
        )}
      </ScreenHeader>

      <ScreenStateNotices
        loading={loading && !data}
        error={error}
        empty={!loading && !error && !data}
        emptyText="No trade data yet."
      />

      {data && (
        <>
          {/* segmented tab bar */}
          <div className="tabs">
            <button className={`tab${tab === 'needs' ? ' active' : ''}`} onClick={() => setTab('needs')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }} title="What the roster is missing, and who could fill it">
              <Icon size={14}><Icons.Squad /></Icon> Your needs
            </button>
            <button className={`tab${tab === 'offers' ? ' active' : ''}`} onClick={() => setTab('offers')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Icon size={14}><Icons.Mail /></Icon> Offers{incomingCount > 0 && <span className="badge" style={{ marginLeft: 6 }}>{incomingCount}</span>}
            </button>
            <button
              className={`tab${tab === 'build' ? ' active' : ''}`}
              onClick={() => setTab('build')}
              disabled={!data.tradingOpen}
              title={data.tradingOpen ? undefined : data.tradeClosedReason ?? 'Trades are closed'}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Icon size={14}><Icons.Wrench /></Icon> Build a Trade
            </button>
            <button className={`tab${tab === 'block' ? ' active' : ''}`} onClick={() => setTab('block')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Icon size={14}><Icons.Hot /></Icon> Trade Block{rumorCount > 0 && <span className="badge" style={{ marginLeft: 6 }}>{rumorCount}</span>}
            </button>
          </div>

          {tab === 'needs' && (
            <NeedsBoard context="trade" onBrowse={() => setTab('block')} browseLabel="Browse the whole trade block" />
          )}

          {tab === 'offers' && (
            <div className="stack">
              {!data.tradingOpen && (
                <Notice kind="warn">{data.tradeClosedReason ?? 'Trades are closed'}.</Notice>
              )}
              {data.incoming.length === 0 ? (
                <Notice kind="info">
                  No offers on your desk right now. Shop a player from <b>Build a Trade</b>, or watch the <b>Trade Block</b> for names on the move.
                </Notice>
              ) : (
                <>
                  {/* Playtest A6 / bar B2.2: a standing offer holds Continue, so it
                      needs a one-click way out that isn't "answer every card". */}
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      className="btn btn-ghost"
                      disabled={declining}
                      onClick={() => { void declineAll() }}
                      title="Hand the phones to your Assistant GM — he passes on every standing offer"
                    >
                      {declining ? 'Calling back…' : 'Let the AGM handle it — decline all'}
                    </button>
                  </div>
                  {data.incoming.map((offer) => (
                    <OfferCard key={offer.offerId} offer={offer} currentDay={currentDay} onAction={refetch} onCounter={counterOffer} />
                  ))}
                </>
              )}
            </div>
          )}

          {tab === 'build' && (
            data.tradingOpen
              ? <ProposeTab data={data} onRefetch={refetch} currentDay={currentDay} seed={seed} />
              : <Notice kind="warn">{data.tradeClosedReason ?? 'Trades are closed'}.</Notice>
          )}

          {tab === 'block' && (
            <MyBlockPanel
              rows={data.myBlock ?? []}
              tradingOpen={data.tradingOpen}
              busy={shopping}
              onShop={(id) => { void shopFromBlock(id) }}
              onSeeOffers={() => setTab('offers')}
            />
          )}
          {tab === 'block' && (
            tentpoles
              ? <RumorMillPanel
                  rumors={tentpoles.rumors}
                  deadlineDay={tentpoles.deadlineDay}
                  deadlinePassed={tentpoles.deadlinePassed}
                  currentDay={currentDay}
                  lastDeadlineRecap={tentpoles.lastDeadlineRecap}
                  capSpace={data.myCapSpace}
                  onEnquire={data.tradingOpen ? enquireOn : undefined}
                />
              : <Notice kind="info">The trade block is quiet — no names on the move yet.</Notice>
          )}
        </>
      )}
    </section>
  )
}
