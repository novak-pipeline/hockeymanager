/**
 * The scouting combine: the event screen for the June 1 press.
 *
 * The GM's own targets are the main thing: what each measured and tested, where
 * that put him in the field, how his interviews went, and how much thicker the
 * club's file on him is than it was a week ago. The club has a handful of
 * sit-downs to spend. Beside them: what the week did for the scouts' knowledge
 * of the whole class, and who moved on the lists and why. Every number is the
 * sim's own (Career.getCombine).
 */
import { useMemo, useState } from 'react'
import type { CombineEventRowView, CombineEventView } from '../../engine/career/views'
import { PlayerLink } from '../components/NavContext'
import { PlayerFace } from '../components/PlayerFace'
import { FlagIcon } from '../components/FlagIcon'
import { useShellActions } from '../components/ActionsContext'
import { Notice, ScreenHeader } from '../components/ui'
import { useClient, useScreenData } from '../hooks/useSim'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { bumpRefresh, toast } from '../components/store'
import { t } from '../i18n'

const ordinal = (n: number): string => {
  const v = n % 100
  if (v >= 11 && v <= 13) return `${n}th`
  return `${n}${n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`
}

const TARGET_LABEL: Record<NonNullable<CombineEventRowView['target']>, string> = {
  shortlist: 'On your shortlist',
  pinned: 'Pinned',
  board: "High on your scouts' board",
}
const INTERVIEW_LABEL: Record<CombineEventRowView['interview'], { text: string; color: string }> = {
  impressive: { text: 'Impressed in interviews', color: 'var(--success)' },
  solid: { text: 'Solid in interviews', color: 'var(--muted)' },
  concerning: { text: 'Interviews raised questions', color: 'var(--amber, #f59e0b)' },
}

const size = (r: CombineEventRowView): string =>
  [r.heightCm !== undefined ? `${r.heightCm} cm` : null, r.weightKg !== undefined ? `${r.weightKg} kg` : null].filter(Boolean).join(' · ')

/** One fitness test: the score out of ten as a bar. */
function TestBar({ label, score }: { label: string; score: number }): JSX.Element {
  const color = score >= 8 ? 'var(--success)' : score <= 4 ? 'var(--amber, #f59e0b)' : 'rgba(210,220,240,0.6)'
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '62px 1fr 22px', alignItems: 'center', gap: 8, fontSize: 13 }}>
      <span className="muted">{label}</span>
      <div style={{ height: 7, borderRadius: 4, background: 'var(--bg0)', overflow: 'hidden' }}>
        <div style={{ width: `${score * 10}%`, height: '100%', background: color }} />
      </div>
      <span style={{ fontWeight: 800, textAlign: 'right' }}>{score}</span>
    </div>
  )
}

/** Our file on him, before the week and after it. */
function KnowledgeBar({ before, after }: { before: number; after: number }): JSX.Element {
  return (
    <div title={`${before}% before the combine, ${after}% after`} style={{ position: 'relative', height: 8, borderRadius: 4, background: 'var(--bg0)', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, width: `${after}%`, background: 'var(--success)' }} />
      <div style={{ position: 'absolute', inset: 0, width: `${before}%`, background: 'rgba(255,255,255,0.45)' }} />
    </div>
  )
}

