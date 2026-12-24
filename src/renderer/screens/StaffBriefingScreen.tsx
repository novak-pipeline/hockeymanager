/**
 * The staff meeting: Read, Bet, Payoff, Learn.
 *
 *   • It opens on what became of earlier calls, and who had them right.
 *   • Then the question the staff are split on, one at a time: the two men side
 *     by side, what each of the staff argues, his record and how he tends to
 *     lean, and two answers with what goes up and what follows.
 *   • The GM can push one man for what else he has. His answer is done on the spot.
 *
 * Before a playoff game it is the same meeting with the series across the top, and a
 * picture of the lineup that follows the answer he has his finger on. Saves from before
 * the rebuild have no argument attached: the same screen shows the pitch and the options.
 *
 * Where he was (the step, the answer he had his finger on) lives outside the
 * component, so a trip to a profile comes back to the same moment.
 */
import { useEffect, useState } from 'react'
import type { StaffAskView, StaffMeetingProposalView, StaffMeetingView } from '../../engine/career/views'
import { PlayerFace } from '../components/PlayerFace'
import { Notice } from '../components/ui'
import { useNav } from '../components/NavContext'
import { useClient } from '../hooks/useSim'
import { bumpRefresh, toast, useUiStore } from '../components/store'
import { getScene } from '../lib/mods'
import { LineupPicture, MeetingBack, MeetingQuestion, PlainItem, SeriesStrip } from '../components/meeting'
import './staffMeeting.css'

type MeetingMode = 'weekly' | 'onDemand' | 'delegate'
const MODE_LABEL: Record<MeetingMode, string> = {
  onDemand: 'When they disagree',
  weekly: 'As often as every week',
  delegate: 'Let my staff decide',
}

