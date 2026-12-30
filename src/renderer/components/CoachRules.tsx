/**
 * The standing lineup rules you gave your coach (docs/PHONE.md, "Your coach"): the short list with a remove button, and
 * three pickers for a new one. Beside his thread on the phone and behind a button on Tactics; he answers in his own words.
 */
import { useState } from 'react'
import type { LineupRulesView } from '@engine/career/coachDesk'
import type { LineupRuleAsk, LineupRuleKind } from '@engine/league/lineupRules'
import type { PhoneConversation } from '@engine/phone/view'
import { useClient, useScreenData } from '../hooks/useSim'
import { bumpRefresh } from './store'
import { Icon } from './primitives'
import { Icons } from './icons'
import { t, useT } from '../i18n'

type Man = LineupRulesView['men'][number]
type Rule = LineupRulesView['rules'][number]
const SKATER: LineupRuleKind[] = ['line', 'together', 'apart', 'dress', 'sit', 'minutes', 'pp', 'noPp', 'pk', 'noPk']
const GOALIE: LineupRuleKind[] = ['share', 'b2b', 'sit']
const SHARES: Array<[number, number]> = [[1, 4], [1, 3], [1, 2], [2, 3], [3, 4], [1, 1]]
/** A kid's minutes are only a question for a kid. */
const kindsFor = (m: Man): LineupRuleKind[] => (m.pos === 'G' ? GOALIE : SKATER.filter((k) => k !== 'minutes' || m.age <= 23))

export function ruleText(r: Rule): string {
  const vars = { last: r.last, mate: r.mate ?? '', n: String((r.n ?? 0) + 1), share: `${r.n ?? 1}/${r.of ?? 2}` }
  return t(`coachRules.say.${r.kind === 'line' && r.d ? 'pair' : r.kind === 'minutes' && r.d ? 'minutesD' : r.kind === 'share' && r.n === r.of ? 'all' : r.kind}`, vars)
}