function TargetCard({ row, field, slotsLeft, busy, selected, onSelect, onInterview }: {
  row: CombineEventRowView
  field: number
  slotsLeft: number
  busy: boolean
  selected: boolean
  onSelect: () => void
  onInterview: () => void
}): JSX.Element {
  const talk = INTERVIEW_LABEL[row.interview]
  const satDown = row.answers !== undefined
  return (
    <div
      className="panel" data-testid="combine-target" onClick={onSelect}
      style={{ padding: 12, background: 'var(--bg2)', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, outline: selected ? '2px solid var(--accent)' : 'none' }}
    >
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <PlayerFace faceId={row.faceId} name={row.name} size={46} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6, whiteSpace: 'nowrap', overflow: 'hidden' }}>
            {row.nationality && <FlagIcon nationality={row.nationality} size={15} />}
            <PlayerLink playerId={row.playerId} name={row.name} />
          </div>
          <div className="muted" style={{ fontSize: 12.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {row.position} · {row.age}{row.club ? ` · ${row.club}` : ''}{size(row) ? ` · ${size(row)}` : ''}
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontFamily: 'var(--display)', fontSize: 17, fontWeight: 800 }}>{row.rank > 0 ? `#${row.rank}` : '—'}</div>
          <div className="muted" style={{ fontSize: 11 }}>public lists</div>
        </div>
      </div>

      <div className="stack" style={{ gap: 4 }}>
        <TestBar label="Sprint" score={row.sprint} />
        <TestBar label="Agility" score={row.agility} />
        <TestBar label="Strength" score={row.strength} />
      </div>

      <div style={{ fontSize: 13, display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span>Tested <b>{ordinal(row.testRank)}</b> of {field}</span>
        <span style={{ color: talk.color }}>{talk.text}</span>
      </div>
      {(row.riser || row.faller) && (
        <div style={{ fontSize: 12.5, lineHeight: 1.45, color: row.riser ? 'var(--success)' : 'var(--amber, #f59e0b)' }}>
          <b>{row.riser ? 'Rising.' : 'Falling.'}</b> {row.moveWhy}
        </div>
      )}

      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 3 }}>
          <span className="muted">Our file</span>
          <span>
            {row.readBefore !== row.readAfter ? <>{row.readBefore} → <b>{row.readAfter}</b></> : <b>{row.readAfter}</b>}
            <span style={{ color: 'var(--success)', fontWeight: 700 }}>{row.knowAfter > row.knowBefore ? `  +${row.knowAfter - row.knowBefore}` : ''}</span>
          </span>
        </div>
        <KnowledgeBar before={row.knowBefore} after={row.knowAfter} />
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 'auto' }}>
        <span className="chip" style={{ fontSize: 10.5 }}>{row.target ? TARGET_LABEL[row.target] : 'Top of the lists'}</span>
        {satDown ? (
          <span style={{ marginLeft: 'auto', fontSize: 12.5, color: 'var(--success)', fontWeight: 700 }}>Sat down with him</span>
        ) : (
          <button
            className="btn btn-primary btn-sm" style={{ marginLeft: 'auto' }}
            disabled={busy || slotsLeft <= 0 || row.questionsLeft <= 0}
            title={row.questionsLeft <= 0 ? 'Your staff have already asked him everything' : slotsLeft <= 0 ? 'No interview slots left' : 'Spend one of your interview slots on him'}
            onClick={(e) => { e.stopPropagation(); onInterview() }}
          >Sit down with him</button>
        )}
      </div>
    </div>
  )
}

const RESULT_COLS = sortColumns<CombineEventRowView>()([
  { key: 'rank', label: 'Lists', value: (r) => r.rank || 9999, align: 'right', initialDir: 'asc', title: 'Public rank going in' },
  { key: 'name', label: 'Player', value: (r) => r.name },
  { key: 'pos', label: 'Pos', value: (r) => r.position },
  { key: 'ht', label: 'Ht', value: (r) => r.heightCm ?? 0, align: 'right' },
  { key: 'wt', label: 'Wt', value: (r) => r.weightKg ?? 0, align: 'right' },
  { key: 'sprint', label: 'Sprint', value: (r) => r.sprint, align: 'right' },
  { key: 'agility', label: 'Agility', value: (r) => r.agility, align: 'right' },
  { key: 'strength', label: 'Strength', value: (r) => r.strength, align: 'right' },
  { key: 'test', label: 'Tested', value: (r) => r.testRank, align: 'right', initialDir: 'asc', title: 'Place in the testing' },
  { key: 'talk', label: 'Interviews', value: (r) => (r.interview === 'impressive' ? 2 : r.interview === 'solid' ? 1 : 0) },
  { key: 'file', label: 'Our file', value: (r) => r.knowAfter - r.knowBefore, align: 'right', title: 'What the week added to what we know of him' },
])

