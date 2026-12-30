/**
 * PlayoffStatsScreen — the playoffs' own statistics (docs/PLAYOFFS.md §5):
 * skaters (GP, G, A, P, +/-, PIM, PPG, SHG, GWG, OTG, SOG, ATOI) and goalies
 * (GP, W, L, SV%, GAA, SO), sortable, filterable by position and your club,
 * with your players marked the way Competitions > Statistics marks them.
 * Earlier springs on file are a pick away.
 */
import { useEffect, useRef, useState } from 'react'
import type { PlayoffGoalieRow, PlayoffSkaterRow, PlayoffStatsView } from '../../worker/protocol'
import { PlayerLink } from '../components/NavContext'
import { fmtToi } from '../components/format'
import { Notice, ScreenHeader } from '../components/ui'
import { useClient, useScreenData } from '../hooks/useSim'
import { t } from '../i18n'
import { col } from '../i18n/columns'

type Mode = 'skaters' | 'goalies'

interface Col<T> {
  key: keyof T
  label: string
  title: string
  fmt: (r: T) => string
  lowerBetter?: boolean
}

const SKATER_COLS: Col<PlayoffSkaterRow>[] = [
  { key: 'gp', label: 'GP', title: 'Games played', fmt: (r) => String(r.gp) },
  { key: 'goals', label: 'G', title: 'Goals', fmt: (r) => String(r.goals) },
  { key: 'assists', label: 'A', title: 'Assists', fmt: (r) => String(r.assists) },
  { key: 'points', label: 'P', title: 'Points', fmt: (r) => String(r.points) },
  { key: 'plusMinus', label: '+/-', title: 'Plus/minus', fmt: (r) => (r.plusMinus > 0 ? `+${r.plusMinus}` : String(r.plusMinus)) },
  { key: 'pim', label: 'PIM', title: 'Penalty minutes', fmt: (r) => String(r.pim) },
  { key: 'ppGoals', label: 'PPG', title: 'Power-play goals', fmt: (r) => String(r.ppGoals) },
  { key: 'shGoals', label: 'SHG', title: 'Shorthanded goals', fmt: (r) => String(r.shGoals) },
  { key: 'gwGoals', label: 'GWG', title: 'Game-winning goals', fmt: (r) => String(r.gwGoals) },
  { key: 'otGoals', label: 'OTG', title: 'Overtime goals', fmt: (r) => String(r.otGoals) },
  { key: 'shots', label: 'SOG', title: 'Shots on goal', fmt: (r) => String(r.shots) },
  { key: 'atoi', label: 'ATOI', title: 'Average time on ice', fmt: (r) => fmtToi(r.atoi) },
]

const GOALIE_COLS: Col<PlayoffGoalieRow>[] = [
  { key: 'gp', label: 'GP', title: 'Games played', fmt: (r) => String(r.gp) },
  { key: 'wins', label: 'W', title: 'Wins', fmt: (r) => String(r.wins) },
  { key: 'losses', label: 'L', title: 'Losses', fmt: (r) => String(r.losses), lowerBetter: true },
  { key: 'savePct', label: 'SV%', title: 'Save percentage', fmt: (r) => r.savePct.toFixed(3).replace(/^0/, '') },
  { key: 'gaa', label: 'GAA', title: 'Goals-against average', fmt: (r) => r.gaa.toFixed(2), lowerBetter: true },
  { key: 'shutouts', label: 'SO', title: 'Shutouts', fmt: (r) => String(r.shutouts) },
  { key: 'saves', label: 'SV', title: 'Saves', fmt: (r) => String(r.saves) },
  { key: 'shotsAgainst', label: 'SA', title: 'Shots against', fmt: (r) => String(r.shotsAgainst) },
]

/** A goalie's own goals: a column only in the seasons somebody has one. */
const GOALIE_G: Col<PlayoffGoalieRow> = { key: 'goals', label: 'G', title: 'Goals', fmt: (r) => String(r.goals ?? 0) }

