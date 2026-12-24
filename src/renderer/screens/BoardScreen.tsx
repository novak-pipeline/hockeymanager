/**
 * BoardScreen — Owner / Board room.
 *
 * Surfaces the franchise drama: mandate, confidence/patience meters, hot-seat
 * warnings, target vs current rank, and the board message feed. When the GM
 * has been fired it renders a somber "Relieved of duties" state.
 */
import { useState } from 'react'
import type { BoardView, OwnerRequestView, ClubDirectionView } from '../../worker/protocol'
import type { ClubVisionView, RebuildPlanView, VisionObjectiveView } from '../../engine/career/views'
import { Panel, ScreenHeader, ScreenStateNotices } from '../components/ui'
import { Icon, Sparkline } from '../components/primitives'
import '../components/clubPages.css'
import { PlayerFace } from '../components/PlayerFace'
import { Icons } from '../components/icons'
import { useClient, useScreenData } from '../hooks/useSim'
import { toast } from '../components/store'
import { getLanguage, t } from '../i18n'
import { seasonLabel } from '@engine/shared/seasonLabel'

/* ── helpers ── */

function ordinal(n: number): string {
  if (n >= 11 && n <= 13) return `${n}th`
  switch (n % 10) {
    case 1: return `${n}st`
    case 2: return `${n}nd`
    case 3: return `${n}rd`
    default: return `${n}th`
  }
}

/** Return CSS color for a 0–100 confidence value. */
function confidenceColor(c: number): string {
  if (c >= 60) return 'var(--green)'
  if (c >= 35) return 'var(--amber)'
  return 'var(--red)'
}

/** Return CSS color for a 0–100 patience value. */
function patienceColor(p: number): string {
  if (p >= 50) return 'var(--cyan)'
  if (p >= 25) return 'var(--amber)'
  return 'var(--red)'
}

/** Return CSS color for a 0–100 fan-mood value (E3 pressure). */
function moodColor(m: number): string {
  if (m >= 75) return 'var(--green)'
  if (m >= 58) return 'var(--cyan)'
  if (m >= 40) return 'var(--amber)'
  return 'var(--red)'
}

/* ════════════════════════════════════════════════════════════════
   Meter bar
   ════════════════════════════════════════════════════════════════ */

/** Patience as an attitude phrase rather than a bare number. */
function patienceWord(p: number): string {
  if (p >= 80) return 'Rock solid'
  if (p >= 55) return 'Patient'
  if (p >= 35) return 'Watching closely'
  if (p >= 20) return 'Wearing thin'
  return 'Nearly exhausted'
}

function Meter(props: {
  label: string
  value: number
  color: string
  /** Attitude phrase shown instead of a raw number. */
  valueLabel: string
  sublabel?: string | undefined
}): JSX.Element {
  const pct = Math.max(0, Math.min(100, props.value))
  return (
    <div style={{ marginBottom: 'var(--sp-3)' }}>
      <div
        className="row-between small"
        style={{ marginBottom: 'var(--sp-1)' }}
      >
        <span style={{ fontWeight: 600 }}>{props.label}</span>
        <span style={{ color: props.color, fontWeight: 700 }}>{props.valueLabel}</span>
      </div>
      <div className="meter">
        <div
          style={{
            height: '100%',
            width: `${pct}%`,
            background: props.color,
            borderRadius: 'var(--radius-sm)',
            transition: 'width 0.3s ease',
          }}
        />
      </div>
      {props.sublabel && (
        <div className="muted small" style={{ marginTop: 2 }}>
          {props.sublabel}
        </div>
      )}
    </div>
  )
}

/* ════════════════════════════════════════════════════════════════
   Main screen
   ════════════════════════════════════════════════════════════════ */

