/**
 * The Playoffs (docs/PLAYOFFS.md §4): one screen, no scroll. The bracket runs
 * from both edges to the middle (one conference on the left, the other on the
 * right, the first round outermost, the Final in the centre), joined by
 * connector lines. Your club carries the standings' violet bar; the leader of
 * each series is lit, the beaten club dimmed. A strip above it holds your live
 * series (score, stakes, the staff meeting) or, when you are out, the skip
 * buttons. Any series opens to its games (score, OT/2OT, the game-winner) and
 * its story. In the regular season it shows the bracket today's standings
 * would seed, labelled as such. A league whose format the two-sided bracket
 * cannot draw gets the rounds as plain columns.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PlayoffBracketView, SeriesView, WorkerResponse } from '../../worker/protocol'
import { TeamCrest } from '../components/Crest'
import { Notice, ScreenHeader } from '../components/ui'
import { fmtDate } from '../components/format'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { useClient, useScreenData } from '../hooks/useSim'
import { useShellActions } from '../components/ActionsContext'
import { useNav } from '../components/NavContext'
import { t } from '../i18n'

type Side = SeriesView['highSeed']

/** One box in the bracket: a real series, or a slot still being decided
 *  (with whichever of its two clubs are already through). */
interface Slot {
  key: string
  series?: SeriesView
  known: Array<Side | null>
}

interface Layout {
  left: string
  right: string
  /** Conference rounds, outermost first: [round][slot]. */
  leftCols: Slot[][]
  rightCols: Slot[][]
  /** Null when the two sides are divisions that play for a title each (promotion and relegation). */
  final: Slot | null
  roundNames: string[]
  finalName: string
}

const winnerOf = (s: SeriesView | undefined): Side | null =>
  s && s.finished ? (s.highSeed.wins > s.lowSeed.wins ? s.highSeed : s.lowSeed) : null

const slotWinner = (slot: Slot | undefined): Side | null => (slot?.series ? winnerOf(slot.series) : null)

/** Lay the bracket out two-sided, or null when the format does not fit it
 *  (one conference, an odd field, rounds that do not halve). */
function twoSided(data: PlayoffBracketView): Layout | null {
  const R = data.rounds.length
  if (R < 2) return null
  const r1 = data.rounds[0]!.series
  const confs = [...new Set(r1.map((s) => s.conference))]
  if (confs.length !== 2 || confs.some((c) => !c)) return null
  const ordered = (data.conferences ?? []).filter((c) => confs.includes(c))
  const names = (ordered.length === 2 ? ordered : confs) as string[]
  const left = names.find((c) => /east/i.test(c)) ?? names[0]!
  const right = names.find((c) => c !== left)!
  const n1 = r1.filter((s) => s.conference === left).length
  // Two divisions with a final each: every round belongs to one side and nothing meets in the middle.
  const apart = n1 === 2 ** (R - 1)
  if (n1 !== r1.length / 2 || (!apart && n1 !== 2 ** (R - 2))) return null
  const sideRounds = apart ? R : R - 1

  const column = (conf: string): Slot[][] => {
    const cols: Slot[][] = []
    for (let r = 0; r < sideRounds; r++) {
      const want = n1 / 2 ** r
      const real = data.rounds[r]!.series.filter((s) => s.conference === conf)
      if (real.length === want) {
        cols.push(real.map((s) => ({ key: s.seriesId, series: s, known: [] })))
      } else {
        const prev = cols[r - 1] ?? []
        cols.push(Array.from({ length: want }, (_, i) => ({
          key: `${conf}-r${r + 1}-${i}`,
          known: [slotWinner(prev[2 * i]), slotWinner(prev[2 * i + 1])],
        })))
      }
    }
    return cols
  }
  const leftCols = column(left)
  const rightCols = column(right)
  const finalSeries = data.rounds[R - 1]!.series[0]
  const final: Slot | null = apart ? null : finalSeries
    ? { key: finalSeries.seriesId, series: finalSeries, known: [] }
    : { key: 'final', known: [slotWinner(leftCols[R - 2]?.[0]), slotWinner(rightCols[R - 2]?.[0])] }
  return {
    left, right, leftCols, rightCols, final,
    roundNames: data.rounds.slice(0, sideRounds).map((r) => r.name),
    finalName: apart ? '' : data.rounds[R - 1]!.name,
  }
}

