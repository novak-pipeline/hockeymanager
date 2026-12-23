/**
 * The roster editor's table: one row per man, edited in place like a spreadsheet. Arrow keys move, typing or Enter
 * edits, Enter and Tab keep the value and move on, Esc drops it. Only the rows in view are drawn, so a league of ten
 * thousand scrolls as easily as one club.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { ModPlayer } from '@data/modSchema'
import {
  attr20, cellOf, POSITIONS, withAbility, withAttribute, withCeiling, withPosition, type AttrKey, type EditMan, type RosterEdit,
} from '@data/rosterEdit'
import { PROFILE_ATTRIBUTE_GROUPS } from '@engine/career/profileAttributes'
import { attrAbbr, attrLabel } from '../../lib/playerSearchFilters'
import { localeOf, t } from '../../i18n'

const ROW = 28
const HEAD = 30
const NAME_W = 172

export interface Column {
  id: string
  label: string
  title: string
  width: number
  num?: boolean
  /** The entry's field this column shows, for the "edited" mark. */
  field: string
  options?: ReadonlyArray<{ value: string; label: string }>
  /** The man with this typed value, or null when it cannot be one. Absent for the club, which is a move. */
  set?: (p: ModPlayer, raw: string) => ModPlayer | null
}

const whole = (raw: string, lo: number, hi: number): number | null => {
  const n = Number(raw.trim())
  return raw.trim() !== '' && Number.isInteger(n) && n >= lo && n <= hi ? n : null
}

/** A cap hit typed as "7.25", "7,25M", "950k" or in full dollars. */
export function parseMoney(raw: string): number | null {
  const s = raw.replace(/[$\s]/g, '').toLowerCase()
  const m = /^(\d{1,3}(?:[.,]\d{1,3})?)(m|k)?$/.exec(s)
  if (m) {
    const n = Number(m[1]!.replace(',', '.'))
    return Math.round(n * (m[2] === 'k' ? 1_000 : 1_000_000)) <= 100_000_000 ? Math.round(n * (m[2] === 'k' ? 1_000 : 1_000_000)) : null
  }
  const full = Number(s.replace(/[.,]/g, ''))
  return /^\d[\d.,]*$/.test(s) && full <= 100_000_000 ? full : null
}

const money = (n: number): string => (n / 1e6).toLocaleString(localeOf(), { minimumFractionDigits: 2, maximumFractionDigits: 3 })

function numeric(id: 'jerseyNumber' | 'heightCm' | 'weightKg', lo: number, hi: number): NonNullable<Column['set']> {
  return (p, raw) => {
    if (raw.trim() === '') { const { [id]: _gone, ...rest } = p; return rest as ModPlayer }
    const n = whole(raw, lo, hi)
    return n === null ? null : { ...p, [id]: n }
  }
}

