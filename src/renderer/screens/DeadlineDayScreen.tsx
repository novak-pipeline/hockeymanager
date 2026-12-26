/**
 * Deadline Day — a TV broadcast the GM sits inside, staged while the sim is held
 * on deadline day.
 *
 *   • The clock runs 8:00 AM to the 3:00 PM buzzer and moves only when he moves it.
 *   • THE STUDIO: two insiders reporting what the sim holds (open talks as they
 *     read them, how those ended, needs, the block, cap trouble), and deals
 *     breaking in at the size they matter to him. A quiet half-hour is quiet.
 *   • HIS ROOM: about two real questions a day, each with what he puts up and
 *     staff who disagree; then what came of each call. After the buzzer, what the
 *     day did.
 *   • THE STRIP: who is buying, who is selling, what he still needs, his cap room
 *     and retained slots, and what he has open.
 *   • AROUND THE LEAGUE, HIS PHONE, THE MARKET, HIS NAMES, THE WIRE: the working desk underneath.
 *
 * Nothing on this page runs on a timer. What he had open (tab, stake, deals
 * already seen) lives outside the component, so a trip to a player's profile
 * comes back to the same moment.
 */
import { useEffect, useReducer, useState } from 'react'
import type {
  DeadlineBetView, DeadlineBreakingView, DeadlineBroadcastView, DeadlineClockView, DeadlineDayView, DeadlineDealSideView, DeadlineFeedItemView, DeadlineGlanceView,
  DeadlineQuestionView, DeadlineReportView, DeadlineRoomView, DeadlineShopRowView, DeadlineWarningView, ShoppedPlayerView, TradeOfferView,
} from '../../engine/career/views'
import type { RoomChoice } from '../../engine/career/deadlineRoom'
import { PlayerFace } from '../components/PlayerFace'
import { TeamCrest } from '../components/Crest'
import { useTeamColors } from '../components/ThemeScope'
import { useUserTeamId } from '../components/UserTeamContext'
import { PlayerLink, useNav } from '../components/NavContext'
import { useShellActions } from '../components/ActionsContext'
import { Notice } from '../components/ui'
import { fmtMoney } from '../components/format'
import { useClient, useScreenData } from '../hooks/useSim'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { toast } from '../components/store'
import { getScene } from '../lib/mods'
import { PayoffCard, PersonTake, Reveal, StakeChoice, useStill } from '../components/meeting'
import './deadlineDay.css'

const SHOPPED_COLS = sortColumns<ShoppedPlayerView>()([
  { key: 'name', label: 'Player', value: (p) => p.name },
  { key: 'club', label: 'Club', value: (p) => p.teamName },
  { key: 'term', label: 'Term', value: (p) => p.yearsRemaining, title: 'Years left. Rentals first when ascending' },
  { key: 'why', label: 'Why', value: (p) => p.reasonLabel ?? '', title: 'Why his club is shopping him' },
  { key: 'asking', label: 'Asking', value: (p) => p.asking, title: 'What his GM would take from you' },
  { key: 'value', label: 'Worth', value: (p) => p.value, align: 'right', title: 'His trade value as your staff read it' },
])


type Tab = 'league' | 'phone' | 'market' | 'names' | 'wire'

/** Where the GM was: kept for the day, across trips to a profile and back. */
const moment: { day: string; tab: Tab | null; stake: Record<string, string>; seen: Set<number> } = { day: '', tab: null, stake: {}, seen: new Set() }

/* ────────────────────────── a deal ────────────────────────── */

function DealSide(props: { side: DeadlineDealSideView; right?: boolean; crest: number }): JSX.Element {
  const { side } = props
  return (
    <div className={`dd-side${props.right ? ' is-right' : ''}`}>
      <TeamCrest teamId={side.teamId} abbr={side.teamAbbr} className="crest" style={{ width: props.crest, height: props.crest, flexShrink: 0 }} />
      <div style={{ minWidth: 0 }}>
        <h4>{side.teamName} send</h4>
        <ul>
          {side.gave.map((p) => <li key={p.playerId}><PlayerLink playerId={p.playerId} name={p.name} /></li>)}
          {side.picks.map((k, i) => <li key={i} className="is-pick">{k}</li>)}
          {side.gave.length + side.picks.length === 0 && <li className="is-pick">Future considerations</li>}
        </ul>
      </div>
    </div>
  )
}

function Deal(props: { deal: DeadlineBreakingView; crest: number }): JSX.Element {
  return (
    <div className="dd-deal">
      <DealSide side={props.deal.a} crest={props.crest} />
      <span className="dd-swap" aria-hidden>⇄</span>
      <DealSide side={props.deal.b} crest={props.crest} right />
    </div>
  )
}

/** Why it happened, and what it changes for him. */
function Story(props: { deal: DeadlineBreakingView }): JSX.Element | null {
  const s = props.deal.story
  if (!s || (!s.buy && !s.sell && !s.you)) return null
  return (
    <div className="dd-story">
      {s.buy && <div>{s.buy}</div>}
      {s.sell && <div className="is-sell">{s.sell}</div>}
      {s.you && <div className="is-you">{s.you}</div>}
    </div>
  )
}

