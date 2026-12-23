/**
 * The Lists screen's small windows: columns, compare, notes and tags, the
 * staff's sort, history, the filter row and a plain menu button.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { PROFILE_ATTRIBUTE_GROUPS } from '@engine/career/profileAttributes'
import type { ListAct, ListMoveView, ListRow, PlayerListsView } from '../../../worker/protocol'
import { fmtDate } from '../../components/format'
import { PlayerLink } from '../../components/NavContext'
import { useClient } from '../../hooks/useSim'
import {
  DEFAULT_COLUMNS, deleteColumnSet, filterCount, isNumberColumn, listColumn, LIST_COLUMNS, loadColumnSets, NO_FILTERS, scoutColumns, storeColumnSet, tagHue,
  type ColGroup, type ListFilters, type ListKind, type ListRule,
} from '../../lib/listColumns'
import { safeStorage } from '../ScoutingScreen'

export function Modal(p: { title: string; onClose: () => void; children: ReactNode; foot?: ReactNode; wide?: boolean }): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    box.current?.focus()
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); p.onClose() } }
    window.addEventListener('keydown', key, true)
    return () => { window.removeEventListener('keydown', key, true); back?.focus?.() }
  }, [])
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) p.onClose() }}>
      <div className={`modal lists-modal${p.wide ? ' is-wide' : ''}`} role="dialog" aria-modal="true" aria-label={p.title} tabIndex={-1} ref={box}>
        <div className="modal-head"><h3 className="modal-title">{p.title}</h3><button type="button" className="modal-close" aria-label="Close" onClick={p.onClose}>×</button></div>
        <div className="lists-modal-body">{p.children}</div>
        {p.foot && <div className="lists-modal-foot">{p.foot}</div>}
      </div>
    </div>
  )
}

/** A button with a short menu under it. */
export function MenuButton(p: { label: string; className: string; align?: 'left' | 'right'; items: Array<{ label: string; hint?: string; danger?: boolean; run: () => void }> }): JSX.Element {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: MouseEvent): void => { if (!wrap.current?.contains(e.target as Node)) setOpen(false) }
    window.addEventListener('mousedown', out)
    wrap.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    return () => window.removeEventListener('mousedown', out)
  }, [open])
  return (
    <span className="lists-menu" ref={wrap} onKeyDown={(e) => {
      if (!open) return
      const items = [...(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]
      const i = items.indexOf(document.activeElement as HTMLElement)
      if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); wrap.current?.querySelector('button')?.focus() }
      else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus() }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus() }
    }}>
      <button type="button" className={p.className} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>{p.label} ▾</button>
      {open && (
        <div className={`lists-pop is-${p.align ?? 'left'}`} role="menu">
          {p.items.map((it) => (
            <button key={it.label} type="button" role="menuitem" className={it.danger ? 'is-danger' : ''} onClick={() => { setOpen(false); it.run() }}>
              {it.label}{it.hint && <small>{it.hint}</small>}
            </button>
          ))}
        </div>
      )}
    </span>
  )
}

/* ── filters ── */

