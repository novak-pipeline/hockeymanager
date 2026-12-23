/**
 * One question at a meeting: the case and the bet on the left, the argument on
 * the right. Every argued meeting (staff, scouts, war room, board) is built from
 * this, and so are the page that opens on earlier calls and the plain card for
 * an item nobody argues about.
 */
import { useState } from 'react'
import type { StaffMeetingPersonView, StaffMeetingProposalView, StaffPayoffView, StaffTakeView } from '../../../engine/career/views'
import type { AskManView } from '../../../engine/career/staffRoom'
import { PlayerFace } from '../PlayerFace'
import { PlayerLink, useNav } from '../NavContext'
import { useTeamColors } from '../ThemeScope'
import { useUserTeamId } from '../UserTeamContext'
import { PayoffCard } from './PayoffCard'
import { PersonTake } from './PersonTake'
import { Reveal } from './Reveal'
import { StakeChoice } from './StakeChoice'
import '../../screens/staffMeeting.css'

const first = (n: string): string => n.split(' ')[0] ?? n

/* ────────────────────────── the men it is about ────────────────────────── */

function Strip(props: { strip: NonNullable<AskManView['strip']> }): JSX.Element {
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

export function Man(props: { man: AskManView; color?: number | undefined; wants?: boolean }): JSX.Element {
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

/** Three or more on the table: a line each, so the bets under them still fit. */
function ManLine(props: { man: AskManView; color?: number | undefined }): JSX.Element {
  const { man } = props
  return (
    <div className="sm-line">
      <PlayerFace faceId={man.faceId} name={man.name} size={26} teamColor={props.color} />
      <PlayerLink playerId={man.playerId} name={man.name} className="sm-line-name" />
      <span className="muted">{man.position}, {man.age}</span>
      <span className="sm-line-facts">{man.rows.filter((r) => r.label === 'Our board' || r.label === 'Public lists').map((r) => <span key={r.label}>{r.label} <b>{r.value}</b></span>)}</span>
    </div>
  )
}

/* ────────────────────────── one question ────────────────────────── */

export interface MeetingOption { id: string; label: string; stake: string; result: string; side: 'for' | 'against' | 'none' }

export function MeetingQuestion(props: {
  title: string
  why: string
  men: AskManView[]
  /** A picture of the argument: above it, or under the question when it is about nobody. */
  graphic?: React.ReactNode
  /** What being for and against means here. */
  sides: readonly [string, string]
  /** Who the argument is in front of, above it (the owner). */
  lead?: React.ReactNode
  takes: StaffTakeView[]
  options: MeetingOption[]
  people: StaffMeetingPersonView[]
  /** The answer he has his finger on. */
  start?: string | undefined
  onSelect: (id: string) => void
  /** Once answered. */
  done?: { title: string; text: string; refused?: boolean } | undefined
  pressed?: { speakerId: string; text: string } | undefined
  reactions?: StaffTakeView[] | undefined
  confirmLabel?: string
  busy: boolean
  nextLabel: string
  onAnswer: (id: string) => void
  onPress?: (speakerId: string) => void
  onNext: () => void
  /** Takes the answer back, where nothing has happened yet. */
  onUndo?: () => void
}): JSX.Element {
  const { takes, people, done, pressed } = props
  const nav = useNav()
  const color = useTeamColors(useUserTeamId() ?? '')?.primary
  const [picked, setPicked] = useState<string | null>(props.start ?? null)
  const face = color !== undefined ? { teamColor: color } : {}
  // Many men, or nothing to say about them but who they are: a line each.
  const asLines = props.men.length > 2 || (props.men.length > 0 && props.men.every((m) => m.rows.length === 0 && !m.strip))
  const canPress = !done && !pressed && !!props.onPress
  return (
    <div className="sm-question">
      <div className="sm-col">
        <div className="sm-panel sm-case">
          <h3>{props.title}</h3>
          <p>{props.why}</p>
          {asLines && <div className="sm-lines">{props.men.map((m) => <ManLine key={m.playerId} man={m} color={color} />)}</div>}
          {props.men.length > 0 && !asLines && (
            <div className={`sm-men${props.men.length === 1 ? ' is-one' : ''}${props.men.some((m) => m.strip) ? ' has-strip' : ''}`}>
              {props.men.map((m, i) => <Man key={m.playerId} man={m} color={color} wants={props.men.length > 1 && i === 1} />)}
            </div>
          )}
          {props.men.length === 0 && props.graphic}
        </div>
        <div className="sm-panel sm-bet">
          {done ? (
            <Reveal>
              <div className={`sm-done${done.refused ? ' is-refused' : ''}`}>
                <b>{done.title}</b>
                <div>{done.text}</div>
              </div>
              <button className="btn btn-primary mt-confirm" autoFocus disabled={props.busy} onClick={props.onNext}>{props.nextLabel}</button>
              {props.onUndo && <button type="button" className="sm-push" disabled={props.busy} onClick={props.onUndo}>Change my answer</button>}
            </Reveal>
          ) : (
            <StakeChoice
              label={props.title}
              options={props.options.map((o) => ({ id: o.id, label: o.label, stake: o.stake, result: o.result, backers: takes.filter((t) => t.stance === o.side).map((t) => first(t.name)) }))}
              selected={picked}
              onSelect={(id) => { props.onSelect(id); setPicked(id) }}
              onConfirm={props.onAnswer}
              {...(props.confirmLabel ? { confirmLabel: props.confirmLabel } : {})}
              busy={props.busy}
            />
          )}
        </div>
      </div>
      <div className="sm-panel sm-takes">
        {props.lead}
        {props.men.length > 0 && props.graphic}
        {takes.map((t, i) => {
          const who = people.find((x) => x.id === t.speakerId)
          const after = props.reactions?.find((r) => r.speakerId === t.speakerId)
          const said = pressed?.speakerId === t.speakerId ? pressed.text : null
          const record = who && who.right + who.wrong > 0 ? `right on ${who.right} of ${who.right + who.wrong}` : undefined
          const note = t.lean ?? who?.eye
          const open = who?.scoutId ? () => nav.navigate('scoutProfile', { scoutId: who.scoutId! }) : who?.staffId ? () => nav.navigate('staffProfile', { staffId: who.staffId! }) : undefined
          return (
            <Reveal key={t.speakerId} order={i + 1} from="right">
              <PersonTake
                person={{ name: t.name, title: t.title, ...(t.faceId ? { faceId: t.faceId } : {}), ...face }}
                text={t.text}
                stance={t.stance}
                stanceLabel={props.sides[t.stance === 'for' ? 0 : 1]}
                {...(record ? { record } : {})}
                {...(note ? { note } : {})}
                {...(open ? { onOpen: open } : {})}
              >
                {said && <div className="sm-said"><span>You pushed him.</span> {said}</div>}
                {after && <div className="sm-said is-after"><span>After.</span> {after.text}</div>}
                {canPress && <button type="button" className="sm-push" disabled={props.busy} onClick={() => props.onPress!(t.speakerId)}>What else have you got?</button>}
              </PersonTake>
            </Reveal>
          )
        })}
        {canPress && takes.length > 0 && <div className="sm-hint">{takes.length > 1 ? 'You can push one of them.' : 'You can push him.'}</div>}
      </div>
    </div>
  )
}

/** An agenda item with no argument attached, in an old save. */
export function PlainItem(props: { p: StaffMeetingProposalView; busy: boolean; start?: string | undefined; onSelect: (id: string) => void; onPick: (id: string) => void; link?: (text: string) => React.ReactNode }): JSX.Element {
  const { p, link = (t: string): React.ReactNode => t } = props
  const color = useTeamColors(useUserTeamId() ?? '')?.primary
  const face = color !== undefined ? { teamColor: color } : {}
  const [picked, setPicked] = useState<string | null>(props.start ?? null)
  const person = (s: StaffMeetingProposalView['speaker']): { name: string; title: string; faceId?: string; teamColor?: number } => ({ name: s.name, title: s.title, ...(s.faceId ? { faceId: s.faceId } : {}), ...face })
  return (
    <div className="sm-plain">
      <div className="sm-panel">
        <h3>{link(p.title)}</h3>
        {(p.facts ?? []).map((f, i) => <p key={i}>{link(f)}</p>)}
        <PersonTake person={person(p.speaker)} text={p.intro.join(' ')} />
        {p.replies?.map((r, i) => (
          <Reveal key={i} order={i + 1} from="right"><PersonTake person={person(r.speaker)} text={r.text} /></Reveal>
        ))}
        <StakeChoice
          label={p.title}
          options={p.options.map((o) => ({ id: o.id, label: o.label, stake: '', result: o.detail }))}
          selected={picked}
          onSelect={(id) => { props.onSelect(id); setPicked(id) }}
          onConfirm={props.onPick}
          busy={props.busy}
        />
      </div>
    </div>
  )
}

/* ────────────────────────── what came of it ────────────────────────── */

const VERDICT = { right: 'It worked', wrong: 'It did not work', mixed: 'Too close to call' }

export function MeetingBack(props: { payoffs: StaffPayoffView[]; infos?: StaffMeetingProposalView[]; nextLabel?: string; title?: string | undefined; onNext: () => void }): JSX.Element {
  const color = useTeamColors(useUserTeamId() ?? '')?.primary
  return (
    <div className="sm-back">
      <h3>{props.title ?? (props.payoffs.length > 0 ? 'Since we last talked' : 'Before we start')}</h3>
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
        {(props.infos ?? []).map((p, i) => (
          <Reveal key={p.id} order={props.payoffs.length + i}>
            <PayoffCard title={p.title} said={p.intro.length ? [{ name: p.speaker.name, text: p.intro.join(' ') }] : []}>
              {(p.facts ?? []).map((f, k) => <div key={k}>{f}</div>)}
            </PayoffCard>
          </Reveal>
        ))}
      </div>
      <button className="btn btn-primary" autoFocus onClick={props.onNext}>{props.nextLabel ?? 'On to today'}</button>
    </div>
  )
}
