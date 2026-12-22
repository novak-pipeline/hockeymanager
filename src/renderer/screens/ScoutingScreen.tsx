/**
 * Scouting hub — FM-style scout deployment.
 *
 * Each scout gets a SCOPE (a nation/region, a league, the next opponent, the
 * draft class or free agents) and a FOCUS (youth / senior / all). Coverage is
 * reported by nation and by league (with a youth split), and a job market lets
 * the GM hire and release scouts.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { PotentialStars, StarRating } from '../components/Stars'
import type { ScoutingView, WorkerResponse } from '../../worker/protocol'
import type {
  ScoutCardView, ScoutCoverageRow, ScoutFindView, ScoutingBriefingView,
  PlayerSearchQuery, PlayerSearchView, PlayerReadBand, NeedCriteriaView,
} from '../../engine/career/views'
import { ARCHETYPE_META, type Archetype } from '../../engine/league/archetypes'
import {
  ATTRIBUTE_GROUPS, DEFAULT_FILTERS, attrAbbr, attrLabel, deleteSavedSearch, filterChips, filtersToQuery,
  liveAttrRules, loadSavedSearches, moreFilterCount, storeSavedSearch,
  type AttrRule, type KeyValueStore, type SavedSearch, type SearchFilters, type SearchOrigin, type SortKey,
} from '../lib/playerSearchFilters'
import type { ScoutTarget, ScoutFocus } from '@domain/scouting'
import { DESK_ROOM } from '../../engine/league/scoutSupply'
import { PlayerLink, useNav } from '../components/NavContext'
import { PlayerFace } from '../components/PlayerFace'
import { fmtDate, fmtMoney } from '../components/format'
import { FlagIcon } from '../components/FlagIcon'
import { ScoutGlobe, type GlobeNation } from '../components/ScoutGlobe'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import type { AppIcon } from '../components/icons'
import { Panel, ScreenHeader, ScreenStateNotices } from '../components/ui'
import { useClient, useScreenData } from '../hooks/useSim'
import { toast } from '../components/store'
import { bumpRefresh, useUiStore } from '../components/store'
import { col } from '../i18n/columns'
import { t } from '../i18n'
import { ScoutTripsPanel } from '../components/ScoutTripsPanel'
import { WatchingPanel } from './WatchingPanel'

/** Clickable scout name → his profile page. */
function ScoutLink({ scoutId, name }: { scoutId: string; name: string }): JSX.Element {
  const nav = useNav()
  return (
    <a className="link" style={{ cursor: 'pointer', fontWeight: 'inherit' }} onClick={() => nav.navigate('scoutProfile', { scoutId })}>
      {name}
    </a>
  )
}

/* ── knowledge bar ─────────────────────────────────────────────────────────── */

function KnowledgeBar({ value, small }: { value: number; small?: boolean }): JSX.Element {
  const pct = Math.max(0, Math.min(100, value))
  const color =
    pct >= 80 ? 'var(--success)' :
    pct >= 50 ? 'var(--accent)' :
    pct >= 25 ? 'var(--accent2)' :
    'var(--muted)'
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div className="meter" style={{ flex: 1, height: small ? 4 : 6 }}>
        <div className="meter-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
      <span className="small mono" style={{ color, minWidth: 24, textAlign: 'right' }}>{pct}</span>
    </div>
  )
}

/* ── assignment: scope dropdown ────────────────────────────────────────────── */