/** `onTalk` hands his answer to a page that shows the thread itself; without it his words stand here. */
export function CoachRules({ onTalk, onChange }: { onTalk?: (th: PhoneConversation) => void; onChange?: () => void }): JSX.Element {
  const client = useClient()
  useT()
  const { data } = useScreenData<LineupRulesView>(() => client.getLineupRules(), (r) => (r.type === 'lineupRules' ? r.rules : null))
  const [adding, setAdding] = useState(false)
  const [who, setWho] = useState('')
  const [kind, setKind] = useState<LineupRuleKind>('line')
  const [mate, setMate] = useState('')
  const [slot, setSlot] = useState(0)
  const [busy, setBusy] = useState(false)
  const [talk, setTalk] = useState<{ said: string[]; thread: PhoneConversation } | null>(null)
  if (!data) return <div />
  const man = data.men.find((m) => m.id === who)
  const kinds = man ? kindsFor(man) : []
  const mates = man ? data.men.filter((m) => m.id !== who && m.pos !== 'G' && (m.pos === 'D') === (man.pos === 'D')) : []
  const needsMate = kind === 'together' || kind === 'apart'
  const slots = kind === 'line' ? (man?.pos === 'D' ? 3 : 4) : kind === 'pp' || kind === 'pk' ? 2 : 0

  const run = async (go: () => ReturnType<typeof client.phoneRule>): Promise<void> => {
    setBusy(true)
    const r = await go()
    if (r.type === 'phoneThread' && r.thread) {
      const msgs = r.thread.msgs
      const from = msgs.map((m) => m.by).lastIndexOf('me')
      if (onTalk) onTalk(r.thread)
      else {
        setTalk({ said: msgs.slice(from + 1).filter((m) => !m.note).map((m) => m.text), thread: r.thread })
        // (read here, so it is not a new message on the phone)
        await client.phoneRead('coach')
      }
      bumpRefresh()
      onChange?.()
    }
    setBusy(false)
  }
  const send = (): void => {
    if (!man) return
    const [n, of] = SHARES[slot] ?? SHARES[2]!
    const ask: LineupRuleAsk = {
      kind, playerId: man.id, ...(needsMate ? { mateId: mate } : {}), ...(slots > 0 ? { n: slot } : {}), ...(kind === 'share' ? { n, of } : {}),
    }
    setAdding(false)
    void run(() => client.phoneRule(ask))
  }
  const pick = (id: string): void => {
    const m = data.men.find((x) => x.id === id)
    setWho(id); setMate(''); setSlot(m?.pos === 'G' ? 2 : 0)
    if (m && !kindsFor(m).includes(kind)) setKind(kindsFor(m)[0]!)
  }
  const option = (m: Man): JSX.Element => <option key={m.id} value={m.id}>{m.name}{m.at > 0 ? ` (${t(m.pos === 'G' ? (m.at === 1 ? 'phone.at.net1' : 'phone.at.net2') : m.pos === 'D' ? 'phone.at.pair' : 'phone.at.line', { n: String(m.at) })})` : ''}</option>
  const ready = !!man && (!needsMate || mate !== '')

  return (
    <div className="coach-rules" data-testid="coach-rules">
      <div className="coach-rules-head"><h4>{t('coachRules.title')}</h4><span className="muted small">{data.rules.length}/{data.max}</span></div>
      {data.rules.length === 0 && !adding && <p className="muted small">{t('coachRules.none')}</p>}
      {data.rules.map((r) => (
        <div key={r.id} className={`coach-rule${r.paused || r.drawn ? ' off' : ''}`}>
          <span>{ruleText(r)}{r.drawn ? <em>{t('coachRules.drawn')}</em> : r.once ? <em>{t('coachRules.once')}</em> : r.paused ? <em>{t(`coachRules.paused.${r.paused}`)}</em> : null}</span>
          <button className="phone-icon" disabled={busy} aria-label={t('coachRules.remove')} title={t('coachRules.remove')} onClick={() => void run(() => client.phoneRuleOff(r.id))}><Icon size={14}><Icons.Close /></Icon></button>
        </div>
      ))}
      {adding ? (
        <div className="coach-rule-new">
          <select aria-label={t('coachRules.who')} value={who} onChange={(e) => pick(e.target.value)}>
            <option value="">{t('coachRules.who')}</option>
            {([['forward', (m: Man) => m.pos === 'C' || m.pos === 'W'], ['defence', (m: Man) => m.pos === 'D'], ['goalie', (m: Man) => m.pos === 'G']] as const).map(([g, is]) => (
              <optgroup key={g} label={t(`phone.group.${g}`)}>{data.men.filter(is).map(option)}</optgroup>
            ))}
          </select>
          {man && (
            <select aria-label={t('coachRules.what')} value={kind} onChange={(e) => { setKind(e.target.value as LineupRuleKind); setSlot(e.target.value === 'share' ? 2 : 0) }}>
              {kinds.map((k) => <option key={k} value={k}>{t(`coachRules.kind.${k === 'line' && man.pos === 'D' ? 'pair' : k}`)}</option>)}
            </select>
          )}
          {man && needsMate && <select aria-label={t('coachRules.mate')} value={mate} onChange={(e) => setMate(e.target.value)}><option value="">{t('coachRules.mate')}</option>{mates.map(option)}</select>}
          {man && slots > 0 && <select aria-label={t('coachRules.where')} value={slot} onChange={(e) => setSlot(Number(e.target.value))}>{Array.from({ length: slots }, (_, i) => <option key={i} value={i}>{t(kind === 'line' ? (man.pos === 'D' ? 'phone.at.pair' : 'phone.at.line') : 'coachRules.unit', { n: String(i + 1) })}</option>)}</select>}
          {man && kind === 'share' && <select aria-label={t('coachRules.where')} value={slot} onChange={(e) => setSlot(Number(e.target.value))}>{SHARES.map(([n, of], i) => <option key={i} value={i}>{n === of ? t('coachRules.allGames') : t('coachRules.share', { share: `${n}/${of}` })}</option>)}</select>}
          <div className="coach-rule-buttons">
            <button className="btn btn-sm btn-ghost" onClick={() => setAdding(false)}>{t('phone.back')}</button>
            <button className="btn btn-sm btn-primary" disabled={!ready || busy} onClick={send}>{t('coachRules.tell')}</button>
          </div>
        </div>
      ) : <button className="btn btn-sm" disabled={busy || data.rules.length >= data.max} onClick={() => { setAdding(true); setTalk(null) }}>{t('coachRules.new')}</button>}
      {talk && !adding && (
        <div className="coach-rule-talk">
          {talk.said.map((x, i) => <div key={i} className="phone-bubble">{x}</div>)}
          {talk.thread.talkId?.startsWith('cr:') && <div className="phone-says">{talk.thread.options.map((o) => <button key={o.id} className="phone-say" disabled={busy} onClick={() => void run(() => client.phoneAnswer(talk.thread.talkId!, o.id))}>{o.text}</button>)}</div>}
        </div>
      )}
    </div>
  )
}
