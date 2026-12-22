/**
 * DynamicsScreen — FM-style squad dynamics: cohesion/atmosphere/leadership,
 * a hierarchy pyramid, social groups, and a happiness grid. Read-only.
 */
import type { TeamDynamicsView, DynamicsPlayerView, DynamicsBar, DynamicsSocialGroup } from '../../worker/protocol'
import { PlayerLink, useNav } from '../components/NavContext'
import { PlayerFace } from '../components/PlayerFace'
import { Notice, Panel, ScreenHeader } from '../components/ui'
import { moraleWord, moraleColor } from '../components/format'
import { useClient, useScreenData } from '../hooks/useSim'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { t } from '../i18n'
import { col } from '../i18n/columns'

const TIER_RANK: Record<DynamicsPlayerView['tier'], number> = {
  leader: 3, highlyInfluential: 2, influential: 1, other: 0,
}

const HAPPINESS_COLS = sortColumns<DynamicsPlayerView>()([
  { key: 'name', label: 'Player', value: (p) => p.name },
  { key: 'position', label: 'Pos', value: (p) => p.position, align: 'right' },
  { key: 'tier', label: 'Standing', value: (p) => TIER_RANK[p.tier] ?? 0, title: 'How much weight he carries in the room' },
  { key: 'personality', label: 'Personality', value: (p) => p.personality },
  { key: 'morale', label: 'Morale', value: (p) => p.morale, initialDir: 'asc', title: 'The unhappy men first' },
])

/** Stable identity so the sort hook is not handed a new array each render. */
const NO_HAPPINESS: DynamicsPlayerView[] = []

function barColor(v: number): string {
  if (v >= 62) return 'var(--success)'
  if (v >= 45) return 'var(--amber, #f59e0b)'
  return 'var(--danger)'
}

