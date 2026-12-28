/**
 * DynamicsScreen: the room on one screen. The bars and what drives them, every
 * man's mood with the first reason for it, and beside the list the man you
 * picked: why he feels as he does, what would change it, and a word with him.
 * The groups, the promises and the pecking order share the third column.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { TeamDynamicsView, DynamicsPlayerView, DynamicsBar, DynamicsSocialGroup } from '../../worker/protocol'
import { PlayerLink, useNav } from '../components/NavContext'
import { PlayerFace } from '../components/PlayerFace'
import { Linkify } from '../components/Linkify'
import { Notice, ScreenHeader } from '../components/ui'
import { moraleWord, moraleColor } from '../components/format'
import { useClient, useScreenData } from '../hooks/useSim'
import { SortHeaders, sortColumns, useTableSort } from '../components/sortable'
import { bumpRefresh, toast } from '../components/store'
import { t } from '../i18n'
import './dynamics.css'

const TIER_RANK: Record<DynamicsPlayerView['tier'], number> = {
  leader: 3, highlyInfluential: 2, influential: 1, other: 0,
}
const TIER_WORD: Record<DynamicsPlayerView['tier'], string> = {
  leader: 'Team leader', highlyInfluential: 'Big voice', influential: 'Has a say', other: 'Follows',
}

const MOOD_COLS = sortColumns<DynamicsPlayerView>()([
  { key: 'name', label: 'Player', value: (p) => p.name },
  { key: 'tier', label: 'Standing', value: (p) => TIER_RANK[p.tier] ?? 0, title: 'How much weight he carries in the room' },
  { key: 'morale', label: 'Morale', value: (p) => p.morale, initialDir: 'asc', title: 'The unhappy men first' },
])

/** Stable identity so the sort hook is not handed a new array each render. */
const NO_ROWS: DynamicsPlayerView[] = []

function barColor(v: number): string {
  if (v >= 62) return 'var(--success)'
  if (v >= 45) return 'var(--amber, #f59e0b)'
  return 'var(--danger)'
}

function RoomBar({ title, bar }: { title: string; bar: DynamicsBar }): JSX.Element {
  const color = barColor(bar.value)
  return (
    <div className="panel dyn-bar">
      <div className="dyn-bar-head">
        <span className="field-label">{title}</span>
        <strong style={{ color }}>{bar.label}</strong>
      </div>
      <div className="meter"><div className="meter-fill" style={{ width: `${bar.value}%`, background: color }} /></div>
      {(bar.drivers ?? []).slice(0, 2).map((d) => (
        <div key={d} className="muted dyn-driver" title={d}><Linkify text={d} /></div>
      ))}
    </div>
  )
}

/** A name with his mood as a coloured dot. */
function Man({ p }: { p: DynamicsPlayerView }): JSX.Element {
  return (
    <span className="dyn-man" title={`${p.personality}. ${moraleWord(p.morale)}.`}>
      <i style={{ background: moraleColor(p.morale) }} />
      <PlayerLink playerId={p.playerId} name={p.name} className="small" />
    </span>
  )
}

function GroupRow({ g }: { g: DynamicsSocialGroup }): JSX.Element {
  return (
    <div className="dyn-group">
      <div className="dyn-group-head">
        <strong>{g.title}</strong>
        <span style={{ color: moraleColor(g.avgMorale) }}>{moraleWord(g.avgMorale)}</span>
      </div>
      <div className="dyn-men">{g.members.map((p) => <Man key={p.playerId} p={p} />)}</div>
      <div className="muted dyn-note"><Linkify text={g.note} /></div>
      <div className="dyn-note"><Linkify text={g.effect} /></div>
    </div>
  )
}

function Hierarchy({ d }: { d: TeamDynamicsView }): JSX.Element {
  const rows: Array<[string, string, DynamicsPlayerView[]]> = [
    ['Team leaders', 'They wear the letters, and the room follows them.', d.hierarchy.leaders],
    ['Big voices', 'No letter needed. People listen.', d.hierarchy.highlyInfluential],
    ['Have a say', 'Established, and heard.', d.hierarchy.influential],
    ['Everyone else', 'Young, new, or quiet.', d.hierarchy.others],
  ]
  return (
    <>
      {rows.filter(([, , men]) => men.length > 0).map(([label, note, men]) => (
        <div key={label} className="dyn-group">
          <div className="dyn-group-head"><strong>{label}</strong></div>
          <div className="dyn-men">{men.map((p) => <Man key={p.playerId} p={p} />)}</div>
          <div className="muted dyn-note">{note}</div>
        </div>
      ))}
    </>
  )
}