/** The takeover: a deal he made. Everybody else's break in the studio. */
function Breaking(props: { deal: DeadlineBreakingView; more: number; onClose: () => void }): JSX.Element {
  const { deal } = props
  return (
    <div className="dd-breaking" role="dialog" aria-label="Your deal is done" onKeyDown={(e) => { if (e.key === 'Escape') props.onClose() }}>
      <Reveal from="left" className="dd-break-in">
        <div className="dd-break-card is-yours">
          <div className="dd-break-bar"><span>Your deal is done</span><span>{deal.label}</span></div>
          <div className="dd-break-body"><Deal deal={deal} crest={58} /></div>
          <div className="dd-break-foot">
            <p>{deal.note}</p>
            <button className="btn btn-primary" autoFocus onClick={props.onClose}>{props.more > 0 ? `Next (${props.more} more)` : 'Back to the desk'}</button>
          </div>
        </div>
      </Reveal>
    </div>
  )
}

/* ────────────────────────── the studio ────────────────────────── */

function Studio(props: { cast: DeadlineBroadcastView; clock: DeadlineClockView }): JSX.Element {
  const { cast, clock } = props
  const [art, setArt] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    void getScene('press-room').then((url) => { if (alive) setArt(url) })
    return () => { alive = false }
  }, [])
  const who = (id: string): DeadlineBroadcastView['insiders'][number] | undefined => cast.insiders.find((i) => i.id === id)
  const now = cast.reports.filter((r) => r.minute === clock.minute)
  // The deal that matters most to him leads; one that touches nothing of his
  // still gets the desk when nobody has a report.
  const landed = cast.deals.filter((d) => d.minute === clock.minute && !d.yours).sort((a, b) => b.size - a.size)
  const top: DeadlineReportView | undefined = now[0]
  const lead = landed.find((d) => d.size >= 2) ?? (top ? undefined : landed[0])
  const also = landed.filter((d) => d !== lead)
  const earlier = cast.reports.filter((r) => r !== top || !!lead).slice(0, Math.max(0, 2 - also.length))
  const quiet = !lead && !top
  return (
    <div className={`dd-studio${quiet ? ' is-quiet' : ''}`} style={art ? { backgroundImage: `url(${art})` } : undefined}>
      <div className="dd-desk"><b>Deadline Day</b><span>{clock.closed ? 'Signing off' : quiet ? 'Quiet' : clock.label}</span></div>
      {lead ? (
        <Reveal key={`d${lead.id}`} from="left" className={`dd-onair${lead.size === 3 ? ' is-big' : ''}`}>
          {(lead.note ?? lead.why) && <span className="dd-why">{lead.note ?? lead.why}</span>}
          <Deal deal={lead} crest={44} />
          <Story deal={lead} />
        </Reveal>
      ) : top ? (
        <Reveal key={`${top.minute}${top.text}`} from="left" className="dd-onair">
          <p className="dd-said">{top.text}</p>
          <span className="dd-strap">
            <PlayerFace name={who(top.insiderId)?.name ?? ''} size={26} />
            <b>{who(top.insiderId)?.name}</b><span>{who(top.insiderId)?.outlet}{recordOf(who(top.insiderId))}</span>
          </span>
          {top.players.length > 0 && <span className="dd-links">{top.players.map((p) => <PlayerLink key={p.playerId} playerId={p.playerId} name={`${p.name}'s profile`} />)}</span>}
        </Reveal>
      ) : (
        <div className="dd-hush">
          <b>{clock.closed ? 'The window is shut.' : cast.lastDealLabel ? `No deals since ${cast.lastDealLabel}.` : 'No deals yet today.'}</b>
          {clock.closed ? `${clock.dealsLeague + clock.dealsYou} deals done today.` : 'Nothing new from the desk this half-hour.'}
        </div>
      )}
      {also.length + earlier.length > 0 && (
        <div className="dd-rundown">
          {also.slice(0, earlier.length > 0 ? 1 : 2).map((d) => <div key={d.id}><time>{d.label}</time>{dealWords(d)}{also.length > 1 && earlier.length === 0 && d === also[1] && also.length > 2 ? ` And ${also.length - 2} more.` : ''}</div>)}
          {earlier.map((r, i) => <div key={i} title={r.text}><time>{r.label}</time>{who(r.insiderId)?.name.split(' ').slice(-1)[0]}: {r.text}</div>)}
        </div>
      )}
    </div>
  )
}

const say = (s: DeadlineDealSideView): string => [...s.gave.map((p) => p.name), ...s.picks.map((k) => `a ${k}`)].join(', ') || 'future considerations'
const dealWords = (d: DeadlineBreakingView): string => `${d.a.teamAbbr} send ${say(d.a)} to ${d.b.teamAbbr} for ${say(d.b)}.`

function recordOf(i: { right: number; wrong: number } | undefined): string {
  return i && i.right + i.wrong > 0 ? `, right on ${i.right} of ${i.right + i.wrong} calls this season` : ''
}

/* ────────────────────────── his room ────────────────────────── */

const SIDES: Record<string, [string, string]> = { buy: ['Pay', "Don't pay"], closing: ['Pay', 'Let him go'], sell: ['Shop him', 'Keep him'], offer: ['Take it', 'Keep him'] }
const first = (n: string): string => n.split(' ')[0] ?? n

