/**
 * The Data Hub's front page (docs/STORIES-IN-NUMBERS-DESIGN.md): two or three live findings about our own club with
 * one open, the league's public column beside them, and our analyst's desk, where the GM asks for a report on a
 * club, a man or two men and finds the ones he has had. Without an analyst it says so and shows the public pieces.
 */
import { useEffect, useMemo, useState } from 'react'
import { create } from 'zustand'
import type { ClubColors, NumbersFinding, NumbersHubView, NumbersReport } from '../../../worker/protocol'
import { chartInk } from '../../lib/clubAccent'
import { useClient, useScreenData } from '../../hooks/useSim'
import { useNav } from '../NavContext'
import { Notice, Panel } from '../ui'
import { NumbersChartView, NumbersStory } from './NumbersChart'

/** Mail to Data Hub: which report to have open on arrival. */
export const useNumbersUi = create<{ reportId: string | null; open: (id: string | null) => void }>((set) => ({ reportId: null, open: (reportId) => set({ reportId }) }))

export function useNumbersHub(): { hub: NumbersHubView | null; error: string | null } {
  const client = useClient()
  const { data, error } = useScreenData<NumbersHubView>(() => client.getNumbersHub(), (r) => (r.type === 'numbersHub' ? r.numbersHub : null))
  return { hub: data, error }
}

const when = (iso: string): string => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

export function NumbersFront(): JSX.Element {
  const { hub: loaded, error } = useNumbersHub()
  const [fresh, setFresh] = useState<NumbersHubView | null>(null)
  useEffect(() => { setFresh(null) }, [loaded])
  const hub = fresh ?? loaded
  const { reportId, open } = useNumbersUi()
  const [pick, setPick] = useState<string | null>(null)
  if (error) return <Notice kind="warn">{error}</Notice>
  if (!hub) return <div className="muted small">Loading</div>
  const report = hub.reports.find((r) => r.id === reportId) ?? null
  const all = [...hub.findings, ...hub.pieces]
  const shown = all.find((f) => f.id === pick) ?? all[0] ?? null
  const choose = (id: string): void => { open(null); setPick(id) }
  return (
    <div className="nmh">
      <Panel>
        {report ? <ReportPage report={report} colors={hub.colors} onClose={() => open(null)} /> : (
          <>
            {hub.findings.length > 0 && <Tabs items={hub.findings} colors={hub.colors} on={shown?.id ?? null} onPick={choose} />}
            {hub.none && <p className="muted" style={{ margin: '0 0 14px', fontSize: 13 }}>{hub.none}</p>}
            {shown && <NumbersStory key={shown.id} finding={shown} colors={hub.colors} play height={340} />}
          </>
        )}
      </Panel>
      <aside className="nmh-side">
        <Desk hub={hub} openId={report?.id ?? null} onOpen={open} onHub={setFresh} />
        <Panel title="The public column">
          {hub.pieces.length === 0 ? <p className="muted small" style={{ margin: 0 }}>PuckModel writes once a week in The Feed, once clubs have about 16 games played.</p> : (
            <ul className="nmh-list">
              {hub.pieces.map((p) => <li key={p.id}><button type="button" className={!report && shown?.id === p.id ? 'is-on' : ''} onClick={() => choose(p.id)}><span title={p.headline}>{p.headline}</span><span className="muted">{p.big.value}</span></button></li>)}
            </ul>
          )}
        </Panel>
      </aside>
    </div>
  )
}

function Tabs(props: { items: NumbersFinding[]; colors: ClubColors; on: string | null; onPick: (id: string) => void }): JSX.Element {
  return (
    <div className="nmh-tabs" role="tablist" aria-label="Findings about our club">
      {props.items.map((f) => (
        <button key={f.id} type="button" role="tab" aria-selected={props.on === f.id} className={`nmh-tab${props.on === f.id ? ' is-on' : ''}`} style={{ ['--nm-club' as string]: chartInk(f.teamIds[0] ? props.colors[f.teamIds[0]] : undefined) }} onClick={() => props.onPick(f.id)}>
          <b>{f.big.value}</b><span>{f.headline}</span>
        </button>
      ))}
    </div>
  )
}

type Kind = 'team' | 'player' | 'compare'
interface Man { id: string; name: string }