function StatBar({ title, bar }: { title: string; bar: DynamicsBar }): JSX.Element {
  const color = barColor(bar.value)
  return (
    <div className="panel" style={{ padding: 'var(--sp-3) var(--sp-4)' }}>
      <div className="field-label">{title}</div>
      <div style={{ fontWeight: 800, fontSize: 16, color, margin: '2px 0 6px' }}>{bar.label}</div>
      <div className="meter" style={{ height: 6 }}>
        <div className="meter-fill" style={{ width: `${bar.value}%`, background: color }} />
      </div>
      {(bar.drivers ?? []).length > 0 && (
        <ul style={{ margin: '8px 0 0', padding: 0, listStyle: 'none' }}>
          {bar.drivers!.map((d, i) => (
            <li key={i} className="muted small" style={{ fontSize: 11, lineHeight: 1.45, display: 'flex', gap: 6 }}>
              <span style={{ color, flexShrink: 0 }}>•</span>
              <span>{d}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** A player chip used in the hierarchy pyramid + social groups. */
function PlayerChip({ p }: { p: DynamicsPlayerView }): JSX.Element {
  return (
    <div
      style={{
        display: 'flex', alignItems: 'center', gap: 6,
        background: 'var(--bg2)', border: '1px solid var(--line)',
        borderRadius: 'var(--radius-sm)', padding: '4px 8px', minWidth: 0,
      }}
      title={`${p.personality} · influence ${p.influence}`}
    >
      <PlayerFace faceId={p.faceId} name={p.name} size={22} />
      <div style={{ minWidth: 0 }}>
        <PlayerLink playerId={p.playerId} name={p.name} className="small" />
        <div className="muted" style={{ fontSize: 9 }}>{p.personality}</div>
      </div>
    </div>
  )
}

function PyramidTier({ label, color, players }: { label: string; color: string; players: DynamicsPlayerView[] }): JSX.Element | null {
  if (players.length === 0) return null
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 1, color }}>{label}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
        {players.map((p) => <PlayerChip key={p.playerId} p={p} />)}
      </div>
    </div>
  )
}

function SocialGroup({ title, players }: { title: string; players: DynamicsPlayerView[] }): JSX.Element | null {
  if (players.length === 0) return null
  return (
    <div>
      <div className="field-label" style={{ marginBottom: 6 }}>{title} · {players.length}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {players.map((p) => <PlayerChip key={p.playerId} p={p} />)}
      </div>
    </div>
  )
}

/** Playtest #20: a rich social-group card — who, their standing in the room,
 *  and the sim effect the group actually rides. */
function SocialGroupCard({ g }: { g: DynamicsSocialGroup }): JSX.Element {
  return (
    <div className="panel" style={{ padding: 'var(--sp-3) var(--sp-4)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6 }}>
        <div className="field-label" style={{ marginBottom: 0 }}>{g.title} · {g.members.length}</div>
        <span className="small" style={{ color: moraleColor(g.avgMorale), fontWeight: 700, fontSize: 11 }}>
          {moraleWord(g.avgMorale)}
        </span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
        {g.members.map((p) => <PlayerChip key={p.playerId} p={p} />)}
      </div>
      <div className="muted small" style={{ fontSize: 11, fontStyle: 'italic', lineHeight: 1.45 }}>{g.note}</div>
      <div className="small" style={{ fontSize: 11, lineHeight: 1.45, marginTop: 2 }}>{g.effect}</div>
    </div>
  )
}

export function DynamicsScreen(props: { teamId: string }): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const { data, loading, error } = useScreenData<TeamDynamicsView>(
    () => client.getTeamDynamics(props.teamId),
    (r) => (r.type === 'teamDynamics' ? r.dynamics : null)
  )
  const happySort = useTableSort(data?.happinessRows ?? NO_HAPPINESS, HAPPINESS_COLS, { key: null })

  if (error) return <Notice kind="warn">{error}</Notice>
  if (loading && !data) return <Notice kind="info">Loading dynamics…</Notice>
  if (!data) return <Notice kind="info">No dynamics data.</Notice>
  const d = data

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.dynamics')}>
        <span className="muted small">Locker room: {d.atmosphere.label}</span>
        {d.isUserClub && (
          <button className="btn btn-sm btn-ghost" onClick={() => nav.navigate('leadership')}>
            Leadership group & numbers →
          </button>
        )}
      </ScreenHeader>

      {/* Summary bars */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 'var(--sp-3)' }}>
        <StatBar title="Team Cohesion" bar={d.cohesion} />
        <StatBar title="Club Atmosphere" bar={d.atmosphere} />
        <StatBar title="Leadership Support" bar={d.leadership} />
      </div>

      {/* Top influencers */}
      {d.topInfluencers.length > 0 && (
        <Panel title="Top Influencers">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--sp-4)' }}>
            {d.topInfluencers.map((t) => (
              <div key={t.playerId} style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-2)' }}>
                <PlayerFace faceId={t.faceId} name={t.name} size={40} />
                <div>
                  <PlayerLink playerId={t.playerId} name={t.name} />
                  <div className="muted small">{t.tierLabel}</div>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {/* LW5: the promise ledger — your word, in writing, with receipts */}
      {(d.promises ?? []).length > 0 && (
        <Panel title="The Promise Ledger">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>{col('Player')}</th><th>The promise</th><th>When</th><th>{col('Status')}</th></tr>
              </thead>
              <tbody>
                {d.promises!.map((pr, i) => (
                  <tr key={i}>
                    <td>
                      <div className="row" style={{ gap: 'var(--sp-2)', alignItems: 'center' }}>
                        <PlayerFace faceId={pr.faceId} name={pr.playerName} size={26} />
                        <PlayerLink playerId={pr.playerId} name={pr.playerName} />
                      </div>
                    </td>
                    <td>
                      {pr.about && <div style={{ fontWeight: 600 }}>{pr.about}</div>}
                      {pr.text && <div style={{ fontStyle: 'italic' }}>“{pr.text.replace(/^["“]|["”]$/g, '')}”</div>}
                      {pr.keepRule && <div className="muted small">{pr.keepRule}</div>}
                    </td>
                    <td className="muted small">{pr.madeLabel}</td>
                    <td>
                      {pr.status === 'open' && <span className="chip chip-warn" style={{ fontSize: 10 }}>Due {pr.dueLabel}</span>}
                      {pr.status === 'kept' && <span className="chip chip-success" style={{ fontSize: 10 }}>Kept</span>}
                      {pr.status === 'broken' && <span className="chip chip-danger" style={{ fontSize: 10 }}>Broken</span>}
                      {pr.outcome && <div className="muted small" style={{ marginTop: 4 }}>{pr.outcome}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="muted small" style={{ marginTop: 6, fontStyle: 'italic' }}>
            Players remember. A kept promise buys trust; a broken one costs double.
          </div>
        </Panel>
      )}

      {/* Hierarchy pyramid */}
      <Panel title="Squad Hierarchy">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
          <PyramidTier label="Team Leaders"        color="var(--amber, #f59e0b)" players={d.hierarchy.leaders} />
          <PyramidTier label="Highly Influential"  color="var(--violet-h)"       players={d.hierarchy.highlyInfluential} />
          <PyramidTier label="Influential"         color="var(--accent2, var(--violet-h))" players={d.hierarchy.influential} />
          <PyramidTier label="Other Players"       color="var(--muted)"          players={d.hierarchy.others} />
        </div>
      </Panel>

      {/* Social groups — rich partition when the engine provides it (playtest #20) */}
      <Panel title="Social Groups">
        {(d.socialGroups.groups ?? []).length > 0 ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 'var(--sp-3)' }}>
            {d.socialGroups.groups!.map((g) => <SocialGroupCard key={g.key} g={g} />)}
          </div>
        ) : (
          <div className="stack" style={{ gap: 'var(--sp-4)' }}>
            <SocialGroup title="Core Social Group" players={d.socialGroups.core} />
            <SocialGroup title={d.socialGroups.secondaryLabel ?? 'Secondary Social Group'} players={d.socialGroups.secondary} />
            <SocialGroup title="Others" players={d.socialGroups.other} />
          </div>
        )}
      </Panel>

      {/* Happiness grid */}
      <Panel title="Happiness">
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <SortHeaders columns={HAPPINESS_COLS} sortKey={happySort.sortKey} dir={happySort.dir} onSort={happySort.sortBy} />
              </tr>
            </thead>
            <tbody>
              {happySort.sorted.map((p) => (
                <tr key={p.playerId}>
                  <td><PlayerLink playerId={p.playerId} name={p.name} /></td>
                  <td className="num muted">{p.position}</td>
                  <td className="small muted">{p.tier === 'leader' ? 'Team Leader' : p.tier === 'highlyInfluential' ? 'Highly Influential' : p.tier === 'influential' ? 'Influential' : 'Squad Player'}</td>
                  <td className="small">{p.personality}</td>
                  <td style={{ color: moraleColor(p.morale), fontWeight: 700, fontSize: 13 }}>{moraleWord(p.morale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </section>
  )
}
