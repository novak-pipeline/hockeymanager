import { useCallback, useEffect, useMemo, useState } from 'react'
import { askChoice } from '../components/ChoiceDialog'
import type { OffseasonView, CampInvitesView } from '../../worker/protocol'
import type { OfferSheetRowView, ResignRowView, CampInviteRow, SquadRowView } from '../../engine/career/views'
import { PlayerLink, useNav } from '../components/NavContext'
import { Notice, Panel, ScreenHeader, ScreenStateNotices } from '../components/ui'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { fmtMoney } from '../components/format'
import { OverallStars } from '../components/Stars'
import { PlayerFace } from '../components/PlayerFace'
import { useClient, useScreenData } from '../hooks/useSim'
import { NeedsBoard } from '../components/NeedsBoard'
import { useShellActions } from '../components/ActionsContext'
import { toast } from '../components/store'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'

// ─── #182: training-camp PTO invite editor ────────────────────────────────────

/** Bring unsigned veterans to main camp on a pro tryout — they fight for a
 *  league-minimum deal. Curate the AGM's shortlist before camp opens. */
function CampInvitesPanel(): JSX.Element | null {
  const client = useClient()
  const [view, setView] = useState<CampInvitesView | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const r = await client.getCampInvites()
    if (r.type === 'campInvites') setView(r.invites)
  }, [client])
  useEffect(() => { void load() }, [load])

  async function toggle(playerId: string): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const r = await client.toggleCampInvite(playerId)
      if (r.type === 'campInviteResult') {
        if (!r.ok && r.message) toast(r.message, 'error')
        setView(r.invites)
      }
    } finally { setBusy(false) }
  }

  if (!view) return null
  const Row = ({ p, invited }: { p: CampInviteRow; invited: boolean }): JSX.Element => (
    <div className="row" style={{ alignItems: 'center', gap: 8, padding: '4px 0', borderBottom: '1px solid var(--line)' }}>
      <PlayerFace faceId={p.faceId} name={p.name} size={26} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <PlayerLink playerId={p.playerId} name={p.name} />
        <span className="muted small" style={{ marginLeft: 6 }}>{p.position} · {p.age} · OVR {p.overall}</span>
      </div>
      {!view.locked && (
        <button className={`btn btn-sm ${invited ? 'btn-ghost' : 'btn-primary'}`} disabled={busy} onClick={() => void toggle(p.playerId)}>
          {invited ? 'Withdraw' : 'Invite'}
        </button>
      )}
    </div>
  )
  return (
    <Panel title="Training Camp — Pro Tryout Invites (PTO)">
      {view.locked ? (
        <Notice kind="info">Camp is set — the tryout list is locked for this year.</Notice>
      ) : (
        <div className="muted small" style={{ marginBottom: 8 }}>
          Unsigned veterans you bring to main camp on a tryout. They must earn a league-minimum deal — the coach files a verdict at the end of camp.
        </div>
      )}
      <div className="field-label" style={{ marginTop: 4 }}>Invited ({view.invited.length})</div>
      {view.invited.length === 0
        ? <div className="muted small" style={{ padding: '4px 0' }}>No tryout invites — the AGM will bring a few if you don't.</div>
        : view.invited.map((p) => <Row key={p.playerId} p={p} invited />)}
      {!view.locked && view.available.length > 0 && (
        <>
          <div className="field-label" style={{ marginTop: 10 }}>Available veterans</div>
          {view.available.slice(0, 20).map((p) => <Row key={p.playerId} p={p} invited={false} />)}
        </>
      )}
    </Panel>
  )
}

// ─── arbitration hearings (Season Rhythm M2) ──────────────────────────────────

type ArbitrationCase = NonNullable<OffseasonView['arbitration']>[number]

const ARBITRATION_COLS = sortColumns<ArbitrationCase>()([
  { key: 'name', label: 'Player', value: (c) => c.name },
  { key: 'age', label: 'Age', value: (c) => c.age, align: 'right', initialDir: 'asc' },
  { key: 'salary', label: 'Award', value: (c) => c.salary, align: 'right' },
  { key: 'years', label: 'Term', value: (c) => c.years, align: 'right' },
  { key: 'act', label: '' },
])

/** Stable identity so the sort hook is not handed a new array each render. */
const NO_ARBITRATION: ArbitrationCase[] = []