export function FiltersRow(p: {
  filters: ListFilters; onChange: (f: Partial<ListFilters>) => void; open: boolean; onToggle: () => void; tags: readonly string[]; columns: readonly string[]; left: string; right: ReactNode
}): JSX.Element {
  const f = p.filters
  const n = filterCount(f)
  const rule = (i: number, patch: Partial<ListRule>): void => p.onChange({ rules: f.rules.map((r, k) => (k === i ? { ...r, ...patch } : r)) })
  return (
    <div className="lists-filters">
      <div className="lists-bar">
        <input className="input" type="search" value={f.text} placeholder="Find a name, note or tag" aria-label="Find a name, note or tag" onChange={(e) => p.onChange({ text: e.target.value })} />
        {(['F', 'D', 'G'] as const).map((g) => (
          <button key={g} type="button" className={`chip${f.positions.includes(g) ? ' chip-accent' : ''}`} aria-pressed={f.positions.includes(g)} title={{ F: 'Forwards', D: 'Defence', G: 'Goalies' }[g]}
            onClick={() => p.onChange({ positions: f.positions.includes(g) ? f.positions.filter((x) => x !== g) : [...f.positions, g] })}>{g}</button>
        ))}
        <button type="button" className="btn btn-sm btn-ghost" aria-expanded={p.open} onClick={p.onToggle}>{p.open ? 'Fewer filters' : 'Filters'}{n > 0 ? ` (${n})` : ''}</button>
        {n > 0 && <><span className="muted small">{p.left}</span><button type="button" className="btn btn-sm btn-ghost" onClick={() => p.onChange(NO_FILTERS)}>Clear</button></>}
        <span className="lists-push lists-right">{p.right}</span>
      </div>
      {p.open && (
        <div className="lists-bar is-sub">
          <button type="button" className={`chip${f.newsOnly ? ' chip-accent' : ''}`} aria-pressed={f.newsOnly} onClick={() => p.onChange({ newsOnly: !f.newsOnly })}>With news</button>
          {p.tags.map((t) => <button key={t} type="button" className="lists-tag is-button" aria-pressed={f.tag === t} style={{ '--hue': tagHue(t) } as React.CSSProperties} onClick={() => p.onChange({ tag: f.tag === t ? '' : t })}>{t}</button>)}
          {f.rules.map((r, i) => (
            <span key={i} className="lists-rule">
              <select className="select" value={r.col} aria-label="Column" onChange={(e) => rule(i, { col: e.target.value, op: isNumberColumn(e.target.value) ? 'gte' : 'has', value: '' })}>
                {ruleGroups(p.columns).map((g) => <optgroup key={g.name} label={g.name}>{g.ids.map((id) => <option key={id} value={id}>{listColumn(id)!.long}</option>)}</optgroup>)}
              </select>
              <select className="select" value={r.op} aria-label="Rule" onChange={(e) => rule(i, { op: e.target.value as ListRule['op'] })}>
                {isNumberColumn(r.col) && <><option value="gte">at least</option><option value="lte">at most</option></>}
                <option value="has">contains</option>
              </select>
              <input className="input" value={r.value} aria-label="Value" placeholder={r.col === 'capHit' ? '$M' : ''} onChange={(e) => rule(i, { value: e.target.value })} />
              <button type="button" className="btn btn-sm btn-ghost" aria-label="Remove this rule" onClick={() => p.onChange({ rules: f.rules.filter((_, k) => k !== i) })}>✕</button>
            </span>
          ))}
          <button type="button" className="btn btn-sm" onClick={() => p.onChange({ rules: [...f.rules, { col: 'age', op: 'lte', value: '' }] })}>Add a rule</button>
        </div>
      )}
    </div>
  )
}

/** Columns a rule can use: the ones on screen first, then the rest by group. */
function ruleGroups(shown: readonly string[]): Array<{ name: string; ids: string[] }> {
  const usable = LIST_COLUMNS.filter((c) => !['form', 'readTrend', 'season', 'nowRange', 'ceilingRange', 'triage', 'news', 'added'].includes(c.id))
  const first = shown.filter((id) => id.startsWith('scout:') || usable.some((c) => c.id === id))
  const names = [...new Set(usable.map((c) => c.group))]
  return [{ name: 'On this list', ids: [...new Set(['age', ...first])] }, ...names.map((g) => ({ name: g, ids: usable.filter((c) => c.group === g && c.id !== 'age' && !first.includes(c.id)).map((c) => c.id) }))].filter((g) => g.ids.length > 0)
}

/* ── columns ── */

const GROUPS: ColGroup[] = ['Player', 'Our read', 'Season', 'Contract', 'Draft', 'Scouts', 'Trade', 'Free agency', 'This list']