function Promises({ list }: { list: NonNullable<TeamDynamicsView['promises']> }): JSX.Element {
  return (
    <>
      {list.map((pr, i) => (
        <div key={i} className="dyn-group">
          <div className="dyn-group-head">
            <span><PlayerLink playerId={pr.playerId} name={pr.playerName} />{pr.about ? <span className="muted"> · {pr.about}</span> : null}</span>
            {pr.status === 'open' && <span className="chip chip-warn">Due {pr.dueLabel}</span>}
            {pr.status === 'kept' && <span className="chip chip-success">Kept</span>}
            {pr.status === 'broken' && <span className="chip chip-danger">Broken</span>}
          </div>
          {pr.text && <div className="dyn-note" style={{ fontStyle: 'italic' }}>“{pr.text.replace(/^["“]|["”]$/g, '')}”</div>}
          <div className="muted dyn-note"><Linkify text={pr.outcome ?? pr.keepRule ?? `Made ${pr.madeLabel}.`} /></div>
        </div>
      ))}
    </>
  )
}

const GO_LABEL = { tactics: 'Open the lines', leadership: 'Open the letters', profile: 'Open his page' } as const

const TIE_WORD = { friend: 'friend', mentor: 'mentor', linemate: 'plays with him', captain: 'captain', alternate: 'wears an A' } as const