export function PlayoffsScreen(): JSX.Element {
  const client = useClient()
  const actions = useShellActions()
  const nav = useNav()
  const { data, loading, error } = useScreenData<PlayoffBracketView>(
    async (): Promise<WorkerResponse> => {
      const real = await client.getPlayoffs()
      if (real.type === 'playoffs' && real.playoffs) return real
      return client.getProjectedPlayoffs()
    },
    (r) => (r.type === 'playoffs' ? r.playoffs : null)
  )
  // Springs on file: in season the stats button shows only when there is one to read.
  const { data: springs } = useScreenData<number>(
    () => client.getPlayoffStats(),
    (r) => (r.type === 'playoffStats' ? r.stats.years.length : null)
  )
  const [openId, setOpenId] = useState<string | null>(null)

  const statsButton = (
    <button type="button" className="btn btn-ghost" onClick={() => nav.navigate('playoffStats')} data-testid="to-playoff-stats">
      {t('po.toStats')}
    </button>
  )

  if (error) {
    return (
      <section className="stack">
        <ScreenHeader title={t('screen.playoffs')} />
        <Notice kind="warn">{error}</Notice>
      </section>
    )
  }
  if (!data) {
    return (
      <section className="stack">
        <ScreenHeader title={t('screen.playoffs')}>{!loading && (springs ?? 0) > 0 && statsButton}</ScreenHeader>
        <Notice kind="info">{loading ? t('po.loading') : t('po.notStarted')}</Notice>
      </section>
    )
  }

  const projected = !!data.projected
  const winsNeeded = Math.ceil(data.bestOf / 2)
  const all = data.rounds.flatMap((r) => r.series)
  const mine = data.userSeriesId ? all.find((s) => s.seriesId === data.userSeriesId) : undefined
  const roundName = (n: number): string => data.rounds.find((r) => r.round === n)?.name ?? ''
  const opened = openId ? all.find((s) => s.seriesId === openId) : undefined
  const layout = twoSided(data)
  const userTeamId = data.userTeamId ?? ''

  return (
    <section className="dash-viewport po-screen">
      <ScreenHeader title={t('screen.playoffsYear', { year: data.year + 1 }) /* named for the spring they are played in */}>
        {projected && <span className="chip chip-info" data-testid="po-projected">{t('po.projected')}</span>}
        {data.championTeamName && (
          <span className="chip chip-warn"><Icon size={14}><Icons.Trophy /></Icon> {t('po.champions')}: {data.championTeamName}</span>
        )}
        <span style={{ flex: 1 }} />
        {/* In season the stats have no tab of their own: last spring's are a button away. */}
        {projected && (springs ?? 0) > 0 && statsButton}
      </ScreenHeader>

      {projected && <div className="muted small po-strip-note">{t('po.projectedNote')}</div>}

      {!projected && mine && data.userAlive && !data.championTeamName && (
        <YourSeries
          series={mine}
          roundName={roundName(mine.round)}
          meetingDue={!!data.meetingDue}
          onMeeting={() => nav.navigate('staffBriefing')}
          onOpen={() => setOpenId(mine.seriesId)}
        />
      )}

      {!projected && !data.championTeamName && (!data.userQualified || !data.userAlive) && (() => {
        // Out of it: the bracket plays a night at a time and the desk stays
        // open. Skipping ahead is offered here, by name, and never forced.
        const live = data.rounds.find((r) => r.series.some((s) => !s.finished)) ?? data.rounds[data.rounds.length - 1]
        const last = !!live && live.round >= data.rounds.length
        return (
          <div className="panel po-strip" data-testid="playoff-skip">
            <div style={{ flex: 1, minWidth: 240 }}>
              <div style={{ fontWeight: 700 }}>{data.userQualified ? t('po.out.eliminated') : t('po.out.missed')}</div>
              <div className="muted small">{t('po.out.note')}</div>
            </div>
            {!last && live && (
              <button className="btn" disabled={actions.busy} onClick={() => actions.skipPlayoffs('round')}>
                {t('po.skip.round', { round: live.name })}
              </button>
            )}
            <button className="btn" disabled={actions.busy} onClick={() => actions.skipPlayoffs('cup')}>{t('po.skip.cup')}</button>
            <button className="btn btn-ghost" disabled={actions.busy} onClick={() => actions.skipPlayoffs('draft')}>{t('po.skip.draft')}</button>
          </div>
        )
      })()}

      {layout
        ? <TwoSidedBracket layout={layout} data={data} userTeamId={userTeamId} winsNeeded={winsNeeded} openId={openId} onOpen={setOpenId} />
        : <ColumnBracket data={data} userTeamId={userTeamId} winsNeeded={winsNeeded} openId={openId} onOpen={setOpenId} />}

      {opened && <SeriesModal series={opened} roundName={roundName(opened.round)} onClose={() => setOpenId(null)} />}
    </section>
  )
}