function Question(props: {
  q: DeadlineQuestionView; room: DeadlineRoomView; busy: boolean; onAnswer: (c: RoomChoice) => void
  /** To the trade desk with a package laid out (or none): nothing is sent from here. */
  onOpen: (give?: { playerIds: string[]; pickIds: string[] }) => void
}): JSX.Element {
  const { q, room } = props
  const [picked, setPicked] = useState<string | null>(moment.stake[q.id] ?? null)
  const packages = q.packages ?? []
  const sides = SIDES[q.kind]!
  const mine = useTeamColors(useUserTeamId() ?? '')?.primary
  const his = useTeamColors(q.kind === 'buy' || q.kind === 'closing' ? q.teamId : useUserTeamId() ?? '')?.primary
  // What he has earned: his record on past deadlines, once there is one.
  const record = (t: DeadlineQuestionView['takes'][number]): string | undefined => {
    const p = room.people.find((x) => x.name === t.name)
    return p && p.right + p.wrong > 0 ? `right on ${p.right} of ${p.right + p.wrong} deadline calls` : undefined
  }
  return (
    <div className="dd-panel dd-room is-full">
      <div className="dd-room-head">
        <PlayerFace faceId={q.player.faceId} name={q.player.name} size={46} teamColor={his} />
        <div style={{ minWidth: 0 }}>
          <div className="dd-by">Your room needs an answer by {q.byLabel}</div>
          <h3>{q.headline}</h3>
          {q.why && <div className="dd-whyhim">{q.why}</div>}
          <div className="dd-facts"><PlayerLink playerId={q.player.playerId} name={q.player.name} />: {q.facts.join('. ')}.</div>
        </div>
      </div>
      <div className="dd-takes">
        {q.takes.map((t, i) => (
          <Reveal key={t.speakerId} order={i + 1} from="right">
            <PersonTake person={{ ...t, ...(mine !== undefined ? { teamColor: mine } : {}) }} text={t.text} stance={t.stance} stanceLabel={sides[t.stance === 'for' ? 0 : 1]} {...(record(t) ? { record: record(t)! } : {})} {...(t.biasNote ? { note: `He ${t.biasNote}.` } : {})} />
          </Reveal>
        ))}
      </div>
      <StakeChoice
        label={q.headline}
        options={q.options.flatMap((o) => {
          const behind = o.side === 'none' ? [] : q.takes.filter((t) => t.stance === o.side).map((t) => first(t.name))
          const row = { id: o.id as string, label: o.label, stake: o.stake, result: o.result, ...(behind.length ? { backers: behind } : {}) }
          // Each package his club would listen to is a suggestion of its own.
          if (o.id !== 'pay') return [row]
          if (packages.length === 0) return [{ ...row, stake: 'Whatever you put together' }]
          return packages.map((p, i) => ({ ...row, ...(p.against ? { backers: q.takes.filter((t) => t.stance === o.side && !p.against!.includes(t.speakerId)).map((t) => first(t.name)) } : {}), id: `pay:${i}`, label: packages.length > 1 ? `${o.label}: package ${i + 1}` : o.label, stake: p.label }))
        })}
        {...(picked?.startsWith('pay') ? { confirmLabel: 'Open on the trade desk' } : {})}
        selected={picked}
        onSelect={(id) => { moment.stake[q.id] = id; setPicked(id) }}
        onConfirm={(id) => (id.startsWith('pay') ? props.onOpen(packages[Number(id.split(':')[1] ?? 0)]?.give) : props.onAnswer(id as RoomChoice))}
        busy={props.busy}
      />
      {q.kind === 'offer' && <button className="btn btn-sm" style={{ justifySelf: 'start' }} disabled={props.busy} onClick={() => props.onOpen()}>Open their offer on the trade desk</button>}
      {/* A tall screen has room for what was already decided today, or a year ago. */}
      <div className="dd-earlier">
        {room.past.map((p) => <PastCall key={p.id} q={p} />)}
        {room.past.length === 0 && <LastYear bets={room.before} />}
      </div>
    </div>
  )
}

function PastCall(props: { q: DeadlineQuestionView }): JSX.Element {
  const { q } = props
  const opt = q.options.find((o) => o.id === q.chosen)
  return (
    <PayoffCard
      title={<>{opt?.label}: <PlayerLink playerId={q.player.playerId} name={q.player.name} /></>}
      when={q.result ? `Decided ${q.label}` : q.label}
      said={q.result ? [{ name: q.result.name, text: q.result.text }] : (q.reactions ?? []).map((r) => ({ name: r.name, text: r.text }))}
    >
      {q.note && <div>It did not go through. {q.note}</div>}
    </PayoffCard>
  )
}

const VERDICT = { right: 'You had it right', wrong: 'It went the other way', mixed: 'Too close to call' }

function LastYear(props: { bets: DeadlineBetView[] }): JSX.Element | null {
  if (props.bets.length === 0) return null
  return (
    <>
      {props.bets.slice(0, 2).map((b) => (
        <PayoffCard key={b.id} title={<>Last deadline: <PlayerLink playerId={b.player.playerId} name={b.player.name} /></>} when={VERDICT[b.verdict]} verdict={b.verdict}>{b.text}</PayoffCard>
      ))}
    </>
  )
}

