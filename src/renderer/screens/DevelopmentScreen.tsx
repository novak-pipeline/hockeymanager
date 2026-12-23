/**
 * DevelopmentScreen — FM-style Development Center: the org's young / high-upside
 * players across the NHL roster and the AHL affiliate, with a current/potential
 * star read, projection tier and a plain-English development note. Read-only.
 */
import { useMemo, useState } from 'react'
import { PotentialStars, StarRating } from '../components/Stars'
import type { DevelopmentCenterView, DevelopmentRow } from '../../worker/protocol'
import type { PracticeFocus } from '../../engine/league/practice'
import { PlayerLink, useNav } from '../components/NavContext'
import { PlayerFace } from '../components/PlayerFace'
import { ProgressTable } from '../components/ProgressTable'
import { Notice, Panel, ScreenHeader } from '../components/ui'
import { useClient, useScreenData } from '../hooks/useSim'
import { toast } from '../components/store'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { t } from '../i18n'

/** Stable empty array so the sort hooks do not see a new identity each render. */
const EMPTY_ROWS: DevelopmentRow[] = []

/** Shared prospect columns — the two tables differ only in where the man skates. */
function prospectCols(opts: { where: boolean; devFocus: boolean; growth?: Map<string, number>; rights?: boolean }) {
  return sortColumns<DevelopmentRow>()([
    ...(opts.rights
      ? [{ key: 'orgRank', label: '#', align: 'right', value: (r: DevelopmentRow) => r.orgRank ?? null, title: 'Where he sits in your system, best first' } as const]
      : []),
    { key: 'name', label: 'Player', value: (r) => r.name },
    { key: 'position', label: 'Pos', value: (r) => r.position, align: 'right' },
    { key: 'age', label: 'Age', value: (r) => r.age, align: 'right' },
    opts.where
      ? { key: 'location', label: 'Where', value: (r) => r.location } as const
      : { key: 'location', label: 'Club', value: (r) => r.clubAbbrev ?? null } as const,
    { key: 'currentStars', label: 'Current', value: (r) => r.currentStars },
    { key: 'potentialStars', label: 'Potential', value: (r) => r.potentialStars },
    { key: 'tier', label: 'Projection', value: (r) => r.upside, title: 'Ceiling role — sorts by remaining upside' },
    ...(opts.devFocus
      ? [
          { key: 'focus', label: 'Dev focus', value: (r: DevelopmentRow) => r.focus ?? null } as const,
          {
            key: 'growth',
            label: 'Season',
            align: 'right',
            value: (r: DevelopmentRow) => opts.growth?.get(r.playerId) ?? null,
            title: 'Ability gained or lost so far this season — the payoff, shown next to the lever that drives it',
          } as const,
        ]
      : []),
    // The rights list trades the long development note for the contract columns,
    // so the offer button stays on screen. The note is on his profile.
    ...(opts.rights
      ? [
          { key: 'adviceLabel', label: 'Staff say', value: (r: DevelopmentRow) => r.adviceLabel ?? null } as const,
          { key: 'rightsYear', label: 'Rights run out', value: (r: DevelopmentRow) => r.rightsYear ?? null } as const,
        ]
      : [{ key: 'note', label: 'Development', value: (r: DevelopmentRow) => (r.outlook ? OUTLOOK_RANK[r.outlook.kind] : null), title: 'Where this summer is heading if his season goes on like this' } as const]),
  ])
}

/** #174: the individual-development-focus options offered on a prospect. */
const FOCUS_OPTIONS: Array<{ value: PracticeFocus; label: string }> = [
  { value: 'offense', label: 'Offense' },
  { value: 'defense', label: 'Defense' },
  { value: 'skating', label: 'Skating' },
  { value: 'physical', label: 'Physical' },
  { value: 'goaltending', label: 'Goaltending' },
]

/** Half-step stars out of 5: current = solid ability, potential = outlined ceiling. */
function Stars(props: { value: number; muted?: boolean }): JSX.Element {
  return props.muted
    ? <StarRating value={props.value} />
    : <PotentialStars stars={props.value} />
}

const OUTLOOK_COLOR: Record<NonNullable<DevelopmentRow['outlook']>['kind'], string> = {
  stall: 'var(--danger)', behind: 'var(--amber, #f59e0b)', track: 'var(--text)', leap: 'var(--success)', capped: 'var(--muted)',
}
const OUTLOOK_RANK = { leap: 4, track: 3, behind: 2, stall: 1, capped: 0 } as const

