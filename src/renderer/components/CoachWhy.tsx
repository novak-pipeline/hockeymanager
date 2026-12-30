/**
 * What the coach changed when he set the lines, and why (docs/PHONE.md, "Your coach"). On Tactics it opens by itself after you
 * ask him; the reasons are the ones he decided with (engine/career/coachLines.ts). "Try the other one" and undo are here too.
 */
import { useState } from 'react'
import type { CoachWhyView } from '@engine/career/coachLines'
import type { LineupRulesView } from '@engine/career/coachDesk'
import type { PhoneConversation } from '@engine/phone/view'
import { useClient, useScreenData } from '../hooks/useSim'
import { bumpRefresh } from './store'
import { t, useT } from '../i18n'

type Spot = CoachWhyView['spots'][string]
const place = (pos: string, n: number): string => (n === 0 ? t('phone.at.out') : pos === 'G' ? t(n === 1 ? 'phone.at.net1' : 'phone.at.net2') : t(pos === 'D' ? 'phone.at.pair' : 'phone.at.line', { n: String(n) }))

export function CoachWhy({ onChange }: { onChange: () => void }): JSX.Element {
  const client = useClient()
  useT()
  const { data } = useScreenData<{ why: CoachWhyView | null }>(() => client.getCoachWhy(), (r) => (r.type === 'coachWhy' ? { why: r.why } : null))
  const { data: team } = useScreenData<LineupRulesView>(() => client.getLineupRules(), (r) => (r.type === 'lineupRules' ? r.rules : null))
  const [open, setOpen] = useState<string[]>([])
  const [one, setOne] = useState('')
  const [busy, setBusy] = useState(false)
  if (!data) return <div />
  const why = data.why
  if (!why) return <p className="muted small" style={{ margin: 0 }}>{t('coachWhy.none')}</p>
  const after = async (go: () => Promise<unknown>): Promise<void> => { setBusy(true); await go(); setBusy(false); bumpRefresh(); onChange() }
  const reason = (id: string, s: Spot): JSX.Element => (
    <div className="coach-why-said">
      {s.why.map((x, i) => <p key={i}>{x}</p>)}
      {s.try && (
        <span className="coach-why-try">
          <button className="btn btn-sm" disabled={busy} onClick={() => void after(() => client.coachTry(id, true))}>{t('coachWhy.tryOnce', { name: s.try.name })}</button>
          <button className="btn btn-sm" disabled={busy} onClick={() => void after(() => client.coachTry(id, false))}>{t('coachWhy.tryAlways', { name: s.try.name })}</button>
        </span>
      )}
    </div>
  )
  const all = why.moves.length > 0 && why.moves.every((m) => open.includes(m.id))
  return (
    <div className="coach-rules" data-testid="coach-why">
      <div className="coach-rules-head"><h4>{t('coachWhy.title')}</h4>
        {why.moves.length > 0 && <button className="btn btn-sm btn-ghost" aria-expanded={all} onClick={() => setOpen(all ? [] : why.moves.map((m) => m.id))}>{t('coachWhy.why')}</button>}
      </div>
      {why.moves.length === 0 && <p className="muted small">{t('coachWhy.same')}</p>}
      {why.moves.map((m) => (
        <div key={m.id} className="coach-why-move">
          <button className="coach-why-row" aria-expanded={open.includes(m.id)} onClick={() => setOpen(open.includes(m.id) ? open.filter((x) => x !== m.id) : [...open, m.id])}>
            <b>{m.name}</b><span className="muted small">{place(m.pos, m.from)} → {place(m.pos, m.to)}</span><span className="coach-why-q">{t('coachWhy.why')}</span>
          </button>
          {open.includes(m.id) && reason(m.id, m)}
        </div>
      ))}
      {team && (
        <select aria-label={t('coachWhy.ask')} value={one} onChange={(e) => setOne(e.target.value)}>
          <option value="">{t('coachWhy.ask')}</option>
          {team.men.filter((m) => why.spots[m.id]).map((m) => <option key={m.id} value={m.id}>{m.name} ({place(m.pos, m.at)})</option>)}
        </select>
      )}
      {one && why.spots[one] && reason(one, why.spots[one]!)}
      {why.undo && <button className="btn btn-sm" disabled={busy} onClick={() => void after(() => client.undoCoachLines())}>{t('coachWhy.undo')}</button>}
    </div>
  )
}

/** The same question on the phone: he answers in his thread. */
export function CoachWhyAsk({ onTalk }: { onTalk: (th: PhoneConversation) => void }): JSX.Element | null {
  const client = useClient()
  useT()
  const { data: team } = useScreenData<LineupRulesView>(() => client.getLineupRules(), (r) => (r.type === 'lineupRules' ? r.rules : null))
  const [busy, setBusy] = useState(false)
  if (!team) return null
  const ask = async (id?: string): Promise<void> => {
    setBusy(true)
    const r = await client.phoneWhy(id)
    if (r.type === 'phoneThread' && r.thread) { onTalk(r.thread); bumpRefresh() }
    setBusy(false)
  }
  return (
    <div className="coach-rules">
      <button className="btn btn-sm" disabled={busy} onClick={() => void ask()}>{t('coachWhy.button')}</button>
      <select aria-label={t('coachWhy.ask')} value="" disabled={busy} onChange={(e) => { if (e.target.value) void ask(e.target.value) }}>
        <option value="">{t('coachWhy.ask')}</option>
        {team.men.map((m) => <option key={m.id} value={m.id}>{m.name} ({place(m.pos, m.at)})</option>)}
      </select>
    </div>
  )
}
