/**
 * Lists (docs/LISTS-DESIGN.md): the rail of the GM's lists on the left, the
 * open one on the right. It opens on Watching with what changed since he last
 * looked. Tiers, columns, filters, sorting by the staff, compare and export are
 * all there to pick up, and none of them is in the way of a stash and a look.
 *
 * What he had open (list, sort, filters, how far down) is kept for the session,
 * so a trip to a profile and back lands where he was.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ListAct, ListMoveView, ListQuery, ListRow, PlayerListsView, ScoutingView } from '../../../worker/protocol'
import { proposeSort } from '@engine/career/playerLists'
import { askChoice, askText } from '../../components/ChoiceDialog'
import { FlagIcon } from '../../components/FlagIcon'
import { fmtDate } from '../../components/format'
import { PlayerLink } from '../../components/NavContext'
import { StarRating } from '../../components/Stars'
import { Sparkline } from '../../components/primitives'
import { ScreenHeader } from '../../components/ui'
import { bumpRefresh, toast, useUiStore } from '../../components/store'
import { useClient } from '../../hooks/useSim'
import { prefersReducedMotion } from '../../lib/accessibility'
import {
  columnNeeds, filterCount, filterListRows, listColumn, listCsv, loadColumns, loadWavedOffers, NO_FILTERS, sortListRows, storeColumns, tagHue, waveOffer,
  type ListColumn, type ListFilters, type ListKind, type ListSort,
} from '../../lib/listColumns'
import { safeStorage, WatchListPanel } from '../ScoutingScreen'
import { ColumnsDialog, CompareDialog, FiltersRow, HistoryDialog, MarkDialog, MenuButton, SortDialog } from './listDialogs'
import './lists.css'

type Open = PlayerListsView['open']

/** One list as he left it. */
interface Kept { sort: ListSort; filters: ListFilters; filtersOpen: boolean; shown: number; scroll: number }
const PAGE = 80
const fresh = (): Kept => ({ sort: { id: 'news-first', desc: true }, filters: NO_FILTERS, filtersOpen: false, shown: PAGE, scroll: 0 })
/** Kept for the session, per career. */
const session: { career: string; listId: string; lists: Map<string, Kept> } = { career: '', listId: 'watching', lists: new Map() }
const kept = (id: string): Kept => { const k = session.lists.get(id) ?? fresh(); session.lists.set(id, k); return k }

/** The rail's own entry for the scouts' capped pins. */
const PINS = 'pins'
const TONE = { good: 'var(--success)', bad: 'var(--danger)', neutral: 'var(--accent2)' } as const
const TIERS = [{ tier: 1, name: 'Tier 1' }, { tier: 2, name: 'Tier 2' }, { tier: 3, name: 'Maybe' }, { tier: 0, name: 'Not sorted' }] as const
const KIND_WORD: Record<ListKind, string> = { watching: 'Everyone you stashed', draft: 'Draft class', trade: 'Trade targets', freeAgents: 'Free agents', custom: 'Your own list', live: 'Live search' }
type Tier = 0 | 1 | 2 | 3

export function ListsScreen(): JSX.Element {
  return <section className="lists-screen"><ScreenHeader title="Recruitment — Lists" /><ListsHub /></section>
}