/** Where his summer is heading and the lever behind it (devPath.ts developmentOutlook). */
function outlookLine(o: NonNullable<DevelopmentRow['outlook']>): string {
  return t((o.kind === 'track' || o.kind === 'capped' ? `outlook.${o.kind}` : `outlook.${o.kind}.${o.reason}`) as 'outlook.track')
}

function tierColor(tier: DevelopmentRow['tier']): string {
  switch (tier) {
    case 'Star':
    case 'Prospect':
      return 'var(--accent, #f5b301)'
    case 'Key':
      return 'var(--violet, #8b5cf6)'
    case 'Core':
      return 'var(--success)'
    default:
      return 'var(--muted)'
  }
}

export function DevelopmentScreen(props: { teamId?: string } = {}): JSX.Element {
  const client = useClient()
  const nav = useNav()
  // User-club scoped; teamId accepted for future per-team use.
  void props.teamId
  const { data, loading, error, refetch } = useScreenData<DevelopmentCenterView>(
    () => client.getDevelopment(),
    (r) => (r.type === 'development' ? r.development : null)
  )

  const [tab, setTab] = useState<'prospects' | 'system' | 'progress'>(nav.params.tab === 'system' ? 'system' : 'prospects')
  const [busy, setBusy] = useState(false)
  // Arriving from a mail means one thing: who still needs a contract.
  const [rightsFilter, setRightsFilter] = useState<'all' | 'unsigned' | 'final'>(nav.params.tab === 'system' ? 'unsigned' : 'all')

  // The U23 progress rows carry season ability change; index them so the
  // prospects table can show — and sort by — each man's payoff beside his focus.
  const growthById = useMemo(
    () => new Map((data?.progress ?? []).map((g) => [g.playerId, g.overallDelta])),
    [data],
  )
  // Sort state lives above the early returns — hooks cannot hide behind a guard.
  const prospectCols_rows = useMemo(
    () => prospectCols({ where: true, devFocus: true, growth: growthById }),
    [growthById],
  )
  const prospectCols_system = useMemo(() => prospectCols({ where: false, devFocus: false, rights: true }), [])
  const systemRows = useMemo(() => {
    const all = data?.systemElsewhere ?? EMPTY_ROWS
    // A veteran abroad has rights on paper and no first contract to sign.
    if (rightsFilter === 'unsigned') return all.filter((r) => r.advice)
    if (rightsFilter === 'final') return all.filter((r) => r.advice && r.rightsFinal)
    return all
  }, [data, rightsFilter])
  const rowsSort = useTableSort(data?.rows ?? EMPTY_ROWS, prospectCols_rows, { key: null })
  const systemSort = useTableSort(systemRows, prospectCols_system, { key: 'rightsYear', dir: 'asc' })

  async function setFocus(playerId: string, focus: PracticeFocus | null): Promise<void> {
    if (busy) return
    setBusy(true)
    try { await client.setPlayerFocusDrill(playerId, focus); refetch() } finally { setBusy(false) }
  }
  async function setAgm(r: DevelopmentRow): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const res = await client.setProspectLeftUnsigned(r.playerId, !!r.agmSigns)
      if (res.type !== 'error') refetch()
    } finally { setBusy(false) }
  }
  async function recommendAll(): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const r = await client.recommendPlayerFocuses()
      if (r.type !== 'error') { toast('Development plans set across the whole system — big club, farm and your junior prospects.', 'success'); refetch() }
    } finally { setBusy(false) }
  }

  if (error) return <Notice kind="warn">{error}</Notice>
  if (loading && !data) return <Notice kind="info">Loading development centre…</Notice>
  if (!data) return <Notice kind="info">No development data.</Notice>
  const d = data

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.development')} help="development">
        <span className="muted small">
          {d.count} prospects tracked · {d.highCeiling} high-ceiling · set the big-club roster on the Roster screen
        </span>
      </ScreenHeader>

      <div className="row" style={{ gap: 'var(--sp-2)' }}>
        <button type="button" className={`btn btn-sm${tab === 'prospects' ? ' btn-primary' : ''}`} aria-pressed={tab === 'prospects'} onClick={() => setTab('prospects')}>Prospects</button>
        <button type="button" className={`btn btn-sm${tab === 'system' ? ' btn-primary' : ''}`} aria-pressed={tab === 'system'} onClick={() => setTab('system')}>In Your System ({d.systemElsewhere.length})</button>
        <button type="button" className={`btn btn-sm${tab === 'progress' ? ' btn-primary' : ''}`} aria-pressed={tab === 'progress'} onClick={() => setTab('progress')}>U23 Progress</button>
      </div>

      {tab === 'progress' && (
        <Panel title="U23 Progress — season ability & ceiling change">
          <div className="muted small" style={{ marginBottom: 8 }}>
            How your under-23 organisation players have developed this season (biggest risers first).
          </div>
          <ProgressTable rows={d.progress} />
        </Panel>
      )}

      {(d.farmDeals?.length ?? 0) > 0 && (
        <Panel title="Farm deals running out">
          <div className="stack" style={{ gap: 4 }}>
            {d.farmDeals!.map((r) => (
              <div key={r.playerId} className="row-between small">
                <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                  <PlayerLink playerId={r.playerId} name={r.name} />
                  <span className="muted">{r.position} · {r.age}</span>
                  <span className="chip" style={{ fontSize: 10 }}>{r.rights}</span>
                </span>
                <span className="chip chip-warn">{r.when}</span>
              </div>
            ))}
          </div>
        </Panel>
      )}
      {tab === 'prospects' && (
      <Panel title="Prospects (Big Club + Farm)">
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
          <span className="muted small">Set an individual development focus per prospect — it biases his growth and follows him to the farm or junior.</span>
          <button className="btn btn-sm" disabled={busy} onClick={() => void recommendAll()}>Auto-set plans</button>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <SortHeaders columns={prospectCols_rows} sortKey={rowsSort.sortKey} dir={rowsSort.dir} onSort={rowsSort.sortBy} />
              </tr>
            </thead>
            <tbody>
              {rowsSort.sorted.map((r) => (
                <tr key={r.playerId}>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <PlayerFace faceId={r.faceId !== undefined ? String(r.faceId) : undefined} name={r.name} size={22} />
                      <PlayerLink playerId={r.playerId} name={r.name} />
                      {r.archetype && <span className="squad-arch" title={r.archetype.descriptors.join(' · ') || r.archetype.label}>{r.archetype.label}</span>}
                    </span>
                  </td>
                  <td className="num muted">{r.position}</td>
                  <td className="num muted">{r.age}</td>
                  <td>
                    <span
                      className="chip"
                      style={{ fontSize: 10, background: r.location === 'AHL' ? 'var(--surface-2, #2a2a3a)' : undefined }}
                    >
                      {r.location === 'NHL' ? 'Pro' : r.location === 'AHL' ? 'Farm' : r.location}
                    </span>
                  </td>
                  <td><Stars value={r.currentStars} muted /></td>
                  <td><Stars value={r.potentialStars} /></td>
                  <td style={{ color: tierColor(r.tier), fontWeight: 600, fontSize: 12 }}>{r.projection}</td>
                  <td>
                    <select className="select" style={{ fontSize: 11 }} value={r.focus ?? ''} disabled={busy}
                      onChange={(e) => void setFocus(r.playerId, e.target.value === '' ? null : (e.target.value as PracticeFocus))}>
                      <option value="">— Default —</option>
                      {FOCUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </td>
                  <td className="num">
                    {(() => {
                      // Gap #6 payoff receipt: this growth was already computed for
                      // the U23 Progress tab — one click away from the focus control
                      // that drives it, so a GM set a focus and never saw whether it
                      // paid. Same view object, joined by id; no engine change.
                      const g = growthById.get(r.playerId)
                      if (g === undefined) return <span className="muted">—</span>
                      const color = g > 0 ? 'var(--success)' : g < 0 ? 'var(--danger)' : 'var(--muted)'
                      return <span style={{ color, fontWeight: 600 }}>{g > 0 ? `+${g}` : g === 0 ? '–' : g}</span>
                    })()}
                  </td>
                  <td className="small">
                    {r.outlook ? (
                      <div data-outlook={r.outlook.kind} title={r.note}>
                        <div style={{ color: OUTLOOK_COLOR[r.outlook.kind], fontWeight: 600 }}>{outlookLine(r.outlook)}</div>
                        {r.outlook.clubGames > 0 && <div className="muted" style={{ fontSize: 11 }}>{t('outlook.games', { n: r.outlook.games, of: r.outlook.clubGames })}</div>}
                      </div>
                    ) : <span className="muted">{r.note}</span>}
                  </td>
                </tr>
              ))}
              {d.rows.length === 0 && (
                <tr><td colSpan={10} className="muted" style={{ textAlign: 'center', padding: 'var(--sp-4)' }}>No prospects in the system.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
      )}

      {tab === 'system' && (
      <Panel title="In Your System — rights held, playing elsewhere">
        <div className="muted small" style={{ marginBottom: 8 }}>
          Players whose rights your club holds but who skate outside your own rosters: junior, college,
          Europe, or unattached with no club at all. Nobody here signs unless you sign him. Unsigned, a man stays
          where he is until the date runs out, and then the rights are gone. Tell the AGM to close a man and he
          will, one at a time.
        </div>
        <div className="row" style={{ gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
          {([
            ['unsigned', `Unsigned (${d.systemElsewhere.filter((r) => r.advice).length})`],
            ['final', `Last year on rights (${d.systemElsewhere.filter((r) => r.advice && r.rightsFinal).length})`],
            ['all', `Everyone (${d.systemElsewhere.length})`],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" className={`btn btn-sm${rightsFilter === id ? ' btn-primary' : ''}`} onClick={() => setRightsFilter(id)}>{label}</button>
          ))}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <SortHeaders columns={prospectCols_system} sortKey={systemSort.sortKey} dir={systemSort.dir} onSort={systemSort.sortBy} />
                <th />
              </tr>
            </thead>
            <tbody>
              {systemSort.sorted.map((r) => (
                <tr key={r.playerId}>
                  <td className="num muted">{r.orgRank ?? '—'}</td>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <PlayerFace faceId={r.faceId !== undefined ? String(r.faceId) : undefined} name={r.name} size={22} />
                      <PlayerLink playerId={r.playerId} name={r.name} />
                      {r.archetype && <span className="squad-arch" title={r.archetype.descriptors.join(' · ') || r.archetype.label}>{r.archetype.label}</span>}
                    </span>
                  </td>
                  <td className="num muted">{r.position}</td>
                  <td className="num muted">{r.age}</td>
                  <td className="muted small">{r.clubAbbrev ?? '—'}{r.collegeClass !== undefined && <span className="chip" style={{ fontSize: 9, marginLeft: 6 }} title={t(`college.class.${Math.min(4, Math.max(1, r.collegeClass))}` as 'college.class.1')}>{t(`college.short.${Math.min(4, Math.max(1, r.collegeClass))}` as 'college.short.1')}</span>}</td>
                  <td><Stars value={r.currentStars} muted /></td>
                  <td><Stars value={r.potentialStars} /></td>
                  <td style={{ color: tierColor(r.tier), fontWeight: 600, fontSize: 12 }}>{r.projection}</td>
                  <td className="small" title={r.adviceLine}>{r.adviceLabel ?? '—'}</td>
                  <td className="small" style={r.rightsFinal ? { color: 'var(--warning, #e08a3c)', fontWeight: 600 } : undefined}>{r.rightsLine ?? 'Signed'}</td>
                  <td>
                    {r.rightsLine && (
                      <span style={{ display: 'inline-flex', gap: 4 }}>
                        <button
                          type="button" className="btn btn-sm" disabled={!r.signable} title={r.signReason}
                          onClick={() => nav.navigate('negotiation', { playerId: r.playerId })}
                        >
                          Offer deal
                        </button>
                        <button
                          type="button" className={`btn btn-sm${r.agmSigns ? ' btn-primary' : ' btn-ghost'}`} disabled={busy}
                          title={r.agmSigns ? 'Your AGM closes him before the rights run out. Click to take him back.' : 'Off. Click to have your AGM close this man before his rights run out.'}
                          onClick={() => void setAgm(r)}
                        >
                          {r.agmSigns ? 'AGM on it' : 'Give to AGM'}
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {d.systemElsewhere.length > 0 && systemRows.length === 0 && (
                <tr><td colSpan={12} className="muted" style={{ textAlign: 'center', padding: 'var(--sp-4)' }}>Nobody on this list. Everyone in the system has a contract or time on his rights.</td></tr>
              )}
              {d.systemElsewhere.length === 0 && (
                <tr><td colSpan={12} className="muted" style={{ textAlign: 'center', padding: 'var(--sp-4)' }}>No rights-held players outside your big-club and farm rosters yet — they'll appear here as you draft.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
      )}
    </section>
  )
}