export function ColumnsDialog(p: { rows: readonly ListRow[]; kind: ListKind; chosen: readonly string[]; onChange: (ids: string[]) => void; onClose: () => void }): JSX.Element {
  const [sets, setSets] = useState(() => loadColumnSets(safeStorage()))
  const [name, setName] = useState('')
  const scouts = useMemo(() => {
    const now = scoutColumns(p.rows)
    return [...now, ...p.chosen.filter((id) => id.startsWith('scout:') && !now.some((c) => c.id === id)).map((id) => listColumn(id)!)]
  }, [p.rows, p.chosen])
  const flip = (id: string): void => p.onChange(p.chosen.includes(id) ? p.chosen.filter((x) => x !== id) : [...p.chosen, id])
  const shift = (i: number, by: number): void => {
    const next = [...p.chosen]
    const [x] = next.splice(i, 1)
    next.splice(i + by, 0, x!)
    p.onChange(next)
  }
  const box = (id: string, label: string): JSX.Element => <label key={id}><input type="checkbox" checked={p.chosen.includes(id)} onChange={() => flip(id)} /> {label}</label>
  const save = (): void => { if (name.trim()) { setSets(storeColumnSet(safeStorage(), { name: name.trim().slice(0, 40), columns: [...p.chosen] })); setName('') } }
  return (
    <Modal title="Columns" onClose={p.onClose} wide foot={<>
      <input className="input" value={name} placeholder="Name this set of columns" aria-label="Name this set of columns" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save() }} />
      <button type="button" className="btn btn-sm" disabled={!name.trim()} onClick={save}>Save the set</button>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => p.onChange([...DEFAULT_COLUMNS[p.kind]])}>Back to the usual ones</button>
      <button type="button" className="btn btn-sm btn-primary lists-push" onClick={p.onClose}>Done</button>
    </>}>
      {sets.length > 0 && (
        <div className="lists-bar">
          <span className="muted small">Your sets</span>
          {sets.map((s) => <span key={s.name} className="lists-set"><button type="button" className="chip" onClick={() => p.onChange(s.columns.filter((id) => listColumn(id)))}>{s.name}</button><button type="button" className="btn btn-ghost btn-sm" aria-label={`Delete the set ${s.name}`} title="Delete this set" onClick={() => setSets(deleteColumnSet(safeStorage(), s.name))}>✕</button></span>)}
        </div>
      )}
      <div className="lists-chosen" aria-label="Shown, left to right">
        {p.chosen.map((id, i) => {
          const c = listColumn(id)
          return c && (
            <span key={id} className="lists-set">
              <button type="button" className="btn btn-ghost btn-sm" disabled={i === 0} aria-label={`Move ${c.long} left`} onClick={() => shift(i, -1)}>◂</button>
              <b title={c.long}>{c.label}</b>
              <button type="button" className="btn btn-ghost btn-sm" disabled={i === p.chosen.length - 1} aria-label={`Move ${c.long} right`} onClick={() => shift(i, 1)}>▸</button>
              <button type="button" className="btn btn-ghost btn-sm" aria-label={`Hide ${c.long}`} onClick={() => flip(id)}>✕</button>
            </span>
          )
        })}
      </div>
      <div className="lists-cols">
        {GROUPS.map((g) => {
          const cs = g === 'Scouts' ? scouts : LIST_COLUMNS.filter((c) => c.group === g)
          return cs.length > 0 && <fieldset key={g}><legend>{g === 'Scouts' ? 'Each scout\'s ranking' : g}</legend>{cs.map((c) => box(c.id, c.long))}</fieldset>
        })}
        {PROFILE_ATTRIBUTE_GROUPS.map((g) => <fieldset key={g.name}><legend>{g.name}</legend>{g.attributes.map(([key, label]) => box(`attr:${key}`, label))}</fieldset>)}
      </div>
    </Modal>
  )
}

/* ── the staff's sort ── */

const TIER_WORD = ['No tier', 'Tier 1', 'Tier 2', 'Maybe'] as const

export function SortDialog(p: { moves: ListMoveView[]; onClose: () => void; onAccept: (taken: ListMoveView[]) => void }): JSX.Element {
  const [no, setNo] = useState<ReadonlySet<string>>(new Set())
  const taken = p.moves.filter((m) => !no.has(m.playerId))
  return (
    <Modal title="How the staff would sort it" onClose={p.onClose} wide foot={<>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNo(taken.length === 0 ? new Set() : new Set(p.moves.map((m) => m.playerId)))}>{taken.length === 0 ? 'Tick them all' : 'Untick them all'}</button>
      <button type="button" className="btn btn-sm lists-push" onClick={p.onClose}>Leave my list alone</button>
      <button type="button" className="btn btn-sm btn-primary" disabled={taken.length === 0} onClick={() => p.onAccept(taken)}>{taken.length === p.moves.length ? `Take all ${p.moves.length}` : `Take ${taken.length} of ${p.moves.length}`}</button>
    </>}>
      <p className="muted small" style={{ margin: 0 }}>Untick any move you do not want. You can undo the lot afterwards.</p>
      {([1, 2, 3] as const).map((t) => {
        const men = p.moves.filter((m) => m.to === t)
        return men.length > 0 && (
          <section key={t} className="lists-moves">
            <h4>{TIER_WORD[t]} <span className="muted">{men.length}</span></h4>
            {men.map((m) => (
              <label key={m.playerId}>
                <input type="checkbox" checked={!no.has(m.playerId)} onChange={() => { const x = new Set(no); if (!x.delete(m.playerId)) x.add(m.playerId); setNo(x) }} />
                <b>{m.name}</b>{m.from > 0 && <span className="muted small">from {TIER_WORD[m.from]}</span>}<span className="muted">{m.reason}</span>
              </label>
            ))}
          </section>
        )
      })}
    </Modal>
  )
}