/** The stakes chip: louder when a season is on the line. */
function StakesChip(props: { label: string }): JSX.Element | null {
  const { label } = props
  if (!label) return null
  const loud = /Game 7|deciding game|close it out/.test(label)
  return <span className={`chip ${loud ? 'chip-danger' : 'chip-info'}`} data-testid="series-stakes">{label}</span>
}

/** Your live series, one line above the bracket. */
function YourSeries(props: { series: SeriesView; roundName: string; meetingDue: boolean; onMeeting: () => void; onOpen: () => void }): JSX.Element {
  const { series, roundName, meetingDue, onMeeting, onOpen } = props
  const hi = series.highSeed
  const lo = series.lowSeed
  return (
    <div className="panel po-strip po-strip-mine" data-testid="series-spotlight">
      <span className="stat-tile-k">{t('po.yourSeries')} · {roundName}</span>
      <span className="po-strip-score">
        <TeamCrest className="crest" teamId={hi.teamId} abbr={hi.abbr.slice(0, 2)} style={{ width: 24, height: 24, fontSize: 10 }} />
        <b>{hi.abbr}</b>
        <span className="po-strip-num">{hi.wins}–{lo.wins}</span>
        <b>{lo.abbr}</b>
        <TeamCrest className="crest" teamId={lo.teamId} abbr={lo.abbr.slice(0, 2)} style={{ width: 24, height: 24, fontSize: 10 }} />
      </span>
      <span className="muted small" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{series.seriesLine ?? series.statusLabel}{series.upcoming?.[0] ? ` · ${fmtDate(series.upcoming[0].date)}` : ''}</span>
      <StakesChip label={series.stakesLabel ?? ''} />
      <span style={{ flex: 1 }} />
      <button className="btn" onClick={onOpen}>{t('po.openSeries')}</button>
      {meetingDue && (
        <button className="btn btn-primary" onClick={onMeeting} data-testid="playoff-meeting">{t('po.meeting')}</button>
      )}
    </div>
  )
}

interface BracketProps {
  data: PlayoffBracketView
  userTeamId: string
  winsNeeded: number
  openId: string | null
  onOpen: (id: string | null) => void
}

