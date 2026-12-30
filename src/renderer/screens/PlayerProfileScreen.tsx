/**
 * Player Profile — tabbed FM-style view.
 *
 * Tabs:
 *   1. Profile   — face/bio header, attribute groups, radar + stat bars, personality reads, status
 *   2. Positions — position(s), role, archetype/descriptor suitability
 *   3. Information — birthplace, nationality, honours, draft status, international record
 *   4. Contract  — salary, cap hit, buried cap hit, FA status, expiry, clauses
 *   5. History   — the career biography (prose), then the season-by-season table
 *   6. Scout Report — fogged personality reads framed as a scout's write-up + projection
 *
 * Compare control on the Profile tab: pick a second player from the squad
 * (dropdown) → overlays their radar via client.compareRadar() and shows
 * key-stat lines side by side.
 */
import './draftPlan.css'
import { to20 } from '../../engine/career/profileAttributes'
import { Fragment, useState, useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react'
import type { PlayerProfileView, CompareRadarView, ContractDetailView } from '../../worker/protocol'
import type {
  SkaterSeasonLine,
  GoalieSeasonLine,
  ArchetypeInfo,
  ReportCard,
  ReportGrade,
  MindsetView,
  InterviewView,
  ScoutPanel,
  ScoutRead,
  RiskBand,
  PlayerTrait,
  TraitRarity,
} from '../../engine/career/views'
import { RADAR_AXES } from '../../engine/career/views'
import { STAFF_ATTR_GROUPS, staffAttrColor } from './TeamScreen'
import { StaffStars } from '../components/StaffStars'
import type { SquadView } from '../../engine/career/views'
import { NationLink, useNav, TeamLink, PlayerLink } from '../components/NavContext'
import { Linkify } from '../components/Linkify'
import { fmtDate, fmtMoney, fmtToi, moraleWord, moraleColor, playerRoleLabel } from '../components/format'
import { lastSeasonLabel } from '../../engine/league/contractStructure'
import { FlagIcon } from '../components/FlagIcon'
import { Notice, Panel, ScreenHeader } from '../components/ui'
import { StorylineList } from '../components/Storylines'
import { Icon } from '../components/primitives'
import { StarRating as SharedStarRating, fmtStars, ceilingWord } from '../components/Stars'
import { Icons } from '../components/icons'
import { useClient, useScreenData } from '../hooks/useSim'
import { overallToStars } from '../../engine/ratings/composites'
import { toast, bumpRefresh } from '../components/store'
import { systemFitColor, systemFitLine, systemFitWord } from '../lib/systemFit'
import { PlayerFace } from '../components/PlayerFace'
import { ClubStatusBadge, CLUB_TIER_UI } from '../components/ClubStatusBadge'
import { RadarChart } from '../components/RadarChart'
import { ThemeScope } from '../components/ThemeScope'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { RecentFormCard } from '../components/RecentFormCard'
import { readRecentForm } from '../components/recentForm'
import { balanceColumns, type LayoutCard } from '../components/profileLayout'
import { PlayerActionsDropdown } from '../components/PlayerActionList'
import { tradeStatusLabel } from '../components/playerActions'
import { rightsDeadlineDate } from '../../engine/league/entryLevel'
import { t, tMaybe } from '../i18n'
import { injuryOutText } from '../lib/injuryText'
import { goalieMindColor, goalieMindWhy, markWhy } from '../lib/soulText'
import { fmtHeight, fmtWeight, useUnits, writeUnits } from '../lib/units'
import { MindBody } from '../components/MindPanel'
import { RoleDutyPicker, FitPips, roleName, fitWord } from '../components/RolePicker'
import { HelpTip } from '../components/HelpTip'
import { attributeHelp, attributeKeyOf, radarHelp } from '../lib/ratingHelp'
import { col } from '../i18n/columns'
import { seasonLabel, titleYear } from '@engine/shared/seasonLabel'

type ProfileCard = LayoutCard<ReactNode>

/* ── Scout this player: send a scout straight from the profile ───────────────── */
/** Playtest #23: add the player to the scouting shortlist straight from his
 *  profile (the same list the Scouting Centre's "save for later" feeds). */
function ShortlistButton(
  { playerId, name, client }: { playerId: string; name: string; client: ReturnType<typeof useClient> },
): JSX.Element {
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  async function add(): Promise<void> {
    if (busy || done) return
    setBusy(true)
    try {
      const res = await client.shortlistProspect(playerId)
      if (res.type === 'error') toast(res.message, 'error')
      else { toast(`${name} added to your shortlist.`, 'success'); setDone(true) }
    } finally { setBusy(false) }
  }
  return (
    <button className="btn small" disabled={busy || done} onClick={() => void add()}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
      title="Track this player on your scouting shortlist">
      <Icon size={14}><Icons.Star /></Icon> {done ? 'Shortlisted' : 'Shortlist'}
    </button>
  )
}

function ScoutPlayerButton({ playerId, client }: { playerId: string; client: ReturnType<typeof useClient> }): JSX.Element {
  const [open, setOpen] = useState(false)
  const [scouts, setScouts] = useState<Array<{ scoutId: string; name: string; rating: number }>>([])
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)

  async function toggle(): Promise<void> {
    if (!open && !loaded) {
      const res = await client.getScouting()
      if (res.type === 'scouting') {
        setScouts(res.scouting.scouts.map((s) => ({ scoutId: s.scoutId, name: s.name, rating: s.rating })))
      }
      setLoaded(true)
    }
    setOpen((o) => !o)
  }
  async function pick(scoutId: string, name: string): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const res = await client.assignScout(scoutId, { kind: 'player', playerId }, 'all')
      if (res.type === 'error') toast(res.message, 'error')
      else { toast(`${name} assigned to watch this player.`, 'success'); bumpRefresh() }
    } finally { setBusy(false); setOpen(false) }
  }
  return (
    <span style={{ position: 'relative' }}>
      <button className="btn btn-primary small" onClick={() => void toggle()} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Icon size={14}><Icons.Scouting /></Icon> Scout Player</button>
      {open && (
        <div style={{ position: 'absolute', right: 0, top: '100%', marginTop: 4, zIndex: 60, background: 'var(--bg2)', border: '1px solid var(--line)', borderRadius: 6, minWidth: 200, boxShadow: '0 4px 16px rgba(0,0,0,0.4)' }}>
          <div className="muted small" style={{ padding: '6px 10px 2px', fontWeight: 700 }}>Send a scout to watch him</div>
          {scouts.length === 0 ? (
            <div className="muted small" style={{ padding: '4px 12px 8px' }}>No scouts on staff — hire one in Staff › Job Market.</div>
          ) : scouts.map((s) => (
            <button key={s.scoutId} className="btn-ghost" style={{ display: 'block', width: '100%', textAlign: 'left', padding: '6px 12px', fontSize: 12 }}
              onClick={() => void pick(s.scoutId, s.name)}>
              {s.name} <span className="muted">({s.rating})</span>
            </button>
          ))}
        </div>
      )}
    </span>
  )
}

/* ── World Juniors: away with his country, or the GM's call on releasing him ── */
function WjPanel(
  { d, client, onChanged }: { d: PlayerProfileView; client: ReturnType<typeof useClient>; onChanged: () => void },
): JSX.Element | null {
  const [busy, setBusy] = useState(false)
  const duty = d.intlDuty
  const rel = d.wjRelease
  if (!duty && !rel) return null
  async function decide(decision: 'loan' | 'keep'): Promise<void> {
    if (busy) return; setBusy(true)
    try {
      const res = await client.setWjRelease(d.playerId, decision)
      if (res.type === 'ok') { toast(res.note ?? '', 'success'); onChanged() }
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error') } finally { setBusy(false) }
  }
  return (
    <div className="panel" data-testid="wj-panel" style={{ padding: 'var(--sp-3) var(--sp-4)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--sp-3)' }}>
      <span className="chip chip-accent" style={{ fontSize: 10, fontWeight: 800 }}>{t('wj.chip')}</span>
      {duty ? (
        <span className="small" data-testid="wj-away">
          {t(duty.loaned ? 'wj.awayLoaned' : 'wj.away', { nation: duty.nation, date: fmtLongDate(duty.untilISO) })}
        </span>
      ) : rel && (
        <>
          <span className="small">
            {rel.decision === 'loan' ? t('wj.released', { dates: rel.dates })
              : rel.decision === 'keep' ? t('wj.kept', { dates: rel.dates })
              : rel.named ? t('wj.named', { dates: rel.dates }) : t('wj.eligible', { dates: rel.dates })}
          </span>
          <button className="btn btn-sm" disabled={busy || rel.decision === 'loan'} onClick={() => void decide('loan')} data-testid="wj-loan">{t('wj.loan')}</button>
          <button className="btn btn-sm btn-ghost" disabled={busy || rel.decision === 'keep'} onClick={() => void decide('keep')} data-testid="wj-keep">{t('wj.keep')}</button>
        </>
      )}
    </div>
  )
}

function fmtLongDate(iso: string): string {
  const [y, m, dd] = iso.split('-').map(Number)
  return new Date(Date.UTC(y!, (m ?? 1) - 1, dd ?? 1)).toLocaleDateString(undefined, { month: 'long', day: 'numeric', timeZone: 'UTC' })
}

/* ── #186: no-trade-clause waive negotiation (own NTC players) ──────────────────
 * Ask the agent for a full waiver, or ask the player which clubs he'd accept. */
function NtcWaivePanel(
  { d, client, onChanged }: { d: PlayerProfileView; client: ReturnType<typeof useClient>; onChanged: () => void },
): JSX.Element | null {
  const [busy, setBusy] = useState(false)
  if (!d.isOwn || !d.hasNtc) return null

  async function askAgent(): Promise<void> {
    if (busy) return; setBusy(true)
    try {
      const res = await client.askAgentWaiveNtc(d.playerId)
      if (res.type === 'ntcNegotiation') {
        toast(res.message, res.verdict === 'granted' ? 'success' : res.verdict === 'refused' ? 'error' : 'info')
        onChanged()
      }
    } finally { setBusy(false) }
  }
  async function askPlayer(): Promise<void> {
    if (busy) return; setBusy(true)
    try {
      const res = await client.askPlayerTradeList(d.playerId)
      if (res.type === 'ntcNegotiation') { toast(res.message, 'info'); onChanged() }
    } finally { setBusy(false) }
  }

  return (
    <div className="panel" style={{ padding: 'var(--sp-3) var(--sp-4)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--sp-3)' }}>
      <span className="chip chip-warn" style={{ fontSize: 10, fontWeight: 800 }}>NO-TRADE CLAUSE</span>
      {d.ntcWaived ? (
        <span className="small" style={{ color: 'var(--success)', fontWeight: 700 }}>
          ✓ Waived — he'll accept a move to any club.
        </span>
      ) : d.tradeAcceptTeams && d.tradeAcceptTeams.length > 0 ? (
        <span className="small">
          Would accept: <span style={{ fontWeight: 700 }}>{d.tradeAcceptTeams.map((t) => t.name).join(', ')}</span>
        </span>
      ) : (
        <span className="small muted">He controls his destination. Talk to his camp before shopping him.</span>
      )}
      <div className="row" style={{ gap: 'var(--sp-2)', marginLeft: 'auto' }}>
        {!d.ntcWaived && (
          <button className="btn btn-sm" disabled={busy} onClick={() => void askAgent()}>Ask agent to waive</button>
        )}
        <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => void askPlayer()}>Ask for trade list</button>
      </div>
    </div>
  )
}

/* ═══════════════════════════ TAB DEFINITION ═══════════════════════════ */

type TabId = 'profile' | 'positions' | 'information' | 'contract' | 'history' | 'scout' | 'opinion'

/** Small chip appended to a farm (AHL) season row in the stats table. */
const ahlTagStyle: React.CSSProperties = {
  marginLeft: 4,
  fontSize: 9,
  fontWeight: 600,
  opacity: 0.75,
  border: '1px solid var(--border)',
  borderRadius: 3,
  padding: '0 3px',
  verticalAlign: 'middle',
}

const TABS: { id: TabId; label: string }[] = [
  { id: 'profile',     label: 'Profile' },
  { id: 'positions',   label: 'Positions & Roles' },
  { id: 'information', label: 'Information' },
  { id: 'contract',    label: 'Contract' },
  { id: 'history',     label: 'History' },
  { id: 'scout',       label: 'Scout Report' },
  { id: 'opinion',     label: 'Progress' },
]

/* ═══════════════════════════ SUB-COMPONENTS ═══════════════════════════ */

function ArchetypeChip({ archetype }: { archetype: ArchetypeInfo | undefined }): JSX.Element | null {
  if (!archetype) return null
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 'var(--sp-2)',
        background: 'var(--violet-dim)',
        border: '1px solid var(--accent)',
        borderRadius: 'var(--radius-sm)',
        padding: '3px 10px',
        fontSize: 11,
        fontWeight: 700,
        color: 'var(--violet-h)',
      }}
      title={archetype.descriptors.length > 0 ? archetype.descriptors.join(' · ') : archetype.label}
    >
      {archetype.label}
      {archetype.descriptors.length > 0 && (
        <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {archetype.descriptors.slice(0, 3).map((d) => (
            <span
              key={d}
              style={{
                background: 'rgba(var(--accent-rgb),0.18)',
                borderRadius: 3,
                padding: '1px 5px',
                fontSize: 10,
                color: 'var(--muted)',
                fontWeight: 500,
              }}
            >
              {d}
            </span>
          ))}
        </span>
      )}
    </span>
  )
}

/* Star rating uses the canonical NHL-calibrated scale (see overallToStars in
 * @engine/ratings/composites): 1★ below-NHL, 2★ AHL, 3★ regular, 4★ good, 5★ great. */

/** FM-style improving/declining trend arrow. Green ▲ rising, red ▼ falling,
 *  nothing when steady (keeps the UI quiet for the majority who aren't moving). */
function TrendArrow({
  trend,
  size = 12,
  title,
}: {
  trend: 'up' | 'down' | 'steady'
  size?: number
  title?: string
}): JSX.Element | null {
  if (trend === 'steady') return null
  const up = trend === 'up'
  return (
    <span
      title={title ?? (up ? 'Improving' : 'Declining')}
      style={{ fontSize: size, lineHeight: 1, color: up ? 'var(--good, #4ade80)' : 'var(--bad, #f87171)' }}
    >
      {up ? '▲' : '▼'}
    </span>
  )
}

/** Ability stars (solid) — delegates to the shared SVG renderer in components/Stars. */
function StarRating({ stars, hi, size = 20 }: { stars: number; hi?: number; size?: number }): JSX.Element {
  return <SharedStarRating value={stars} size={size} {...(hi !== undefined ? { hi } : {})} />
}

/** "3–4½★": a potential range in the profile's star shorthand. */
function fmtStarRange(lo: number, hi: number): string {
  return hi > lo ? `${fmtStars(lo)}–${fmtStars(hi)}★` : `${fmtStars(lo)}★`
}

/** Potential stars (outlined) — a ceiling, never mistaken for ability. */
function PotentialStars({ count, hi, size = 14 }: { count: number; hi?: number; size?: number }): JSX.Element {
  return <SharedStarRating value={count} kind="potential" size={size} {...(hi !== undefined ? { hi } : {})} />
}

/** FM-style condition heart: green → yellow → orange → red as fitness drops. */
function conditionColor(pct: number): string {
  if (pct >= 90) return 'var(--success, #22c55e)'
  if (pct >= 75) return '#a3e635' // yellow-green
  if (pct >= 55) return 'var(--amber, #f59e0b)'
  if (pct >= 35) return '#fb923c' // orange
  return 'var(--danger, #ef4444)'
}

function ConditionHeart({ value, size = 18 }: { value: number; size?: number }): JSX.Element {
  const pct = Math.max(0, Math.min(100, value))
  const color = conditionColor(pct)
  return (
    <span
      title={`Condition ${pct}%`}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
    >
      <svg width={size} height={size} viewBox="0 0 24 24" aria-label="condition" style={{ display: 'block' }}>
        <path
          d="M12 21s-7.5-4.9-10-9.6C.6 8.4 2.1 5 5.4 5c2 0 3.4 1.1 4.3 2.4l.4.6.4-.6C11.4 6.1 12.8 5 14.8 5c3.3 0 4.8 3.4 3.4 6.4C19.5 16.1 12 21 12 21z"
          fill={color}
        />
      </svg>
    </span>
  )
}

/**
 * EHM-style 1–20 attribute row: label + slim bar + colour-coded number.
 *
 * Mapping 0–99 → 1–20: round(v/5) clamped [1, 20].
 * Fog: when masked show "?" and a grey band across the lo–hi range.
 *
 * Colour tiers (EHM convention):
 *   17–20 → strong green (--success)
 *   14–16 → green
 *   8–13  → amber (--accent2)
 *   1–7   → red (--danger)
 */

function attrColor20(v20: number): string {
  if (v20 >= 17) return 'var(--success)'
  if (v20 >= 14) return 'rgba(var(--good-rgb),0.85)'
  if (v20 >= 8) return 'var(--accent2)'
  return 'var(--danger)'
}

function AttrBar({
  label,
  value,
  lo,
  hi,
  masked,
  helpKey,
}: {
  helpKey?: string
  label: string
  value: number
  lo?: number
  hi?: number
  masked?: boolean
}): JSX.Element {
  /* FM-style: attribute name on the left, a colour-coded number on the right.
     No bars — clean and scannable. Fogged attributes show a lo–hi range. */
  const row = (right: JSX.Element): JSX.Element => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, padding: '1.5px 0' }}>
      <HelpTip help={helpKey ? radarHelp(helpKey, label) : null}><span className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span></HelpTip>
      {right}
    </div>
  )

  if (masked && lo !== undefined && hi !== undefined && lo !== hi) {
    return row(<span className="mono muted" style={{ fontSize: 12, fontWeight: 600 }}>{to20(lo)}–{to20(hi)}</span>)
  }

  const v20 = to20(value)
  return row(<span className="mono" style={{ color: attrColor20(v20), fontWeight: 700, fontSize: 13, minWidth: 16, textAlign: 'right' }}>{v20}</span>)
}

