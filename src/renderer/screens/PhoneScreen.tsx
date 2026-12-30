/**
 * The phone (docs/PHONE.md): who wrote on the left, one conversation on the right.
 * You answer with what is on the buttons, start a conversation from the phone book, take or
 * return a call. The engine owns every word and every effect; this only draws them.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BookGroup, PhoneBookRow, PhoneContact, PhoneConversation, PhoneListRow, PhoneSide, PhoneView } from '@engine/phone/view'
import { useClient, useScreenData } from '../hooks/useSim'
import { useNav } from '../components/NavContext'
import { PlayerFace } from '../components/PlayerFace'
import { Linkify, resetNameIndex } from '../components/Linkify'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { isRinging, PhoneCallStage } from '../components/PhoneCallStage'
import { markSeen } from '../components/PhoneCallOverlay'
import { openPhoneLink } from '../components/PhoneCallOverlay'
import { bumpRefresh } from '../components/store'
import { momentSound } from '../lib/momentSounds'
import { moraleColor, moraleWord } from '../components/format'
import { CoachRules } from '../components/CoachRules'
import { CoachWhyAsk } from '../components/CoachWhy'
import { t, useT } from '../i18n'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const day = (at: string): string => `${MONTHS[Number(at.slice(5, 7)) - 1] ?? ''} ${Number(at.slice(8, 10))}`
/** How long he types before a reply that comes the same evening. */
const TYPING_MS = 900

type Filter = 'all' | 'waiting' | 'calls' | 'archived'
const GROUPS: BookGroup[] = ['pinned', 'forward', 'defence', 'goalie', 'farm', 'staff', 'gm', 'agent', 'former']
/** Which groups are folded, as you left them. */
const FOLDS = 'hm.phone.folds'
const FOLDED_AT_FIRST: BookGroup[] = ['farm', 'agent', 'former']
function readFolds(): BookGroup[] {
  try { const x = JSON.parse(localStorage.getItem(FOLDS) ?? 'null') as unknown; return Array.isArray(x) ? GROUPS.filter((g) => x.includes(g)) : FOLDED_AT_FIRST } catch { return FOLDED_AT_FIRST }
}
const hit = (who: { name: string; sub: string }, q: string): boolean => !q || `${who.name} ${who.sub}`.toLowerCase().includes(q)