/* ── notes and tags ── */

export function MarkDialog(p: { rows: ListRow[]; tags: readonly string[]; act: (a: ListAct) => void; onClose: () => void }): JSX.Element | null {
  const one = p.rows.length === 1 ? p.rows[0]! : null
  const [note, setNote] = useState(one?.note ?? '')
  const [typed, setTyped] = useState('')
  const who = p.rows.map((r) => r.playerId)
  if (p.rows.length === 0) return null
  const has = (t: string): boolean => p.rows.every((r) => r.tags.includes(t))
  const all = [...new Set([...p.tags, ...p.rows.flatMap((r) => r.tags)])].sort()
  const add = (): void => { if (typed.trim()) { p.act({ do: 'tag', playerIds: who, tag: typed, on: true }); setTyped('') } }
  const close = (): void => { if (one && note.trim() !== (one.note ?? '')) p.act({ do: 'note', playerId: one.playerId, note }); p.onClose() }
  return (
    <Modal title={one ? one.name : `Tag ${p.rows.length} names`} onClose={close} foot={<button type="button" className="btn btn-sm btn-primary lists-push" onClick={close}>Done</button>}>
      {one && <textarea className="input" rows={4} maxLength={400} value={note} placeholder="Your note. It follows him to every list he is on." aria-label="Your note" autoFocus onChange={(e) => setNote(e.target.value)} />}
      <div className="lists-bar">
        {all.map((t) => <button key={t} type="button" className="lists-tag is-button" aria-pressed={has(t)} style={{ '--hue': tagHue(t) } as React.CSSProperties} onClick={() => p.act({ do: 'tag', playerIds: who, tag: t, on: !has(t) })}>{t}</button>)}
        <input className="input" value={typed} maxLength={20} placeholder="New tag" aria-label="New tag" onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add() }} />
        <button type="button" className="btn btn-sm" disabled={!typed.trim()} onClick={add}>Add the tag</button>
      </div>
    </Modal>
  )
}

/* ── history ── */

export function HistoryDialog(p: { name: string; log: PlayerListsView['open']['log']; onClose: () => void }): JSX.Element {
  return (
    <Modal title={`${p.name}: history`} onClose={p.onClose}>
      <ol className="lists-log">{p.log.map((l, i) => <li key={i}><span className="muted small">{fmtDate(l.date)}</span> {l.text}</li>)}</ol>
    </Modal>
  )
}

/* ── compare ── */

/** The scouts' range as a bar, with their best guess marked on it. */
function Bar({ v, lo, hi, from, to, best }: { v: number; lo: number; hi: number; from: number; to: number; best: boolean }): JSX.Element {
  const at = (x: number): number => ((x - from) / (to - from)) * 100
  return (
    <span className={`lists-range${best ? ' is-best' : ''}`} title={lo === hi ? `${v}` : `Best guess ${v}, somewhere between ${lo} and ${hi}`}>
      <i style={{ left: `${at(lo)}%`, width: `${Math.max(2, at(hi) - at(lo))}%` }} /><em style={{ left: `${at(v)}%` }} />
    </span>
  )
}

