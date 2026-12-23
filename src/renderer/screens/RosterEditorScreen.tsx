/**
 * ROSTER EDITOR — change the league you are about to play: clubs, players, contracts, who plays where. Opened from the
 * title menu and from New Career. It works on a copy: the game's own league and every installed roster stay as they
 * are, and what you save is a league of your own that New Career, the Mods screen and an exported file all understand
 * (docs/WORKSHOP.md, "The roster editor"). The model is src/data/rosterEdit.ts.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { validateModDatabase, type ModDatabase } from '@data/modSchema'
import { POSITIONS, queryMen, RosterEdit, type EditIssue, type TableQuery } from '@data/rosterEdit'
import type { Position } from '@domain'
import type { SimClient } from '../../worker/client'
import { askChoice, askText } from '../components/ChoiceDialog'
import { ClubCard } from '../components/editor/ClubCard'
import { attributeColumns, detailColumns, EditorTable } from '../components/editor/EditorTable'
import { fmtDate, fmtMoney } from '../components/format'
import { Icons } from '../components/icons'
import { MenuBackdrop, useMenuNav } from '../components/MenuKit'
import { Icon } from '../components/primitives'
import { toast } from '../components/store'
import { editedLeagues, plainError, type EditedBase, type EditedLeague } from '../lib/editedLeagues'
import { readModDatabase, type ModListEntry } from '../lib/mods'
import { randomSeed } from './NewCareerScreen'
import { t, useT, type MessageKey } from '../i18n'
import './rosterEditor.css'

interface Open { edit: RosterEdit; id: string | undefined; title: string; base: EditedBase }

/** What an issue says. Money goes in as money; the rest are names and counts. */
export function issueText(i: EditIssue): string {
  const vars = { ...i.vars }
  for (const k of ['over', 'min'] as const) if (typeof vars[k] === 'number' && (vars[k] as number) > 1000) vars[k] = fmtMoney(vars[k] as number)
  return t(`ed.i.${i.code}` as MessageKey, vars)
}