export function PhoneScreen(): JSX.Element {
  // (a scout may name a boy who was not in the league when the save was loaded)
  useState(resetNameIndex)
  const client = useClient()
  const nav = useNav()
  useT()
  const { data: phone } = useScreenData<PhoneView>(() => client.getPhone(), (r) => (r.type === 'phone' ? r.phone : null))
  const [openId, setOpenId] = useState<string | null>(nav.params?.threadId ?? null)
  const [thread, setThread] = useState<PhoneConversation | null>(null)
  const [book, setBook] = useState<PhoneBookRow[] | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [find, setFind] = useState('')
  const [settings, setSettings] = useState(false)
  const [typing, setTyping] = useState(0)
  const [busy, setBusy] = useState(false)
  /** The call that just ended here: his last words stay up until the phone is put down. */
  const [over, setOver] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  const rows = phone?.rows ?? []
  // Nothing chosen: the man who is waiting, else the latest.
  const wanted = openId ?? rows.find((r) => r.waiting || r.ringing)?.threadId ?? rows.find((r) => !r.archived)?.threadId ?? null

  const load = useCallback(async (id: string): Promise<void> => {
    const r = await client.getPhoneThread(id)
    if (r.type === 'phoneThread') setThread(r.thread)
    const read = await client.phoneRead(id)
    if (read.type === 'phone') bumpRefresh()
  }, [client])
  useEffect(() => { if (wanted) void load(wanted) }, [wanted, load])
  useEffect(() => { const el = endRef.current; if (el) el.scrollTop = el.scrollHeight }, [thread, typing])
  useEffect(() => {
    if (typing === 0) return
    const timer = window.setTimeout(() => { setTyping(0); momentSound('phone_text', 0.8) }, TYPING_MS)
    return () => clearTimeout(timer)
  }, [typing])

  // Another way in while the page is already open (a ring on the strip, a news link).
  const linked = nav.params?.threadId
  useEffect(() => { if (linked) { setBook(null); setTyping(0); setOpenId(linked); void load(linked) } }, [linked, load, nav.params])

  const open = (id: string): void => { setBook(null); setOver(null); setTyping(0); setOpenId(id) }
  /** Show what came back, with his part held for a beat when he answers at once. */
  const act = async (go: () => ReturnType<typeof client.getPhoneThread>, before: number): Promise<void> => {
    if (busy) return
    setBusy(true)
    const r = await go()
    if (r.type === 'phoneThread' && r.thread) {
      const fresh = r.thread.msgs.slice(before)
      const mine = fresh.findIndex((m) => m.by === 'me')
      const his = fresh.length - (mine + 1)
      const wasCall = !!thread?.talk && !thread.talk.door && !thread.ringing
      setOver(wasCall && (!r.thread.talk || !!r.thread.ringing) ? r.thread.threadId : null)
      setThread(r.thread)
      setOpenId(r.thread.threadId)
      setTyping(r.thread.medium === 'call' ? 0 : his)
      await client.phoneRead(r.thread.threadId)
      bumpRefresh()
    }
    setBusy(false)
  }
  const showBook = async (): Promise<void> => {
    const r = await client.getPhoneBook()
    if (r.type === 'phoneBook') setBook(r.book)
  }
  const search = (v: string): void => { setFind(v); if (v && !book) void showBook() }
  const keep = (act: Parameters<typeof client.phoneKeep>[0], id?: string): void => { void client.phoneKeep(act, id).then(() => { bumpRefresh(); if (book) void showBook() }) }

  const q = find.trim().toLowerCase()
  const shown = useMemo(() => rows.filter((r) => hit(r, q) && (filter === 'archived' ? !!r.archived : (!r.archived || q !== '') && (filter === 'all' || (filter === 'waiting' ? !!(r.waiting || r.ringing) : r.last.startsWith(':') || !!r.ringing)))), [rows, filter, q])

  const ended = !!thread && over === thread.threadId
  const onCall = !!thread && !book && (ended || isRinging(thread) || (!!thread.talk && !thread.talk.door && !thread.ringing))

  return (
    <div className="phone-screen" data-testid="phone-screen">
      <aside className="phone-list">
        <div className="phone-list-head">
          <div className="phone-list-top">
            <input className="phone-find" value={find} placeholder={t('phone.find')} aria-label={t('phone.find')} onChange={(e) => search(e.target.value)} />
            <button className={settings ? 'phone-icon on' : 'phone-icon'} aria-expanded={settings} aria-label={t('phone.settings')} title={t('phone.settings')} onClick={() => setSettings(!settings)}><Icon size={16}><Icons.Settings /></Icon></button>
          </div>
          <button className="btn btn-sm btn-primary" onClick={() => { setFind(''); void showBook() }}>{t('phone.new')}</button>
          <div className="phone-filters" role="tablist">
            {(['all', 'waiting', 'calls', 'archived'] as const).map((f) => (
              <button key={f} role="tab" aria-selected={filter === f} className={filter === f ? 'phone-filter on' : 'phone-filter'} onClick={() => setFilter(f)}>
                {t(`phone.filter.${f}`)}{f === 'waiting' && (phone?.waiting ?? 0) > 0 ? ` ${phone!.waiting}` : ''}
              </button>
            ))}
          </div>
        </div>
        <div className="phone-rows">
          {shown.map((r) => <Row key={r.threadId} row={r} on={!book && r.threadId === wanted} onOpen={() => open(r.threadId)} onKeep={(act) => keep(act, r.threadId)} />)}
          {phone && shown.length === 0 && <div className="muted small" style={{ padding: 'var(--sp-4)' }}>{t(filter === 'all' ? 'phone.empty' : 'phone.emptyFilter')}</div>}
        </div>
        {phone && settings && (
          <div className="phone-rules">
            <button className="btn btn-sm" onClick={() => keep('readAll')}>{t('phone.readAll')}</button>
            <button className="btn btn-sm" onClick={() => keep('archiveOld')}>{t('phone.archiveOld')}</button>
            <label>{t('phone.reach')}
              <select value={phone.reach} onChange={(e) => void client.setPhoneRules(e.target.value as PhoneView['reach'], phone.agmTakesCalls).then(() => bumpRefresh())}>
                {(['all', 'work', 'urgent'] as const).map((r) => <option key={r} value={r}>{t(`phone.reach.${r}`)}</option>)}
              </select>
            </label>
            <label className="phone-check"><input type="checkbox" checked={phone.agmTakesCalls} onChange={(e) => void client.setPhoneRules(phone.reach, e.target.checked).then(() => bumpRefresh())} /> {t('phone.agmTakes')}</label>
          </div>
        )}
      </aside>

      {book ? (
        <section className="phone-talk phone-talk-book">
          <header className="phone-head">
            <div className="phone-strip-name">{t('phone.who')}</div>
            <input className="phone-find" value={find} placeholder={t('phone.find')} aria-label={t('phone.find')} onChange={(e) => setFind(e.target.value)} />
            <button className="btn btn-sm btn-ghost" onClick={() => setBook(null)}>{t('phone.back')}</button>
          </header>
          <Book rows={book} q={q} onOpen={open} onKeep={keep} />
        </section>
      ) : thread && onCall ? (
        <>
          <PhoneCallStage key={`${thread.threadId}|${thread.msgs.filter((m) => m.call === 'taken').length}`} thread={thread} face={(size) => <Face who={thread} size={size} />} busy={busy} over={ended}
            onTake={() => { markSeen(thread.talkId!.replace(/^pi:/, '')); void act(() => client.phoneCall(thread.talkId!, 'take'), thread.msgs.length) }}
            onLetGo={() => { markSeen(thread.talkId!.replace(/^pi:/, '')); void act(() => client.phoneCall(thread.talkId!, 'letGo'), thread.msgs.length) }}
            onClose={() => setOver(null)}
            says={<CallSays thread={thread} busy={busy} onSay={(id) => void act(() => client.phoneAnswer(thread.talkId!, id), thread.msgs.length)} />} />
          <Side thread={thread} side={thread.side} bare />
        </>
      ) : thread ? (
        <>
        <section className="phone-talk">
          <header className="phone-head">
            <Face who={thread} size={40} />
            <div className="phone-row-who">
              <div className="phone-strip-name">{thread.name}</div>
              <div className="muted small">{thread.sub}</div>
            </div>
            {thread.talk && <span className={`phone-live${thread.ringing ? '' : ' on'}`}><Icon size={14}>{thread.talk.door ? <Icons.Person /> : <Icons.Phone />}</Icon> {t(thread.ringing ? (thread.talk.door ? 'phone.door' : thread.talk.promised ? 'phone.wantsCall' : 'phone.incoming') : thread.talk.door ? 'phone.inOffice' : 'phone.onLine')}</span>}
            {thread.playerId && <button className="btn btn-sm btn-ghost" onClick={() => nav.navigate('player', { playerId: thread.playerId! })}>{t('phone.profile')}</button>}
          </header>
          <div ref={endRef} className="phone-msgs" aria-live="polite">
            <Messages thread={thread} hold={typing} />
          </div>
          <footer className="phone-foot">
            {typing > 0 ? null : thread.ringing ? (
              <><span className="muted small">{!thread.until ? '' : t(thread.talk?.promised ? 'phone.promisedBy' : thread.talk?.door ? 'phone.doorBy' : 'phone.returnBy', { day: thread.until })}</span>
                <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => void act(() => client.phoneCall(thread.talkId!, 'take'), thread.msgs.length)}>{thread.talk?.door ? t('phone.haveIn') : <><Icon size={14}><Icons.Phone /></Icon> {t(thread.talk && !thread.talk.promised && !thread.msgs.some((m) => m.call === 'missed' && m.n === thread.msgs[thread.msgs.length - 1]?.n) ? 'phone.answer' : 'phone.callBack')}</>}</button></>
            ) : thread.talk && thread.options.length > 0 ? (
              <CallSays thread={thread} busy={busy} onSay={(id) => void act(() => client.phoneAnswer(thread.talkId!, id), thread.msgs.length)} />
            ) : thread.options.length > 0 ? (
              <>
                <div className="phone-says">
                  {thread.options.map((o) => <button key={o.id} className="phone-say" disabled={busy} onClick={() => void act(() => client.phoneAnswer(thread.talkId!, o.id), thread.msgs.length)}>{o.text}</button>)}
                </div>
                <span className="muted small">{t('phone.waitsUntil', { day: thread.until ?? '' })}</span>
              </>
            ) : thread.sent ? <span className="muted small">{t('phone.sent')}</span> : (
              <>
                {thread.link && <button className="btn btn-sm btn-primary" onClick={() => openPhoneLink(nav, thread.link!)}>{thread.link.label}</button>}
                {thread.topics.map((x) => <button key={x.story} className="btn btn-sm" disabled={busy} onClick={() => void act(() => client.phoneStart(thread.threadId, x.story), thread.msgs.length)}>{x.label}</button>)}
              </>
            )}
          </footer>
        </section>
        <Side thread={thread} side={thread.side} onTalk={(th) => { setThread(th); setTyping(0); void client.phoneRead('coach') }} />
        </>
      ) : (
        <section className="phone-talk phone-talk-empty"><div className="muted">{t('phone.pick')}</div></section>
      )}
    </div>
  )
}