/** Rows of the compare table; `high` says which end is better (0 = no better end). */
const COMPARE: Array<{ title: string; rows: Array<{ id: string; high: 1 | -1 | 0 }> }> = [
  { title: 'Player', rows: [{ id: 'pos', high: 0 }, { id: 'age', high: 0 }, { id: 'club', high: 0 }, { id: 'hand', high: 0 }, { id: 'height', high: 0 }, { id: 'weight', high: 0 }] },
  { title: 'Our read', rows: [{ id: 'now', high: 1 }, { id: 'ceiling', high: 1 }, { id: 'value', high: 1 }, { id: 'read', high: 0 }, { id: 'eyes', high: 0 }] },
  { title: 'Season', rows: [{ id: 'gp', high: 0 }, { id: 'goals', high: 1 }, { id: 'assists', high: 1 }, { id: 'points', high: 1 }, { id: 'ppg', high: 1 }, { id: 'plusMinus', high: 1 }, { id: 'savePct', high: 1 }] },
  { title: 'Contract', rows: [{ id: 'capHit', high: -1 }, { id: 'yearsLeft', high: 0 }, { id: 'expiry', high: 0 }, { id: 'ntc', high: 0 }] },
  { title: 'Draft', rows: [{ id: 'ourRank', high: -1 }, { id: 'publicRank', high: -1 }, { id: 'spread', high: 0 }, { id: 'lastsTo', high: 0 }] },
  { title: 'Getting him', rows: [{ id: 'fits', high: 0 }, { id: 'stance', high: 0 }, { id: 'clubWants', high: 0 }, { id: 'interest', high: 1 }, { id: 'ask', high: -1 }, { id: 'rivals', high: 0 }] },
  ...PROFILE_ATTRIBUTE_GROUPS.map((g) => ({ title: g.name, rows: g.attributes.map(([key]) => ({ id: `attr:${key}`, high: (key === 'height' ? 0 : 1) as 0 | 1 })) })),
]

export function CompareDialog(p: { playerIds: string[]; onClose: () => void }): JSX.Element {
  const client = useClient()
  const [men, setMen] = useState<ListRow[] | null>(null)
  useEffect(() => { void client.getListCompare(p.playerIds).then((r) => { setMen(r.type === 'listCompare' ? r.listCompare : []) }) }, [])
  const skaters = men?.every((m) => m.position !== 'G')
  const goalies = men?.every((m) => m.position === 'G')
  return (
    <Modal title="Side by side" onClose={p.onClose} wide>
      {!men ? <div className="muted small">Pulling the files…</div> : (
        <table className="table lists-compare">
          <thead><tr><th />{men.map((m) => <th key={m.playerId}><PlayerLink playerId={m.playerId} name={m.name} /></th>)}</tr></thead>
          {COMPARE.filter((g) => !(skaters && g.title === 'Goaltending') && !(goalies && ['Technical', 'Defensive'].includes(g.title))).map((g) => {
            const lines = g.rows.map((r) => ({ ...r, c: listColumn(r.id)! })).filter((r) => men.some((m) => r.c.text(m) !== ''))
            return lines.length > 0 && (
              <tbody key={g.title}>
                <tr className="lists-tier"><td colSpan={men.length + 1}>{g.title}</td></tr>
                {lines.map(({ id, high, c }) => {
                  const vals = men.map((m) => c.sort(m))
                  const nums = vals.filter((v): v is number => typeof v === 'number')
                  const top = high === 0 || nums.length < 2 ? null : high === 1 ? Math.max(...nums) : Math.min(...nums)
                  // Everybody level: nobody is best.
                  const clear = top !== null && nums.some((v) => v !== top)
                  return (
                    <tr key={id}>
                      <th scope="row">{c.long}</th>
                      {men.map((m, i) => {
                        const best = clear && vals[i] === top
                        const read = id === 'now' && m.currentStars !== null ? { v: m.currentStars, lo: m.curLo!, hi: m.curHi!, from: 0, to: 5 }
                          : id === 'ceiling' && m.potentialStars !== null ? { v: m.potentialStars, lo: m.potLo!, hi: m.potHi!, from: 0, to: 5 }
                            : id.startsWith('attr:') && m.attrs?.[id.slice(5)] ? { ...m.attrs[id.slice(5)]!, from: 1, to: 20 } : null
                        return <td key={m.playerId} className={best ? 'is-best' : ''}>{read ? <span className="lists-read"><Bar {...read} best={best} /><span>{read.v}{read.lo !== read.hi ? <small> {read.lo} to {read.hi}</small> : ''}</span></span> : c.text(m) || <span className="muted">–</span>}</td>
                      })}
                    </tr>
                  )
                })}
              </tbody>
            )
          })}
        </table>
      )}
    </Modal>
  )
}