function Desk(props: { hub: NumbersHubView; openId: string | null; onOpen: (id: string) => void; onHub: (h: NumbersHubView) => void }): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const { hub } = props
  const [kind, setKind] = useState<Kind>('team')
  const [team, setTeam] = useState('')
  const [men, setMen] = useState<[Man | null, Man | null]>([null, null])
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const a = hub.analyst
  if (!a) return <Panel title="Your own reports"><p style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>Reports on a club, a player or two players side by side are written by a data analyst on your staff. You have none, so there is nobody to ask.</p><button type="button" className="btn btn-primary btn-sm" style={{ marginTop: 10 }} onClick={() => nav.navigate('dataHub')}>See who you could hire</button></Panel>
  const ids = kind === 'team' ? (team ? [team] : []) : kind === 'player' ? (men[0] ? [men[0].id] : []) : men[0] && men[1] ? [men[0].id, men[1].id] : []
  const ask = (): void => {
    setBusy(true)
    client.requestNumbersReport(kind, ids).then((r) => {
      if (r.type === 'numbersHub') { props.onHub(r.numbersHub); setSaid({ ok: r.ok ?? false, text: r.message ?? '' }); if (r.ok) setMen([null, null]) }
      else if (r.type === 'error') setSaid({ ok: false, text: r.message })
    }).finally(() => setBusy(false))
  }
  return (
    <Panel title={`Ask ${a.name}`}>
      <div className="nmh-form">
        <div className="seg">
          {([['team', 'A club'], ['player', 'A player'], ['compare', 'Two players']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} className={`seg-btn${kind === k ? ' active' : ''}`} onClick={() => { setKind(k); setSaid(null) }}>{l}</button>)}
        </div>
        {kind === 'team' ? (
          <select className="input" value={team} aria-label="Club" onChange={(e) => setTeam(e.target.value)}>
            <option value="">Pick a club</option>
            {hub.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        ) : (
          <>
            <PickMan value={men[0]} label={kind === 'compare' ? 'First player' : 'Player'} onPick={(m) => setMen([m, men[1]])} />
            {kind === 'compare' && <PickMan value={men[1]} label="Second player" onPick={(m) => setMen([men[0], m])} />}
          </>
        )}
        <button type="button" className="btn btn-primary btn-sm" disabled={busy || ids.length === 0} onClick={ask}>Ask for the report</button>
        {said && <p role="status" style={said.ok ? { color: 'var(--good)' } : { color: 'var(--warning)' }}>{said.text}</p>}
        {hub.asks.length > 0 && <p>On his desk: {hub.asks.map((x) => `${x.title}, due ${when(x.dueISO)}`).join('; ')}.</p>}
        {hub.reports.length > 0 && (
          <ul className="nmh-list" aria-label="Reports he has filed">
            {hub.reports.map((r) => <li key={r.id}><button type="button" className={props.openId === r.id ? 'is-on' : ''} onClick={() => props.onOpen(r.id)}><span>{r.title}</span><span className="muted">{when(r.dateISO)}</span></button></li>)}
          </ul>
        )}
        {(a.made > 0 || a.lean) && <p>{a.made > 0 ? `His calls: ${a.hit} of ${a.made} landed inside his range. ` : ''}{a.lean}</p>}
      </div>
    </Panel>
  )
}

function PickMan(props: { value: Man | null; label: string; onPick: (m: Man | null) => void }): JSX.Element {
  const client = useClient()
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<Array<{ playerId: string; name: string; position: string; teamAbbr: string }>>([])
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return }
    let live = true
    const id = setTimeout(() => { void client.searchAll(q).then((r) => { if (live && r.type === 'searchResults') setHits(r.results.players.slice(0, 8)) }) }, 140)
    return () => { live = false; clearTimeout(id) }
  }, [q, client])
  if (props.value) return <button type="button" className="btn btn-ghost btn-sm" title="Pick somebody else" onClick={() => { props.onPick(null); setQ('') }}>{props.value.name} (change)</button>
  return (
    <div className="nmh-pick">
      <input className="input" value={q} placeholder={props.label} aria-label={props.label} onChange={(e) => setQ(e.target.value)} />
      {hits.length > 0 && <div className="nmh-hits">{hits.map((h) => <button key={h.playerId} type="button" onClick={() => { props.onPick({ id: h.playerId, name: h.name }); setHits([]) }}><span>{h.name}</span><span className="muted">{h.position} {h.teamAbbr}</span></button>)}</div>}
    </div>
  )
}

function ReportPage({ report: r, colors, onClose }: { report: NumbersReport; colors: ClubColors; onClose: () => void }): JSX.Element {
  const c = r.call
  const landed = useMemo(() => (c?.result === undefined ? null : c.result >= c.low && c.result <= c.high), [c])
  return (
    <div>
      <div className="nmr-head">
        <div><h2>{r.title}</h2><span className="muted small">{r.staffName}, {when(r.dateISO)}. For the club only.</span></div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Back to findings</button>
      </div>
      <p className="nmr-open">{r.opener}</p>
      <div className="nmr-secs">
        {r.sections.map((s, i) => (
          <section key={i} className="nmr-sec">
            <h3>{s.headline}</h3>
            {s.body && <p>{s.body}</p>}
            {s.chart && <NumbersChartView chart={s.chart} colors={colors} height={280} />}
            {(s.how || s.caveat) && <p className="nm-how">{[s.how, s.caveat].filter(Boolean).join(' ')}</p>}
          </section>
        ))}
      </div>
      {c && <p className="nmr-call">{c.text}{landed !== null && <b>It ended at {c.result}. {landed ? 'He was right.' : 'He was wrong.'}</b>}</p>}
    </div>
  )
}