export function detailColumns(): Column[] {
  return [
    { id: 'club', label: t('ed.col.club'), title: t('ed.col.club'), width: 66, field: 'club' },
    { id: 'position', label: t('col.pos'), title: t('ed.col.position'), width: 46, field: 'position', options: POSITIONS.map((v) => ({ value: v, label: v })), set: (p, v) => withPosition(p, v as ModPlayer['position']) },
    { id: 'handedness', label: t('ed.col.shoots'), title: t('ed.col.shoots'), width: 62, field: 'handedness', options: (['L', 'R'] as const).map((v) => ({ value: v, label: v })), set: (p, v) => ({ ...p, handedness: v as 'L' | 'R' }) },
    { id: 'age', label: t('col.age'), title: t('col.age'), width: 52, num: true, field: 'age', set: (p, v) => { const n = whole(v, 15, 45); return n === null ? null : { ...p, age: n } } },
    { id: 'nationality', label: t('ed.col.nation'), title: t('ed.col.nation'), width: 100, field: 'nationality', set: (p, v) => { const { nationality: _n, ...rest } = p; const s = v.trim().slice(0, 40); return s ? { ...rest, nationality: s } : rest } },
    { id: 'jerseyNumber', label: '#', title: t('ed.col.number'), width: 44, num: true, field: 'jerseyNumber', set: numeric('jerseyNumber', 1, 98) },
    { id: 'heightCm', label: 'cm', title: t('ed.col.height'), width: 50, num: true, field: 'heightCm', set: numeric('heightCm', 140, 230) },
    { id: 'weightKg', label: 'kg', title: t('ed.col.weight'), width: 48, num: true, field: 'weightKg', set: numeric('weightKg', 40, 180) },
    { id: 'years', label: t('ed.col.years'), title: t('ed.col.yearsLong'), width: 58, num: true, field: 'contract', set: (p, v) => { const n = whole(v, 1, 8); return n === null ? null : { ...p, contract: { ...(p.contract ?? { salary: 1_000_000 }), years: n } } } },
    { id: 'salary', label: t('ed.col.capHit'), title: t('ed.col.capHitLong'), width: 82, num: true, field: 'contract', set: (p, v) => { const n = parseMoney(v); return n === null ? null : { ...p, contract: { ...(p.contract ?? { years: 1 }), salary: n } } } },
    { id: 'ability', label: t('ed.col.ability'), title: t('ed.col.abilityLong'), width: 74, num: true, field: 'attributes', set: (p, v) => { const n = whole(v, 1, 99); return n === null ? null : withAbility(p, n) } },
    { id: 'ceiling', label: t('ed.col.ceiling'), title: t('ed.col.ceilingLong'), width: 74, num: true, field: 'potential', set: (p, v) => { const n = whole(v, 1, 99); return n === null ? null : withCeiling(p, n) } },
  ]
}

export function attributeColumns(goalies: boolean): Column[] {
  const [club, position] = detailColumns()
  const groups = PROFILE_ATTRIBUTE_GROUPS.filter((g) => (goalies ? g.source === 'goalie' || g.source === 'physical' || g.source === 'mental' : g.source !== 'goalie'))
  return [club!, position!, ...groups.flatMap((g) => g.attributes.map(([key]): Column => {
    const label = attrAbbr(key)
    return {
      id: key, label, title: attrLabel(key), width: Math.max(44, 18 + label.length * 7), num: true, field: `attributes.${key}`,
      set: (p, v) => { const n = whole(v, 1, 20); return n === null ? null : withAttribute(p, key as AttrKey, n) },
    }
  }))]
}

const NAME: Omit<Column, 'label' | 'title'> = { id: 'name', width: NAME_W, field: 'name', set: (p, v) => (v.trim() ? { ...p, name: v.trim().slice(0, 60) } : null) }