/** The classic ultimatum: the arbitrator set the number — sign it or lose him. */
function ArbitrationPanel({ view, onRefetch }: { view: OffseasonView; onRefetch: () => void }): JSX.Element | null {
  const client = useClient()
  const [busy, setBusy] = useState(false)
  const cases = view.arbitration ?? NO_ARBITRATION
  const { sorted } = useTableSort(cases, ARBITRATION_COLS, { key: null })
  if (cases.length === 0) return null

  const act = async (kind: 'accept' | 'walk' | 'settle1' | 'settle2', playerId: string, name: string): Promise<void> => {
    if (kind === 'walk' && !(await askChoice({
      title: `Walk away from ${name}?`,
      body: `Walking away from the arbitrator's award makes ${name} an unrestricted free agent today.`,
      confirmLabel: 'Walk away', cancelLabel: 'Keep talking', danger: true,
    }))) return
    setBusy(true)
    const res = kind === 'accept' ? await client.acceptArbitration(playerId)
      : kind === 'walk' ? await client.walkArbitration(playerId)
      : await client.settleArbitration(playerId, kind === 'settle2' ? 2 : 1)
    setBusy(false)
    if (res.type === 'error') toast(res.message, 'error')
    else { toast(res.type === 'ok' && res.note ? res.note : 'Done', 'success'); onRefetch() }
  }

  return (
    <Panel title={`Arbitration (${cases.length})`}>
      <p className="muted small" style={{ marginTop: -4, marginBottom: 8 }}>
        Both sides have filed a number and the award lands between them. Before the hearing you can settle at the door;
        after it, accept the award or walk away. Unanswered awards bind the club when free agency closes.
      </p>
      <div className="stack" style={{ gap: 8 }}>
        {sorted.map((c) => {
          const sealed = c.heard === false
          return (
            <div key={c.playerId} className="row" style={{ gap: 12, alignItems: 'center', padding: '8px 10px', background: 'var(--bg2)', border: '1px solid var(--line)', borderRadius: 'var(--radius-sm)', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                <PlayerLink playerId={c.playerId} name={c.name} /> <span className="muted small">{c.position} · {c.age}</span>
                <div className="small muted">
                  {sealed
                    ? <>Hearing <b style={{ color: 'var(--text)' }}>July {c.hearingDay ?? 6}</b> · his camp filed <span className="mono">{fmtMoney(c.playerFiling ?? 0)}</span>, the club <span className="mono">{fmtMoney(c.clubFiling ?? 0)}</span></>
                    : <>The arbitrator awarded <b className="mono" style={{ color: 'var(--text)' }}>{fmtMoney(c.salary)}</b> × {c.years}{c.clubFiling !== undefined ? <> (filings: {fmtMoney(c.clubFiling)} – {fmtMoney(c.playerFiling ?? 0)})</> : null}</>}
                </div>
              </div>
              {sealed ? (
                <div className="row" style={{ gap: 6 }}>
                  <button className="btn btn-sm btn-primary" disabled={busy} title="Sign him at the midpoint of the filings, one year — no hearing, no bad blood" onClick={() => { void act('settle1', c.playerId, c.name) }}>Settle {fmtMoney(c.settleAt ?? c.salary)} × 1</button>
                  <button className="btn btn-sm" disabled={busy} title="The midpoint, two years" onClick={() => { void act('settle2', c.playerId, c.name) }}>× 2</button>
                  <span className="small muted" title="Let it go to the arbitrator: his number, and the room remembers the case the club argued">or go to the hearing</span>
                </div>
              ) : (
                <div className="row" style={{ gap: 6 }}>
                  <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => { void act('accept', c.playerId, c.name) }}>Accept award</button>
                  <button className="btn btn-sm" style={{ color: 'var(--danger)' }} disabled={busy} onClick={() => { void act('walk', c.playerId, c.name) }}>Walk away</button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </Panel>
  )
}

// ─── buyout window (Season Rhythm M2) ─────────────────────────────────────────

const BUYOUT_COLS = sortColumns<SquadRowView>()([
  { key: 'name', label: 'Player', value: (r) => r.name },
  { key: 'age', label: 'Age', value: (r) => r.age, align: 'right', initialDir: 'asc' },
  { key: 'salary', label: 'Salary', value: (r) => r.contract.salary, align: 'right' },
  { key: 'years', label: 'Years', value: (r) => r.contract.yearsRemaining, align: 'right' },
  {
    key: 'deadCap',
    label: 'Dead cap',
    value: (r) => Math.round((r.contract.salary * r.contract.yearsRemaining) / 3),
    align: 'right',
    title: "What the buyout leaves on next season's books",
  },
  { key: 'act', label: '' },
])

/** Eat a bad contract: player walks, one-third of his remaining money sticks
 *  to next season's cap. Only multi-year deals qualify (expiring ones walk free). */
function BuyoutPanel({ onRefetch }: { onRefetch: () => void }): JSX.Element | null {
  const client = useClient()
  const [busy, setBusy] = useState(false)
  const { data: squad, refetch: refetchSquad } = useScreenData(
    () => client.getSquad(),
    (r) => (r.type === 'squad' ? r.squad : null)
  )
  const candidates = useMemo(
    () => (squad?.rows ?? [])
      .filter((r) => r.contract.yearsRemaining >= 1 && !r.contract.twoWay)
      .sort((a, b) => b.contract.salary - a.contract.salary)
      .slice(0, 12),
    [squad],
  )
  const { sorted, sortKey, dir, sortBy } = useTableSort(candidates, BUYOUT_COLS, { key: null })
  if (!squad) return null
  if (candidates.length === 0) return null

  const doBuyout = async (playerId: string, name: string, charge: number): Promise<void> => {
    if (!(await askChoice({
      title: `Buy out ${name}?`,
      body: `He becomes a free agent, and $${(charge / 1e6).toFixed(2)}M of dead cap stays on next season's books. A buyout cannot be undone.`,
      confirmLabel: 'Buy him out', cancelLabel: 'Keep him', danger: true,
    }))) return
    setBusy(true)
    const res = await client.buyoutPlayer(playerId)
    setBusy(false)
    if (res.type === 'error') toast(res.message, 'error')
    else { toast(res.type === 'ok' && res.note ? res.note : 'Bought out', 'success'); onRefetch(); refetchSquad() }
  }

  return (
    <Panel title="Buyout window">
      <p className="muted small" style={{ marginTop: -4, marginBottom: 8 }}>
        The one time of year you can eat a bad contract: the player becomes a free agent and
        <b> one-third of his remaining money</b> counts against next season's cap as a dead charge.
        Expensive freedom — use it on the deal you regret most.
      </p>
      <div className="table-wrap" style={{ maxHeight: 320, overflowY: 'auto' }}>
        <table className="table">
          <thead>
            <tr><SortHeaders columns={BUYOUT_COLS} sortKey={sortKey} dir={dir} onSort={sortBy} /></tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
              const charge = Math.round((r.contract.salary * r.contract.yearsRemaining) / 3)
              return (
                <tr key={r.playerId}>
                  <td><PlayerLink playerId={r.playerId} name={r.name} /> <span className="muted small">{r.position}</span></td>
                  <td className="num muted">{r.age}</td>
                  <td className="num">{fmtMoney(r.contract.salary)}</td>
                  <td className="num muted">{r.contract.yearsRemaining}</td>
                  <td className="num" style={{ color: 'var(--danger)' }}>{fmtMoney(charge)}</td>
                  <td className="num">
                    <button className="btn btn-ghost small" disabled={busy}
                      onClick={() => { void doBuyout(r.playerId, r.name, charge) }}>
                      Buy out
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  )
}

// ─── stage stepper ────────────────────────────────────────────────────────────

const STAGE_ORDER: OffseasonView['stage'][] = ['awards', 'draft', 'resign', 'freeAgency', 'preseason']
const STAGE_LABELS: Record<OffseasonView['stage'], string> = {
  awards: 'Awards',
  draft: 'Draft',
  resign: 'Re-sign',
  freeAgency: 'Free Agency',
  preseason: 'Preseason',
}

function StageStepper(props: { stage: OffseasonView['stage']; stageLabel: string }): JSX.Element {
  const idx = STAGE_ORDER.indexOf(props.stage)
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 0,
        overflowX: 'auto',
      }}
    >
      {STAGE_ORDER.map((s, i) => {
        const past = i < idx
        const current = i === idx
        return (
          <div key={s} style={{ display: 'flex', alignItems: 'center', flex: i < STAGE_ORDER.length - 1 ? '1 1 0' : 'none' }}>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  fontSize: 12,
                  background: past
                    ? 'rgba(95,208,104,0.2)'
                    : current
                      ? 'var(--accent)'
                      : 'var(--bg2)',
                  border: past
                    ? '1px solid rgba(95,208,104,0.5)'
                    : current
                      ? 'none'
                      : '1px solid var(--line)',
                  color: past
                    ? 'var(--success)'
                    : current
                      ? '#04122b'
                      : 'var(--muted)',
                }}
              >
                {past ? <Icon size={14}><Icons.Tick /></Icon> : i + 1}
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: current ? 700 : 400,
                  color: current ? 'var(--text)' : 'var(--muted)',
                  whiteSpace: 'nowrap',
                }}
              >
                {STAGE_LABELS[s]}
              </span>
            </div>
            {i < STAGE_ORDER.length - 1 && (
              <div
                style={{
                  flex: 1,
                  height: 1,
                  background: past ? 'rgba(95,208,104,0.4)' : 'var(--line)',
                  margin: '0 6px',
                  marginBottom: 20,
                }}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

// ─── cap bar ──────────────────────────────────────────────────────────────────

function CapBar(props: { used: number; cap: number }): JSX.Element {
  const pct = Math.min(100, (props.used / props.cap) * 100)
  const over = props.used > props.cap
  const warn = pct > 88

  return (
    <div>
      <div className="row-between" style={{ marginBottom: 6 }}>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>Cap space</span>
        <span style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
          <span style={{ color: over ? 'var(--danger)' : warn ? 'var(--accent2)' : 'var(--text)' }}>
            {fmtMoney(props.used)}
          </span>
          <span style={{ color: 'var(--muted)' }}> / {fmtMoney(props.cap)}</span>
        </span>
      </div>
      <div className="meter">
        <div
          className={`meter-fill${over ? ' over' : warn ? ' warn' : ''}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {over && (
        <div style={{ fontSize: 11, color: 'var(--danger)', marginTop: 4 }}>
          Over cap by {fmtMoney(props.used - props.cap)}
        </div>
      )}
    </div>
  )
}

// ─── awards stage ─────────────────────────────────────────────────────────────

function AwardsPanel(props: { view: OffseasonView }): JSX.Element {
  const { view } = props
  return (
    <div className="stack">
      {view.championTeamName && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: '14px 18px',
            background: 'linear-gradient(90deg,rgba(255,210,74,0.18),rgba(255,210,74,0.05))',
            border: '1px solid rgba(255,210,74,0.5)',
            borderRadius: 8,
            color: 'var(--accent2)',
            fontWeight: 700,
            fontSize: 16,
          }}
        >
          <Icon size={24} color="var(--accent2)"><Icons.Trophy /></Icon>
          {view.championTeamName} — {view.year} Champions
        </div>
      )}

      {view.awards && view.awards.length > 0 && (
        <Panel title="League awards">
          <div className="grid grid-2" style={{ gap: 10 }}>
            {view.awards.map((a) => (
              <div
                key={a.award}
                style={{
                  padding: '10px 12px',
                  background: 'var(--bg0)',
                  border: '1px solid var(--line)',
                  borderRadius: 6,
                }}
              >
                <div style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 4 }}>
                  {a.award}
                </div>
                <div style={{ fontWeight: 600 }}>
                  <PlayerLink playerId={a.winner.playerId} name={a.winner.name} />
                  <span style={{ color: 'var(--muted)', marginLeft: 8, fontSize: 12 }}>
                    {a.winner.teamAbbr}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  )
}

// ─── re-sign stage: the June window (playtest §B) ─────────────────────────────

/** The offer builder that sits under a re-sign row. Term is PRICED — moving the
 *  years moves the number his camp needs to see (§B4), so the GM can watch the
 *  bill for the cost certainty he's asking for. */
function OfferBuilder(props: { row: ResignRowView; onDone: () => void }): JSX.Element {
  const client = useClient()
  const { row } = props
  const priceFor = useCallback(
    (y: number): number => row.priceByYears?.find((p) => p.years === y)?.salary ?? row.askSalary,
    [row]
  )
  const [years, setYears] = useState(row.askYears)
  const [salary, setSalary] = useState(() => priceFor(row.askYears))
  const [busy, setBusy] = useState(false)

  const asked = priceFor(years)
  const delta = salary - asked
  const maxYears = row.priceByYears?.length ?? 8

  async function table(): Promise<void> {
    setBusy(true)
    const r = await client.submitResignOffer(row.playerId, salary, years)
    setBusy(false)
    if (r.type === 'error') toast(r.message, 'error')
    else {
      if (r.type === 'ok' && r.note) toast(r.note, 'info')
      props.onDone()
    }
  }

  return (
    <div className="stack" style={{ gap: 6 }}>
      <div className="row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <label className="small muted">Term</label>
        <select
          value={years}
          onChange={(e) => {
            const y = Number(e.target.value)
            setYears(y)
            setSalary(priceFor(y))
          }}
          style={{ background: 'var(--bg1)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 4, padding: '2px 6px' }}
        >
          {Array.from({ length: maxYears }, (_, i) => i + 1).map((y) => (
            <option key={y} value={y}>{y} yr — {fmtMoney(priceFor(y))}/yr</option>
          ))}
        </select>
        <label className="small muted">AAV</label>
        <input
          type="number"
          step={250000}
          value={salary}
          onChange={(e) => setSalary(Number(e.target.value))}
          style={{ width: 130, background: 'var(--bg1)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 4, padding: '2px 6px' }}
        />
        <button className="btn btn-primary" disabled={busy} onClick={() => void table()}>Table the offer</button>
      </div>
      <div className="small" style={{ color: delta < 0 ? 'var(--danger)' : 'var(--muted)' }}>
        {years > row.askYears
          ? `He asked for ${row.askYears} years. The ${years - row.askYears} extra ${years - row.askYears > 1 ? 'years are' : 'year is'} your cost certainty, not his — his camp prices ${years} years at ${fmtMoney(asked)}.`
          : years < row.askYears
            ? `Shorter than the ${row.askYears} years he wanted — cheaper per year, but he loses the security he asked for.`
            : `His asking terms: ${fmtMoney(row.askSalary)} × ${row.askYears}.`}
        {delta < 0 ? ` You are ${fmtMoney(-delta)} light.` : ''}
      </div>
    </div>
  )
}

function ResignRow(props: {
  row: ResignRowView
  onRefetch: () => void
}): JSX.Element {
  const nav = useNav()
  const client = useClient()
  const { row } = props
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const act = async (fn: () => Promise<{ type: string; message?: string; note?: string }>, tone: 'success' | 'info'): Promise<void> => {
    setBusy(true)
    const r = await fn()
    setBusy(false)
    if (r.type === 'error') toast(r.message ?? 'That did not work.', 'error')
    else {
      if (r.note) toast(r.note, tone)
      props.onRefetch()
    }
  }

  if (row.status === 'signed') {
    return (
      <tr>
        <td>
          <PlayerLink playerId={row.playerId} name={row.name} />
        </td>
        <td style={{ color: 'var(--muted)' }}>{row.position} · {row.age}</td>
        <td className="num"><OverallStars value={row.overall} /></td>
        <td className="num">{fmtMoney(row.currentSalary)}</td>
        <td colSpan={3}>
          <span className="chip chip-success">Signed</span>
        </td>
      </tr>
    )
  }

  if (row.status === 'dismissed') {
    return (
      <tr style={{ opacity: 0.55 }}>
        <td>
          <PlayerLink playerId={row.playerId} name={row.name} />
          {row.farm ? <FarmChip farm={row.farm} /> : null}
        </td>
        <td style={{ color: 'var(--muted)' }}>{row.position} · {row.age}</td>
        <td className="num"><OverallStars value={row.overall} /></td>
        <td className="num">{fmtMoney(row.currentSalary)}</td>
        <td colSpan={3}>
          <span className="chip">Off the list</span>
        </td>
      </tr>
    )
  }

  if (row.status === 'walked') {
    return (
      <tr style={{ opacity: 0.55 }}>
        <td>
          <PlayerLink playerId={row.playerId} name={row.name} />
        </td>
        <td style={{ color: 'var(--muted)' }}>{row.position} · {row.age}</td>
        <td className="num"><OverallStars value={row.overall} /></td>
        <td className="num">{fmtMoney(row.currentSalary)}</td>
        <td colSpan={3}>
          <span className="chip chip-danger">Left in FA</span>
        </td>
      </tr>
    )
  }

  const morale = row.morale
  const moraleColor = morale >= 75 ? 'var(--success)' : morale >= 40 ? 'var(--accent2)' : 'var(--danger)'

  return (
    <>
      <tr>
        <td>
          <PlayerLink playerId={row.playerId} name={row.name} />
          {row.rights ? <span className="chip" style={{ marginLeft: 6, fontSize: 10 }}>{row.rights}</span> : null}
          {row.farm ? <FarmChip farm={row.farm} /> : null}
        </td>
        <td style={{ color: 'var(--muted)' }}>{row.position} · {row.age}</td>
        <td className="num"><OverallStars value={row.overall} /></td>
        <td className="num">{fmtMoney(row.currentSalary)}</td>
        <td style={{ fontSize: 12 }}>
          {fmtMoney(row.askSalary)} × {row.askYears}yr
          {row.agentName ? <div className="muted" style={{ fontSize: 11 }}>{row.agentName}</div> : null}
        </td>
        <td style={{ color: moraleColor, fontSize: 12 }}>
          {morale >= 75 ? 'Happy' : morale >= 40 ? 'Content' : 'Unsettled'}
          {row.patience !== undefined && row.patience <= 25
            ? <div style={{ color: 'var(--danger)', fontSize: 11 }}>camp losing patience</div>
            : null}
        </td>
        <td>
          <div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>
            <button
              className="btn"
              style={{ padding: '3px 10px', fontSize: 12 }}
              disabled={!!row.pendingOffer}
              onClick={() => setOpen((v) => !v)}
            >
              {open ? 'Close' : 'Offer'}
            </button>
            <button
              className="btn btn-primary"
              style={{ padding: '3px 10px', fontSize: 12 }}
              onClick={() => nav.navigate('negotiation', { playerId: row.playerId })}
            >
              Sit down →
            </button>
          </div>
        </td>
      </tr>

      {/* §B2 — the qualifying offer, and what walking away from it costs. */}
      {row.qoStatus ? (
        <tr>
          <td colSpan={7} style={{ paddingTop: 0, borderTop: 'none' }}>
            <div className="row small" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="muted">Qualifying offer {row.qualifyingOffer ? fmtMoney(row.qualifyingOffer) : ''}:</span>
              {row.qoStatus === 'tendered' ? (
                <span className="chip chip-success">Tendered — his rights are yours</span>
              ) : row.qoStatus === 'declined' ? (
                <span className="chip chip-danger">Walked away — he'll be unrestricted</span>
              ) : (
                <>
                  <span className="chip chip-warn">Undecided</span>
                  {row.qoAdvice && <span className="muted">{row.qoAdvice === 'tender' ? 'The AGM would tender' : 'The AGM would let him go'}</span>}
                  <button className="btn" style={{ padding: '2px 8px', fontSize: 11 }} disabled={busy}
                    onClick={() => void act(() => client.tenderQualifyingOffer(row.playerId), 'success')}>Tender</button>
                  <button className="btn" style={{ padding: '2px 8px', fontSize: 11 }} disabled={busy}
                    onClick={() => void act(() => client.declineQualifyingOffer(row.playerId), 'info')}>Walk away</button>
                </>
              )}
            </div>
          </td>
        </tr>
      ) : null}

      {/* §B1 — what his camp is doing with the offer you tabled. */}
      {row.pendingOffer ? (
        <tr>
          <td colSpan={7} style={{ paddingTop: 0, borderTop: 'none' }}>
            <div className="small" style={{ color: 'var(--accent2)' }}>
              Tabled: <strong>{fmtMoney(row.pendingOffer.salary)} × {row.pendingOffer.years}</strong> —{' '}
              {row.pendingOffer.daysLeft <= 0
                ? 'his camp answers today.'
                : row.pendingOffer.daysLeft === 1
                  ? 'his camp answers tomorrow.'
                  : `his camp answers in ${row.pendingOffer.daysLeft} days.`}
            </div>
          </td>
        </tr>
      ) : null}

      {row.counter ? (
        <tr>
          <td colSpan={7} style={{ paddingTop: 0, borderTop: 'none' }}>
            <div className="stack" style={{ gap: 4, padding: '6px 8px', background: 'var(--bg1)', border: '1px solid var(--line)', borderRadius: 'var(--radius-sm)' }}>
              <div className="small" style={{ fontStyle: 'italic' }}>{row.counter.note}</div>
              <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                <span className="small">Their counter: <strong>{fmtMoney(row.counter.salary)} × {row.counter.years}</strong></span>
                <button className="btn btn-primary" style={{ padding: '2px 10px', fontSize: 11 }} disabled={busy}
                  onClick={() => void act(() => client.acceptResignCounter(row.playerId), 'success')}>Accept as written</button>
              </div>
            </div>
          </td>
        </tr>
      ) : null}

      {row.lastRefusal && !row.pendingOffer && !row.counter ? (
        <tr>
          <td colSpan={7} style={{ paddingTop: 0, borderTop: 'none' }}>
            <div className="small muted" style={{ fontStyle: 'italic' }}>{row.lastRefusal}</div>
          </td>
        </tr>
      ) : null}

      {open && !row.pendingOffer ? (
        <tr>
          <td colSpan={7} style={{ paddingTop: 0, borderTop: 'none' }}>
            <OfferBuilder row={row} onDone={() => { setOpen(false); props.onRefetch() }} />
          </td>
        </tr>
      ) : null}
    </>
  )
}

/** Which club a man on the re-sign list belongs to, when it isn't the big club. */
function FarmChip(props: { farm: NonNullable<ResignRowView['farm']> }): JSX.Element {
  return (
    <span className="chip chip-accent" style={{ marginLeft: 6, fontSize: 10 }}
      title={`On the ${props.farm.name}. A deal keeps him on the farm until you call him up.`}>
      {props.farm.abbr}
    </span>
  )
}

function OfferSheetPanel(props: { sheets: OfferSheetRowView[]; onRefetch: () => void }): JSX.Element {
  const client = useClient()
  const [busy, setBusy] = useState(false)
  const act = async (kind: 'match' | 'decline', s: OfferSheetRowView): Promise<void> => {
    setBusy(true)
    const r = kind === 'match' ? await client.matchOfferSheet(s.playerId) : await client.declineOfferSheet(s.playerId)
    setBusy(false)
    if (r.type === 'error') toast(r.message, 'error')
    else { if (r.type === 'ok' && r.note) toast(r.note, kind === 'match' ? 'success' : 'info'); props.onRefetch() }
  }
  return (
    <Panel title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Icon size={16} color="var(--amber)"><Icons.Warning /></Icon> Offer sheets on your RFAs</span>}>
      <div className="muted small" style={{ marginBottom: 8 }}>
        Rival clubs have tendered offer sheets. Match the price to keep your player, or let him walk for the draft-pick
        compensation. The match window runs on the clock — let it expire and the decision is made for you.
      </div>
      <div className="stack">
        {props.sheets.map((s) => (
          <div key={s.playerId} className="row" style={{ gap: 12, alignItems: 'center', padding: '8px 10px', background: 'var(--bg1)', border: '1px solid var(--line)', borderRadius: 'var(--radius-sm)' }}>
            <div style={{ flex: 1 }}>
              <PlayerLink playerId={s.playerId} name={s.name} />
              <span className="muted small" style={{ marginLeft: 8 }}>{s.position} · from {s.fromTeamAbbr}</span>
              <div className="small" style={{ marginTop: 2 }}>
                Offer: <strong>{fmtMoney(s.salary)}</strong> × {s.years} · compensation if you pass:{' '}
                {s.compRounds.length ? s.compRounds.map((r) => `R${r}`).join(' + ') : 'none'}
              </div>
              {s.matchDaysLeft !== undefined ? (
                <div className="small" style={{ marginTop: 2, color: s.matchDaysLeft <= 1 ? 'var(--danger)' : 'var(--amber)' }}>
                  {s.matchDaysLeft <= 0
                    ? 'Match window expires today.'
                    : `${s.matchDaysLeft} day${s.matchDaysLeft > 1 ? 's' : ''} left to match.`}
                </div>
              ) : null}
            </div>
            <button className="btn btn-primary" disabled={busy} onClick={() => act('match', s)}>Match</button>
            <button className="btn" disabled={busy} onClick={() => act('decline', s)}>Let him walk</button>
          </div>
        ))}
      </div>
    </Panel>
  )
}

const RESIGN_COLS = sortColumns<ResignRowView>()([
  { key: 'name', label: 'Player', value: (r) => r.name },
  { key: 'posAge', label: 'Pos / Age', value: (r) => r.age, initialDir: 'asc' },
  { key: 'overall', label: 'OVR', value: (r) => r.overall, align: 'right' },
  { key: 'currentSalary', label: 'Current', value: (r) => r.currentSalary, align: 'right' },
  { key: 'ask', label: 'Their ask', value: (r) => r.askSalary },
  { key: 'morale', label: 'Mood', value: (r) => r.morale, title: 'How he feels about the club — the unhappy first when ascending' },
  { key: 'act', label: '' },
])

function ResignPanel(props: { view: OffseasonView; onRefetch: () => void }): JSX.Element {
  const { view } = props
  const day = view.resignDay ?? 0
  const total = view.resignWindowDays ?? 0
  const title = total > 0
    ? `Re-sign your players — window day ${day} of ${total}`
    : 'Re-sign players'
  const client = useClient()
  const main = useMemo(() => view.expiring.filter((r) => r.farm?.priority !== 'depth'), [view.expiring])
  const depth = useMemo(() => view.expiring.filter((r) => r.farm?.priority === 'depth'), [view.expiring])
  const resignSort = useTableSort(main, RESIGN_COLS, { key: null })
  const [depthOpen, setDepthOpen] = useState(false)
  const clearDepth = async (): Promise<void> => {
    const res = await client.dismissFarmDepth()
    if (res.type === 'error') toast(res.message, 'error')
    else { toast(res.type === 'ok' && res.note ? res.note : 'Done', 'info'); props.onRefetch() }
  }

  if (view.expiring.length === 0) {
    return (
      <Panel title={title}>
        <Notice kind="info">No expiring contracts to negotiate.</Notice>
      </Panel>
    )
  }

  const waiting = view.expiring.filter((r) => r.pendingOffer).length
  const countered = view.expiring.filter((r) => r.counter).length
  const openQos = main.filter((r) => r.qoStatus === 'open').length
  const onFarm = main.filter((r) => r.farm).length
  const depthOnList = depth.filter((r) => r.status === 'pending').length
  const farmRow = view.expiring.find((r) => r.farm)?.farm
  const farmName = farmRow ? `the ${farmRow.name}` : 'the farm'

  return (
    <Panel title={title}>
      {total > 0 ? (
        <div className="muted small" style={{ marginBottom: 8, lineHeight: 1.5 }}>
          Offers are taken away and answered over the next day or two — nobody signs on the spot.
          {' '}July 1 arrives after {Math.max(0, total - day)} more {total - day === 1 ? 'press' : 'presses'} of Continue.
          {waiting > 0 ? ` ${waiting} offer${waiting > 1 ? 's' : ''} out.` : ''}
          {countered > 0 ? ` ${countered} counter${countered > 1 ? 's' : ''} waiting on you.` : ''}
          {openQos > 0 ? ` ${openQos} qualifying offer${openQos > 1 ? 's' : ''} undecided.` : ''}
          {onFarm > 0 ? ` ${onFarm} of these ${onFarm > 1 ? 'are' : 'is'} on ${farmName}: a deal keeps a man there until you call him up, and a two-way stays off your cap while he's down.` : ''}
        </div>
      ) : null}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <SortHeaders columns={RESIGN_COLS} sortKey={resignSort.sortKey} dir={resignSort.dir} onSort={resignSort.sortBy} />
            </tr>
          </thead>
          <tbody>
            {resignSort.sorted.map((row) => (
              <ResignRow key={row.playerId} row={row} onRefetch={props.onRefetch} />
            ))}
            {depthOpen && depth.map((row) => (
              <ResignRow key={row.playerId} row={row} onRefetch={props.onRefetch} />
            ))}
          </tbody>
        </table>
      </div>
      {depth.length > 0 ? (
        <div className="row small" style={{ gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
          <span className="muted">
            {depth.length} depth deal{depth.length > 1 ? 's' : ''} up on {farmName}.
            {' '}Unsigned, they walk on July 1 and camp fills the spots from the market.
          </span>
          <button className="btn" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => setDepthOpen((v) => !v)}>
            {depthOpen ? 'Hide depth' : 'Show depth'}
          </button>
          {depthOnList > 0 ? (
            <button className="btn" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => void clearDepth()}>
              Clear depth off the list
            </button>
          ) : null}
        </div>
      ) : null}
    </Panel>
  )
}

// ─── free-agency stage: the market lives in its own Free Agents tab ─────────

/** July 1 window: the desk keeps the cap picture + arbitration; the market
 *  itself is the sidebar's Free Agents tab (like Scouting). */
function FreeAgencyPanel(props: { view: OffseasonView; onRefetch: () => void }): JSX.Element {
  const nav = useNav()
  const { view } = props
  return (
    <div className="stack">
      <CapBar used={view.capUsed} cap={view.salaryCap} />
      <Panel title="The open market">
        <p className="small" style={{ margin: '0 0 8px', lineHeight: 1.5 }}>
          {(view.faDay ?? 0) === 0
            ? <>It is the morning of <strong>July 1</strong>. The phones open at noon: the top of the class decides TODAY, against the real bids AI clubs have on the table. Table your offers now — they go into the same pile.</>
            : <>Free agency is open. Each man decides on his own day between the real offers on the table; the full market runs from the <strong>Free Agents</strong> desk.</>}
        </p>
        <button className="btn btn-primary" onClick={() => nav.navigate('faMarket')}>
          Open the market
        </button>
      </Panel>
      {(view.faWire ?? []).length > 0 && (
        <Panel title={`The July wire — ${view.faWire!.length} signing${view.faWire!.length === 1 ? '' : 's'}`}>
          <div className="stack" style={{ gap: 4, maxHeight: 340, overflowY: 'auto' }}>
            {view.faWire!.map((w, i) => (
              <div key={`${w.playerId}-${i}`} className="row small" style={{ gap: 10, alignItems: 'baseline', padding: '3px 0', borderBottom: '1px solid var(--line)', background: w.yours ? 'rgba(var(--accent-rgb, 108,92,231), 0.08)' : undefined }}>
                <span className="muted mono" style={{ width: 44 }}>Jul {Math.max(1, w.day)}</span>
                <span style={{ fontWeight: 700, width: 40 }}>{w.teamAbbr}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <PlayerLink playerId={w.playerId} name={w.name} /> <span className="muted">{w.position}</span>
                </span>
                <span className="mono">{fmtMoney(w.salary)} × {w.years}</span>
                <span className="muted" style={{ width: 210, textAlign: 'right' }}>
                  {w.suitors !== undefined ? `${w.suitors} bid${w.suitors === 1 ? '' : 's'}` : ''}{w.reason ? ` · ${w.reason}` : ''}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  )
}

// ─── main screen ──────────────────────────────────────────────────────────────

export function OffseasonScreen(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const { data, loading, error, refetch } = useScreenData<OffseasonView>(
    () => client.getOffseason(),
    (r) => (r.type === 'offseason' ? r.offseason : null)
  )

  // Loop audit F2: the summer moves through the ONE Continue path (the
  // topbar's), never a private advanceOffseason() call that skips the shell's
  // refresh, its overlay and its gates. This button is a second door to it.
  const actions = useShellActions()

  return (
    <section>
      <ScreenHeader title="Offseason">
        {data && <span className="chip chip-accent">{data.stageLabel}</span>}
      </ScreenHeader>

      <ScreenStateNotices
        loading={loading && !data}
        error={error}
        empty={!loading && !error && !data}
        emptyText="The offseason has not started."
      />

      {data && (
        <div className="stack">
          {/* stepper */}
          <Panel>
            <StageStepper stage={data.stage} stageLabel={data.stageLabel} />
          </Panel>

          {/* stage content */}
          {data.stage === 'awards' && <AwardsPanel view={data} />}

          {data.stage === 'draft' && (
            <Panel>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 600 }}>
                  The {data.year} Entry Draft is ready.
                </span>
                <button
                  className="btn btn-primary"
                  onClick={() => nav.navigate('draft')}
                >
                  Go to Draft
                </button>
              </div>
            </Panel>
          )}

          {/* Offseason 3.0: the summer opens on what next season's roster is
              MISSING, each hole with real answers — not on a list of names. */}
          {(data.stage === 'resign' || data.stage === 'freeAgency') && (
            <NeedsBoard context="all" compact onBrowse={() => nav.navigate('faMarket')} browseLabel="Browse all free agents" />
          )}

          {data.stage === 'resign' && data.offerSheets && data.offerSheets.length > 0 && (
            <OfferSheetPanel sheets={data.offerSheets} onRefetch={refetch} />
          )}
          {data.stage === 'resign' && (
            <ResignPanel view={data} onRefetch={refetch} />
          )}
          {(data.stage === 'resign' || data.stage === 'freeAgency') && (
            <BuyoutPanel onRefetch={refetch} />
          )}

          {data.stage === 'freeAgency' && (
            <>
              <ArbitrationPanel view={data} onRefetch={refetch} />
              <FreeAgencyPanel view={data} onRefetch={refetch} />
              <CampInvitesPanel />
            </>
          )}

          {data.stage === 'preseason' && (
            <Panel>
              <Notice kind="info">
                Roster moves are complete. The preseason schedule is being set — the new season begins soon.
              </Notice>
            </Panel>
          )}

          {/* advance button — hidden during the draft: Continue can't sim past
              it, so the only path forward is conducting it via "Go to Draft". */}
          {data.stage !== 'preseason' && data.stage !== 'draft' && (
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                className="btn"
                disabled={actions.busy}
                onClick={actions.continueGame}
              >
                {actions.busy ? 'Advancing…' : 'Continue'}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