/** How often the staff call him in. */
function MeetingCadence(): JSX.Element | null {
  const client = useClient()
  const [mode, setMode] = useState<MeetingMode | null>(null)
  useEffect(() => {
    let alive = true
    void client.getDashboard().then((r) => {
      if (alive && r.type === 'dashboard') setMode(r.dashboard.staffMeetingMode ?? 'onDemand')
    })
    return () => { alive = false }
  }, [client])
  if (mode === null) return null
  return (
    <label className="sm-cadence">
      Call me in
      <select
        value={mode}
        onChange={(e) => {
          const next = e.target.value as MeetingMode
          setMode(next)
          void client.setStaffMeetingMode(next).then(() => toast(`Staff meetings: ${MODE_LABEL[next].toLowerCase()}.`, 'success'))
        }}
      >
        {(Object.keys(MODE_LABEL) as MeetingMode[]).map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
      </select>
    </label>
  )
}

/** Where the GM was: kept for the meeting, across trips to a profile and back. */
const moment: { key: string; step: number; stake: Record<string, string>; picks: Record<string, string> } = { key: '', step: 0, stake: {}, picks: {} }

const first = (n: string): string => n.split(' ')[0] ?? n
const lastOf = (n: string): string => n.split(' ').slice(-1)[0] ?? n

/** What being for or against means on this question. */
function sidesOf(ask: StaffAskView): [string, string] {
  switch (ask.kind) {
    case 'kidup': return ['Call him up', 'Not yet']
    case 'rest': return ['Rest him', 'Play him']
    case 'minutes': return ['Send him down', 'Keep him']
    case 'plan': return ['Fix it', 'Build on it']
    case 'system': return ['Change it', 'Leave it']
    case 'hurt': return ['Play him', 'Keep him out']
    case 'match': return ['Match lines', 'Play our lines']
    default: {
      const [has, wants] = ask.men
      const a = wants?.name ?? '', b = has?.name ?? ''
      return lastOf(a) === lastOf(b) ? [`For ${first(a)}`, `For ${first(b)}`] : [`For ${lastOf(a)}`, `For ${lastOf(b)}`]
    }
  }
}

/** The lineup as the answer he is looking at would leave it; today's until he picks one. */
function pictureOf(item: StaffMeetingProposalView, picked: string | undefined): JSX.Element | undefined {
  const pictures = item.ask?.pictures
  if (!pictures) return undefined
  const opt = item.options.find((o) => o.id === picked)
  const now = item.options.find((o) => o.side === 'against')
  const picture = pictures[(opt ?? now)?.id ?? '']
  if (!picture) return undefined
  return <LineupPicture title={opt ? opt.label : item.ask!.kind === 'match' ? 'Pick an answer to see who plays against him' : 'Your lineup today'} picture={picture} />
}

/* ────────────────────────── the meeting ────────────────────────── */

export function StaffBriefingScreen(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const [view, setView] = useState<StaffMeetingView | null>(null)
  const [loading, setLoading] = useState(true)
  const version = useUiStore((s) => s.version)
  const [busy, setBusy] = useState(false)
  const [step, setStepState] = useState(0)
  const [art, setArt] = useState<string | null>(null)
  const [, setLooking] = useState('')

  useEffect(() => {
    let alive = true
    void getScene('staff-meeting').then((url) => { if (alive) setArt(url) })
    void client.getStaffMeeting().then((r) => {
      if (!alive) return
      setLoading(false)
      // Pressing Continue with the meeting open hands it to the staff: the questions leave the screen too.
      if (r.type !== 'staffMeeting' || !r.staffMeeting) { setView(null); return }
      const m = r.staffMeeting
      const key = `${m.year}:${m.day}:${m.proposals.map((p) => p.title).join('|')}`
      if (moment.key !== key) Object.assign(moment, { key, step: 0, stake: {}, picks: {} })
      setStepState(moment.step)
      setView(m)
    })
    return () => { alive = false }
  }, [client, version])

  const setStep = (n: number): void => { moment.step = n; setStepState(n) }

  async function finish(kind: 'submit' | 'delegate'): Promise<void> {
    if (busy) return
    setBusy(true)
    const r = kind === 'submit' ? await client.submitStaffMeeting(moment.picks) : await client.delegateStaffMeeting()
    setBusy(false)
    if (r.type === 'staffMeetingResult') {
      if (kind === 'delegate') toast(r.applied.join(' ') || r.summary, 'info')
      moment.key = ''
      bumpRefresh()
      nav.navigate('dashboard')
    } else if (r.type === 'error') toast(r.message ?? 'Could not close the meeting.', 'error')
  }

  async function act(p: Promise<Awaited<ReturnType<typeof client.getStaffMeeting>>>): Promise<void> {
    if (busy) return
    setBusy(true)
    const r = await p
    setBusy(false)
    if (r.type === 'staffMeeting' && r.staffMeeting) setView(r.staffMeeting)
    else if (r.type === 'error') toast(r.message ?? 'That did not go through.', 'error')
  }

  if (loading) return <Notice kind="info">Gathering the staff…</Notice>
  if (!view) {
    return (
      <section className="stack">
        <Notice kind="info">No staff meeting right now. They call you in when they can't settle something without you.</Notice>
        <MeetingCadence />
        <button className="btn btn-ghost" onClick={() => nav.navigate('dashboard')}>Back to the office</button>
      </section>
    )
  }

  const infos = view.proposals.filter((p) => p.options.length === 0)
  const items = view.proposals.filter((p) => p.options.length > 0)
  const payoffs = view.payoffs ?? []
  const lead = payoffs.length + infos.length > 0 ? 1 : 0
  const at = Math.min(step, lead + items.length - 1)
  const item = at >= lead ? items[at - lead] : undefined
  const lastItem = at - lead >= items.length - 1
  const onward = (): void => { if (lastItem) void finish('submit'); else setStep(at + 1) }
  const coach = view.people?.find((p) => p.id === 'hc')

  return (
    <section className="sm" style={art ? { backgroundImage: `linear-gradient(180deg, rgba(8,11,18,0.8), rgba(8,11,18,0.93)), url(${art})` } : undefined}>
      <header className="sm-top">
        <div className="sm-title">
          <b>Staff meeting</b>
          {view.series && <span>{view.series.round}{items.length > 1 && item ? `. Question ${at - lead + 1} of ${items.length}` : ''}</span>}
          {!view.series && items.length > 1 && <span>{item ? `Question ${at - lead + 1} of ${items.length}` : `${items.length} questions today`}</span>}
        </div>
        <div className="sm-open">{coach && <PlayerFace faceId={coach.faceId} name={coach.name} size={26} />}<span>{view.opening}</span></div>
        {view.series ? <SeriesStrip series={view.series} /> : <MeetingCadence />}
        <button className="btn btn-sm" disabled={busy} title="Your staff settle what is left the way they think best" onClick={() => void finish('delegate')}>Leave it to them</button>
      </header>
      {!item ? (
        <MeetingBack payoffs={payoffs} infos={infos} title={view.backTitle} onNext={() => (items.length ? setStep(lead) : void finish('submit'))} />
      ) : item.ask ? (
        <MeetingQuestion
          key={item.id}
          title={item.title}
          why={item.ask.why}
          men={item.ask.men}
          graphic={pictureOf(item, item.ask.chosenId ?? moment.stake[item.id])}
          sides={sidesOf(item.ask)}
          takes={item.ask.takes}
          options={item.options.map((o) => ({ id: o.id, label: o.label, stake: o.stake ?? '', result: o.result ?? o.detail, side: o.side ?? 'none' }))}
          people={view.people ?? []}
          start={moment.stake[item.id]}
          onSelect={(id) => { moment.stake[item.id] = id; setLooking(`${item.id}:${id}`) }}
          done={item.ask.chosen ? { title: item.ask.took === false ? 'It could not be done' : (item.options.find((o) => o.id === item.ask!.chosenId) ?? item.options.find((o) => o.side === item.ask!.chosen))?.label ?? '', text: item.ask.receipt ?? '', refused: item.ask.took === false } : undefined}
          pressed={item.ask.pressed}
          reactions={item.ask.reactions}
          busy={busy}
          nextLabel={lastItem ? 'That\'s the meeting' : 'Next question'}
          onAnswer={(id) => void act(client.answerStaffQuestion(item.id, id))}
          onPress={(who) => void act(client.pressStaff(item.id, who))}
          onNext={onward}
        />
      ) : (
        <PlainItem key={item.id} p={item} busy={busy} start={moment.stake[item.id] ?? moment.picks[item.id]} onSelect={(id) => { moment.stake[item.id] = id }} onPick={(id) => { moment.picks[item.id] = id; onward() }} />
      )}
    </section>
  )
}
