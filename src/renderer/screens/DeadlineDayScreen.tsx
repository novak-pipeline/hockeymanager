/**
 * Deadline Day — the tentpole hub, staged while the sim is held on deadline day.
 *
 * Distinct from every other screen: the clock runs across the top, from 8:00 AM
 * to the 3:00 PM buzzer, and moves only when the GM moves it. Under it:
 *   • YOUR PHONE: concrete offers rival GMs have tabled for your players;
 *   • THE WIRE: deals, calls and warnings as they land, stamped by the clock;
 *   • YOUR BLOCK: put a name out without leaving the desk;
 *   • THE BLOCK: the league-wide board with asking prices. Flag a man and your
 *     AGM warns you before a rival can take him.
 *
 * Everything here is real: the offers are acceptable {@link TradeOfferView}s, the
 * block is every selling club's movable veterans, and the wire is the day's
 * actual log.
 */
import { useState } from 'react'
import type { DeadlineClockView, DeadlineDayView, DeadlineFeedItemView, DeadlineShopRowView, DeadlineWarningView, ShoppedPlayerView, TradeOfferView } from '../../engine/career/views'
import { Backdrop } from './BoardMeetingScreen'
import { PlayerFace } from '../components/PlayerFace'
import { PlayerLink, useNav } from '../components/NavContext'
import { useShellActions } from '../components/ActionsContext'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { Notice } from '../components/ui'
import { fmtMoney } from '../components/format'
import { useClient, useScreenData } from '../hooks/useSim'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { toast } from '../components/store'

const SHOPPED_COLS = sortColumns<ShoppedPlayerView>()([
  { key: 'name', label: 'Player', value: (p) => p.name },
  { key: 'club', label: 'Club', value: (p) => p.teamName },
  { key: 'term', label: 'Term', value: (p) => p.yearsRemaining, title: 'Years left — rentals first when ascending' },
  { key: 'why', label: 'Why', value: (p) => p.reasonLabel ?? '', title: 'Why his club is shopping him' },
  { key: 'asking', label: 'Asking', value: (p) => p.asking, title: 'What his GM would take from you. Offer exactly this and it is a deal' },
  { key: 'value', label: 'Val', value: (p) => p.value, align: 'right', title: 'His trade value as your staff read it' },
])

/** Stable identity so the sort hook is not handed a new array each render. */
const NO_SHOPPED: ShoppedPlayerView[] = []

const CARD_BG = 'rgba(8,12,20,0.9)'
const PANEL_BORDER = '1px solid rgba(255,255,255,0.12)'

// ─── your phone: a concrete incoming offer ──────────────────────────────────────

function OfferCall(props: { offer: TradeOfferView; onAction: () => void }): JSX.Element {
  const { offer } = props
  const client = useClient()
  const nav = useNav()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  // The player of yours they're calling about (headlines the card + the face).
  const headliner = offer.give.players[0]

  async function act(kind: 'accept' | 'decline'): Promise<void> {
    setBusy(true)
    setErr(null)
    const r = kind === 'accept' ? await client.acceptTrade(offer.offerId) : await client.rejectTrade(offer.offerId)
    setBusy(false)
    if (r.type === 'error') { setErr(r.message); return }
    toast(kind === 'accept' ? 'Deal done.' : 'Passed.', kind === 'accept' ? 'success' : 'info')
    props.onAction()
  }

  const receiveBits = [
    ...offer.receive.players.map((p) => p.name),
    ...offer.receive.picks.map((pk) => pk.label),
  ]

  return (
    <div style={{ background: CARD_BG, border: PANEL_BORDER, borderRadius: 10, padding: '12px 14px' }}>
      <div className="row" style={{ gap: 10, alignItems: 'center' }}>
        {headliner && <PlayerFace faceId={headliner.faceId} name={headliner.name} size={44} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 5 }}>
            <Icon size={14}><Icons.Phone /></Icon> {offer.receive.teamAbbr} want {headliner ? <PlayerLink playerId={headliner.playerId} name={headliner.name} /> : 'a deal'}
          </div>
          <div className="muted" style={{ fontSize: 11.5 }}>{offer.receive.teamName}</div>
        </div>
      </div>
      <div style={{ fontSize: 12.5, lineHeight: 1.5, margin: '8px 0', fontStyle: 'italic', color: 'var(--muted)' }}>
        “{offer.message}”
      </div>
      <div style={{ fontSize: 12.5, marginBottom: 10 }}>
        <span style={{ color: 'var(--success)' }}>You get:</span> {receiveBits.join(', ') || 'future considerations'}
      </div>
      {err && <Notice kind="warn">{err}</Notice>}
      {/* Can't be completed as it stands (cap) — say so and close the button. */}
      {offer.blockedReason && <Notice kind="warn">{offer.blockedReason}</Notice>}
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <button className="btn btn-sm btn-primary" disabled={busy || !!offer.blockedReason} title={offer.blockedReason} onClick={() => act('accept')}>Accept</button>
        <button className="btn btn-sm" disabled={busy} onClick={() => nav.navigate('trades')} title="Open the trade office to counter">Counter →</button>
        <button className="btn btn-sm btn-ghost" disabled={busy} onClick={() => act('decline')}>Pass</button>
      </div>
    </div>
  )
}