/** On the line with a player: what you can ask him stands apart from what you can answer. */
function CallSays({ thread, busy, onSay }: { thread: PhoneConversation; busy: boolean; onSay: (id: string) => void }): JSX.Element {
  const asks = thread.options.filter((o) => o.ask)
  const later = thread.options.find((o) => o.id === 'later')
  const says = thread.options.filter((o) => !o.ask && o !== later)
  return (
    <div className="phone-call-says" data-testid="phone-call-says">
      {asks.length > 0 && (
        <div className="phone-asks"><span className="muted small">{t(thread.talk?.door ? 'phone.first' : 'phone.askHim')}</span>
          {asks.map((o) => <button key={o.id} className="phone-ask" disabled={busy} onClick={() => onSay(o.id)}>{o.text}</button>)}
        </div>
      )}
      <div className="phone-says">
        {says.map((o) => <button key={o.id} className="phone-say" disabled={busy} onClick={() => onSay(o.id)}>{o.text}</button>)}
      </div>
      {later && <button className="phone-ask phone-later" disabled={busy} onClick={() => onSay(later.id)}>{later.text}</button>}
    </div>
  )
}

/** His picture where the game has one, his initials on his club's colour where it has none. A group shows who is in it. */
function Face({ who, size }: { who: PhoneContact; size: number }): JSX.Element {
  if (who.faces?.length) {
    const small = Math.round(size * 0.7)
    return <span className="phone-faces" style={{ width: size, height: size }}>{who.faces.slice(0, 2).map((f) => <span key={f.name}><PlayerFace faceId={f.faceId} name={f.name} size={small} /></span>)}</span>
  }
  return <PlayerFace faceId={who.faceId} name={who.name} teamColor={who.color} size={size} />
}