export function RosterEditorScreen(props: {
  client: SimClient
  mods: ModListEntry[]
  backLabel: string
  onBack: () => void
  /** The list of leagues New Career offers has changed. */
  onChanged: () => void
  /** Go on to New Career with this league chosen. */
  onPlay: (id: string) => void
}): JSX.Element {
  useT()
  const [open, setOpen] = useState<Open | null>(null)
  const [busy, setBusy] = useState(false)

  const load = async (title: string, id: string | undefined, base: EditedBase): Promise<void> => {
    setBusy(true)
    try {
      const fresh = async (b: EditedBase): Promise<ModDatabase | null> => {
        if (b.kind === 'fictional') {
          const r = await props.client.leagueDatabase(b.seed)
          if (r.type === 'error') throw new Error(r.message)
          return r.type === 'leagueDatabase' ? r.db : null
        }
        if (b.kind !== 'mod') return null
        const raw = await readModDatabase(b.id)
        return raw ? validateModDatabase(raw) : null
      }
      const original = await fresh(base).catch((err: unknown) => { if (id) return null; throw err })
      let db = original
      if (id) {
        const raw = await readModDatabase(id)
        // A league saved half-finished does not pass the check a career asks for; it is here to be finished.
        try { db = validateModDatabase(raw) } catch { db = raw as ModDatabase | null }
      }
      if (!db) throw new Error(t('ed.openFailed'))
      setOpen({ edit: new RosterEdit(db, original ?? db), id, title, base })
    } catch (err) {
      toast(plainError(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!open) return <Chooser {...props} busy={busy} onOpen={(title, id, base) => void load(title, id, base)} />
  return <Editor key={open.id ?? 'new'} start={open} onChanged={props.onChanged} onPlay={props.onPlay} onClose={() => setOpen(null)} />
}

/* ────────────────────────── what to edit ────────────────────────── */

function Chooser(props: {
  mods: ModListEntry[]
  busy: boolean
  backLabel: string
  onBack: () => void
  onChanged: () => void
  onOpen: (title: string, id: string | undefined, base: EditedBase) => void
}): JSX.Element {
  const rootRef = useRef<HTMLDivElement>(null)
  const [mine, setMine] = useState<EditedLeague[] | null>(null)
  const [seed, setSeed] = useState(randomSeed)
  useMenuNav(rootRef, { onBack: props.busy ? undefined : props.onBack, enabled: !props.busy, autoFocusKey: mine !== null })

  const refresh = useCallback(() => {
    void (editedLeagues()?.list() ?? Promise.resolve([])).then(setMine).catch(() => setMine([]))
  }, [])
  useEffect(refresh, [refresh])

  const from = (b: EditedBase): string => b.kind === 'fictional' ? t('ed.fromFictional', { seed: b.seed }) : b.kind === 'mod' ? t('ed.fromMod', { name: b.title }) : t('ed.fromFile')
  const remove = async (l: EditedLeague): Promise<void> => {
    if (!(await askChoice({ title: t('ed.deleteTitle', { name: l.title }), body: t('ed.deleteBody'), confirmLabel: t('common.delete'), cancelLabel: t('common.cancel'), danger: true }))) return
    try { await editedLeagues()?.remove(l.id) } catch (err) { toast(plainError(err), 'error') }
    refresh()
    props.onChanged()
  }
  const importFile = async (): Promise<void> => {
    try {
      const got = await editedLeagues()?.import()
      if (!got) return
      toast(t('ed.imported', { name: got.title }), 'success')
      refresh()
      props.onChanged()
    } catch (err) {
      toast(plainError(err), 'error')
    }
  }

  return (
    <div className="menu-root menu-flow re-root" ref={rootRef}>
      <MenuBackdrop scene="fe-rafters" tone="work" />
      <header className="nc-top mk-enter">
        <button className="mk-back" onClick={props.onBack} disabled={props.busy} data-nav><Icon size={16}><Icons.Back /></Icon> {props.backLabel}</button>
        <h1 className="ms-title">{t('ed.title')}</h1>
        <span className="nc-top-spacer" />
      </header>
      <main className="ms-panel re-panel mk-enter d1" aria-busy={props.busy}>
        <div className="re-start">
          <section>
            <h2>{t('ed.newTitle')}</h2>
            <p>{t('ed.newBody')}</p>
            <div className="re-item">
              <div className="re-item-text">
                <div className="re-item-name">{t('setup.fictionalName')}</div>
                <div className="re-item-sub">{t('ed.seedNote')}</div>
              </div>
              <input className="input" type="number" min={1} aria-label={t('setup.seed')} value={seed} onChange={(e) => setSeed(Math.max(1, Math.floor(Number(e.target.value)) || 1))} />
              <button className="btn btn-primary" disabled={props.busy} onClick={() => props.onOpen(t('ed.defaultName'), undefined, { kind: 'fictional', seed })} data-nav data-nav-default data-testid="edit-fictional">{props.busy ? t('common.loading') : t('ed.edit')}</button>
            </div>
            {props.mods.filter((m) => !m.edited).map((m) => (
              <div className="re-item" key={m.id}>
                <div className="re-item-text">
                  <div className="re-item-name">{m.name}</div>
                  <div className="re-item-sub">{t('setup.modClubs', { count: m.teamCount })}{m.season ? t('setup.modSeason', { season: m.season }) : ''}</div>
                </div>
                <button className="btn btn-primary" disabled={props.busy} onClick={() => props.onOpen(t('ed.copyName', { name: m.name }), undefined, { kind: 'mod', id: m.id, title: m.name })} data-nav>{t('ed.edit')}</button>
              </div>
            ))}
          </section>
          <section>
            <h2>{t('ed.mineTitle')}</h2>
            <p>{t('ed.mineBody')}</p>
            {mine?.map((l) => (
              <div className="re-item" key={l.id}>
                <div className="re-item-text">
                  <div className="re-item-name">{l.title}</div>
                  <div className="re-item-sub">{from(l.base)}{l.savedAt ? ` · ${t('ed.savedOn', { date: fmtDate(l.savedAt) })}` : ''}</div>
                </div>
                <button className="btn btn-ghost" disabled={props.busy} onClick={() => void remove(l)} data-nav>{t('common.delete')}</button>
                <button className="btn btn-primary" disabled={props.busy} onClick={() => props.onOpen(l.title, l.id, l.base)} data-nav>{t('ed.edit')}</button>
              </div>
            ))}
            {mine?.length === 0 && <div className="re-item"><div className="re-item-sub">{t('ed.mineNone')}</div></div>}
            <button className="btn" disabled={props.busy} onClick={() => void importFile()} data-nav data-testid="edit-import">{t('ed.import')}</button>
          </section>
        </div>
      </main>
    </div>
  )
}

/* ────────────────────────── the editor ────────────────────────── */

type View = 'details' | 'skaters' | 'goalies'

function Editor(props: { start: Open; onChanged: () => void; onPlay: (id: string) => void; onClose: () => void }): JSX.Element {
  const { edit, base } = props.start
  const rootRef = useRef<HTMLDivElement>(null)
  const [title, setTitle] = useState(props.start.title)
  const id = useRef(props.start.id)
  const [saved, setSaved] = useState({ revision: props.start.id ? 0 : -1, title: props.start.title })
  const [revision, setRevision] = useState(edit.revision)
  const [busy, setBusy] = useState(false)
  const firstClub = [...edit.clubs.keys()][0]!
  const [query, setQuery] = useState<TableQuery & { sort: { by: string; desc: boolean } }>({ club: firstClub, sort: { by: 'ability', desc: true } })
  const [view, setView] = useState<View>('details')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [at, setAt] = useState<string | null>(null)
  const redraw = (): void => setRevision(edit.revision)

  const dirty = (saved.revision !== revision && (revision > 0 || saved.revision > 0)) || saved.title !== title
  const close = async (): Promise<void> => {
    if (dirty && !(await askChoice({ title: t('ed.leaveTitle'), body: t('ed.leaveBody'), confirmLabel: t('ed.leaveYes'), cancelLabel: t('ed.leaveNo'), danger: true }))) return
    props.onClose()
  }
  useMenuNav(rootRef, { onBack: busy ? undefined : () => void close(), autoFocusKey: 'editor' })

  // The rows keep their places while a value is being changed; they are put in order again when the view changes.
  const rowsKey = JSON.stringify([query, view])
  const order = useRef<{ key: string; ids: string[] }>({ key: '', ids: [] })
  const rows = useMemo(() => {
    const pos: Position | undefined = view === 'goalies' ? 'G' : query.position
    let men = queryMen(edit, { ...query, ...(pos ? { position: pos } : {}) })
    if (view === 'skaters' && !query.position) men = men.filter((m) => m.p.position !== 'G')
    if (order.current.key === rowsKey) {
      const place = new Map(order.current.ids.map((x, i) => [x, i]))
      men.sort((a, b) => (place.get(a.id) ?? 1e9) - (place.get(b.id) ?? 1e9))
    }
    order.current = { key: rowsKey, ids: men.map((m) => m.id) }
    return men
  }, [edit, revision, rowsKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const issues = useMemo(() => edit.issues(), [edit, revision])
  const errors = issues.filter((i) => i.level === 'error').length
  const changes = useMemo(() => edit.changeCount(), [edit, revision])
  const columns = useMemo(() => (view === 'details' ? detailColumns() : attributeColumns(view === 'goalies')), [view])

  const clubs = useMemo(() => {
    const all = [...edit.clubs.values()]
    const label = (c: (typeof all)[number]): string => `${c.city} ${c.nickname}`.trim() || c.abbreviation
    const by = (a: (typeof all)[number], b: (typeof all)[number]): number => label(a).localeCompare(label(b))
    const groups: Array<{ label: string; items: Array<{ value: string; label: string }> }> = [
      { label: t('ed.tier.big'), items: all.filter((c) => c.tier === 'big').sort(by).map((c) => ({ value: c.key, label: label(c) })) },
      { label: t('ed.tier.farm'), items: all.filter((c) => c.tier === 'farm').sort(by).map((c) => ({ value: c.key, label: label(c) })) },
    ]
    for (const league of [...new Set(all.filter((c) => c.tier === 'other').map((c) => c.league))]) {
      groups.push({ label: league, items: all.filter((c) => c.tier === 'other' && c.league === league).sort(by).map((c) => ({ value: c.key, label: label(c) })) })
    }
    return groups.filter((g) => g.items.length > 0)
  }, [edit, revision])
  const clubOptions = useMemo(() => clubs.flatMap((g) => g.items), [clubs])

  const shownClub = (query.club ? edit.clubs.get(query.club) : undefined) ?? edit.clubs.get(edit.men.get(at ?? '')?.club ?? firstClub)
  // Men who are picked but filtered out of view are left alone.
  const acting = rows.filter((m) => picked.has(m.id)).map((m) => m.id)
  const target = acting.length > 0 ? acting : at && rows.some((m) => m.id === at) ? [at] : []
  const act = (fn: () => void): void => { fn(); setPicked(new Set()); redraw() }

  const addMan = async (): Promise<void> => {
    if (!shownClub) return
    const club = `${shownClub.city} ${shownClub.nickname}`
    const name = await askText({ title: t('ed.addTitle', { club }), body: t('ed.addBody'), confirmLabel: t('ed.add'), cancelLabel: t('common.cancel'), input: { placeholder: t('ed.col.name') } })
    if (!name) return
    const pos = view === 'goalies' ? 'G' : query.position ?? 'C'
    const fresh = edit.add(shownClub.key, name.slice(0, 60), pos)
    setQuery((q) => { const { text: _t, changedOnly: _c, ...rest } = q; return rest })
    setAt(fresh)
    redraw()
  }

  const save = async (copy = false): Promise<string | null> => {
    const bridge = editedLeagues()
    if (!bridge) { toast(t('ed.noBridge'), 'error'); return null }
    setBusy(true)
    try {
      const name = title.trim() || t('ed.defaultName')
      const res = await bridge.save({ ...(id.current && !copy ? { id: id.current } : {}), title: name, base, db: edit.toDatabase(name) })
      id.current = res.id
      setTitle(res.title)
      setSaved({ revision: edit.revision, title: res.title })
      props.onChanged()
      toast(t(errors > 0 ? 'ed.savedBroken' : 'ed.saved', { name: res.title }), 'success')
      return res.id
    } catch (err) {
      toast(plainError(err), 'error')
      return null
    } finally {
      setBusy(false)
    }
  }
  const exportFile = async (): Promise<void> => {
    try {
      const name = title.trim() || t('ed.defaultName')
      const path = await editedLeagues()?.export(name, edit.toDatabase(name))
      if (path) toast(t('ed.exported', { path }), 'success')
    } catch (err) {
      toast(plainError(err), 'error')
    }
  }
  const play = async (): Promise<void> => {
    const got = dirty || !id.current ? await save() : id.current
    if (got) props.onPlay(got)
  }

  return (
    <div
      className="menu-root menu-flow re-root" ref={rootRef}
      onKeyDown={(e) => {
        if (!(e.ctrlKey || e.metaKey) || e.target instanceof HTMLInputElement && e.target.type !== 'checkbox') return
        const k = e.key.toLowerCase()
        if (k === 'z' && !e.shiftKey) { e.preventDefault(); edit.undo(); redraw() }
        else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); edit.redo(); redraw() }
        else if (k === 's') { e.preventDefault(); void save() }
      }}
    >
      <MenuBackdrop scene="fe-rafters" tone="work" />
      <header className="nc-top mk-enter">
        <button className="mk-back" onClick={() => void close()} disabled={busy}><Icon size={16}><Icons.Back /></Icon> {t('ed.allLeagues')}</button>
        <h1 className="ms-title">{t('ed.title')}</h1>
        <span className="nc-top-spacer" />
      </header>
      <main className="ms-panel re-panel mk-enter d1">
        <div className="re-head">
          <input className="input re-name" value={title} maxLength={60} aria-label={t('ed.leagueName')} onChange={(e) => setTitle(e.target.value)} />
          <span className="re-count">{t('ed.changes', { count: changes })}</span>
          <span className="re-gap" />
          <button className="btn" onClick={() => void exportFile()} disabled={busy || errors > 0} title={errors > 0 ? t('ed.fixFirst') : undefined} data-testid="edit-export">{t('ed.export')}</button>
          <button className="btn" onClick={() => void save(true)} disabled={busy || !id.current}>{t('ed.saveCopy')}</button>
          <button className="btn" onClick={() => void save()} disabled={busy || !dirty && !!id.current} data-testid="edit-save">{t('common.save')}</button>
          <button className="btn btn-primary" onClick={() => void play()} disabled={busy || errors > 0} title={errors > 0 ? t('ed.fixFirst') : undefined} data-testid="edit-play">{t('ed.play')}</button>
        </div>
        <div className="re-tools">
          <input className="input re-find" type="search" placeholder={t('ed.find')} value={query.text ?? ''} onChange={(e) => setQuery({ ...query, text: e.target.value })} />
          <select className="input re-clubs" aria-label={t('ed.col.club')} value={query.club ?? ''} onChange={(e) => { const { club: _c, ...rest } = query; setQuery(e.target.value ? { ...rest, club: e.target.value } : rest) }}>
            <option value="">{t('ed.everyone')}</option>
            <option value="big">{t('ed.allBig')}</option>
            {clubs.map((g) => <optgroup key={g.label} label={g.label}>{g.items.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</optgroup>)}
          </select>
          <div className="mk-chips" role="group" aria-label={t('ed.view')}>
            {(['details', 'skaters', 'goalies'] as const).map((v) => (
              <button key={v} className={`mk-chip${view === v ? ' on' : ''}`} aria-pressed={view === v} onClick={() => setView(v)} data-testid={`view-${v}`}>{t(`ed.view.${v}`)}</button>
            ))}
          </div>
          {view !== 'goalies' && (
            <div className="mk-chips" role="group" aria-label={t('ed.col.position')}>
              {([undefined, ...POSITIONS.filter((p) => view === 'details' || p !== 'G')] as const).map((p) => (
                <button key={p ?? 'all'} className={`mk-chip${query.position === p ? ' on' : ''}`} aria-pressed={query.position === p} onClick={() => { const { position: _p, ...rest } = query; setQuery(p ? { ...rest, position: p } : rest) }}>{p ?? t('ed.all')}</button>
              ))}
            </div>
          )}
          <div className="mk-chips">
            <button className={`mk-chip${query.changedOnly ? ' on' : ''}`} aria-pressed={!!query.changedOnly} onClick={() => setQuery({ ...query, changedOnly: !query.changedOnly })}>{t('ed.changedOnly')}</button>
          </div>
          <span className="re-gap" />
          <button className="btn" onClick={() => { edit.undo(); redraw() }} disabled={!edit.canUndo} title="Ctrl+Z" data-testid="edit-undo">{t('ed.undo')}</button>
          <button className="btn" onClick={() => { edit.redo(); redraw() }} disabled={!edit.canRedo} title="Ctrl+Y">{t('ed.redo')}</button>
        </div>
        <div className="re-grid">
          <div className="re-left">
            <EditorTable
              edit={edit} revision={revision} rows={rows} columns={columns}
              sort={query.sort} onSort={(by) => setQuery({ ...query, sort: { by, desc: query.sort.by === by ? !query.sort.desc : !['name', 'club', 'position', 'handedness', 'nationality'].includes(by) } })}
              picked={picked} onPick={setPicked} at={at} onAt={setAt} onEdited={redraw} clubOptions={clubOptions}
            />
            <div className="re-foot">
              <span>{acting.length > 0 ? t('ed.picked', { count: acting.length }) : t('ed.shown', { count: rows.length })}</span>
              <span className="re-gap" />
              <button className="btn" onClick={() => void addMan()} disabled={!shownClub} data-testid="edit-add">{t('ed.addPlayer')}</button>
              <select className="input" aria-label={t('ed.moveTo')} value="" disabled={target.length === 0} onChange={(e) => act(() => edit.move(target, e.target.value))}>
                <option value="">{t('ed.moveTo')}</option>
                {clubs.map((g) => <optgroup key={g.label} label={g.label}>{g.items.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</optgroup>)}
              </select>
              <button className="btn" disabled={!target.some((x) => edit.changedFields(x).length > 0)} onClick={() => act(() => edit.resetMen(target))} data-testid="edit-reset">{t('ed.reset')}</button>
              <button className="btn" disabled={target.length === 0} onClick={() => act(() => edit.remove(target))}>{t('ed.remove')}</button>
            </div>
          </div>
          <aside className="re-side">
            {shownClub && <ClubCard key={shownClub.key} edit={edit} club={shownClub} revision={revision} onEdited={redraw} />}
            <section className="re-card re-issues" aria-live="polite">
              <h2>{errors > 0 ? t('ed.errors', { count: errors }) : issues.length > 0 ? t('ed.warnings', { count: issues.length }) : t('ed.noIssues')}</h2>
              <ul>
                {issues.slice(0, 80).map((i, n) => (
                  <li key={n}>
                    <button className={`re-issue ${i.level}`} onClick={() => {
                      if (i.club) setQuery({ club: i.club, sort: query.sort })
                      if (i.man) { setView('details'); setAt(i.man) }
                    }}>{issueText(i)}</button>
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        </div>
      </main>
    </div>
  )
}
