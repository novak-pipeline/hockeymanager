import { useEffect, useMemo, useState } from 'react'
import { Icons } from '../components/icons'
import type { DraftView, TentpoleView } from '../../worker/protocol'
import type { CalendarView, CombineRowView, DraftAdviceView, DraftPickRowView, ProspectRowView } from '../../engine/career/views'
import { fmtDate } from '../components/format'
import { PlayerLink, useNav } from '../components/NavContext'
import { PlayerFace } from '../components/PlayerFace'
import { OverallStars, PotentialRange, ceilingRangeLine } from '../components/Stars'
import { CollegeChip } from '../components/CollegeChip'
import { Notice, Panel, ScreenHeader, ScreenStateNotices } from '../components/ui'
import { Icon } from '../components/primitives'
import { useClient, useScreenData } from '../hooks/useSim'
import { bumpRefresh, toast } from '../components/store'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { t } from '../i18n'
import { col } from '../i18n/columns'
import { CombineMark, PlanInterviewChip, SourceChip, SpreadDots, ordinal } from './draftPlanParts'

// ─── draft board ──────────────────────────────────────────────────────────────

function DraftBoard(props: {
  board: DraftPickRowView[]
  onClockIndex: number
}): JSX.Element {
  const { board, onClockIndex } = props

  // group into rounds for display
  const rounds = board.reduce<Map<number, DraftPickRowView[]>>((acc, row) => {
    const arr = acc.get(row.round) ?? []
    arr.push(row)
    acc.set(row.round, arr)
    return acc
  }, new Map())

  const roundNums = [...rounds.keys()].sort((a, b) => a - b)

  return (
    <div className="stack">
      {roundNums.map((rnd) => {
        const rows = rounds.get(rnd)!
        return (
          <Panel key={rnd} title={`Round ${rnd}`}>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>{col('#')}</th>
                    <th>{col('Team')}</th>
                    <th>Selection</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const isClock = onClockIndex >= 0 && board[onClockIndex]?.overallPick === row.overallPick
                    const isUser = row.isUserPick
                    const isDone = row.selection !== null

                    return (
                      <tr
                        key={row.overallPick}
                        className={isUser && !isDone ? 'is-user' : ''}
                        style={{
                          opacity: isDone && !isUser && onClockIndex >= 0 ? 0.6 : 1,
                          background: isClock
                            ? 'rgba(255,210,74,0.10)'
                            : undefined,
                        }}
                      >
                        <td className="num" style={{ color: 'var(--muted)', width: 40 }}>
                          {row.overallPick}
                        </td>
                        <td>
                          <span
                            style={{
                              fontWeight: isUser ? 700 : 400,
                              color: isUser ? 'var(--accent)' : 'var(--text)',
                            }}
                          >
                            {row.teamAbbr}
                          </span>
                          {row.viaAbbr && (
                            <span className="muted" style={{ fontSize: 10, marginLeft: 4 }} title={`Originally ${row.viaAbbr}'s pick`}>
                              (via {row.viaAbbr})
                            </span>
                          )}
                          {isClock && (
                            <span
                              className="chip chip-warn"
                              style={{ marginLeft: 8, fontSize: 10 }}
                            >
                              ON CLOCK
                            </span>
                          )}
                        </td>
                        <td>
                          {isDone ? (
                            <span className={row.overallPick === (onClockIndex >= 0 ? onClockIndex : board.length) ? 'dp-reveal' : undefined}>
                              <PlayerLink
                                playerId={row.selection!.playerId}
                                name={row.selection!.name}
                              />
                              <span style={{ color: 'var(--muted)', fontSize: 12, marginLeft: 8 }}>
                                {row.selection!.position} · #{row.selection!.rank}
                              </span>
                            </span>
                          ) : (
                            <span style={{ color: 'var(--muted)', fontSize: 12 }}>
                              {isClock ? '…' : '—'}
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        )
      })}
    </div>
  )
}

// ─── best available table ─────────────────────────────────────────────────────

function bestAvailableCols(showDraftButton: boolean, over: boolean) {
  return sortColumns<ProspectRowView>()([
    // Max 2026-12-21: "the order in which they're expected to be taken (from the consensus) vs our individual
    // ranking; right now I can't differentiate which is which". Two plainly named columns, side by side, first.
    { key: 'rank', label: 'Expected', value: (p) => p.rank, initialDir: 'asc', align: 'right', style: { width: 64 }, title: 'Where the public consensus expects him to go: the order he should come off the board' },
    ...(over ? [] : [{ key: 'scoutRank', label: 'Our board', value: (p: ProspectRowView) => p.scoutRank ?? null, initialDir: 'asc', align: 'right', style: { width: 88 }, title: "Where your scouts rank him. Green: we like him more than the public; red: less" } as const]),
    { key: 'atOurPick', label: 'At our pick', value: (p) => (p.drafted ? 3 : p.atOurPick === 'there' ? 0 : p.atOurPick === 'coinflip' ? 1 : p.atOurPick === 'gone' ? 2 : null), title: 'Will he be there at our next pick? From where the public expects him to go' },
    { key: 'spread', label: 'Scouts', value: (p) => (p.scoutSpread && p.scoutSpread.length >= 2 ? Math.max(...p.scoutSpread) - Math.min(...p.scoutSpread) : null), title: 'Where each of our scouts has him: a wide spread means the room is split' },
    { key: 'name', label: 'Name', value: (p) => p.name },
    { key: 'position', label: 'Pos', value: (p) => p.position },
    { key: 'shoots', label: 'S', className: 'db-wide', value: (p) => p.shoots ?? null, title: 'Shoots/catches' },
    { key: 'age', label: 'Age', className: 'db-wide', value: (p) => p.age, initialDir: 'asc' },
    { key: 'league', label: 'League', className: 'db-wide', value: (p) => p.leagueAbbr ?? null },
    { key: 'heightCm', label: 'Ht', className: 'db-wide', value: (p) => p.heightCm ?? null, title: 'Height' },
    { key: 'weightKg', label: 'Wt', className: 'db-wide', value: (p) => p.weightKg ?? null, title: 'Weight (lb)' },
    { key: 'seasonPts', label: 'Season', value: (p) => p.seasonPts ?? null, align: 'right', title: 'Season scoring (GP · G–A–PTS)' },
    { key: 'overall', label: 'OVR', value: (p) => p.overall, align: 'right' },
    { key: 'potentialStars', label: 'Potential', value: (p) => p.potentialStars },
    { key: 'knowledge', label: 'Know.', value: (p) => p.knowledge, align: 'right', title: 'How well your scouts know this prospect (0–100%)' },
    ...(showDraftButton ? [{ key: 'act', label: '' } as const] : []),
  ])
}

function BestAvailable(props: {
  prospects: ProspectRowView[]
  userIsOnClock: boolean
  busy: boolean
  onDraft: (playerId: string) => void
  /** 'ours': every kid our scouts ranked, in our order, the ones taken greyed and marked gone (nothing vanishes). */
  mode?: 'ours' | 'available'
  /** The draft is done: our board has moved on to next year's class, so its numbers and notes say nothing about these men. */
  over?: boolean
}): JSX.Element {
  const ours = props.mode === 'ours'
  const available = useMemo(
    () => ours
      ? props.prospects.filter((p) => p.scoutRank !== undefined).sort((a, b) => (a.scoutRank ?? 999) - (b.scoutRank ?? 999))
      : props.prospects.filter((p) => !p.drafted),
    [props.prospects, ours],
  )
  const cols = useMemo(() => bestAvailableCols(props.userIsOnClock, props.over === true), [props.userIsOnClock, props.over])
  const { sorted, sortKey, dir, sortBy } = useTableSort(available, cols, { key: null })

  const title = ours ? 'Our board' : props.over ? 'Not picked' : 'Best available'
  if (available.length === 0) {
    return (
      <Panel title={title}>
        <Notice kind="info">{ours ? 'Our scouts have not ranked this class yet.' : 'All prospects have been drafted.'}</Notice>
      </Panel>
    )
  }

  const cm = (v?: number) => { if (!v) return '—'; const i = Math.round(v / 2.54); return `${Math.floor(i / 12)}'${i % 12}"` }
  const lb = (v?: number) => (v ? `${Math.round(v * 2.205)}` : '—')

  return (
    <Panel title={title}>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <SortHeaders columns={cols} sortKey={sortKey} dir={dir} onSort={sortBy} />
            </tr>
          </thead>
          <tbody>
            {sorted.slice(0, ours ? 90 : 60).map((p) => (
              <tr key={p.playerId} className={p.drafted ? 'dp-gone-row' : undefined}>
                <td className="num" data-testid="draft-expected" style={{ width: 64, fontWeight: 600 }}>
                  #{p.rank}
                </td>
                {!props.over && <td className="num" data-testid="draft-ourboard" style={{ width: 88 }}>
                  {p.scoutRank
                    ? (() => {
                        const gap = p.rank - p.scoutRank
                        const colour = gap >= 5 ? 'var(--success)' : gap <= -5 ? 'var(--danger)' : 'var(--text)'
                        return (
                          <span style={{ color: colour, fontWeight: 700 }} title={p.scoutNote}>
                            #{p.scoutRank}
                            {Math.abs(gap) >= 5 && <span style={{ fontSize: 10, fontWeight: 500, marginLeft: 4 }}>{gap > 0 ? `${gap} higher` : `${-gap} lower`}</span>}
                          </span>
                        )
                      })()
                    : <span className="muted" title="Our scouts haven't ranked him">—</span>}
                </td>}
                <td className={p.drafted ? 'dp-gone-cell small' : 'small'} data-testid="draft-atpick" style={{ whiteSpace: 'nowrap' }}>
                  {p.drafted
                    ? <span className="muted">Gone{p.takenBy ? ` · ${p.takenBy} #${p.takenAt}` : ''}</span>
                    : p.atOurPick === 'there' ? <span style={{ color: 'var(--success)' }}>There at {ordinal(p.atOurPickOverall ?? 0)}</span>
                    : p.atOurPick === 'coinflip' ? <span style={{ color: 'var(--warning, #d9a441)' }}>Coin flip</span>
                    : p.atOurPick === 'gone' ? <span className="muted">Likely gone</span>
                    : <span className="muted">—</span>}
                </td>
                <td><SpreadDots ranks={p.scoutSpread ?? []} ours={p.scoutRank ?? null} /></td>
                <td className="db-name">
                  <PlayerLink playerId={p.playerId} name={p.name} />
                  <SourceChip source={p.listSource} name={p.listSourceName} />
                  <PlanInterviewChip interview={p.interview} />
                  <CombineMark move={p.combineMove} />
                  {p.myGuy && <span className="dp-myguy" style={{ marginLeft: 6 }} title="You put your name beside him">Your man</span>}
                  {p.warRoom && (
                    <span
                      title={p.warRoom === 'locked' ? 'Locked at the top of our list in the war room' : p.warRoom === 'boosted' ? 'Moved up our list in the war room' : 'Taken off our board in the war room'}
                      style={{ marginLeft: 6, fontSize: 9, fontWeight: 700, letterSpacing: 0.5, textTransform: 'uppercase', color: p.warRoom === 'dnd' ? 'var(--danger)' : 'var(--success)', border: '1px solid currentColor', borderRadius: 4, padding: '0 4px' }}
                    >
                      {p.warRoom === 'locked' ? 'Locked' : p.warRoom === 'boosted' ? 'Moved up' : 'Off board'}
                    </span>
                  )}
                  {p.club && <div className="muted" style={{ fontSize: 10 }}>{p.club}</div>}
                  {/* On a narrow window the five columns to the right are folded into this line. */}
                  <div className="db-under muted">
                    {[p.leagueAbbr, `${p.age} years old`, p.shoots && `${p.position === 'G' ? 'catches' : 'shoots'} ${p.shoots}`, p.heightCm && cm(p.heightCm), p.weightKg && `${lb(p.weightKg)}\u00a0lb`].filter(Boolean).join(' · ')}
                    <CollegeChip cls={p.collegeClass} />
                  </div>
                  {p.scoutNote && !props.over && <div className="muted db-note" style={{ fontSize: 10, lineHeight: 1.3, maxWidth: 380, whiteSpace: 'normal' }} title={p.scoutNote}>{p.scoutNote}</div>}
                </td>
                <td style={{ color: 'var(--muted)' }}>{p.position}</td>
                <td className="db-wide" style={{ color: 'var(--muted)' }}>{p.shoots ?? '—'}</td>
                <td className="db-wide" style={{ color: 'var(--muted)' }}>{p.age}</td>
                <td className="small db-wide" style={{ color: 'var(--muted)' }}>{p.leagueAbbr ?? '—'}<CollegeChip cls={p.collegeClass} /></td>
                <td className="small db-wide" style={{ color: 'var(--muted)' }}>{cm(p.heightCm)}</td>
                <td className="small db-wide" style={{ color: 'var(--muted)' }}>{lb(p.weightKg)}</td>
                <td className="num small" style={{ color: 'var(--muted)' }}
                  title={p.seasonIsHistory ? 'Last season' : 'This season'}>
                  {p.seasonGp
                    ? <>{p.seasonGp}gp · {p.seasonG}-{p.seasonA}-{p.seasonPts}{p.seasonIsHistory ? '' : ''}</>
                    : '—'}
                </td>
                <td className="num">
                  {p.scouted && !p.scouted.exact
                    ? <OverallStars value={p.overall} lo={p.scouted.overallLo} hi={p.scouted.overallHi} />
                    : <OverallStars value={p.overall} />}
                </td>
                <td data-testid="draft-potential">
                  <PotentialRange
                    stars={p.potentialStars}
                    {...(p.potentialLoStars !== undefined ? { lo: p.potentialLoStars } : {})}
                    {...(p.potentialHiStars !== undefined ? { hi: p.potentialHiStars } : {})}
                    {...(p.potentialConfidence ? { confidence: p.potentialConfidence } : {})}
                  />
                  {p.potentialConfidence && (
                    <div className="muted" style={{ fontSize: 10, lineHeight: 1.2, marginTop: 1 }}>{ceilingRangeLine(p.potentialLoStars, p.potentialHiStars, p.potentialConfidence)}</div>
                  )}
                </td>
                <td className="num small" style={{ color: p.knowledge >= 60 ? 'var(--success)' : p.knowledge >= 30 ? 'var(--accent)' : 'var(--muted)' }}
                  title={p.knowledge < 30 ? 'Barely scouted — this read is a guess' : 'How well your scouts know him'}>
                  {p.knowledge}%
                </td>
                {props.userIsOnClock && (
                  <td>
                    {!p.drafted && <button
                      className="btn btn-primary"
                      style={{ padding: '3px 12px', fontSize: 12 }}
                      disabled={props.busy}
                      onClick={() => props.onDraft(p.playerId)}
                    >
                      Draft
                    </button>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

// ─── header clock strip ───────────────────────────────────────────────────────

function ClockStrip(props: { data: DraftView }): JSX.Element {
  const { data } = props
  const onClock = data.onClockIndex >= 0 ? data.board[data.onClockIndex] : null

  if (data.complete) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 16px',
          background: 'rgba(95,208,104,0.1)',
          border: '1px solid rgba(95,208,104,0.35)',
          borderRadius: 6,
          color: 'var(--success)',
          fontWeight: 700,
        }}
      >
        <Icon size={14}><Icons.Tick /></Icon> {data.year} Draft complete
      </div>
    )
  }

  if (!onClock) return <></>

  const round = onClock.round
  const pick = onClock.overallPick
  const team = onClock.teamAbbr

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '10px 16px',
        background: data.userIsOnClock
          ? 'rgba(255,210,74,0.10)'
          : 'var(--bg1)',
        border: data.userIsOnClock
          ? '1px solid rgba(255,210,74,0.45)'
          : '1px solid var(--line)',
        borderRadius: 6,
      }}
    >
      <div>
        <span style={{ color: 'var(--muted)', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          On the clock
        </span>
        <div style={{ fontWeight: 700, fontSize: 15, marginTop: 1 }}>
          {team}
          {data.userIsOnClock && (
            <span className="chip chip-warn" style={{ marginLeft: 10, fontSize: 11 }}>
              Your pick
            </span>
          )}
        </div>
      </div>
      <div style={{ width: 1, background: 'var(--line)', alignSelf: 'stretch' }} />
      <div className="row" style={{ gap: 16 }}>
        <div className="stat">
          <div className="stat-value" style={{ fontSize: 20 }}>{round}</div>
          <div className="stat-label">Round</div>
        </div>
        <div className="stat">
          <div className="stat-value" style={{ fontSize: 20 }}>{pick}</div>
          <div className="stat-label">Overall</div>
        </div>
      </div>
    </div>
  )
}

// ─── lottery banner ───────────────────────────────────────────────────────────

function LotteryBanner(props: { lottery: NonNullable<TentpoleView['lottery']> }): JSX.Element {
  const { lottery } = props
  const { orderAbbrs, movedUp, ownerAbbrs } = lottery
  const movedOwner = movedUp ? ownerAbbrs?.[movedUp.to - 1] : undefined

  return (
    <div
      style={{
        padding: '12px 16px',
        background: 'linear-gradient(90deg, rgba(var(--accent-rgb),0.18), rgba(236,72,153,0.10))',
        border: '1px solid rgba(var(--accent-rgb),0.4)',
        borderRadius: 'var(--radius-sm)',
      }}
    >
      <div className="row" style={{ gap: 10, marginBottom: 8 }}>
        <Icon size={18} color="var(--amber)"><Icons.Dice /></Icon>
        <span
          style={{
            fontWeight: 700,
            fontSize: 14,
            color: 'var(--violet-h)',
            textTransform: 'uppercase',
            letterSpacing: '0.5px',
          }}
        >
          Draft Lottery Results
        </span>
      </div>

      {movedUp && (
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 12px',
            background: 'rgba(var(--accent-rgb),0.14)',
            border: '1px solid rgba(var(--accent-rgb),0.35)',
            borderRadius: 'var(--radius-sm)',
            marginBottom: 10,
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <span className="chip chip-hero" style={{ fontSize: 11 }}>
            {movedOwner && movedOwner !== movedUp.teamAbbr ? `${movedOwner} (from ${movedUp.teamAbbr})` : movedUp.teamAbbr}
          </span>
          <span>
            won the first lottery draw, up from{' '}
            <strong style={{ color: 'var(--amber)' }}>{movedUp.from}{getOrdinalSuffixD(movedUp.from)}</strong>
            {' '}to{' '}
            <strong style={{ color: 'var(--green)' }}>{movedUp.to}{getOrdinalSuffixD(movedUp.to)} overall</strong>
          </span>
        </div>
      )}

      {/* Order strip */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
        {orderAbbrs.slice(0, 16).map((abbr, i) => (
          <span
            key={i}
            className={i === 0 ? 'chip chip-hero' : 'chip'}
            style={{ fontSize: 11, fontWeight: i < 3 ? 700 : 500 }}
          >
            <span
              className={i === 0 ? undefined : 'muted'}
              style={{ marginRight: 3, fontSize: 10 }}
            >
              {i + 1}.
            </span>
            {ownerAbbrs?.[i] && ownerAbbrs[i] !== abbr ? <>{ownerAbbrs[i]} <span className="muted" style={{ fontSize: 10 }}>from {abbr}</span></> : abbr}
          </span>
        ))}
      </div>
    </div>
  )
}

function getOrdinalSuffixD(n: number): string {
  if (n >= 11 && n <= 13) return 'th'
  switch (n % 10) {
    case 1: return 'st'
    case 2: return 'nd'
    case 3: return 'rd'
    default: return 'th'
  }
}

// ─── combine tab ──────────────────────────────────────────────────────────────

/** A combine test: the score is out of ten. */
function StatBar(props: { value: number; color?: string }): JSX.Element {
  const pct = Math.min(100, Math.max(0, props.value * 10))
  return (
    <div
      style={{
        width: 52,
        height: 5,
        background: 'var(--bg3)',
        borderRadius: 999,
        overflow: 'hidden',
        display: 'inline-block',
        verticalAlign: 'middle',
      }}
    >
      <div
        style={{
          width: `${pct}%`,
          height: '100%',
          background: props.color ?? 'var(--cyan)',
          borderRadius: 999,
        }}
      />
    </div>
  )
}

function InterviewChip(props: { result: CombineRowView['interview'] }): JSX.Element {
  const map = {
    impressive: { cls: 'chip chip-success', label: 'Impressive' },
    solid: { cls: 'chip chip-violet', label: 'Solid' },
    concerning: { cls: 'chip chip-danger', label: 'Concerning' },
  } as const
  const { cls, label } = map[props.result]
  return <span className={cls} style={{ fontSize: 10 }}>{label}</span>
}

const INTERVIEW_RANK: Record<CombineRowView['interview'], number> = {
  concerning: 0, solid: 1, impressive: 2,
}

const COMBINE_COLS = sortColumns<CombineRowView>()([
  { key: 'rank', label: '#', value: (r) => r.rank, initialDir: 'asc', style: { width: 40 } },
  { key: 'name', label: 'Name', value: (r) => r.name },
  { key: 'position', label: 'Pos', value: (r) => r.position },
  { key: 'sprint', label: 'Sprint', value: (r) => r.sprint },
  { key: 'agility', label: 'Agility', value: (r) => r.agility },
  { key: 'strength', label: 'Strength', value: (r) => r.strength },
  { key: 'interview', label: 'Interview', value: (r) => INTERVIEW_RANK[r.interview] },
  { key: 'flags', label: '', style: { width: 64 } },
])

function CombineTab(props: { combine: CombineRowView[] }): JSX.Element {
  const nav = useNav()
  const byRank = useMemo(() => [...props.combine].sort((a, b) => a.rank - b.rank), [props.combine])
  const { sorted, sortKey, dir, sortBy } = useTableSort(byRank, COMBINE_COLS, { key: null })

  return (
    <Panel title="Pre-draft combine">
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <SortHeaders columns={COMBINE_COLS} sortKey={sortKey} dir={dir} onSort={sortBy} />
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => (
              <tr key={row.playerId}>
                <td className="num muted small">{row.rank}</td>
                <td>
                  <button
                    type="button"
                    className="player-link"
                    onClick={() => nav.navigate('player', { playerId: row.playerId })}
                  >
                    {row.name}
                  </button>
                </td>
                <td className="muted small">{row.position}</td>
                <td>
                  <div className="row" style={{ gap: 5 }}>
                    <StatBar value={row.sprint} color="var(--orange)" />
                    <span className="muted small mono">{row.sprint}</span>
                  </div>
                </td>
                <td>
                  <div className="row" style={{ gap: 5 }}>
                    <StatBar value={row.agility} color="var(--cyan)" />
                    <span className="muted small mono">{row.agility}</span>
                  </div>
                </td>
                <td>
                  <div className="row" style={{ gap: 5 }}>
                    <StatBar value={row.strength} color="var(--violet)" />
                    <span className="muted small mono">{row.strength}</span>
                  </div>
                </td>
                <td>
                  <InterviewChip result={row.interview} />
                </td>
                <td>
                  <div className="row" style={{ gap: 4 }}>
                    {row.riser && (
                      <span
                        className="chip chip-success"
                        style={{ fontSize: 10, padding: '1px 6px' }}
                      >
                        RISER
                      </span>
                    )}
                    {row.faller && (
                      <span
                        className="chip chip-danger"
                        style={{ fontSize: 10, padding: '1px 6px' }}
                      >
                        FALLER
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

// ─── staff war room: advice while on the clock ──────────────────────────────────

const ANGLE_STYLE: Record<DraftAdviceView['kind'], { chip: string; tint: string }> = {
  bpa: { chip: 'chip chip-hero', tint: 'rgba(var(--accent-rgb),0.10)' },
  need: { chip: 'chip chip-warn', tint: 'rgba(255,210,74,0.08)' },
  fit: { chip: 'chip chip-violet', tint: 'rgba(139,92,246,0.10)' },
  ceiling: { chip: 'chip chip-success', tint: 'rgba(95,208,104,0.08)' },
  safe: { chip: 'chip', tint: 'var(--bg1)' },
  faller: { chip: 'chip chip-warn', tint: 'rgba(255,210,74,0.08)' },
  conviction: { chip: 'chip chip-violet', tint: 'rgba(139,92,246,0.10)' },
}

function AdviceCard(props: {
  a: DraftAdviceView
  busy: boolean
  onDraft: (playerId: string) => void
}): JSX.Element {
  const { a, busy, onDraft } = props
  const style = ANGLE_STYLE[a.kind]
  return (
    <div
      style={{
        background: style.tint,
        border: '1px solid var(--line)',
        borderRadius: 'var(--radius-sm)',
        padding: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        minWidth: 240,
        flex: '1 1 240px',
      }}
    >
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <PlayerFace faceId={a.faceId} name={a.staffName} size={34} />
        <div style={{ lineHeight: 1.2 }}>
          <div style={{ fontWeight: 600, fontSize: 13 }}>{a.staffName}</div>
          <div className="muted" style={{ fontSize: 11 }}>{a.role}</div>
        </div>
        <div className="row" style={{ marginLeft: 'auto', gap: 4 }}>
          {a.isConsensus && (
            <span className="chip chip-hero" style={{ fontSize: 9 }} title="His pick is also the best player available — a clear-cut call">
              ★ Consensus
            </span>
          )}
          <span className={style.chip} style={{ fontSize: 10 }}>{a.angle}</span>
        </div>
      </div>
      <div className="row" style={{ gap: 6, alignItems: 'baseline' }}>
        <PlayerLink playerId={a.playerId} name={a.playerName} />
        <span className="muted" style={{ fontSize: 12 }}>{a.position} · #{a.rank}</span>
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--text)', opacity: 0.9, fontStyle: 'italic' }}>
        “{a.reason}”
      </div>
      <div className="row" style={{ gap: 8, alignItems: 'center', marginTop: 'auto' }}>
        <span className="muted small" title="This advisor's evaluation accuracy">
          Confidence {a.confidence}%
        </span>
        <button
          className="btn btn-primary"
          style={{ marginLeft: 'auto', padding: '3px 12px', fontSize: 12 }}
          disabled={busy}
          onClick={() => onDraft(a.playerId)}
        >
          Draft him
        </button>
      </div>
    </div>
  )
}

function StaffAdvicePanel(props: {
  advice: DraftAdviceView[]
  busy: boolean
  onDraft: (playerId: string) => void
}): JSX.Element {
  // Which advisors are giving you their take — toggle any in/out.
  const advisors = useMemo(() => {
    const seen = new Set<string>()
    const list: { id: string; name: string; role: string }[] = []
    for (const a of props.advice) {
      if (!seen.has(a.staffId)) { seen.add(a.staffId); list.push({ id: a.staffId, name: a.staffName, role: a.role }) }
    }
    return list
  }, [props.advice])
  // Default: only the 4 most important advisors are on (the engine emits them
  // first — Head Scout, Assistant GM, Head Coach, lead pro scout). The rest are
  // available but toggled off so the room isn't a wall of cards.
  const [hidden, setHidden] = useState<Set<string>>(
    () => new Set(advisors.slice(4).map((a) => a.id))
  )
  const toggle = (id: string): void =>
    setHidden((h) => { const n = new Set(h); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const shown = props.advice.filter((a) => !hidden.has(a.staffId))

  return (
    <Panel title="War room — your staff's recommendations">
      {advisors.length > 1 && (
        <div className="row" style={{ flexWrap: 'wrap', gap: 6, marginBottom: 10, alignItems: 'center' }}>
          <span className="muted small" style={{ marginRight: 2 }}>Ask:</span>
          {advisors.map((adv) => {
            const on = !hidden.has(adv.id)
            return (
              <button
                key={adv.id}
                type="button"
                className={`chip${on ? ' chip-violet' : ''}`}
                style={{ cursor: 'pointer', opacity: on ? 1 : 0.45, fontSize: 11 }}
                title={`${adv.role} — click to ${on ? 'hide' : 'show'}`}
                onClick={() => toggle(adv.id)}
              >
                {adv.name}
              </button>
            )
          })}
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {shown.map((a) => (
          <AdviceCard key={a.staffId + a.playerId} a={a} busy={props.busy} onDraft={props.onDraft} />
        ))}
      </div>
    </Panel>
  )
}

// ─── main screen ──────────────────────────────────────────────────────────────

// docs/DRAFT-PLAN-DESIGN.md §3: two tabs, Our board and Best available. The combine tab stays for now (Max's
// call, open); the round-by-round order is a toggle under the tabs.
type DraftTab = 'ours' | 'available' | 'combine'

/** Before the lottery sets the order there is no draft board: say when the
 *  draft is and what the GM can do about it now (QA: a raw "no draft in
 *  progress" warning stood here). */
function DraftNotOpen({ calendar }: { calendar: CalendarView | null }): JSX.Element {
  const nav = useNav()
  const today = calendar?.todayISO ?? ''
  const draftDay = (calendar?.entries ?? [])
    .filter((e) => e.kind === 'keydate' && /entry draft/i.test(e.label) && e.dateISO >= today)
    .sort((a, b) => a.dateISO.localeCompare(b.dateISO))[0]
  const lottery = (calendar?.entries ?? [])
    .find((e) => e.kind === 'keydate' && /lottery/i.test(e.label) && e.dateISO >= today)
  const year = draftDay ? draftDay.dateISO.slice(0, 4) : null
  return (
    <div className="panel draft-not-open" data-testid="draft-not-open">
      <div className="draft-not-open-icon"><Icon size={24}><Icons.Draft /></Icon></div>
      <div className="draft-not-open-body">
        <div className="draft-not-open-kicker">The draft board opens with the lottery</div>
        <h2 className="draft-not-open-title">
          {draftDay ? <>The {year} Entry Draft is on {fmtDate(draftDay.dateISO)}</> : <>The next Entry Draft is in late June</>}
        </h2>
        <p className="draft-not-open-text">
          {lottery ? <>The lottery draws the order on {fmtDate(lottery.dateISO)}, then the combine. </> : <>The lottery draws the order first, then the combine. </>}
          Until then the job is knowing the class: put your scouts on it and read what they send back.
        </p>
        <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
          <button className="btn btn-primary btn-sm" onClick={() => nav.navigate('scoutingDraft')}>Draft rankings →</button>
          <button className="btn btn-ghost btn-sm" onClick={() => nav.navigate('scoutingCoverage')}>Assign scouts →</button>
          <button className="btn btn-ghost btn-sm" onClick={() => nav.navigate('calendar')}>Calendar →</button>
        </div>
      </div>
    </div>
  )
}

export function DraftScreen(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  // The draft board exists from the lottery to the end of the summer. Outside
  // that window (the season, a new career's first summer) don't ask the worker
  // for it — it answers "no draft in progress" — and show when it comes instead.
  const { data, loading, error: rawError, refetch } = useScreenData<DraftView>(
    async () => {
      const dash = await client.getDashboard()
      if (dash.type === 'dashboard' && dash.dashboard.phase !== 'offseason') return dash
      const tp = await client.getTentpoles()
      if (tp.type === 'tentpoles' && !tp.tentpoles.lottery) return tp
      return client.getDraft()
    },
    (r) => (r.type === 'draft' ? r.draft : null)
  )
  const error = rawError && /no draft in progress/i.test(rawError) ? null : rawError
  const { data: calendar } = useScreenData<CalendarView>(
    () => client.getCalendar(),
    (r) => (r.type === 'calendar' ? r.calendar : null)
  )

  const { data: tentpoles } = useScreenData<TentpoleView>(
    () => client.getTentpoles(),
    (r) => (r.type === 'tentpoles' ? r.tentpoles : null)
  )

  const [tab, setTab] = useState<DraftTab>('ours')
  const [showOrder, setShowOrder] = useState(false)
  // No board of our own yet (the scouts haven't ranked the class): open on Best available instead of an empty tab.
  const noBoard = !!data && !data.prospects.some((p) => p.scoutRank !== undefined)
  useEffect(() => { if (noBoard && !data?.complete) setTab((t) => (t === 'ours' ? 'available' : t)) }, [noBoard, data?.complete])
  const [busy, setBusy] = useState(false)
  const [mutErr, setMutErr] = useState<string | null>(null)

  async function handleDraft(playerId: string) {
    setBusy(true)
    setMutErr(null)
    const r = await client.draftPlayer(playerId)
    setBusy(false)
    if (r.type === 'error') {
      setMutErr(r.message)
    } else {
      const him = data?.prospects.find((p) => p.playerId === playerId)
      const at = data?.board[data.onClockIndex]?.overallPick
      toast(him && at ? `${him.name} is ours, ${ordinal(at)} overall.` : 'Pick made.', 'success')
      refetch()
      bumpRefresh()
    }
  }

  async function handleSimToMyPick() {
    setBusy(true)
    setMutErr(null)
    const r = await client.advanceDraft()
    setBusy(false)
    if (r.type === 'error') {
      setMutErr(r.message)
    } else {
      refetch()
      bumpRefresh()
    }
  }

  async function handleSimNextPick() {
    setBusy(true)
    setMutErr(null)
    const r = await client.simNextPick()
    setBusy(false)
    if (r.type === 'error') {
      setMutErr(r.message)
    } else {
      refetch()
      bumpRefresh()
    }
  }

  async function handleAutoDraft() {
    setBusy(true)
    setMutErr(null)
    const r = await client.autoDraft()
    setBusy(false)
    if (r.type === 'error') {
      setMutErr(r.message)
    } else {
      toast('Draft completed — best available auto-picked for your club.', 'success')
      refetch()
      // Loop audit F2: the topbar's Continue reads the SHELL dashboard. Without
      // this bump it kept saying "Go to the entry draft" over a finished draft.
      bumpRefresh()
    }
  }

  /** Draft done → back to the summer desk. Navigation ONLY (loop audit F2):
   *  this used to call advanceOffseason() on every click, so walking between
   *  this screen and the desk silently spent the re-signing window, July 1
   *  and dev camp. Time moves on the topbar's Continue, nowhere else. */
  function handleProceed() {
    bumpRefresh()
    nav.navigate('offseason')
  }

  return (
    <section className="draft-room">
      <ScreenHeader title={data ? t('screen.draftYear', { year: data.year }) : t('screen.draft')} help="draft">
        {data && data.userIsOnClock && (
          <span className="chip chip-warn">You are on the clock</span>
        )}
      </ScreenHeader>

      <ScreenStateNotices
        loading={loading && !data}
        error={error}
        empty={false}
        emptyText=""
      />
      {!loading && !error && !data && <DraftNotOpen calendar={calendar ?? null} />}

      {mutErr && <Notice kind="warn">{mutErr}</Notice>}

      {/* Lottery banner — show whenever lottery data available (offseason) */}
      {tentpoles?.lottery && (
        <div style={{ marginBottom: 'var(--sp-4)' }}>
          <LotteryBanner lottery={tentpoles.lottery} />
        </div>
      )}

      {data && (
        <div className="stack">
          {/* clock strip + controls */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <ClockStrip data={data} />
            </div>
            {data.notOpenYet && (
              <span className="muted" data-testid="draft-not-open">
                The draft opens on draft day, after the war room sits. Continue takes you there.
              </span>
            )}
            {!data.complete && !data.notOpenYet && !data.userIsOnClock && (
              <button
                className="btn"
                disabled={busy}
                onClick={handleSimNextPick}
                title="Advance one pick"
              >
                {busy ? '…' : 'Sim next pick'}
              </button>
            )}
            {!data.complete && !data.notOpenYet && !data.userIsOnClock && (
              <button
                className="btn btn-primary"
                disabled={busy}
                onClick={handleSimToMyPick}
              >
                {busy ? 'Simming…' : 'Sim to my pick'}
              </button>
            )}
            {!data.complete && !data.notOpenYet && (
              <button
                className="btn"
                disabled={busy}
                onClick={handleAutoDraft}
                title="Auto-pick best available for your remaining picks and finish the draft"
              >
                {busy ? 'Simming…' : 'Sim entire draft'}
              </button>
            )}
            {data.complete && (
              <button
                className="btn btn-primary"
                disabled={busy}
                onClick={handleProceed}
              >
                Back to the offseason desk →
              </button>
            )}
          </div>

          {/* war room — staff recommendations while you're on the clock */}
          {data.userIsOnClock && data.advice && data.advice.length > 0 && (
            <StaffAdvicePanel advice={data.advice} busy={busy} onDraft={handleDraft} />
          )}

          {/* the war room's plan for our next pick: the auto-pick follows exactly this */}
          {data.planLine && !data.complete && (
            <div className="dp-planline" data-testid="draft-planline" key={data.planLine.overall + data.planLine.text}>
              <strong style={{ whiteSpace: 'nowrap' }}>Our {ordinal(data.planLine.overall)}</strong>
              <span>{data.planLine.text}.</span>
              {data.userIsOnClock && data.planLine.targets[0] && (
                <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => void handleDraft(data.planLine!.targets[0]!.playerId)}>
                  Take {data.planLine.targets[0].name}
                </button>
              )}
            </div>
          )}

          {/* who picking before us may take the kids we want */}
          {data.wanted && data.wanted.length > 0 && !data.complete && (
            <div className="dp-wanted" data-testid="draft-wanted">
              <div className="dp-wanted-h">Who else wants him</div>
              {data.wanted.map((w) => (
                <div key={w.playerId} className="dp-wanted-kid" data-testid="draft-wanted-kid">
                  <div className="dp-wanted-name">
                    <PlayerLink playerId={w.playerId} name={w.name} /> <span className="muted">{w.position}</span>
                    <div className={w.myGuy ? 'dp-myguy' : 'muted small'}>{w.why}</div>
                  </div>
                  <div className="dp-wanted-words">
                    {w.rivals.map((r) => (
                      <div key={r.teamId} className="dp-wanted-word">
                        <span className={`dp-heat dp-heat-${r.heat}`}>{r.abbr} {ordinal(r.at)}</span>
                        <span>{r.text}</span>
                      </div>
                    ))}
                    {w.rivals.length === 0 && (
                      <div className="muted">
                        {w.before === 0
                          ? `Nobody picks before our ${ordinal(w.nextPick)}.`
                          : `${w.before === 1 ? 'One club picks' : `${w.before} clubs pick`} before our ${ordinal(w.nextPick)}. We've heard nothing about any of them and ${w.name.split(' ').slice(-1)[0]}.`}
                      </div>
                    )}
                  </div>
                  {w.jump && (
                    <button
                      type="button" className="btn btn-sm" title={w.jump.detail}
                      onClick={() => nav.navigate('trades', { teamId: w.jump!.teamId, givePicks: w.jump!.givePicks.join(','), receivePicks: w.jump!.receivePicks.join(',') })}
                    >{w.jump.label}</button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* tab strip */}
          <div className="tabs" style={{ marginBottom: 0 }}>
            <button
              className={`tab${tab === 'ours' ? ' active' : ''}`}
              onClick={() => setTab('ours')}
              data-testid="draft-tab-ours"
            >
              {data.complete ? 'The picks' : 'Our board'}
            </button>
            <button
              className={`tab${tab === 'available' ? ' active' : ''}`}
              onClick={() => setTab('available')}
            >
              {data.complete ? 'Not picked' : 'Best available'}
              <span className="badge" style={{ marginLeft: 6 }}>
                {data.prospects.filter((p) => !p.drafted).length}
              </span>
            </button>
            {tentpoles?.combine && tentpoles.combine.length > 0 && (
              <button
                className={`tab${tab === 'combine' ? ' active' : ''}`}
                onClick={() => setTab('combine')}
              >
                Combine
                <span className="badge" style={{ marginLeft: 6 }}>
                  {tentpoles.combine.length}
                </span>
              </button>
            )}
          </div>

          {!data.complete && <div>
            <button className="btn btn-ghost btn-sm" onClick={() => setShowOrder((v) => !v)} data-testid="draft-order-toggle">
              {showOrder ? 'Hide the pick order' : 'Show the pick order, round by round'}
            </button>
          </div>}
          {(data.complete ? tab === 'ours' : showOrder) && (
            <DraftBoard board={data.board} onClockIndex={data.onClockIndex} />
          )}

          {tab === 'ours' && !data.complete && (
            <BestAvailable
              mode="ours"
              prospects={data.prospects}
              userIsOnClock={data.userIsOnClock}
              busy={busy}
              onDraft={handleDraft}
            />
          )}

          {tab === 'available' && (
            <BestAvailable
              over={data.complete}
              prospects={data.prospects}
              userIsOnClock={data.userIsOnClock}
              busy={busy}
              onDraft={handleDraft}
            />
          )}

          {tab === 'combine' && (
            tentpoles?.combine && tentpoles.combine.length > 0 ? (
              <CombineTab combine={tentpoles.combine} />
            ) : (
              <Notice kind="warn">Combine results not available yet.</Notice>
            )
          )}
        </div>
      )}
    </section>
  )
}