/* Skater / Goalie row helpers for the history table. */
function SkaterHistoryRow({ s }: { s: SkaterSeasonLine }): JSX.Element {
  return (
    <>
      <td className="num">{s.gamesPlayed}</td>
      <td className="num">{s.goals}</td>
      <td className="num">{s.assists}</td>
      <td className="num"><strong>{s.points}</strong></td>
      <td className="num" style={{ color: s.plusMinus > 0 ? 'var(--success)' : s.plusMinus < 0 ? 'var(--danger)' : undefined }}>
        {s.plusMinus > 0 ? `+${s.plusMinus}` : s.plusMinus}
      </td>
      <td className="num">{s.penaltyMinutes}</td>
      <td className="num">{fmtToi(s.toiPerGame)}</td>
      <td className="num">{s.ppGoals}+{s.ppAssists}</td>
      <td className="num">{(s.shGoals ?? 0)}+{(s.shAssists ?? 0)}</td>
      <td className="num">{s.avgRating !== undefined ? s.avgRating.toFixed(2) : ''}</td>
    </>
  )
}

function GoalieHistoryRow({ g }: { g: GoalieSeasonLine }): JSX.Element {
  return (
    <>
      <td className="num">{g.gamesPlayed}</td>
      <td className="num">{g.wins}</td>
      <td className="num">{g.losses}</td>
      <td className="num">.{Math.round(g.savePct * 1000)}</td>
      <td className="num">{g.goalsAgainstAverage.toFixed(2)}</td>
      <td className="num">{g.shutouts}</td>
      <td className="num">{g.goals ?? ''}</td>
      <td className="num"></td>
      <td className="num">{g.avgRating !== undefined ? g.avgRating.toFixed(2) : ''}</td>
    </>
  )
}

/* Small info row used across Information + Contract tabs. */
/** Height and weight in the header band, in the GM's units; a click switches cm/kg and ft/lb everywhere. */
function BodyLine({ heightCm, weightKg, sinceDraft }: { heightCm?: number | undefined; weightKg?: number | undefined; sinceDraft?: { year: number; kg: number; cm: number } | undefined }): JSX.Element | null {
  const units = useUnits()
  if (heightCm === undefined && weightKg === undefined) return null
  const parts = [heightCm !== undefined ? fmtHeight(heightCm, units) : null, weightKg !== undefined ? fmtWeight(weightKg, units) : null].filter(Boolean)
  // Growing into his body (frame.ts): "Up 6 kg since his draft year". Units follow the toggle.
  const grown = sinceDraft ? frameChange(sinceDraft, units) : null
  return (
    <>
    <button
      type="button"
      className="pp-band-row pp-body-line"
      data-testid="pp-body"
      title={t('units.toggle')}
      onClick={() => writeUnits(units === 'metric' ? 'imperial' : 'metric')}
      style={{ background: 'none', border: 0, padding: 0, color: 'inherit', font: 'inherit', cursor: 'pointer', textAlign: 'left' }}
    >
      <strong>{parts.join(' · ')}</strong>
    </button>
    {grown && (
      <div className="pp-band-row muted small" data-testid="pp-body-since-draft" title={t('frame.sinceDraft.tip', { year: sinceDraft!.year })}>
        {grown}
      </div>
    )}
    </>
  )
}

/** "Up 6 kg and 2 cm since his draft year" in the GM's units (lb and inches when imperial). */
function frameChange(d: { kg: number; cm: number }, units: 'metric' | 'imperial'): string | null {
  const kg = Math.abs(d.kg) >= 2 ? d.kg : 0
  const weight = kg === 0 ? null : units === 'metric' ? `${Math.abs(kg)} kg` : `${Math.round(Math.abs(kg) * 2.20462)} lb`
  const inches = Math.round(d.cm / 2.54)
  const height = d.cm < 1 ? null : units === 'metric' ? `${d.cm} cm` : inches >= 1 ? `${inches} in` : null
  if (weight && height) return t(kg > 0 ? 'frame.sinceDraft.upBoth' : 'frame.sinceDraft.tallerLighter', { weight, height })
  if (weight) return t(kg > 0 ? 'frame.sinceDraft.up' : 'frame.sinceDraft.down', { weight })
  if (height) return t('frame.sinceDraft.taller', { height })
  return null
}

function InfoRow({ label, value }: { label: string; value: string | number | null | undefined }): JSX.Element | null {
  if (value === null || value === undefined || value === '') return null
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', borderTop: '1px solid var(--line)' }}>
      <span className="muted small">{label}</span>
      <span style={{ fontSize: 13, fontWeight: 500 }}>{value}</span>
    </div>
  )
}

/* ── Report card grade display ── */
function gradeColor(g: ReportGrade): string {
  if (g === 'A+' || g === 'A') return 'var(--success, #4caf72)'
  if (g === 'B+' || g === 'B') return 'rgba(var(--good-rgb),0.9)'
  if (g === 'C+' || g === 'C') return 'var(--accent2, #e0b341)'
  if (g === 'D') return '#e08a3c'
  return 'var(--danger, #d8584f)'
}

/** Colour for the composite prospect grade (finer scale incl. A-/B-/C-). */
function prospectGradeColor(g: string): string {
  const c = g.charAt(0)
  if (c === 'A') return 'var(--success, #4caf72)'
  if (c === 'B') return 'rgba(var(--good-rgb),0.9)'
  if (c === 'C') return 'var(--accent2, #e0b341)'
  if (c === 'D') return '#e08a3c'
  return 'var(--danger, #d8584f)'
}

/** The prospect-grade badge with a hover tooltip explaining what the scouts
 *  weighed (talent, team need, system fit, position, risk, value). */
