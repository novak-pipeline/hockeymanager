/**
 * NationScreen: one country's national teams (nationPage.ts). The squad last
 * named at each level, how its tournaments went game by game, its medals, and
 * the GM's players from there. Reached by clicking a country anywhere.
 */
import { useState } from 'react'
import type { IntlSquadPlayerView } from '../../engine/career/worldHistoryView'
import type { Medal, NationGameView, NationLevel, NationPageView, NationResultView, NationTeamView } from '../../engine/career/nationPage'
import { FlagIcon } from '../components/FlagIcon'
import { NationLink, PlayerLink, useNav } from '../components/NavContext'
import { fmtDate } from '../components/format'
import { Icons } from '../components/icons'
import { Icon } from '../components/primitives'
import { Panel, ScreenHeader, ScreenStateNotices } from '../components/ui'
import { useClient, useScreenData } from '../hooks/useSim'
import { t } from '../i18n'

const LEVEL: Record<NationLevel, string> = { senior: 'Senior', u20: 'Under-20', u18: 'Under-18' }
const MEDAL_COLOR: Record<Medal, string> = { gold: '#e0b341', silver: '#c0c6cf', bronze: '#c08a52' }
const MEDALS: Medal[] = ['gold', 'silver', 'bronze']
const STAGE: Record<NationGameView['stage'], string> = { group: 'Group', qual: 'Qualification', qf: 'Quarter-final', sf: 'Semi-final', bronze: 'Bronze game', final: 'Final' }
const ord = (n: number): string => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
const yoursRow = { background: 'var(--accent-soft, rgba(120,120,255,0.12))', boxShadow: 'inset 2px 0 0 var(--accent, var(--violet-h))' }

export function NationScreen({ nation }: { nation: string }): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const { data, loading, error } = useScreenData(
    () => client.getNation(nation),
    (r) => (r.type === 'nation' ? r.nation : null),
  )
  return (
    <section className="stack">
      <ScreenHeader title={nation}>
        <button className="btn btn-ghost btn-sm" onClick={() => (nav.canGoBack ? nav.goBack() : nav.navigate('worldInternational'))}>
          <Icon size={14}><Icons.ChevronLeft /></Icon>Back
        </button>
      </ScreenHeader>
      <ScreenStateNotices loading={loading && !data} error={error} empty={!loading && !data} emptyText="Nothing on file for this country." />
      {data && <NationBody d={data} />}
    </section>
  )
}

function NationBody({ d }: { d: NationPageView }): JSX.Element {
  return (
    <div className="stack" style={{ gap: 'var(--sp-4)' }} data-testid="nation-page">
      <Summary d={d} />
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1fr)', gap: 'var(--sp-4)', alignItems: 'start' }}>
        <TeamPanel teams={d.teams} />
        <div className="stack" style={{ gap: 'var(--sp-4)' }}>
          <OursPanel d={d} />
          <ResultsPanel d={d} />
        </div>
      </div>
    </div>
  )
}

