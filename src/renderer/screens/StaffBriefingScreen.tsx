/**
 * The staff meeting: Read, Bet, Payoff, Learn.
 *
 *   • It opens on what became of earlier calls, and who had them right.
 *   • Then the question the staff are split on, one at a time: the two men side
 *     by side, what each of the staff argues, his record and how he tends to
 *     lean, and two answers with what goes up and what follows.
 *   • The GM can push one man for what else he has. His answer is done on the spot.
 *
 * Before a playoff game, and in saves from before the rebuild, the agenda has
 * no argument attached: the same screen shows the pitch, the reply and the options.
 *
 * Where he was (the step, the answer he had his finger on) lives outside the
 * component, so a trip to a profile comes back to the same moment.
 */
import { useEffect, useState } from 'react'
import type { StaffAskView, StaffMeetingPersonView, StaffMeetingProposalView, StaffMeetingView, StaffPayoffView } from '../../engine/career/views'
import { PlayerFace } from '../components/PlayerFace'
import { Notice } from '../components/ui'
import { PlayerLink, useNav } from '../components/NavContext'
import { useTeamColors } from '../components/ThemeScope'
import { useUserTeamId } from '../components/UserTeamContext'
import { useClient } from '../hooks/useSim'
import { bumpRefresh, toast } from '../components/store'
import { getScene } from '../lib/mods'
import { PayoffCard, PersonTake, Reveal, StakeChoice } from '../components/meeting'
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
    default: {
      const [has, wants] = ask.men
      const a = wants?.name ?? '', b = has?.name ?? ''
      return lastOf(a) === lastOf(b) ? [`For ${first(a)}`, `For ${first(b)}`] : [`For ${lastOf(a)}`, `For ${lastOf(b)}`]
    }
  }
}

/* ────────────────────────── the men it is about ────────────────────────── */

function Strip(props: { strip: NonNullable<StaffAskView['men'][number]['strip']> }): JSX.Element {
  const { strip } = props
  const saves = strip.kind === 'saves'
  const tall = (v: number): number => saves ? Math.max(6, Math.min(100, ((v - 0.8) / 0.18) * 100)) : v === 0 ? 6 : Math.min(100, 28 + v * 24)
  const word = (v: number): string => saves ? v.toFixed(3).replace(/^0/, '') : String(v)
  return (
    <div className="sm-strip" role="img" aria-label={`${saves ? 'Save percentage' : 'Points'} by game, oldest first: ${strip.games.map(word).join(', ')}`}>
      <div className="sm-bars" aria-hidden>
        {strip.games.map((v, i) => (
          <span key={i} className={(saves ? v >= 0.9 : v > 0) ? 'is-good' : ''}><i style={{ height: `${tall(v)}%` }} /><em>{word(v)}</em></span>
        ))}
      </div>
      <div className="sm-strip-label">{saves ? 'Save percentage' : 'Points'}, last {strip.games.length} {saves ? 'starts' : 'games'}, newest on the right</div>
    </div>
  )
}