const POS_FILTERS: { id: string; match: (p: string) => boolean }[] = [
  { id: 'C', match: (p) => p === 'C' },
  { id: 'W', match: (p) => p === 'W' || p === 'LW' || p === 'RW' },
  { id: 'D', match: (p) => p === 'D' },
]

const chip = { cursor: 'pointer', border: 'none' } as const

export function PlayoffStatsScreen(): JSX.Element {
  const client = useClient()
  const [year, setYear] = useState<number | undefined>(undefined)
  const { data, loading, error, refetch } = useScreenData<PlayoffStatsView>(
    () => client.getPlayoffStats(year),
    (r) => (r.type === 'playoffStats' ? r.stats : null)
  )
  // A spring picked from the list: ask again for that one.
  const firstYear = useRef(true)
  useEffect(() => {
    if (firstYear.current) { firstYear.current = false; return }
    refetch()
  }, [year, refetch])
  const [mode, setMode] = useState<Mode>('skaters')
  const [sortKey, setSortKey] = useState<string>('points')
  const [sortAsc, setSortAsc] = useState(false)
  const [posFilter, setPosFilter] = useState<Set<string>>(new Set())
  const [myClub, setMyClub] = useState(false)
  const [query, setQuery] = useState('')

  const header = (
    <ScreenHeader title={data?.year ? t('screen.playoffStatsYear', { year: data.year + 1 }) : t('screen.playoffStats')}>
      {data?.live && <span className="chip chip-info">{t('po.stats.live')}</span>}
      <span style={{ flex: 1 }} />
      {data && data.years.length > 1 && (
        <select
          className="input"
          value={data.year ?? ''}
          onChange={(e) => setYear(Number(e.target.value))}
          style={{ width: 'auto', padding: '3px 8px', fontSize: 12 }}
          aria-label="Spring"
        >
          {data.years.map((y) => <option key={y} value={y}>{y + 1}</option>)}
        </select>
      )}
    </ScreenHeader>
  )

  if (error) return <section className="stack">{header}<Notice kind="warn">{error}</Notice></section>
  if (!data) return <section className="stack">{header}<Notice kind="info">{loading ? t('common.loading') : t('po.stats.none')}</Notice></section>
  if (data.year === null) return <section className="stack">{header}<Notice kind="info">{t('po.stats.none')}</Notice></section>

  function handleSort(key: string, lowerBetter?: boolean): void {
    if (key === sortKey) setSortAsc((a) => !a)
    else { setSortKey(key); setSortAsc(!!lowerBetter) }
  }

  const cols = (mode === 'skaters' ? SKATER_COLS : data.goalies.some((g) => g.goals) ? [...GOALIE_COLS, GOALIE_G] : GOALIE_COLS) as Col<PlayoffSkaterRow | PlayoffGoalieRow>[]
  const base: Array<PlayoffSkaterRow | PlayoffGoalieRow> = mode === 'skaters' ? data.skaters : data.goalies
  const q = query.trim().toLowerCase()
  const rows = base
    .filter((r) => {
      if (myClub && r.teamAbbr !== data.userTeamAbbr) return false
      if (mode === 'skaters' && posFilter.size > 0) {
        const pos = (r as PlayoffSkaterRow).position
        if (![...posFilter].some((f) => POS_FILTERS.find((pf) => pf.id === f)?.match(pos))) return false
      }
      return !q || r.name.toLowerCase().includes(q)
    })
    .sort((a, b) => {
      const av = (a as unknown as Record<string, unknown>)[sortKey]
      const bv = (b as unknown as Record<string, unknown>)[sortKey]
      if (typeof av === 'number' && typeof bv === 'number') return sortAsc ? av - bv : bv - av
      return sortAsc ? String(av ?? '').localeCompare(String(bv ?? '')) : String(bv ?? '').localeCompare(String(av ?? ''))
    })

  return (
    <section className="dash-viewport" data-testid="playoff-stats">
      {header}
      <div className="row" style={{ flexWrap: 'wrap', gap: 'var(--sp-2)', alignItems: 'center', flexShrink: 0 }}>
        <div style={{ display: 'flex', border: '1px solid var(--line)', borderRadius: 4, overflow: 'hidden' }}>
          {(['skaters', 'goalies'] as Mode[]).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m}
              onClick={() => { setMode(m); setSortKey(m === 'skaters' ? 'points' : 'wins'); setSortAsc(false) }}
              style={{ background: mode === m ? 'var(--violet)' : 'var(--bg2)', border: 'none', color: mode === m ? 'var(--accent-ink)' : 'var(--muted)', padding: '4px 12px', cursor: 'pointer', fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>
              {m === 'skaters' ? t('po.stats.skaters') : t('po.stats.goalies')}
            </button>
          ))}
        </div>
        {mode === 'skaters' && POS_FILTERS.map((pf) => (
          <button key={pf.id} type="button" className={`chip${posFilter.has(pf.id) ? ' chip-accent' : ''}`} style={chip}
            onClick={() => setPosFilter((s) => { const n = new Set(s); if (n.has(pf.id)) n.delete(pf.id); else n.add(pf.id); return n })}>
            {pf.id}
          </button>
        ))}
        <button type="button" className={`chip${myClub ? ' chip-accent' : ''}`} style={chip} onClick={() => setMyClub((v) => !v)}>{t('po.stats.myClub')}</button>
        <input placeholder={t('po.stats.search')} value={query} onChange={(e) => setQuery(e.target.value)}
          style={{ background: 'var(--bg2)', border: '1px solid var(--line)', borderRadius: 4, color: 'var(--text)', padding: '4px 8px', fontSize: 12, minWidth: 140 }} />
        <span className="muted small" style={{ marginLeft: 'auto' }}>{t('po.stats.shown', { n: rows.length })}</span>
      </div>

      <div className="panel" style={{ padding: 0, overflow: 'auto', flex: 1, minHeight: 0 }}>
        <table className="table">
          <thead style={{ position: 'sticky', top: 0, zIndex: 1, background: 'var(--bg1)' }}>
            <tr>
              <th style={{ width: 26 }}>{col('#')}</th>
              <th style={{ minWidth: 150 }}>{col('Player')}</th>
              <th style={{ width: 40 }}>{col('Tm')}</th>
              {mode === 'skaters' && <th style={{ width: 32 }}>{col('Pos')}</th>}
              {cols.map((c) => (
                <th key={c.key as string} className="sortable num" title={c.title} onClick={() => handleSort(c.key as string, c.lowerBetter)} style={{ minWidth: 44, whiteSpace: 'nowrap' }}>
                  {col(c.label)}{sortKey === c.key ? (sortAsc ? ' ▲' : ' ▼') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const mine = r.teamAbbr === data.userTeamAbbr
              return (
                // Your own players stand out exactly as in Competitions > Statistics.
                <tr key={r.playerId} className={mine ? 'is-user' : undefined}>
                  <td className="num" style={{ color: 'var(--muted)', fontSize: 11 }}>{i + 1}</td>
                  <td><PlayerLink playerId={r.playerId} name={r.name} /></td>
                  {mine
                    ? <td className="small" style={{ color: 'var(--violet-h)', fontWeight: 700 }}>{r.teamAbbr}</td>
                    : <td className="muted small">{r.teamAbbr}</td>}
                  {mode === 'skaters' && <td className="muted small">{(r as PlayoffSkaterRow).position}</td>}
                  {cols.map((c) => (
                    <td key={c.key as string} className="num" style={{ fontVariantNumeric: 'tabular-nums', fontWeight: c.key === sortKey ? 700 : 400 }}>{c.fmt(r)}</td>
                  ))}
                </tr>
              )
            })}
            {rows.length === 0 && (
              <tr><td colSpan={cols.length + 4} className="muted" style={{ textAlign: 'center', padding: 'var(--sp-4)' }}>{t('po.stats.noMatch')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