/** Beside the talk: who he is to you today. */
function Side({ thread, side, bare, onTalk }: { onTalk?: (th: PhoneConversation) => void;  thread: PhoneConversation; side: PhoneSide | undefined; /** His face is on the call already. */ bare?: boolean }): JSX.Element {
  const client = useClient()
  return (
    <aside className="phone-side" aria-label={thread.name}>
      {!bare && <div className="phone-side-who"><Face who={thread} size={96} /><div className="phone-strip-name">{thread.name}</div><div className="muted small">{thread.sub}</div></div>}
      {thread.threadId === 'coach' && onTalk && <><CoachRules onTalk={onTalk} /><CoachWhyAsk onTalk={onTalk} /></>}
      {side && (
        <>
          <dl>
            {side.lines.map((l) => <div key={l.k}><dt>{t(`phone.side.${l.k}`)}</dt><dd><Linkify text={l.v} /></dd></div>)}
            {side.mood !== undefined && <div><dt>{t('phone.side.mood')}</dt><dd style={{ color: moraleColor(side.mood) }}>{moraleWord(side.mood)}</dd></div>}
          </dl>
          {side.promises.length > 0 && (
            <div className="phone-side-block"><h4>{t('phone.side.promised')}</h4>
              {side.promises.map((p, i) => <p key={i}>{p.text} <span className={`phone-promise ${p.status}`}>{t(`phone.side.${p.status}`)}</span></p>)}
            </div>
          )}
          {side.said.length > 0 && (
            <div className="phone-side-block"><h4>{t('phone.side.said')}</h4>
              {side.said.map((x, i) => <p key={i}>{x.text} <span className="muted small">{day(x.on)}</span></p>)}
            </div>
          )}
        </>
      )}
      {onTalk && thread.threadId !== 'agm' && (
        <label className="phone-remind small">
          <span className="muted">{thread.remindOn ? t('phone.remind.on', { day: day(thread.remindOn) }) : t('phone.remind')}</span>
          <select value="" onChange={(e) => void client.phoneRemind(thread.threadId, Number(e.target.value)).then((r) => { if (r.type === 'phoneThread' && r.thread) onTalk(r.thread) })}>
            <option value="" disabled>{t('phone.remind.when')}</option>
            {[7, 14, 30, 60].map((n) => <option key={n} value={n}>{t('phone.remind.days', { n })}</option>)}
            {thread.remindOn && <option value={0}>{t('phone.remind.off')}</option>}
          </select>
        </label>
      )}
    </aside>
  )
}