export function EditorTable(props: {
  edit: RosterEdit
  revision: number
  rows: EditMan[]
  columns: Column[]
  sort: { by: string; desc: boolean }
  onSort: (by: string) => void
  picked: ReadonlySet<string>
  onPick: (ids: Set<string>) => void
  /** The man the cursor is on. */
  at: string | null
  onAt: (id: string | null) => void
  onEdited: () => void
  /** Clubs a man can be sent to, as the club column's list. */
  clubOptions: ReadonlyArray<{ value: string; label: string }>
}): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const cols: Column[] = [{ ...NAME, label: t('ed.col.name'), title: t('ed.col.name') }, ...props.columns]
  const [col, setCol] = useState(0)
  const [typing, setTyping] = useState<{ text: string; bad: boolean } | null>(null)
  const [view, setView] = useState({ top: 0, h: 500 })
  const at = props.at === null ? -1 : props.rows.findIndex((m) => m.id === props.at)
  const c = Math.min(col, cols.length - 1)

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const read = (): void => setView({ top: el.scrollTop, h: el.clientHeight })
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Keep the cursor's row in view when it moves, or when a new man lands somewhere down the list.
  useEffect(() => {
    const el = box.current
    if (!el || at < 0) return
    const y = at * ROW
    if (y < el.scrollTop) el.scrollTop = y
    else if (y + ROW > el.scrollTop + el.clientHeight - HEAD) el.scrollTop = y + ROW - el.clientHeight + HEAD
  }, [at])

  const template = `30px ${cols.map((x) => `minmax(${x.width}px, ${x.width}fr)`).join(' ')}`
  const width = `max(100%, ${30 + cols.reduce((n, x) => n + x.width, 0)}px)`
  const first = Math.max(0, Math.floor(view.top / ROW) - 6)
  const last = Math.min(props.rows.length, Math.ceil((view.top + view.h) / ROW) + 6)

  const shown = (m: EditMan, column: Column): string => {
    const v = cellOf(props.edit, m, column.id)
    return v === undefined ? '' : column.id === 'salary' ? money(v as number) : String(v)
  }
  const go = (row: number, to: number): void => {
    const m = props.rows[Math.max(0, Math.min(props.rows.length - 1, row))]
    if (m) props.onAt(m.id)
    setCol(Math.max(0, Math.min(cols.length - 1, to)))
  }
  const begin = (text?: string): void => {
    const m = props.rows[at]
    if (m) setTyping({ text: text ?? (cols[c]!.id === 'club' ? m.club : shown(m, cols[c]!)), bad: false })
  }
  /** Keep the typed value. False when it cannot be one. */
  const keep = (raw: string): boolean => {
    const m = props.rows[at]
    const column = cols[c]!
    if (!m) return true
    if (column.id === 'club') props.edit.move([m.id], raw)
    else if (raw !== shown(m, column)) {
      const next = column.set!(m.p, raw)
      if (!next) { setTyping({ text: raw, bad: true }); return false }
      props.edit.setMan(m.id, () => next)
    }
    setTyping(null)
    props.onEdited()
    return true
  }
  const back = (): void => { box.current?.focus({ preventScroll: true }) }

  const onKey = (e: KeyboardEvent): void => {
    if (typing || e.ctrlKey || e.metaKey || e.altKey || e.target !== box.current) return
    const page = Math.max(1, Math.floor(view.h / ROW) - 2)
    const moves: Record<string, [number, number]> = {
      ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], PageUp: [-page, 0], PageDown: [page, 0],
    }
    const mv = moves[e.key]
    if (mv) { e.preventDefault(); go(Math.max(0, at) + mv[0], c + mv[1]); return }
    if (e.key === 'Home') { e.preventDefault(); go(0, c); return }
    if (e.key === 'End') { e.preventDefault(); go(props.rows.length - 1, c); return }
    if (at < 0) return
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); begin(); return }
    if (e.key === ' ') { e.preventDefault(); toggle(props.rows[at]!.id); return }
    if (e.key.length === 1 && !cols[c]!.options && cols[c]!.id !== 'club') { e.preventDefault(); begin(e.key) }
  }
  const toggle = (id: string): void => {
    const next = new Set(props.picked)
    if (!next.delete(id)) next.add(id)
    props.onPick(next)
  }

  const stickyAt = (i: number): CSSProperties => (i === 0 ? { left: 30 } : {})
  const allPicked = props.rows.length > 0 && props.rows.every((m) => props.picked.has(m.id))

  return (
    <div
      className="re-table" ref={box} tabIndex={0} role="grid" aria-rowcount={props.rows.length} aria-label={t('ed.tableAria')}
      onScroll={(e) => setView({ top: e.currentTarget.scrollTop, h: e.currentTarget.clientHeight })}
      onKeyDown={onKey}
      data-testid="editor-table"
    >
      <div className="re-hrow" style={{ gridTemplateColumns: template, width }} role="row">
        <span className="re-td tick sticky" style={{ left: 0 }}>
          <input type="checkbox" aria-label={t('ed.pickAll')} checked={allPicked} onChange={() => props.onPick(allPicked ? new Set() : new Set(props.rows.map((m) => m.id)))} />
        </span>
        {cols.map((x, i) => (
          <button
            key={x.id} type="button" title={x.title} style={stickyAt(i)}
            className={`re-th${x.num ? ' num' : ''}${props.sort.by === x.id ? ' on' : ''}${i === 0 ? ' sticky' : ''}`}
            onClick={() => props.onSort(x.id)}
          >
            {x.label}{props.sort.by === x.id ? (props.sort.desc ? ' ↓' : ' ↑') : ''}
          </button>
        ))}
      </div>
      <div style={{ height: props.rows.length * ROW, width, position: 'relative' }}>
        {props.rows.slice(first, last).map((m, k) => {
          const i = first + k
          const changed = new Set(props.edit.isNew(m.id) ? [] : props.edit.changedFields(m.id))
          const was = changed.has('attributes') ? props.edit.originalOf(m.id)?.p : undefined
          const edited = (x: Column): boolean => {
            if (x.field.startsWith('attributes.')) return was !== undefined && attr20(was, x.id as AttrKey) !== attr20(m.p, x.id as AttrKey)
            if (x.id === 'ability') return changed.has('attributes') || changed.has('overall')
            if (x.id === 'ceiling') return changed.has('potential') || changed.has('potentialAttributes')
            if (x.field === 'contract') return changed.has('contract') && cellOf(props.edit, m, x.id) !== cellOf(props.edit, props.edit.originalOf(m.id)!, x.id)
            return changed.has(x.field)
          }
          return (
            <div key={m.id} className={`re-row${i % 2 ? ' odd' : ''}${props.picked.has(m.id) ? ' picked' : ''}`} style={{ top: i * ROW, gridTemplateColumns: template, width }} role="row">
              <span className="re-td tick sticky" style={{ left: 0 }}>
                <input type="checkbox" aria-label={m.p.name} checked={props.picked.has(m.id)} onChange={() => toggle(m.id)} tabIndex={-1} />
              </span>
              {cols.map((x, j) => {
                const here = i === at && j === c
                const text = shown(m, x)
                const options = x.id === 'club' ? props.clubOptions : x.options
                return (
                  <span
                    key={x.id} role="gridcell" style={stickyAt(j)} title={x.id === 'name' ? m.p.name : undefined}
                    className={`re-td${x.num ? ' num' : ''}${here ? ' at' : ''}${text === '' ? ' blank' : ''}${edited(x) ? ' edited' : ''}${j === 0 ? ' sticky' : ''}`}
                    onMouseDown={(e) => {
                      if (here && typing) return
                      e.preventDefault()
                      back()
                      if (here) begin()
                      else { setTyping(null); go(i, j) }
                    }}
                  >
                    {text === '' ? '—' : text}
                    {here && typing && (options ? (
                      <select
                        autoFocus defaultValue={typing.text}
                        onChange={(e) => { keep(e.target.value); back() }}
                        onBlur={() => setTyping(null)}
                        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setTyping(null); back() } else if (e.key.startsWith('Arrow')) e.stopPropagation() }}
                      >
                        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    ) : (
                      <input
                        autoFocus value={typing.text} className={typing.bad ? 'bad' : ''} aria-invalid={typing.bad}
                        onChange={(e) => setTyping({ text: e.target.value, bad: false })}
                        onBlur={(e) => { if (!keep(e.target.value)) setTyping(null) }}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') { e.preventDefault(); setTyping(null); back(); return }
                          if (e.key !== 'Enter' && e.key !== 'Tab') return
                          e.preventDefault()
                          if (!keep(typing.text)) return
                          back()
                          if (e.key === 'Enter') go(i + 1, j)
                          else go(i, j + (e.shiftKey ? -1 : 1))
                        }}
                      />
                    ))}
                  </span>
                )
              })}
            </div>
          )
        })}
      </div>
      {props.rows.length === 0 && <div className="re-none">{t('ed.noRows')}</div>}
    </div>
  )
}
