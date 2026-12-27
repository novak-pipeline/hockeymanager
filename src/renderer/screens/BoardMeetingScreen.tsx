/**
 * The owner's room, twice a year. September: the GM picks what to put in front
 * of him, hears what lands, then commits to a number, a direction and one more
 * thing, with the coach and the assistant GM pulling different ways. Every
 * commitment goes in the owner's book with the date. April: the book is read
 * back and the GM answers for it. Same page as every other meeting
 * (components/meeting), one screen, with the owner across the table throughout.
 */
import { useEffect, useState } from 'react'
import { getScene } from '../lib/mods'
import type { BoardMeetingScene, MeetingLine } from '../../worker/protocol'
import type { BoardRoomView } from '../../engine/career/boardRoom'
import { PlayerFace } from '../components/PlayerFace'
import { Linkify } from '../components/Linkify'
import { MeetingQuestion, PersonTake, RankRuler, StakeChoice } from '../components/meeting'
import './staffMeeting.css'
import { Notice } from '../components/ui'
import { useClient, useScreenData } from '../hooks/useSim'
import { PlayerLink, useNav } from '../components/NavContext'
import { bumpRefresh, toast } from '../components/store'

/* ── the room (CSS scene; artwork slot documented above) ── */

export function Backdrop({ children, scene = 'boardroom' }: { children: React.ReactNode; scene?: string }): JSX.Element {
  // User-supplied artwork (assets/scenes/<scene>.png) wins; the layered CSS
  // room below is the always-available fallback.
  const [art, setArt] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void getScene(scene).then((url) => { if (alive) setArt(url) })
    return () => { alive = false }
  }, [scene])
  return (
    <div
      style={{
        position: 'relative',
        minHeight: '100%',
        borderRadius: 'var(--radius)',
        overflow: 'hidden',
        // ONE property for both paths — mixing the `background` shorthand with
        // `backgroundImage` lets a React re-render's shorthand reset wipe the
        // freshly-set image. Gradients are images, so everything lives here.
        backgroundImage: art
          ? `linear-gradient(90deg, rgba(6,8,13,0.92) 0%, rgba(6,8,13,0.82) 42%, rgba(6,8,13,0.30) 72%, rgba(6,8,13,0.55) 100%), linear-gradient(180deg, rgba(6,8,13,0.35) 0%, transparent 30%, rgba(6,8,13,0.5) 100%), url(${art})`
          : [
            // night skyline through the window
            'radial-gradient(ellipse 60% 38% at 72% 18%, rgba(120,140,190,0.22), transparent 70%)',
            // warm boardroom lamp glow
            'radial-gradient(ellipse 45% 32% at 28% 30%, rgba(214,160,86,0.13), transparent 70%)',
            // the long table sheen
            'linear-gradient(178deg, transparent 55%, rgba(90,62,40,0.35) 68%, rgba(24,16,12,0.9) 100%)',
            // room base
            'linear-gradient(180deg, #10131c 0%, #151a26 45%, #171310 100%)',
          ].join(', '),
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundColor: '#10131c',
        boxShadow: 'inset 0 0 120px rgba(0,0,0,0.55)',
      }}
    >
      {/* window mullions, purely decorative (CSS room only) */}
      {!art && <div style={{ position: 'absolute', top: 0, left: '55%', right: '6%', height: '38%', display: 'flex', gap: 2, opacity: 0.25, pointerEvents: 'none' }}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} style={{ flex: 1, borderLeft: '2px solid #0a0d14', borderBottom: '2px solid #0a0d14' }} />
        ))}
      </div>}
      <div style={{ position: 'relative', zIndex: 1, padding: 'var(--sp-5)' }}>{children}</div>
    </div>
  )
}

/* ── the owner, across the table ── */

type Owner = BoardMeetingScene['cast'][number]

function OwnerSays({ owner, mood, children }: { owner: Owner | undefined; mood?: string; children: React.ReactNode }): JSX.Element {
  return (
    <div className="bd-owner">
      <PlayerFace faceId={owner?.faceId} name={owner?.name ?? 'The owner'} size={72} />
      <div>
        <div className="bd-owner-head"><b>{owner?.name}</b> <span>{owner?.title}</span></div>
        <div className="bd-owner-text">{children}</div>
        {mood && <div className="bd-mood">{mood}</div>}
      </div>
    </div>
  )
}