export function BoardScreen(): JSX.Element {
  const client = useClient()

  const { data, loading, error } = useScreenData<BoardView>(
    () => client.getBoard(),
    (r) => (r.type === 'board' ? r.board : null)
  )
  const owner = useScreenData<OwnerRequestView | null>(
    () => client.getOwnerRequest(),
    (r) => (r.type === 'ownerRequest' ? r.ownerRequest : null)
  )
  const dir = useScreenData<ClubDirectionView>(
    () => client.getClubDirection(),
    (r) => (r.type === 'clubDirection' ? r.clubDirection : null)
  )

  return (
    <section className="stack">
      <ScreenHeader title={t('screen.clubVision')} />

      <ScreenStateNotices
        loading={loading && !data}
        error={error}
        empty={!loading && !error && !data}
        emptyText="Board data not yet available — start a season first."
      />

      {owner.data && <OwnerDeskPanel request={owner.data} onDone={owner.refetch} />}
      {data?.vision && !data.fired && <VisionHero board={data} vision={data.vision} />}
      {data?.plan && !data.fired && <RebuildPlanPanel plan={data.plan} />}
      {data?.vision && !data.fired && <VisionPlanPanel vision={data.vision} />}
      {dir.data && <ClubDirectionPanel dir={dir.data} onDone={dir.refetch} />}
      {data && <BoardBody board={data} />}
    </section>
  )
}

function ClubDirectionPanel(props: { dir: ClubDirectionView; onDone: () => void }): JSX.Element {
  const client = useClient()
  const [busy, setBusy] = useState(false)
  const { dir } = props
  const set = async (direction: 'compete' | 'retool' | 'rebuild'): Promise<void> => {
    setBusy(true)
    const r = await client.setClubDirection(direction)
    setBusy(false)
    if (r.type === 'error') toast(r.message, 'error')
    else {
      if (r.type === 'ok' && r.note) toast(r.note, direction === 'rebuild' ? 'success' : 'info')
      props.onDone()
    }
  }
  const opts: Array<{ key: 'compete' | 'retool' | 'rebuild'; label: string; blurb: string }> = [
    { key: 'compete', label: 'Compete', blurb: 'Win now — the team is built to contend.' },
    { key: 'retool', label: 'Retool', blurb: 'Stay competitive while refreshing on the fly.' },
    { key: 'rebuild', label: 'Rebuild', blurb: 'Sell veterans for futures, lean on youth, chase the draft.' },
  ]
  return (
    <Panel title="Club direction">
      <div className="muted small" style={{ marginBottom: 8 }}>
        {dir.rebuildSanctioned
          ? 'Ownership has sanctioned a rebuild this season — a losing record won\'t cost you your job.'
          : dir.canRebuild
            ? `Set the club's strategy. ${dir.mandateText}`
            : `The board expects you to compete — a rebuild won't be sanctioned right now. ${dir.mandateText}`}
      </div>
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        {opts.map((o) => {
          const active = dir.direction === o.key
          const disabled = busy || (o.key === 'rebuild' && !dir.canRebuild && !active)
          return (
            <button
              key={o.key}
              className={`btn ${active ? 'btn-primary' : ''}`}
              disabled={disabled}
              title={o.blurb}
              onClick={() => set(o.key)}
            >
              {o.label}{active ? ' ✓' : ''}
            </button>
          )
        })}
      </div>
    </Panel>
  )
}

