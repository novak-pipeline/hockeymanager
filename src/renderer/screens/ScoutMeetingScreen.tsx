/**
 * The scouts' meeting: Read, Bet, Payoff, Learn, on the same page as the staff
 * meeting (components/meeting). It opens on what became of earlier arguments,
 * then takes one question at a time: two scouts far apart on a kid, two kids
 * only one of them has seen, or who gets a week of pro viewings.
 *
 * Nothing happens until he leaves the room, so an answer can be taken back.
 * Where he was lives outside the component: a trip to a profile comes back to
 * the same moment.
 */
import { useEffect, useState } from 'react'
import type { ScoutMeetingView } from '../../worker/protocol'
import { PlayerFace } from '../components/PlayerFace'
import { Notice } from '../components/ui'
import { useNav } from '../components/NavContext'
import { useClient } from '../hooks/useSim'
import { bumpRefresh, toast, useUiStore } from '../components/store'
import { getScene } from '../lib/mods'
import { MeetingBack, MeetingQuestion, PlainItem, RankRuler } from '../components/meeting'

const moment: { key: string; step: number; stake: Record<string, string>; picks: Record<string, string>; pressed: Record<string, string> } = { key: '', step: 0, stake: {}, picks: {}, pressed: {} }

export function ScoutMeetingScreen(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const [view, setView] = useState<ScoutMeetingView | null>(null)
  const [loading, setLoading] = useState(true)
  const version = useUiStore((s) => s.version)
  const [busy, setBusy] = useState(false)
  const [art, setArt] = useState<string | null>(null)
  const [, redraw] = useState(0)
  const change = (f: () => void): void => { f(); redraw((n) => n + 1) }

  useEffect(() => {
    let alive = true
    void getScene('staff-meeting').then((url) => { if (alive) setArt(url) })
    void client.getScoutMeeting().then((r) => {
      if (!alive) return
      setLoading(false)
      // Pressing Continue with the meeting open hands it to the staff: the questions leave the screen too.
      if (r.type !== 'scoutMeeting' || !r.scoutMeeting) { setView(null); return }
      const m = r.scoutMeeting
      const key = `${m.year}:${m.day}:${m.proposals.map((p) => p.id).join('|')}`
      if (moment.key !== key) Object.assign(moment, { key, step: 0, stake: {}, picks: {}, pressed: {} })
      setView(m)
    })
    return () => { alive = false }
  }, [client, version])

  async function finish(kind: 'submit' | 'delegate'): Promise<void> {
    if (busy) return
    setBusy(true)
    const r = kind === 'submit' ? await client.submitScoutMeeting(moment.picks) : await client.delegateScoutMeeting()
    setBusy(false)
    if (r.type === 'scoutMeetingResult') {
      toast(r.applied.join(' ') || r.summary, 'info')
      moment.key = ''
      bumpRefresh()
      nav.navigate('dashboard')
    } else if (r.type === 'error') toast(r.message ?? 'Could not close the meeting.', 'error')
  }

  if (loading) return <Notice kind="info">Gathering the scouts…</Notice>
  if (!view) {
    return (
      <section className="stack">
        <Notice kind="info">No scouting meeting right now. They call you in when they can't agree on somebody.</Notice>
        <button className="btn btn-ghost" onClick={() => nav.navigate('dashboard')}>Back to the office</button>
      </section>
    )
  }

  const items = view.proposals
  const payoffs = view.payoffs ?? []
  const lead = payoffs.length > 0 ? 1 : 0
  const at = Math.max(0, Math.min(moment.step, lead + items.length - 1))
  const item = at >= lead ? items[at - lead] : undefined
  const ask = item && view.asks?.find((a) => a.id === item.id)
  const last = at - lead >= items.length - 1
  const onward = (): void => { if (last) void finish('submit'); else change(() => { moment.step = at + 1 }) }
  const picked = ask?.options.find((o) => o.id === moment.picks[ask.id])
  const pressed = ask && moment.pressed[ask.id]

  return (
    <section className="sm" style={art ? { backgroundImage: `linear-gradient(180deg, rgba(8,11,18,0.8), rgba(8,11,18,0.93)), url(${art})` } : undefined}>
      <header className="sm-top">
        <div className="sm-title">
          <b>Scouting meeting</b>
          {items.length > 1 && <span>{item ? `Question ${at - lead + 1} of ${items.length}` : `${items.length} questions today`}</span>}
        </div>
        <div className="sm-open"><PlayerFace faceId={view.host.faceId} name={view.host.name} size={26} /><span>{view.opening}</span></div>
        <button className="btn btn-sm" disabled={busy} title={`${view.host.name} settles what is left the way he thinks best`} onClick={() => void finish('delegate')}>Leave it to them</button>
      </header>
      {!item ? (
        <MeetingBack payoffs={payoffs} onNext={() => (items.length ? change(() => { moment.step = lead }) : void finish('submit'))} />
      ) : ask ? (
        <MeetingQuestion
          key={`${ask.id}${picked ? ':done' : ''}`}
          title={ask.title}
          why={ask.why}
          men={ask.men}
          {...(ask.ranks ? { graphic: <RankRuler ranks={ask.ranks} /> } : {})}
          sides={ask.sides}
          takes={ask.takes}
          options={ask.options}
          people={view.people ?? []}
          start={moment.stake[ask.id]}
          onSelect={(id) => { moment.stake[ask.id] = id }}
          done={picked ? { title: picked.label, text: `${picked.result}.` } : undefined}
          pressed={pressed ? { speakerId: pressed, text: ask.more[pressed] ?? '' } : undefined}
          reactions={picked ? ask.after[picked.id] : undefined}
          busy={busy}
          nextLabel={last ? 'That\'s the meeting' : 'Next question'}
          onAnswer={(id) => change(() => { moment.picks[ask.id] = id })}
          onPress={(who) => change(() => { moment.pressed[ask.id] = who })}
          onNext={onward}
          onUndo={() => change(() => { delete moment.picks[ask.id] })}
        />
      ) : (
        <PlainItem key={item.id} p={item} busy={busy} start={moment.stake[item.id] ?? moment.picks[item.id]} onSelect={(id) => { moment.stake[item.id] = id }} onPick={(id) => { moment.picks[item.id] = id; onward() }} />
      )}
    </section>
  )
}