// ─── the block: one shopped player row ──────────────────────────────────────────

function ShoppedRow(props: { p: ShoppedPlayerView; live: boolean; onWatch: (on: boolean) => void; onCall: () => void }): JSX.Element {
  const { p, live } = props
  return (
    <tr>
      <td>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <PlayerFace faceId={p.faceId} name={p.name} size={30} />
          <div>
            <PlayerLink playerId={p.playerId} name={p.name} />
            <span className="muted small"> {p.position} · {p.age}</span>
          </div>
        </div>
      </td>
      <td className="muted">{p.teamAbbr}</td>
      <td className="small">
        {p.rental
          ? <span className="chip chip-warn" style={{ fontSize: 10 }}>rental</span>
          : <span className="muted">{p.yearsRemaining}yr · {fmtMoney(p.salary)}</span>}
      </td>
      <td className="small muted" title={p.reasonLine}>{p.reasonLabel ?? ''}</td>
      <td className="small" style={{ whiteSpace: 'normal', minWidth: 150, ...(p.askPayable === false ? { color: 'var(--muted)' } : {}) }}>{p.asking}</td>
      <td className="num muted small">{p.value.toFixed(0)}</td>
      <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
        {live && (
          <>
            <button
              className={p.watching ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-ghost'}
              onClick={() => props.onWatch(!p.watching)}
              title={p.watching ? 'You are on him. Your AGM warns you before he goes.' : 'Stay on him. Your AGM warns you before he goes.'}
            >
              {p.watching ? 'On him' : 'Watch'}
            </button>{' '}
            <button className="btn btn-sm" onClick={props.onCall} title={p.askGive ? 'Open the trade builder with him asked for and that ask on your side' : 'Open the trade builder with him asked for'}>Call →</button>
          </>
        )}
      </td>
    </tr>
  )
}

// ─── the clock ──────────────────────────────────────────────────────────────────

function ClockBand(props: { clock: DeadlineClockView; warnings: DeadlineWarningView[]; onMove: (playerId: string, teamId: string) => void }): JSX.Element {
  const { clock, warnings } = props
  const actions = useShellActions()
  const busy = actions.busy
  return (
    <div style={{ position: 'sticky', top: 0, zIndex: 5, background: 'var(--bg0)', paddingBottom: 'var(--sp-3)' }}>
      <div
        role="timer"
        aria-label={`Deadline clock: ${clock.label}, ${clock.leftLabel}`}
        style={{ background: '#150b0e', border: '1px solid rgba(224,85,85,0.5)', borderRadius: 10, padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}
      >
        <div style={{ minWidth: 176 }}>
          <div style={{ fontFamily: 'var(--display)', fontSize: 35, fontWeight: 800, lineHeight: 1.05, fontVariantNumeric: 'tabular-nums' }}>{clock.label}</div>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--danger, #e05555)' }}>{clock.leftLabel}</div>
        </div>

        <div style={{ flex: 1, minWidth: 300 }}>
          <div style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.12)', overflow: 'hidden', marginBottom: 7 }}>
            <div style={{ width: `${clock.progress * 100}%`, height: '100%', background: 'var(--danger, #e05555)' }} />
          </div>
          <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
            {clock.stops.map((s) => (
              <button
                key={s.minute}
                className="btn btn-sm btn-ghost"
                disabled={busy || s.passed || clock.closed}
                onClick={() => actions.deadlineAdvance(s.minute)}
                title={`Jump to ${s.label}`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          {clock.closed ? (
            <button className="btn btn-primary" onClick={actions.continueGame} disabled={busy}>Continue</button>
          ) : (
            <>
              <button className="btn btn-primary" onClick={() => actions.deadlineAdvance('block')} disabled={busy}>To {clock.nextLabel}</button>
              <button className="btn" onClick={() => actions.deadlineAdvance('buzzer')} disabled={busy} title="Run the clock out. It stops if a rival closes on a man you are on.">
                Sim to the buzzer
              </button>
            </>
          )}
        </div>
      </div>

      {clock.stoppedFor === 'lastCall' && (
        <div style={{ ...BAND_ROW, borderColor: 'rgba(214,160,86,0.6)' }}>Clock stopped at {clock.label}. You still have offers on your desk.</div>
      )}
      {warnings.map((w) => (
        <div key={w.playerId} style={{ ...BAND_ROW, borderColor: 'rgba(224,85,85,0.7)' }}>
          <PlayerFace faceId={w.faceId} name={w.name} size={34} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 800 }}>
              <PlayerLink playerId={w.playerId} name={w.name} /> <span className="muted small">{w.teamAbbr} → {w.rivalAbbr}</span>
            </div>
            <div style={{ fontSize: 12.5 }}>{w.line}</div>
          </div>
          <button className="btn btn-sm btn-primary" onClick={() => props.onMove(w.playerId, w.teamId)}>Make your move →</button>
        </div>
      ))}
    </div>
  )
}

// ─── the wire: one line ─────────────────────────────────────────────────────────

const WIRE_COLOR: Record<string, string> = {
  deal: 'var(--accent, #d6a056)',
  you: 'var(--success)',
  warning: 'var(--danger, #e05555)',
  snipe: 'var(--danger, #e05555)',
  offer: 'var(--info, #6aa7e0)',
  desk: 'var(--muted)',
  bell: 'var(--danger, #e05555)',
}

function WireLine(props: { f: DeadlineFeedItemView }): JSX.Element {
  const { f } = props
  return (
    <div style={{ background: CARD_BG, border: PANEL_BORDER, borderLeft: `3px solid ${WIRE_COLOR[f.kind ?? 'desk']}`, borderRadius: 8, padding: '7px 11px', fontSize: 12.5, lineHeight: 1.45, opacity: f.kind ? 1 : 0.88 }}>
      <span className="muted small" style={{ float: 'right', marginLeft: 8, fontVariantNumeric: 'tabular-nums' }}>{f.when}</span>
      {f.text}
      {f.note && <div style={{ fontStyle: 'italic', color: 'var(--muted)', marginTop: 2 }}>{f.note}</div>}
    </div>
  )
}

// ─── your block: put a name out from here ───────────────────────────────────────

function ShopRow(props: { p: DeadlineShopRowView; live: boolean; onShop: () => void }): JSX.Element {
  const { p, live } = props
  return (
    <tr>
      <td>
        <PlayerLink playerId={p.playerId} name={p.name} />
        <span className="muted small"> {p.position} · {p.age}</span>
      </td>
      <td className="small">
        {p.rental
          ? <span className="chip chip-warn" style={{ fontSize: 10 }}>rental</span>
          : <span className="muted">{p.yearsRemaining}yr · {fmtMoney(p.salary)}</span>}
      </td>
      <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }} className="small">
        {p.offers > 0 && <span className="badge" style={{ marginRight: 6 }}>{p.offers}</span>}
        {p.noTrade
          ? <span className="muted" title="He holds a no-trade clause. Get it waived before you shop him.">NTC</span>
          : p.shopped
            ? <span className="muted">Out since {p.shoppedAt}</span>
            : live && <button className="btn btn-sm" onClick={props.onShop}>Shop</button>}
      </td>
    </tr>
  )
}

export function DeadlineDayScreen(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const actions = useShellActions()
  const { data: dd, loading, refetch } = useScreenData<DeadlineDayView>(
    () => client.getDeadlineDay(),
    (r) => (r.type === 'deadlineDay' ? r.deadlineDay : null),
  )
  const shoppedSort = useTableSort(dd?.shopped ?? NO_SHOPPED, SHOPPED_COLS, { key: null })

  // A refetch keeps the desk on screen: every tick of the clock comes through here.
  if (loading && !dd) return <Notice kind="info">The phones are lighting up…</Notice>
  if (!dd) {
    return (
      <section className="stack">
        <Notice kind="info">The deadline desk is dark. It only opens on deadline day.</Notice>
      </section>
    )
  }

  const clock = dd.clock
  const live = !!clock && !clock.closed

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

  function callAbout(playerId: string, teamId: string, give?: { playerIds: string[]; pickIds: string[] }): void {
    nav.navigate('trades', {
      playerId, teamId,
      ...(give && give.playerIds.length > 0 ? { give: give.playerIds.join(',') } : {}),
      ...(give && give.pickIds.length > 0 ? { givePicks: give.pickIds.join(',') } : {}),
    })
  }

  return (
    <section style={{ minHeight: '100%' }}>
      {clock && <ClockBand clock={clock} warnings={dd.warnings ?? []} onMove={callAbout} />}
      <Backdrop scene="war-room">
        {/* urgency header */}
        <div style={{ marginBottom: 'var(--sp-3)' }}>
          <div style={{ fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--danger, #e05555)', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--red)', display: 'inline-block', flexShrink: 0 }} />
            {clock?.closed ? 'Trade Deadline · Window shut' : 'Trade Deadline · Live'}
          </div>
          <h2 className="screen-title" style={{ margin: '4px 0 2px' }}>Deadline Day</h2>
        </div>

        {/* stance + cap */}
        <div className="stack" style={{ gap: 6, maxWidth: 820, marginBottom: 'var(--sp-3)' }}>
          <div style={{ background: 'rgba(10,12,18,0.86)', backdropFilter: 'blur(6px)', border: PANEL_BORDER, borderRadius: 8, padding: '9px 13px', fontSize: 13.5, lineHeight: 1.5 }}>
            <b style={{ color: dd.buying ? 'var(--success)' : 'var(--accent, #d6a056)' }}>{dd.buying ? 'BUYING' : 'THE STANCE'}:</b> {dd.stance}
          </div>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="chip" style={{ fontSize: 12 }}>{dd.capLine}</span>
            <span className="muted small" style={{ fontStyle: 'italic' }}>Coach: “{dd.coachLine}”</span>
          </div>
        </div>

        {/* phone + wire */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 'var(--sp-3)', marginBottom: 'var(--sp-3)' }}>
          {/* YOUR PHONE */}
          <div>
            <div style={SECTION_LABEL}><Icon size={14}><Icons.Phone /></Icon> Your phone: offers on the desk {dd.incoming.length > 0 && <span className="badge">{dd.incoming.length}</span>}</div>
            <div className="muted small" style={{ marginBottom: 6, fontStyle: 'italic' }}>{dd.agmName} is fielding the calls.</div>
            <div className="stack" style={{ gap: 8, maxHeight: 380, overflowY: 'auto' }}>
              {dd.incoming.length === 0 ? (
                <div style={{ ...EMPTY_BOX }}>{live ? 'No calls on the desk. Put a name out and the clubs call back as the clock runs.' : 'The desk is clear.'}</div>
              ) : (
                dd.incoming.map((o) => <OfferCall key={o.offerId} offer={o} onAction={refetch} />)
              )}
            </div>
          </div>

          {/* THE WIRE */}
          <div>
            <div style={SECTION_LABEL}><Icon size={14}><Icons.Broadcast /></Icon> The wire{clock ? `: ${clock.dealsLeague + clock.dealsYou} deal${clock.dealsLeague + clock.dealsYou === 1 ? '' : 's'} today` : ''}</div>
            <div className="stack" style={{ gap: 6, maxHeight: 400, overflowY: 'auto' }}>
              {dd.feed.length === 0 ? (
                <div style={EMPTY_BOX}>Nothing on the wire yet.</div>
              ) : (
                dd.feed.map((f, i) => <WireLine key={`${f.when}-${i}-${f.text}`} f={f} />)
              )}
            </div>
          </div>
        </div>

        {/* blocks: yours and theirs */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,0.75fr) minmax(0,1.25fr)', gap: 'var(--sp-3)', marginBottom: 'var(--sp-3)' }}>
          <div>
            <div style={SECTION_LABEL}><Icon size={14}><Icons.Megaphone /></Icon> Your block: put a name out</div>
            {dd.myBlock && dd.myBlock.length > 0 ? (
              <div className="table-wrap" style={{ background: CARD_BG, backdropFilter: 'blur(6px)', borderRadius: 8, maxHeight: 420, overflowY: 'auto' }}>
                <table className="table">
                  <tbody>
                    {dd.myBlock.map((p) => <ShopRow key={p.playerId} p={p} live={live} onShop={() => void shop(p.playerId)} />)}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={EMPTY_BOX}>Nobody on the roster to shop.</div>
            )}
          </div>

          <div>
            <div style={SECTION_LABEL}><Icon size={14}><Icons.Megaphone /></Icon> The block: who's being shopped, league-wide</div>
            {dd.shopped.length === 0 ? (
              <div style={EMPTY_BOX}>No sellers have put names out yet.</div>
            ) : (
              <div className="table-wrap" style={{ background: CARD_BG, backdropFilter: 'blur(6px)', borderRadius: 8, maxHeight: 420, overflowY: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr><SortHeaders columns={SHOPPED_COLS} sortKey={shoppedSort.sortKey} dir={shoppedSort.dir} onSort={shoppedSort.sortBy} /><th /></tr>
                  </thead>
                  <tbody>
                    {shoppedSort.sorted.map((p) => (
                      <ShoppedRow
                        key={p.playerId}
                        p={p}
                        live={live}
                        onWatch={(on) => void watch(p.playerId, on)}
                        onCall={() => { void watch(p.playerId, true).finally(() => callAbout(p.playerId, p.teamId, p.askGive)) }}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="row" style={{ gap: 'var(--sp-3)' }}>
          <button className="btn" onClick={() => nav.navigate('trades')} disabled={clock?.closed}>Open the trade office →</button>
          {/* The hard gate always has a way out. With a clock, the band above
              does the moving; this only shows if a view arrives without one. */}
          {!clock && (
            <button
              className="btn btn-ghost"
              onClick={actions.continueGame}
              disabled={actions.busy}
              title="Let the deadline pass. The roster you have is the roster you ride."
            >
              Stand pat, let the deadline pass
            </button>
          )}
        </div>
      </Backdrop>
    </section>
  )
}

const BAND_ROW: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 10, marginTop: 6,
  background: '#21101a', border: '1px solid', borderRadius: 8,
  padding: '7px 12px', fontSize: 12.5,
}
const SECTION_LABEL: React.CSSProperties = {
  fontFamily: 'var(--display)', fontSize: 15.5, lineHeight: 1.2, letterSpacing: 1.4, textTransform: 'uppercase',
  color: 'var(--text)', marginBottom: 6, fontWeight: 700,
  display: 'flex', alignItems: 'center', gap: 5,
  // sits straight on the war-room photo: its own dark strip keeps it readable
  background: CARD_BG, borderRadius: 6, padding: '4px 10px',
}
const EMPTY_BOX: React.CSSProperties = {
  background: CARD_BG, border: PANEL_BORDER, borderRadius: 8,
  padding: '10px 13px', fontSize: 12.5, color: 'var(--muted)',
}