/** East | rounds stepping in | Final | rounds stepping out | West, with lines. */
function TwoSidedBracket(props: BracketProps & { layout: Layout }): JSX.Element {
  const { layout, data, userTeamId, winsNeeded, openId, onOpen } = props
  const wrap = useRef<HTMLDivElement>(null)
  const [lines, setLines] = useState<Array<{ d: string; hot: boolean }>>([])
  const R = layout.leftCols.length + 1 // columns to the middle, the middle included

  // Connector lines from each pair of boxes to the box they feed, measured off
  // the laid-out boxes so they follow the window at any size.
  useLayoutEffect(() => {
    const el = wrap.current
    if (!el) return
    const draw = (): void => {
      const box = el.getBoundingClientRect()
      const rect = (id: string): DOMRect | null => el.querySelector<HTMLElement>(`[data-slot="${id}"]`)?.getBoundingClientRect() ?? null
      const hotOf = (id: string): boolean => el.querySelector<HTMLElement>(`[data-slot="${id}"]`)?.dataset.hot === '1'
      const out: Array<{ d: string; hot: boolean }> = []
      const link = (from: string, to: string, side: 'L' | 'R'): void => {
        const a = rect(from)
        const b = rect(to)
        if (!a || !b) return
        const x1 = (side === 'L' ? a.right : a.left) - box.left
        const x2 = (side === 'L' ? b.left : b.right) - box.left
        const y1 = a.top + a.height / 2 - box.top
        const y2 = b.top + b.height / 2 - box.top
        const xm = (x1 + x2) / 2
        out.push({ d: `M${x1},${y1} H${xm} V${y2} H${x2}`, hot: hotOf(from) })
      }
      for (const side of ['L', 'R'] as const) {
        const cols = side === 'L' ? layout.leftCols : layout.rightCols
        cols.forEach((col, c) => {
          col.forEach((_, i) => {
            const to = c + 1 < cols.length ? `${side}${c + 1}-${Math.floor(i / 2)}` : 'F'
            link(`${side}${c}-${i}`, to, side)
          })
        })
      }
      setLines(out)
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(el)
    return () => ro.disconnect()
  }, [layout])

  const columns = R - 1
  const template = `repeat(${columns}, minmax(0, 1fr)) minmax(0, 1.2fr) repeat(${columns}, minmax(0, 1fr))`
  const champ = layout.final ? slotWinner(layout.final) : slotWinner(layout.leftCols[columns - 1]?.[0])
  const second = layout.final ? null : slotWinner(layout.rightCols[columns - 1]?.[0])

  const renderCol = (side: 'L' | 'R', col: Slot[], c: number): JSX.Element => (
    <div key={`${side}${c}`} className="po-col" style={{ gridRow: 3, gridColumn: side === 'L' ? c + 1 : 2 * R - 1 - c }}>
      {col.map((slot, i) => (
        <SeriesBox key={slot.key} id={`${side}${c}-${i}`} slot={slot} userTeamId={userTeamId} winsNeeded={winsNeeded} open={openId === slot.series?.seriesId} onOpen={onOpen} projected={!!data.projected} />
      ))}
    </div>
  )

  return (
    <div className="po-bracket" ref={wrap} data-testid="playoff-bracket" style={{ gridTemplateColumns: template }}>
      <svg className="po-lines" aria-hidden="true">
        {lines.map((l, i) => <path key={i} d={l.d} className={l.hot ? 'is-hot' : undefined} />)}
      </svg>
      <div className="po-conf" style={{ gridRow: 1, gridColumn: `1 / span ${columns}` }}>{layout.left}</div>
      <div className="po-conf" style={{ gridRow: 1, gridColumn: `${columns + 2} / span ${columns}` }}>{layout.right}</div>
      {layout.roundNames.map((name, c) => (
        <div key={`ln${c}`} className="po-round" style={{ gridRow: 2, gridColumn: c + 1 }}>{name}</div>
      ))}
      <div className="po-round po-round-final" style={{ gridRow: 2, gridColumn: columns + 1 }}>{layout.finalName}</div>
      {layout.roundNames.map((name, c) => (
        <div key={`rn${c}`} className="po-round" style={{ gridRow: 2, gridColumn: 2 * R - 1 - c }}>{name}</div>
      ))}
      {layout.leftCols.map((col, c) => renderCol('L', col, c))}
      <div className="po-col po-center" style={{ gridRow: 3, gridColumn: columns + 1 }}>
        <div className="po-center-top">
          {champ && (
            <div className="po-champ" data-testid="po-champion">
              <Icon size={24}><Icons.Trophy /></Icon>
              <span>{champ.name}</span>
            </div>
          )}
        </div>
        {layout.final && <SeriesBox id="F" slot={layout.final} userTeamId={userTeamId} winsNeeded={winsNeeded} open={openId === layout.final.series?.seriesId} onOpen={onOpen} big projected={!!data.projected} />}
        {!layout.final && (
          <div className="small" style={{ textAlign: 'center' }}>
            {second ? t('po.secondWon', { team: second.name, division: layout.right }) : <span className="muted">{t('po.secondPrize', { division: layout.right })}</span>}
          </div>
        )}
        <div className="po-center-bottom">
          {data.memories && data.memories.length > 0 && (
            <div className="po-memories">
              <div className="po-memories-k">{t('po.memories')}</div>
              {data.memories.slice(0, 3).map((m) => <div key={m} className="small">{m}</div>)}
            </div>
          )}
        </div>
      </div>
      {layout.rightCols.map((col, c) => renderCol('R', col, c))}
    </div>
  )
}

/** Any other format: the rounds as columns, left to right. */
function ColumnBracket(props: BracketProps): JSX.Element {
  const { data, userTeamId, winsNeeded, openId, onOpen } = props
  return (
    <div className="po-columns" data-testid="playoff-bracket">
      {data.rounds.map((round, r) => (
        <div key={round.round} className="po-columns-col">
          <div className="po-round">{round.name}</div>
          <div className="po-col">
            {round.series.length === 0 && (
              <div className="muted small po-wait">{t('po.waiting', { round: data.rounds[r - 1]?.name ?? '' })}</div>
            )}
            {round.series.map((s) => (
              <SeriesBox key={s.seriesId} id={s.seriesId} slot={{ key: s.seriesId, series: s, known: [] }} userTeamId={userTeamId} winsNeeded={winsNeeded} open={openId === s.seriesId} onOpen={onOpen} projected={!!data.projected} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

/** One series in the bracket: two clubs, seeds, wins; click to open its games. */
function SeriesBox(props: { id: string; slot: Slot; userTeamId: string; winsNeeded: number; open: boolean; onOpen: (id: string | null) => void; big?: boolean; projected?: boolean }): JSX.Element {
  const { id, slot, userTeamId, winsNeeded, open, onOpen, big, projected } = props
  const s = slot.series
  const sides: Array<Side | null> = s ? [s.highSeed, s.lowSeed] : [slot.known[0] ?? null, slot.known[1] ?? null]
  const winner = winnerOf(s)
  const mine = sides.some((x) => x?.teamId === userTeamId)
  const hot = !!winner && winner.teamId === userTeamId
  const games = s?.games.length ?? 0
  const decider = s && !s.finished && /Game 7|deciding game|close it out/.test(s.stakesLabel ?? '')
  const cls = ['po-box', big ? 'po-box-big' : '', mine ? 'has-user' : '', open ? 'is-open' : '', s ? '' : 'is-tbd'].filter(Boolean).join(' ')
  const body = (
    <>
      {sides.map((side, i) => {
        const other = sides[1 - i]
        if (!side) {
          return (
            <div key={i} className="po-row is-empty">
              <span className="po-crest-empty" />
              <span className="po-abbr muted">{t('po.tbd')}</span>
            </div>
          )
        }
        const leading = !!s && !!other && side.wins > other.wins
        const out = !!winner && winner.teamId !== side.teamId
        const rowCls = ['po-row', side.teamId === userTeamId ? 'is-user' : '', leading ? 'is-lead' : '', out ? 'is-out' : '', winner?.teamId === side.teamId ? 'is-won' : ''].filter(Boolean).join(' ')
        return (
          <div key={side.teamId} className={rowCls}>
            <TeamCrest className="crest po-crest" teamId={side.teamId} abbr={side.abbr.slice(0, 2)} />
            <span className="po-seed">{side.seed || ''}</span>
            <span className="po-abbr">{side.abbr}</span>
            <span className="po-name">{side.name}</span>
            {s && !projected && <span className="po-wins" title={`${side.wins} of ${winsNeeded}`}>{side.wins}</span>}
          </div>
        )
      })}
      {s && games > 0 && (
        <div className="po-foot">
          <span>{s.seriesLine ?? s.statusLabel}</span>
          {decider && <span className="chip chip-danger po-foot-chip">{(s.stakesLabel ?? '').startsWith('Game 7') ? 'G7' : (s.stakesLabel ?? '').endsWith('deciding game') ? 'Decider' : 'Close-out'}</span>}
        </div>
      )}
    </>
  )
  // A projected pairing has no games to open: it is a box, not a button.
  if (!s || projected) return <div className={cls} data-slot={id}>{body}</div>
  return (
    <button type="button" className={cls} data-slot={id} data-hot={hot ? '1' : '0'} data-testid="series-card" onClick={() => onOpen(open ? null : s.seriesId)} title={t('po.openSeries')}>
      {body}
    </button>
  )
}

/** A series opened from the bracket: every game (score, overtime, who won it) and the story. */
function SeriesModal(props: { series: SeriesView; roundName: string; onClose: () => void }): JSX.Element {
  const { series, roundName, onClose } = props
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const hi = series.highSeed
  const lo = series.lowSeed
  const lines = series.storylines ?? []
  const leaders = series.leaders ?? []
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal po-modal" role="dialog" aria-modal="true" data-testid="series-story" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <div style={{ minWidth: 0 }}>
            <h2 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <TeamCrest className="crest" teamId={hi.teamId} abbr={hi.abbr.slice(0, 2)} style={{ width: 26, height: 26, fontSize: 10 }} />
              {hi.abbr} <span className="po-strip-num">{hi.wins}–{lo.wins}</span> {lo.abbr}
              <TeamCrest className="crest" teamId={lo.teamId} abbr={lo.abbr.slice(0, 2)} style={{ width: 26, height: 26, fontSize: 10 }} />
            </h2>
            <div className="muted small" style={{ marginTop: 4, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span>{hi.name} ({hi.seed}) · {lo.name} ({lo.seed})</span>
              <span>· {roundName} · {series.seriesLine ?? series.statusLabel}</span>
              <StakesChip label={series.stakesLabel ?? ''} />
            </div>
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label={t('po.close')}>×</button>
        </header>
        <div style={{ padding: '12px 18px', overflow: 'auto' }}>
          <div className="stat-tile-k" style={{ marginBottom: 6 }}>{t('po.games')}</div>
          <table className="table po-games">
            <colgroup>
              <col style={{ width: 40 }} /><col style={{ width: 84 }} /><col style={{ width: 22 }} /><col style={{ width: 84 }} /><col style={{ width: 60 }} /><col />
            </colgroup>
            <tbody>
              {series.games.map((g) => {
                const homeWon = g.homeGoals > g.awayGoals
                return (
                  <tr key={g.gameNumber}>
                    <td className="muted">G{g.gameNumber}</td>
                    <td style={{ fontWeight: homeWon ? 400 : 700 }}>{g.awayAbbr} {g.awayGoals}</td>
                    <td className="muted">@</td>
                    <td style={{ fontWeight: homeWon ? 700 : 400 }}>{g.homeAbbr} {g.homeGoals}</td>
                    <td>{g.overtime ? <span className="chip chip-warn po-ot">{(g.otPeriods ?? 1) > 1 ? t('po.multiOt', { n: g.otPeriods ?? 1 }) : t('po.ot')}</span> : ''}</td>
                    <td className="muted small">{g.winnerGoal ? t('po.gwg', { name: g.winnerGoal }) : ''}</td>
                  </tr>
                )
              })}
              {(series.upcoming ?? []).map((g, i) => (
                <tr key={g.gameNumber} className="muted">
                  <td>G{g.gameNumber}</td>
                  <td>{g.awayAbbr}</td>
                  <td>@</td>
                  <td>{g.homeAbbr}</td>
                  <td colSpan={2} className="small">{fmtDate(g.date)}{i === 0 ? ` · ${t('po.next')}` : g.ifNeeded ? ` · ${t('po.ifNeeded')}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {(lines.length > 0 || leaders.length > 0) && (
            <div style={{ display: 'grid', gridTemplateColumns: lines.length > 0 ? 'minmax(0,3fr) minmax(0,2fr)' : 'minmax(0,1fr)', gap: 16, marginTop: 12 }}>
              {lines.length > 0 && (
                <div>
                  {lines.map((l) => <p key={l} style={{ margin: '0 0 6px', lineHeight: 1.45 }}>{l}</p>)}
                </div>
              )}
              <div>
                {leaders.map((l) => (
                  <div key={`${l.label}${l.name}`} className="small" style={{ display: 'flex', gap: 6, padding: '2px 0' }}>
                    <span className="muted" style={{ width: 70, flexShrink: 0 }}>{l.label}</span>
                    <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.name} <span className="muted">{l.teamAbbr}</span></span>
                    <span style={{ fontVariantNumeric: 'tabular-nums' }}>{l.line}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