function Man(props: { man: StaffAskView['men'][number]; color?: number | undefined; wants?: boolean }): JSX.Element {
  const { man } = props
  return (
    <div className={`sm-man${props.wants ? ' is-wants' : ''}`}>
      {man.role && <div className="sm-man-role">{man.role}</div>}
      <div className="sm-man-head">
        <PlayerFace faceId={man.faceId} name={man.name} size={52} teamColor={props.color} />
        <div style={{ minWidth: 0 }}>
          <PlayerLink playerId={man.playerId} name={man.name} className="sm-man-name" />
          <div className="muted small">{man.position}, {man.age}</div>
        </div>
      </div>
      {man.rows.length > 0 && <dl className="sm-rows">{man.rows.map((r) => <div key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}</dl>}
      {man.strip && <Strip strip={man.strip} />}
    </div>
  )
}

/* ────────────────────────── one question ────────────────────────── */

function recordOf(p: StaffMeetingPersonView | undefined): string | undefined {
  return p && p.right + p.wrong > 0 ? `right on ${p.right} of ${p.right + p.wrong}` : undefined
}

function Question(props: {
  p: StaffMeetingProposalView
  people: StaffMeetingPersonView[]
  busy: boolean
  nextLabel: string
  onAnswer: (id: string) => void
  onPress: (speakerId: string) => void
  onNext: () => void
}): JSX.Element {
  const { p, people } = props
  const ask = p.ask!
  const nav = useNav()
  const color = useTeamColors(useUserTeamId() ?? '')?.primary
  const [picked, setPicked] = useState<string | null>(moment.stake[p.id] ?? null)
  const sides = sidesOf(ask)
  const face = color !== undefined ? { teamColor: color } : {}
  const chosen = p.options.find((o) => o.side === ask.chosen)
  return (
    <div className="sm-question">
      <div className="sm-col">
        <div className="sm-panel sm-case">
          <h3>{p.title}</h3>
          <p>{ask.why}</p>
          {ask.men.length > 0 && (
            <div className={`sm-men${ask.men.length === 1 ? ' is-one' : ''}`}>
              {ask.men.map((m, i) => <Man key={m.playerId} man={m} color={color} wants={ask.men.length > 1 && i === 1} />)}
            </div>
          )}
        </div>
        <div className="sm-panel sm-bet">
          {chosen ? (
            <Reveal>
              <div className={`sm-done${ask.took === false ? ' is-refused' : ''}`}>
                <b>{ask.took === false ? 'It could not be done' : chosen.label}</b>
                <div>{ask.receipt}</div>
              </div>
              <button className="btn btn-primary mt-confirm" autoFocus disabled={props.busy} onClick={props.onNext}>{props.nextLabel}</button>
            </Reveal>
          ) : (
            <StakeChoice
              label={p.title}
              options={p.options.map((o) => ({ id: o.id, label: o.label, stake: o.stake ?? '', result: o.result ?? o.detail, backers: ask.takes.filter((t) => t.stance === o.side).map((t) => first(t.name)) }))}
              selected={picked}
              onSelect={(id) => { moment.stake[p.id] = id; setPicked(id) }}
              onConfirm={props.onAnswer}
              busy={props.busy}
            />
          )}
        </div>
      </div>
      <div className="sm-panel sm-takes">
        {ask.takes.map((t, i) => {
          const who = people.find((x) => x.id === t.speakerId)
          const after = ask.reactions?.find((r) => r.speakerId === t.speakerId)
          const pressed = ask.pressed?.speakerId === t.speakerId ? ask.pressed.text : null
          const record = recordOf(who)
          return (
            <Reveal key={t.speakerId} order={i + 1} from="right">
              <PersonTake
                person={{ name: t.name, title: t.title, ...(t.faceId ? { faceId: t.faceId } : {}), ...face }}
                text={t.text}
                stance={t.stance}
                stanceLabel={sides[t.stance === 'for' ? 0 : 1]}
                {...(record ? { record } : {})}
                {...(t.lean ? { note: t.lean } : {})}
                {...(who?.staffId ? { onOpen: () => nav.navigate('staffProfile', { staffId: who.staffId! }) } : {})}
              >
                {pressed && <div className="sm-said"><span>You pushed him.</span> {pressed}</div>}
                {after && <div className="sm-said is-after"><span>After.</span> {after.text}</div>}
                {!ask.chosen && !ask.pressed && <button type="button" className="sm-push" disabled={props.busy} onClick={() => props.onPress(t.speakerId)}>What else have you got?</button>}
              </PersonTake>
            </Reveal>
          )
        })}
        {!ask.chosen && !ask.pressed && <div className="sm-hint">You can push one of them.</div>}
      </div>
    </div>
  )
}

/** An agenda item with no argument attached: before a playoff game, or in an old save. */
function PlainItem(props: { p: StaffMeetingProposalView; busy: boolean; onPick: (id: string) => void }): JSX.Element {
  const { p } = props
  const color = useTeamColors(useUserTeamId() ?? '')?.primary
  const face = color !== undefined ? { teamColor: color } : {}
  const [picked, setPicked] = useState<string | null>(moment.stake[p.id] ?? moment.picks[p.id] ?? null)
  const person = (s: StaffMeetingProposalView['speaker']): { name: string; title: string; faceId?: string; teamColor?: number } => ({ name: s.name, title: s.title, ...(s.faceId ? { faceId: s.faceId } : {}), ...face })
  return (
    <div className="sm-plain">
      <div className="sm-panel">
        <h3>{p.title}</h3>
        {(p.facts ?? []).map((f, i) => <p key={i}>{f}</p>)}
        <PersonTake person={person(p.speaker)} text={p.intro.join(' ')} />
        {p.replies?.map((r, i) => (
          <Reveal key={i} order={i + 1} from="right"><PersonTake person={person(r.speaker)} text={r.text} /></Reveal>
        ))}
        <StakeChoice
          label={p.title}
          options={p.options.map((o) => ({ id: o.id, label: o.label, stake: '', result: o.detail }))}
          selected={picked}
          onSelect={(id) => { moment.stake[p.id] = id; setPicked(id) }}
          onConfirm={props.onPick}
          busy={props.busy}
        />
      </div>
    </div>
  )
}

/* ────────────────────────── what came of it ────────────────────────── */

const VERDICT = { right: 'It worked', wrong: 'It did not work', mixed: 'Too close to call' }

function Back(props: { payoffs: StaffPayoffView[]; infos: StaffMeetingProposalView[]; onNext: () => void }): JSX.Element {
  const color = useTeamColors(useUserTeamId() ?? '')?.primary
  return (
    <div className="sm-back">
      <h3>{props.payoffs.length > 0 ? 'Since we last talked' : 'Before we start'}</h3>
      <div className="sm-back-cards">
        {props.payoffs.map((b, i) => (
          <Reveal key={b.id} order={i}>
            <div className="sm-payoff">
              {b.player && <PlayerFace faceId={b.player.faceId} name={b.player.name} size={64} teamColor={color} />}
              <PayoffCard title={b.player ? <PlayerLink playerId={b.player.playerId} name={b.title} /> : b.title} when={VERDICT[b.verdict]} verdict={b.verdict} said={b.lines.map((l) => ({ name: l.name, text: l.text }))}>
                <div>{b.text}{b.delegated ? ' Your staff made that call.' : ''}</div>
              </PayoffCard>
            </div>
          </Reveal>
        ))}
        {props.infos.map((p, i) => (
          <Reveal key={p.id} order={props.payoffs.length + i}>
            <PayoffCard title={p.title} said={p.intro.length ? [{ name: p.speaker.name, text: p.intro.join(' ') }] : []}>
              {(p.facts ?? []).map((f, k) => <div key={k}>{f}</div>)}
            </PayoffCard>
          </Reveal>
        ))}
      </div>
      <button className="btn btn-primary" autoFocus onClick={props.onNext}>On to today</button>
    </div>
  )
}

/* ────────────────────────── the meeting ────────────────────────── */

export function StaffBriefingScreen(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const [view, setView] = useState<StaffMeetingView | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [step, setStepState] = useState(0)
  const [art, setArt] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void getScene('staff-meeting').then((url) => { if (alive) setArt(url) })
    void client.getStaffMeeting().then((r) => {
      if (!alive) return
      setLoading(false)
      if (r.type !== 'staffMeeting' || !r.staffMeeting) return
      const m = r.staffMeeting
      const key = `${m.year}:${m.day}:${m.proposals.map((p) => p.title).join('|')}`
      if (moment.key !== key) Object.assign(moment, { key, step: 0, stake: {}, picks: {} })
      setStepState(moment.step)
      setView(m)
    })
    return () => { alive = false }
  }, [client])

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
          {items.length > 1 && <span>{item ? `Question ${at - lead + 1} of ${items.length}` : `${items.length} questions today`}</span>}
        </div>
        <div className="sm-open">{coach && <PlayerFace faceId={coach.faceId} name={coach.name} size={26} />}<span>{view.opening}</span></div>
        <MeetingCadence />
        <button className="btn btn-sm" disabled={busy} title="Your staff settle what is left the way they think best" onClick={() => void finish('delegate')}>Leave it to them</button>
      </header>
      {!item ? (
        <Back payoffs={payoffs} infos={infos} onNext={() => (items.length ? setStep(lead) : void finish('submit'))} />
      ) : item.ask ? (
        <Question
          key={item.id}
          p={item}
          people={view.people ?? []}
          busy={busy}
          nextLabel={lastItem ? 'That\'s the meeting' : 'Next question'}
          onAnswer={(id) => void act(client.answerStaffQuestion(item.id, id))}
          onPress={(who) => void act(client.pressStaff(item.id, who))}
          onNext={onward}
        />
      ) : (
        <PlainItem key={item.id} p={item} busy={busy} onPick={(id) => { moment.picks[item.id] = id; onward() }} />
      )}
    </section>
  )
}