/** Your people, group by group; a group folds and stays as you left it. Two to a line, so a whole roster is one look. */
function Book({ rows, q, onOpen, onKeep }: { rows: PhoneBookRow[]; q: string; onOpen: (id: string) => void; onKeep: (act: 'pin' | 'unpin', id: string) => void }): JSX.Element {
  const [folds, setFolds] = useState(readFolds)
  const fold = (g: BookGroup): void => {
    const next = folds.includes(g) ? folds.filter((x) => x !== g) : [...folds, g]
    setFolds(next)
    try { localStorage.setItem(FOLDS, JSON.stringify(next)) } catch { /* private window */ }
  }
  const found = rows.filter((r) => hit(r, q))
  const groups = GROUPS.map((g) => ({ g, men: found.filter((r) => (g === 'pinned' ? r.pinned : !r.pinned && r.group === g)) })).filter((x) => x.men.length > 0)
  return (
    <div className="phone-book">
      {groups.map(({ g, men }) => {
        const shut = q === '' && folds.includes(g)
        return (
          <section key={g}>
            <button className="phone-group" aria-expanded={!shut} onClick={() => fold(g)}><Icon size={14}>{shut ? <Icons.ChevronRight /> : <Icons.ChevronDown />}</Icon> {t(`phone.group.${g}`)} <span className="muted">{men.length}</span></button>
            {!shut && <div className="phone-group-rows">{men.map((m) => <BookRow key={m.threadId} m={m} onOpen={() => onOpen(m.threadId)} onKeep={(act) => onKeep(act, m.threadId)} />)}</div>}
          </section>
        )
      })}
      {groups.length === 0 && <div className="muted small" style={{ padding: 'var(--sp-4)' }}>{t('phone.nobody')}</div>}
    </div>
  )
}

function BookRow({ m, onOpen, onKeep }: { m: PhoneBookRow; onOpen: () => void; onKeep: (act: 'pin' | 'unpin') => void }): JSX.Element {
  const dead = m.thread ? undefined : m.off
  const place = m.at === undefined ? '' : m.at === 0 ? t('phone.at.out') : t(m.pos === 'G' ? (m.at === 1 ? 'phone.at.net1' : 'phone.at.net2') : m.pos === 'D' ? 'phone.at.pair' : 'phone.at.line', { n: String(m.at) })
  const today = m.today ? (m.today.k === 'waiting' ? t('phone.waits') : t(`phone.today.${m.today.k}`, { v: m.today.v ?? '' })) : ''
  return (
    <div className={`phone-book-row${m.off ? ' off' : ''}`}>
      <button className="phone-book-open" disabled={!!dead} title={dead ? t(`phone.off.${dead}`) : m.topics.map((x) => x.label).join(' · ')} onClick={onOpen}>
        <Face who={m} size={28} />
        <span className="phone-row-who">
          <span className="phone-row-name">{m.name}</span>
          <span className="phone-row-last">{place ? `${m.sub}, ${place}` : m.sub}{today ? <> · <b className={`phone-today ${m.today!.k}`}>{today}</b></> : dead ? ` · ${t(`phone.off.${dead}`)}` : ''}</span>
        </span>
      </button>
      <button className={m.pinned ? 'phone-icon on' : 'phone-icon'} aria-pressed={!!m.pinned} aria-label={t(m.pinned ? 'phone.unpin' : 'phone.pin')} title={t(m.pinned ? 'phone.unpin' : 'phone.pin')} onClick={() => onKeep(m.pinned ? 'unpin' : 'pin')}><Icon size={14}><Icons.Pin /></Icon></button>
    </div>
  )
}