function ListsHub(): JSX.Element {
  const client = useClient()
  const version = useUiStore((s) => s.version)
  const [listId, setListId] = useState(session.listId)
  const [view, setView] = useState<PlayerListsView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [, redraw] = useState(0)
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const [dialog, setDialog] = useState<null | 'columns' | 'history' | 'compare' | { mark: string[] } | { moves: ListMoveView[]; order: Array<{ playerId: string; tier: Tier }> }>(null)
  const [undo, setUndo] = useState<{ listId: string; order: Array<{ playerId: string; tier: Tier }> } | null>(null)
  const [why, setWhy] = useState<ReadonlyMap<string, string>>(new Map())
  const [waved, setWaved] = useState<string[]>([])
  const seq = useRef(0)

  const pins = listId === PINS
  const engineId = pins ? 'watching' : listId
  const career = view?.careerKey ?? ''
  const kind: ListKind = view && view.open.id === engineId ? view.open.purpose : view?.lists.find((l) => l.id === engineId)?.purpose ?? 'watching'
  const state = kept(engineId)
  const [colTick, setColTick] = useState(0)
  const cols = useMemo(() => loadColumns(safeStorage(), career, engineId, kind), [career, engineId, kind, colTick])
  const needKey = JSON.stringify(columnNeeds([...new Set([...cols, state.sort.id, ...state.filters.rules.map((r) => r.col)])]))
  const query = useMemo<ListQuery>(() => ({ listId: engineId, ...(JSON.parse(needKey) as ReturnType<typeof columnNeeds>) }), [engineId, needKey])

  /** Take an answer from the worker: the lists, unless a later question is already out. */
  const take = useCallback((v: PlayerListsView): void => {
    if (session.career !== v.careerKey) {
      // Another career on the same machine: nothing of the last one applies.
      if (session.career) { session.lists.clear(); session.listId = 'watching'; setListId('watching') }
      session.career = v.careerKey
      setWaved(loadWavedOffers(safeStorage(), v.careerKey))
    }
    // He asked for a list that is gone: the engine answers with Watching.
    else if (v.open.id !== query.listId) { session.listId = v.open.id; setListId(v.open.id) }
    setView(v)
  }, [query])

  useEffect(() => { if (career) setWaved(loadWavedOffers(safeStorage(), career)) }, [career])
  useEffect(() => {
    const n = ++seq.current
    void client.getPlayerLists(query).then((r) => {
      if (n !== seq.current) return
      if (r.type === 'playerLists') { setError(null); take(r.playerLists) } else if (r.type === 'error') setError(r.message)
    })
  }, [client, query, version, take])

  const go = (id: string): void => { session.listId = id; setListId(id); setTicked(new Set()); setUndo(null); setWhy(new Map()) }

  /** Do one thing to a list. `wide` = other screens show it too (a pin, the watch eye). */
  const act = useCallback(async (a: ListAct, opts: { say?: string; wide?: boolean; quiet?: boolean } = {}): Promise<{ ok: boolean; listId?: string }> => {
    const n = ++seq.current
    const r = await client.listAct(a, query)
    if (r.type === 'error') { toast(r.message, 'error'); return { ok: false } }
    if (r.type !== 'playerLists') return { ok: false }
    if (n === seq.current) take(r.playerLists)
    if (r.ok === false) toast(r.message ?? 'That did not go through.', 'error')
    else if (!opts.quiet && (opts.say ?? r.message)) toast((opts.say ?? r.message)!, 'success')
    if (opts.wide) bumpRefresh()
    return { ok: r.ok !== false, ...(r.listId ? { listId: r.listId } : {}) }
  }, [client, query, take])

  const open = view && view.open.id === engineId ? view.open : null
  const set = (patch: Partial<Kept>): void => { Object.assign(state, patch); redraw((x) => x + 1) }
  const setFilters = (patch: Partial<ListFilters>): void => set({ filters: { ...state.filters, ...patch }, shown: PAGE })

  const rows = useMemo(() => (open ? sortListRows(filterListRows(open.rows, state.filters), state.sort) : []), [open, state.filters, state.sort])
  const live = open?.purpose === 'live'
  const tiered = !!open && !live && open.rows.some((r) => r.tier > 0)

  const ids = (list: readonly ListRow[]): string[] => list.map((r) => r.playerId)
  const tickedRows = open ? open.rows.filter((r) => ticked.has(r.playerId)) : []
  const picked = ids(tickedRows)

  /* ── moving men between tiers, with the cards sliding ── */
  const body = useRef<HTMLDivElement>(null)
  const before = useRef<Map<string, number> | null>(null)
  const noteRects = (): void => {
    if (prefersReducedMotion()) return
    before.current = new Map([...(body.current?.querySelectorAll<HTMLElement>('tr[data-pid]') ?? [])].map((el) => [el.dataset.pid!, el.getBoundingClientRect().top]))
  }
  useEffect(() => {
    const was = before.current
    before.current = null
    if (!was) return
    for (const el of body.current?.querySelectorAll<HTMLElement>('tr[data-pid]') ?? []) {
      const top = was.get(el.dataset.pid!)
      const d = top === undefined ? 0 : top - el.getBoundingClientRect().top
      if (Math.abs(d) > 2) el.animate([{ transform: `translateY(${Math.max(-600, Math.min(600, d))}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
    }
  }, [view])

  const arrange = async (order: Array<{ playerId: string; tier: Tier }>, logText: string, reasons: ReadonlyMap<string, string>): Promise<void> => {
    if (!open) return
    const old = [...open.rows].sort((a, b) => a.order - b.order).map((r) => ({ playerId: r.playerId, tier: r.tier }))
    noteRects()
    const { ok } = await act({ do: 'arrange', listId: open.id, order, logText }, { quiet: true })
    if (!ok) return
    set({ sort: { id: 'mine', desc: false } })
    setUndo({ listId: open.id, order: old })
    setWhy(reasons)
  }
  const move = (playerIds: string[], tier: Tier): void => {
    if (!open || playerIds.length === 0) return
    noteRects()
    void act({ do: 'tier', listId: open.id, playerIds, tier }, { quiet: true })
  }
  const place = (playerId: string, tier: Tier, beforeId?: string): void => {
    if (!open || playerId === beforeId) return
    noteRects()
    void act({ do: 'place', listId: open.id, playerId, tier, ...(beforeId ? { before: beforeId } : {}) }, { quiet: true })
  }
  /** Move the one ticked man a step in his own order: the way without a mouse drag. */
  const nudge = (up: boolean): void => {
    const pid = picked[0]
    const mine = [...rows].sort((a, b) => tierSlot(a.tier) - tierSlot(b.tier) || a.order - b.order)
    const i = mine.findIndex((r) => r.playerId === pid)
    if (i < 0 || !pid) return
    const over = mine[up ? i - 1 : i + 1]
    if (!over) return
    set({ sort: { id: 'mine', desc: false } })
    if (up || over.tier !== mine[i]!.tier) { place(pid, over.tier, over.playerId); return }
    const next = mine[i + 2]
    place(pid, over.tier, next?.tier === over.tier ? next.playerId : undefined)
  }

  const remove = async (playerIds: string[], name?: string): Promise<void> => {
    if (!open || playerIds.length === 0) return
    if (playerIds.length > 5 && !(await askChoice({
      title: `Take ${playerIds.length} names off ${open.name}?`, body: 'Their notes and tags stay with them.', confirmLabel: 'Take them off', cancelLabel: 'Keep them',
    }))) return
    noteRects()
    setTicked(new Set())
    await act({ do: 'remove', listId: open.id, playerIds }, { say: `${name ?? (playerIds.length === 1 ? 'He is' : `${playerIds.length} names are`)}${name ? ' is' : ''} off ${open.name}.`, wide: true })
  }

  const start = async (purpose: 'draft' | 'trade' | 'freeAgents' | 'custom', playerIds: string[] = [], openIt = true): Promise<void> => {
    let name: string | null = null
    if (purpose === 'custom') {
      name = await askText({ title: 'Name the list', body: 'It can be for anything: a position, a trip, a hunch.', confirmLabel: 'Start it', cancelLabel: 'Never mind', input: { placeholder: 'Goalies to ask about' } })
      if (!name) return
    }
    const r = await act({ do: 'create', purpose, playerIds, ...(name ? { name } : {}) })
    if (r.ok && r.listId && openIt) go(r.listId)
  }

  const copy = async (): Promise<void> => {
    const list = tickedRows.length > 0 ? rows.filter((r) => ticked.has(r.playerId)) : rows
    try {
      await navigator.clipboard.writeText(listCsv(list, cols, '\t'))
      toast(`${list.length} ${list.length === 1 ? 'row' : 'rows'} copied. Paste into any spreadsheet.`, 'success')
    } catch { toast('The clipboard would not take it. Save it as a file instead.', 'error') }
  }
  const saveFile = async (): Promise<void> => {
    if (!open) return
    const list = tickedRows.length > 0 ? rows.filter((r) => ticked.has(r.playerId)) : rows
    const api = (window as unknown as { hockey?: { lists?: { exportCsv(name: string, csv: string): Promise<string> } } }).hockey?.lists
    if (!api) { toast('Files can only be saved from the game itself.', 'error'); return }
    try {
      const path = await api.exportCsv(open.name, listCsv(list, cols))
      toast(`Saved as ${path.split(/[\\/]/).pop()}, in the lists folder next to your saves.`, 'success')
    } catch (e) { toast(`Could not save the file: ${e instanceof Error ? e.message : String(e)}`, 'error') }
  }

  if (error && !view) return <div className="notice error">{error}</div>
  if (!view) return <div className="muted small" style={{ padding: 12 }}>Opening your lists…</div>

  const rail = (
    <nav className="lists-rail" aria-label="Your lists">
      {view.lists.map((l) => (
        <button key={l.id} type="button" className={`lists-tab${!pins && l.id === listId ? ' is-on' : ''}${l.past ? ' is-past' : ''}`} aria-current={!pins && l.id === listId} onClick={() => go(l.id)}
          onDragOver={(e) => { if (l.purpose !== 'live' && e.dataTransfer.types.includes('text/hm-player')) { e.preventDefault(); e.currentTarget.classList.add('is-over') } }}
          onDragLeave={(e) => e.currentTarget.classList.remove('is-over')}
          onDrop={(e) => {
            e.currentTarget.classList.remove('is-over')
            const pid = e.dataTransfer.getData('text/hm-player')
            if (pid && l.id !== engineId) { e.preventDefault(); void act({ do: 'add', listId: l.id, playerIds: ticked.has(pid) ? picked : [pid] }, { wide: l.id === 'watching' }) }
          }}
          title={l.past ? 'That draft is over. This is how your list did.' : KIND_WORD[l.purpose]}>
          <span className="lists-tab-name">{l.name}</span>
          {l.changed > 0 && !l.past && <span className="lists-new" title={l.purpose === 'live' ? `${l.changed} new since you looked` : `${l.changed} with news since you looked`}>{l.changed}</span>}
          <span className="lists-count">{l.count}</span>
        </button>
      ))}
      <button type="button" className={`lists-tab${pins ? ' is-on' : ''}`} aria-current={pins} onClick={() => go(PINS)} title="Your scouts put these names first. The slots are limited.">
        <span className="lists-tab-name">Pinned for the scouts</span>
        <span className="lists-count">{view.open.pinCount}/{view.open.pinCap}</span>
      </button>
      <MenuButton label="New list" className="btn btn-sm lists-add" items={[
        ...(!view.lists.some((l) => l.purpose === 'draft' && !l.past) ? [{ label: 'Draft class', hint: 'Sorted by the pick he should last to', run: () => { void start('draft') } }] : []),
        ...(!view.lists.some((l) => l.id === 'trade') ? [{ label: 'Trade targets', hint: 'Sorted by who fits and who can be had', run: () => { void start('trade') } }] : []),
        ...(!view.lists.some((l) => l.id === 'freeAgents') ? [{ label: 'Free agents', hint: 'What they ask, and how they feel about us', run: () => { void start('freeAgents') } }] : []),
        { label: 'Your own…', hint: 'Any name, any players', run: () => { void start('custom') } },
      ]} />
      <p className="lists-tip">Set filters in Search and keep them as a live list: it fills itself.</p>
    </nav>
  )

  if (pins) return <div className="lists-hub">{rail}<div className="lists-main lists-pins"><PinsPane /></div></div>
  if (!open) return <div className="lists-hub">{rail}<div className="lists-main"><div className="muted small" style={{ padding: 12 }}>Opening the list…</div></div></div>

  const nothing = open.rows.length === 0 && open.gone.length === 0
  const offers = open.offers.filter((o) => !waved.includes(o.name))
  const tip = open.suggestions[0]
  const drop = open.id === 'watching' ? open.rows.filter((r) => r.triage === 'drop') : []
  const n = filterCount(state.filters)

  return (
    <div className="lists-hub">
      {rail}
      <div className="lists-main">
        <header className="lists-head">
          <div className="lists-title">
            <h2>{open.name}</h2>
            <span className="muted small" data-testid="watching-since">
              {open.record ? KIND_WORD[open.purpose]
                : live ? <>{(open.total ?? open.rows.length).toLocaleString('en-US')} match{open.changedCount > 0 ? <>, <b>{open.changedCount}</b> new since you looked{open.lastLookedDate ? ` on ${fmtDate(open.lastLookedDate)}` : ''}</> : ', nobody new since you looked'}{(open.total ?? 0) > open.rows.length ? `. Showing the first ${open.rows.length}` : ''}</>
                  : nothing ? KIND_WORD[open.purpose]
                    : open.changedCount > 0
                      ? <><b>{open.changedCount}</b> {open.changedCount === 1 ? 'name has' : 'names have'} news since {open.lastLookedDate ? `you looked on ${fmtDate(open.lastLookedDate)}` : 'you added them'}</>
                      : <>Nothing new since {open.lastLookedDate ? `you looked on ${fmtDate(open.lastLookedDate)}` : 'you added them'}</>}
            </span>
          </div>
          <div className="lists-tools">
            {!nothing && !open.record && (
              <button type="button" className="btn btn-sm btn-primary" disabled={open.changedCount === 0} onClick={() => { void act({ do: 'seen', listId: open.id }, { say: 'Marked seen. The list measures from today.', wide: true }) }}>Mark all seen</button>
            )}
            {!nothing && !live && !open.record && (
              <button type="button" className="btn btn-sm" title="Your staff put the list in tiers and give a reason for each name. You decide what sticks." onClick={() => {
                const p = proposeSort(open.rows, open.purpose)
                if (p.moves.length === 0) toast('The staff would leave it as it is.', 'info')
                else setDialog({ moves: p.moves, order: p.order })
              }}>Sort for me</button>
            )}
            <MenuButton label="More" className="btn btn-sm btn-ghost" align="right" items={[
              { label: 'Choose columns…', run: () => setDialog('columns') },
              { label: 'Copy for a spreadsheet', run: () => { void copy() } },
              { label: 'Save as a CSV file', hint: 'Goes in your saves folder', run: () => { void saveFile() } },
              ...(open.id !== 'watching' ? [
                { label: 'History', run: () => setDialog('history') },
                { label: 'Rename…', run: () => { void askText({ title: `Rename ${open.name}`, body: '', confirmLabel: 'Rename', cancelLabel: 'Keep it', input: { initial: open.name } }).then((name) => { if (name) void act({ do: 'rename', listId: open.id, name }) }) } },
                { label: 'Delete the list…', danger: true, run: () => { void askChoice({ title: `Delete ${open.name}?`, body: 'The list goes, with its tiers and history. The players, your notes and your tags stay.', confirmLabel: 'Delete it', cancelLabel: 'Keep it', danger: true }).then(async (ok) => { if (ok) { await act({ do: 'delete', listId: open.id }); go('watching') } }) } },
              ] : [
                { label: open.weeklyMail ? 'Stop the weekly inbox line' : 'Weekly inbox line', hint: 'One line when something big moves on this list', run: () => { void client.setWatchingMail(!open.weeklyMail).then(() => { toast(open.weeklyMail ? 'No more weekly line.' : 'A line a week, only when something big moved.', 'success'); bumpRefresh() }) } },
              ]),
            ]} />
          </div>
        </header>

        {undo && undo.listId === open.id && (
          <div className="lists-strip is-good">
            <span>Sorted the way the staff see it.</span>
            <button type="button" className="btn btn-sm" onClick={() => { noteRects(); setWhy(new Map()); void act({ do: 'arrange', listId: undo.listId, order: undo.order, logText: 'Sort undone' }, { say: 'Back the way you had it.' }); setUndo(null) }}>Undo</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setUndo(null); setWhy(new Map()) }}>Keep it</button>
          </div>
        )}

        {offers.length > 0 && !undo && (
          <div className="lists-strip">
            {offers.slice(0, 1).map((o) => (
              <div key={o.name} className="lists-offer">
                <span>{o.text}.</span>
                <button type="button" className="btn btn-sm" onClick={() => { void start(o.purpose, o.playerIds) }}>{view.lists.some((l) => l.purpose === o.purpose && !l.past) ? `Add ${o.playerIds.length === 1 ? 'him' : 'them'} to ${o.name}` : `Make a ${o.name} list`}</button>
                <button type="button" className="btn btn-sm btn-ghost" title="Do not offer this one again" onClick={() => setWaved(waveOffer(safeStorage(), career, o.name))}>No thanks</button>
              </div>
            ))}
          </div>
        )}
        {tip && !undo && (
          <div className="lists-strip">
            <span className="lists-grow"><b>{tip.by}</b> would add <PlayerLink playerId={tip.playerId} name={tip.name} /> ({tip.position}). {tip.why}</span>
            <button type="button" className="btn btn-sm" onClick={() => { void act({ do: 'add', listId: open.id, playerIds: [tip.playerId], by: tip.by, why: tip.why }) }}>Add him</button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => { void act({ do: 'wave', listId: open.id, playerId: tip.playerId }, { quiet: true }) }}>No thanks</button>
          </div>
        )}

        {open.record ? <RecordTable open={open} /> : nothing ? <Empty open={open} /> : (
          <>
            {open.summary.length > 0 && state.sort.id === 'news-first' && n === 0 && (
              <section className="lists-news" aria-label="What changed">
                {open.summary.map((s) => (
                  <div key={`${s.playerId}-${s.text}`} title={`${s.name}: ${s.text}`}>
                    <span className="lists-dot" style={{ background: TONE[s.tone] }} /><PlayerLink playerId={s.playerId} name={s.name} /> <span className="muted">{s.text}</span>
                  </div>
                ))}
              </section>
            )}
            {picked.length > 0 ? (
              <div className="lists-bar is-bulk" role="toolbar" aria-label="With the ticked names">
                <b>{picked.length} ticked</b>
                {!live && TIERS.map((t) => <button key={t.tier} type="button" className="btn btn-sm" onClick={() => move(picked, t.tier)}>{t.tier === 0 ? 'No tier' : t.name}</button>)}
                {!live && picked.length === 1 && <><button type="button" className="btn btn-sm btn-ghost" title="Up one in your order" onClick={() => nudge(true)}>Up</button><button type="button" className="btn btn-sm btn-ghost" title="Down one in your order" onClick={() => nudge(false)}>Down</button></>}
                <button type="button" className="btn btn-sm" onClick={() => setDialog({ mark: picked })}>{picked.length === 1 ? 'Note and tags…' : 'Tag…'}</button>
                <button type="button" className="btn btn-sm" disabled={picked.length < 2 || picked.length > 4} title={picked.length > 4 ? 'Four at most' : 'Tick two to four'} onClick={() => setDialog('compare')}>Compare</button>
                <MenuButton label="Add to" className="btn btn-sm" items={view.lists.filter((l) => l.id !== open.id && l.purpose !== 'live' && !l.past).map((l) => ({ label: l.name, run: () => { void act({ do: 'add', listId: l.id, playerIds: picked }, { wide: true, ...(l.id === 'watching' ? { say: `${picked.length === 1 ? 'He is' : `${picked.length} names are`} on Watching.` } : {}) }) } }))
                  .concat([{ label: 'A new list…', run: () => { void start('custom', picked, false) } }])} />
                <button type="button" className="btn btn-sm" title="Your scouts put pinned names first" onClick={() => { void act({ do: 'pin', playerIds: picked, on: !tickedRows.every((r) => r.pinned) }, { wide: true }) }}>{tickedRows.every((r) => r.pinned) ? 'Unpin' : 'Pin for scouts'}</button>
                {!live && <button type="button" className="btn btn-sm" onClick={() => { void remove(picked, tickedRows.length === 1 ? tickedRows[0]!.name : undefined) }}>Take off</button>}
                <button type="button" className="btn btn-sm btn-ghost lists-push" onClick={() => setTicked(new Set())}>Clear</button>
              </div>
            ) : (
              <FiltersRow filters={state.filters} onChange={setFilters} open={state.filtersOpen} onToggle={() => set({ filtersOpen: !state.filtersOpen })} tags={view.tags} columns={cols}
                left={n > 0 ? `${rows.length} of ${open.rows.length}` : ''}
                right={<>
                  {drop.length > 0 && n === 0 && (
                    <button type="button" className="btn btn-sm btn-ghost" onClick={() => { void askChoice({
                      title: `Clear ${drop.length} ${drop.length === 1 ? 'name' : 'names'}?`,
                      body: drop.slice(0, 6).map((r) => `${r.name}: ${r.triageWhy}`).join('\n') + (drop.length > 6 ? `\nand ${drop.length - 6} more` : ''),
                      confirmLabel: 'Clear them', cancelLabel: 'Keep them',
                    }).then((ok) => { if (ok) { noteRects(); void act({ do: 'remove', listId: open.id, playerIds: ids(drop) }, { say: `${drop.length} off your list.`, wide: true }) } }) }}>Clear the “probably drop” pile ({drop.length})</button>
                  )}
                  <span className="lists-order" role="group" aria-label="Order">
                    <button type="button" className={`chip${state.sort.id === 'news-first' ? ' chip-accent' : ''}`} aria-pressed={state.sort.id === 'news-first'} title="Changed names first, the ones worth a look on top" onClick={() => set({ sort: { id: 'news-first', desc: true } })}>News first</button>
                    {!live && <button type="button" className={`chip${state.sort.id === 'mine' ? ' chip-accent' : ''}`} aria-pressed={state.sort.id === 'mine'} title="Your tiers, in your order. Drag a row to move it" onClick={() => set({ sort: { id: 'mine', desc: false } })}>My tiers</button>}
                  </span>
                </>} />
            )}
            <ListTable key={open.id} open={open} rows={rows} cols={cols} state={state} set={set} body={body} ticked={ticked} setTicked={setTicked} tiered={tiered} why={why}
              onSeen={(pid) => { void act({ do: 'seen', listId: open.id, playerIds: [pid] }, { quiet: true }) }}
              onRemove={(r) => { void remove([r.playerId], r.name) }} onMark={(pid) => setDialog({ mark: [pid] })} onPlace={place} onTier={move}
              onRestore={(pid, name) => { void act({ do: 'restore', listId: open.id, playerId: pid }, { say: `${name} is back on ${open.name}.`, wide: true }) }}
              onForget={(pids) => { void act({ do: 'remove', listId: open.id, playerIds: pids }, { quiet: true }) }} onClearFilters={() => set({ filters: NO_FILTERS })} />
          </>
        )}
      </div>

      {dialog === 'columns' && <ColumnsDialog rows={open.rows} kind={open.purpose} chosen={cols} onClose={() => setDialog(null)}
        onChange={(next) => { storeColumns(safeStorage(), career, engineId, next); setColTick((x) => x + 1) }} />}
      {dialog === 'history' && <HistoryDialog name={open.name} log={open.log} onClose={() => setDialog(null)} />}
      {dialog === 'compare' && <CompareDialog playerIds={picked} onClose={() => setDialog(null)} />}
      {dialog && typeof dialog === 'object' && 'mark' in dialog && (
        <MarkDialog rows={open.rows.filter((r) => dialog.mark.includes(r.playerId))} tags={view.tags} onClose={() => setDialog(null)} act={(a) => { void act(a, { quiet: true }) }} />
      )}
      {dialog && typeof dialog === 'object' && 'moves' in dialog && (
        <SortDialog moves={dialog.moves} onClose={() => setDialog(null)} onAccept={(taken) => {
          setDialog(null)
          const yes = new Set(taken.map((m) => m.playerId))
          const now = new Map(open.rows.map((r) => [r.playerId, r.tier]))
          const all = taken.length === dialog.moves.length
          void arrange(dialog.order.map((o) => ({ playerId: o.playerId, tier: yes.has(o.playerId) ? o.tier : now.get(o.playerId) ?? 0 })),
            all ? 'Sorted by the staff' : `Took ${taken.length} of the staff's ${dialog.moves.length} moves`, new Map(taken.map((m) => [m.playerId, m.reason])))
        }} />
      )}
    </div>
  )
}

/** Tier 1, Tier 2, Maybe, then the names not sorted yet. */
const tierSlot = (t: Tier): number => (t === 0 ? 4 : t)

/* ── the table ── */

interface TableProps {
  open: Open; rows: ListRow[]; cols: readonly string[]; state: Kept; set: (p: Partial<Kept>) => void; body: React.RefObject<HTMLDivElement>
  ticked: ReadonlySet<string>; setTicked: (s: ReadonlySet<string>) => void; tiered: boolean; why: ReadonlyMap<string, string>
  onSeen: (pid: string) => void; onRemove: (r: ListRow) => void; onMark: (pid: string) => void; onPlace: (pid: string, tier: Tier, before?: string) => void
  onTier: (pids: string[], tier: Tier) => void; onRestore: (pid: string, name: string) => void; onForget: (pids: string[]) => void; onClearFilters: () => void
}

function ListTable(p: TableProps): JSX.Element {
  const { open, rows, state, set, body, ticked } = p
  const columns = useMemo(() => p.cols.flatMap((id): ListColumn[] => { const c = listColumn(id); return c ? [c] : [] }), [p.cols])
  const grouped = state.sort.id === 'mine' && open.purpose !== 'live'
  const lastTick = useRef<string | null>(null)
  const [dragging, setDragging] = useState(false)

  // Coming back lands where he was.
  useEffect(() => {
    const el = body.current
    if (el && state.scroll > 0) el.scrollTop = state.scroll
  }, [])

  const list = grouped ? [...rows].sort((a, b) => tierSlot(a.tier) - tierSlot(b.tier) || a.order - b.order) : rows
  const shown = list.slice(0, state.shown)
  const width = columns.length + 3

  const tick = (pid: string, shift: boolean): void => {
    const next = new Set(ticked)
    const from = shift && lastTick.current ? list.findIndex((r) => r.playerId === lastTick.current) : -1
    const to = list.findIndex((r) => r.playerId === pid)
    if (from >= 0 && to >= 0) for (let i = Math.min(from, to); i <= Math.max(from, to); i++) next.add(list[i]!.playerId)
    else if (next.has(pid)) next.delete(pid)
    else next.add(pid)
    lastTick.current = pid
    p.setTicked(next)
  }
  const head = (id: string, label: string, title: string, num?: boolean, asc?: boolean): JSX.Element => {
    const on = state.sort.id === id
    return (
      <th key={id} className={`sortable${num ? ' num' : ''}`} title={title} aria-sort={on ? (state.sort.desc ? 'descending' : 'ascending') : 'none'}>
        <button type="button" onClick={() => set({ sort: on ? { id, desc: !state.sort.desc } : { id, desc: !asc }, shown: PAGE })}>{label}{on ? (state.sort.desc ? ' ▾' : ' ▴') : ''}</button>
      </th>
    )
  }
  const dropOn = (tier: Tier, before?: string) => ({
    onDragOver: (e: React.DragEvent<HTMLElement>): void => { if (e.dataTransfer.types.includes('text/hm-player')) { e.preventDefault(); e.currentTarget.classList.add('is-over') } },
    onDragLeave: (e: React.DragEvent<HTMLElement>): void => e.currentTarget.classList.remove('is-over'),
    onDrop: (e: React.DragEvent<HTMLElement>): void => {
      e.preventDefault(); e.currentTarget.classList.remove('is-over'); setDragging(false)
      const pid = e.dataTransfer.getData('text/hm-player')
      if (!pid) return
      if (ticked.has(pid) && ticked.size > 1) p.onTier([...ticked], tier)
      else p.onPlace(pid, tier, before)
    },
  })

  const line = (r: ListRow): JSX.Element => {
    const changed = r.changes.length > 0
    const reason = p.why.get(r.playerId)
    return (
      <tr key={r.playerId} data-pid={r.playerId} data-changed={changed ? '1' : undefined} className={`${changed ? 'is-news' : ''}${ticked.has(r.playerId) ? ' is-ticked' : ''}`}
        style={changed ? { boxShadow: `inset 3px 0 0 ${TONE[r.changes[0]!.tone]}` } : undefined}
        draggable={open.purpose !== 'live'} onDragStart={(e) => { e.dataTransfer.setData('text/hm-player', r.playerId); e.dataTransfer.effectAllowed = 'move'; if (grouped) setTimeout(() => setDragging(true), 0) }} onDragEnd={() => setDragging(false)}
        {...(grouped ? dropOn(r.tier, r.playerId) : {})}>
        <td className="lists-tick"><input type="checkbox" checked={ticked.has(r.playerId)} aria-label={`Tick ${r.name}`} onChange={() => undefined} onClick={(e) => tick(r.playerId, e.shiftKey)} /></td>
        <td className="lists-name">
          <span className="lists-who">
            {r.nationality && <FlagIcon nationality={r.nationality} size={14} />}
            <PlayerLink playerId={r.playerId} name={r.name} />
            {r.tier > 0 && !grouped && <span className="lists-pill" title="Your tier">{r.tier === 3 ? 'Maybe' : `T${r.tier}`}</span>}
            {r.pinned && <span className="lists-pill" title="Your scouts put him first">Pinned</span>}
            {r.onBlock && !p.cols.includes('block') && !r.changes.some((c) => c.kind === 'block') && <span className="lists-pill is-block">On the block</span>}
            {!p.cols.includes('tags') && r.tags.map((t) => <span key={t} className="lists-tag" style={{ '--hue': tagHue(t) } as React.CSSProperties}>{t}</span>)}
          </span>
          {reason && <div className="lists-sub is-reason">{reason}</div>}
          {changed && (
            <div className="lists-sub">
              {r.changes.slice(0, 2).map((c) => <span key={c.kind + c.text} style={{ color: TONE[c.tone] }}>{c.text}</span>)}
              {r.changes.length > 2 && <span className="muted" title={r.changes.slice(2).map((c) => c.text).join('\n')}>and {r.changes.length - 2} more</span>}
            </div>
          )}
          {r.injury && !r.changes.some((c) => c.kind === 'injury') && !p.cols.includes('injury') && <div className="lists-sub" style={{ color: 'var(--danger)' }}>{r.injury}</div>}
          {r.note && !p.cols.includes('note') && <div className="lists-sub lists-notetext" title={r.note}>{r.note}</div>}
          {r.by && !p.cols.includes('why') && <div className="lists-sub muted" title={r.why}>{r.by === 'Your free agent shortlist' ? 'From your free agent shortlist' : `${r.by}'s idea`}</div>}
        </td>
        {columns.map((c) => <td key={c.id} className={c.num ? 'num' : undefined}><Cell c={c} r={r} /></td>)}
        <td className="lists-acts">
          {changed && open.purpose !== 'live' && <button type="button" className="btn btn-ghost btn-sm" title="Mark him seen" aria-label={`Mark ${r.name} seen`} onClick={() => p.onSeen(r.playerId)}>✓</button>}
          <button type="button" className="btn btn-ghost btn-sm" title="Note and tags" aria-label={`Note and tags for ${r.name}`} onClick={() => p.onMark(r.playerId)}>✎</button>
          {open.purpose !== 'live' && <button type="button" className="btn btn-ghost btn-sm" title={`Take him off ${open.name}`} aria-label={`Take ${r.name} off ${open.name}`} onClick={() => p.onRemove(r)}>✕</button>}
        </td>
      </tr>
    )
  }

  const all = rows.length > 0 && rows.every((r) => ticked.has(r.playerId))
  return (
    <div className="table-wrap lists-scroll" ref={body} onScroll={(e) => {
      const el = e.currentTarget
      state.scroll = el.scrollTop
      if (state.shown < list.length && el.scrollTop + el.clientHeight > el.scrollHeight - 500) set({ shown: state.shown + PAGE })
    }}>
      <table className="table lists-table watching-table">
        <thead>
          <tr>
            <th className="lists-tick"><input type="checkbox" checked={all} aria-label="Tick every name shown" onChange={() => p.setTicked(all ? new Set() : new Set(rows.map((r) => r.playerId)))} /></th>
            {head('name', 'Player', 'Sort by name', false, true)}
            {columns.map((c) => head(c.id, c.label, c.long, c.num, c.asc))}
            <th />
          </tr>
        </thead>
        {grouped ? TIERS.map((t) => {
          const men = shown.filter((r) => r.tier === t.tier)
          const total = list.filter((r) => r.tier === t.tier).length
          // An empty tier shows while there is something to drop in it.
          if (total === 0 && !dragging && (t.tier === 0 || p.tiered)) return null
          if (total === 0 && t.tier === 0) return null
          return (
            <tbody key={t.tier}>
              <tr className="lists-tier" {...dropOn(t.tier)}><td colSpan={width + 1}>{t.name} <span className="muted">{total > 0 ? total : 'Drag a name here'}</span></td></tr>
              {men.map(line)}
            </tbody>
          )
        }) : <tbody>{shown.map(line)}</tbody>}
      </table>
      {rows.length === 0 && open.rows.length > 0 && (
        <div className="lists-none">Nobody on this list fits those filters. <button type="button" className="btn btn-sm" onClick={p.onClearFilters}>Clear the filters</button></div>
      )}
      {open.gone.length > 0 && (
        <details className="lists-gone" data-testid="watching-gone">
          <summary>Gone ({open.gone.length}){open.gone.some((g) => !g.folded) ? `, ${open.gone.filter((g) => !g.folded).length} since you looked` : ''}</summary>
          <table className="table">
            <tbody>
              {open.gone.map((g) => (
                <tr key={g.playerId} className={g.folded ? 'is-folded' : ''}>
                  <td><PlayerLink playerId={g.playerId} name={g.name} /> <span className="muted small">{g.position}, {g.age}</span></td>
                  <td className="small">{g.why}</td>
                  <td className="lists-acts">
                    {g.canRestore && g.folded && <button type="button" className="btn btn-ghost btn-sm" onClick={() => p.onRestore(g.playerId, g.name)}>Keep him on</button>}
                    <button type="button" className="btn btn-ghost btn-sm" title="Take him off for good" aria-label={`Take ${g.name} off for good`} onClick={() => p.onForget([g.playerId])}>✕</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {open.gone.length > 1 && <button type="button" className="btn btn-sm btn-ghost" onClick={() => p.onForget(open.gone.map((g) => g.playerId))}>Clear them all</button>}
        </details>
      )}
    </div>
  )
}

const rangeTitle = (what: string, lo: number | undefined, hi: number | undefined, mid: number): string =>
  lo !== undefined && hi !== undefined && hi > lo ? `${what}: we say ${mid} stars, somewhere between ${lo} and ${hi}` : `${what}: ${mid} stars`

function Cell({ c, r }: { c: ListColumn; r: ListRow }): JSX.Element | null {
  if (c.id === 'now' || c.id === 'ceiling') {
    const now = c.id === 'now'
    const v = now ? r.currentStars : r.potentialStars
    if (v === null) return <StarRating value={0} unknown kind={now ? 'ability' : 'potential'} title="No read on him yet" />
    // Solid to the low end of the read, striped to the high end, as on his profile.
    const lo = (now ? r.curLo : r.potLo) ?? v
    const hi = (now ? r.curHi : r.potHi) ?? v
    return <StarRating value={lo} kind={now ? 'ability' : 'potential'} {...(hi > lo ? { hi } : {})} title={rangeTitle(now ? 'Today' : 'Ceiling', lo, hi, v)} />
  }
  if (c.id === 'form' || c.id === 'readTrend') {
    const data = c.id === 'form' ? r.form : r.readTrend
    return data?.length ? <span title={c.text(r)}><Sparkline data={data} width={64} height={18} color="var(--cyan)" /></span> : <span className="muted">–</span>
  }
  const text = c.text(r)
  if (!text) return <span className="muted">–</span>
  if (c.id === 'triage') return <span className={`lists-tri is-${r.triage}`} title={r.triageWhy}>{text}</span>
  if (c.id === 'tags') return <span className="lists-who">{r.tags.map((t) => <span key={t} className="lists-tag" style={{ '--hue': tagHue(t) } as React.CSSProperties}>{t}</span>)}</span>
  if (c.id === 'report') return <span title={`${r.report!.scout}, ${fmtDate(r.report!.date)}`}>{text}</span>
  if (['note', 'why', 'news', 'clubWants', 'block'].includes(c.id)) return <span className="lists-clip" title={text}>{text}</span>
  return <>{text}</>
}

/* ── the rest ── */

function Empty({ open }: { open: Open }): JSX.Element {
  const say: Record<ListKind, JSX.Element> = {
    watching: <>Right-click any player and choose <b>Watch him</b>, or hit <b>Watch</b> on his profile. There is no limit and it costs your scouts nothing. Come back whenever you like: the list opens on what changed since you last looked.</>,
    draft: <>Right-click a prospect and choose <b>Add to list</b>. Each kid shows where our scouts have him, where the public has him, and which of our picks he should last to.</>,
    trade: <>Right-click a player on another club and choose <b>Add to list</b>. The list shows which hole he fills, what his club is doing, and what it wants back.</>,
    freeAgents: <>Right-click a player and choose <b>Add to list</b>, or star him on the free agent screen. The list shows what he asks, how his camp feels about us, and who else is in.</>,
    custom: <>Right-click any player and choose <b>Add to list</b>, or tick names on another list and send them here.</>,
    live: <>Nobody fits this search today. The moment somebody does, he shows up here.</>,
  }
  return <div className="lists-empty"><b>{open.purpose === 'live' ? 'No matches yet.' : 'Nobody on it yet.'}</b> {say[open.purpose]}</div>
}

/** A past draft's list: what became of it. */
function RecordTable({ open }: { open: Open }): JSX.Element {
  const r = open.record!
  return (
    <>
      <div className="lists-strip"><span>{r.line}</span></div>
      <div className="table-wrap lists-scroll">
        <table className="table lists-table">
          <thead><tr><th className="num">Pick</th><th>Player</th><th>Your tier</th><th>Drafted by</th></tr></thead>
          <tbody>
            {r.rows.map((x) => (
              <tr key={x.playerId} className={x.ours ? 'is-user' : ''}>
                <td className="num">{x.pick ?? '–'}</td>
                <td><PlayerLink playerId={x.playerId} name={x.name} /></td>
                <td className="muted">{x.tier === 0 ? '–' : x.tier === 3 ? 'Maybe' : `Tier ${x.tier}`}</td>
                <td>{x.pick === undefined ? <span className="muted">Not drafted</span> : x.ours ? 'Us' : x.club ?? 'Another club'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

/** The capped pins, with how each read is coming along. Loaded only when opened: it needs the whole department. */
function PinsPane(): JSX.Element {
  const client = useClient()
  const version = useUiStore((s) => s.version)
  const [data, setData] = useState<ScoutingView | null>(null)
  useEffect(() => {
    let on = true
    void client.getScouting().then((r) => { if (on && r.type === 'scouting') setData(r.scouting) })
    return () => { on = false }
  }, [client, version])
  if (!data) return <div className="muted small" style={{ padding: 12 }}>Asking the scouts…</div>
  const then = (r: { type: string; message?: string }): void => { if (r.type === 'error') toast(r.message ?? 'That did not go through.', 'error'); else bumpRefresh() }
  return <WatchListPanel data={data} onUnwatch={(pid) => { void client.toggleWatchPlayer(pid).then((r) => then(r as never)) }} onNote={(pid, note) => { void client.setWatchNote(pid, note).then((r) => then(r as never)) }} />
}