/** The man you picked: why, what would change it, and a word with him. */
function ManPanel({ p, mood, room, onPick }: {
  /** Everyone on the roster, for the men around him. */
  room: DynamicsPlayerView[]
  p: DynamicsPlayerView
  mood: NonNullable<TeamDynamicsView['moods']>[string]
  onPick: (id: string) => void
}): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const [busy, setBusy] = useState(false)

  async function ask(): Promise<void> {
    if (busy) return
    setBusy(true)
    const res = await client.haveWord(p.playerId)
    setBusy(false)
    // He is on the line: the talk is on the phone.
    if (res.type === 'conversation') { bumpRefresh(); nav.navigate('phone', { threadId: res.conversation.threadId ?? `player:${p.playerId}` }) }
    else if (res.type === 'error') toast(res.message ?? 'He could not make it.', 'info')
  }

  const go = mood.remedy?.go
  const around = mood.around.flatMap((a) => {
    const man = room.find((x) => x.playerId === a.playerId)
    return man ? [{ man, why: a.why }] : []
  })
  return (
    <div className="panel dyn-panel">
      <div className="dyn-who">
        <PlayerFace faceId={p.faceId} name={p.name} size={46} />
        <div style={{ minWidth: 0 }}>
          <PlayerLink playerId={p.playerId} name={p.name} />
          <div className="muted small">{p.position} · {p.personality} · {TIER_WORD[p.tier]}</div>
        </div>
        <strong style={{ color: moraleColor(p.morale), marginLeft: 'auto' }}>{moraleWord(p.morale)}</strong>
      </div>
      <div className="dyn-scroll">
        <>
            <div className="field-label">Why he feels this way</div>
            <div className="dyn-reasons">
              {mood.reasons.map((r) => (
                <div key={r.text} className={`dyn-reason ${r.tone}`}>
                  <span><Linkify text={r.text} /></span>
                  {r.strength && <span className="muted small">{r.strength}</span>}
                </div>
              ))}
            </div>
            <div className="field-label">What would change it</div>
            <div className="dyn-remedy">
              <span>{mood.remedy ? <Linkify text={mood.remedy.text} /> : 'Nothing to fix.'}</span>
              <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
                {go && go !== 'talk' && (
                  <button className="btn btn-sm" onClick={() => (go === 'profile' ? nav.navigate('player', { playerId: p.playerId }) : nav.navigate(go))}>{GO_LABEL[go]}</button>
                )}
                {mood.remedy?.playerId && <button className="btn btn-sm" onClick={() => onPick(mood.remedy!.playerId!)}>Look at him</button>}
                {mood.canTalk && <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => void ask()}>Have a word</button>}
              </div>
              {mood.talkNote && <span className="muted small">{mood.talkNote}</span>}
              {mood.threadId && <button className="btn btn-sm btn-primary" onClick={() => nav.navigate('phone', { threadId: mood.threadId! })}>{t('phone.open')}</button>}
            </div>
            {around.length > 0 && (
              <>
                <div className="field-label" style={{ marginTop: 16 }}>Whose mood rubs off on him</div>
                <div className="dyn-around">
                  {around.map(({ man, why }) => (
                    <div key={man.playerId} className="dyn-tie">
                      <Man p={man} />
                      <span className="muted small">{TIE_WORD[why]}</span>
                      <span className="small" style={{ color: moraleColor(man.morale) }}>{moraleWord(man.morale)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
        </>
      </div>
    </div>
  )
}

/** Height from here to the bottom of the window, so the page never scrolls. */
function useFillHeight(ready: boolean): [React.RefObject<HTMLDivElement>, number | undefined] {
  const ref = useRef<HTMLDivElement>(null)
  const [h, setH] = useState<number>()
  useLayoutEffect(() => {
    const fit = (): void => {
      if (!ref.current) return
      const room = ref.current.closest('.shell-main') ?? document.documentElement
      const bottom = room.getBoundingClientRect().bottom - parseFloat(getComputedStyle(room).paddingBottom || '0')
      setH(Math.max(300, Math.floor(bottom - ref.current.getBoundingClientRect().top - 2)))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [ready])
  return [ref, h]
}

type SideTab = 'groups' | 'promises' | 'hierarchy'

export function DynamicsScreen(props: { teamId: string }): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const { data, loading, error } = useScreenData<TeamDynamicsView>(
    () => client.getTeamDynamics(props.teamId),
    (r) => (r.type === 'teamDynamics' ? r.dynamics : null)
  )
  const sort = useTableSort(data?.happinessRows ?? NO_ROWS, MOOD_COLS, { key: 'morale', dir: 'asc' })
  const [picked, setPicked] = useState<string | null>(null)
  const [tab, setTab] = useState<SideTab>('groups')
  const [fillRef, height] = useFillHeight(data !== null)
  useEffect(() => { setPicked(null); setTab('groups') }, [props.teamId])

  if (error) return <Notice kind="warn">{error}</Notice>
  if (loading && !data) return <Notice kind="info">Loading dynamics…</Notice>
  if (!data) return <Notice kind="info">No dynamics data.</Notice>
  const d = data
  const man = d.moods ? (sort.sorted.find((p) => p.playerId === picked) ?? sort.sorted[0]) : undefined
  const mood = man && d.moods?.[man.playerId]
  const promises = d.promises ?? []
  const groups = d.socialGroups.groups ?? []
  const shown: SideTab = tab === 'promises' && promises.length === 0 ? 'groups' : tab
  const tabs: Array<[SideTab, string]> = [
    ['groups', 'Groups'],
    ...(promises.length > 0 ? [['promises', `Promises · ${promises.filter((x) => x.status === 'open').length} open`] as [SideTab, string]] : []),
    ['hierarchy', 'Pecking order'],
  ]

  return (
    <section>
      <ScreenHeader title={t('screen.dynamics')}>
        {d.isUserClub && (
          <button className="btn btn-sm btn-ghost" onClick={() => nav.navigate('leadership')}>
            Leadership group & numbers →
          </button>
        )}
      </ScreenHeader>
      <div ref={fillRef} className="dyn" style={{ height }}>
        <div className="dyn-bars">
          <RoomBar title="Cohesion" bar={d.cohesion} />
          <RoomBar title="Atmosphere" bar={d.atmosphere} />
          <RoomBar title="Leadership" bar={d.leadership} />
        </div>
        <div className={`dyn-cols${mood ? '' : ' two'}`}>
          <div className="panel dyn-panel">
            <div className="dyn-scroll flush">
              <table className="table dyn-table">
                <thead><tr><SortHeaders columns={MOOD_COLS} sortKey={sort.sortKey} dir={sort.dir} onSort={sort.sortBy} /></tr></thead>
                <tbody>
                  {sort.sorted.map((p) => {
                    const why = d.moods?.[p.playerId]?.reasons[0]
                    return (
                      <tr key={p.playerId} className={mood && p.playerId === man?.playerId ? 'dyn-on' : undefined}
                        onClick={d.moods ? () => setPicked(p.playerId) : undefined} style={d.moods ? { cursor: 'pointer' } : undefined}>
                        <td>
                          <PlayerLink playerId={p.playerId} name={p.name} />
                          <div className="muted dyn-why" title={why?.text}>{why ? why.text : `${p.position} · ${p.personality}`}</div>
                        </td>
                        <td className="small muted">{TIER_WORD[p.tier]}</td>
                        <td style={{ color: moraleColor(p.morale), fontWeight: 700 }}>{moraleWord(p.morale)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
          {man && mood && <ManPanel key={man.playerId} p={man} mood={mood} room={d.happinessRows} onPick={setPicked} />}
          <div className="panel dyn-panel">
            <div className="dyn-tabs">
              {tabs.map(([k, label]) => (
                <button key={k} className={`btn btn-sm ${shown === k ? '' : 'btn-ghost'}`} onClick={() => setTab(k)}>{label}</button>
              ))}
            </div>
            <div className="dyn-scroll">
              {shown === 'groups' && groups.map((g) => <GroupRow key={g.key} g={g} />)}
              {shown === 'promises' && <Promises list={promises} />}
              {shown === 'hierarchy' && <Hierarchy d={d} />}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