function Row({ row, on, onOpen, onKeep }: { row: PhoneListRow; on: boolean; onOpen: () => void; onKeep: (act: 'pin' | 'unpin' | 'archive' | 'restore') => void }): JSX.Element {
  const last = row.last === ':missed' ? t('phone.missed') : row.last === ':taken' ? t('phone.taken') : row.last === ':ring' ? t('phone.incoming') : row.last === ':door' ? t('phone.door') : row.last
  return (
    <div className={`phone-row${on ? ' on' : ''}${row.unread > 0 ? ' unread' : ''}`}>
      <button className="phone-row-open" onClick={onOpen}>
      <Face who={row} size={34} />
      <span className="phone-row-who">
        <span className="phone-row-name"><span className="phone-row-full">{row.name}</span><span className="phone-row-day">{day(row.at)}</span></span>
        <span className="phone-row-last">{row.lastMine ? `${t('phone.you')}: ` : ''}{last}</span>
        <span className="phone-row-foot"><span className="phone-tag">{t(`phone.tag.${row.role}`)}</span>{(row.waiting || row.ringing) && <span className="phone-row-wait">{row.door || !row.ringing ? t('phone.waits') : t('phone.wantsCall')}</span>}</span>
      </span>
      {row.unread > 0 && <span className="phone-dot" aria-label={t('phone.unread')} />}
      </button>
      <span className="phone-row-keep">
        <button className={row.pinned ? 'phone-icon on' : 'phone-icon'} aria-label={t(row.pinned ? 'phone.unpin' : 'phone.pin')} title={t(row.pinned ? 'phone.unpin' : 'phone.pin')} onClick={() => onKeep(row.pinned ? 'unpin' : 'pin')}><Icon size={14}><Icons.Pin /></Icon></button>
        {!row.waiting && !row.ringing && <button className="phone-icon" aria-label={t(row.archived ? 'phone.restore' : 'phone.archive')} title={t(row.archived ? 'phone.restore' : 'phone.archive')} onClick={() => onKeep(row.archived ? 'restore' : 'archive')}><Icon size={14}>{row.archived ? <Icons.Back /> : <Icons.Close />}</Icon></button>}
      </span>
    </div>
  )
}

function Messages({ thread, hold }: { thread: PhoneConversation; hold: number }): JSX.Element {
  const msgs = hold > 0 ? thread.msgs.slice(0, -hold) : thread.msgs
  let lastDay = ''
  let lastBy = ''
  return (
    <>
      {msgs.map((m) => {
        const d = day(m.at)
        const stamp = d !== lastDay
        const who = thread.role === 'group' && m.by !== 'me' && m.by !== lastBy && !m.note ? m.by : ''
        lastDay = d
        lastBy = m.by
        return (
          <div key={m.n}>
            {stamp && <div className="phone-day">{d}</div>}
            {m.call ? <div className={`phone-event${m.call === 'missed' ? ' missed' : ''}`}><Icon size={14}><Icons.Phone /></Icon> {t(m.call === 'missed' ? 'phone.missed' : 'phone.taken')} · {m.at.slice(11)}</div>
              : m.scene ? <div className="phone-scene"><Linkify text={m.text} /></div>
              : m.note ? <div className="phone-event"><Linkify text={m.text} /></div>
              : <div className={m.by === 'me' ? 'phone-bubble-row me' : 'phone-bubble-row'}>
                  {who && <div className="phone-by">{who}</div>}
                  {m.act && <div className="phone-act">{t(`phone.act.${m.act}`)}</div>}
                  <div className="phone-bubble" title={m.at.slice(11)}><Linkify text={m.text} /></div>
                </div>}
          </div>
        )
      })}
      {hold > 0 && <div className="phone-bubble-row"><div className="phone-bubble" aria-label={t('phone.typing', { name: thread.name })}>···</div></div>}
    </>
  )
}