export function CombineScreen(): JSX.Element {
  const client = useClient()
  const actions = useShellActions()
  const { data, loading, error, refetch } = useScreenData<CombineEventView>(
    () => client.getCombine(),
    (r) => (r.type === 'combine' ? r.combine : null)
  )
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const rows = data?.rows ?? []
  const sort = useTableSort(rows, RESULT_COLS, { key: 'rank', dir: 'asc' })

  const targets = useMemo(() => {
    const mine = rows.filter((r) => r.target)
    const order = { shortlist: 0, pinned: 1, board: 2 } as const
    mine.sort((a, b) => order[a.target!] - order[b.target!] || (a.rank || 9999) - (b.rank || 9999))
    // A club with nobody marked still has a draft to run: the top of the lists.
    const fill = rows.filter((r) => !r.target).slice(0, Math.max(0, 6 - mine.length))
    return { list: [...mine, ...fill].slice(0, 6), own: mine.length, more: Math.max(0, mine.length - 6) }
  }, [rows])
  const movers = useMemo(() => [...rows.filter((r) => r.riser), ...rows.filter((r) => r.faller)], [rows])

  if (!data) {
    return (
      <section className="stack">
        <ScreenHeader title={t('screen.combine')} />
        <Notice kind={error ? 'warn' : 'info'}>
          {error ?? (loading ? 'Loading…' : 'The combine has not been held. It runs on June 1, after the draft lottery.')}
        </Notice>
      </section>
    )
  }

  const sitDown = async (playerId: string): Promise<void> => {
    setBusy(true)
    const res = await client.combineInterview(playerId)
    setBusy(false)
    if (res.type === 'error') { toast(res.message, 'error'); return }
    setPicked(playerId)
    bumpRefresh()
    refetch()
  }
  const selected = rows.find((r) => r.playerId === picked && r.answers !== undefined) ?? rows.find((r) => r.answers !== undefined) ?? null
  const g = data.gains

  return (
    <section className="stack" data-testid="combine-screen" style={{ gap: 'var(--sp-3)' }}>
      <div className="panel" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap', background: 'linear-gradient(90deg, rgba(var(--accent-rgb, 108,92,231), 0.20), transparent 70%), var(--bg1)' }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <div style={{ fontSize: 11.5, letterSpacing: 2.2, textTransform: 'uppercase', fontWeight: 700, color: 'var(--accent2, #e0b341)' }}>June 1 · testing week</div>
          <div style={{ fontFamily: 'var(--display)', fontSize: 26, fontWeight: 800, lineHeight: 1.1 }}>{data.year} Scouting Combine</div>
          <div className="muted" style={{ fontSize: 13.5 }}>{data.attendees} prospects measured, tested and interviewed.</div>
        </div>
        <div style={{ textAlign: 'center' }} data-testid="combine-slots">
          <div style={{ fontFamily: 'var(--display)', fontSize: 24.5, fontWeight: 800 }}>{data.interviewsLeft}<span className="muted" style={{ fontSize: 15, fontWeight: 600 }}> / {data.interviewSlots}</span></div>
          <div className="muted" style={{ fontSize: 12 }}>interview slots left</div>
        </div>
        <button className="btn btn-hero btn-lg" disabled={actions.busy} onClick={actions.continueGame}>Continue</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.9fr) minmax(320px, 1fr)', gap: 'var(--sp-3)', alignItems: 'start' }}>
        {/* ── your targets ── */}
        <div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 6 }}>
            <div style={{ fontFamily: 'var(--display)', fontSize: 16.5, fontWeight: 800 }}>{targets.own > 0 ? 'Your targets' : 'The top of the lists'}</div>
            <div className="muted" style={{ fontSize: 13 }}>
              {targets.own > 0
                ? `${targets.own} of the players you shortlisted, pinned or rank highly were tested.${targets.more > 0 ? ` ${targets.more} more are in the table below.` : ''}`
                : 'Nobody on your shortlist was tested. Shortlist or pin a prospect and he leads this screen.'}
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 'var(--sp-2)' }}>
            {targets.list.map((r) => (
              <TargetCard
                key={r.playerId} row={r} field={data.attendees} slotsLeft={data.interviewsLeft} busy={busy}
                selected={selected?.playerId === r.playerId}
                onSelect={() => setPicked(r.playerId)} onInterview={() => { void sitDown(r.playerId) }}
              />
            ))}
          </div>
        </div>

        {/* ── what the week taught us, and who moved ── */}
        <div className="stack" style={{ gap: 'var(--sp-2)' }}>
          <div className="panel" style={{ padding: 12 }} data-testid="combine-gains">
            <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 8 }}>What your scouts know now</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, textAlign: 'center' }}>
              <div><div style={{ fontFamily: 'var(--display)', fontSize: 23, fontWeight: 800 }}>{g.players}</div><div className="muted" style={{ fontSize: 12 }}>files thicker</div></div>
              <div><div style={{ fontFamily: 'var(--display)', fontSize: 23, fontWeight: 800, color: 'var(--success)' }}>+{g.avgGain}</div><div className="muted" style={{ fontSize: 12 }}>points of knowledge each, on average</div></div>
              <div><div style={{ fontFamily: 'var(--display)', fontSize: 23, fontWeight: 800 }}>{g.firstRealRead}</div><div className="muted" style={{ fontSize: 12 }}>first real reads</div></div>
            </div>
            <div className="muted" style={{ fontSize: 13, lineHeight: 1.5, marginTop: 8 }}>
              {g.movedUpABand} prospect{g.movedUpABand === 1 ? '' : 's'} moved up a band on your scouts&apos; read
              {g.firstRealRead > 0 ? `; ${g.firstRealRead} of them had been a name on a list before this week.` : '.'}
              {' '}Your draft board is rebuilt from these files.
            </div>
            <div className="small" data-testid="combine-attended" style={{ marginTop: 6, color: (data.attendedBy?.length ?? 0) > 0 ? 'var(--success)' : 'var(--amber)' }}>
              {(data.attendedBy?.length ?? 0) > 0
                ? t('combine.attended', { names: (data.attendedBy ?? []).join(', ') })
                : t('combine.noScout')}
            </div>
          </div>

          {selected ? (
            <div className="panel" style={{ padding: 12 }} data-testid="combine-answers">
              <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 6 }}>In the room: {selected.name}</div>
              {(selected.answers ?? []).map((a) => (
                <div key={a.questionId} style={{ marginBottom: 8 }}>
                  <div className="muted" style={{ fontSize: 12.5 }}>{a.prompt}</div>
                  <div style={{ fontSize: 14, lineHeight: 1.45 }}>{a.answer}</div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--accent2, #e0b341)' }}>{a.reveal}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="panel muted" style={{ padding: 12, fontSize: 13.5, lineHeight: 1.5 }}>
              You have {data.interviewsLeft} sit-down{data.interviewsLeft === 1 ? '' : 's'} this week. Each asks a prospect three questions and tells you what a stopwatch cannot.
            </div>
          )}

          <div className="panel" style={{ padding: 12 }} data-testid="combine-movers">
            <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 6 }}>Who moved</div>
            {movers.length === 0 && <div className="muted" style={{ fontSize: 13.5 }}>Nobody tested far enough from his ranking to move.</div>}
            {movers.map((r) => (
              <div key={r.playerId} style={{ marginBottom: 7, fontSize: 13.5, lineHeight: 1.45 }}>
                <span style={{ fontWeight: 800, color: r.riser ? 'var(--success)' : 'var(--amber, #f59e0b)' }}>{r.riser ? '▲' : '▼'}</span>{' '}
                <PlayerLink playerId={r.playerId} name={r.name} /> <span className="muted">{r.position}</span>
                <div className="muted" style={{ fontSize: 12.5 }}>{r.moveWhy}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <details>
        <summary style={{ cursor: 'pointer', padding: '4px 2px', fontSize: 14, fontWeight: 700 }}>All {data.attendees} results</summary>
        <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto', marginTop: 6 }}>
          <table className="table">
            <thead><tr><SortHeaders columns={RESULT_COLS} sortKey={sort.sortKey} dir={sort.dir} onSort={sort.sortBy} /></tr></thead>
            <tbody>
              {sort.sorted.map((r) => (
                <tr key={r.playerId} style={r.target ? { background: 'rgba(var(--accent-rgb, 108,92,231), 0.10)' } : undefined}>
                  <td className="num">{r.rank > 0 ? r.rank : '—'}</td>
                  <td><PlayerLink playerId={r.playerId} name={r.name} />{r.riser && <span style={{ color: 'var(--success)', marginLeft: 6 }}>▲</span>}{r.faller && <span style={{ color: 'var(--amber, #f59e0b)', marginLeft: 6 }}>▼</span>}</td>
                  <td className="muted">{r.position}</td>
                  <td className="num muted">{r.heightCm ?? '—'}</td>
                  <td className="num muted">{r.weightKg ?? '—'}</td>
                  <td className="num">{r.sprint}</td>
                  <td className="num">{r.agility}</td>
                  <td className="num">{r.strength}</td>
                  <td className="num" style={{ fontWeight: 700 }}>{ordinal(r.testRank)}</td>
                  <td style={{ color: INTERVIEW_LABEL[r.interview].color }}>{r.interview}</td>
                  <td className="num">{r.readAfter}{r.knowAfter > r.knowBefore ? <span style={{ color: 'var(--success)' }}> +{r.knowAfter - r.knowBefore}</span> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}