/** Flag, standing in the world, medals by level, and what is next on the calendar. */
function Summary({ d }: { d: NationPageView }): JSX.Element {
  const next = d.next[0]
  const facts = [
    d.rank !== undefined ? `${ord(d.rank)} of ${d.ranked} countries on depth of players` : 'Too few players to rank',
    d.playerCount === 1 ? '1 player in the game' : `${d.playerCount} players in the game`,
    ...(d.capital ? [`Capital ${d.capital}`] : []),
  ]
  return (
    <div className="panel" style={{ borderLeft: `4px solid ${d.color}`, padding: '12px 16px', display: 'flex', gap: 28, alignItems: 'center' }}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center', minWidth: 0 }}>
        <FlagIcon nationality={d.nation} size={44} />
        <div>
          <div style={{ fontWeight: 800, fontSize: 20 }}>{d.nation} <span className="muted" style={{ fontSize: 13, fontWeight: 600 }}>{d.code}</span></div>
          <div className="muted small">{facts.join(' · ')}</div>
        </div>
      </div>
      <table data-testid="nation-medals" style={{ borderCollapse: 'collapse', fontSize: 13, flexShrink: 0 }}>
        <thead>
          <tr>
            <th className="muted small" style={{ textAlign: 'left', fontWeight: 600, paddingRight: 14 }}>Medals in this career</th>
            {MEDALS.map((m) => (
              <th key={m} style={{ width: 44 }} title={t(`intl.medal.${m}`)} aria-label={t(`intl.medal.${m}`)}><Icon size={16} color={MEDAL_COLOR[m]}><Icons.Award /></Icon></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {d.medals.map((r) => (
            <tr key={r.level}>
              <td className="muted small">{LEVEL[r.level]}</td>
              {MEDALS.map((m) => <td key={m} style={{ textAlign: 'center', fontWeight: r[m] > 0 ? 800 : 400, color: r[m] > 0 ? undefined : 'var(--muted)' }}>{r[m]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {next && (
        <div className="small" style={{ marginLeft: 'auto', textAlign: 'right', flexShrink: 0 }}>
          <div className="muted">{next.status === 'live' ? 'On now' : 'Next tournament'}</div>
          <div style={{ fontWeight: 700 }}>{next.label}</div>
          <div className="muted">{fmtDate(next.startISO)} – {fmtDate(next.endISO)}</div>
          {next.status === 'upcoming' && <div className="muted">Squads named {fmtDate(next.selectionISO)}</div>}
        </div>
      )}
    </div>
  )
}

const GROUPS: Array<{ label: string; test: (pos: string) => boolean }> = [
  { label: 'Goaltenders', test: (p) => p === 'G' },
  { label: 'Defence', test: (p) => p === 'D' },
  { label: 'Forwards', test: (p) => p !== 'G' && p !== 'D' },
]

function teamNote(team: NationTeamView): string {
  if (team.status === 'projected') return 'No squad named at this level yet in this career. This is who they would likely take today.'
  if (team.status === 'named') return `Named for the ${team.event}`
  if (team.status === 'live') return `Playing at the ${team.event}`
  return `${team.event}${team.place !== undefined ? `, finished ${ord(team.place)}` : ''}`
}

function TeamPanel({ teams }: { teams: NationTeamView[] }): JSX.Element {
  // Open on the team that is playing or named, then the most recent real squad.
  const [level, setLevel] = useState<NationLevel>(() =>
    (teams.find((x) => x.status === 'live') ?? teams.find((x) => x.status === 'named') ?? teams.find((x) => x.status === 'done') ?? teams[0])?.level ?? 'senior')
  const team = teams.find((x) => x.level === level) ?? teams[0]
  if (!team) return <Panel title="Team"><div className="muted small">No team on file.</div></Panel>
  const played = team.players.some((p) => p.line)
  const cols = played ? 7 : 4
  const line = (p: IntlSquadPlayerView): JSX.Element => p.position === 'G'
    ? <><td className="num muted">{p.line?.gp ?? 0}</td><td className="num" colSpan={2} style={{ fontWeight: 700 }}>{p.line?.sa ? ((p.line.sv ?? 0) / p.line.sa).toFixed(3).replace(/^0/, '') : '—'}</td></>
    : <><td className="num muted">{p.line?.gp ?? 0}</td><td className="num muted">{p.line ? `${p.line.g}–${p.line.a}` : '—'}</td><td className="num" style={{ fontWeight: 700 }}>{p.line ? p.line.g + p.line.a : 0}</td></>
  return (
    <Panel title="The team">
      <div className="row" style={{ gap: 6, marginBottom: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {teams.map((x) => (
          <button key={x.level} type="button" onClick={() => setLevel(x.level)} aria-pressed={x.level === team.level}
            className={x.level === team.level ? 'chip chip-violet' : 'chip'} style={{ cursor: 'pointer' }}>{LEVEL[x.level]}</button>
        ))}
        <span className="muted small" style={{ marginLeft: 6 }}>{teamNote(team)}</span>
      </div>
      {team.players.length === 0
        ? <div className="muted small">Not enough players this age to ice a team.</div>
        : (
          <table className="data-table" data-testid="nation-team" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Player</th><th>Pos</th><th>Age</th><th style={{ textAlign: 'left' }}>Club</th>
                {played && <><th style={{ textAlign: 'right' }}>GP</th><th style={{ textAlign: 'right' }}>G–A</th><th style={{ textAlign: 'right' }}>P / SV%</th></>}
              </tr>
            </thead>
            <tbody>
              {GROUPS.map((g) => {
                const ps = team.players.filter((p) => g.test(p.position))
                return ps.length === 0 ? null : [
                  <tr key={g.label}><td colSpan={cols} className="muted small" style={{ fontWeight: 700, paddingTop: 8 }}>{g.label}</td></tr>,
                  ...ps.map((p) => (
                    <tr key={p.playerId} style={p.isYours ? yoursRow : undefined}>
                      <td style={{ fontWeight: p.isYours ? 700 : 400 }}>
                        <PlayerLink playerId={p.playerId} name={p.name} />
                        {p.isYours && <span className="chip chip-violet" style={{ marginLeft: 6, fontSize: 9 }}>YOURS</span>}
                      </td>
                      <td style={{ textAlign: 'center' }}>{p.position}</td>
                      <td style={{ textAlign: 'center' }}>{p.age || '—'}</td>
                      <td className="muted">{p.club || '—'}</td>
                      {played && line(p)}
                    </tr>
                  )),
                ]
              })}
            </tbody>
          </table>
        )}
      {team.declined.length > 0 && (
        <div className="muted small" style={{ marginTop: 8 }}>
          Turned it down: {team.declined.map((x, i) => <span key={x.playerId}>{i > 0 ? ', ' : ''}<PlayerLink playerId={x.playerId} name={x.name} /></span>)}
        </div>
      )}
    </Panel>
  )
}

function OursPanel({ d }: { d: NationPageView }): JSX.Element {
  return (
    <Panel title={`Your players from ${d.nation}${d.ours.length > 0 ? ` (${d.ours.length})` : ''}`}>
      {d.ours.length === 0
        ? <div className="muted small">Nobody in your organization is from {d.nation}.</div>
        : (
          <div style={{ maxHeight: 230, overflowY: 'auto' }}>
            <table className="data-table" data-testid="nation-ours" style={{ width: '100%' }}>
              <thead><tr><th style={{ textAlign: 'left' }}>Player</th><th>Pos</th><th>Age</th><th style={{ textAlign: 'left' }}>Club</th><th style={{ textAlign: 'left' }}>National team</th></tr></thead>
              <tbody>
                {d.ours.map((p) => (
                  <tr key={p.playerId}>
                    <td><PlayerLink playerId={p.playerId} name={p.name} /></td>
                    <td style={{ textAlign: 'center' }}>{p.position}</td>
                    <td style={{ textAlign: 'center' }}>{p.age}</td>
                    <td className="muted">{p.club || '—'}</td>
                    <td className="small">
                      {p.last ?? <span className="muted">Not picked yet</span>}
                      {p.events > 1 && <span className="muted"> · {p.events} tournaments</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </Panel>
  )
}

function ResultsPanel({ d }: { d: NationPageView }): JSX.Element {
  const [open, setOpen] = useState<string | null>(d.results[0]?.key ?? null)
  const [all, setAll] = useState(false)
  const shown = all ? d.results : d.results.slice(0, 6)
  return (
    <Panel title="Results">
      {d.results.length === 0
        ? <div className="muted small">{d.nation} hasn't played a tournament in this career yet.</div>
        : (
          <div className="stack" style={{ gap: 6 }} data-testid="nation-results">
            {shown.map((r) => <ResultRow key={r.key} r={r} open={open === r.key} onToggle={() => setOpen(open === r.key ? null : r.key)} />)}
            {d.results.length > 6 && (
              <button type="button" className="chip" style={{ cursor: 'pointer', alignSelf: 'flex-start' }} onClick={() => setAll(!all)}>
                {all ? 'Show the latest six' : `Show all ${d.results.length}`}
              </button>
            )}
          </div>
        )}
    </Panel>
  )
}

function ResultRow({ r, open, onToggle }: { r: NationResultView; open: boolean; onToggle: () => void }): JSX.Element {
  const w = r.games.filter((g) => g.gf > g.ga).length
  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 8 }}>
      <button type="button" onClick={onToggle} aria-expanded={open}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', background: 'transparent', border: 0, color: 'inherit', cursor: 'pointer', textAlign: 'left', font: 'inherit' }}>
        <span style={{ fontWeight: 700, flex: 1 }}>{r.label}</span>
        {r.games.length > 0 && <span className="muted small">{w}–{r.games.length - w}</span>}
        {r.live ? <span className="chip chip-warn">{t('intl.profile.live')}</span>
          : r.medal ? <span style={{ fontWeight: 800, color: MEDAL_COLOR[r.medal] }}>{t(`intl.medal.${r.medal}`)}</span>
            : r.place !== undefined ? <span className="muted">{ord(r.place)} of {r.field}</span> : null}
        <Icon size={14}>{open ? <Icons.ChevronUp /> : <Icons.ChevronDown />}</Icon>
      </button>
      {open && (
        <div style={{ padding: '0 10px 8px' }}>
          {r.games.length === 0
            ? <div className="muted small">{r.live ? 'First game still to come.' : 'The games from this one were not kept.'}</div>
            : (
              <table className="data-table" style={{ width: '100%' }}>
                <tbody>
                  {r.games.map((g, i) => (
                    <tr key={i}>
                      <td className="muted small" style={{ width: 110 }}>{STAGE[g.stage]}</td>
                      <td><NationLink nation={g.opponent} /></td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <b style={{ color: g.gf > g.ga ? 'var(--success)' : 'var(--danger)', marginRight: 8 }}>{g.gf > g.ga ? 'W' : 'L'}</b>
                        {g.gf}–{g.ga}<span className="muted small" style={{ display: 'inline-block', width: 28, textAlign: 'left', marginLeft: 4 }}>{g.by === 'ot' ? 'OT' : g.by === 'so' ? 'SO' : ''}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          {r.scorer && (
            <div className="small" style={{ marginTop: 6 }}>
              <span className="muted">Led by</span> <PlayerLink playerId={r.scorer.playerId} name={r.scorer.name} /> <span className="muted">{r.scorer.g}G {r.scorer.a}A in {r.scorer.gp}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