function ScopeDropdown(props: {
  scout: ScoutCardView
  view: ScoutingView
  onAssign: (target: ScoutTarget) => void
}): JSX.Element {
  const { scout, view, onAssign } = props
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const match = (label: string): boolean => q === '' || label.toLowerCase().includes(q)
  const close = (): void => { setOpen(false); setQuery('') }
  const Group = ({ label }: { label: string }): JSX.Element => (
    <div className="muted small" style={{ padding: '7px 10px 2px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</div>
  )
  const Item = ({ label, target }: { label: string; target: ScoutTarget }): JSX.Element => (
    <button
      type="button"
      className="btn-ghost"
      style={{ display: 'block', width: '100%', textAlign: 'left', padding: '5px 12px', fontSize: 13 }}
      onClick={() => { onAssign(target); close() }}
    >
      {label}
    </button>
  )

  const nations = view.nations.filter((n) => match(n.label))
  const competitions = view.competitions.filter((c) => match(c.label))
  const priorities: Array<{ label: string; target: ScoutTarget }> = [
    { label: 'Our players & prospects', target: { kind: 'ownProspects' } },
    { label: 'Next opponent', target: { kind: 'nextOpponent' } },
    ...(view.hasDraftClass ? [{ label: 'Whole draft class', target: { kind: 'draftClass' as const } }] : []),
    { label: 'Free agents', target: { kind: 'freeAgents' } },
  ].filter((p) => match(p.label))
  const nothing = priorities.length + nations.length + competitions.length === 0

  return (
    <div style={{ position: 'relative' }}>
      <button
        className="btn btn-ghost small"
        onClick={() => (open ? close() : setOpen(true))}
        style={{ width: '100%', textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
      >
        <span>{scout.assignmentLabel}</span>
        <span className="muted" style={{ fontSize: 10 }}>{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div
          style={{
            position: 'absolute', top: '100%', left: 0, zIndex: 50,
            background: 'var(--bg2)', border: '1px solid var(--line)', borderRadius: 6,
            minWidth: 240, maxHeight: 360, overflowY: 'auto', boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
          }}
        >
          {/* Type-to-filter so the brief isn't a giant scrolling list. */}
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter regions & leagues…"
            style={{
              position: 'sticky', top: 0, zIndex: 1, width: '100%', boxSizing: 'border-box',
              padding: '7px 10px', background: 'var(--bg0)', border: 'none',
              borderBottom: '1px solid var(--line)', color: 'var(--text)', fontSize: 12,
            }}
          />
          {priorities.length > 0 && <Group label="Priorities" />}
          {priorities.map((p) => <Item key={`prio-${p.label}`} label={p.label} target={p.target} />)}

          {nations.length > 0 && <Group label="Regions" />}
          {nations.map((n) => (
            <Item key={`nation-${n.id}`} label={n.label} target={{ kind: 'nation', nation: n.id }} />
          ))}

          {competitions.length > 0 && <Group label="Leagues" />}
          {competitions.map((c) => (
            <Item key={`comp-${c.id}`} label={c.label} target={{ kind: 'competition', competitionId: c.id }} />
          ))}

          {nothing && <div className="muted small" style={{ padding: '8px 12px' }}>No match for “{query}”.</div>}
        </div>
      )}
    </div>
  )
}

/* ── assignment: focus segmented control ───────────────────────────────────── */

const FOCI: Array<{ key: ScoutFocus; label: string }> = [
  { key: 'youth', label: 'U23' },
  { key: 'senior', label: 'Senior' },
  { key: 'all', label: 'All' },
]

function FocusControl({ focus, onFocus }: { focus: ScoutFocus; onFocus: (f: ScoutFocus) => void }): JSX.Element {
  return (
    <div className="row" style={{ gap: 4 }}>
      {FOCI.map((f) => (
        <button
          key={f.key}
          type="button"
          className={`chip${focus === f.key ? ' chip-accent' : ''}`}
          style={{ cursor: 'pointer', border: 'none', fontSize: 11, flex: 1 }}
          onClick={() => onFocus(f.key)}
        >
          {f.label}
        </button>
      ))}
    </div>
  )
}

/* ── scout card ────────────────────────────────────────────────────────────── */

type PosFilter = 'any' | 'F' | 'D' | 'G'

function SegControl<T extends string | number>({ options, value, onPick }: {
  options: Array<{ key: T; label: string }>; value: T; onPick: (v: T) => void
}): JSX.Element {
  return (
    <div className="row" style={{ gap: 4 }}>
      {options.map((o) => (
        <button key={String(o.key)} type="button" className={`chip${value === o.key ? ' chip-accent' : ''}`}
          style={{ cursor: 'pointer', border: 'none', fontSize: 11, flex: 1 }} onClick={() => onPick(o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

function ScoutCard(props: {
  scout: ScoutCardView
  view: ScoutingView
  onAssign: (scoutId: string, target: ScoutTarget, focus: ScoutFocus, positionFilter: PosFilter, minPotentialStars: number) => void
  onFire: (scoutId: string) => void
  canFire: boolean
  /** When true the brief controls are shown inline (no per-card Edit toggle) —
   *  used in the Advanced panel so every knob is directly clickable. */
  defaultExpanded?: boolean
}): JSX.Element {
  const { scout, view, onAssign, onFire, canFire } = props
  const apply = (patch: { target?: ScoutTarget; focus?: ScoutFocus; positionFilter?: PosFilter; minPotentialStars?: number }): void =>
    onAssign(
      scout.scoutId,
      patch.target ?? scout.target,
      patch.focus ?? scout.focus,
      patch.positionFilter ?? scout.positionFilter,
      patch.minPotentialStars ?? scout.minPotentialStars,
    )
  const [editing, setEditing] = useState(props.defaultExpanded ?? false)
  const ratingColor =
    scout.rating >= 80 ? 'var(--success)' :
    scout.rating >= 65 ? 'var(--accent)' :
    'var(--muted)'
  const focusLabel = scout.focus === 'youth' ? 'U23' : scout.focus === 'senior' ? 'Senior' : 'All ages'
  const posLabel = scout.positionFilter === 'any' ? 'All pos' : scout.positionFilter
  const potLabel = scout.minPotentialStars >= 4 ? '4★+' : scout.minPotentialStars >= 3 ? '3★+' : null
  const speedColor = scout.readSpeed === 'Fast' ? 'var(--success)' : scout.readSpeed === 'Steady' ? 'var(--accent)' : 'var(--danger, #d8584f)'

  return (
    <div className="panel" style={{ background: 'var(--bg2)', padding: '8px var(--sp-3)' }}>
      {/* Compact summary row (always visible) */}
      <div style={{ display: 'grid', gridTemplateColumns: '34px 1.4fr 1.6fr auto', gap: 'var(--sp-3)', alignItems: 'center' }}>
        <div style={{ fontFamily: 'var(--display)', fontSize: 17, fontWeight: 700, color: ratingColor, textAlign: 'center' }} title={`Ability ${scout.rating}${scout.judgment !== undefined ? ` · JA ${scout.judgment}` : ''}`}>
          {scout.rating}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            <ScoutLink scoutId={scout.scoutId} name={scout.name} />
          </div>
          <div className="muted small" style={{ marginTop: 1, display: 'flex', alignItems: 'center', gap: 5 }}>
            {scout.specialtyNation && <FlagIcon nationality={scout.specialtyNation} size={12} />}
            {scout.specialtyNation ? `${scout.specialtyNation} specialist` : 'Generalist'}
          </div>
          {scout.findsLine && (
            <div className="small" data-testid="scout-finds-line" title={scout.findsLine} style={{ marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {scout.findsLine.split('. ')[0]!.replace(/\.$/, '')}
            </div>
          )}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{scout.assignmentLabel}</div>
          <div className="muted small" style={{ marginTop: 1 }}>
            {focusLabel} · {posLabel}{potLabel ? ` · ${potLabel}` : ''} · {scout.coverage} covered ·{' '}
            <span style={{ color: speedColor }}>{scout.readSpeed}</span>
          </div>
        </div>
        <div className="row" style={{ gap: 6, alignItems: 'center' }}>
          {!props.defaultExpanded && (
            <button className="btn btn-ghost btn-sm" onClick={() => setEditing((e) => !e)} title="Edit this scout's brief">
              {editing ? 'Done' : 'Edit'}
            </button>
          )}
          <button
            className="btn btn-ghost btn-sm"
            disabled={!canFire}
            title={canFire ? 'Release this scout' : 'You must keep at least one scout'}
            style={{ color: canFire ? 'var(--danger, #d8584f)' : 'var(--muted)' }}
            onClick={() => onFire(scout.scoutId)}
          >
            ✕
          </button>
        </div>
      </div>

      {/* Expanded editor (on demand) */}
      {editing && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 'var(--sp-3)', marginTop: 'var(--sp-3)', paddingTop: 'var(--sp-3)', borderTop: '1px solid var(--line)' }}>
          <div>
            <div className="muted small" style={{ marginBottom: 4 }} title="Narrow the brief to a region or league for faster, sharper reads">Region / League</div>
            <ScopeDropdown scout={scout} view={view} onAssign={(target) => apply({ target })} />
          </div>
          <div>
            <div className="muted small" style={{ marginBottom: 4 }}>Age focus</div>
            <FocusControl focus={scout.focus} onFocus={(f) => apply({ focus: f })} />
          </div>
          <div>
            <div className="muted small" style={{ marginBottom: 4 }}>Position</div>
            <SegControl<PosFilter>
              options={[{ key: 'any', label: 'Any' }, { key: 'F', label: 'F' }, { key: 'D', label: 'D' }, { key: 'G', label: 'G' }]}
              value={scout.positionFilter}
              onPick={(positionFilter) => apply({ positionFilter })}
            />
          </div>
          <div>
            <div className="muted small" style={{ marginBottom: 4 }} title="Only surface prospects whose potential meets this star rating">Minimum potential to flag</div>
            <SegControl<number>
              options={[{ key: 0, label: 'Any' }, { key: 3, label: '3★' }, { key: 4, label: '4★' }]}
              value={scout.minPotentialStars >= 4 ? 4 : scout.minPotentialStars >= 3 ? 3 : 0}
              onPick={(minPotentialStars) => apply({ minPotentialStars })}
            />
          </div>
        </div>
      )}
    </div>
  )
}

/* ── coverage table ────────────────────────────────────────────────────────── */

function CoverageTable({ title, rows }: { title: string; rows: ScoutCoverageRow[] }): JSX.Element {
  return (
    <Panel title={title}>
      {rows.length === 0 ? (
        <p className="muted small">Your scouts have not filed from anywhere yet — assign them and coverage builds week by week.</p>
      ) : (
        <div className="table-wrap" style={{ maxHeight: 320, overflowY: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th>{title.includes('Nation') ? 'Nation' : 'League'}</th>
                <th className="num">{col('Players')}</th>
                <th style={{ width: 150 }}>All</th>
                <th style={{ width: 150 }}>Youth</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      {r.nation && <FlagIcon nationality={r.nation} size={14} />}
                      <span className="small">{r.label}</span>
                    </span>
                  </td>
                  <td className="num muted small">{r.playerCount}</td>
                  <td><KnowledgeBar value={r.avgKnowledge} small /></td>
                  <td><KnowledgeBar value={r.youthAvgKnowledge} small /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}

/* ── shared bits ───────────────────────────────────────────────────────────── */

const REC_COLOR: Record<'A+' | 'A' | 'B' | 'C' | 'D', string> = {
  'A+': 'var(--success)',
  A: 'rgba(52,211,153,0.85)',
  B: 'var(--accent2)',
  C: 'var(--amber, #f59e0b)',
  D: 'var(--muted)',
}

/* ── FM-style header strip ─────────────────────────────────────────────────── */

function HeaderCard({ label, value, sub }: { label: string; value: string; sub?: string }): JSX.Element {
  return (
    <div className="stat-tile" style={{ flex: 1, minWidth: 150 }}>
      <div className="stat-tile-k">{label}</div>
      <div className="stat-tile-v">{value}</div>
      {sub && <div className="muted small" style={{ marginTop: 2 }}>{sub}</div>}
    </div>
  )
}

function knowledgeWord(k: number): string {
  return k >= 80 ? 'Excellent' : k >= 60 ? 'Good' : k >= 40 ? 'Average' : k >= 20 ? 'Limited' : 'Poor'
}

function HeaderStrip({ data }: { data: ScoutingView }): JSX.Element {
  const salaryTotal = data.scouts.reduce((s, c) => s + (c.salary ?? 0), 0)
  return (
    <div className="row" style={{ gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
      <HeaderCard label="Scouts on Assignment" value={`${data.activeScouts}/${data.scouts.length}`} sub={`Cap ${data.maxScouts}`} />
      <HeaderCard label="World Knowledge" value={knowledgeWord(data.worldKnowledge)} sub={`${data.worldKnowledge}% average`} />
      <HeaderCard
        label="Reports Awaiting a Call"
        value={`${data.recommendations.filter((f) => !f.shortlisted).length}`}
        sub={`${data.recommendations.filter((f) => f.shortlisted).length} tracked · ${data.watchList.length}/${data.watchCap} pinned`}
      />
      <HeaderCard
        label="Nations Covered"
        value={`${data.scoutedNations.length}`}
        sub={data.scoutedNations.slice(0, 3).join(', ') || 'no brief reaches a league yet'}
      />
      <HeaderCard label="Scouting Wages" value={fmtMoney(salaryTotal)} sub="per year" />
    </div>
  )
}

/* ── Overview: world map + assignment list ─────────────────────────────────── */

function ScoutAssignmentList({ scouts }: { scouts: ScoutCardView[] }): JSX.Element {
  return (
    <Panel title={`Scout Assignments (${scouts.length})`}>
      <p className="muted small" style={{ marginTop: -4, marginBottom: 10 }}>
        Each scout's current brief. Re-aim them under Scouts &amp; Coverage.
      </p>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Staff Member</th><th>Assignment</th><th className="num">{col('Ability')}</th></tr></thead>
          <tbody>
            {scouts.map((s) => (
              <tr key={s.scoutId}>
                <td style={{ fontWeight: 600 }}><ScoutLink scoutId={s.scoutId} name={s.name} /><div className="muted small">Scout{s.specialtyNation ? ` · ${s.specialtyNation} specialist` : ''}</div></td>
                <td>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {s.focusNation && <FlagIcon nationality={s.focusNation} size={15} />}
                    <span>{s.assignmentLabel}</span>
                    <span className="chip" style={{ fontSize: 10 }}>{s.focusLabel}</span>
                  </span>
                </td>
                <td className="num" style={{ fontWeight: 700 }}>{s.rating}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

/** Fog-aware star cell: dashed "?" stars where the department has no read to give. */
function ReadStars({ value, accent }: { value: number | null; accent?: boolean }): JSX.Element {
  if (value === null) {
    return <StarRating value={0} unknown kind={accent ? 'potential' : 'ability'} title="Your scouts have not seen enough of him to hold an opinion" />
  }
  return accent ? <PotentialStars stars={value} /> : <StarRating value={value} />
}

/**
 * The GM's own watch list. It starts EMPTY — the whole point of C1 — so the
 * empty state has to teach the mechanic rather than apologise for the absence.
 */
function WatchListPanel({ data, onUnwatch, onNote }: {
  data: ScoutingView
  onUnwatch: (playerId: string) => void
  onNote: (playerId: string, note: string) => void
}): JSX.Element {
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const rows = data.watchList
  return (
    <Panel title={`Priority pins${rows.length ? ` (${rows.length}/${data.watchCap})` : ''}`}>
      {rows.length === 0 ? (
        <div className="muted" style={{ padding: '18px 8px', lineHeight: 1.65, maxWidth: 720 }}>
          <div style={{ marginBottom: 6 }}><Icon size={24} color="var(--muted)"><Icons.Milestone /></Icon></div>
          <div style={{ color: 'var(--text)', fontWeight: 600, marginBottom: 4 }}>Nobody on it yet — and that is the point.</div>
          Right-click any player in the game and choose <b>Pin for the scouts</b>, or hit
          <b> Pin</b> on his profile. A pin is an instruction, not a bookmark: your scouts
          give watched players the front of their day whatever their brief says, and a watched
          man's file never goes stale. That bandwidth comes out of your regional coverage, so
          pin the names you actually intend to act on.
        </div>
      ) : (
        <>
          <p className="muted small" style={{ marginTop: -4, marginBottom: 8 }}>
            Your scouts prioritise these names over their standing brief, and their files never decay.
            Least-known first — the top of this list is the work still to do.
          </p>
          <div className="table-wrap" style={{ maxHeight: 420, overflowY: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>{col('Player')}</th><th className="num">{col('Pos')}</th><th className="num">{col('Age')}</th><th>{col('Club')}</th>
                  <th>Current</th><th>{col('Potential')}</th><th style={{ width: 140 }}>Read</th>
                  <th>Watching since</th><th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.playerId}>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        {r.nationality && <FlagIcon nationality={r.nationality} size={15} />}
                        <PlayerLink playerId={r.playerId} name={r.name} />
                        {r.draftLabel && <span className="chip" style={{ fontSize: 9 }}>{r.draftLabel}</span>}
                      </span>
                      <div className="muted" style={{ fontSize: 10.5, lineHeight: 1.35 }}>
                        {r.progressNote}
                        {r.scoutNames.length > 0 && <> · seen by {r.scoutNames.join(', ')}</>}
                      </div>
                      {editing === r.playerId ? (
                        <div className="row" style={{ gap: 4, marginTop: 4 }}>
                          <input
                            autoFocus className="input" value={draft} onChange={(e) => setDraft(e.target.value)}
                            placeholder="Your note on him…"
                            style={{ fontSize: 11, padding: '3px 6px', flex: 1, background: 'var(--bg0)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 4 }}
                            onKeyDown={(e) => { if (e.key === 'Enter') { onNote(r.playerId, draft); setEditing(null) } }}
                          />
                          <button className="btn btn-sm" onClick={() => { onNote(r.playerId, draft); setEditing(null) }}>Save</button>
                        </div>
                      ) : (
                        <div style={{ fontSize: 10.5, marginTop: 2 }}>
                          <a className="link" style={{ cursor: 'pointer' }} onClick={() => { setEditing(r.playerId); setDraft(r.note ?? '') }}>
                            {r.note ? `“${r.note}”` : '+ add a note'}
                          </a>
                        </div>
                      )}
                    </td>
                    <td className="num muted">{r.position}</td>
                    <td className="num muted">{r.age}</td>
                    <td className="muted small">{r.teamAbbr}</td>
                    <td><ReadStars value={r.currentStars} /></td>
                    <td><ReadStars value={r.potentialStars} accent /></td>
                    <td>
                      <KnowledgeBar value={r.knowledge} small />
                      {r.knowledge !== r.knowledgeAtAdd && (
                        <div className="muted" style={{ fontSize: 10 }}>was {r.knowledgeAtAdd}%</div>
                      )}
                    </td>
                    <td className="muted small">{fmtDate(r.addedDate)}</td>
                    <td className="num">
                      <button className="btn btn-ghost btn-sm" title="Stop watching" onClick={() => onUnwatch(r.playerId)}>✕</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Panel>
  )
}

/** The Desk: what the department is doing and what moved. The watch list
 *  lives on Shortlist and the assignments on Scouts & Coverage — each question
 *  has one home (depth audit §1). */
function DeskTab({ data }: { data: ScoutingView }): JSX.Element {
  const nav = useNav()
  const waiting = data.recommendations.filter((f) => !f.shortlisted)
  return (
    <div className="stack">
      <HeaderStrip data={data} />
      {waiting.length > 0 && (
        <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)', padding: '10px 14px' }}>
          <Icon size={18} color="var(--violet-h)"><Icons.Scouting /></Icon>
          <div style={{ flex: 1, fontSize: 13 }}>
            <b>{waiting.length}</b> report{waiting.length === 1 ? '' : 's'} awaiting your call
            {waiting.some((f) => f.fitsNeed) && <span className="muted"> · {waiting.filter((f) => f.fitsNeed).length} fill a need</span>}
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => nav.navigate('scoutingCentre')}>Open reports →</button>
        </div>
      )}
      <DepartmentBriefing b={data.briefing} rosterNeeds={data.rosterNeeds} />
      <ScoutAssignmentList scouts={data.scouts} />
    </div>
  )
}

/** Every nation the globe should mark — covered ones AND the blind spots, which
 *  are just as much a fact about your department as the coverage is. */
function buildGlobeNations(data: ScoutingView): GlobeNation[] {
  const out: GlobeNation[] = data.nationCoverage.map((c) => ({
    nation: c.nation ?? c.label,
    knowledge: c.avgKnowledge,
    covered: c.scoutNames.length > 0 || data.scoutedNations.includes(c.nation ?? c.label),
    playerCount: c.playerCount,
    youthCount: c.youthCount,
    scoutNames: c.scoutNames,
  }))
  // North America is carried by the NHL/AHL/CHL rows rather than a nation row.
  const na = data.leagueCoverage.filter((r) => !r.nation || r.nation === 'North America')
  if (na.length && !out.some((o) => o.nation === 'North America')) {
    const players = na.reduce((s, r) => s + r.playerCount, 0)
    const youth = na.reduce((s, r) => s + r.youthCount, 0)
    const know = players ? Math.round(na.reduce((s, r) => s + r.avgKnowledge * r.playerCount, 0) / players) : 0
    out.push({
      nation: 'North America', knowledge: know, covered: na.some((r) => r.scoutNames.length > 0),
      playerCount: players, youthCount: youth,
      scoutNames: [...new Set(na.flatMap((r) => r.scoutNames))],
    })
  }
  for (const n of data.scoutedNations) {
    if (!out.some((m) => m.nation === n)) {
      out.push({ nation: n, knowledge: 0, covered: true, playerCount: 0, youthCount: 0, scoutNames: [] })
    }
  }
  return out
}

/* ── Scouting Centre: surfaced recommendations (fills over time) ────────────── */

type TriageAction = 'shortlist' | 'unshortlist' | 'pass' | 'rescout'

const FIT_TONE_COLOR: Record<'plus' | 'minus' | 'note', string> = {
  plus: 'var(--success)',
  minus: 'var(--amber, #f59e0b)',
  note: 'var(--muted)',
}
const FIT_TONE_MARK: Record<'plus' | 'minus' | 'note', string> = { plus: '▲', minus: '▼', note: '◆' }

/**
 * FM-style Scouting Centre: triage one report at a time — Track it, Pass, or send
 * a scout back for another look — rather than a wall of cards. Tracked prospects
 * collect on the Shortlist below.
 */
/* ── the department briefing (C2) ──────────────────────────────────────────── */

function DeltaChip({ value }: { value: number }): JSX.Element | null {
  if (!value) return null
  const up = value > 0
  return (
    <span style={{ color: up ? 'var(--success)' : 'var(--danger, #d8584f)', fontSize: 10.5, fontWeight: 700, marginLeft: 5 }}>
      {up ? '▲' : '▼'}{Math.abs(value).toFixed(1)}
    </span>
  )
}

function CoveragePct({ value }: { value: number }): JSX.Element {
  const color = value >= 60 ? 'var(--success)' : value >= 30 ? 'var(--accent, #f5b301)' : 'var(--danger, #d8584f)'
  return <span style={{ color, fontWeight: 700, fontSize: 12 }}>{value}%</span>
}

/**
 * What the department actually knows, and what it doesn't. The Centre used to
 * open with one line about roster needs; this is the briefing a chief scout owes
 * his GM — bandwidth, class coverage, the beats that are covered, the pools that
 * are not, the prospects his own staff are arguing about, and what moved since
 * the last month-start.
 */
function DepartmentBriefing({ b, rosterNeeds }: { b: ScoutingBriefingView; rosterNeeds: string[] }): JSX.Element {
  const nav = useNav()
  return (
    <Panel title="Department Briefing">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--sp-4)', alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 340px', minWidth: 300 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 2 }}>{b.headline}</div>
          <div className="muted small" style={{ lineHeight: 1.5 }}>{b.strain}</div>

          <div style={{ marginTop: 'var(--sp-3)' }}>
            <div className="muted" style={{ fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 3 }}>Draft class coverage</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1, height: 7, background: 'var(--bg0)', borderRadius: 4, overflow: 'hidden', border: '1px solid var(--line)' }}>
                <div style={{
                  width: `${Math.max(1, b.classCoverage.pct)}%`, height: '100%',
                  background: b.classCoverage.pct >= 45 ? 'var(--success)' : b.classCoverage.pct >= 15 ? 'var(--accent, #f5b301)' : 'var(--danger, #d8584f)',
                }} />
              </div>
              <CoveragePct value={b.classCoverage.pct} />
            </div>
            <div className="muted small" style={{ marginTop: 4, lineHeight: 1.5 }}>{b.classCoverage.line}</div>
          </div>

          {rosterNeeds.length > 0 && (
            <div className="muted small" style={{ marginTop: 'var(--sp-3)', lineHeight: 1.5 }}>
              Your roster is thin at <b style={{ color: 'var(--success)' }}>{rosterNeeds.join(', ')}</b> — need-fillers float to the top of the queue below.
            </div>
          )}

          <div style={{ marginTop: 'var(--sp-3)' }}>
            <div className="muted" style={{ fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 4 }}>By position, this class</div>
            <table className="table" style={{ fontSize: 11 }}>
              <tbody>
                {b.needCoverage.map((n) => (
                  <tr key={n.group}>
                    <td style={{ fontWeight: n.need ? 700 : 400, color: n.need ? 'var(--accent, #f5b301)' : undefined }}>
                      {n.group}{n.need && ' ●'}
                    </td>
                    <td className="num muted">{n.tracked} scouted</td>
                    <td className="muted" style={{ fontSize: 10.5 }}>{n.line}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div style={{ flex: '1 1 300px', minWidth: 280 }}>
          <div className="muted" style={{ fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 4 }}>Where your eyes are</div>
          {b.covering.length === 0 ? (
            <div className="muted small">
              No league in the database has a single player in it your department could look at.
            </div>
          ) : (
            <table className="table" style={{ fontSize: 11 }}>
              <tbody>
                {b.covering.map((c) => (
                  <tr key={c.id}>
                    <td>
                      {c.label}
                      <div className="muted" style={{ fontSize: 10 }}>
                        {c.scoutNames.length
                          ? `${c.scoutNames.slice(0, 3).join(', ')}${c.scoutNames.length > 3 ? ` +${c.scoutNames.length - 3} more` : ''}`
                          : 'passive knowledge only'}
                      </div>
                    </td>
                    <td className="num" style={{ whiteSpace: 'nowrap' }}>
                      <CoveragePct value={c.knowledge} /><DeltaChip value={c.delta} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="muted" style={{ fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase', margin: '14px 0 4px' }}>Blind spots</div>
          {b.blindSpots.length === 0 ? (
            <div className="muted small">
              No sizeable youth pool is going completely unwatched — either your briefs reach them all,
              or this database has no feeder leagues to watch.
            </div>
          ) : (
            <table className="table" style={{ fontSize: 11 }}>
              <tbody>
                {b.blindSpots.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        {c.nation && <FlagIcon nationality={c.nation} size={12} />}{c.label}
                      </span>
                      <div className="muted" style={{ fontSize: 10 }}>{c.playerCount.toLocaleString()} players, nobody assigned</div>
                    </td>
                    <td className="num"><CoveragePct value={c.knowledge} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div style={{ flex: '1 1 300px', minWidth: 280 }}>
          <div className="muted" style={{ fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 4 }}>
            Since {b.since ? fmtDate(b.since) : 'last month'}
          </div>
          {b.changes.length === 0 ? (
            <div className="muted small">
              {b.since ? 'Nothing has moved. A department with nobody deployed produces a very quiet report.' : 'No month-start snapshot yet — the first one files at the turn of the month.'}
            </div>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11.5, lineHeight: 1.65 }}>
              {b.changes.map((c, i) => (
                <li key={i} style={{ color: (c.delta ?? 0) < 0 ? 'var(--danger, #d8584f)' : 'var(--text)' }}>{c.text}</li>
              ))}
            </ul>
          )}

          <div className="muted" style={{ fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase', margin: '14px 0 4px' }}>The room disagrees</div>
          {b.disagreements.length === 0 ? (
            <div className="muted small">
              Your scouts are lined up on everyone they have seen — which mostly means they have not seen enough different players yet.
            </div>
          ) : (
            <div className="stack" style={{ gap: 6 }}>
              {b.disagreements.map((d) => (
                <div key={d.playerId} style={{ padding: '6px 8px', background: 'var(--bg2)', border: '1px solid var(--line)', borderRadius: 6 }}>
                  <div style={{ fontSize: 12, fontWeight: 700 }}>
                    <a className="link" style={{ cursor: 'pointer' }} onClick={() => nav.navigate('player', { playerId: d.playerId })}>{d.name}</a>
                    <span className="muted" style={{ fontWeight: 400 }}> · {d.position} · {d.age} · {d.teamAbbr}</span>
                    <span className="chip" style={{ fontSize: 9, marginLeft: 6 }}>{d.spread} spots apart</span>
                  </div>
                  <div className="muted" style={{ fontSize: 10.5, lineHeight: 1.45 }}>{d.line}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Panel>
  )
}

const GRADE_ORDER: Record<string, number> = { 'A+': 0, A: 1, B: 2, C: 3 }
/** Reports that may wait at once (the engine's DESK_ROOM). */
const DESK_LIMIT = DESK_ROOM

/** One line of evidence at reading size: a mark and the scout's sentence. */
function ReportLine({ mark, color, text }: { mark: string; color: string; text: string }): JSX.Element {
  return (
    <div style={{ display: 'flex', gap: 9, fontSize: 14.5, lineHeight: 1.5, marginBottom: 6 }}>
      <span style={{ color, fontWeight: 800, width: 12, flex: 'none', textAlign: 'center' }}>{mark}</span>
      <span>{text}</span>
    </div>
  )
}

const REPORT_LABEL: React.CSSProperties = { fontSize: 10.5, letterSpacing: 0.7, textTransform: 'uppercase', color: 'var(--muted)', marginBottom: 6, fontWeight: 700 }

/**
 * One scout's report, as the main thing on the screen: who he is, the grade and
 * the sentence behind it, what the scout liked and did not, and how he fits
 * this squad. Reading size, no table.
 */
function ReportSheet({ find }: { find: ScoutFindView }): JSX.Element {
  const f = find
  const color = REC_COLOR[f.grade]
  const pros = f.pros ?? []
  const cons = f.cons ?? []
  const notes = f.fitNotes ?? []
  return (
    <div className="panel" data-testid="report-sheet" style={{ background: 'var(--bg2)', padding: 'var(--sp-5)', display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)', minHeight: 0 }}>
      <div style={{ display: 'flex', gap: 'var(--sp-4)', alignItems: 'center' }}>
        <PlayerFace faceId={f.faceId} name={f.name} size={84} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 26, lineHeight: 1.15, display: 'flex', alignItems: 'center', gap: 8 }}>
            {f.nationality && <FlagIcon nationality={f.nationality} size={20} />}
            <PlayerLink playerId={f.playerId} name={f.name} />
          </div>
          <div style={{ fontSize: 14, marginTop: 4 }} className="muted">
            {f.age} years old · {f.position} · {f.teamAbbr}
            {f.draftLabel && <> · <span style={{ color: 'var(--accent2, #e0b341)' }}>{f.draftLabel}</span></>}
            {f.fitsNeed && <> · <span style={{ color: 'var(--success)' }}>fills a need</span></>}
          </div>
          <div className="row" style={{ gap: 'var(--sp-5)', marginTop: 10, alignItems: 'flex-end' }}>
            <div><div style={REPORT_LABEL}>Current</div><StarRating value={f.currentStars} /></div>
            <div><div style={REPORT_LABEL}>Potential</div><PotentialStars stars={f.potentialStars} /></div>
            <div>
              <div style={REPORT_LABEL}>How well we know him</div>
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <div style={{ width: 120, height: 6, borderRadius: 3, background: 'var(--bg0)', overflow: 'hidden' }}>
                  <div style={{ width: `${f.knowledge}%`, height: '100%', background: f.knowledge >= 75 ? 'var(--success)' : 'var(--accent, #f5b301)' }} />
                </div>
                <span style={{ fontWeight: 700, fontSize: 13 }}>{f.knowledge}%</span>
              </div>
            </div>
          </div>
        </div>
        <div style={{ textAlign: 'center', minWidth: 96 }} title="How hard the scout is pushing. A is rare: it takes a top projection off a thick file.">
          <div style={{ fontWeight: 900, fontSize: 56, color, lineHeight: 1 }}>{f.grade}</div>
          <div style={{ fontSize: 10.5, letterSpacing: 0.7, textTransform: 'uppercase' }} className="muted">scout&apos;s grade</div>
        </div>
      </div>

      <div style={{ fontSize: 17, lineHeight: 1.5, fontWeight: 500, borderLeft: `3px solid ${color}`, paddingLeft: 'var(--sp-3)' }}>
        {f.secondLook && <span className="chip chip-accent" style={{ fontSize: 10, marginRight: 8, verticalAlign: 'middle' }}>Second look</span>}
        {f.reason}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: notes.length > 0 ? '1fr 1fr 1fr' : '1fr 1fr', gap: 'var(--sp-5)' }}>
        <div>
          <div style={REPORT_LABEL}>What he liked</div>
          {pros.length > 0 ? pros.map((s, i) => <ReportLine key={i} mark="+" color="var(--success)" text={s} />) : <div className="muted" style={{ fontSize: 13.5 }}>Not enough viewings to single anything out.</div>}
        </div>
        <div>
          <div style={REPORT_LABEL}>What worries him</div>
          {cons.length > 0 ? cons.map((s, i) => <ReportLine key={i} mark="−" color="var(--danger, #d8584f)" text={s} />) : <div className="muted" style={{ fontSize: 13.5 }}>Nothing flagged so far.</div>}
        </div>
        {notes.length > 0 && (
          <div>
            <div style={REPORT_LABEL}>Fit with our squad</div>
            {notes.map((n, i) => <ReportLine key={i} mark={FIT_TONE_MARK[n.tone]} color={FIT_TONE_COLOR[n.tone]} text={n.text} />)}
          </div>
        )}
      </div>

      <div className="muted" style={{ fontSize: 12.5, borderTop: '1px solid var(--line)', paddingTop: 8, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
        <span>Filed by {f.scoutName} · {fmtDate(f.foundDate)}</span>
        {f.expiresInDays !== undefined && (
          <span style={f.expiresInDays <= 5 ? { color: 'var(--amber, #f59e0b)' } : undefined}>
            {f.expiresInDays <= 0 ? 'Leaves the desk this week if nobody answers' : `Waits ${f.expiresInDays} more day${f.expiresInDays === 1 ? '' : 's'} for an answer`}
          </span>
        )}
      </div>
    </div>
  )
}

/** A key cap beside a button label. */
function Key({ k }: { k: string }): JSX.Element {
  return <kbd style={{ fontSize: 10.5, fontFamily: 'inherit', fontWeight: 700, padding: '1px 5px', borderRadius: 4, border: '1px solid currentColor', marginLeft: 8 }}>{k}</kbd>
}

/**
 * Reports: one report at a time, at reading size, and the queue as a strip of
 * names above it. Every decision (Shortlist, Take another look, Pass) moves to
 * the next report. Keys: S, L, P decide; the arrows move; Enter opens him.
 */
function ReportsTab({ finds, dismissedCount, supply, onTriage }: {
  finds: ScoutFindView[]
  /** All-time count of prospects the GM has passed on. */
  dismissedCount: number
  supply: ScoutingView['reportSupply']
  onTriage: (action: TriageAction, playerId: string) => void | Promise<void>
}): JSX.Element {
  const nav = useNav()
  const [posFilter, setPosFilter] = useState<'ALL' | 'F' | 'D' | 'G'>('ALL')
  const [selected, setSelected] = useState<string | null>(null)
  // Answered this visit: off the strip at once, before the worker replies.
  const [acted, setActed] = useState<ReadonlySet<string>>(() => new Set())

  const isPos = (pos: string, f: 'F' | 'D' | 'G'): boolean => {
    const isG = pos === 'G', isD = pos === 'D' || pos === 'LD' || pos === 'RD'
    return f === 'G' ? isG : f === 'D' ? isD : (!isG && !isD)
  }
  const tracked = finds.filter((f) => f.shortlisted).length
  const waiting = finds.filter((f) => !f.shortlisted && !acted.has(f.playerId))
  const list = waiting
    .filter((f) => posFilter === 'ALL' || isPos(f.position, posFilter))
    .sort((a, b) => (GRADE_ORDER[a.grade] ?? 9) - (GRADE_ORDER[b.grade] ?? 9) || b.potentialStars - a.potentialStars || a.name.localeCompare(b.name))
  const index = Math.max(0, list.findIndex((f) => f.playerId === selected))
  const current = list[index]
  const move = (delta: number): void => {
    const next = list[Math.max(0, Math.min(list.length - 1, index + delta))]
    if (next) setSelected(next.playerId)
  }
  const act = (action: TriageAction, pid: string): void => {
    // Whatever the call, the next report comes up.
    setSelected(list[index + 1]?.playerId ?? list[index - 1]?.playerId ?? null)
    setActed((s) => new Set(s).add(pid))
    void onTriage(action, pid)
  }

  // Keyboard: one key per decision. Ignored while typing in a field.
  const live = useRef({ current, act, move, nav })
  live.current = { current, act, move, nav }
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const { current: cur, act: doAct, move: doMove, nav: n } = live.current
      const k = e.key.toLowerCase()
      if (k === 'arrowright' || k === 'arrowdown') { e.preventDefault(); doMove(1) }
      else if (k === 'arrowleft' || k === 'arrowup') { e.preventDefault(); doMove(-1) }
      else if (!cur) return
      else if (k === 's') { e.preventDefault(); doAct('shortlist', cur.playerId) }
      else if (k === 'l') { e.preventDefault(); doAct('rescout', cur.playerId) }
      else if (k === 'p') { e.preventDefault(); doAct('pass', cur.playerId) }
      else if (k === 'enter') { e.preventDefault(); n.navigate('player', { playerId: cur.playerId }) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const out = supply?.secondLooks ?? []
  const supplyNote = supply
    ? supply.filing === 0
      ? 'None of your scouts is on a brief that turns up new names.'
      : `${supply.filing} of your ${supply.scouts} scout${supply.scouts === 1 ? '' : 's'} ${supply.filing === 1 ? 'is' : 'are'} looking for names; the department files up to ${supply.perWeek} report${supply.perWeek === 1 ? '' : 's'} a week and holds the rest while ${DESK_LIMIT} are waiting.`
    : ''

  return (
    <div className="stack" style={{ gap: 'var(--sp-3)' }}>
      {/* The queue: a strip, not a table. */}
      <div className="panel" style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <div style={{ flex: 'none' }}>
          <div style={{ fontWeight: 800, fontSize: 15 }} data-testid="reports-waiting">{waiting.length} waiting</div>
          <div className="muted" style={{ fontSize: 11 }}>{tracked} shortlisted · {dismissedCount} passed</div>
        </div>
        <span style={{ width: 1, alignSelf: 'stretch', background: 'var(--line)' }} />
        <div className="row" style={{ gap: 4, flex: 'none' }}>
          {(['ALL', 'F', 'D', 'G'] as const).map((p) => (
            <button key={p} className={`chip${posFilter === p ? ' chip-accent' : ''}`} style={{ cursor: 'pointer', border: 'none', fontSize: 11 }} onClick={() => setPosFilter(p)}>{p}</button>
          ))}
        </div>
        <div className="row" role="listbox" aria-label="Reports waiting" style={{ gap: 6, flex: 1, minWidth: 0, overflowX: 'auto', paddingBottom: 2 }}>
          {list.map((f) => {
            const on = current?.playerId === f.playerId
            return (
              <button
                key={f.playerId} type="button" role="option" aria-selected={on} onClick={() => setSelected(f.playerId)}
                title={`${f.name} · ${f.position} · ${f.age} · ${f.teamAbbr}`}
                style={{
                  flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', padding: '4px 10px', borderRadius: 14,
                  border: `1px solid ${on ? 'var(--accent)' : 'var(--line)'}`, background: on ? 'rgba(var(--accent-rgb, 108,92,231), 0.16)' : 'var(--bg1)',
                  color: 'var(--text)', fontSize: 12.5, fontWeight: on ? 700 : 500,
                }}
              >
                <span style={{ fontWeight: 900, color: REC_COLOR[f.grade] }}>{f.grade}</span>
                {f.name.split(' ').slice(-1)[0]}
                <span className="muted" style={{ fontSize: 11 }}>{f.position}</span>
              </button>
            )
          })}
          {list.length === 0 && <span className="muted small">{waiting.length > 0 ? 'Nothing waiting at this position.' : 'The desk is clear.'}</span>}
        </div>
      </div>

      {current ? (
        <>
          <ReportSheet find={current} />
          <div className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              className="btn btn-primary" title="On your Shortlist his file stops going stale and your scouts keep him at the front of their day"
              onClick={() => act('shortlist', current.playerId)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 14, padding: '9px 16px' }}
            ><Icon size={16}><Icons.Star /></Icon> Shortlist him<Key k="S" /></button>
            <button
              className="btn" title="Send your best-fit scout back. The report leaves the desk and comes back when he has a closer read."
              onClick={() => act('rescout', current.playerId)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 14, padding: '9px 16px' }}
            ><Icon size={16}><Icons.Scouting /></Icon> Take another look<Key k="L" /></button>
            <button className="btn btn-ghost" style={{ color: 'var(--danger, #d8584f)', fontSize: 14, padding: '9px 16px' }} onClick={() => act('pass', current.playerId)}>Pass<Key k="P" /></button>
            <span className="muted" style={{ fontSize: 12.5, marginLeft: 8 }}>Report {index + 1} of {list.length}</span>
            <button className="btn btn-ghost btn-sm" disabled={index === 0} onClick={() => move(-1)} aria-label="Previous report">←</button>
            <button className="btn btn-ghost btn-sm" disabled={index >= list.length - 1} onClick={() => move(1)} aria-label="Next report">→</button>
            <button className="btn btn-ghost" style={{ marginLeft: 'auto' }} onClick={() => nav.navigate('player', { playerId: current.playerId })}>Full profile<Key k="Enter" /></button>
          </div>
        </>
      ) : (
        <div className="panel" style={{ padding: 'var(--sp-5)', textAlign: 'center' }}>
          <div style={{ marginBottom: 8 }}><Icon size={24} color="var(--muted)"><Icons.Scouting /></Icon></div>
          <div style={{ fontFamily: 'var(--display)', fontSize: 17, fontWeight: 700, marginBottom: 6 }}>{waiting.length > 0 ? 'Nothing waiting at this position' : 'No reports waiting for your call'}</div>
          <div className="muted" style={{ fontSize: 14, lineHeight: 1.6, maxWidth: 640, margin: '0 auto' }}>
            {supply && supply.filing === 0
              ? <>Point a scout at a league, a nation or the draft class under <b>Scouts &amp; Coverage</b> and his reports arrive here.</>
              : <>New reports come in once a week, with the scouting digest in your inbox.</>}
          </div>
        </div>
      )}

      <div className="muted" style={{ fontSize: 12, display: 'flex', gap: 14, flexWrap: 'wrap' }}>
        <span>{supplyNote}</span>
        {out.length > 0 && (
          <span data-testid="second-looks">
            Out for a second look: {out.map((o, i) => (
              <span key={o.playerId}>{i > 0 ? ', ' : ''}<PlayerLink playerId={o.playerId} name={o.name} /> ({o.dueInDays <= 0 ? 'due back this week' : `${o.dueInDays} day${o.dueInDays === 1 ? '' : 's'}`})</span>
            ))}
          </span>
        )}
      </div>
    </div>
  )
}

/* ── Players: the whole-database search (C3) ───────────────────────────────── */

const POS_CHIPS: Array<{ key: string; label: string }> = [
  { key: 'F', label: 'F' }, { key: 'C', label: 'C' }, { key: 'W', label: 'W' },
  { key: 'D', label: 'D' }, { key: 'G', label: 'G' },
]
const CONTRACT_CHIPS: Array<{ key: 'signed' | 'expiring' | 'freeAgent' | 'unsigned'; label: string }> = [
  { key: 'signed', label: 'Under contract' },
  { key: 'expiring', label: 'Expiring' },
  { key: 'freeAgent', label: 'Free agent' },
  { key: 'unsigned', label: 'Unsigned junior' },
]
const SORTS: Array<{ key: SortKey; label: string }> = [
  { key: 'potential', label: 'Potential (our read)' },
  { key: 'current', label: 'Current ability' },
  { key: 'points', label: 'Points this season' },
  { key: 'knowledge', label: 'How well we know him' },
  { key: 'age', label: 'Age' },
  { key: 'salary', label: 'Salary' },
  { key: 'name', label: 'Name' },
]

const READ_COLOR: Record<PlayerReadBand, string> = {
  exact: 'var(--success)',
  strong: 'var(--success)',
  partial: 'var(--accent, #f5b301)',
  glimpse: 'var(--amber, #f59e0b)',
  unscouted: 'var(--muted)',
}

function Chip({ on, label, onClick, title }: { on: boolean; label: string; onClick: () => void; title?: string }): JSX.Element {
  return (
    <button type="button" title={title} className={`chip${on ? ' chip-accent' : ''}`}
      style={{ cursor: 'pointer', border: 'none', fontSize: 11 }} onClick={onClick}>{label}</button>
  )
}

function NumField({ label, value, onChange, width = 62, placeholder }: {
  label: string; value: string; onChange: (v: string) => void; width?: number; placeholder?: string
}): JSX.Element {
  return (
    <label className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      {label}
      <input
        value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} inputMode="numeric"
        style={{ width, padding: '3px 6px', fontSize: 12, background: 'var(--bg0)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 4 }}
      />
    </label>
  )
}

/** The last search, kept across navigation: open a profile, come back, and the
 *  filters are where you left them. `nonce` is the last preset applied, so a
 *  back-navigation onto the same route params does not re-apply it. */
let lastSearch: { filters: SearchFilters; page: number; origin?: SearchOrigin; nonce?: number } = { filters: DEFAULT_FILTERS, page: 0 }
/** The Shortlist keeps its own filters between visits. Your own men can be on it. */
const SHORTLIST_FILTERS: SearchFilters = { ...DEFAULT_FILTERS, excludeOwn: false }
let lastShortlist: { filters: SearchFilters; page: number; origin?: SearchOrigin } = { filters: SHORTLIST_FILTERS, page: 0 }

const ARCHETYPE_OPTIONS = (Object.keys(ARCHETYPE_META) as Archetype[]).map((k) => ({ key: k, label: ARCHETYPE_META[k].label }))
const archetypeLabel = (k: string): string => ARCHETYPE_META[k as Archetype]?.label ?? k

function safeStorage(): KeyValueStore | undefined {
  try { return window.localStorage } catch { return undefined }
}

const INPUT_STYLE: React.CSSProperties = { padding: '3px 6px', fontSize: 12, background: 'var(--bg0)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 4 }
const SEP = <span style={{ width: 1, height: 16, background: 'var(--line)' }} />

/**
 * The Players tab. Previously a pre-answered "Acquisition Targets" list sorted by
 * value; now a query tool over the whole database that obeys the fog — an
 * unscouted player shows a dash where his grades would be, and the footer says
 * out loud how much of the result set you are actually able to judge.
 */
function PlayerSearchTab({ onToggleWatch, shortlist }: {
  onToggleWatch: (playerId: string) => void
  /** The Shortlist tab: the same search, filters and table, over the players the
   *  GM shortlisted or pinned, with the report's grade and a way off the list. */
  shortlist?: { finds: ScoutFindView[]; onUntrack: (playerId: string) => void }
}): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const preset = shortlist ? undefined : nav.params.searchPreset
  const baseFilters = shortlist ? SHORTLIST_FILTERS : DEFAULT_FILTERS
  const findById = useMemo(() => new Map((shortlist?.finds ?? []).map((x) => [x.playerId, x])), [shortlist?.finds])
  // A fresh preset (a new "See more" click) replaces the filters; anything else
  // restores the last search.
  const [init] = useState(() => {
    if (preset && preset.nonce !== lastSearch.nonce) {
      lastSearch = { filters: preset.filters, page: 0, ...(preset.origin ? { origin: preset.origin } : {}), nonce: preset.nonce }
    }
    return shortlist ? lastShortlist : lastSearch
  })
  const [f, setF] = useState<SearchFilters>(init.filters)
  const [origin, setOrigin] = useState<SearchOrigin | undefined>(init.origin)
  const [page, setPage] = useState(init.page)
  const [view, setView] = useState<PlayerSearchView | null>(null)
  const [busy, setBusy] = useState(false)
  const [more, setMore] = useState(() => moreFilterCount(init.filters) > 0)
  const [needs, setNeeds] = useState<NeedCriteriaView[] | null>(null)
  const [saved, setSaved] = useState<SavedSearch[]>([])
  const [saveName, setSaveName] = useState('')
  const version = useUiStore((s) => s.version)

  // Re-apply when a NEW preset arrives while the tab is already mounted.
  useEffect(() => {
    if (!preset || preset.nonce === lastSearch.nonce) return
    lastSearch = { filters: preset.filters, page: 0, ...(preset.origin ? { origin: preset.origin } : {}), nonce: preset.nonce }
    setF(preset.filters); setOrigin(preset.origin); setPage(0)
  }, [preset])

  useEffect(() => {
    if (shortlist) { lastShortlist = { filters: f, page }; return }
    const next: typeof lastSearch = { filters: f, page }
    if (origin) next.origin = origin
    if (lastSearch.nonce !== undefined) next.nonce = lastSearch.nonce
    lastSearch = next
  }, [f, page, origin, shortlist])

  /** Change filters (and go back to page one). */
  const set = (patch: Partial<SearchFilters>): void => { setF((x) => ({ ...x, ...patch })); setPage(0) }

  // "Fills a need" needs the needs board's criteria — fetched once, on demand.
  useEffect(() => {
    if (!f.fillsNeed || needs) return
    void client.getOffseasonNeeds().then((r) => {
      if (r.type === 'offseasonNeeds') setNeeds(r.needs.needs.flatMap((n) => (n.criteria ? [n.criteria] : [])))
    })
  }, [f.fillsNeed, needs, client])

  const careerKey = view?.careerKey
  useEffect(() => {
    if (careerKey) setSaved(loadSavedSearches(safeStorage(), careerKey))
  }, [careerKey])

  const query = useMemo<PlayerSearchQuery>(
    () => ({ ...filtersToQuery(f, needs ?? []), ...(shortlist ? { shortlistOnly: true } : {}), offset: page * 60, limit: 60 }),
    [f, needs, page, !!shortlist],
  )
  // The serialized query IS the dependency — every filter feeds into it.
  // `version` is the global refresh bus: pinning a player has to re-run the search.
  const key = JSON.stringify(query) + `|${version}`
  const latest = useRef(query)
  latest.current = query

  useEffect(() => {
    let live = true
    setBusy(true)
    // Debounced: the name box fires this on every keystroke, and on an imported
    // 11k-player world each query is a full scan in the worker. 160ms is under
    // the threshold where a filter feels laggy and well over a typing burst.
    const t = setTimeout(() => {
      void client.searchPlayers(latest.current).then((r) => {
        if (!live) return
        if (r.type === 'playerSearch') setView(r.playerSearch)
        setBusy(false)
      })
    }, 160)
    return () => { live = false; clearTimeout(t) }
  }, [key, client])

  const toggleIn = <T,>(arr: T[], v: T): T[] => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v])
  const reset = (): void => { setF(baseFilters); setOrigin(undefined); setPage(0) }
  const saveCurrent = (): void => {
    const name = saveName.trim()
    if (!careerKey || !name) return
    setSaved(storeSavedSearch(safeStorage(), careerKey, saved, { name, filters: f }))
    toast(`Saved "${name}".`, 'success')
    setSaveName('')
  }

  const chips = useMemo(() => filterChips(f, archetypeLabel), [f])
  const attrCols = useMemo(() => [...new Set(liveAttrRules(f).map((r) => r.key))], [f])
  const total = view?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / 60))
  const moreCount = moreFilterCount(f)
  const unread = view?.attrUnread ?? 0

  /** A clickable column header — click to sort by it, click again to flip. */
  const SortTh = ({ col, num, children }: {
    col: SortKey; num?: boolean; children: React.ReactNode
  }): JSX.Element => (
    <th
      className={`sortable${num ? ' num' : ''}`}
      onClick={() => set(f.sort === col ? { desc: !f.desc } : { sort: col, desc: col !== 'name' && col !== 'age' })}
      title={`Sort by ${col}`}
    >
      {children}{f.sort === col ? (f.desc ? ' ▼' : ' ▲') : ''}
    </th>
  )

  const field = (label: string, k: keyof SearchFilters, width = 48, placeholder = 'any'): JSX.Element => (
    <NumField label={label} value={f[k] as string} onChange={(v) => set({ [k]: v } as Partial<SearchFilters>)} placeholder={placeholder} width={width} />
  )

  return (
    <div className="stack">
      <Panel title={shortlist ? 'Shortlist' : 'Player Search'}>
        {shortlist ? (
          <p className="muted small" style={{ marginTop: -4, marginBottom: 10 }}>
            The reports you chose to pursue and the players you pinned, with every filter and sort the search has.
          </p>
        ) : (
        <p className="muted small" style={{ marginTop: -4, marginBottom: 10 }}>
          Every player in the database, on your terms. What you can <i>judge</i> is another matter:
          ability and ceiling are your department&apos;s read, so a player nobody has watched comes
          back as a name, an age and a scoresheet.
        </p>
        )}

        {/* Applied filters as removable chips; a search opened from a need says so. */}
        {(origin || chips.length > 0) && (
          <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 'var(--sp-2)', padding: '6px 8px', background: 'var(--bg2)', border: '1px solid var(--line)', borderRadius: 'var(--radius-sm)' }}>
            {origin && (
              <span className="small" style={{ fontWeight: 700, marginRight: 4 }}>
                From your need: {origin.label}
              </span>
            )}
            {chips.map((c) => (
              <button key={c.id} type="button" className="chip chip-accent" title="Remove this filter"
                style={{ cursor: 'pointer', border: 'none', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                onClick={() => set(c.clear(f))}>
                {c.label} <span aria-hidden style={{ opacity: 0.7 }}>×</span>
              </button>
            ))}
            <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={reset}>Clear all</button>
          </div>
        )}

        {/* Row 1 — name + positions + age */}
        <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap', alignItems: 'center', marginBottom: 'var(--sp-2)' }}>
          <input
            value={f.text} onChange={(e) => set({ text: e.target.value })} placeholder="Search by name…"
            style={{ ...INPUT_STYLE, minWidth: 210, padding: '5px 9px' }}
          />
          {SEP}
          {POS_CHIPS.map((p) => (
            <Chip key={p.key} on={f.positions.includes(p.key)} label={p.label} onClick={() => set({ positions: toggleIn(f.positions, p.key) })} />
          ))}
          {SEP}
          {field('Age', 'ageMin', 52)}
          {field('to', 'ageMax', 52)}
          <label className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            Shoots
            <select className="select" value={f.hand} onChange={(e) => set({ hand: e.target.value })} style={{ fontSize: 12 }}>
              <option value="">Any</option><option value="L">Left</option><option value="R">Right</option>
            </select>
          </label>
        </div>

        {/* Row 2 — league / nation / contract */}
        <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap', alignItems: 'center', marginBottom: 'var(--sp-2)' }}>
          <label className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            League
            <select className="select" value={f.league} onChange={(e) => set({ league: e.target.value })} style={{ fontSize: 12, maxWidth: 150 }}>
              <option value="">Any league</option>
              {(view?.facets.leagues ?? []).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </label>
          <label className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            Nation
            <select className="select" value={f.nation} onChange={(e) => set({ nation: e.target.value })} style={{ fontSize: 12, maxWidth: 150 }}>
              <option value="">Any nation</option>
              {(view?.facets.nations ?? []).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          {SEP}
          {CONTRACT_CHIPS.map((c) => (
            <Chip key={c.key} on={f.contracts.includes(c.key)} label={c.label} onClick={() => set({ contracts: toggleIn(f.contracts, c.key) })} />
          ))}
          {field('Cap hit ≤ $M', 'maxSalary', 54)}
        </div>

        {/* Row 3 — our-read filters + sort */}
        <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap', alignItems: 'center' }}>
          {field('Min potential ★', 'minPot', 46)}
          {field('Min current ★', 'minCur', 46)}
          <Chip on={f.scoutedOnly} label="Scouted only" title="Hide players we have no real read on" onClick={() => set({ scoutedOnly: !f.scoutedOnly })} />
          <Chip on={f.watchedOnly} label="Pinned only" onClick={() => set({ watchedOnly: !f.watchedOnly })} />
          <Chip on={f.draftOnly} label="Draft eligible" onClick={() => set({ draftOnly: !f.draftOnly })} />
          <Chip on={f.excludeOwn} label="Exclude my org" onClick={() => set({ excludeOwn: !f.excludeOwn })} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMore((m) => !m)} aria-expanded={more}>
            {more ? '▾' : '▸'} More filters{moreCount > 0 ? ` (${moreCount})` : ''}
          </button>
          <label className="small muted" style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            Sort
            <select className="select" value={f.sort} onChange={(e) => set({ sort: e.target.value as SortKey })} style={{ fontSize: 12 }}>
              {SORTS.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
          </label>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => set({ desc: !f.desc })}>{f.desc ? '▼ High to low' : '▲ Low to high'}</button>
        </div>

        {more && (
          <div className="stack" style={{ gap: 'var(--sp-2)', marginTop: 'var(--sp-2)', paddingTop: 'var(--sp-2)', borderTop: '1px solid var(--line)' }}>
            {/* Production + contract */}
            <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap', alignItems: 'center' }}>
              {field('GP', 'gpMin', 44, 'min')}{field('to', 'gpMax', 44, 'max')}
              {field('Pts', 'ptsMin', 44, 'min')}{field('to', 'ptsMax', 44, 'max')}
              {SEP}
              {field('Years left ≤', 'yearsLeftMax', 36)}
              <label className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                At expiry
                <select className="select" value={f.expiry} onChange={(e) => set({ expiry: e.target.value as SearchFilters['expiry'] })} style={{ fontSize: 12 }}>
                  <option value="">Any</option><option value="RFA">RFA</option><option value="UFA">UFA</option>
                </select>
              </label>
            </div>
            {/* Status + build */}
            <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap', alignItems: 'center' }}>
              <Chip on={f.tradeAvailable} label="Trade available" title="On the trade block, or a man his club would move: a seller's veterans, anyone's spare parts" onClick={() => set({ tradeAvailable: !f.tradeAvailable })} />
              <Chip on={f.health === 'healthy'} label="Healthy" onClick={() => set({ health: f.health === 'healthy' ? '' : 'healthy' })} />
              <Chip on={f.health === 'injured'} label="Injured" onClick={() => set({ health: f.health === 'injured' ? '' : 'injured' })} />
              <Chip on={f.waiverExempt} label="Waiver exempt" title="Can go to the farm without clearing waivers" onClick={() => set({ waiverExempt: !f.waiverExempt })} />
              <Chip on={f.fillsNeed} label="Fills a need" title="Answers a hole on next season's roster: position, shot and the bar a normal club sets there" onClick={() => set({ fillsNeed: !f.fillsNeed })} />
              {SEP}
              {field('Height cm', 'heightMin', 44, 'min')}{field('to', 'heightMax', 44, 'max')}
              {field('Weight kg', 'weightMin', 44, 'min')}{field('to', 'weightMax', 44, 'max')}
            </div>
            {/* Archetype */}
            <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="small muted">Type</span>
              {ARCHETYPE_OPTIONS.map((a) => (
                <Chip key={a.key} on={f.archetypes.includes(a.key)} label={a.label}
                  title="Only players your scouts know well enough to type" onClick={() => set({ archetypes: toggleIn(f.archetypes, a.key) })} />
              ))}
            </div>
            {/* Attribute builder */}
            <div className="stack" style={{ gap: 6 }}>
              <div className="small muted">Attributes <span style={{ opacity: 0.8 }}>· 1–20, as the profile shows them; starred estimates count, unscouted players drop out</span></div>
              {f.attrs.map((r, i) => (
                <div key={i} className="row" style={{ gap: 6, alignItems: 'center' }}>
                  <span className="small muted" style={{ width: 30 }}>{i > 0 ? 'and' : ''}</span>
                  <select className="select" value={r.key} style={{ fontSize: 12, width: 190, padding: '4px 6px' }}
                    onChange={(e) => set({ attrs: f.attrs.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)) })}>
                    {ATTRIBUTE_GROUPS.map((g) => (
                      <optgroup key={g.group} label={g.group}>
                        {g.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </optgroup>
                    ))}
                  </select>
                  <select className="select" value={r.op} style={{ fontSize: 12, width: 56, padding: '4px 6px' }}
                    onChange={(e) => set({ attrs: f.attrs.map((x, j) => (j === i ? { ...x, op: e.target.value as AttrRule['op'] } : x)) })}>
                    <option value="gte">≥</option><option value="lte">≤</option>
                  </select>
                  <input value={r.value} inputMode="numeric" placeholder="1–20" style={{ ...INPUT_STYLE, width: 48 }}
                    onChange={(e) => set({ attrs: f.attrs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} />
                  <button type="button" className="btn btn-ghost btn-sm" aria-label="Remove attribute filter"
                    onClick={() => set({ attrs: f.attrs.filter((_, j) => j !== i) })}>×</button>
                </div>
              ))}
              <div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => set({ attrs: [...f.attrs, { key: 'speed', op: 'gte', value: '' }] })}>
                  + Add attribute
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Saved searches (per save) */}
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 'var(--sp-2)', paddingTop: 'var(--sp-2)', borderTop: '1px solid var(--line)' }}>
          <span className="small muted">Saved searches</span>
          {saved.length === 0 && <span className="small muted" style={{ opacity: 0.7 }}>none yet</span>}
          {saved.map((s) => (
            <span key={s.name} className="chip" style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 0, padding: 0 }}>
              <button type="button" style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: '2px 4px 2px 8px', fontSize: 11 }}
                title="Run this search" onClick={() => { setF(s.filters); setOrigin(undefined); setPage(0); setMore(moreFilterCount(s.filters) > 0) }}>{s.name}</button>
              <button type="button" aria-label={`Delete saved search ${s.name}`} title="Delete" style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: '2px 8px 2px 2px', fontSize: 11 }}
                onClick={() => { if (careerKey) setSaved(deleteSavedSearch(safeStorage(), careerKey, saved, s.name)) }}>×</button>
            </span>
          ))}
          <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 6, alignItems: 'center' }}>
            <input value={saveName} onChange={(e) => setSaveName(e.target.value)} placeholder="Name this search"
              style={{ ...INPUT_STYLE, width: 150 }}
              onKeyDown={(e) => { if (e.key === 'Enter') saveCurrent() }} />
            <button type="button" className="btn btn-sm" disabled={!saveName.trim() || !careerKey} onClick={saveCurrent}>Save search</button>
          </span>
        </div>
      </Panel>

      <Panel title={shortlist ? `On your shortlist${view ? ` (${total.toLocaleString()})` : ''}` : `Results${view ? ` — ${total.toLocaleString()} match${total === 1 ? '' : 'es'}` : ''}`}>
        {view && !shortlist && <p className="muted small" style={{ marginTop: -4, marginBottom: 8 }}>{view.fogNote}</p>}
        {unread > 0 && (
          <p className="muted small" style={{ marginTop: -4, marginBottom: 8 }}>
            {unread.toLocaleString()} more {unread === 1 ? 'player fits' : 'players fit'} the other filters, but nobody has scouted {unread === 1 ? 'him' : 'them'}, so the attribute filter leaves {unread === 1 ? 'him' : 'them'} out.
          </p>
        )}
        {busy && !view && <p className="muted small">Searching the database…</p>}
        {view && view.rows.length === 0 && (
          <p className="muted small">
            {shortlist && chips.length === 0
              ? <>Nobody yet. Hit <b>Shortlist him</b> on a report under Reports, or pin a player with the eye, and he lands here.</>
              : 'Nothing matches. Loosen a filter.'}
          </p>
        )}
        {view && view.rows.length > 0 && (
          <>
            <div className="table-wrap" style={{ maxHeight: 520, overflowY: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th></th>
                    {shortlist && <th title="The grade on our scout's report">Gr</th>}
                    <SortTh col="name">Player</SortTh>
                    <th className="num">{col('Pos')}</th>
                    <SortTh col="age" num>Age</SortTh>
                    <th className="num">Sh</th>
                    <th>{col('Club')}</th><th>Lge</th><th>{col('Contract')}</th>
                    <SortTh col="salary" num>Cap hit</SortTh>
                    <th className="num" title="Games played this season — public information">{col('GP')}</th>
                    <th className="num">{col('G')}</th><th className="num">{col('A')}</th>
                    <SortTh col="points" num>P</SortTh>
                    {f.archetypes.length > 0 && <th>{col('Type')}</th>}
                    {attrCols.map((k) => <th key={k} className="num" title={`${attrLabel(k)}: your scouts' read`}>{attrAbbr(k)}</th>)}
                    <SortTh col="current">Current</SortTh>
                    <SortTh col="potential">Potential</SortTh>
                    <SortTh col="knowledge">Our read</SortTh>
                    {shortlist && <th>Scout</th>}
                    {shortlist && <th></th>}
                  </tr>
                </thead>
                <tbody>
                  {view.rows.map((r) => (
                    <tr key={r.playerId} style={(r.onWatching ?? r.watched) ? { background: 'rgba(245,179,1,0.06)' } : undefined}>
                      <td className="num">
                        <button
                          className="btn btn-ghost btn-sm" style={{ padding: '0 5px', color: (r.onWatching ?? r.watched) ? 'var(--accent, #f5b301)' : 'var(--muted)' }}
                          title={(r.onWatching ?? r.watched) ? 'On your Watching list. Click to stop watching' : 'Watch him: on your list, no limit, no scout time'}
                          onClick={() => onToggleWatch(r.playerId)}
                         aria-label={(r.onWatching ?? r.watched) ? 'Stop watching' : 'Watch him'}
                        ><Icon size={16}>{(r.onWatching ?? r.watched) ? <Icons.Watch weight="fill" /> : <Icons.Watch />}</Icon></button>
                      </td>
                      {shortlist && (() => { const g = findById.get(r.playerId)?.grade; return <td style={{ fontWeight: 800, color: g ? REC_COLOR[g] : 'var(--muted)' }}>{g ?? '—'}</td> })()}
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          {r.nationality && <FlagIcon nationality={r.nationality} size={15} />}
                          <PlayerLink playerId={r.playerId} name={r.name} />
                          {r.draftEligible && <span className="chip" style={{ fontSize: 9 }}>Draft</span>}
                        </span>
                      </td>
                      <td className="num muted">{r.position}</td>
                      <td className="num muted">{r.age}</td>
                      <td className="num muted">{r.handedness}</td>
                      <td className="muted small">{r.teamAbbr}</td>
                      <td className="muted small">{r.leagueAbbr ?? '—'}</td>
                      <td className="muted small">{r.contractLabel}</td>
                      <td className="num small">{r.salary > 0 ? fmtMoney(r.salary) : '—'}</td>
                      <td className="num muted small">{r.gp || '—'}</td>
                      <td className="num muted small">{r.gp ? r.goals : '—'}</td>
                      <td className="num muted small">{r.gp ? r.assists : '—'}</td>
                      <td className="num small" style={{ fontWeight: 700 }}>{r.gp ? r.points : '—'}</td>
                      {f.archetypes.length > 0 && <td className="muted small">{r.archetype ?? '—'}</td>}
                      {attrCols.map((k) => <td key={k} className="num small" style={{ fontWeight: 600 }}>{r.attrs?.[k] ?? '—'}</td>)}
                      <td><ReadStars value={r.currentStars} /></td>
                      <td><ReadStars value={r.potentialStars} accent /></td>
                      <td className="small" style={{ color: READ_COLOR[r.read] }} title={`${r.knowledge}% knowledge`}>{r.readLabel}</td>
                      {shortlist && <td className="muted small">{findById.get(r.playerId)?.scoutName ?? '—'}</td>}
                      {shortlist && (
                        <td className="num">
                          {findById.get(r.playerId)?.shortlisted && (
                            <button className="btn btn-ghost btn-sm" title="Take him off the shortlist" aria-label="Take him off the shortlist" onClick={() => shortlist.onUntrack(r.playerId)}>✕</button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center', marginTop: 'var(--sp-2)' }}>
              <button type="button" className="btn btn-sm" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>← Previous</button>
              <span className="muted small">Page {page + 1} of {pages}</span>
              <button type="button" className="btn btn-sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Next →</button>
              <span className="muted small" style={{ marginLeft: 'auto' }}>
                The eye puts him on your Watching list (no limit, no scout time) · right-click to pin him for your scouts.
              </span>
            </div>
          </>
        )}
      </Panel>
    </div>
  )
}

/* ── per-player "Scout" picker (assign a scout to one player) ───────────────── */

/* ── Assignments: focus-first deployment ─────────────────────────────── */

/** A scouting objective. Scouts get assigned TO a focus (not the other way round). */
interface FocusDef {
  key: string
  target: ScoutTarget
  icon: AppIcon
  label: string
  desc: string
  /** Nation the focus maps to (drives specialist fit), if any. */
  nation?: string
  /** Age band a scout inherits when assigned to this focus. */
  band: ScoutFocus
}

/** Stable key so a scout's current target maps onto exactly one focus card. */
function focusKey(t: ScoutTarget): string {
  switch (t.kind) {
    case 'nation': return `nation:${t.nation}`
    case 'competition': return `comp:${t.competitionId}`
    case 'team': return `team:${t.teamId}`
    case 'division': return `div:${t.divisionId}`
    case 'player': return `player:${t.playerId}`
    default: return t.kind
  }
}

/** How well a scout fits a focus — specialists shine on their nation, generalists
 *  are better spent on the utility briefs. Higher = better fit. */
function focusFit(scout: ScoutCardView, focus: FocusDef): number {
  let s = scout.rating + (scout.judgment ?? 60) * 0.25
  if (focus.nation) {
    if (scout.specialtyNation === focus.nation) s += 55
    else if (scout.specialtyNation) s -= 6
  } else if (scout.specialtyNation) {
    s -= 6
  }
  return s
}

/** Ranked scout picker — pick a well-fitting scout to add to a focus. */
function AssignScoutPicker({ focus, candidates, onAssign }: {
  focus: FocusDef
  /** All scouts NOT already on this focus, with their current focus label. */
  candidates: Array<{ scout: ScoutCardView; currentLabel: string }>
  onAssign: (scoutId: string) => void
}): JSX.Element {
  const [open, setOpen] = useState(false)
  const ranked = [...candidates].sort((a, b) => focusFit(b.scout, focus) - focusFit(a.scout, focus))
  const best = ranked.length > 0 ? focusFit(ranked[0]!.scout, focus) : 0
  return (
    <span style={{ position: 'relative' }}>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen((o) => !o)}>＋ Assign scout</button>
      {open && (
        <div style={{
          position: 'absolute', left: 0, top: '100%', zIndex: 60, marginTop: 4,
          background: 'var(--bg2)', border: '1px solid var(--line)', borderRadius: 6,
          minWidth: 280, maxHeight: 340, overflowY: 'auto', boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
        }}>
          <div className="muted small" style={{ padding: '7px 12px 3px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>
            Best fit for {focus.label}
          </div>
          {ranked.length === 0 && <div className="muted small" style={{ padding: '6px 12px 10px' }}>Every scout is already on this focus.</div>}
          {ranked.map(({ scout, currentLabel }, i) => {
            const isBest = i === 0 && focusFit(scout, focus) >= best && (focus.nation ? scout.specialtyNation === focus.nation : true)
            return (
              <button
                key={scout.scoutId}
                type="button"
                className="btn-ghost"
                style={{ display: 'block', width: '100%', textAlign: 'left', padding: '6px 12px' }}
                onClick={() => { onAssign(scout.scoutId); setOpen(false) }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  {scout.specialtyNation && <FlagIcon nationality={scout.specialtyNation} size={12} />}
                  <span style={{ fontWeight: 600, fontSize: 13 }}>{scout.name}</span>
                  <span className="muted small">({scout.rating})</span>
                  {isBest && <span className="chip" style={{ fontSize: 9, background: 'rgba(52,211,153,0.18)', border: '1px solid var(--success)', color: 'var(--success)', marginLeft: 'auto' }}>Best fit</span>}
                </div>
                <div className="muted" style={{ fontSize: 11 }}>
                  {scout.specialtyNation ? `${scout.specialtyNation} specialist` : 'Generalist'} · currently: {currentLabel}
                </div>
              </button>
            )
          })}
        </div>
      )}
    </span>
  )
}

const FOCUS_BAND_LABEL: Record<ScoutFocus, string> = { youth: 'U23', senior: 'Senior', all: 'All ages' }

function FocusCard({ focus, assigned, candidates, onAssign }: {
  focus: FocusDef
  assigned: ScoutCardView[]
  candidates: Array<{ scout: ScoutCardView; currentLabel: string }>
  onAssign: (scoutId: string, focus: FocusDef) => void
}): JSX.Element {
  const coverage = assigned.reduce((s, c) => s + c.coverage, 0)
  return (
    <div className="panel" style={{ background: 'var(--bg2)', padding: 'var(--sp-3)' }}>
      <div className="row-between" style={{ alignItems: 'flex-start', gap: 'var(--sp-3)' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 14, display: 'flex', alignItems: 'center', gap: 7 }}>
            <Icon size={16}><focus.icon /></Icon>
            {focus.nation && <FlagIcon nationality={focus.nation} size={14} />}
            {focus.label}
            <span className="chip" style={{ fontSize: 9 }}>{FOCUS_BAND_LABEL[focus.band]}</span>
          </div>
          <div className="muted small" style={{ marginTop: 2 }}>{focus.desc}</div>
        </div>
        <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
          <div style={{ fontWeight: 800, fontSize: 18, color: assigned.length ? 'var(--accent, #f5b301)' : 'var(--muted)' }}>{assigned.length}</div>
          <div className="muted small">{assigned.length === 1 ? 'scout' : 'scouts'}{coverage > 0 ? ` · ~${coverage}` : ''}</div>
        </div>
      </div>

      {assigned.length > 0 && (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 'var(--sp-2)' }}>
          {assigned.map((s) => (
            <span key={s.scoutId} className="chip" style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              {s.specialtyNation && <FlagIcon nationality={s.specialtyNation} size={11} />}
              <ScoutLink scoutId={s.scoutId} name={s.name} />
              <span className="muted">({s.rating})</span>
            </span>
          ))}
        </div>
      )}

      <div style={{ marginTop: 'var(--sp-2)' }}>
        <AssignScoutPicker focus={focus} candidates={candidates} onAssign={(id) => onAssign(id, focus)} />
      </div>
    </div>
  )
}

function RecruitmentFocusTab({ data, onAssign, onAutoAssign, scoutCardProps }: {
  data: ScoutingView
  onAssign: (scoutId: string, focus: FocusDef) => void
  onAutoAssign: () => void
  scoutCardProps: {
    onAssign: (scoutId: string, target: ScoutTarget, focus: ScoutFocus, positionFilter: PosFilter, minPotentialStars: number) => void
    onFire: (scoutId: string) => void
  }
}): JSX.Element {
  const [advanced, setAdvanced] = useState(false)
  const [extra, setExtra] = useState<FocusDef[]>([])
  const [adding, setAdding] = useState(false)

  // Canonical objectives — always offered even with zero scouts on them.
  const canonical: FocusDef[] = [
    ...(data.hasDraftClass ? [{ key: 'draftClass', target: { kind: 'draftClass' as const }, icon: Icons.Draft, label: 'Draft Class', desc: "Scout this year's draft-eligible prospects", band: 'youth' as ScoutFocus }] : []),
    { key: 'nextOpponent', target: { kind: 'nextOpponent' }, icon: Icons.Rivalry, label: 'Next Opponent', desc: data.nextOpponentName ? `Advance-scout ${data.nextOpponentName}` : 'Advance-scout your next game', band: 'all' },
    { key: 'ownProspects', target: { kind: 'ownProspects' }, icon: Icons.Home, label: 'Our Players & Prospects', desc: 'Keep internal reads current for lineup & development calls', band: 'all' },
    { key: 'freeAgents', target: { kind: 'freeAgents' }, icon: Icons.Briefcase, label: 'Free Agents', desc: 'Track available UFAs/RFAs on the market', band: 'senior' },
  ]

  // Derive a focus for any scout on a nation/league/team not already listed.
  const derived: FocusDef[] = []
  for (const s of data.scouts) {
    const key = focusKey(s.target)
    if (canonical.some((f) => f.key === key) || extra.some((f) => f.key === key) || derived.some((f) => f.key === key)) continue
    if (s.target.kind === 'nation' || s.target.kind === 'competition' || s.target.kind === 'team' || s.target.kind === 'division' || s.target.kind === 'player') {
      derived.push({
        key, target: s.target,
        icon: s.target.kind === 'nation' ? Icons.Globe : s.target.kind === 'player' ? Icons.Person : Icons.Trophy,
        label: s.assignmentLabel, desc: `Deep coverage — ${s.assignmentLabel}`,
        ...(s.focusNation ? { nation: s.focusNation } : {}), band: s.focus,
      })
    }
  }

  const focuses = [...canonical, ...derived, ...extra]
  const assignedFor = (f: FocusDef): ScoutCardView[] => data.scouts.filter((s) => focusKey(s.target) === f.key)
  const candidatesFor = (f: FocusDef): Array<{ scout: ScoutCardView; currentLabel: string }> =>
    data.scouts.filter((s) => focusKey(s.target) !== f.key).map((s) => ({ scout: s, currentLabel: s.assignmentLabel }))

  // "New focus" — add a nation or league objective, then assign scouts to it.
  const addFocus = (target: ScoutTarget, nation: string | undefined, label: string): void => {
    const key = focusKey(target)
    if (!focuses.some((f) => f.key === key)) {
      setExtra((prev) => [...prev, { key, target, icon: target.kind === 'nation' ? Icons.Globe : Icons.Trophy, label, desc: `Deep coverage — ${label}`, ...(nation ? { nation } : {}), band: 'all' }])
    }
    setAdding(false)
  }

  const idle = data.scouts.length - data.activeScouts

  return (
    <div className="stack">
      <Panel title={`Assignments — ${data.scouts.length} scout${data.scouts.length === 1 ? '' : 's'} (${data.maxScouts} cap)`}>
        <div className="row-between" style={{ marginTop: -4, marginBottom: 10, gap: 'var(--sp-3)', alignItems: 'flex-start' }}>
          <p className="muted small" style={{ margin: 0, flex: 1 }}>
            Pick an objective and drop well-fitting scouts on it — no need to micromanage each one.
            The <b>Chief Scout</b> can deploy the whole department for you.{idle > 0 ? ` ${idle} scout${idle === 1 ? '' : 's'} idle.` : ''} Hire more under Staff → Job Market.
          </p>
          <button
            className="btn btn-sm"
            onClick={onAutoAssign}
            title="Chief Scout auto-assigns every scout: specialists to their region, the rest across the draft class, free agents, next opponent and your own prospects"
            style={{ whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Icon size={14}><Icons.Settings /></Icon> Chief Scout: auto-assign all
          </button>
        </div>

        <div className="grid grid-2" style={{ gap: 'var(--sp-3)' }}>
          {focuses.map((f) => (
            <FocusCard key={f.key} focus={f} assigned={assignedFor(f)} candidates={candidatesFor(f)} onAssign={onAssign} />
          ))}
        </div>

        {/* New focus: target a specific nation / league */}
        <div style={{ marginTop: 'var(--sp-3)', paddingTop: 'var(--sp-3)', borderTop: '1px solid var(--line)' }}>
          {adding ? (
            <div className="row" style={{ gap: 'var(--sp-3)', alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="small muted">Target a region or league:</span>
              <div style={{ minWidth: 240 }}>
                <NewFocusDropdown data={data} onPick={addFocus} />
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdding(false)}>Cancel</button>
            </div>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdding(true)}>＋ New focus (region / league)</button>
          )}
        </div>
      </Panel>

      {/* Advanced: per-scout briefs (position/min-star/age fine-tuning) */}
      <Panel title="Advanced — per-scout briefs">
        <div className="row-between" style={{ marginTop: -4, marginBottom: advanced ? 10 : 0, alignItems: 'center' }}>
          <p className="muted small" style={{ margin: 0 }}>Fine-tune an individual scout's age band, position brief and minimum potential to flag.</p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAdvanced((a) => !a)}>{advanced ? 'Hide' : 'Show'}</button>
        </div>
        {advanced && (
          <div className="stack" style={{ gap: 'var(--sp-2)' }}>
            {data.scouts.map((scout) => (
              <ScoutCard
                key={scout.scoutId}
                scout={scout}
                view={data}
                canFire={data.scouts.length > 1}
                defaultExpanded
                onAssign={(id, target, focus, pos, minPot) => scoutCardProps.onAssign(id, target, focus, pos, minPot)}
                onFire={(id) => scoutCardProps.onFire(id)}
              />
            ))}
          </div>
        )}
      </Panel>
    </div>
  )
}

/** Compact region/league selector for creating a new focus. */
function NewFocusDropdown({ data, onPick }: {
  data: ScoutingView
  onPick: (target: ScoutTarget, nation: string | undefined, label: string) => void
}): JSX.Element {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const match = (label: string): boolean => q === '' || label.toLowerCase().includes(q)
  const nations = data.nations.filter((n) => match(n.label))
  const competitions = data.competitions.filter((c) => match(c.label))
  return (
    <div style={{ position: 'relative', background: 'var(--bg2)', border: '1px solid var(--line)', borderRadius: 6, maxHeight: 300, overflowY: 'auto', minWidth: 240 }}>
      <input
        autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter regions & leagues…"
        style={{ position: 'sticky', top: 0, width: '100%', boxSizing: 'border-box', padding: '7px 10px', background: 'var(--bg0)', border: 'none', borderBottom: '1px solid var(--line)', color: 'var(--text)', fontSize: 12 }}
      />
      {nations.length > 0 && <div className="muted small" style={{ padding: '6px 10px 2px', fontWeight: 700 }}>REGIONS</div>}
      {nations.map((n) => (
        <button key={`n-${n.id}`} type="button" className="btn-ghost" style={{ display: 'block', width: '100%', textAlign: 'left', padding: '5px 12px', fontSize: 13 }}
          onClick={() => onPick({ kind: 'nation', nation: n.id }, n.id, n.label)}>{n.label}</button>
      ))}
      {competitions.length > 0 && <div className="muted small" style={{ padding: '6px 10px 2px', fontWeight: 700 }}>LEAGUES</div>}
      {competitions.map((c) => (
        <button key={`c-${c.id}`} type="button" className="btn-ghost" style={{ display: 'block', width: '100%', textAlign: 'left', padding: '5px 12px', fontSize: 13 }}
          onClick={() => onPick({ kind: 'competition', competitionId: c.id }, undefined, c.label)}>{c.label}</button>
      ))}
      {nations.length + competitions.length === 0 && <div className="muted small" style={{ padding: '8px 12px' }}>No match.</div>}
    </div>
  )
}

/**
 * The globe, with the department's beats down its right-hand side. The globe on
 * its own left half the panel empty and gave the user nothing to click; this
 * pairs it with the ranked list and wires the two together — pick a beat and the
 * world spins round to it.
 */
function CoverageGlobePanel({ data }: { data: ScoutingView }): JSX.Element {
  const [focus, setFocus] = useState<string | null>(null)
  const nations = buildGlobeNations(data)
  const covered = nations.filter((n) => n.covered).sort((a, b) => b.knowledge - a.knowledge)
  const dark = nations
    .filter((n) => !n.covered && n.youthCount > 0)
    .sort((a, b) => b.youthCount * (100 - b.knowledge) - a.youthCount * (100 - a.knowledge))
    .slice(0, 6)

  const Row = ({ n, blind }: { n: GlobeNation; blind?: boolean }): JSX.Element => (
    <button
      type="button"
      className="btn-ghost"
      style={{ display: 'block', width: '100%', textAlign: 'left', padding: '5px 8px', borderRadius: 5 }}
      title="Spin the globe to this country"
      onClick={() => setFocus(n.nation)}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
        <FlagIcon nationality={n.nation} size={13} />
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.nation}</span>
        <span style={{ fontWeight: 700, color: blind ? 'var(--danger, #d8584f)' : n.knowledge >= 50 ? 'var(--success)' : 'var(--accent, #f5b301)' }}>
          {n.knowledge}%
        </span>
      </div>
      <div className="muted" style={{ fontSize: 10 }}>
        {blind
          ? `${n.youthCount.toLocaleString()} draft-age players, nobody watching`
          : n.scoutNames.length
            ? n.scoutNames.length > 3
              ? `${n.scoutNames.slice(0, 3).join(', ')} and ${n.scoutNames.length - 3} more`
              : n.scoutNames.join(', ')
            : 'passive knowledge only'}
      </div>
    </button>
  )

  return (
    <div style={{ display: 'flex', gap: 'var(--sp-3)', alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 520px', minWidth: 380 }}>
        <ScoutGlobe nations={nations} homeNation="North America" focusNation={focus} onPick={setFocus} height={430} />
      </div>
      <div style={{ flex: '0 1 300px', minWidth: 250, maxHeight: 430, display: 'flex', flexDirection: 'column' }}>
        <Panel title="Where your eyes are" className="globe-eyes">
          {covered.length === 0
            ? <p className="muted small" style={{ margin: 0 }}>Nobody is deployed anywhere. Every country on that globe is dark.</p>
            : covered.map((n) => <Row key={n.nation} n={n} />)}
          {dark.length > 0 && (
            <>
              <div className="muted" style={{ fontSize: 10, letterSpacing: 0.6, textTransform: 'uppercase', margin: '12px 0 4px' }}>
                Blind spots
              </div>
              {dark.map((n) => <Row key={n.nation} n={n} blind />)}
            </>
          )}
        </Panel>
      </div>
    </div>
  )
}

/* ── main screen ───────────────────────────────────────────────────────────── */

export type FmTab = 'overview' | 'centre' | 'shortlist' | 'players' | 'focus'

/** Last scouting response, valid for the ui-store `version` it was fetched at. */
let scoutingViewCache: { version: number; res: WorkerResponse } | null = null

const TAB_TITLE: Record<FmTab, string> = {
  overview: 'Recruitment — Desk',
  centre: 'Recruitment — Reports',
  shortlist: 'Recruitment — Shortlist',
  players: 'Recruitment — Search',
  focus: 'Recruitment — Scouts & Coverage',
}

export function ScoutingScreen({ tab }: { tab: FmTab }): JSX.Element {
  const client = useClient()
  const { data, loading, error, refetch } = useScreenData<ScoutingView>(
    async () => {
      // All five sidebar tabs render from this one view, and switching tabs
      // remounts the screen (App keys the route wrapper by nav.screen) — so
      // without a cache every tab click re-asked the worker to rebuild the
      // whole scouting world. `version` is the global refresh bus: it bumps on
      // any world mutation (continue/advance/assignments/trades), so a hit can
      // only return exactly what an identical refetch would.
      const version = useUiStore.getState().version
      if (scoutingViewCache && scoutingViewCache.version === version) return scoutingViewCache.res
      const res = await client.getScouting()
      if (res.type === 'scouting') scoutingViewCache = { version, res }
      return res
    },
    (r) => (r.type === 'scouting' ? r.scouting : null)
  )

  const handleAssign = async (scoutId: string, target: ScoutTarget, focus: ScoutFocus, positionFilter: PosFilter, minPotentialStars: number): Promise<void> => {
    try {
      const res = await client.assignScout(scoutId, target, focus, positionFilter, minPotentialStars)
      if (res.type === 'error') { toast(res.message, 'error') } else { bumpRefresh(); refetch() }
    } catch (e) {
      toast(`Scout assignment failed: ${e instanceof Error ? e.message : String(e)}`, 'error')
    }
  }
  const handleAutoAssign = async (): Promise<void> => {
    try {
      const res = await client.autoAssignScouts()
      if (res.type === 'error') { toast(res.message, 'error') } else { toast('Chief Scout deployed the department.', 'success'); bumpRefresh(); refetch() }
    } catch (e) {
      toast(`Auto-assign failed: ${e instanceof Error ? e.message : String(e)}`, 'error')
    }
  }
  const handleFire = async (scoutId: string): Promise<void> => {
    const res = await client.fireScout(scoutId)
    if (res.type === 'error') { toast(res.message, 'error') } else { bumpRefresh(); refetch() }
  }
  const handleToggleWatch = async (playerId: string): Promise<void> => {
    const res = await client.toggleWatchPlayer(playerId)
    if (res.type === 'error') { toast(res.message, 'error') } else { bumpRefresh(); refetch() }
  }
  /** The search's eye: stash on Watching (uncapped), not a pin. */
  const handleToggleWatching = async (playerId: string): Promise<void> => {
    const res = await client.toggleWatching(playerId)
    if (res.type === 'error') { toast(res.message, 'error') } else { bumpRefresh(); refetch() }
  }
  const handleWatchNote = async (playerId: string, note: string): Promise<void> => {
    const res = await client.setWatchNote(playerId, note)
    if (res.type === 'error') { toast(res.message, 'error') } else { bumpRefresh(); refetch() }
  }

  return (
    <section className="stack">
      <ScreenHeader title={TAB_TITLE[tab]} />
      <ScreenStateNotices loading={loading} error={error} empty={!data} emptyText="No scouting data." />

      {data && tab === 'overview' && <DeskTab data={data} />}

      {data && tab === 'shortlist' && (
        <div className="stack">
          {/* Stash-and-check: the list opens on what changed since you looked. */}
          <WatchingPanel />
          <details>
          <summary className="muted small" style={{ cursor: 'pointer', padding: '4px 2px' }}>Search and filter your list with every column</summary>
          <PlayerSearchTab
            onToggleWatch={(pid) => { void handleToggleWatching(pid) }}
            shortlist={{
              finds: data.recommendations,
              onUntrack: async (pid) => {
                const res = await client.unshortlistProspect(pid)
                if (res.type === 'error') toast(res.message, 'error'); else { bumpRefresh(); refetch() }
              },
            }}
          />
          </details>
          {data.watchList.length > 0 && (
            <details>
              <summary className="muted small" style={{ cursor: 'pointer', padding: '4px 2px' }}>Your pins: notes and how the read is coming along ({data.watchList.length}/{data.watchCap})</summary>
              <WatchListPanel
                data={data}
                onUnwatch={(pid) => { void handleToggleWatch(pid) }}
                onNote={(pid, note) => { void handleWatchNote(pid, note) }}
              />
            </details>
          )}
        </div>
      )}

      {data && tab === 'centre' && (
        <ReportsTab
          finds={data.recommendations}
          dismissedCount={data.dismissedCount ?? 0}
          supply={data.reportSupply}
          onTriage={async (action, playerId) => {
            const res = await (
              action === 'shortlist' ? client.shortlistProspect(playerId)
              : action === 'unshortlist' ? client.unshortlistProspect(playerId)
              : action === 'pass' ? client.dismissProspect(playerId)
              : client.rescoutProspect(playerId)
            )
            if (res.type === 'error') { toast(res.message, 'error') } else {
              if (action === 'rescout') toast('Scout sent back. His report returns when he has a closer read.', 'success')
              bumpRefresh(); refetch()
            }
          }}
        />
      )}

      {data && tab === 'players' && (
        <PlayerSearchTab
          onToggleWatch={(pid) => { void handleToggleWatching(pid) }}
        />
      )}

      {data && tab === 'focus' && (
        <div className="stack">
          <CoverageGlobePanel data={data} />
          <details>
            <summary className="muted small" style={{ cursor: 'pointer', padding: '4px 2px' }}>Coverage tables by nation and league</summary>
            <div className="grid grid-2" style={{ gap: 'var(--sp-4)', marginTop: 'var(--sp-2)' }}>
              <CoverageTable title="Coverage by Nation" rows={data.nationCoverage} />
              <CoverageTable title="Coverage by League" rows={data.leagueCoverage} />
            </div>
          </details>
        </div>
      )}

      {data && tab === 'focus' && (
        <RecruitmentFocusTab
          data={data}
          onAssign={(scoutId, focus) => { void handleAssign(scoutId, focus.target, focus.band, 'any', 0) }}
          onAutoAssign={() => { void handleAutoAssign() }}
          scoutCardProps={{
            onAssign: (id, target, focus, pos, minPot) => { void handleAssign(id, target, focus, pos, minPot) },
            onFire: (id) => { void handleFire(id) },
          }}
        />
      )}

      {data && tab === 'focus' && (
        <ScoutTripsPanel
          data={data}
          onBook={(scoutId, opt) => { void (async () => {
            const res = await client.bookScoutTrip(scoutId, opt.event, opt.competitionId)
            if (res.type === 'error') { toast(res.message, 'error'); return }
            const who = data.scouts.find((s) => s.scoutId === scoutId)?.name ?? ''
            toast(t('scoutTrips.bookedToast', { scout: who, event: opt.label }), 'success')
            bumpRefresh(); refetch()
          })() }}
          onCancel={(scoutId) => { void (async () => {
            const res = await client.cancelScoutTrip(scoutId)
            if (res.type === 'error') toast(res.message, 'error'); else { bumpRefresh(); refetch() }
          })() }}
        />
      )}

    </section>
  )
}