function Idle(props: { room: DeadlineRoomView; dd: DeadlineDayView; clock: DeadlineClockView }): JSX.Element {
  const { room, clock, dd } = props
  const mine = (dd.broadcast?.deals ?? []).filter((d) => d.yours)
  const calls = room.past.length
  return (
    <div className="dd-panel dd-room">
      {clock.closed ? (
        <div className="dd-idle">
          <b>What the day did</b>
          {room.delegatedLabel
            ? `You left the desk to ${dd.agmName} at ${room.delegatedLabel}. He answered the phone and made no trades in your name. `
            : ''}
          {mine.length === 0 ? (room.delegatedLabel ? '' : 'You made no trades.') : `You made ${mine.length === 1 ? 'one trade' : `${mine.length} trades`}.`}
          {calls > 0 ? ' The calls below come back once there are games to judge them on.' : ''}
          {(dd.wrap ?? []).length > 0 && (
            <dl className="dd-wrap">
              {dd.wrap!.map((r) => (
                <div key={r.label} className={`is-${r.tone}`}>
                  <dt>{r.label}</dt>
                  <dd>{r.text}{r.players.length > 0 && <> <Names2 players={r.players} /></>}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      ) : (
        <div className="dd-idle">
          <b>Nothing needs you right now</b>
          {clock.minute < 14 * 60 + 30 ? 'Skip ahead and the clock stops when something does.' : 'One more half-hour to the buzzer.'}
          {calls === 0 && <div style={{ marginTop: 5 }}>{dd.stance}</div>}
        </div>
      )}
      {room.past.map((q) => <Reveal key={q.id + (q.result ? 'r' : '')}><PastCall q={q} /></Reveal>)}
      {calls === 0 && <LastYear bets={room.before} />}
    </div>
  )
}

function Names2(props: { players: Array<{ playerId: string; name: string }> }): JSX.Element {
  return <>{props.players.map((p, i) => <span key={p.playerId}>{i > 0 ? ', ' : ''}<PlayerLink playerId={p.playerId} name={p.name} /></span>)}</>
}

/** The day around the league, newest first: deals with why they happened, and
 *  what the desk said, marked once it is known whether it was right. */
function League(props: { cast: DeadlineBroadcastView; clock: DeadlineClockView }): JSX.Element {
  const { cast, clock } = props
  const rows = [
    ...cast.deals.map((d) => ({ minute: d.minute, rank: 1, id: `d${d.id}`, d, r: null as DeadlineReportView | null })),
    ...cast.reports.map((r, i) => ({ minute: r.minute, rank: 0, id: `r${i}`, d: null as DeadlineBreakingView | null, r })),
  ].sort((a, b) => b.minute - a.minute || b.rank - a.rank)
  if (rows.length === 0) return <div className="dd-none">Nothing has landed yet. The first trades usually come before ten.</div>
  return (
    <>
      {rows.map(({ id, d, r }) => d ? (
        <div key={id} className={`dd-lg s${d.size}${d.yours ? ' is-yours' : ''}${d.minute === clock.minute ? ' is-new' : ''}`}>
          <time>{d.label.replace(/ [AP]M$/, '')}</time>
          <TeamCrest teamId={d.a.teamId} abbr={d.a.teamAbbr} className="crest" style={{ width: 22, height: 22 }} />
          <div>
            <div className="dd-lg-deal"><b>{d.a.teamAbbr}</b> send <Side side={d.a} /> to <b>{d.b.teamAbbr}</b> for <Side side={d.b} /></div>
            {(d.story?.buy || d.story?.sell) && <div className="dd-lg-why">{[d.story.buy, d.story.sell].filter(Boolean).join(' ')}</div>}
            {(d.note || d.story?.you || (d.size > 1 && !d.yours && d.why)) && <div className="dd-lg-you">{[d.note, !d.note && d.size > 1 && !d.yours ? d.why : '', d.story?.you].filter(Boolean).join(' ')}</div>}
          </div>
        </div>
      ) : (
        <div key={id} className="dd-lg is-talk">
          <time>{r!.label.replace(/ [AP]M$/, '')}</time>
          <PlayerFace name={cast.insiders.find((x) => x.id === r!.insiderId)?.name ?? ''} size={22} />
          <div>{r!.text}{r!.right !== undefined && <span className={`dd-mark ${r!.right ? 'is-right' : 'is-wrong'}`}>{r!.right ? 'Called it' : 'Got it wrong'}</span>}</div>
        </div>
      ))}
    </>
  )
}

function Side(props: { side: DeadlineDealSideView }): JSX.Element {
  const { side } = props
  if (side.gave.length + side.picks.length === 0) return <>future considerations</>
  return <><Names2 players={side.gave} />{side.gave.length > 0 && side.picks.length > 0 ? ', ' : ''}{side.picks.map((k) => `a ${k}`).join(', ')}</>
}

/** The day on one line. */
function Glance(props: { g: DeadlineGlanceView; live: boolean; onTab: (t: Tab) => void }): JSX.Element {
  const { g, live } = props
  const open = [
    g.offers > 0 ? `${g.offers} ${g.offers === 1 ? 'offer' : 'offers'}` : '',
    g.watching > 0 ? `on ${g.watching} ${g.watching === 1 ? 'man' : 'men'}` : '',
    g.shopping > 0 ? `${g.shopping} out` : '',
  ].filter(Boolean).join(', ')
  return (
    <div className="dd-glance">
      <div className="dd-g-you">
        <div className="dd-g-need"><span>You need</span>
          {g.needs.length === 0 ? <b>Nothing pressing</b> : g.needs.map((n) => (
            <button key={n.label} onClick={() => props.onTab('market')} title={`${n.why}. ${n.onBlock} on the block would fill it.`}><b>{n.label}</b><em>{n.onBlock}</em></button>
          ))}
        </div>
        <div><span>Cap room</span><b className={g.capSpace < 0 ? 'neg' : ''}>{fmtMoney(g.capSpace)}</b></div>
        <div title="Contracts you are paying part of for another club"><span>Retained slots</span><b>{g.retained} of {g.retainedMax}</b></div>
        {live && <div><span>You have open</span><b>{open || 'Nothing'}</b></div>}
      </div>
      <div className="dd-g-clubs">
        <span className="is-buy">{live ? 'Buying' : 'Still short'}</span>
        <div>{g.buyers.map((c) => <span key={c.teamId} className="dd-chip" title={`${c.teamName} need: ${c.label}${c.added ? `. ${c.added} added today` : ''}`}><TeamCrest teamId={c.teamId} abbr={c.teamAbbr} className="crest" style={{ width: 16, height: 16 }} /><b>{c.teamAbbr}</b> {short(c.label)}{c.added > 0 && <em>+{c.added}</em>}</span>)}</div>
        <span className="is-sell">{live ? 'Selling' : 'Unsold'}</span>
        <div>{g.sellers.length === 0 ? <span className="dd-chip">Nobody has a name out</span> : g.sellers.map((c) => <span key={c.teamId} className="dd-chip" title={`${c.teamName}: ${c.players.map((p) => p.name).join(', ')}`}><TeamCrest teamId={c.teamId} abbr={c.teamAbbr} className="crest" style={{ width: 16, height: 16 }} /><b>{c.teamAbbr}</b> {short(c.label)}</span>)}</div>
      </div>
    </div>
  )
}

/** Chip words: the job, without the spelling out (the full need is on hover). */
const short = (s: string): string => s.replace(/(right|left)-shot /, '').replace('defenceman', 'D').replace('defencemen', 'D').replace(/forwards?/, 'F').replace(/^young /, 'young ')

/** The buzzer: the day's deals, his own and the ones that touch him first. */
function BigDeals(props: { deals: DeadlineBreakingView[] }): JSX.Element {
  const rows = [...props.deals].sort((a, b) => b.size - a.size)
  if (rows.length === 0) return <div className="dd-none">Not one deal all day.</div>
  return (
    <>
      {rows.map((d) => (
        <div key={d.id} className="dd-call">
          <div className="small muted" style={{ marginBottom: 4 }}>{d.label}{d.yours ? '. Your deal.' : d.why ? `. ${d.why}` : ''}</div>
          <Deal deal={d} crest={30} />
          <Story deal={d} />
        </div>
      ))}
    </>
  )
}

/* ────────────────────────── the desk ────────────────────────── */

function OfferCall(props: { offer: TradeOfferView; onAction: () => void }): JSX.Element {
  const { offer } = props
  const client = useClient()
  const nav = useNav()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const him = offer.give.players[0]

  async function act(kind: 'accept' | 'decline'): Promise<void> {
    setBusy(true)
    setErr(null)
    const r = kind === 'accept' ? await client.acceptTrade(offer.offerId) : await client.rejectTrade(offer.offerId)
    setBusy(false)
    if (r.type === 'error') { setErr(r.message); return }
    props.onAction()
  }

  return (
    <div className="dd-call">
      <div className="dd-call-row">
        {him && <PlayerFace faceId={him.faceId} name={him.name} size={34} />}
        <div className="dd-call-words">
          <b>{offer.receive.teamAbbr} want {offer.give.players.length > 0 ? offer.give.players.map((p, i) => <span key={p.playerId}>{i > 0 ? ' and ' : ''}<PlayerLink playerId={p.playerId} name={p.name} /></span>) : 'a deal'}{offer.give.picks.length > 0 ? ` and ${offer.give.picks.map((k) => k.label).join(', ')}` : ''}</b>
          <div>You get {offer.receive.players.length + offer.receive.picks.length === 0 ? 'cap room' : null}
            {offer.receive.players.map((p, i) => <span key={p.playerId}>{i > 0 ? ', ' : ''}<PlayerLink playerId={p.playerId} name={p.name} /></span>)}
            {offer.receive.picks.map((k, i) => <span key={k.id}>{i > 0 || offer.receive.players.length > 0 ? ', ' : ''}{k.label}</span>)}
          </div>
        </div>
        <button className="btn btn-sm btn-primary" disabled={busy || !!offer.blockedReason} title={offer.blockedReason} onClick={() => void act('accept')}>Accept</button>
        <button className="btn btn-sm" disabled={busy} onClick={() => nav.navigate('trades', { counterOffer: offer.offerId })} title="Open the trade builder with this offer laid out. It stays on your phone meanwhile.">Open</button>
        <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => void act('decline')}>Pass</button>
      </div>
      {offer.reason && <div className="dd-reason">{offer.calledAt && <time>{offer.calledAt}</time>}{offer.reason}</div>}
      <div className="muted dd-quote">“{offer.message}”</div>
      {(err ?? offer.blockedReason) && <Notice kind="warn">{err ?? offer.blockedReason}</Notice>}
    </div>
  )
}

function Phone(props: { dd: DeadlineDayView; live: boolean; onAction: () => void }): JSX.Element {
  const { dd } = props
  const ended = dd.phoneEnds ?? []
  return (
    <>
      {dd.incoming.length === 0 && <div className="dd-none">{!props.live ? 'The phone has stopped.' : ended.length > 0 ? 'Nobody on the line right now.' : 'No calls. Put a name out and clubs call back as the clock runs.'}</div>}
      {dd.incoming.map((o) => <OfferCall key={o.offerId} offer={o} onAction={props.onAction} />)}
      {ended.length > 0 && <div className="dd-ended">Calls that ended</div>}
      {ended.map((e, i) => <div key={i} className={`dd-wire${e.fresh ? ' is-mine' : ''}`}><time>{e.label}</time><div>{e.text}</div></div>)}
    </>
  )
}

const term = (p: { rental: boolean; yearsRemaining: number; salary: number }): string =>
  `${p.rental ? 'Expiring' : `${p.yearsRemaining} years`}, ${fmtMoney(p.salary)}`

/** How many faces stand above the list. */
const BIG_NAMES = 6

/** The biggest names on the block, by how good he is as the GM's own scouts see him (the list sorts by trade value, which is another thing). */
export function bigNames(rows: readonly ShoppedPlayerView[]): ShoppedPlayerView[] {
  return [...rows].sort((a, b) => b.overall - a.overall || b.salary - a.salary || (a.playerId < b.playerId ? -1 : 1)).slice(0, BIG_NAMES)
}

function BigName(props: { p: ShoppedPlayerView; live: boolean; onCall: () => void }): JSX.Element {
  const { p } = props
  const colour = useTeamColors(p.teamId)?.primary
  return (
    <div className={`dd-face${p.watching ? ' is-on' : ''}`} title={p.reasonLine}>
      {props.live
        ? <button aria-label={`Call about ${p.name}`} title="Open the trade desk with him asked for" onClick={props.onCall}><PlayerFace faceId={p.faceId} name={p.name} size={52} teamColor={colour} /></button>
        : <PlayerFace faceId={p.faceId} name={p.name} size={52} teamColor={colour} />}
      <b><PlayerLink playerId={p.playerId} name={p.name} /></b>
      <span>{p.position}, {p.teamAbbr}</span>
    </div>
  )
}

function Market(props: { dd: DeadlineDayView; live: boolean; onWatch: (id: string, on: boolean) => void; onCall: (p: ShoppedPlayerView) => void }): JSX.Element {
  const sort = useTableSort(props.dd.shopped, SHOPPED_COLS, { key: null })
  if (props.dd.shopped.length === 0) return <div className="dd-none">Nobody has put a name out.</div>
  return (
    <>
    {props.dd.shopped.length > BIG_NAMES && (
      <div className="dd-faces" role="group" aria-label="The biggest names on the market">
        {bigNames(props.dd.shopped).map((p) => <BigName key={p.playerId} p={p} live={props.live} onCall={() => props.onCall(p)} />)}
      </div>
    )}
    <table className="table dd-market">
      <thead><tr><SortHeaders columns={SHOPPED_COLS} sortKey={sort.sortKey} dir={sort.dir} onSort={sort.sortBy} /><th /></tr></thead>
      <tbody>
        {sort.sorted.map((p) => (
          <tr key={p.playerId}>
            <td><PlayerLink playerId={p.playerId} name={p.name} /><div className="muted small">{p.position}, {p.age}<span className="dd-narrow">, {p.teamAbbr}</span></div></td>
            <td className="muted dd-wide">{p.teamAbbr}</td>
            <td className="small muted dd-term">{term(p)}<div className="dd-narrow" title={p.reasonLine}>{p.reasonLabel ?? ''}</div></td>
            <td className="small muted dd-wide" title={p.reasonLine}>{p.reasonLabel ?? ''}</td>
            <td className="small" style={{ whiteSpace: 'normal', minWidth: 104, ...(p.askPayable === false ? { color: 'var(--muted)' } : {}) }}>{p.asking}</td>
            <td className="num muted small" title={p.badContract}>{p.badContract ? 'Bad contract' : p.value.toFixed(0)}</td>
            <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
              {props.live && (
                <>
                  <button className={p.watching ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-ghost'} onClick={() => props.onWatch(p.playerId, !p.watching)}
                    title={p.watching ? 'You are on him. You hear before he goes.' : 'Stay on him. You hear before he goes.'}>{p.watching ? 'On him' : 'Watch'}</button>{' '}
                  <button className="btn btn-sm" onClick={() => props.onCall(p)} title={p.askGive ? 'Open the trade builder with him asked for and that ask on your side' : 'Open the trade builder with him asked for'}>Call</button>
                </>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
    </>
  )
}

function Names(props: { rows: DeadlineShopRowView[]; live: boolean; onShop: (id: string) => void }): JSX.Element {
  if (props.rows.length === 0) return <div className="dd-none">Nobody on the roster to shop.</div>
  return (
    <table className="table">
      <tbody>
        {props.rows.map((p) => (
          <tr key={p.playerId}>
            <td><PlayerLink playerId={p.playerId} name={p.name} /> <span className="muted small">{p.position}, {p.age}</span></td>
            <td className="small muted">{term(p)}</td>
            <td className="small" style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
              {p.offers > 0 && <span style={{ marginRight: 8 }}>{p.offers === 1 ? 'One offer' : `${p.offers} offers`}</span>}
              {p.noTrade
                ? <span className="muted" title="He holds a no-trade clause. Get it waived before you shop him.">No-trade clause</span>
                : p.shopped ? <span className="muted">Out since {p.shoppedAt}</span>
                  : props.live && <button className="btn btn-sm" onClick={() => props.onShop(p.playerId)}>Shop</button>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Wire(props: { feed: DeadlineFeedItemView[] }): JSX.Element {
  if (props.feed.length === 0) return <div className="dd-none">Nothing on the wire yet.</div>
  return (
    <>
      {props.feed.map((f, i) => (
        <div key={`${f.when}-${i}`} className={`dd-wire${f.kind && f.kind !== 'deal' && f.kind !== 'bell' ? ' is-mine' : ''}`}>
          <time>{f.when}</time><div>{f.text}{f.note && <em>{f.note}</em>}</div>
        </div>
      ))}
    </>
  )
}

/* ────────────────────────── the clock ────────────────────────── */

function TopBar(props: { clock: DeadlineClockView; deals: DeadlineBreakingView[]; agm: string }): JSX.Element {
  const { clock, deals } = props
  const actions = useShellActions()
  const busy = actions.busy
  const [leaving, setLeaving] = useState(false)
  const at = (m: number): string => `${Math.max(0, Math.min(100, ((m - 480) / 420) * 100))}%`
  return (
    <div className="dd-top">
      <span className={`dd-live${clock.closed ? ' is-off' : ''}`}><i />{clock.closed ? 'Off air' : 'Live'}</span>
      <div className="dd-clock" role="timer" aria-label={`Deadline clock: ${clock.label}, ${clock.leftLabel}`}><b>{clock.label}</b><span>{clock.leftLabel}</span></div>
      <div className="dd-line">
        <div className="dd-track"><div className="dd-fill" style={{ width: `${clock.progress * 100}%` }} /></div>
        {deals.map((d) => <span key={d.id} className={`dd-tick s${d.size}`} style={{ left: at(d.minute) }} title={`${d.label}: ${d.a.teamAbbr} and ${d.b.teamAbbr} deal`} />)}
        {clock.stops.map((s) => (
          <button key={s.minute} className="dd-stop" style={{ left: at(s.minute) }} disabled={busy || s.passed || clock.closed} onClick={() => actions.deadlineAdvance(s.minute)} title={`Jump to ${s.label}`}>
            {s.label.replace(/ [AP]M$/, '')}
          </button>
        ))}
      </div>
      <div className="dd-btns">
        {clock.closed ? (
          <button className="btn dd-next" onClick={actions.continueGame} disabled={busy}>Continue</button>
        ) : leaving ? (
          <>
            <span className="small muted" style={{ maxWidth: 230 }}>He runs the desk to 3:00 and makes no trades in your name.</span>
            <button className="btn btn-primary" disabled={busy} onClick={() => { setLeaving(false); actions.deadlineAdvance('buzzer', true) }}>Leave it to him</button>
            <button className="btn btn-ghost" onClick={() => setLeaving(false)}>Stay</button>
          </>
        ) : (
          <>
            <button className="btn dd-next" onClick={() => actions.deadlineAdvance('block')} disabled={busy}>To {clock.nextLabel}</button>
            <button className="btn" onClick={() => actions.deadlineAdvance('buzzer')} disabled={busy} title="Run the clock until something needs you: a question, news about a man you are on, or offers about to run out.">Skip ahead</button>
            <button className="btn btn-ghost" onClick={() => setLeaving(true)} disabled={busy} title={`${props.agm} takes the desk for the rest of the day`}>Leave it to {props.agm.split(' ').slice(-1)[0]}</button>
          </>
        )}
      </div>
    </div>
  )
}

function Ticker(props: { deals: DeadlineBreakingView[] }): JSX.Element {
  const still = useStill()
  const items = props.deals.map((d) => <span key={d.id}><time>{d.label}</time>{d.a.teamAbbr} send {say(d.a)} to {d.b.teamAbbr} for {say(d.b)}</span>)
  const move = !still && items.length >= 3
  return (
    <div className="dd-ticker">
      <b>{props.deals.length === 1 ? '1 deal' : `${props.deals.length} deals`}</b>
      <div className={`dd-ticker-run${move ? ' is-moving' : ''}`} style={{ '--dd-crawl': `${items.length * 14}s` } as React.CSSProperties}>
        <div>{items.length > 0 ? items : <span className="muted">No trades yet today</span>}{move && items.map((x, i) => <span key={`b${i}`} aria-hidden>{x}</span>)}</div>
      </div>
    </div>
  )
}

function Warnings(props: { warnings: DeadlineWarningView[]; onMove: (playerId: string, teamId: string) => void }): JSX.Element | null {
  const w = props.warnings[0]
  if (!w) return null
  const more = props.warnings.length - 1
  const at = w.line.indexOf(w.name)
  return (
    <div className="dd-strip" role="alert">
      <PlayerFace faceId={w.faceId} name={w.name} size={28} />
      <div>{at < 0 ? w.line : <>{w.line.slice(0, at)}<b><PlayerLink playerId={w.playerId} name={w.name} /></b>{w.line.slice(at + w.name.length)}</>}{more > 0 && <span className="muted"> And {more} more on your list.</span>}</div>
      <button className="btn btn-sm btn-primary" onClick={() => props.onMove(w.playerId, w.teamId)}>Make your move</button>
    </div>
  )
}

/* ────────────────────────── the screen ────────────────────────── */

export function DeadlineDayScreen(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const actions = useShellActions()
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const [answering, setAnswering] = useState(false)
  const { data: dd, loading, refetch } = useScreenData<DeadlineDayView>(
    () => client.getDeadlineDay(),
    (r) => (r.type === 'deadlineDay' ? r.deadlineDay : null),
  )

  // A refetch keeps the desk on screen: every tick of the clock comes through here.
  if (loading && !dd) return <Notice kind="info">Going on air…</Notice>
  if (!dd) return <Notice kind="info">The studio is dark. It only opens on deadline day.</Notice>
  const clock = dd.clock
  const room = dd.room
  const cast = dd.broadcast
  if (!clock || !room || !cast) {
    // A view from before the clock: the gate still has a way out.
    return <section className="stack"><Notice kind="info">Deadline day.</Notice><button className="btn" onClick={actions.continueGame} disabled={actions.busy}>Let the deadline pass</button></section>
  }
  if (moment.day !== dd.dateISO || (clock.minute === 480 && moment.seen.size > 0 && cast.deals.length === 0)) {
    moment.day = dd.dateISO
    moment.tab = null
    moment.stake = {}
    moment.seen = new Set()
  }
  const live = !clock.closed
  const question = room.question
  // With nothing to answer the desk moves in beside the room: the phone if it
  // is ringing, else the market; the day's bigger deals once the window shuts.
  const aside: Tab | 'deals' | null = question ? null : !live ? 'deals' : dd.incoming.length > 0 ? 'phone' : 'market'
  const tabs: Array<[Tab, string]> = [
    ['league', 'Around the league'], ['phone', 'Your phone'], ['market', 'The market'], ['names', 'Your names'], ['wire', 'The wire'],
  ]
  const ended = dd.phoneEnds ?? []
  const gone = ended.filter((e) => e.fresh)
  const shown = tabs.filter(([t]) => t !== aside && (live || (t === 'phone' ? ended.length > 0 : t !== 'names')))
  const fallback: Tab = cast.deals.length > 0 || !live ? 'league' : question && dd.incoming.length > 1 ? 'phone' : 'market'
  const tab = moment.tab && shown.some(([t]) => t === moment.tab) ? moment.tab : fallback
  // Left to the assistant, the day is a summary: nothing interrupts it.
  const breaking = room.delegatedLabel ? [] : cast.deals.filter((d) => d.yours && !moment.seen.has(d.id)).slice(0, 3)
  const warnings = (dd.warnings ?? []).filter((w) => !(question?.kind === 'closing' && question.playerId === w.playerId))

  async function shop(playerId: string): Promise<void> {
    const r = await client.shopPlayer(playerId)
    if (r.type === 'error') toast(r.message, 'error')
    else if (r.type === 'shopResult') toast(r.message, r.count > 0 ? 'success' : 'info')
    refetch()
  }
  async function watch(playerId: string, on: boolean): Promise<void> {
    const r = await client.deadlineWatch(playerId, on)
    if (r.type === 'error') toast(r.message, 'error')
    refetch()
  }
  async function answer(id: string, choice: RoomChoice): Promise<void> {
    setAnswering(true)
    const r = await client.deadlineAnswer(id, choice)
    setAnswering(false)
    if (r.type === 'error') toast(r.message, 'error')
    refetch()
  }
  const pane = (t: Tab): JSX.Element =>
    t === 'league' ? <League cast={cast} clock={clock} /> : t === 'phone' ? <Phone dd={dd} live={live} onAction={refetch} />
      : t === 'market' ? <Market dd={dd} live={live} onWatch={(id, on) => void watch(id, on)} onCall={(p) => { void watch(p.playerId, true).finally(() => callAbout(p.playerId, p.teamId, p.askGive)) }} />
        : t === 'names' ? <Names rows={dd.myBlock ?? []} live={live} onShop={(id) => void shop(id)} />
          : <Wire feed={dd.feed} />
  function callAbout(playerId: string, teamId: string, give?: { playerIds: string[]; pickIds: string[] }): void {
    nav.navigate('trades', {
      playerId, teamId,
      ...(give && give.playerIds.length > 0 ? { give: give.playerIds.join(',') } : {}),
      ...(give && give.pickIds.length > 0 ? { givePicks: give.pickIds.join(',') } : {}),
    })
  }

  return (
    <section className="dd">
      <TopBar clock={clock} deals={cast.deals} agm={dd.agmName} />
      {dd.glance && <Glance g={dd.glance} live={live} onTab={(t) => { moment.tab = t; redraw() }} />}
      <div className="dd-strips">
        <Warnings warnings={warnings} onMove={callAbout} />
        {gone.length > 0 && (
          <div className="dd-strip is-note">
            <div>{gone[0]!.label}: {gone[0]!.text}{gone.length > 1 && <span className="muted"> And {gone.length - 1} more {gone.length === 2 ? 'call' : 'calls'} ended.</span>}</div>
            {gone.length > 1 && aside !== 'phone' && tab !== 'phone' && <button className="btn btn-sm" onClick={() => { moment.tab = 'phone'; redraw() }}>See them</button>}
          </div>
        )}
        {clock.stoppedFor === 'lastCall' && dd.incoming.length > 0 && <div className="dd-strip"><div>The clock stopped at {clock.label}. Offers on your phone run out at the buzzer.</div></div>}
      </div>
      <div className="dd-main">
        <div className="dd-left">
          <Studio cast={cast} clock={clock} />
          <div className="dd-panel">
            <div className="dd-tabs" role="tablist">
              {shown.map(([t, label]) => (
                <button key={t} role="tab" aria-selected={t === tab} onClick={() => { moment.tab = t; redraw() }}>
                  {label}{t === 'phone' && dd.incoming.length > 0 && <span className="badge">{dd.incoming.length}</span>}
                </button>
              ))}
            </div>
            <div className="dd-scroll">
              {pane(tab)}
            </div>
          </div>
        </div>
        <div className="dd-right">
          {question
            ? <Question key={question.id} q={question} room={room} busy={answering || actions.busy} onAnswer={(c) => void answer(question.id, c)}
                onOpen={(give) => { if (question.offerId) nav.navigate('trades', { counterOffer: question.offerId }); else callAbout(question.playerId, question.teamId, give) }} />
            : <Idle room={room} dd={dd} clock={clock} />}
          {aside && (
            <div className={`dd-panel${aside === 'deals' ? ' dd-day-deals' : ''}`} style={{ flex: 1 }}>
              <div className="dd-tabs"><span>{aside === 'deals' ? "The day's deals" : tabs.find(([t]) => t === aside)?.[1]}{aside === 'phone' && <span className="badge">{dd.incoming.length}</span>}</span></div>
              <div className="dd-scroll">{aside === 'deals' ? <BigDeals deals={cast.deals} /> : pane(aside)}</div>
            </div>
          )}
        </div>
      </div>
      <Ticker deals={cast.deals} />
      {breaking[0] && <Breaking key={breaking[0].id} deal={breaking[0]} more={breaking.length - 1} onClose={() => {
        // Past the cap, the rest of an old jump stays on the ticker.
        if (breaking.length === 1) for (const d of cast.deals) moment.seen.add(d.id)
        moment.seen.add(breaking[0]!.id)
        redraw()
      }} />}
    </section>
  )
}