/** What he has written down: the date, your words, and whether it happened. */
function Book({ rows, empty }: { rows: BoardRoomView['book']; empty: string }): JSX.Element {
  return (
    <div className="bd-book">
      <h4>His book</h4>
      {rows.length === 0 ? <p>{empty}</p> : (
        <ul>
          {rows.map((r, i) => (
            <li key={i} className={r.kept === undefined ? '' : r.kept ? 'is-kept' : 'is-missed'}>
              <span>{r.date}</span> You said {r.said}. <b>{r.kept === undefined ? 'Still open' : r.kept ? 'Kept' : 'Missed'}</b>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** The season on the table: the record, the goals, the spring, the men who carried it. */
function SeasonLines({ rows }: { rows: NonNullable<NonNullable<BoardMeetingScene['spring']>['season']> }): JSX.Element | null {
  if (rows.length === 0) return null
  return (
    <dl className="bd-season">
      {rows.map((r) => (
        <div key={r.label}>
          <dt>{r.label}</dt>
          <dd>{r.player && <><PlayerFace faceId={r.player.faceId} name={r.player.name} size={26} /><PlayerLink playerId={r.player.playerId} name={r.player.name} /> </>}<span>{r.value}</span></dd>
        </div>
      ))}
    </dl>
  )
}

/* ── main scene ── */

/** The AGM's safe answers, mirroring the engine's auto-resolve defaults. */
const SAFE: Record<string, string> = {
  objective: 'accept', direction: 'balance',
  'wc-payroll': 'shed', 'wc-rebuild': 'ride', 'wc-fans': 'wins', 'wc-invest': 'development',
}
const CASE_MAX = 2

/** Where he was, kept outside the component: a trip to a player's profile comes back to it. */
interface Moment { key: string; step: number; cards: string[]; shown: boolean; choices: Record<string, string>; stake: Record<string, string>; pressed: Record<string, string> }
const fresh = (key: string): Moment => ({ key, step: 0, cards: [], shown: false, choices: {}, stake: {}, pressed: {} })
let moment = fresh('')

export function BoardMeetingScreen({ variant = 'preseason' }: { variant?: 'preseason' | 'review' } = {}): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const isReview = variant === 'review'
  const { data: scene, loading } = useScreenData<BoardMeetingScene | null>(
    () => (isReview ? client.getSeasonReview() : client.getBoardMeeting()),
    (r) => (r.type === 'boardMeeting' ? r.scene : null)
  )
  const [closing, setClosing] = useState<{ lines: MeetingLine[]; summary: string; cast: Owner[] } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [art, setArt] = useState<string | null>(null)
  const [, redraw] = useState(0)
  const change = (part: Partial<Moment>): void => { Object.assign(moment, part); redraw((n) => n + 1) }

  useEffect(() => {
    let alive = true
    void getScene(isReview ? 'boardroom-day' : 'boardroom').then((url) => { if (alive) setArt(url) })
    return () => { alive = false }
  }, [isReview])

  // Never strand the GM in a dark boardroom: if there's no meeting to hold
  // (it lapsed, or the sim moved on), fall back to the dashboard rather than
  // showing an empty scene as if it were the default view.
  useEffect(() => {
    if (!loading && !scene && !closing) nav.navigate('dashboard')
  }, [loading, scene, closing, nav])

  const submit = async (finalChoices: Record<string, string>): Promise<void> => {
    if (submitting) return
    setSubmitting(true)
    const cast = scene?.cast ?? []
    const res = isReview
      ? await client.submitSeasonReview(finalChoices['answer'] ?? '')
      : await client.submitBoardMeeting(finalChoices)
    setSubmitting(false)
    if (res.type === 'boardMeetingResult' && res.ok) {
      moment = fresh('')
      setClosing({ lines: res.lines, summary: res.summary, cast })
      bumpRefresh()
    } else {
      toast('The meeting could not be held.', 'error')
      nav.navigate('dashboard')
    }
  }

  if (loading && !closing) return <Notice kind="info">Taking the elevator up…</Notice>
  const shell = (body: React.ReactNode, title: string, sub: string, button?: React.ReactNode): JSX.Element => (
    <section className={`sm bd${isReview ? ' bd-review' : ''}`} style={art ? { backgroundImage: `linear-gradient(180deg, rgba(8,11,18,0.72), rgba(8,11,18,0.92)), url(${art})` } : undefined}>
      <header className="sm-top">
        <div className="sm-title"><b>{title}</b><span>{sub}</span></div>
        <div className="sm-open" />
        {button}
      </header>
      {body}
    </section>
  )

  if (closing) {
    const owner = closing.cast.find((c) => c.id === 'owner')
    return shell(
      <div className="sm-back">
        <div className="sm-panel bd-close">
          <OwnerSays owner={owner}>{closing.lines.length > 0 ? closing.lines[closing.lines.length - 1]!.text : 'That will be all.'}</OwnerSays>
          <h4>On the record</h4>
          <p>{closing.summary}</p>
          <button className="btn btn-primary" autoFocus onClick={() => nav.navigate('dashboard')}>Back to your office</button>
        </div>
      </div>, isReview ? 'Season review' : 'The owner\'s office', 'The meeting is over')
  }
  if (!scene) {
    return (
      <section className="stack">
        <Notice kind="info">No board meeting is scheduled. The boardroom is dark.</Notice>
      </section>
    )
  }
  const owner = scene.cast.find((c) => c.id === 'owner')
  const key = `${isReview ? 'r' : 's'}${scene.year}:${owner?.name}:${scene.agenda.map((a) => a.id).join('|')}`
  if (moment.key !== key) moment = fresh(key)

  /* ── April ── */
  const spring = scene.spring
  if (isReview && spring) {
    const ask = spring.ask
    const picked = ask.options.find((o) => o.id === moment.choices['answer'])
    const pressed = moment.pressed[ask.id]
    if (ask.takes.length === 0 || moment.step === 0) {
      // First what he has to say: the number, the book, and who had read it right.
      return shell(
        <div className="bd-spring">
          <div className="sm-panel bd-side">
            <OwnerSays owner={owner} mood={spring.mood}>
              {scene.opening.filter((l) => l.speakerId === 'owner' && !l.text.startsWith('September, this room')).map((l, i) => <p key={i}><Linkify text={l.text} /></p>)}
            </OwnerSays>
            {spring.settled.map((l) => (
              <PersonTake key={l.speakerId} person={{ name: l.name, title: l.title, ...(l.faceId ? { faceId: l.faceId } : {}) }} text={l.text} />
            ))}
            <Book rows={spring.book} empty="You made him no promises in the fall. The standings were the only measure." />
            <div className="bd-go">
              {ask.takes.length > 0
                ? <button className="btn btn-primary" autoFocus onClick={() => change({ step: 1 })}>Answer him</button>
                : <StakeChoice label={ask.title} options={ask.options} selected={moment.stake['answer'] ?? null} onSelect={(id) => change({ stake: { answer: id } })} onConfirm={(id) => void submit({ answer: id })} busy={submitting} />}
            </div>
          </div>
          <div className="sm-panel bd-spring-book">
            <h3>{spring.title}</h3>
            <RankRuler ranks={spring.ranks} ends={['First', 'Last']} label="The season" />
            <SeasonLines rows={spring.season ?? []} />
          </div>
        </div>, 'Season review', spring.date)
    }
    return shell(
      <MeetingQuestion
        key={`answer${picked ? ':done' : ''}`}
        title={ask.title} why={spring.title} men={[]}
        graphic={<><RankRuler ranks={spring.ranks} ends={['First', 'Last']} label="The season" /><SeasonLines rows={spring.season ?? []} /><Book rows={spring.book} empty="You made him no promises in the fall." /></>}
        lead={<OwnerSays owner={owner} mood={spring.mood}>{picked ? ask.says[picked.id] : scene.agenda[0]?.intro[0]?.text}</OwnerSays>}
        sides={ask.sides} takes={ask.takes} options={ask.options} people={spring.people}
        start={moment.stake['answer']} onSelect={(id) => { moment.stake['answer'] = id }}
        done={picked ? { title: picked.label, text: `${picked.result}.` } : undefined}
        pressed={pressed ? { speakerId: pressed, text: ask.more[pressed] ?? '' } : undefined}
        reactions={picked ? ask.after[picked.id] : undefined}
        busy={submitting} nextLabel="Shake his hand"
        onAnswer={(id) => change({ choices: { answer: id } })}
        onPress={(who) => change({ pressed: { [ask.id]: who } })}
        onNext={() => void submit(moment.choices)}
      />, 'Season review', spring.date)
  }

  /* ── September ── */
  const room = scene.room
  if (!room) return <Notice kind="info">The boardroom is dark.</Notice>
  // Money for a higher number pays for both projects: that question is settled.
  const asks = room.asks.filter((a) => !(a.id === 'wc-invest' && moment.choices['objective'] === 'promiseMoney'))
  const step = Math.min(moment.step, asks.length)
  const ask = step > 0 ? asks[step - 1] : undefined
  const played = room.cards.filter((c) => moment.cards.includes(c.id))
  const landed = played.filter((c) => c.lands)
  const agm = (
    <button className="btn btn-sm" data-hint="sendAgm" disabled={submitting}
      title="Skip the meeting: your assistant GM attends and plays every question safe"
      onClick={() => void submit(Object.fromEntries(scene.agenda.map((a) => [a.id, SAFE[a.id] ?? a.options[a.options.length - 1]!.id])))}>
      Send the assistant GM
    </button>
  )

  if (!ask) {
    const heard = played.length === 0 ? 'silent' : landed.length === 0 ? 'none' : landed.length === played.length ? 'all' : 'some'
    return shell(
      <div className="bd-case">
        <div className="sm-panel bd-side">
          <OwnerSays owner={owner} mood={room.mood}>
            {moment.shown ? room.heard[heard] : <>{room.greeting}{room.recall ? <> {room.recall}</> : null}</>}
          </OwnerSays>
          <Book rows={room.book} empty="Nothing in it yet. Whatever you promise him today goes in, with the date." />
        </div>
        <div className="sm-panel bd-evidence">
          <h3>What do you put in front of him?</h3>
          <p>Up to two. He listens to some things and not to others. What does not work costs you nothing.</p>
          <div className="bd-cards" role="group" aria-label="Your case">
            {room.cards.map((c) => {
              const on = moment.cards.includes(c.id)
              const off = moment.shown ? !on : !on && moment.cards.length >= CASE_MAX
              return (
                <div key={c.id} className={`bd-card${on ? ' is-on' : ''}${off ? ' is-off' : ''}${moment.shown && on ? (c.lands ? ' is-landed' : ' is-flat') : ''}`}>
                  <button type="button" aria-pressed={on} disabled={moment.shown || off} onClick={() => change({ cards: on ? moment.cards.filter((x) => x !== c.id) : [...moment.cards, c.id] })}>
                    <b>{c.label}</b>
                    <span>{c.fact}</span>
                    {c.before && <em>{c.before}</em>}
                  </button>
                  {c.players && <div className="bd-card-links">{c.players.map((p) => <PlayerLink key={p.playerId} playerId={p.playerId} name={p.name} />)}</div>}
                  {moment.shown && on && <div className="bd-reply"><b>{c.lands ? 'He listened.' : 'It did nothing for him.'}</b> “{c.reply}”</div>}
                </div>
              )
            })}
          </div>
          <div className="bd-go">
            {moment.shown
              ? <button className="btn btn-primary" autoFocus onClick={() => change({ step: 1 })}>Now, his number</button>
              : <button className="btn btn-primary" onClick={() => change({ shown: true })}>{played.length > 0 ? 'Make your case' : 'Say nothing and let him start'}</button>}
          </div>
        </div>
      </div>, 'The owner\'s office', room.date, moment.shown ? undefined : agm)
  }

  const picked = ask.options.find((o) => o.id === moment.choices[ask.id])
  const pressed = moment.pressed[ask.id]
  const agreed = landed.filter((c) => c.time).length >= room.need
  const asked = picked?.id === 'askPatience'
  const words = picked ? ask.says[asked ? (agreed ? 'granted' : 'refused') : picked.id] : ask.why
  const last = step >= asks.length
  return shell(
    <MeetingQuestion
      key={`${ask.id}${picked ? ':done' : ''}`}
      title={ask.title} why={ask.id === 'objective' ? 'Whatever you tell him goes in his book.' : ask.why} men={ask.men}
      {...(ask.ranks ? { graphic: <RankRuler ranks={ask.ranks} ends={['First', 'Last']} label="Where the club could finish" /> } : {})}
      {...(ask.id === 'objective' || picked ? { lead: <OwnerSays owner={owner} mood={room.mood}>{words}</OwnerSays> } : { lead: <OwnerSays owner={owner}>{ask.ownerAsks}</OwnerSays> })}
      sides={ask.sides} takes={ask.takes} options={ask.options} people={room.people}
      start={moment.stake[ask.id]} onSelect={(id) => { moment.stake[ask.id] = id }}
      done={picked ? { title: asked ? (agreed ? 'He gives you time' : 'He says no') : picked.label, refused: asked && !agreed, text: asked && !agreed ? 'The number stands, and he did not like being asked.' : asked ? 'He comes down four places. Two kids play forty games.' : `${picked.result}.` } : undefined}
      pressed={pressed ? { speakerId: pressed, text: ask.more[pressed] ?? '' } : undefined}
      reactions={picked ? ask.after[picked.id] : undefined}
      busy={submitting} nextLabel={last ? 'Shake his hand' : 'Next'}
      onAnswer={(id) => change({ choices: { ...moment.choices, [ask.id]: id } })}
      onPress={(who) => change({ pressed: { ...moment.pressed, [ask.id]: who } })}
      onNext={() => {
        if (!last) { change({ step: step + 1 }); return }
        void submit({ ...moment.choices, ...(moment.cards.length ? { evidence: moment.cards.join(',') } : {}) })
      }}
    />, 'The owner\'s office', `${room.date}, question ${step} of ${asks.length}`)
}