function ProspectGradeBadge({ grade, pros, cons }: { grade: string; pros: string[]; cons: string[] }): JSX.Element {
  const [hover, setHover] = useState(false)
  const col = prospectGradeColor(grade)
  const hasWhy = pros.length > 0 || cons.length > 0
  return (
    <div style={{ position: 'relative', flex: '0 0 auto' }}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <div style={{
        width: 78, textAlign: 'center', padding: '12px 8px', borderRadius: 'var(--radius-md, 10px)',
        background: `${col}1f`, border: `1.5px solid ${col}`, cursor: hasWhy ? 'help' : 'default',
      }}>
        <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1, color: col }}>{grade}</div>
        <div className="muted" style={{ fontSize: 8.5, letterSpacing: 0.6, marginTop: 5 }}>PROSPECT GRADE</div>
      </div>
      {hover && hasWhy && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, marginTop: 6, zIndex: 70, width: 300,
          background: 'var(--bg2)', border: '1px solid var(--line)', borderRadius: 8,
          padding: '10px 12px', boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
        }}>
          <div className="muted" style={{ fontSize: 10, letterSpacing: 0.5, marginBottom: 6 }}>WHAT THE SCOUTS WEIGHED</div>
          {pros.map((s, i) => (
            <div key={`p${i}`} style={{ fontSize: 12, lineHeight: 1.55, color: 'var(--text)' }}>
              <span style={{ color: 'var(--success, #4caf72)', fontWeight: 800 }}>+</span> {s}
            </div>
          ))}
          {cons.map((s, i) => (
            <div key={`c${i}`} style={{ fontSize: 12, lineHeight: 1.55, color: 'var(--text)' }}>
              <span style={{ color: 'var(--danger, #d8584f)', fontWeight: 800 }}>−</span> {s}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const GRADE_ORDER: ReportGrade[] = ['F', 'D', 'C', 'C+', 'B', 'B+', 'A', 'A+']
/** Bar fill fraction for a letter grade (F ≈ 0.13 … A+ = 1.0). */
function gradeFill(g: ReportGrade): number {
  return (GRADE_ORDER.indexOf(g) + 1) / GRADE_ORDER.length
}

/** One EP-style graded tile: area label, big letter grade, fill bar. */
function GradeTile({ label, grade }: { label: string; grade: ReportGrade }): JSX.Element {
  const color = gradeColor(grade)
  return (
    <div style={{
      flex: '1 1 0', minWidth: 78, textAlign: 'center',
      padding: '10px 6px 8px', borderRadius: 'var(--radius-sm)',
      background: 'rgba(255,255,255,0.025)', border: '1px solid var(--line)',
    }}>
      <div style={{ fontSize: 22, fontWeight: 800, color, lineHeight: 1 }}>{grade}</div>
      <div className="muted" style={{ fontSize: 10, margin: '5px 0 6px', letterSpacing: 0.2 }}>{label}</div>
      <div style={{ height: 3, borderRadius: 2, background: 'var(--line)' }}>
        <div style={{ height: 3, borderRadius: 2, width: `${gradeFill(grade) * 100}%`, background: color }} />
      </div>
    </div>
  )
}

/** EP draft-guide-style graded attribute strip (letter grades, not numbers). */
function ReportCardStrip({ card, isGoalie }: { card: ReportCard; isGoalie: boolean }): JSX.Element {
  const tiles: Array<{ label: string; grade: ReportGrade }> = isGoalie
    ? [
        { label: 'Hockey Sense', grade: card.hockeyIQ },
        { label: 'Skating', grade: card.skating },
        { label: 'Goaltending', grade: card.goaltending ?? 'C' },
        { label: 'Physical', grade: card.physicality },
      ]
    : [
        { label: 'Hockey Sense', grade: card.hockeyIQ },
        { label: 'Skating', grade: card.skating },
        { label: 'Shot / Scoring', grade: card.shotScoring },
        { label: 'Puckhandling', grade: card.puckhandling },
        { label: 'Defence', grade: card.defence },
        { label: 'Physical', grade: card.physicality },
      ]
  return (
    <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
      {tiles.map((t) => <GradeTile key={t.label} label={t.label} grade={t.grade} />)}
    </div>
  )
}

/* ── Trait badges (EP-style hexagons, coloured by rarity) ── */
const RARITY_STYLE: Record<TraitRarity, { color: string; label: string; border: number; glow: boolean }> = {
  elite:   { color: '#f5c542', label: 'Elite',   border: 2,   glow: true },   // gold
  rare:    { color: '#b06cf0', label: 'Rare',    border: 2,   glow: true },   // purple
  notable: { color: '#4f8ef7', label: 'Notable', border: 1.5, glow: false },  // blue
  common:  { color: '#6f7891', label: 'Trait',   border: 1.5, glow: false },  // slate
}

/** One hexagon trait badge — rarity colour, rarity glow, icon, label, rarity tag. */
function TraitBadge({ trait, size = 56 }: { trait: PlayerTrait; size?: number }): JSX.Element {
  const hex = '50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%'
  const r = RARITY_STYLE[trait.rarity]
  const h = Math.round(size * 1.12)
  return (
    <div title={`${trait.label} — ${r.label} · ${trait.blurb}`} style={{ textAlign: 'center', width: size + 12 }}>
      <div style={{
        width: size, height: h, margin: '0 auto', position: 'relative',
        filter: r.glow ? `drop-shadow(0 0 6px ${r.color}66)` : 'none',
      }}>
        {/* rarity-coloured border layer */}
        <div style={{ position: 'absolute', inset: 0, clipPath: `polygon(${hex})`, background: r.color, zIndex: 0 }} />
        {/* inner fill with a faint rarity tint gradient */}
        <div style={{
          position: 'absolute', inset: r.border, clipPath: `polygon(${hex})`, zIndex: 1,
          background: `radial-gradient(circle at 50% 35%, ${r.color}33, var(--panel, #1a1d27) 75%)`,
        }} />
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2 }}>
          <span style={{ fontSize: Math.round(size * 0.42) }}>{trait.icon}</span>
        </div>
      </div>
      <div style={{ fontSize: 10, fontWeight: 700, color: r.color, marginTop: 4, lineHeight: 1.1 }}>{trait.label}</div>
      <div className="muted" style={{ fontSize: 8.5, letterSpacing: 0.4, marginTop: 1 }}>
        {trait.rarity === 'common' ? '' : r.label.toUpperCase()}
      </div>
    </div>
  )
}

/** A row of trait badges. */
function TraitBadges({ traits, size }: { traits: PlayerTrait[]; size?: number }): JSX.Element | null {
  if (traits.length === 0) return null
  return (
    <div className="row" style={{ gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
      {traits.map((t) => <TraitBadge key={t.key} trait={t} {...(size !== undefined ? { size } : {})} />)}
    </div>
  )
}

/** A bordered verdict tile (label over a value) for the report header. */
function VerdictTile({ label, children, accent }: { label: string; children: ReactNode; accent?: string }): JSX.Element {
  return (
    <div style={{
      flex: '1 1 0', minWidth: 110, textAlign: 'center',
      padding: '9px 10px', borderRadius: 'var(--radius-sm)',
      background: 'rgba(255,255,255,0.025)', border: `1px solid ${accent ?? 'var(--line)'}`,
    }}>
      <div className="muted" style={{ fontSize: 9, letterSpacing: 0.6, marginBottom: 5 }}>{label}</div>
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 20 }}>{children}</div>
    </div>
  )
}


/* ── Mindset panel ── */
function mindsetToneColor(tone: MindsetView['tone']): string {
  if (tone === 'positive') return 'var(--success)'
  if (tone === 'negative') return 'var(--danger)'
  return 'var(--muted)'
}

function mindsetToneLabel(tone: MindsetView['tone']): string {
  if (tone === 'positive') return 'Positive'
  if (tone === 'negative') return 'Negative'
  return 'Neutral'
}

function clarityLabel(clarity: MindsetView['clarity']): string {
  if (clarity === 'clear') return 'Staff report'
  if (clarity === 'partial') return 'Staff believe'
  return 'Staff sense'
}

function MindsetPanel({ mindset, learned, interviewDate }: {
  mindset: MindsetView | undefined
  learned: InterviewView['answers']
  interviewDate?: string
}): JSX.Element {
  const toneColor = mindset ? mindsetToneColor(mindset.tone) : 'var(--muted)'
  return (
    <Panel title="Mindset">
      <div className="stack" style={{ gap: 'var(--sp-3)' }}>
        {mindset && (
          <>
            <div className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center' }}>
              <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: toneColor, flexShrink: 0 }} />
              <span style={{ fontSize: 12, fontWeight: 700, color: toneColor }}>{mindsetToneLabel(mindset.tone)}</span>
              <span className="muted small">·</span>
              <span className="muted small">{clarityLabel(mindset.clarity)}</span>
            </div>
            <div className="stack" style={{ gap: 'var(--sp-2)' }}>
              {mindset.lines.map((line, i) => (
                <div
                  key={i}
                  style={{
                    fontSize: 13, lineHeight: 1.55, paddingLeft: 12,
                    borderLeft: `2px solid ${i === 0 ? toneColor : 'var(--line)'}`,
                    color: i === 0 ? 'var(--text)' : 'var(--muted)',
                  }}
                >
                  {line}
                </div>
              ))}
            </div>
          </>
        )}
        {(learned.length > 0 || interviewDate) && (
          <div style={mindset ? { borderTop: '1px solid var(--line)', paddingTop: 'var(--sp-2)' } : undefined}>
            <div className="stat-label" style={{ marginBottom: 5 }}>
              From interviews{interviewDate ? ` · next sit-down ${new Date(interviewDate + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}` : ''}
            </div>
            {learned.length > 0 && (
              <div className="row" style={{ flexWrap: 'wrap', gap: 4 }}>
                {learned.map((a) => (
                  <span key={a.questionId} className="chip" style={{ fontSize: 10 }} title={`${a.prompt}: ${a.answer}`}>{a.reveal}</span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Panel>
  )
}

/* ── What he remembers (morale memory) ── */
function MoodFactorsPanel({ factors }: { factors: NonNullable<PlayerProfileView['moodFactors']> }): JSX.Element {
  return (
    <Panel title="What's on his mind">
      <div className="stack" style={{ gap: 'var(--sp-2)' }}>
        {factors.map((f, i) => (
          <div
            key={`${f.kind}-${i}`}
            className="row"
            style={{
              gap: 'var(--sp-2)',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              paddingLeft: 10,
              borderLeft: `2px solid ${f.tone === 'negative' ? 'var(--danger)' : 'var(--success)'}`,
            }}
          >
            <span style={{ fontSize: 13, lineHeight: 1.5 }}><Linkify text={f.note} /></span>
            <span className="muted small" style={{ whiteSpace: 'nowrap' }}>{f.strength}</span>
          </div>
        ))}
        <span className="muted small">These hold his mood where it is. They fade with time, and faster once you fix the cause.</span>
      </div>
    </Panel>
  )
}

/* Axis label map for the radar stat bars. */
const AXIS_LABELS: Record<string, string> = {
  hockeyIQ: 'Hockey IQ',
  skating: 'Skating',
  shot: 'Shot',
  offensiveZone: 'Off. Zone',
  defensiveZone: 'Def. Zone',
  physicality: 'Physical',
}

/* ═══════════════════════════ COMPARE CONTROL ═══════════════════════════ */

interface CompareControlProps {
  /** Current player (excluded from dropdown). */
  currentId: string
  currentName: string
  currentRadar: import('../../engine/career/views').RadarView
  /** Callback to trigger an async compare fetch. */
  onCompare: (playerId: string | null) => void
  compareResult: CompareRadarView | null
  comparing: boolean
  squadRows: Array<{ playerId: string; name: string; position: string }>
}

function CompareControl({
  currentId,
  currentName,
  currentRadar,
  onCompare,
  compareResult,
  comparing,
  squadRows,
}: CompareControlProps): JSX.Element {
  const [selected, setSelected] = useState<string>('')

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>): void => {
    const id = e.target.value
    setSelected(id)
    onCompare(id || null)
  }

  const handleClear = (): void => {
    setSelected('')
    onCompare(null)
  }

  const others = squadRows.filter((r) => r.playerId !== currentId)

  return (
    <Panel title="Ratings">
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--sp-3)' }}>
        {/* Compare picker */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%' }}>
          <label className="muted small" style={{ whiteSpace: 'nowrap' }}>Compare vs:</label>
          <select
            id="pp-compare-select"
            className="select"
            value={selected}
            onChange={handleChange}
            style={{ flex: 1, fontSize: 12 }}
          >
            <option value="">— no comparison —</option>
            {others.map((r) => (
              <option key={r.playerId} value={r.playerId}>
                {r.name} ({r.position})
              </option>
            ))}
          </select>
          {selected && (
            <button className="btn btn-ghost btn-sm" onClick={handleClear} title="Clear comparison"><Icon size={14}><Icons.Close /></Icon></button>
          )}
        </div>

        {/* Radar — shape only, no axis values */}
        {comparing ? (
          <span className="muted small">Loading comparison…</span>
        ) : (
          <RadarChart
            radar={currentRadar}
            compareRadar={compareResult?.playerB.radar}
            primaryName={currentName}
            compareName={compareResult?.playerB.name}
            size={240}
            showValues={false}
          />
        )}

        {/* The six radar axes on the 1–20 scale, each with its help */}
        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 5 }}>
          {RADAR_AXES.map((key) => (
            <AttrBar
              key={key}
              label={AXIS_LABELS[key] ?? key}
              helpKey={key}
              value={currentRadar[key]}
            />
          ))}
        </div>

        {/* Compare key stats (when active) */}
        {compareResult && (
          <div style={{ width: '100%', borderTop: '1px solid var(--line)', paddingTop: 10 }}>
            <div className="panel-title" style={{ marginBottom: 8 }}>Key Stats vs {compareResult.playerB.name}</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: '4px 12px', fontSize: 12, alignItems: 'center' }}>
              {/* Rating stars (no exact number) */}
              <span style={{ textAlign: 'right' }}><StarRating stars={overallToStars(compareResult.playerA.overall)} size={13} /></span>
              <span className="muted" style={{ textAlign: 'center', fontSize: 10, textTransform: 'uppercase' }}>RTG</span>
              <span><StarRating stars={overallToStars(compareResult.playerB.overall)} size={13} /></span>
              {/* Skater stats */}
              {compareResult.playerA.skater && compareResult.playerB.skater && (
                <>
                  <span style={{ textAlign: 'right', color: 'var(--accent)' }}>{compareResult.playerA.skater.goals}</span>
                  <span className="muted" style={{ textAlign: 'center', fontSize: 10, textTransform: 'uppercase' }}>G</span>
                  <span style={{ color: 'var(--cyan)' }}>{compareResult.playerB.skater.goals}</span>

                  <span style={{ textAlign: 'right', color: 'var(--accent)' }}>{compareResult.playerA.skater.assists}</span>
                  <span className="muted" style={{ textAlign: 'center', fontSize: 10, textTransform: 'uppercase' }}>A</span>
                  <span style={{ color: 'var(--cyan)' }}>{compareResult.playerB.skater.assists}</span>

                  <span style={{ textAlign: 'right', fontWeight: 700, color: 'var(--accent)' }}>{compareResult.playerA.skater.points}</span>
                  <span className="muted" style={{ textAlign: 'center', fontSize: 10, textTransform: 'uppercase' }}>PTS</span>
                  <span style={{ fontWeight: 700, color: 'var(--cyan)' }}>{compareResult.playerB.skater.points}</span>
                </>
              )}
              {/* Goalie stats */}
              {compareResult.playerA.goalie && compareResult.playerB.goalie && (
                <>
                  <span style={{ textAlign: 'right', color: 'var(--accent)' }}>.{Math.round(compareResult.playerA.goalie.savePct * 1000)}</span>
                  <span className="muted" style={{ textAlign: 'center', fontSize: 10, textTransform: 'uppercase' }}>SV%</span>
                  <span style={{ color: 'var(--cyan)' }}>.{Math.round(compareResult.playerB.goalie.savePct * 1000)}</span>

                  <span style={{ textAlign: 'right', color: 'var(--accent)' }}>{compareResult.playerA.goalie.goalsAgainstAverage.toFixed(2)}</span>
                  <span className="muted" style={{ textAlign: 'center', fontSize: 10, textTransform: 'uppercase' }}>GAA</span>
                  <span style={{ color: 'var(--cyan)' }}>{compareResult.playerB.goalie.goalsAgainstAverage.toFixed(2)}</span>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </Panel>
  )
}

/* ═══════════════════════════ TAB PANELS ═══════════════════════════ */

/** "Found by Erik Lind, Nov 2026": the first of our scouts to file on him (scout credit). */
function FoundByLine({ f }: { f: NonNullable<PlayerProfileView['foundBy']> }): JSX.Element {
  const nav = useNav()
  return (
    <div className="pp-band-row small muted" data-testid="pp-found-by">
      Found by{' '}
      {f.onStaff
        ? <a className="link" style={{ cursor: 'pointer' }} onClick={() => nav.navigate('scoutProfile', { scoutId: f.scoutId })}>{f.name}</a>
        : f.name}
      , {f.when}
    </div>
  )
}

function TabProfile({
  d,
  client,
  squadRows,
}: {
  d: PlayerProfileView
  client: ReturnType<typeof useClient>
  squadRows: Array<{ playerId: string; name: string; position: string }>
}): JSX.Element {
  const [compareResult, setCompareResult] = useState<CompareRadarView | null>(null)
  const [comparing, setComparing] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [bodyW, setBodyW] = useState(1100)
  useEffect(() => {
    const el = bodyRef.current
    if (!el) return
    const ro = new ResizeObserver(() => { if (el.clientWidth > 0) setBodyW(el.clientWidth) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const handleCompare = useCallback(
    async (playerId: string | null): Promise<void> => {
      if (!playerId) {
        setCompareResult(null)
        return
      }
      setComparing(true)
      const res = await client.compareRadar(d.playerId, playerId)
      setComparing(false)
      if (res.type === 'compareRadar') setCompareResult(res.comparison)
    },
    [client, d.playerId]
  )

  const isGoalie = d.position === 'G'

  /* ── body cards: node + rough height (px) + the columns it may live in ── */
  const L = 0, M = 1, R = 2
  const cards: ProfileCard[] = []
  const maxAttrRows = Math.max(0, ...d.attributeGroups.map((g) => g.attributes.length))

  if (d.retiree) {
    const r = d.retiree
    cards.push({ key: 'afterHockey', cols: [L, M, R], est: 170 + Math.min(6, r.path?.length ?? 0) * 18 + (r.said || r.mayRefuse ? 36 : 0), node: (
      <Panel title="After hockey">
        <div style={{ fontWeight: 700 }}>{r.status === 'hired' ? r.job : r.wants}</div>
        {r.status !== 'hired' && <p className="small" style={{ margin: '4px 0 0' }}>{r.reason}</p>}
        {r.said && <p className="small" style={{ margin: '4px 0 0' }}>{t('staffPast.said')} {r.said}</p>}
        {r.mayRefuse && <p className="muted small" style={{ margin: '4px 0 0' }}>{t('staffPast.mayRefuse')}</p>}
        {r.path && r.path.length > 0 && (
          <div data-testid="after-hockey-path" style={{ margin: '6px 0' }}>
            {r.path.slice(0, 6).map((x) => <div key={x} className="small">{x}</div>)}
          </div>
        )}
        <InfoRow label="Last season" value={r.lastSeason} />
        <InfoRow label="Last club" value={r.lastClub} />
        {r.hallStatus && <InfoRow label="The Hall" value={r.hallStatus} />}
      </Panel>
    ) })
  }

  if (d.goalieMind) {
    const g = d.goalieMind
    cards.push({ key: 'goalieMind', cols: [L, R], est: 100, node: (
      <Panel title={t('goalieMind.title')}>
        <div data-testid="goalie-mind" style={{ fontWeight: 700, color: goalieMindColor(g.level) }}>{t(`goalieMind.${g.level}` as const)}</div>
        <p className="small" style={{ margin: '4px 0 0' }}>{goalieMindWhy(g)}</p>
        <p className="muted small" style={{ margin: '4px 0 0' }}>{t('goalieMind.help')}</p>
      </Panel>
    ) })
  }

  if (d.marks && d.marks.length > 0) {
    cards.push({ key: 'marks', cols: [L, M, R], est: 40 + d.marks.length * 62, node: (
      <Panel title={t('marks.title')}>
        <div data-testid="player-marks" style={{ display: 'grid', gap: 'var(--sp-3)' }}>
          {d.marks.map((m) => (
            <div key={m.kind}>
              <div style={{ fontWeight: 700 }}>{t(`marks.${m.kind}` as const)}</div>
              <div className="small">{markWhy(m)}</div>
              <div className="muted small">{t(`marks.${m.kind}.does` as const)}</div>
            </div>
          ))}
        </div>
      </Panel>
    ) })
  }

  cards.push({ key: 'position', cols: [L], est: 250, node: (
    <Panel title="Position">
      <PositionRink positions={d.positions} />
      <div className="pp-pos-list">
        {d.positions.map((pp) => (
          <div key={pp.pos} className="pp-pos-row">
            <span className="pp-pos-tag">{pp.pos}</span>
            <span className="pp-pos-level" style={{ color: POS_LEVEL_COLOR[pp.level] }}>{pp.level}</span>
          </div>
        ))}
      </div>
    </Panel>
  ) })

  cards.push({ key: 'role', cols: [L], est: d.lineRole ? 150 + d.lineRole.options.length * 26 + 70 : d.archetype ? 150 : 90, node: d.lineRole ? (
    <Panel title={t('roles.cardTitle')}>
      {/* docs/ROLES.md: his job on the line and how he plays it, set by the GM. */}
      <div className="pp-role-row" style={{ gap: 8 }}>
        <span className="pp-role-name">{d.position} · {roleName(d.lineRole.role)}</span>
        <FitPips stars={d.lineRole.fitStars} />
      </div>
      <div className="muted small" style={{ marginTop: 2 }}>
        {d.lineRole.set ? `${fitWord(d.lineRole.fitWord)} · ${t('roles.natural', { role: roleName(d.lineRole.natural) })}` : fitWord('natural')}
      </div>
      {d.archetype && d.archetype.descriptors.length > 0 && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
          {d.archetype.descriptors.map((desc) => (
            <span key={desc} className="chip" style={{ fontSize: 10 }}>{desc}</span>
          ))}
        </div>
      )}
      <div style={{ marginTop: 10 }}>
        <RoleDutyPicker playerId={d.playerId} view={d.lineRole} />
      </div>
    </Panel>
  ) : (
    <Panel title={t('roles.cardTitle')}>
      <div className="pp-role-row">
        <StarRating stars={5} size={11} />
        <span className="pp-role-name">{d.position}{d.role ? ` · ${playerRoleLabel(d.role)}` : ''}</span>
      </div>
      {d.archetype && (
        <>
          <div className="pp-role-row" style={{ marginTop: 6 }}>
            <span style={{ fontWeight: 700, color: 'var(--violet-h)', fontSize: 12 }}>{d.archetype.label}</span>
          </div>
          {d.archetype.descriptors.length > 0 && (
            <div className="row" style={{ flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
              {d.archetype.descriptors.map((desc) => (
                <span key={desc} className="chip" style={{ fontSize: 10 }}>{desc}</span>
              ))}
            </div>
          )}
        </>
      )}
    </Panel>
  ) })

  if (d.deployment) {
    cards.push({ key: 'deployment', cols: [L], est: 90 + d.deployment.suitability.length * 24 + 50, node: (
      <Panel title="Deployment">
        <div className="stack" style={{ gap: 5 }}>
          {d.deployment.suitability.map((s) => (
            <div key={s.key} className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span className="small muted">{s.label}</span>
              <StarRating stars={s.stars} size={12} />
            </div>
          ))}
        </div>
        <div className="small" style={{ marginTop: 8, lineHeight: 1.4 }}>{d.deployment.usageNote}</div>
      </Panel>
    ) })
  }

  if (d.systemFit) {
    const v = d.systemFit.verdict
    const color = v ? systemFitColor(v.tier) : 'var(--text)'
    cards.push({ key: 'fit', cols: [L, R], est: 110, node: (
      <Panel title={t('sysfit.title')}>
        {v ? (
          <>
            <div style={{ fontSize: 15, fontWeight: 800, color }}>{systemFitWord(v)}</div>
            <div className="small" style={{ lineHeight: 1.4, marginTop: 2 }}>{systemFitLine(v, d.systemFit.forUs)}</div>
          </>
        ) : (
          <div className="muted small" style={{ lineHeight: 1.4 }}>{d.systemFit.reason}</div>
        )}
        {d.systemFit.specialty && d.systemFit.does && (
          <div data-hint="systemSpecialty" style={{ marginTop: 8, borderLeft: '3px solid var(--success)', paddingLeft: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 800 }}>{d.systemFit.specialty}: <span style={{ fontWeight: 500 }}>{d.systemFit.does}</span></div>
          </div>
        )}
      </Panel>
    ) })
  }

  const statusCard: ProfileCard = { key: 'status', cols: [L, M], est: 120, node: (
    <Panel title="Status">
      <div className="pp-vitals">
        <div className="pp-vital">
          <ConditionHeart value={d.condition} size={20} />
          <div className="stat-label">Condition</div>
        </div>
        <div className="pp-vital">
          <div className="pp-vital-v" style={{ color: moraleColor(d.morale) }}>{moraleWord(d.morale)}</div>
          <div className="stat-label">Morale</div>
        </div>
        <div className="pp-vital">
          <div className="pp-vital-v" style={{ color: d.form > 2 ? 'var(--success)' : d.form < -2 ? 'var(--danger)' : 'var(--text)' }}>
            {d.form > 0 ? `+${d.form}` : d.form}
          </div>
          <div className="stat-label">Form</div>
        </div>
      </div>
    </Panel>
  ) }

  // Attribute groups wrap onto a second row when the column is too narrow to
  // give each group a readable width (goalies carry five groups).
  // How many attribute groups fit side by side in the middle column (mirrors the
  // .pp-body / .pp-attr-grid CSS), so the height estimate knows when they wrap.
  const wide = window.innerWidth > 1500
  const midW = wide ? (bodyW - 24) * 1.45 / 3.17 : (bodyW - 24 - 220) * 1.45 / 2.45
  const gapX = wide ? 16 : 10
  const perRow = Math.max(1, Math.floor((midW - 34 + gapX) / (106 + gapX)))
  const attrRows = Math.ceil(d.attributeGroups.length / perRow)
  cards.push({ key: 'attributes', cols: [M], est: 110 + maxAttrRows * 23 * attrRows + 80, node: (
    <Panel title="Attributes">
      <div className="muted small" style={{ marginBottom: 'var(--sp-3)' }}>
        {t('help.attrPanelNote')}
      </div>
      <div className="pp-attr-grid">
        {d.attributeGroups.map((group) => (
          <div key={group.name}>
            <div className="pp-attr-head">{group.name}</div>
            {group.attributes.map((a) => {
              const v20 = to20(a.value)
              const band = a.masked && a.lo !== undefined && a.hi !== undefined
                ? `Estimate. Scouts peg him ${to20(a.lo)}–${to20(a.hi)}`
                : undefined
              return (
                <div key={a.label} className="pp-attr-row">
                  <HelpTip className="pp-attr-name" help={attributeHelp(attributeKeyOf(group.name, a.label) ?? '', a.label, isGoalie)} {...(band ? { extra: band } : {})}>{a.label}</HelpTip>
                  <span className="pp-attr-val" title={band} style={{ color: a.masked ? 'var(--muted)' : attrColor20(v20) }}>
                    {v20}{a.masked ? '*' : ''}
                  </span>
                </div>
              )
            })}
          </div>
        ))}
      </div>
      <div className="pp-meta-grid">
        <div><span className="pp-band-label">Preferred Hand</span><span>{d.handedness === 'L' ? 'Left' : 'Right'}</span></div>
        <div><span className="pp-band-label">Personality</span><span>{d.personalityType?.label ?? '—'}</span></div>
      </div>
    </Panel>
  ) })

  const cur = d.seasons[0]
  const formRef = isGoalie ? cur?.goalie?.savePct : d.avgRating
  if (readRecentForm(d.recentGames, isGoalie, formRef)) {
    // Sits last in its column: its chart grows into any height the column has spare.
    cards.push({ key: 'form', cols: [M, R], est: 290, sinkToBottom: true, node: (
      <RecentFormCard games={d.recentGames} isGoalie={isGoalie} seasonRef={formRef} />
    ) })
  }

  cards.push(statusCard)

  cards.push({ key: 'season', cols: [M, L], est: 150, node: (
    <Panel title={`This Season${cur ? ` · ${seasonLabel(cur.year)}` : ''}`}>
      <ThisSeasonStrip season={cur} isGoalie={isGoalie} />
    </Panel>
  ) })

  const pros = d.scoutVerdict?.pros ?? []
  const cons = d.scoutVerdict?.cons ?? []
  if (pros.length + cons.length > 0) {
    cards.push({ key: 'proscons', cols: [R], est: 70 + Math.max(pros.length, cons.length) * 22, node: (
      <Panel>
        <div className="pp-proscons">
          <div>
            <div className="pp-pros-head">Pros</div>
            {pros.length > 0
              ? pros.map((p) => <div key={p} className="pp-pro"><Icon size={14} color="var(--green)"><Icons.Tick /></Icon> {p}</div>)
              : <div className="muted small" style={{ padding: '4px 0' }}>Nothing stands out yet</div>}
          </div>
          <div>
            <div className="pp-cons-head">Cons</div>
            {cons.length > 0
              ? cons.map((c) => <div key={c} className="pp-con"><Icon size={14} color="var(--red)"><Icons.Close /></Icon> {c}</div>)
              : <div className="muted small" style={{ padding: '4px 0' }}>No red flags yet</div>}
          </div>
        </div>
      </Panel>
    ) })
  }

  cards.push({ key: 'ratings', cols: [R], est: compareResult ? 680 : 560, node: (
    <CompareControl
      currentId={d.playerId}
      currentName={d.name}
      currentRadar={d.radar}
      onCompare={(id) => { void handleCompare(id) }}
      compareResult={compareResult}
      comparing={comparing}
      squadRows={squadRows}
    />
  ) })

  const learned = d.interview?.answers ?? []
  if (d.mindset || learned.length > 0) {
    cards.push({ key: 'mindset', cols: [R, M], est: 80 + (d.mindset?.lines.length ?? 0) * 46 + (learned.length > 0 ? 60 : 0), node: (
      <MindsetPanel mindset={d.mindset} learned={learned} {...(d.interviewScheduled !== undefined ? { interviewDate: d.interviewScheduled } : {})} />
    ) })
  }
  if (d.toldYou?.length) {
    cards.push({ key: 'told', cols: [R, M], est: 80 + d.toldYou.length * 48, node: (
      <Panel title={t('phone.told.title')}>
        <div className="stack" style={{ gap: 'var(--sp-2)' }}>
          {d.toldYou.map((x) => (
            <div key={x.story} style={{ paddingLeft: 10, borderLeft: '2px solid var(--line)', fontSize: 13, lineHeight: 1.5 }}>
              {x.text} <span className="muted small">{new Date(`${x.on.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}</span>
            </div>
          ))}
        </div>
      </Panel>
    ) })
  }
  if (d.moodFactors && d.moodFactors.length > 0) {
    cards.push({ key: 'mood', cols: [R, M], est: 90 + d.moodFactors.length * 34, node: <MoodFactorsPanel factors={d.moodFactors} /> })
  }
  // Off-ice storylines about him (docs/STORYLINES.md): every beat, his answer, how it ended.
  if (d.storylines && d.storylines.length > 0) {
    const beats = d.storylines.reduce((n, x) => n + x.beats.length, 0)
    cards.push({ key: 'storylines', cols: [R, M], est: 70 + beats * 70, node: (
      <Panel title="Storylines"><StorylineList items={d.storylines} /></Panel>
    ) })
  }

  if (d.retiree) {
    // His playing attributes and roles are history: the page is his career, and what he can do for a staff.
    const gone = new Set(['position', 'role', 'deployment', 'fit', 'status', 'form', 'season', 'proscons', 'ratings', 'mindset', 'mood', 'goalieMind', 'marks', 'attributes'])
    for (let i = cards.length - 1; i >= 0; i--) if (gone.has(cards[i]!.key)) cards.splice(i, 1)
    const sheet = d.retiree.sheet
    const groups = STAFF_ATTR_GROUPS.map((g) => ({ ...g, attrs: g.attrs.filter(([k]) => sheet?.attributes[k] !== undefined) })).filter((g) => g.attrs.length > 0)
    if (sheet && groups.length > 0) {
      cards.push({ key: 'staffSheet', cols: [M], est: 130 + Math.max(...groups.map((g) => g.attrs.length)) * 23, node: (
        <Panel title="Staff attributes">
          <div className="muted small" style={{ marginBottom: 'var(--sp-3)' }}>
            As {/^[aeiou]/i.test(sheet.roleLabel) ? 'an' : 'a'} {sheet.roleLabel}, 1 to 20.{sheet.heard ? ' He hasn\'t worked for you, so any number can be a little off.' : ''}
          </div>
          <div className="pp-attr-grid" data-testid="retiree-staff-sheet">
            {groups.map((g) => (
              <div key={g.title}>
                <div className="pp-attr-head">{g.title}</div>
                {g.attrs.map(([k, label]) => (
                  <div key={k} className="pp-attr-row"><span className="pp-attr-name">{label}</span><span className="pp-attr-val" style={{ color: staffAttrColor(sheet.attributes[k]!) }}>{sheet.attributes[k]}</span></div>
                ))}
              </div>
            ))}
          </div>
        </Panel>
      ) })
    }
    const all = d.careerRecord?.totals
    const tiles: Array<[string, number]> = !all ? [] : isGoalie
      ? [['Games', all.gamesPlayed], ['Wins', all.wins], ['Shutouts', all.shutouts]]
      : [['Games', all.gamesPlayed], ['Goals', all.goals], ['Assists', all.assists], ['Points', all.points]]
    if (all) {
      cards.push({ key: 'career', cols: [R, L], est: 110, node: (
        <Panel title={`His playing days, ${d.careerRecord!.league}`}>
          <div className="row" style={{ gap: 'var(--sp-5, 28px)', flexWrap: 'wrap' }}>
            {tiles.map(([label, v]) => <div key={label} className="stat"><div className="stat-value" style={{ fontSize: 22 }}>{v.toLocaleString('en-US')}</div><div className="stat-label">{label}</div></div>)}
          </div>
        </Panel>
      ) })
    }
  }

  const columns = balanceColumns(cards)

  return (
    <div className="stack">
      {/* ════ FM HEADER BAND: photo | bio | contract | coach summary | abilities ════ */}
      <div className="pp-headband" style={{ borderTop: '3px solid var(--team-primary, var(--accent))' }}>
        {/* Photo — FM-style kit card */}
        <div
          className="pp-photo"
          style={d.teamColors ? { background: `linear-gradient(160deg, #${d.teamColors.primary.toString(16).padStart(6, '0')} 0%, rgba(0,0,0,0.35) 100%)` } : undefined}
        >
          {d.bio.jerseyNumber !== undefined && <div className="pp-photo-watermark">{d.bio.jerseyNumber}</div>}
          <PlayerFace faceId={d.faceId} name={d.name} size={96} teamColor={d.teamColors?.primary} />
          <div className="pp-photo-name">{d.name}</div>
        </div>

        {/* Bio */}
        <div className="pp-band-col">
          <div className="pp-band-row"><strong>{d.age}</strong><span className="muted"> years old{d.bio.birthDate ? `, born ${birthday(d.bio.birthDate)}` : ''}</span></div>
          <BodyLine heightCm={d.bio.heightCm} weightKg={d.bio.weightKg} sinceDraft={d.bio.sinceDraft} />
          {d.bio.nationality && (
            <div className="pp-band-row" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <FlagIcon nationality={d.bio.nationality} size={20} />
              <NationLink nation={d.bio.nationality} />
            </div>
          )}
          {d.bio.birthplace && <div className="pp-band-row muted small">{d.bio.birthplace}</div>}
          <div className="pp-band-row muted small">{d.handedness}-handed shot</div>
          {d.draftLine && <div className="pp-band-row small" data-testid="pp-draft-line">{d.draftLine}</div>}
          {d.foundBy && <FoundByLine f={d.foundBy} />}
          {d.myGuy && (d.myGuy.state === 'backed' || d.myGuy.state === 'filed') && (
            <div className="pp-band-row small muted" data-testid="pp-my-guy" title={d.myGuy.line}>You backed him in {d.myGuy.year}</div>
          )}
          {d.tradeOrigin && <div className="pp-band-row small muted" data-testid="pp-trade-origin">{d.tradeOrigin}</div>}
          {(d.tradeHindsight ?? []).map((t, i) => <div key={`th${i}`} className="pp-band-row small muted" data-testid="pp-trade-hindsight">{t}</div>)}
          {(d.recordChases ?? []).map((t, i) => <div key={`rc${i}`} className="pp-band-row small" data-testid="pp-record-chase" title={t}>{t}</div>)}
          {d.clubStatus?.map((c) => (
            <div key={c.teamId} className="pp-band-row small" style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
              <ClubStatusBadge tier={c.tier} note={c.story} />
              <span title={c.story}>{CLUB_TIER_UI[c.tier].label}</span>
              <span className="muted">·</span>
              <TeamLink teamId={c.teamId} name={c.teamName} />
            </div>
          ))}
          {d.honours.intlApps > 0 && (
            <div className="pp-band-row muted small">{d.honours.intlApps} caps / {d.honours.intlGoals} goals</div>
          )}
        </div>

        {/* Contract */}
        <div className="pp-band-col">
          <div className="pp-band-label">Contract</div>
          {d.signedProspect
            ? (
              // Signed and playing for his amateur club: the deal first, then
              // where that leaves him, so he never reads as an unsigned pick.
              <>
                <div className="pp-band-row">
                  <span className="chip chip-accent" style={{ fontSize: 10 }}>Signed · entry-level deal</span>
                </div>
                <div className="pp-band-row small">
                  With <TeamLink teamId={d.signedProspect.orgId} name={d.signedProspect.orgName} />
                  {d.signedProspect.isYours && <span className="chip" style={{ fontSize: 9, marginLeft: 6 }}>Yours</span>}
                </div>
                {d.profileContract?.detail && (
                  <div className="pp-band-row">
                    <strong>{fmtMoney(d.profileContract.detail.years[0]?.capHit ?? d.profileContract.salary)}</strong>
                    <span className="muted small"> /yr · through {d.profileContract.detail.years[d.profileContract.detail.years.length - 1]?.season}</span>
                  </div>
                )}
                <div className="pp-band-row small">{d.signedProspect.line}</div>
              </>
            )
            : d.profileContract?.amateur
            ? (
              <>
                {d.teamName
                  ? <div className="pp-band-row">Plays for <strong>{d.teamName}</strong></div>
                  : d.unsignedPick && <div className="pp-band-row"><strong>Unattached</strong></div>}
                {d.collegeClass !== undefined && (
                  <div className="pp-band-row small" data-testid="college-class">
                    <span className="chip chip-accent" style={{ fontSize: 10 }}>{t(`college.class.${Math.min(4, Math.max(1, d.collegeClass))}` as 'college.class.1')}</span>
                    <span className="muted"> {t('college.yearOf', { n: Math.min(4, d.collegeClass) })}</span>
                  </div>
                )}
                <div className="pp-band-row">
                  <span className="chip" style={{ fontSize: 10 }}>{d.profileContract?.detail ? 'Signed' : d.unsignedPick ? 'Unsigned draft pick' : 'Amateur'}</span>
                  {d.profileContract?.prospectRights?.finalYear && d.profileContract.prospectRights.deadlineYear !== undefined && <span className="chip chip-warn" style={{ fontSize: 10, marginLeft: 6 }}>Final year</span>}
                </div>
                {d.rightsTeam
                  ? <div className="pp-band-row small">Rights: <TeamLink teamId={d.rightsTeam.id} name={d.rightsTeam.name} />{d.rightsTeam.isYours && <span className="chip" style={{ fontSize: 9, marginLeft: 6 }}>Yours</span>}</div>
                  : <div className="pp-band-row muted small">No club holds his rights</div>}
                {d.profileContract?.prospectRights?.collegeExitDate !== undefined
                  ? <div className="pp-band-row muted small">{t('college.exitRights', { date: d.profileContract.prospectRights.collegeExitDate })}</div>
                  : d.profileContract?.prospectRights?.deadlineYear !== undefined && (
                    <div className="pp-band-row muted small">Rights to {d.profileContract.prospectRights.deadlineDate ?? rightsDeadlineDate(d.profileContract.prospectRights.deadlineYear, d.profileContract.prospectRights.where)}</div>
                  )}
              </>
            )
            : (
              <>
                {d.teamName
                  ? <div className="pp-band-row">Contracted to <strong>{d.teamName}</strong></div>
                  : <div className="pp-band-row"><span className="chip chip-warn">{d.retiree ? 'Retired' : 'Free agent'}</span></div>}
                {d.profileContract && (
                  <>
                    <div className="pp-band-row"><strong>{fmtMoney(d.profileContract.salary)}</strong><span className="muted small"> /yr</span></div>
                    <div className="pp-band-row muted small">{d.profileContract.detail ? `through ${d.profileContract.detail.years[d.profileContract.detail.years.length - 1]?.season}` : `through ${lastSeasonLabel(d.profileContract.expiryYear)}`}</div>
                    <div className="row" style={{ gap: 4, flexWrap: 'wrap', marginTop: 2 }}>
                      {d.profileContract.noTradeClause && <span className="chip chip-warn" style={{ fontSize: 9 }}>NTC</span>}
                      {d.profileContract.twoWay && <span className="chip" style={{ fontSize: 9 }}>2-way</span>}
                      {d.profileContract.freeAgentStatus && <span className="chip chip-warn" style={{ fontSize: 9 }}>{d.profileContract.freeAgentStatus}</span>}
                    </div>
                  </>
                )}
              </>
            )}
          {d.analystDraftLabel && (
            <>
              <div className="pp-band-row small" style={{ marginTop: 4 }}>
                {d.draftClassYear} draft rank <span className="chip chip-accent" style={{ fontSize: 10, marginLeft: 4 }}>{d.analystDraftLabel}</span>
              </div>
              {d.ourDraftRank !== undefined && <div className="pp-band-row muted small">Our board: #{d.ourDraftRank}</div>}
            </>
          )}
        </div>

        {/* Coach summary */}
        <div className="pp-band-col">
          <div className="pp-band-label">{d.retiree ? 'After hockey' : 'Coach Summary'}</div>
          {d.retiree ? (
            <div className="pp-band-row small" style={{ lineHeight: 1.35 }}>{d.retiree.status === 'hired' ? d.retiree.job : d.retiree.wants}</div>
          ) : d.scoutVerdict ? (
            <>
              <div className="pp-band-row small" style={{ lineHeight: 1.35 }}>{d.scoutVerdict.recommendation}</div>
              <div className="pp-band-row muted small">
                <span style={{ color: 'var(--success)' }}>{d.scoutVerdict.pros.length} Pros</span>
                {' · '}
                <span style={{ color: 'var(--danger)' }}>{d.scoutVerdict.cons.length} Cons</span>
              </div>
              <div className="pp-band-row muted small">Best as {d.scoutVerdict.bestRole}</div>
            </>
          ) : (
            <div className="pp-band-row muted small">Insufficient scouting.</div>
          )}
        </div>

        {/* Abilities: a retired man's are what he can do for a staff */}
        {d.retiree ? (
          <div className="pp-band-col pp-band-abilities">
            {d.retiree.sheet && (
              <div className="pp-ability">
                <div className="pp-band-label">As {/^[aeiou]/i.test(d.retiree.sheet.roleLabel) ? 'an' : 'a'} {d.retiree.sheet.roleLabel}</div>
                <StaffStars rating={0} stars={d.retiree.sheet.stars} size={17} {...(d.retiree.sheet.heard ? { market: true } : {})} />
              </div>
            )}
          </div>
        ) : (
        <div className="pp-band-col pp-band-abilities">
          <div className="pp-ability">
            <div className="pp-band-label">Current Ability</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              {d.scouted && !d.scouted.exact ? (
                <StarRating stars={overallToStars(d.scouted.overallLo)} hi={overallToStars(d.scouted.overallHi)} size={17} />
              ) : (
                <StarRating stars={overallToStars(d.overall)} size={17} />
              )}
              <TrendArrow trend={d.overallTrend} />
            </div>
          </div>
          <div className="pp-ability">
            <div className="pp-band-label">Potential Ability</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }} data-testid="potential-range">
              {d.potentialConfidence && d.potentialBand.hi > d.potentialBand.lo ? (
                <PotentialStars count={d.potentialBand.lo} hi={d.potentialBand.hi} size={17} />
              ) : (
                <PotentialStars count={d.potentialStars} size={17} />
              )}
              <TrendArrow trend={d.potentialTrend} title={d.potentialTrend === 'up' ? 'Ceiling trending up' : 'Ceiling trending down'} />
            </div>
            {d.potentialConfidence ? (
              <div className="muted small" title={t('ceiling.read.tip')} style={{ marginTop: 2 }} data-testid="potential-confidence">
                {fmtStarRange(d.potentialBand.lo, d.potentialBand.hi)} · {ceilingWord(d.potentialConfidence)}
              </div>
            ) : d.potentialBand.hi > d.potentialBand.lo && (
              <div
                className="muted small"
                title="Realistic range of where his career could land — wide for unproven youth, narrowing as he proves out"
                style={{ marginTop: 2 }}
              >
                Range {`${d.potentialBand.lo}–${d.potentialBand.hi}★`}
              </div>
            )}
            {d.devYear && (
              <div
                className="small"
                data-testid="dev-year"
                title={d.devYear.ceiling ? t(d.devYear.ceiling === 'up' ? 'devYear.ceilingUp' : 'devYear.ceilingDown') : undefined}
                style={{ marginTop: 2, color: d.devYear.kind === 'breakout' ? 'var(--success)' : 'var(--danger)' }}
              >
                {t(d.devYear.kind === 'breakout' ? 'devYear.title.breakout' : 'devYear.title.stall', { year: d.devYear.year + 1 })}
                {' · '}
                {d.devYear.kind === 'breakout' && d.devYear.reason === 'iceTime' && d.devYear.league ? t('devYear.breakout.iceTimeAt', { games: d.devYear.games ?? 0, league: d.devYear.league }) : tMaybe(`devYear.${d.devYear.kind}.${d.devYear.reason}`, t(`devYear.${d.devYear.kind}.none` as 'devYear.breakout.none'))}
              </div>
            )}
          </div>
        </div>
        )}

        {/* Calling-card trait badges — full-width strip inside the identity card */}
        {!d.retiree && d.scoutReport.traits.length > 0 && (
          <div style={{
            gridColumn: '1 / -1',
            display: 'flex', alignItems: 'flex-start', gap: 'var(--sp-4)',
            borderTop: '1px solid var(--line)', paddingTop: 'var(--sp-3)', marginTop: 2,
          }}>
            <span className="pp-band-label" style={{ alignSelf: 'center', marginRight: 4 }}>Calling Cards</span>
            <TraitBadges traits={d.scoutReport.traits} size={46} />
          </div>
        )}

      </div>

      {/* Injury notice (full width, above body) */}
      {d.injury && (
        <Notice kind="danger">
          {t('injury.notice', { injury: d.injury.description, time: injuryOutText(d.injury) })}
        </Notice>
      )}

      {/* ════ MAIN BODY: three balanced columns ════
          Left: where and how he plays (position, role, deployment, fit, status).
          Middle: what he is (attributes) and what he's doing (form, season).
          Right: the staff read (pros/cons, ratings, mindset).
          Cards that can live in two columns go to whichever is shorter, and
          the last card in each column stretches, so the columns end level. */}
      <div className="pp-body" ref={bodyRef}>
        {columns.map((col, ci) => (
          <div key={ci} className="pp-col">
            {col.map((c) => <div key={c.key} className="pp-card">{c.node}</div>)}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Compact current-season stat tiles for the overview. */
function ThisSeasonStrip({ season, isGoalie }: { season: PlayerProfileView['seasons'][number] | undefined; isGoalie: boolean }): JSX.Element {
  if (!season) return <span className="muted small">No games yet this season.</span>
  const tiles = isGoalie && season.goalie
    ? [
        { label: 'GP', value: season.goalie.gamesPlayed },
        { label: 'W', value: season.goalie.wins },
        { label: 'L', value: season.goalie.losses },
        { label: 'SV%', value: `.${Math.round(season.goalie.savePct * 1000)}` },
        { label: 'GAA', value: season.goalie.goalsAgainstAverage.toFixed(2) },
        { label: 'SO', value: season.goalie.shutouts },
        ...(season.goalie.goals ? [{ label: 'G', value: season.goalie.goals }] : []),
      ]
    : season.skater
      ? [
          { label: 'GP', value: season.skater.gamesPlayed },
          { label: 'G', value: season.skater.goals },
          { label: 'A', value: season.skater.assists },
          { label: 'PTS', value: season.skater.points },
          { label: '±', value: season.skater.plusMinus > 0 ? `+${season.skater.plusMinus}` : season.skater.plusMinus },
          { label: 'TOI/g', value: fmtToi(season.skater.toiPerGame) },
        ]
      : null
  if (!tiles) return <span className="muted small">No games yet this season.</span>
  return (
    <div className="row" style={{ gap: 'var(--sp-5, 28px)', flexWrap: 'wrap' }}>
      {tiles.map(({ label, value }) => (
        <div key={label} className="stat"><div className="stat-value" style={{ fontSize: 22 }}>{value}</div><div className="stat-label">{label}</div></div>
      ))}
    </div>
  )
}

const POS_LEVEL_COLOR: Record<string, string> = {
  Natural: 'var(--success)',
  Accomplished: 'rgba(var(--good-rgb),0.85)',
  Competent: 'var(--accent2)',
  Unproved: 'var(--muted)',
}

const POS_SPOT: Record<string, [number, number]> = {
  G: [50, 86], D: [50, 68], LD: [34, 68], RD: [66, 68],
  C: [50, 42], LW: [26, 28], RW: [74, 28], W: [50, 28], F: [50, 34],
}

/** Rink with every position the player can play, dot-coloured by proficiency. */
function PositionRink({ positions }: { positions: Array<{ pos: string; level: string }> }): JSX.Element {
  return (
    <svg viewBox="0 0 100 100" width="100%" style={{ maxWidth: 190, display: 'block', margin: '0 auto' }}>
      <rect x="6" y="4" width="88" height="92" rx="16" fill="rgba(120,170,255,0.06)" stroke="var(--line)" strokeWidth="1.2" />
      <line x1="6" y1="50" x2="94" y2="50" stroke="#d0463b" strokeWidth="1.4" opacity="0.7" />
      <line x1="6" y1="34" x2="94" y2="34" stroke="#3b6dd0" strokeWidth="1.1" opacity="0.6" />
      <line x1="6" y1="66" x2="94" y2="66" stroke="#3b6dd0" strokeWidth="1.1" opacity="0.6" />
      <circle cx="50" cy="50" r="8" fill="none" stroke="#d0463b" strokeWidth="1" opacity="0.5" />
      {positions.map((pp) => {
        const [cx, cy] = POS_SPOT[pp.pos.toUpperCase()] ?? [50, 50]
        const col = POS_LEVEL_COLOR[pp.level] ?? 'var(--muted)'
        const natural = pp.level === 'Natural'
        return (
          <g key={pp.pos}>
            <circle cx={cx} cy={cy} r="7" fill={col} stroke="#fff" strokeWidth={natural ? 1.6 : 1} opacity={natural ? 1 : 0.85} />
            <text x={cx} y={cy + 2.6} textAnchor="middle" fontSize="6.5" fontWeight="700" fill="var(--rs-navy)">{pp.pos}</text>
          </g>
        )
      })}
    </svg>
  )
}

/** Career totals summed from the season lines. */
function CareerTotals({ seasons, isGoalie, avgRating }: { seasons: PlayerProfileView['seasons']; isGoalie: boolean; avgRating?: number }): JSX.Element {
  const ratingCell: Array<readonly [string, number | string]> =
    avgRating !== undefined ? [['AVR', avgRating.toFixed(2)]] : []
  if (isGoalie) {
    const t = seasons.reduce((a, s) => {
      if (s.goalie) { a.gp += s.goalie.gamesPlayed; a.w += s.goalie.wins; a.l += s.goalie.losses; a.so += s.goalie.shutouts }
      return a
    }, { gp: 0, w: 0, l: 0, so: 0 })
    const cells: Array<readonly [string, number | string]> = [['GP', t.gp], ['W', t.w], ['L', t.l], ['SO', t.so], ...ratingCell]
    return (
      <div className="row" style={{ gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
        {cells.map(([label, value]) => (
          <div key={label} className="stat"><div className="stat-value" style={{ fontSize: 20 }}>{value}</div><div className="stat-label">{label}</div></div>
        ))}
      </div>
    )
  }
  const t = seasons.reduce((a, s) => {
    if (s.skater) { a.gp += s.skater.gamesPlayed; a.g += s.skater.goals; a.a += s.skater.assists; a.p += s.skater.points }
    return a
  }, { gp: 0, g: 0, a: 0, p: 0 })
  const cells: Array<readonly [string, number | string]> = [['GP', t.gp], ['G', t.g], ['A', t.a], ['P', t.p], ...ratingCell]
  return (
    <div className="row" style={{ gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
      {cells.map(([label, value]) => (
        <div key={label} className="stat"><div className="stat-value" style={{ fontSize: 20 }}>{value}</div><div className="stat-label">{label}</div></div>
      ))}
    </div>
  )
}

/** Career honours as trophy badges (grouped by award, with a count + years tooltip). */
function TrophyBadges({ awards }: { awards: NonNullable<PlayerProfileView['awards']> }): JSX.Element {
  const byName = new Map<string, { dated: number[]; undated: number }>()
  for (const a of awards) {
    const e = byName.get(a.award) ?? { dated: [], undated: 0 }
    if (a.year !== undefined) e.dated.push(a.year)
    else e.undated += 1
    byName.set(a.award, e)
  }
  return (
    <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end' }}>
      {[...byName.entries()].map(([name, e]) => {
        const total = e.dated.length + e.undated
        const dated = [...e.dated].sort((a, b) => b - a)
        // Tooltip: in-career years, plus a note for imported (undated) honours.
        const tip = dated.length && e.undated ? `${name} — ${dated.join(', ')} (+${e.undated} before your tenure)`
          : dated.length ? `${name} — ${dated.join(', ')}`
          : `${name} — ${e.undated} before your tenure`
        const isMedal = name.includes('Gold') || name.includes('Silver') || name.includes('Bronze')
        const medalColor = name.includes('Gold') ? 'var(--accent, #f5b301)'
          : name.includes('Silver') ? 'var(--muted)'
          : name.includes('Bronze') ? '#cd7f32'
          : 'var(--accent2, #e0b341)'
        const MedalIcon = isMedal ? Icons.Award : Icons.Trophy
        return (
          <div
            key={name}
            title={tip}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px',
              borderRadius: 8, background: 'var(--panel2)', border: '1px solid var(--accent2, #e0b341)',
              cursor: 'help',
            }}
          >
            <Icon size={16} color={medalColor}><MedalIcon /></Icon>
            <span style={{ fontSize: 12, fontWeight: 700 }}>{name}</span>
            {total > 1 && (
              <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--accent2, #e0b341)' }}>×{total}</span>
            )}
          </div>
        )
      })}
    </div>
  )
}

function TabPositions({ d }: { d: PlayerProfileView }): JSX.Element {
  return (
    <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '230px 1fr', gap: 'var(--sp-3)', alignItems: 'start' }}>
      {/* Positions the player can play */}
      <Panel title="Positions">
        <PositionRink positions={d.positions} />
        <div className="pp-pos-list">
          {d.positions.map((pp) => (
            <div key={pp.pos} className="pp-pos-row">
              <span className="pp-pos-tag">{pp.pos}</span>
              <span className="pp-pos-level" style={{ color: POS_LEVEL_COLOR[pp.level] }}>{pp.level}</span>
            </div>
          ))}
        </div>
      </Panel>

      {/* Role & playing style */}
      <div className="stack" style={{ gap: 'var(--sp-3)' }}>
        <Panel title="Role & Style">
          <div className="stack" style={{ gap: 'var(--sp-3)' }}>
            <div className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center' }}>
              <span className="muted small" style={{ width: 80 }}>Role</span>
              <span className="chip chip-accent" style={{ fontSize: 13, padding: '4px 14px' }}>{playerRoleLabel(d.role)}</span>
            </div>
            <div className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center' }}>
              <span className="muted small" style={{ width: 80 }}>Shot</span>
              <span className="chip">{d.handedness === 'L' ? 'Left' : 'Right'}-handed</span>
            </div>
            {d.archetype && (
              <div className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center' }}>
                <span className="muted small" style={{ width: 80 }}>Archetype</span>
                <ArchetypeChip archetype={d.archetype} />
              </div>
            )}
          </div>
        </Panel>

        {d.archetype && d.archetype.descriptors.length > 0 && (
          <Panel title="Style Traits">
            <div className="row" style={{ flexWrap: 'wrap', gap: 'var(--sp-1)' }}>
              {d.archetype.descriptors.map((desc) => (
                <span key={desc} className="chip">{desc}</span>
              ))}
            </div>
          </Panel>
        )}
      </div>
    </div>
  )
}

function TabInformation({ d }: { d: PlayerProfileView }): JSX.Element {
  const nav = useNav()
  const units = useUnits()
  const h = d.honours
  const hasIntl = h.intlApps > 0
  const hasCups = h.stanleyCups > 0
  const hasRep = h.homeReputation > 0 || h.currentReputation > 0 || h.worldReputation > 0

  return (
    <div className="stack">
      {/* Bio */}
      <Panel title="Personal">
        <InfoRow label="Nationality" value={d.bio.nationality} />
        <InfoRow label="Born" value={d.bio.birthDate && birthday(d.bio.birthDate)} />
        <InfoRow label="Birthplace" value={d.bio.birthplace} />
        <InfoRow label="Jersey number" value={d.bio.jerseyNumber !== undefined ? `#${d.bio.jerseyNumber}` : undefined} />
        {d.isOwn && !d.retiree && !d.unsignedPick && (
          <button type="button" className="btn btn-xs btn-ghost" style={{ marginBottom: 5 }} onClick={() => nav.navigate('leadership')}>
            Change his number →
          </button>
        )}
        <InfoRow label="Height" value={d.bio.heightCm !== undefined ? fmtHeight(d.bio.heightCm, units) : undefined} />
        <InfoRow label="Weight" value={d.bio.weightKg !== undefined ? fmtWeight(d.bio.weightKg, units) : undefined} />
        {!d.bio.nationality && !d.bio.birthplace && !d.bio.heightCm && !d.bio.weightKg && (
          <span className="muted small">No biographical data recorded.</span>
        )}
      </Panel>

      {/* Draft */}
      <Panel title="Draft">
        <InfoRow
          label="Status"
          value={h.nhlDrafted ? 'Drafted' : d.draftLine ?? (h.nhlDraftEligible ? 'Draft eligible' : 'Not eligible')}
        />
        {h.draftYear !== undefined && <InfoRow label="Year" value={h.draftYear} />}
        {h.draftRound !== undefined && <InfoRow label="Round" value={`Round ${h.draftRound}`} />}
        {h.draftOverall !== undefined && <InfoRow label="Overall pick" value={`#${h.draftOverall}`} />}
        {h.draftClub && <InfoRow label="Drafted by" value={h.draftClub} />}
        <InfoRow label="Junior preference" value={h.juniorPreference} />
      </Panel>

      {/* Honours */}
      {(hasCups || hasIntl || hasRep) && (
        <Panel title="Honours">
          {hasCups && (
            <InfoRow label="Championships" value={h.stanleyCups} />
          )}
          {hasIntl && (
            <>
              <InfoRow label="Intl appearances" value={h.intlApps} />
              <InfoRow label="Intl goals" value={h.intlGoals} />
              <InfoRow label="Intl assists" value={h.intlAssists} />
            </>
          )}
          {hasRep && (
            <>
              <InfoRow label="Home rep." value={h.homeReputation > 0 ? repTier(h.homeReputation) : undefined} />
              <InfoRow label="Current rep." value={h.currentReputation > 0 ? currentRepTier(h.currentReputation, d.overall) : undefined} />
              <InfoRow label="World rep." value={h.worldReputation > 0 ? repTier(h.worldReputation) : undefined} />
            </>
          )}
        </Panel>
      )}

      {/* International: every tournament he played this career, the live one first */}
      {(h.intlTournaments?.length ?? 0) > 0 && <IntlTournamentsPanel rows={h.intlTournaments ?? []} />}
    </div>
  )
}

const MEDAL_COLOR: Record<'gold' | 'silver' | 'bronze', string> = { gold: '#e0b341', silver: '#c0c6cf', bronze: '#c08a52' }

/** The profile's international section: tournament, nation, line, finish. */
function IntlTournamentsPanel({ rows }: { rows: NonNullable<PlayerProfileView['honours']['intlTournaments']> }): JSX.Element {
  return (
    <Panel title={t('intl.profile.title')}>
      <table className="data-table" style={{ width: '100%' }}>
        <thead>
          <tr>
            <th style={{ textAlign: 'left' }}>{t('intl.profile.event')}</th>
            <th style={{ textAlign: 'left' }}>{t('intl.profile.nation')}</th>
            <th>{col('GP')}</th><th>{col('G')}</th><th>{col('A')}</th><th>{col('PTS')}</th><th>{col('SV%')}</th>
            <th style={{ textAlign: 'left' }}>{t('intl.profile.finish')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td style={{ fontWeight: 700 }}>{r.label}</td>
              <td><NationLink nation={r.nation} /></td>
              <td style={{ textAlign: 'center' }}>{r.gp}</td>
              <td style={{ textAlign: 'center' }}>{r.sa !== undefined ? '—' : r.g}</td>
              <td style={{ textAlign: 'center' }}>{r.sa !== undefined ? '—' : r.a}</td>
              <td style={{ textAlign: 'center', fontWeight: 700 }}>{r.sa !== undefined ? '—' : r.g + r.a}</td>
              <td style={{ textAlign: 'center' }}>{r.sa ? ((r.sv ?? 0) / r.sa).toFixed(3).replace(/^0/, '') : '—'}</td>
              <td>
                {r.live ? <span className="chip chip-warn">{t('intl.profile.live')}</span>
                  : r.medal ? <span style={{ fontWeight: 800, color: MEDAL_COLOR[r.medal] }}>{t(`intl.medal.${r.medal}`)}</span>
                    : r.place ? <span className="muted">#{r.place}</span> : <span className="muted">—</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}

/** EHM-style reputation tier from a 0–200 reputation rating. A GM reads "World
 *  Class", not a raw number.
 *
 *  Thresholds are calibrated to the real-roster DB, where NHL reputations cluster
 *  high (102–200, median ~143). The elite labels are pushed up so "World Class"
 *  and above stay rare (roughly the top tenth), not half the league. */
function repTier(v: number): string {
  if (v <= 0) return 'Unknown'
  if (v < 90) return 'Obscure'
  if (v < 118) return 'Regional'
  if (v < 138) return 'National'
  if (v < 158) return 'Continental'
  if (v < 175) return 'World Class'
  if (v < 190) return 'Superstar'
  return 'Global Icon'
}

/** Plain-English read of how well a player is known (0–100 scouting knowledge),
 *  instead of a raw percentage. */
function knowledgeProse(k: number): string {
  if (k >= 95) return 'Know him inside out'
  if (k >= 82) return 'Very well scouted'
  if (k >= 68) return 'Well scouted'
  if (k >= 52) return 'A decent read — could use another look'
  if (k >= 38) return 'A rough read so far'
  if (k >= 22) return 'Only had a few looks'
  return 'Barely scouted yet'
}

/** Map an overall (40–99) onto the 0–200 reputation scale (40→70, 99→200). */
function overallToRep(ovr: number): number {
  return 70 + (Math.max(40, Math.min(99, ovr)) - 40) * (130 / 59)
}

/**
 * Current-reputation tier blended with ability, so an inflated DB reputation
 * can't make an average journeyman read as "World Class". Ability gets 40% of
 * the say; the headline reputation keeps 60%.
 */
function currentRepTier(rep: number, overall: number): string {
  return repTier(rep * 0.6 + overallToRep(overall) * 0.4)
}

/**
 * E2: the extension block. Either a deal already signed for future seasons, or
 * a plain statement of whether talks can be opened today — so an inbox scene
 * that offers an early extension always points at something the game will do.
 */
function ExtensionPanel(
  { pc, playerId }: { pc: NonNullable<PlayerProfileView['profileContract']>; playerId: string },
): JSX.Element {
  const nav = useNav()
  return (
    <Panel title="Extension">
      {pc.extension ? (
        <>
          <InfoRow label="Signed extension" value={`${fmtMoney(pc.extension.salary)} × ${pc.extension.years}y`} />
          <InfoRow label="Begins" value={seasonLabel(pc.extension.startYear)} />
          <p className="muted small" style={{ marginTop: 'var(--sp-2)' }}>
            His current deal runs out untouched. The extension money lands on the cap sheet the
            season it begins.
          </p>
        </>
      ) : (
        <>
          <p style={{ marginTop: 0, lineHeight: 1.6 }}>{pc.extensionStatus}</p>
          {pc.extensionDiscountNote && (
            <div className="notice notice-info" style={{ marginBottom: 'var(--sp-3)' }}>
              {pc.extensionDiscountNote}
            </div>
          )}
          {pc.canExtend && (
            <button className="btn btn-primary" onClick={() => nav.navigate('negotiation', { playerId })}>
              Open extension talks
            </button>
          )}
        </>
      )}
    </Panel>
  )
}

/** Every season left on the deal, what it pays, and what ending it would cost. */
function ContractBreakdown({ detail }: { detail: ContractDetailView }): JSX.Element {
  const showBonus = detail.years.some((y) => y.bonus > 0)
  const showMinor = detail.years.some((y) => y.minorSalary !== undefined)
  return (
    <Panel title="Year by year">
      <table className="data-table" style={{ width: '100%', fontSize: 12.5 }}>
        <thead>
          <tr>
            <th style={{ textAlign: 'left' }}>{col('Season')}</th>
            <th style={{ textAlign: 'right' }}>Base</th>
            {showBonus && <th style={{ textAlign: 'right' }}>Bonus</th>}
            <th style={{ textAlign: 'right' }}>Paid</th>
            <th style={{ textAlign: 'right' }}>{col('Cap hit')}</th>
            {showMinor && <th style={{ textAlign: 'right' }}>Minors</th>}
          </tr>
        </thead>
        <tbody>
          {detail.years.map((y) => (
            <tr key={y.season}>
              <td>{y.season}</td>
              <td style={{ textAlign: 'right' }}>{fmtMoney(y.salary)}</td>
              {showBonus && <td style={{ textAlign: 'right' }}>{y.bonus > 0 ? fmtMoney(y.bonus) : '–'}</td>}
              <td style={{ textAlign: 'right' }}>{fmtMoney(y.total)}</td>
              <td style={{ textAlign: 'right' }}>{fmtMoney(y.capHit)}</td>
              {showMinor && <td style={{ textAlign: 'right' }}>{y.minorSalary !== undefined ? fmtMoney(y.minorSalary) : '–'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ marginTop: 'var(--sp-2)' }}>
        <InfoRow label="Still to be paid" value={fmtMoney(detail.totalLeft)} />
        {detail.shape !== 'flat' && <InfoRow label="Structure" value={detail.shape === 'front' ? 'Front-loaded' : 'Back-loaded'} />}
        <InfoRow label="At expiry" value={detail.expiry} />
        <InfoRow label="Pay in the minors" value={detail.twoWayLine} />
        {detail.clause && <InfoRow label="Clause" value={detail.clause} />}
        {detail.noTradeClubs && detail.noTradeClubs.length > 0 && <InfoRow label="Clubs he can refuse" value={detail.noTradeClubs.join(', ')} />}
        {detail.entryLevel && detail.entryLevel.perfBonusMax > 0 && (
          <InfoRow
            label="Performance bonuses"
            value={`Up to ${fmtMoney(detail.entryLevel.perfBonusMax)} a season, a quarter each for ${detail.entryLevel.perfTests.join(', ')}`}
          />
        )}
        {detail.entryLevel && <InfoRow label="Slide" value={detail.entryLevel.slideLine} />}
        <InfoRow
          label="Buyout today"
          value={`${fmtMoney(detail.buyout.perYear)} a season for ${detail.buyout.years} seasons (${fmtMoney(detail.buyout.total)} in all)`}
        />
      </div>
      <p className="muted small" style={{ marginTop: 'var(--sp-2)' }}>{detail.buyout.note}</p>
    </Panel>
  )
}

function TabContract({ d }: { d: PlayerProfileView }): JSX.Element {
  const pc = d.profileContract
  const c = d.contract

  if (pc?.amateur && !pc.detail) {
    const r = pc.prospectRights
    return (
      <Panel title="Contract Details">
        <InfoRow label="Status" value={d.unsignedPick ? 'Unsigned draft pick' : 'Amateur, unsigned'} />
        <InfoRow label="Plays for" value={d.teamName ?? 'Unattached'} />
        <InfoRow label="Rights" value={d.rightsTeam ? d.rightsTeam.name : 'No club holds his rights'} />
        {r?.deadlineYear !== undefined && <InfoRow label="Rights run out" value={`${r.deadlineDate ?? rightsDeadlineDate(r.deadlineYear, r.where)}${r.finalYear ? ' (final year)' : ''}`} />}
        {r?.signable !== undefined && <InfoRow label="Can sign today" value={r.signable ? 'Yes' : r.reason ?? 'No'} />}
        <p className="muted small" style={{ marginTop: 'var(--sp-2)' }}>
          {r?.line ?? 'He signs an entry-level deal if and when he turns pro.'}
          {r?.agmLine ? ` ${r.agmLine}` : ''}
        </p>
      </Panel>
    )
  }

  if (!pc && !c) {
    return (
      <Panel>
        <span className="muted small">This player has no active contract.</span>
      </Panel>
    )
  }

  const salary = pc?.salary ?? c?.salary ?? 0
  const capHit = pc?.capHit ?? salary
  const yearsRem = pc?.yearsRemaining ?? c?.yearsRemaining ?? 0
  const expiryYear = pc?.expiryYear ?? c?.expiryYear ?? 0
  // Live league ceiling; the old literal is only a floor for pre-cap-growth saves.
  const cap = pc?.salaryCap ?? 83_500_000

  return (
    <div className="stack">
      <Panel title="Contract Details">
        {d.signedProspect && (
          <>
            <InfoRow label="Status" value={`Signed, entry-level deal with ${d.signedProspect.orgName}`} />
            <InfoRow label="Where he is" value={d.signedProspect.line} />
          </>
        )}
        <InfoRow label="Annual salary" value={fmtMoney(salary)} />
        <InfoRow label="Cap hit" value={fmtMoney(capHit)} />
        {pc?.buriedCapHit !== undefined && (
          <InfoRow label="Buried cap hit (minors)" value={fmtMoney(pc.buriedCapHit)} />
        )}
        <InfoRow label="Years remaining" value={yearsRem} />
        {pc?.detail
          ? <InfoRow label="Final season" value={pc.detail.years[pc.detail.years.length - 1]?.season} />
          : <InfoRow label="Final season" value={yearsRem > 0 ? lastSeasonLabel(expiryYear) : '–'} />}
        <InfoRow label="FA status" value={pc?.freeAgentStatus ?? (c ? 'Under contract' : null)} />
        {pc?.rightsStatus && pc.freeAgentStatus === null && (
          <InfoRow label="Rights status" value={pc.rightsStatus === 'UFA' ? 'UFA at expiry' : `${pc.rightsStatus} (rights held)`} />
        )}
        <InfoRow label="No-trade clause" value={(pc?.noTradeClause ?? c?.noTradeClause) ? 'Yes' : null} />
        <InfoRow label="Two-way contract" value={(pc?.twoWay ?? c?.twoWay) ? 'Yes' : null} />
      </Panel>

      {pc?.detail && <ContractBreakdown detail={pc.detail} />}

      {d.mind && (
        <Panel title={t('mind.title')}>
          <MindBody mind={d.mind} playerId={d.playerId} onAsked={(said) => { toast(said, 'info'); bumpRefresh() }} />
        </Panel>
      )}

      {pc && (pc.extension || pc.extensionStatus) && <ExtensionPanel pc={pc} playerId={d.playerId} />}

      <Panel title="Cap Usage">
        {/* The ceiling used to be hardcoded at $83.5M, so once the cap grew this
          * panel quoted a figure the league had not used for years — and the bar
          * was wrong with it. It now comes from the live league cap. */}
        <div className="meter" style={{ marginBottom: 8 }}>
          <div className="meter-fill" style={{ width: `${Math.max(0, Math.min(100, (capHit / cap) * 100))}%` }} />
        </div>
        <span className="muted small">
          {fmtMoney(capHit)} of {fmtMoney(cap)} cap · {((capHit / cap) * 100).toFixed(1)}%
        </span>
      </Panel>
    </div>
  )
}

/**
 * The career in prose (A1). It leads the History tab on purpose: this is the
 * same material the season table below carries, told as a story instead of a
 * grid, so every claim in it is auditable against the numbers a few inches
 * down. The Information tab is identity — birthplace, height, draft record —
 * and a narrative would have no receipts sitting next to it there.
 */
function CareerBiography({ paragraphs }: { paragraphs: string[] }): JSX.Element {
  return (
    <Panel title="Career">
      <div
        className="stack"
        style={{ gap: 12, borderLeft: '3px solid var(--accent, #f5b301)', paddingLeft: 'var(--sp-3)' }}
      >
        {paragraphs.map((para, i) => (
          <p
            key={i}
            style={{
              margin: 0,
              fontSize: 13.5,
              lineHeight: 1.8,
              color: 'var(--text)',
              // The opening paragraph carries the man's name; give it weight so
              // the eye lands there before the table.
              ...(i === 0 ? { fontSize: 14.5, lineHeight: 1.75 } : {}),
            }}
          >
            {para}
          </p>
        ))}
      </div>
    </Panel>
  )
}

type CareerSeasonRow = PlayerProfileView['seasons'][number]

/**
 * The career table. Newest season first by default (it's a history), but every
 * column sorts — "which was his best year" is the question this table exists to
 * answer, and reading down twenty rows to find it is not answering it.
 */
function careerStatCols(isGoalie: boolean) {
  return sortColumns<CareerSeasonRow>()([
    { key: 'year', label: 'Season', value: (s) => s.year },
    { key: 'team', label: 'Team', value: (s) => s.teamAbbr },
    ...(isGoalie
      ? ([
          { key: 'gp', label: 'GP', align: 'right', value: (s: CareerSeasonRow) => s.goalie?.gamesPlayed ?? null },
          { key: 'w', label: 'W', align: 'right', value: (s: CareerSeasonRow) => s.goalie?.wins ?? null },
          { key: 'l', label: 'L', align: 'right', value: (s: CareerSeasonRow) => s.goalie?.losses ?? null },
          { key: 'svpct', label: 'SV%', align: 'right', value: (s: CareerSeasonRow) => s.goalie?.savePct ?? null },
          { key: 'gaa', label: 'GAA', align: 'right', initialDir: 'asc', value: (s: CareerSeasonRow) => s.goalie?.goalsAgainstAverage ?? null },
          { key: 'so', label: 'SO', align: 'right', value: (s: CareerSeasonRow) => s.goalie?.shutouts ?? null },
          { key: 'gg', label: 'G', align: 'right', value: (s: CareerSeasonRow) => s.goalie?.goals ?? null },
          { key: 'blank2', label: '', align: 'right' },
          { key: 'avr', label: 'AVR', align: 'right', value: (s: CareerSeasonRow) => s.goalie?.avgRating ?? null },
        ] as const)
      : ([
          { key: 'gp', label: 'GP', align: 'right', value: (s: CareerSeasonRow) => s.skater?.gamesPlayed ?? null },
          { key: 'g', label: 'G', align: 'right', value: (s: CareerSeasonRow) => s.skater?.goals ?? null },
          { key: 'a', label: 'A', align: 'right', value: (s: CareerSeasonRow) => s.skater?.assists ?? null },
          { key: 'p', label: 'P', align: 'right', value: (s: CareerSeasonRow) => s.skater?.points ?? null },
          { key: 'pm', label: '±', align: 'right', value: (s: CareerSeasonRow) => s.skater?.plusMinus ?? null },
          { key: 'pim', label: 'PIM', align: 'right', value: (s: CareerSeasonRow) => s.skater?.penaltyMinutes ?? null },
          { key: 'toi', label: 'TOI/g', align: 'right', value: (s: CareerSeasonRow) => s.skater?.toiPerGame ?? null },
          { key: 'pp', label: 'PP', align: 'right', title: 'Power-play goals + assists', value: (s: CareerSeasonRow) => (s.skater ? (s.skater.ppGoals ?? 0) + (s.skater.ppAssists ?? 0) : null) },
          { key: 'sh', label: 'SH', align: 'right', title: 'Shorthanded goals + assists', value: (s: CareerSeasonRow) => (s.skater ? (s.skater.shGoals ?? 0) + (s.skater.shAssists ?? 0) : null) },
          { key: 'avr', label: 'AVR', align: 'right', value: (s: CareerSeasonRow) => s.skater?.avgRating ?? null },
        ] as const)),
  ])
}

type CareerRecord = NonNullable<PlayerProfileView['careerRecord']>
const pctText = (v: number | null): string => (v === null ? '—' : v.toFixed(3).replace(/^0/, ''))

/** The whole career on one table: every season with its league, the totals of this league only, his clubs and his playoffs. */
function CareerRecordPanels({ rec, d }: { rec: CareerRecord; d: PlayerProfileView }): JSX.Element {
  const goalie = d.position === 'G'
  const tt = rec.totals
  const po = rec.playoffTotals
  const Club = ({ id, name }: { id?: string | undefined; name: string }): JSX.Element => (id ? <TeamLink teamId={id} name={name} /> : <>{name || '—'}</>)
  const line = (x: { gamesPlayed: number; goals: number; assists: number; points: number; plusMinus: number; penaltyMinutes: number; wins: number; losses: number; shutouts: number; savePct: number | null }): JSX.Element => (goalie
    ? <><td className="num">{x.gamesPlayed}</td><td className="num">{x.wins}</td><td className="num">{x.losses}</td><td className="num">{pctText(x.savePct)}</td><td className="num">{x.shutouts}</td></>
    : <><td className="num">{x.gamesPlayed}</td><td className="num">{x.goals}</td><td className="num">{x.assists}</td><td className="num" style={{ fontWeight: 700 }}>{x.points}</td><td className="num">{x.plusMinus > 0 ? `+${x.plusMinus}` : x.plusMinus}</td><td className="num">{x.penaltyMinutes}</td></>)
  const heads = goalie ? ['GP', 'W', 'L', 'SV%', 'SO'] : ['GP', 'G', 'A', 'P', '±', 'PIM']
  const extra = goalie ? ['GAA', 'AVR'] : ['TOI/g', 'AVR']
  const th = (h: string): JSX.Element => <th key={h} className="num">{col(h)}</th>
  const hasHonours = rec.rows.some((r) => r.honours?.length)
  return (
    <>
      <Panel title={t('profile.career.seasons')}>
        <div className="table-wrap" data-testid="career-record">
          <table className="table">
            <thead><tr><th>{col('Season')}</th><th>{col('Club')}</th><th>{col('League')}</th>{heads.map(th)}{extra.map(th)}{hasHonours && <th>{t('profile.career.honours')}</th>}</tr></thead>
            <tbody>
              {rec.rows.map((r) => (
                <Fragment key={`${r.year}-${r.league}-${r.club ?? ''}`}>
                  <tr style={r.top ? undefined : { color: 'var(--muted)' }}>
                    <td style={{ whiteSpace: 'nowrap' }}>{seasonLabel(r.year)}</td>
                    <td>{r.split ? r.split.map((s, i) => <Fragment key={s.teamId}>{i > 0 ? ', ' : ''}<Club id={s.teamId} name={s.club} /></Fragment>) : <Club id={r.teamId} name={r.club ?? ''} />}</td>
                    <td className="small">{r.league}</td>
                    {line(r)}
                    <td className="num">{goalie ? (r.gaa === null ? '—' : r.gaa.toFixed(2)) : r.toiPerGame ? `${Math.floor(r.toiPerGame / 60)}:${String(r.toiPerGame % 60).padStart(2, '0')}` : '—'}</td>
                    <td className="num">{r.avgRating !== undefined ? r.avgRating.toFixed(2) : '—'}</td>
                    {hasHonours && <td className="small" style={{ color: 'var(--accent2, #e0b341)' }}>{r.honours?.join(', ')}</td>}
                  </tr>
                  {r.split?.map((s) => (
                    <tr key={s.teamId} className="small" style={{ color: 'var(--muted)' }}>
                      <td /><td style={{ paddingLeft: 18 }}>{s.club}</td><td />
                      <td className="num">{s.gamesPlayed}</td>
                      {goalie ? <><td className="num">{s.wins}</td><td /><td /><td className="num">{s.shutouts}</td></> : <><td className="num">{s.goals}</td><td className="num">{s.assists}</td><td className="num">{s.points}</td><td /><td /></>}
                      <td colSpan={hasHonours ? 3 : 2} />
                    </tr>
                  ))}
                </Fragment>
              ))}
              {tt && (
                <tr data-testid="career-totals" style={{ fontWeight: 700, borderTop: '2px solid var(--line)' }}>
                  <td>{t('profile.career.total', { league: rec.league })}</td><td /><td className="small">{t('profile.career.seasonCount', { count: tt.seasons })}</td>{line(tt)}<td /><td />{hasHonours && <td />}
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {rec.missing.length > 0 && <div className="muted small" style={{ marginTop: 8 }}>{t('profile.career.missing', { seasons: rec.missing.map(seasonLabel).join(', ') })}</div>}
      </Panel>
      {(rec.clubs.length > 1 || rec.playoffs.length > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 'var(--sp-3)', alignItems: 'start' }}>
          {rec.playoffs.length > 0 && po && (
            <Panel title={t('profile.career.playoffs')}>
              <table className="table" data-testid="career-playoffs">
                <thead><tr><th>{col('Year')}</th><th>{col('Club')}</th>{heads.map(th)}</tr></thead>
                <tbody>
                  {rec.playoffs.map((r) => <tr key={r.year}><td>{titleYear(r.year)}</td><td><Club id={r.teamId} name={r.club} /></td>{line(r)}</tr>)}
                  {po.springs > 1 && (
                    <tr style={{ fontWeight: 700, borderTop: '2px solid var(--line)' }}>
                      <td colSpan={2}>{t('profile.career.springs', { count: po.springs })}</td><td className="num">{po.gamesPlayed}</td>
                      {goalie ? <><td className="num">{po.wins}</td><td /><td /><td className="num">{po.shutouts}</td></> : <><td className="num">{po.goals}</td><td className="num">{po.assists}</td><td className="num">{po.points}</td><td /><td /></>}
                    </tr>
                  )}
                </tbody>
              </table>
              <div className="muted small" style={{ marginTop: 6 }}>{t('profile.career.playoffsNote')}</div>
            </Panel>
          )}
          {rec.clubs.length > 1 && (
            <Panel title={t('profile.career.clubs')}>
              <table className="table">
                <thead><tr><th>{col('Club')}</th><th>{col('Years')}</th><th className="num">{col('GP')}</th>{goalie ? <><th className="num">{col('W')}</th><th className="num">{col('SO')}</th></> : <><th className="num">{col('G')}</th><th className="num">{col('P')}</th></>}</tr></thead>
                <tbody>
                  {rec.clubs.map((c) => (
                    <tr key={c.club}><td><Club id={c.teamId} name={c.club} /></td><td className="small">{c.from}–{c.to + 1}</td><td className="num">{c.gamesPlayed}</td>
                      <td className="num">{goalie ? c.wins : c.goals}</td><td className="num">{goalie ? c.shutouts : c.points}</td></tr>
                  ))}
                </tbody>
              </table>
            </Panel>
          )}
        </div>
      )}
    </>
  )
}

/** His trophies and the marks he has passed, when he has any. */
function CareerHonours({ d }: { d: PlayerProfileView }): JSX.Element | null {
  const marks = d.careerAchievements ?? []
  if (!d.awards?.length && marks.length === 0) return null
  return (
    <Panel title={t('profile.career.honours')}>
      {d.awards && d.awards.length > 0 && <div className="row" style={{ justifyContent: 'flex-start' }}><TrophyBadges awards={d.awards} /></div>}
      {marks.length > 0 && (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', ...(d.awards?.length ? { marginTop: 'var(--sp-3)' } : {}) }}>
          {marks.map((m) => <span key={m} className="chip" style={{ fontSize: 11 }}>{m}</span>)}
        </div>
      )}
    </Panel>
  )
}

function TabHistory({ d }: { d: PlayerProfileView }): JSX.Element {
  if (d.careerRecord) {
    return (
      <div className="stack" style={{ gap: 'var(--sp-3)' }}>
        {d.biography && d.biography.length > 0 && <CareerBiography paragraphs={d.biography} />}
        <CareerHonours d={d} />
        <CareerRecordPanels rec={d.careerRecord} d={d} />
      </div>
    )
  }
  return <TabHistoryPlain d={d} />
}

/** A man with no season on record yet, or a view from before the joined table. */
function TabHistoryPlain({ d }: { d: PlayerProfileView }): JSX.Element {
  const isGoalie = d.position === 'G'
  const bio = d.biography
  const careerCols = useMemo(() => careerStatCols(isGoalie), [isGoalie])
  const careerSort = useTableSort(d.seasons, careerCols, { key: null })

  if (d.seasons.length === 0) {
    return (
      <div className="stack" style={{ gap: 'var(--sp-3)' }}>
        {bio && bio.length > 0 && <CareerBiography paragraphs={bio} />}
        <Panel>
          <span className="muted small">No season history recorded.</span>
        </Panel>
      </div>
    )
  }

  return (
    <div className="stack" style={{ gap: 'var(--sp-3)' }}>
      {bio && bio.length > 0 && <CareerBiography paragraphs={bio} />}
      <Panel title="Career Totals">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
          <CareerTotals seasons={d.seasons} isGoalie={isGoalie} {...(d.avgRating !== undefined ? { avgRating: d.avgRating } : {})} />
          {d.awards && d.awards.length > 0 && <TrophyBadges awards={d.awards} />}
        </div>
        {d.careerAchievements && d.careerAchievements.length > 0 && (
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 'var(--sp-3)', paddingTop: 'var(--sp-3)', borderTop: '1px solid var(--line)' }}>
            <span className="muted small" style={{ marginRight: 4 }}>Career highlights:</span>
            {d.careerAchievements.map((m) => (
              <span key={m} className="chip" style={{ fontSize: 10, color: 'var(--accent, #f5b301)', borderColor: 'var(--accent, #f5b301)', display: 'inline-flex', alignItems: 'center', gap: 4 }}><Icon size={14}><Icons.Award /></Icon> {m}</span>
            ))}
          </div>
        )}
      </Panel>
    <Panel title="Career Stats">
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <SortHeaders columns={careerCols} sortKey={careerSort.sortKey} dir={careerSort.dir} onSort={careerSort.sortBy} />
            </tr>
          </thead>
          <tbody>
            {careerSort.sorted.map((season) => (
              <tr key={season.year} style={season.year === d.seasons[0]?.year ? { fontWeight: 600 } : undefined}>
                <td>{seasonLabel(season.year)}</td>
                <td className="muted"><TeamLink teamId={season.teamId} name={season.teamAbbr} />{season.league === 'ahl' ? <span style={ahlTagStyle}>Farm</span> : null}</td>
                {season.goalie
                  ? <GoalieHistoryRow g={season.goalie} />
                  : season.skater
                    ? <SkaterHistoryRow s={season.skater} />
                    : <td colSpan={9} className="muted">—</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
    </div>
  )
}

/* ── Risk band colour ── */
function riskColor(band: RiskBand): string {
  if (band === 'High') return 'var(--danger)'
  if (band === 'Medium') return 'var(--accent2)'
  return 'var(--success)'
}

/* ── Individual scout read row ── */
function ScoutReadRow({ read }: { read: ScoutRead }): JSX.Element {
  const tierColor =
    read.tier === 'Star' ? 'var(--accent)' :
    read.tier === 'Key' ? 'var(--cyan)' :
    read.tier === 'Core' ? 'var(--success)' :
    read.tier === 'Prospect' ? 'var(--violet-h)' :
    'var(--muted)'

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: '28px 1fr auto',
      alignItems: 'flex-start',
      gap: 10,
      padding: '8px 0',
      borderTop: '1px solid var(--line)',
    }}>
      {/* Face (resolves via the mod bridge; silhouette/initials fallback) */}
      <PlayerFace faceId={read.faceId} name={read.scoutName} size={28} />

      {/* Name + take + what he saw in a recent viewing */}
      <div className="stack" style={{ gap: 2 }}>
        <span style={{ fontSize: 12, fontWeight: 600 }}>{read.scoutName}</span>
        <span style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>{read.take}</span>
        {read.reason && (
          <span data-testid="scout-eye-reason" title={t('scoutEye.why')} style={{ fontSize: 11.5, color: 'var(--text)', lineHeight: 1.5 }}>“{read.reason}”</span>
        )}
        {read.watched && (
          <span style={{ fontSize: 11, color: 'var(--accent2, #e0b341)', fontStyle: 'italic', lineHeight: 1.5 }}>“{read.watched}”</span>
        )}
      </div>

      {/* Tier chip */}
      <span style={{
        fontSize: 10, fontWeight: 700, color: tierColor,
        border: `1px solid ${tierColor}`,
        borderRadius: 'var(--radius-sm)',
        padding: '2px 8px',
        whiteSpace: 'nowrap',
        alignSelf: 'center',
      }}>
        {read.tierLabel}
      </span>
    </div>
  )
}

/* ── Full scout panel block ── */
function ScoutPanelBlock({ panel }: { panel: ScoutPanel }): JSX.Element {
  const consensusTierColor =
    panel.consensusTier === 'Star' ? 'var(--accent)' :
    panel.consensusTier === 'Key' ? 'var(--cyan)' :
    panel.consensusTier === 'Core' ? 'var(--success)' :
    panel.consensusTier === 'Prospect' ? 'var(--violet-h)' :
    'var(--muted)'

  return (
    <div className="stack" style={{ gap: 'var(--sp-4)' }}>
      {/* ── Scout reads list ── */}
      <Panel title="Scout Opinions">
        <div>
          {panel.reads.map((r) => (
            <ScoutReadRow key={r.scoutId} read={r} />
          ))}
        </div>
      </Panel>

      {/* ── Consensus + dissent + comp + risk ── */}
      <div className="grid grid-2" style={{ alignItems: 'start' }}>
        <Panel title="Consensus">
          <div className="stack" style={{ gap: 'var(--sp-2)' }}>
            {/* Consensus tier */}
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>Scouts project:</span>
              <span style={{
                fontSize: 12, fontWeight: 700, color: consensusTierColor,
                border: `1px solid ${consensusTierColor}`,
                borderRadius: 'var(--radius-sm)',
                padding: '2px 10px',
              }}>
                {panel.consensusTierLabel}
              </span>
            </div>
            {/* Dissent note */}
            {panel.dissentNote && (
              <p style={{ margin: 0, fontSize: 12, color: 'var(--accent2)', lineHeight: 1.5 }}>
                {panel.dissentNote}
              </p>
            )}
            {!panel.dissentNote && (
              <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)', fontStyle: 'italic' }}>
                Scouts are in full agreement.
              </p>
            )}
            {/* Player comparable lives in the "Shades of …" line above (real-DB
                comp). We intentionally don't also show the archetype "Plays like"
                comp here — one comparable, not two competing ones. */}
          </div>
        </Panel>

        <Panel title="Risk Profile">
          <div className="stack" style={{ gap: 'var(--sp-2)' }}>
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              <span style={{
                display: 'inline-block',
                width: 10, height: 10, borderRadius: '50%',
                background: riskColor(panel.risk.band),
                flexShrink: 0,
              }} />
              <span style={{ fontSize: 13, fontWeight: 700, color: riskColor(panel.risk.band) }}>
                {panel.risk.band} Risk
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
              {panel.risk.upsideNote}
            </p>
          </div>
        </Panel>
      </div>
    </div>
  )
}

/** What each of our scouts saw of a draft kid, and what he hasn't seen yet. No verdicts: those are the GM's. */
function ScoutCluesPanel({ clues, name }: { clues: NonNullable<PlayerProfileView['scoutClues']>; name: string }): JSX.Element {
  const nav = useNav()
  return (
    <Panel title="What our scouts saw">
      <div className="sc-clues" data-testid="scout-clues" aria-label={`What our scouts saw of ${name}`}>
        {clues.map((c) => (
          <div key={c.scoutId} className="sc-clue" data-testid="scout-clue">
            <PlayerFace faceId={c.faceId} name={c.scoutName} size={32} />
            <div className="sc-clue-main">
              <div className="sc-clue-head">
                <a className="link" style={{ cursor: 'pointer', fontWeight: 700 }} onClick={() => nav.navigate('scoutProfile', { scoutId: c.scoutId })}>{c.scoutName}</a>
                <span className="muted small">{c.looks === 0 ? 'video only' : c.looks === 1 ? '1 live look' : `${c.looks} live looks`}</span>
              </div>
              {c.nights.map((n) => <div key={n} className="sc-clue-night">{n}</div>)}
              {c.saw.map((s) => <p key={s} className="sc-clue-saw">{s}</p>)}
              <p className="sc-clue-gap">{c.unseen}</p>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  )
}

/** The GM's own nights at this kid's games. */
function GmNightsPanel({ g, name }: { g: NonNullable<PlayerProfileView['gmVisit']>; name: string }): JSX.Element | null {
  if (g.nights.length === 0 && !(g.booked && g.next)) return null
  return (
    <Panel title="Nights you were there">
      <div data-testid="gm-nights" aria-label={`Your nights at ${name}'s games`}>
        {g.booked && g.next && <p className="sc-clue-gap" style={{ margin: 0 }}>Booked: {fmtDate(g.next.dateISO)}, {g.next.line}. A scout is coming with you.</p>}
        {g.nights.map((n) => <div key={n} className="sc-clue-night">{n}</div>)}
      </div>
    </Panel>
  )
}

/** The GM's name is beside this kid: what the scouts said the day he put it there. */
function MyGuyPanel({ g }: { g: NonNullable<PlayerProfileView['myGuy']> }): JSX.Element | null {
  if (!g.takes?.length) return null
  return (
    <Panel title={`Your man in ${g.year}`}>
      <div data-testid="my-guy-takes">
        {g.line && <p style={{ margin: '0 0 8px', fontSize: 13 }}>{g.line}</p>}
        {g.takes.map((x) => (
          <p key={x.name} className="sc-clue-saw"><strong>{x.name}:</strong> {x.text}</p>
        ))}
      </div>
    </Panel>
  )
}

function TabScout({ d, client }: { d: PlayerProfileView; client: ReturnType<typeof useClient> }): JSX.Element {
  const sr = d.scoutReport
  const isGoalie = d.position === 'G'
  const [reqBusy, setReqBusy] = useState(false)

  async function requestCoachReports(): Promise<void> {
    if (reqBusy) return
    setReqBusy(true)
    try {
      const res = await client.requestCoachReport(d.playerId)
      if (res.type === 'error') toast(res.message, 'error')
      else { toast('Coaching staff reports filed to your inbox.', 'success'); bumpRefresh() }
    } finally {
      setReqBusy(false)
    }
  }

  // A draft kid our scouts have been to: they say what they saw, the GM draws the line under it.
  const clues = d.scoutClues && d.scoutClues.length > 0 ? d.scoutClues : null

  // Tier chip colour
  const tierColor =
    sr.tier === 'Star' ? 'var(--accent)' :
    sr.tier === 'Key' ? 'var(--cyan)' :
    sr.tier === 'Core' ? 'var(--success)' :
    sr.tier === 'Prospect' ? 'var(--violet-h)' :
    'var(--muted)'

  // PROJECTION tile: for a draft prospect, this is the MATURITY projection — the
  // ceiling role our scouts believe he tops out at (e.g. "Top-pair D") — not the
  // roster-value tier his current ability slots into. For an established player
  // there's no separate ceiling to show, so we keep the value tier.
  const isDraftProspect = !!d.analystProjection || sr.tier === 'Prospect'
  const projectionLabel = isDraftProspect && d.scoutsCeilingRole ? d.scoutsCeilingRole : sr.tierLabel
  const projectionColor = isDraftProspect ? 'var(--violet-h)' : tierColor
  const projectionBlurb = isDraftProspect && d.scoutsCeilingRole
    ? 'Our scouts’ projected ceiling — the role he tops out in if he develops as expected.'
    : sr.tierBlurb

  return (
    <div className="stack">
      {/* Scout-this-player + shortlist actions */}
      <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
        <ShortlistButton playerId={d.playerId} name={d.name} client={client} />
        <ScoutPlayerButton playerId={d.playerId} client={client} />
      </div>
      {/* The FM-style "Overall Report" (recommendation + Pros/Cons) lives on the
          Profile tab's Coach Summary — the Scout tab leads straight into the
          richer Scouting Report below, so the two no longer duplicate each other. */}

      {/* Coach reports request — projection itself lives in the verdict tiles
          (our scouts) and the Draft Projection panel (analysts vs your scouts).
          We deliberately don't show depth-chart slotting on other clubs. */}
      {d.rosterProjection && (
        <div className="row" style={{ alignItems: 'center', gap: 'var(--sp-3)' }}>
          <button type="button" className="btn btn-sm" disabled={reqBusy} onClick={requestCoachReports}>
            {reqBusy ? 'Requesting…' : 'Request coach reports'}
          </button>
          <span className="muted small">Your coaching staff file their reports to your inbox.</span>
        </div>
      )}

      {d.myGuy && <MyGuyPanel g={d.myGuy} />}
      {d.gmVisit && <GmNightsPanel g={d.gmVisit} name={d.name} />}
      {clues && <ScoutCluesPanel clues={clues} name={d.name} />}

      {/* ── Scouting Report ── */}
      <Panel title="Scouting Report">
        <div className="stack" style={{ gap: 'var(--sp-4)' }}>
          {/* Trait badges — the loud calling cards */}
          {sr.traits.length > 0 && (
            <div style={{ paddingBottom: 'var(--sp-1)', borderBottom: '1px solid var(--line)' }}>
              <TraitBadges traits={sr.traits} />
            </div>
          )}
          {/* Hero: prospect grade badge (hover for what was weighed) + elevator pitch.
              The badge only shows for prospects — the engine omits the grade for
              established players, so veterans don't get a misleading "PROSPECT GRADE". */}
          <div className="row" style={{ gap: 'var(--sp-4)', alignItems: 'center' }}>
            {d.prospectGrade && (
              <ProspectGradeBadge
                grade={d.prospectGrade.grade}
                pros={d.prospectGrade.pros}
                cons={d.prospectGrade.cons}
              />
            )}
            <div style={{ flex: 1 }}>
              {!clues && <div style={{ fontSize: 15, fontStyle: 'italic', lineHeight: 1.5, color: 'var(--text)' }}>
                “{sr.elevatorPitch}”
              </div>}
              <div className="muted small" style={{ marginTop: 6 }}>{sr.seasonProjection.line}</div>
              {(d.prospectGrade?.pros.length || d.prospectGrade?.cons.length) ? (
                <div className="muted" style={{ fontSize: 10.5, marginTop: 4, fontStyle: 'italic' }}>Hover the grade for what the scouts weighed</div>
              ) : null}
            </div>
          </div>

          {/* Verdict tiles: current / potential / projection */}
          <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
            <VerdictTile label="CURRENT">
              {d.scouted && !d.scouted.exact ? (
                <StarRating stars={overallToStars(d.scouted.overallLo)} hi={overallToStars(d.scouted.overallHi)} size={18} />
              ) : (
                <StarRating stars={overallToStars(d.overall)} size={18} />
              )}
            </VerdictTile>
            <VerdictTile label="POTENTIAL">
              {d.potentialConfidence && d.potentialBand.hi > d.potentialBand.lo ? (
                <span title={`${ceilingWord(d.potentialConfidence)}. ${t('ceiling.read.tip')}`}>
                  <PotentialStars count={d.potentialBand.lo} hi={d.potentialBand.hi} size={18} />
                </span>
              ) : (
                <PotentialStars count={d.potentialStars} size={18} />
              )}
            </VerdictTile>
            {!clues && <VerdictTile label="PROJECTION" accent={projectionColor}>
              <span style={{ fontWeight: 700, fontSize: 13, color: projectionColor }}>
                {projectionLabel}
              </span>
            </VerdictTile>}
          </div>

          {/* What the projection means, in hockey terms */}
          {!clues && <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>{projectionBlurb}</div>}

          {/* Report card — EP-style graded strip */}
          <div>
            <div className="stat-label" style={{ marginBottom: 7 }}>Scouting Grades</div>
            <ReportCardStrip card={sr.reportCard} isGoalie={isGoalie} />
          </div>

          {/* "Shades of …" comparison — clickable comparables */}
          {d.scoutComp && (
            <div style={{
              padding: '9px 12px', borderRadius: 'var(--radius-sm)',
              background: 'rgba(255,255,255,0.03)', border: '1px solid var(--line)',
              fontSize: 12.5, lineHeight: 1.5,
            }}>
              <span style={{ fontWeight: 700, color: 'var(--accent2, #e0b341)' }}>Shades of · </span>
              {d.scoutComp.names.map((nm, i) => (
                <span key={d.scoutComp!.ids[i] ?? nm}>
                  {i > 0 && <span style={{ color: 'var(--muted)' }}> and </span>}
                  <PlayerLink playerId={d.scoutComp!.ids[i] ?? ''} name={nm} />
                </span>
              ))}
              {d.scoutComp.differentiator && (
                <span style={{ color: 'var(--text)' }}> — {d.scoutComp.differentiator}.</span>
              )}
            </div>
          )}

          {sr.knowledge < 68 && (
            <div className="muted" style={{ fontSize: 11, fontStyle: 'italic' }}>
              {knowledgeProse(sr.knowledge)} — these grades are estimates until your scouts log more viewings.
            </div>
          )}
        </div>
      </Panel>

      {/* ── Scouting Report prose — the living, evolving write-up ── */}
      {!clues && <Panel title="Scout's Write-Up">
        {d.scoutSummary ? (
          <>
            <div className="muted small" style={{ marginBottom: 8 }}>
              {d.scoutSummary.confidence === 'high' ? 'Our scouts have a confident, well-formed read.'
                : d.scoutSummary.confidence === 'medium' ? 'A developing read — sharpening with more viewings.'
                : 'An early read — light on viewings so far.'}
            </div>
            <div className="stack" style={{ gap: 10 }}>
              {d.scoutSummary.paragraphs.map((para, i) => (
                <p key={i} style={{ margin: 0, fontSize: 13, lineHeight: 1.75, color: 'var(--text)' }}>{para}</p>
              ))}
            </div>
          </>
        ) : (
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.75, color: 'var(--text)' }}>
            {sr.generalImpressions}
          </p>
        )}
      </Panel>}

      {/* ── Formal pre-draft edition (season end, eligible prospects) ── */}
      {d.preDraftSummary && (
        <Panel title="Pre-Draft Report">
          <div className="stack" style={{ gap: 10, borderLeft: '3px solid var(--accent2, #e0b341)', paddingLeft: 'var(--sp-3)' }}>
            {d.preDraftSummary.paragraphs.map((para, i) => (
              <p key={i} style={{ margin: 0, fontSize: 13, lineHeight: 1.75, color: 'var(--text)' }}>{para}</p>
            ))}
          </div>
        </Panel>
      )}

      {/* ── Draft Projection (analyst consensus + your scouts) ── */}
      {d.analystProjection && (
        <Panel title="Draft Projection">
          <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
            <div style={{ width: 4, borderRadius: 2, background: 'var(--accent2, #e0b341)', flex: '0 0 auto' }} />
            <div style={{ flex: 1 }}>
              <div className="row" style={{ justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.5, color: 'var(--accent2, #e0b341)' }}>
                  DRAFT ANALYSTS
                </div>
                {d.analystDraftLabel && (
                  <span className="chip chip-accent" style={{ fontSize: 11, fontWeight: 700 }}>{d.analystDraftLabel}</span>
                )}
              </div>
              {d.analystPotentialStars !== undefined && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                  <span className="muted" style={{ fontSize: 11 }}>Their ceiling:</span>
                  <PotentialStars count={d.analystPotentialStars} size={13} />
                </div>
              )}
              <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.6, color: 'var(--text)' }}>
                {d.analystProjection}
              </p>
            </div>
          </div>
          {d.scoutDraftRead && !clues && (
            <div style={{ display: 'flex', gap: 'var(--sp-3)', marginTop: 12 }}>
              <div style={{
                width: 4, borderRadius: 2, flex: '0 0 auto',
                background: d.scoutDraftRead.verdict === 'higher' ? 'var(--success, #4caf72)'
                  : d.scoutDraftRead.verdict === 'lower' ? 'var(--danger, #d8584f)' : 'var(--muted)',
              }} />
              <div>
                <div style={{
                  fontSize: 11, fontWeight: 700, letterSpacing: 0.5, marginBottom: 4,
                  color: d.scoutDraftRead.verdict === 'higher' ? 'var(--success, #4caf72)'
                    : d.scoutDraftRead.verdict === 'lower' ? 'var(--danger, #d8584f)' : 'var(--muted)',
                }}>
                  YOUR SCOUTS{d.scoutDraftRead.verdict === 'higher' ? ' ▲' : d.scoutDraftRead.verdict === 'lower' ? ' ▼' : ''}
                </div>
                {d.scoutsCeilingRole && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                    <span className="muted" style={{ fontSize: 11 }}>Our ceiling:</span>
                    <StarRating stars={d.potentialStars} size={13} />
                    <span className="muted small">{d.scoutsCeilingRole}</span>
                  </div>
                )}
                <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.6, color: 'var(--text)' }}>
                  {d.scoutDraftRead.blurb}
                </p>
              </div>
            </div>
          )}
        </Panel>
      )}

      {/* ── Attribute profile ── */}
      <Panel title="Attribute Profile">
        <div className="stack" style={{ gap: 6 }}>
          {RADAR_AXES.map((key) => (
            <AttrBar
              key={key}
              label={AXIS_LABELS[key] ?? key}
              helpKey={key}
              value={d.radar[key]}
            />
          ))}
        </div>
      </Panel>

      {/* ── Multi-scout panel — only when scouts have actually watched him ── */}
      {d.scoutPanel && !clues && <ScoutPanelBlock panel={d.scoutPanel} />}
    </div>
  )
}

/* ─────────────────────────── Opinion tab ─────────────────────────── */

function opinionNote(prev: { overall: number; potentialStars: number; knowledge: number }, cur: { overall: number; potentialStars: number; knowledge: number }): string | null {
  if (cur.potentialStars > prev.potentialStars) return 'Raised his ceiling'
  if (cur.potentialStars < prev.potentialStars) return 'Lowered his ceiling'
  if (cur.overall - prev.overall >= 3) return 'Trending up'
  if (cur.overall - prev.overall <= -3) return 'Trending down'
  if (cur.knowledge - prev.knowledge >= 12) return 'Getting a clearer read'
  return null
}

function TabOpinion({ d }: { d: PlayerProfileView }): JSX.Element {
  const timeline = d.opinionTimeline ?? []
  if (timeline.length === 0) {
    return (
      <Panel title="Progress Over Time">
        <span className="muted small">
          No progress history yet — it builds through the season as {d.name} plays, develops, and is scouted. Check back after a few weeks.
        </span>
      </Panel>
    )
  }

  // Sparkline of rated overall across the series.
  const W = 520, H = 90, PAD = 8
  const ovr = timeline.map((s) => s.overall)
  const lo = Math.min(...ovr) - 2, hi = Math.max(...ovr) + 2
  const span = Math.max(1, hi - lo)
  const x = (i: number) => PAD + (timeline.length === 1 ? W / 2 : (i / (timeline.length - 1)) * (W - 2 * PAD))
  const y = (v: number) => PAD + (1 - (v - lo) / span) * (H - 2 * PAD)
  const path = timeline.map((s, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(s.overall).toFixed(1)}`).join(' ')

  const rows = [...timeline].reverse()

  return (
    <div className="stack">
      <Panel title="Rating Trend">
        <div className="muted small" style={{ marginBottom: 6 }}>Rated overall as the season has unfolded.</div>
        <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
          <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} />
          {timeline.map((s, i) => (
            <circle key={i} cx={x(i)} cy={y(s.overall)} r={2.5} fill="var(--violet-h)" />
          ))}
        </svg>
      </Panel>

      <Panel title="Progress Log">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>When</th>
                <th>Current</th>
                <th>Ceiling</th>
                <th>Read</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s, i) => {
                const prev = rows[i + 1]
                const note = prev ? opinionNote(prev, s) : 'First read'
                return (
                  <tr key={`${s.year}-${s.day}`}>
                    <td className="muted small">{seasonLabel(s.year)} · GD{s.day}</td>
                    <td><StarRating stars={s.currentStars} size={13} /></td>
                    <td><StarRating stars={s.potentialStars} size={13} /></td>
                    <td className="muted small">{knowledgeProse(s.knowledge)}</td>
                    <td className="small" style={{
                      color: note === 'Trending up' || note === 'Raised his ceiling' ? 'var(--success)'
                        : note === 'Trending down' || note === 'Lowered his ceiling' ? 'var(--danger)'
                        : 'var(--muted)',
                    }}>{note ?? '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  )
}

/* ═══════════════════════════ MAIN SCREEN ═══════════════════════════ */

const birthday = (iso: string): string => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export function PlayerProfileScreen(props: { playerId: string }): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const [activeTab, setActiveTab] = useState<TabId>('profile')

  const { data, loading, error, refetch } = useScreenData<PlayerProfileView>(
    () => client.getPlayer(props.playerId),
    (r) => (r.type === 'player' ? r.player : null)
  )

  // When playerId prop changes (prev/next navigation), refetch player data.
  // Skip the initial mount since useScreenData already fires on mount.
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    refetch()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.playerId])

  // Fetch squad for compare dropdown (best-effort; silently absent = empty list).
  const { data: squadData } = useScreenData<SquadView>(
    () => client.getSquad(),
    (r) => (r.type === 'squad' ? r.squad : null)
  )

  const squadRows = (squadData?.rows ?? []).map((r) => ({
    playerId: r.playerId,
    name: r.name,
    position: r.position,
  }))

  // Fetch the team roster for prev/next navigation.
  // We use manual state + effect so we can key the fetch off data?.teamId.
  const [rosterIds, setRosterIds] = useState<string[]>([])
  const teamIdRef = useRef<string | null>(null)
  useEffect(() => {
    if (!data?.teamId) {
      setRosterIds([])
      return
    }
    if (teamIdRef.current === data.teamId) return
    teamIdRef.current = data.teamId
    void (async () => {
      const res = await client.getTeamSquad(data.teamId!)
      if (res.type === 'squad') {
        setRosterIds(res.squad.rows.map((r) => r.playerId))
      }
    })()
  }, [client, data?.teamId])

  // Compute prev/next player in the roster.
  const currentIdx = rosterIds.indexOf(props.playerId)
  const hasPrevNext = rosterIds.length > 1 && currentIdx >= 0
  const prevId = hasPrevNext ? rosterIds[(currentIdx - 1 + rosterIds.length) % rosterIds.length]! : null
  const nextId = hasPrevNext ? rosterIds[(currentIdx + 1) % rosterIds.length]! : null

  if (error) {
    return (
      <section className="stack">
        <ScreenHeader title={t('screen.player')}>
          <button className="btn btn-ghost" onClick={() => nav.navigate('squad')}>← Squad</button>
        </ScreenHeader>
        <Notice kind="warn">{error}</Notice>
      </section>
    )
  }

  if (!data) {
    return (
      <section className="stack">
        <ScreenHeader title={t('screen.player')}>
          <button className="btn btn-ghost" onClick={() => nav.navigate('squad')}>← Squad</button>
        </ScreenHeader>
        <Notice kind="info">{loading ? 'Loading…' : 'Player not found.'}</Notice>
      </section>
    )
  }

  const d = data

  return (
    <ThemeScope colors={d.teamColors}>
    <section className="stack">
      {/* ── Page header ── */}
      <ScreenHeader title={d.name}>
        <div className="pp-hbar">
          {/* Badge slot: letters and club-status badges sit here, left of the controls. */}
          <span className="pp-hbadges">
            {d.captaincy && (
              <span className="chip chip-violet" title={d.captaincy === 'C' ? 'Team captain' : 'Alternate captain'} style={{ fontWeight: 800 }}>
                {d.captaincy}
              </span>
            )}
          </span>

          {d.retiree && <span className="chip" title={`Last season ${d.retiree.lastSeason}`}>Retired</span>}

          {/* Watching: the free, uncapped stash. The list is the GM's own. */}
          {!d.retiree && <button
            type="button"
            className={`btn btn-sm pp-hctl pp-watch${(d.onWatching ?? d.watched) ? ' is-on' : ''}`}
            aria-pressed={d.onWatching ?? d.watched}
            title={(d.onWatching ?? d.watched)
              ? 'On your Watching list. Click to stop watching'
              : 'Add to your Watching list: no limit, costs no scout time. The list tells you what changed since you looked'}
            onClick={() => {
              void client.toggleWatching(d.playerId).then((r) => {
                if (r.type === 'error') toast(r.message, 'error')
                else { bumpRefresh(); refetch() }
              })
            }}
          ><Icon size={14}><Icons.Watch /></Icon>{(d.onWatching ?? d.watched) ? 'Watching' : 'Watch'}</button>}
          {/* C1: a pin is an order to the scouts (capped), a separate step from watching. */}
          {!d.retiree && !d.isOwn && <button
            type="button"
            className={`btn btn-sm pp-hctl pp-pin${d.watched ? ' is-on' : ''}`}
            aria-pressed={d.watched}
            title={d.watched
              ? 'Pinned: your scouts put him first. Click to unpin'
              : 'Pin him: your scouts put him first, whatever their brief (limited slots)'}
            onClick={() => {
              void client.toggleWatchPlayer(d.playerId).then((r) => {
                if (r.type === 'error') toast(r.message, 'error')
                else { bumpRefresh(); refetch() }
              })
            }}
          >{d.watched ? 'Pinned' : 'Pin'}</button>}
          {/* My guy: the GM's own name beside a draft kid, two a class. */}
          {d.myGuy && d.myGuy.state !== 'filed' && <button
            type="button"
            data-testid="my-guy"
            className={`btn btn-sm pp-hctl pp-myguy${d.myGuy.state === 'backed' ? ' is-on' : ''}`}
            aria-pressed={d.myGuy.state === 'backed'}
            disabled={d.myGuy.state === 'full'}
            title={d.myGuy.state === 'backed'
              ? 'You backed him. It stays on file whoever drafts him. Click to take your name off'
              : d.myGuy.state === 'full'
                ? `You have backed two kids in this class: ${(d.myGuy.others ?? []).map((o) => o.name).join(' and ')}`
                : `Put your own name beside him for the ${d.myGuy.year} draft (${d.myGuy.left} left). Your scouts tell you where they stand`}
            onClick={() => {
              const on = d.myGuy!.state !== 'backed'
              void client.backProspect(d.playerId, on).then((r) => {
                if (r.type === 'error') toast(r.message, 'error')
                else { bumpRefresh(); refetch(); if (on) setActiveTab('scout') }
              })
            }}
          >{d.myGuy.state === 'backed' ? 'Your man' : 'Back him'}</button>}
          {/* The GM in the stands: his next game, with a scout along. Optional, a few nights a season. */}
          {d.gmVisit?.next && <button
            type="button"
            data-testid="gm-visit"
            className={`btn btn-sm pp-hctl pp-myguy${d.gmVisit.booked ? ' is-on' : ''}`}
            aria-pressed={!!d.gmVisit.booked}
            disabled={!d.gmVisit.booked && d.gmVisit.left === 0}
            title={d.gmVisit.booked
              ? `You're going: ${fmtDate(d.gmVisit.next.dateISO)}, ${d.gmVisit.next.line}. Click to call it off`
              : d.gmVisit.left === 0
                ? 'No nights left to get away this season'
                : `Go to his next game: ${fmtDate(d.gmVisit.next.dateISO)}, ${d.gmVisit.next.line}. A scout comes along and files on him (${d.gmVisit.left} nights left this season)`}
            onClick={() => {
              const on = !d.gmVisit!.booked
              void client.goSeeProspect(d.playerId, on).then((r) => {
                if (r.type === 'error') toast(r.message, 'error')
                else { bumpRefresh(); refetch(); if (on) setActiveTab('scout') }
              })
            }}
          >{d.gmVisit.booked ? 'Going to see him' : 'Go see him'}</button>}

          {d.isOwn && !d.unsignedPick && (
            <PlayerActionsDropdown
              className="btn btn-sm pp-hctl pp-pill"
              subject={d} onProfile initialSub="squad" onChanged={refetch}
              title="Set his squad role"
            >
              <span className="pp-pill-k">Role</span>
              <span className="pp-pill-v">{d.squadStatusLabel ?? 'Unassigned'}</span>
              <Icon size={14}><Icons.ChevronDown /></Icon>
            </PlayerActionsDropdown>
          )}
          {d.isOwn && !d.unsignedPick && (
            <PlayerActionsDropdown
              className="btn btn-sm pp-hctl pp-pill"
              subject={d} onProfile initialSub="trade" onChanged={refetch}
              title="Set his trade status"
            >
              <span className="pp-pill-k">Trade</span>
              <span className="pp-pill-v">{tradeStatusLabel(d.tradeStatus) ?? 'Default'}</span>
              <Icon size={14}><Icons.ChevronDown /></Icon>
            </PlayerActionsDropdown>
          )}

          <PlayerActionsDropdown
            className="btn btn-sm btn-primary pp-hctl pp-actions"
            subject={d} onProfile onChanged={refetch}
            onViewContract={() => setActiveTab('contract')}
            onCompare={() => {
              setActiveTab('profile')
              window.setTimeout(() => {
                const el = document.getElementById('pp-compare-select')
                el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
                el?.focus()
              }, 60)
            }}
            title="Everything you can do with this player"
          >
            Actions <Icon size={14}><Icons.ChevronDown /></Icon>
          </PlayerActionsDropdown>

          <div className="pp-hnav" role="group" aria-label="Player navigation">
            {hasPrevNext && (
              <button type="button" className="btn btn-ghost btn-sm pp-hctl pp-hnav-icon"
                onClick={() => nav.navigate('player', { playerId: prevId! })}
                title="Previous player on the roster" aria-label="Previous player">
                <Icon size={14}><Icons.ChevronLeft /></Icon>
              </button>
            )}
            {hasPrevNext && (
              <button type="button" className="btn btn-ghost btn-sm pp-hctl pp-hnav-icon"
                onClick={() => nav.navigate('player', { playerId: nextId! })}
                title="Next player on the roster" aria-label="Next player">
                <Icon size={14}><Icons.ChevronRight /></Icon>
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm pp-hctl"
              onClick={() => nav.navigate('squad', d.teamId ? { teamId: d.teamId } : undefined)}
              title={d.teamName ? `Back to the ${d.teamName} roster` : 'Back to your roster'}>
              <Icon size={14}><Icons.ChevronLeft /></Icon>Roster
            </button>
          </div>
        </div>
      </ScreenHeader>

      {/* #186: no-trade-clause waive negotiation (own NTC players) */}
      <WjPanel d={d} client={client} onChanged={refetch} />
      <NtcWaivePanel d={d} client={client} onChanged={refetch} />

      {/* ── Tabs ── */}
      <div className="tabs">
        {TABS.filter((tab) => !d.retiree || (tab.id !== 'contract' && tab.id !== 'scout' && tab.id !== 'positions' && tab.id !== 'opinion')).map((tab) => (
          <button
            key={tab.id}
            className={`tab${activeTab === tab.id ? ' active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── Tab content ── */}
      {activeTab === 'profile' && (
        <TabProfile d={d} client={client} squadRows={squadRows} />
      )}
      {activeTab === 'positions' && <TabPositions d={d} />}
      {activeTab === 'information' && <TabInformation d={d} />}
      {activeTab === 'contract' && <TabContract d={d} />}
      {activeTab === 'history' && <TabHistory d={d} />}
      {activeTab === 'scout' && <TabScout d={d} client={client} />}
      {activeTab === 'opinion' && <TabOpinion d={d} />}
    </section>
    </ThemeScope>
  )
}