function OwnerDeskPanel(props: { request: OwnerRequestView; onDone: () => void }): JSX.Element {
  const client = useClient()
  const [busy, setBusy] = useState(false)
  const { request } = props
  const respond = async (accept: boolean): Promise<void> => {
    setBusy(true)
    const r = await client.respondOwnerRequest(accept)
    setBusy(false)
    if (r.type === 'error') toast(r.message, 'error')
    else {
      if (r.type === 'ok' && r.note) toast(r.note, accept ? 'success' : 'info')
      props.onDone()
    }
  }
  return (
    <Panel title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Icon size={16}><Icons.Phone /></Icon> Owner's Desk — {request.title}</span>}>
      <div style={{ marginBottom: 10 }}>{request.body}</div>
      {request.answerBy && (
        <div className="muted small" style={{ marginBottom: 10 }}>
          He wants an answer by {new Date(`${request.answerBy}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}. After that he stops asking, and it counts a little against you.
        </div>
      )}
      <div className="row" style={{ gap: 10 }}>
        <button className="btn btn-primary" disabled={busy} onClick={() => respond(true)}>{request.acceptHint}</button>
        <button className="btn" disabled={busy} onClick={() => respond(false)}>{request.declineHint}</button>
      </div>
    </Panel>
  )
}

/* ════════════════════════════════════════════════════════════════
   Board body — two layouts: fired vs active
   ════════════════════════════════════════════════════════════════ */

function BoardBody(props: { board: BoardView }): JSX.Element {
  const { board } = props

  if (board.fired) {
    return <FiredState board={board} />
  }

  const hotSeat = board.confidence < 35
  const ultimatum = board.warnings >= 2

  return (
    <div className="stack">
      {/* ── hot-seat / ultimatum banner ── */}
      {hotSeat && (
        <div
          className="notice notice-danger"
          style={{
            fontWeight: 600,
            fontSize: 15,
            borderLeft: '4px solid var(--red)',
            paddingLeft: 'var(--sp-4)',
          }}
        >
          {ultimatum
            ? 'ULTIMATUM ISSUED — The board demands immediate improvement or faces a change in leadership.'
            : 'HOT SEAT — Board confidence is critically low. Results must improve urgently.'}
        </div>
      )}

      {/* ── 2-col layout: mandate + meters ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 'var(--sp-4)',
          alignItems: 'start',
        }}
      >
        {/* Mandate card */}
        <Panel title={board.vision ? 'Target vs today' : 'Season Mandate'}>
          {!board.vision && <div style={{ marginBottom: 'var(--sp-3)' }}>
            <span
              className="chip chip-violet"
              style={{ fontSize: 12, marginBottom: 'var(--sp-2)', display: 'inline-block' }}
            >
              {formatMandate(board.mandate)}
            </span>
            <div
              style={{
                fontSize: 15,
                fontStyle: 'italic',
                color: 'var(--text)',
                lineHeight: 1.55,
                marginTop: 'var(--sp-2)',
              }}
            >
              "{board.mandateText}"
            </div>
          </div>}

          {/* Target vs current rank */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 'var(--sp-3)',
              marginTop: 'var(--sp-3)',
              paddingTop: 'var(--sp-3)',
              borderTop: '1px solid var(--line)',
            }}
          >
            <div className="stat">
              <div
                className="stat-value"
                style={{ color: 'var(--muted)', fontSize: 28 }}
              >
                {ordinal(board.targetRank)}
              </div>
              <div className="stat-label">Board target</div>
            </div>
            <div className="stat">
              <div
                className="stat-value"
                style={{
                  color: board.rankPending ? 'var(--muted)' : rankColor(board.currentRank, board.targetRank),
                  fontSize: 28,
                }}
              >
                {board.rankPending ? '—' : ordinal(board.currentRank)}
              </div>
              <div className="stat-label">{board.rankPending ? 'No games played yet' : 'Current rank'}</div>
            </div>
          </div>

          {board.warnings > 0 && (
            <div style={{ marginTop: 'var(--sp-3)' }}>
              <span
                className="chip chip-danger"
                style={{ fontSize: 11 }}
              >
                {board.warnings} warning{board.warnings === 1 ? '' : 's'} issued
              </span>
            </div>
          )}
        </Panel>

        {/* Confidence & patience meters */}
        <Panel title="Board Relationship">
          {/* Status label */}
          <div style={{ marginBottom: 'var(--sp-4)' }}>
            <div
              style={{
                fontSize: 20,
                fontWeight: 700,
                color: statusColor(board),
              }}
            >
              {board.statusLabel}
            </div>
            <div className="muted small">Current standing with ownership</div>
          </div>

          <Meter
            label="Confidence"
            value={board.confidence}
            color={confidenceColor(board.confidence)}
            valueLabel={board.confidenceLabel}
          />

          <Meter
            label="Patience"
            value={board.patience}
            color={patienceColor(board.patience)}
            valueLabel={patienceWord(board.patience)}
            sublabel={board.patience <= 20 ? 'Nearly exhausted — one more miss could end things' : undefined}
          />

          <Meter
            label="The building"
            value={board.fanMood}
            color={moodColor(board.fanMood)}
            valueLabel={board.fanMoodLabel.split('—')[0]!.trim()}
            sublabel={board.fanMoodLabel.includes('—') ? board.fanMoodLabel.split('—')[1]!.trim() : undefined}
          />
        </Panel>
      </div>

      <JobSecurityPanel board={board} />

      {/* ── What matters this season (only without the vision objectives) ── */}
      {!board.vision && <MandateGuidance board={board} />}
    </div>
  )
}

/* ════════════════════════════════════════════════════════════════
   Club Vision — the owner's identity for the club, the objectives with
   where the club stands today, the long plan, the confidence trend.
   ════════════════════════════════════════════════════════════════ */

const STATUS_UI: Record<VisionObjectiveView['status'], { label: string; color: string }> = {
  ahead: { label: 'Ahead', color: 'var(--green)' },
  onTrack: { label: 'On track', color: 'var(--cyan)' },
  behind: { label: 'Behind', color: 'var(--amber)' },
  atRisk: { label: 'At risk', color: 'var(--red)' },
  info: { label: 'Not started', color: 'var(--muted)' },
}

function VisionHero(props: { board: BoardView; vision: ClubVisionView }): JSX.Element {
  const { board, vision } = props
  return (
    <div className="cv-hero">
      <div className="cv-owner">
        <PlayerFace faceId={vision.ownerFaceId} name={vision.ownerName} size={64} />
        <div>
          <div className="cv-eyebrow">Ownership · {vision.ownerName}</div>
          <div className="cv-mandate">{formatMandate(board.mandate)}</div>
          <div className="cv-quote">"{board.mandateText}"</div>
        </div>
      </div>
      {vision.identity.length > 0 && (
        <div className="cv-identity">
          <div className="cv-eyebrow">What this club stands for</div>
          <div className="cv-identity-list">
            {vision.identity.map((t) => (
              <div key={t.key} className="cv-trait">
                <div className="cv-trait-label">{t.label}</div>
                <div className="cv-trait-detail">{t.detail}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function ObjectiveRow({ o }: { o: VisionObjectiveView }): JSX.Element {
  const ui = STATUS_UI[o.status]
  return (
    <div className="cv-obj">
      <div className="cv-obj-head">
        <span className="cv-obj-label">{o.label}</span>
        <span className={`cv-tag ${o.judged ? 'cv-tag-judged' : ''}`} title={o.judged ? 'The season review judges this.' : 'The board watches this; it does not decide the review.'}>
          {o.judged ? 'Judged' : 'Watched'}
        </span>
        <span className="cv-status" style={{ color: ui.color, borderColor: ui.color }}>{ui.label}</span>
      </div>
      <div className="cv-obj-line">
        <span className="muted">{o.target}</span>
        <span className="cv-obj-now">{o.current}</span>
      </div>
      {o.progress !== undefined && (
        <div className="cv-bar"><div style={{ width: `${Math.round(Math.max(0.02, Math.min(1, o.progress)) * 100)}%`, background: ui.color }} /></div>
      )}
    </div>
  )
}

/* ════════════════════════════════════════════════════════════════
   The rebuild plan: the clock, the stage, the four marks
   (src/engine/league/rebuildPlan.ts)
   ════════════════════════════════════════════════════════════════ */

const PLAN_STAGE_COLOR: Record<RebuildPlanView['stage'], string> = {
  onPlan: 'var(--green)', extended: 'var(--cyan)', overdue: 'var(--amber)', hotSeat: 'var(--red)',
}
/** The marks' bars, kept in step with rebuildPlan.ts (PLAN_YOUNG_CORE, PLAN_PICKS, PLAN_CAP_SHARE, PLAN_POINTS_RISE). */
const PLAN_NEED = { youngCore: 3, picks: 4, capRoom: 80, points: 5, gp: 40 } as const

/** A place in the table in the reader's language ("23rd", "23.", "23e", "23:e", "23-е"). */
function rankWord(n: number): string {
  switch (getLanguage()) {
    case 'en': return ordinal(n)
    case 'fr': return n === 1 ? '1er' : `${n}e`
    case 'sv': return `${n}:${n % 10 === 1 || n % 10 === 2 ? (n % 100 === 11 || n % 100 === 12 ? 'e' : 'a') : 'e'}`
    case 'ru': return `${n}-е`
    default: return `${n}.`
  }
}

function planMarkDetail(m: RebuildPlanView['marks'][number]): string {
  switch (m.mark) {
    case 'youngCore': return t('plan.mark.youngCoreDetail', { value: m.value, need: PLAN_NEED.youngCore, gp: PLAN_NEED.gp })
    case 'picks': return t('plan.mark.picksDetail', { value: m.value, need: PLAN_NEED.picks })
    case 'capRoom': return t('plan.mark.capRoomDetail', { value: m.value, need: PLAN_NEED.capRoom })
    case 'points': return m.last === undefined
      ? t('plan.mark.pointsFirst', { value: m.value })
      : t('plan.mark.pointsDetail', { value: m.value, last: m.last, need: PLAN_NEED.points })
  }
}

function RebuildPlanPanel({ plan }: { plan: RebuildPlanView }): JSX.Element {
  const allowed = plan.length + plan.extensions
  const over = plan.stage === 'overdue' || plan.stage === 'hotSeat'
  const color = PLAN_STAGE_COLOR[plan.stage]
  const met = plan.marks.filter((m) => m.met).length
  return (
    <Panel title={t('plan.title')}>
      <div className="row-between" style={{ alignItems: 'baseline', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontFamily: 'var(--display)', fontSize: 20, fontWeight: 800 }}>
            {over ? t('plan.clockOverdue', { season: plan.seasonIn, length: allowed }) : t('plan.clock', { season: plan.seasonIn, length: allowed })}
          </div>
          <div className="muted small">
            {over ? t(('plan.stageBlurb.' + plan.stage) as 'plan.stageBlurb.overdue')
              : plan.seasonsLeft > 0 ? t('plan.left', { count: plan.seasonsLeft }) : t('plan.lastSeason')}
            {plan.extensions > 0 && !over ? ` · ${t('plan.extendedNote')}` : ''}
          </div>
        </div>
        <span className="cv-status" style={{ color, borderColor: color }}>{t(('plan.stage.' + plan.stage) as 'plan.stage.onPlan')}</span>
      </div>
      {/* The clock: one block per season the plan allows, past seasons filled. */}
      <div className="row" style={{ gap: 4, margin: '10px 0 6px' }}>
        {Array.from({ length: Math.max(allowed, plan.seasonIn) }, (_, i) => {
          const n = i + 1
          const past = n < plan.seasonIn
          const now = n === plan.seasonIn
          const beyond = n > allowed
          return (
            <div key={n} title={`${plan.startYear + i}`} style={{
              flex: 1, height: 8, borderRadius: 3,
              background: beyond ? 'var(--red)' : past ? 'var(--cyan)' : now ? color : 'rgba(255,255,255,0.08)',
              opacity: now ? 1 : past || beyond ? 0.75 : 1,
            }} />
          )
        })}
      </div>
      <div className="cv-obj-line" style={{ marginBottom: 6 }}>
        <span className="muted">{t('plan.climb', { target: rankWord(plan.climbTarget), base: rankWord(plan.baseRank) })}</span>
        <span className="cv-obj-now">{plan.currentRank !== null ? t('plan.today', { rank: rankWord(plan.currentRank) }) : t('plan.notStarted')}</span>
      </div>
      {!over && <div className="muted small" style={{ marginBottom: 4 }}>{t(('plan.stageBlurb.' + plan.stage) as 'plan.stageBlurb.onPlan')}</div>}
      <div className="cv-obj-group">{t('plan.marksSummary', { met })}</div>
      {plan.marks.map((m) => {
        const c = m.met ? 'var(--green)' : m.pending ? 'var(--muted)' : 'var(--amber)'
        return (
          <div key={m.mark} className="cv-obj">
            <div className="cv-obj-head">
              <span className="cv-obj-label">{t(('plan.mark.' + m.mark) as 'plan.mark.youngCore')}</span>
              <span className="cv-status" style={{ color: c, borderColor: c }}>
                {m.met ? t('plan.markMet') : m.pending ? t('plan.markPending') : t('plan.markShort')}
              </span>
            </div>
            <div className="cv-obj-line"><span className="muted">{planMarkDetail(m)}</span></div>
          </div>
        )
      })}
      <div className="muted small" style={{ marginTop: 6 }}>{t('plan.marksNote')}</div>
      {plan.seasons.length > 0 && (
        <>
          <div className="cv-obj-group">{t('plan.history')}</div>
          {plan.seasons.map((x) => (
            <div key={x.year} className="row-between small" style={{ padding: '3px 0' }}>
              <span><strong>{seasonLabel(x.year)}</strong> <span className="muted">· {t('plan.historyRow', { rank: rankWord(x.rank), points: x.points, met: x.met })}</span></span>
              <span className="muted">{t(('plan.outcome.' + x.outcome) as 'plan.outcome.onPlan')}</span>
            </div>
          ))}
        </>
      )}
      {plan.past.length > 0 && (
        <>
          <div className="cv-obj-group">{t('plan.past')}</div>
          {plan.past.map((x) => (
            <div key={x.startYear} className="small muted" style={{ padding: '2px 0' }}>
              {t('plan.pastRow', { from: seasonLabel(x.startYear), to: seasonLabel(x.endYear), outcome: t(('plan.pastOutcome.' + x.outcome) as 'plan.pastOutcome.climbed') })}
            </div>
          ))}
        </>
      )}
    </Panel>
  )
}

function VisionPlanPanel({ vision }: { vision: ClubVisionView }): JSX.Element {
  const season = vision.objectives.filter((o) => o.horizon === 'season')
  const longTerm = vision.objectives.filter((o) => o.horizon === 'longTerm')
  const trend = vision.confidenceTrend
  const delta = vision.confidenceDelta
  return (
    <div className="cv-grid">
      <Panel title="Objectives">
        <div className="cv-obj-group">This season</div>
        {season.map((o) => <ObjectiveRow key={o.key} o={o} />)}
        {longTerm.length > 0 && <div className="cv-obj-group">The long term</div>}
        {longTerm.map((o) => <ObjectiveRow key={o.key} o={o} />)}
      </Panel>
      <div className="stack">
        <Panel title="The plan">
          <div className="cv-plan">
            {vision.plan.map((p, i) => (
              <div key={p.year} className="cv-step">
                <div className="cv-step-year">{i === 0 ? `${seasonLabel(p.year)} · now` : seasonLabel(p.year)}</div>
                <div className="cv-step-label">{p.label}</div>
                <div className="cv-step-detail">{p.detail}</div>
              </div>
            ))}
          </div>
          <div className="cv-facts">
            <span>Core age <strong>{vision.facts.coreAge.toFixed(1)}</strong></span>
            <span>Prospects U23 <strong>{vision.facts.prospects}</strong></span>
            <span>Drafted here <strong>{vision.facts.homegrownOnRoster}/{vision.facts.rosterSize}</strong></span>
          </div>
        </Panel>
        {trend.length >= 2 && (
          <Panel title="Board confidence">
            <div className="row" style={{ gap: 'var(--sp-3)', alignItems: 'center' }}>
              <Sparkline data={trend} width={220} height={44} fill color={confidenceColor(trend[trend.length - 1]!)} />
              <div>
                <div style={{ fontFamily: 'var(--display)', fontSize: 21.5, fontWeight: 800, color: confidenceColor(trend[trend.length - 1]!) }}>{trend[trend.length - 1]}</div>
                {delta !== undefined && (
                  <div className="muted small">{delta > 0 ? `+${delta}` : delta === 0 ? 'flat' : delta} this season</div>
                )}
              </div>
            </div>
          </Panel>
        )}
        {vision.history.length > 0 && (
          <Panel title="Your seasons here">
            {vision.history.map((h) => (
              <div key={h.year} className="row-between small" style={{ padding: '3px 0' }}>
                <span><strong>{seasonLabel(h.year)}</strong> <span className="muted">· {ordinal(h.rank)} · {h.playoff}</span></span>
                {h.confidence !== undefined && <span className="muted">board {h.confidence}</span>}
              </div>
            ))}
          </Panel>
        )}
      </div>
    </div>
  )
}

/** Somber fired state — clearly communicates the GM's employment is over. */
function FiredState(props: { board: BoardView }): JSX.Element {
  const { board } = props
  return (
    <div className="stack">
      <div
        style={{
          background: 'var(--bg1)',
          border: '2px solid var(--red)',
          borderRadius: 'var(--radius)',
          padding: 'var(--sp-6)',
          textAlign: 'center',
        }}
      >
        <div style={{ marginBottom: 'var(--sp-3)', opacity: 0.55 }}>
          <Icon size={24} color="var(--red)"><Icons.Warning /></Icon>
        </div>
        <div
          style={{
            fontSize: 22,
            fontWeight: 700,
            color: 'var(--red)',
            marginBottom: 'var(--sp-2)',
          }}
        >
          Relieved of Duties
        </div>
        {board.firedAtYear !== null && (
          <div className="muted" style={{ marginBottom: 'var(--sp-4)' }}>
            The ownership group terminated your employment after the {seasonLabel(board.firedAtYear)} season.
          </div>
        )}
        <div
          style={{
            maxWidth: 480,
            margin: '0 auto',
            color: 'var(--muted)',
            fontSize: 13,
            lineHeight: 1.6,
          }}
        >
          "{board.mandateText}"
        </div>
        <div style={{ marginTop: 'var(--sp-4)' }}>
          <span className="chip chip-danger">
            {board.confidenceLabel} to the end ·{' '}
            {board.warnings} warning{board.warnings === 1 ? '' : 's'} issued
          </span>
        </div>
      </div>
    </div>
  )
}

/**
 * Job security (E3): the one thing every other number on this screen feeds
 * into. States plainly what would have to happen for the GM to lose the job,
 * and how many benches have already changed elsewhere this season.
 */
function JobSecurityPanel(props: { board: BoardView }): JSX.Element {
  const { board } = props
  const tone =
    board.missStreak >= 2 ? 'var(--red)' : board.missStreak === 1 || board.warnings >= 2 ? 'var(--amber)' : 'var(--muted)'
  return (
    <Panel title="Job security">
      <div className="row" style={{ gap: 'var(--sp-4)', flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div className="stat">
          <div className="stat-value" style={{ color: tone, fontSize: 28 }}>{board.missStreak}</div>
          <div className="stat-label">Straight seasons short</div>
        </div>
        <div className="stat">
          <div className="stat-value" style={{ color: 'var(--muted)', fontSize: 28 }}>{board.benchChanges}</div>
          <div className="stat-label">Benches changed league-wide</div>
        </div>
        <div style={{ flex: '1 1 320px', minWidth: 260 }}>
          <div style={{ color: tone, lineHeight: 1.6 }}>{board.jeopardyLabel}</div>
          <div className="muted small" style={{ marginTop: 'var(--sp-2)', lineHeight: 1.6 }}>
            Ownership does not act on one disappointing year, and never on your first. It acts on a run of
            them — and an angry building shortens the board&apos;s patience while that run is happening.
          </div>
        </div>
      </div>
    </Panel>
  )
}

/** Contextual guidance block: what does this mandate actually require? */
function MandateGuidance(props: { board: BoardView }): JSX.Element {
  const { board } = props

  const bullets = mandateBullets(board.mandate, board.targetRank)
  if (bullets.length === 0) return <></>

  return (
    <Panel title="What the board wants to see">
      <ul
        style={{
          margin: 0,
          paddingLeft: 'var(--sp-5)',
          color: 'var(--muted)',
          lineHeight: 1.7,
        }}
      >
        {bullets.map((b, i) => (
          <li key={i}>{b}</li>
        ))}
      </ul>
    </Panel>
  )
}

/* ── formatting helpers ── */

function formatMandate(m: string): string {
  switch (m) {
    case 'cupOrBust':           return 'Cup or Bust'
    case 'contend':             return 'Contend'
    case 'makePlayoffs':        return 'Make Playoffs'
    case 'competeRespectably':  return 'Compete Respectably'
    case 'developYouth':        return 'Develop Youth'
    case 'rebuild':             return 'Rebuild'
    case 'cutCosts':            return 'Cut Costs'
    default:                    return m
  }
}

function rankColor(current: number, target: number): string {
  if (current <= target) return 'var(--green)'
  if (current <= target + 3) return 'var(--amber)'
  return 'var(--red)'
}

function statusColor(board: BoardView): string {
  if (board.fired) return 'var(--red)'
  if (board.confidence >= 80) return 'var(--green)'
  if (board.confidence >= 40) return 'var(--violet-h)'
  if (board.confidence >= 25) return 'var(--amber)'
  return 'var(--red)'
}

function mandateBullets(mandate: string, targetRank: number): string[] {
  switch (mandate) {
    case 'cupOrBust':
      return [
        'Win the championship — nothing else is acceptable.',
        'A playoff exit will be viewed as a failure.',
        'The owner expects the roster to be built to win now.',
      ]
    case 'contend':
      return [
        `Finish around ${ordinal(targetRank)} or better in the league.`,
        'Qualify for the playoffs — missing out is a major setback.',
        'The board wants to see the team competing on nights that matter.',
      ]
    case 'makePlayoffs':
      return [
        'Qualify for the post-season.',
        `A ${ordinal(targetRank)}-place finish or better is the target.`,
        'Early playoff exits are acceptable as long as we qualify.',
      ]
    case 'competeRespectably':
      return [
        `Aim for a ${ordinal(targetRank)}-place finish — within ±4 ranks is fine.`,
        'Keep the fanbase engaged with competitive hockey.',
        'Budget discipline matters as much as results.',
      ]
    case 'developYouth':
      return [
        'Give meaningful ice time to young players.',
        'Wins are secondary to player development.',
        'The board will judge by the growth of prospects.',
      ]
    case 'rebuild':
      return [
        'This is a full rebuild — losing is expected.',
        'Develop prospects and accumulate draft capital.',
        'Do not sacrifice the future for short-term results.',
      ]
    case 'cutCosts':
      return [
        'Keep payroll lean and within the owner\'s budget.',
        'Results are secondary to financial responsibility.',
        'Avoid large, long-term contracts.',
      ]
    default:
      return []
  }
}
