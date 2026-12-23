/**
 * Delegation (a tab under Staff): every job the GM can give away, who has it now, and the switch. The switches write the
 * same settings as Tactics, the staff meeting, Staff Deals and the dashboard's week. On the right, the jobs that come up
 * once and can be handed over when they do.
 */
import { useState, type ReactNode } from 'react'
import type { DelegateView, DelegationView, HandOverId } from '../../engine/career/views'
import type { WorkerResponse } from '../../worker/protocol'
import { askChoice } from '../components/ChoiceDialog'
import { useNav, type ScreenId } from '../components/NavContext'
import { PlayerFace } from '../components/PlayerFace'
import { StaffStars } from '../components/StaffStars'
import { bumpRefresh, toast } from '../components/store'
import { ScreenStateNotices } from '../components/ui'
import { useClient, useScreenData } from '../hooks/useSim'
import { t, type MessageKey } from '../i18n'
import { getPressSettings, setPressSettings } from '../lib/press'
import './delegation.css'

const ROLE: Record<DelegateView['role'], MessageKey> = { headCoach: 'deleg.role.coach', assistantGM: 'deleg.role.agm', headScout: 'deleg.role.scout' }
const LOAD = { light: 'deleg.load.light', standard: 'deleg.load.standard', push: 'deleg.load.push' } as const satisfies Record<string, MessageKey>
const HAND_OVER: Record<HandOverId, { title: MessageKey; what: MessageKey; when?: MessageKey; screen: ScreenId }> = {
  camp: { title: 'deleg.camp', what: 'deleg.camp.what', when: 'deleg.camp.when', screen: 'trainingCamp' },
  squadRoles: { title: 'deleg.squadRoles', what: 'deleg.squadRoles.what', when: 'deleg.squadRoles.when', screen: 'teamPlanner' },
  captain: { title: 'deleg.captain', what: 'deleg.captain.what', when: 'deleg.captain.when', screen: 'leadership' },
  trainingPlans: { title: 'deleg.trainingPlans', what: 'deleg.trainingPlans.what', screen: 'practice' },
  devCamp: { title: 'deleg.devCamp', what: 'deleg.devCamp.what', when: 'deleg.devCamp.when', screen: 'devCamp' },
  staffMeeting: { title: 'deleg.staffMeeting', what: 'deleg.staffMeeting.what', when: 'deleg.staffMeeting.when', screen: 'staffBriefing' },
  deadline: { title: 'deleg.deadline', what: 'deleg.deadline.what', when: 'deleg.deadline.when', screen: 'deadlineDay' },
  scoutJobs: { title: 'deleg.scoutJobs', what: 'deleg.scoutJobs.what', screen: 'scoutingFocus' },
  scoutMeeting: { title: 'deleg.scoutMeeting', what: 'deleg.scoutMeeting.what', when: 'deleg.scoutMeeting.when', screen: 'scoutMeeting' },
  warRoom: { title: 'deleg.warRoom', what: 'deleg.warRoom.what', when: 'deleg.warRoom.when', screen: 'preDraftMeeting' },
  draft: { title: 'deleg.draft', what: 'deleg.draft.what', when: 'deleg.draft.when', screen: 'draft' },
}
const last = (name: string): string => name.split(' ').slice(-1)[0] ?? name
const word = (stars: number): MessageKey => (stars >= 4.5 ? 'deleg.word.top' : stars >= 3.5 ? 'deleg.word.good' : stars >= 2.5 ? 'deleg.word.solid' : 'deleg.word.weak')

function Switch<T extends string>({ value, options, onPick, disabled, label }: {
  value: T; options: Array<[T, string]>; onPick: (v: T) => void; disabled?: boolean; label: string
}): JSX.Element {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" disabled={disabled} aria-pressed={v === value} className={`seg-btn${v === value ? ' active' : ''}`} onClick={() => { if (v !== value) onPick(v) }}>{text}</button>
      ))}
    </div>
  )
}

/** One standing job. `his`: he holds it now, so his face leads the row. */
function Duty({ title, screen, who, his, says, done, children }: {
  title: string; screen?: ScreenId; who?: DelegateView; his: boolean; says: string; done?: string | undefined; children: ReactNode
}): JSX.Element {
  const nav = useNav()
  return (
    <article className="dg-duty">
      <div className="dg-face">{his && who ? <PlayerFace faceId={who.faceId} name={who.name} size={44} /> : <span className="dg-seat">{his ? t('deleg.pr') : t('deleg.you')}</span>}</div>
      <div className="dg-job">
        <h3>{screen ? <button className="dg-link" onClick={() => nav.navigate(screen)}>{title}</button> : title}</h3>
        <div className="dg-who">
          {his ? who ? <><b>{who.name}</b><span>{t(ROLE[who.role])}</span><StaffStars rating={0} stars={who.stars} /><span>{t(word(who.stars))}</span></> : <b>{t('deleg.prFull')}</b> : <b>{t('deleg.yours')}</b>}
        </div>
        <p>{says}</p>
        {done && <p className="dg-done">{done}</p>}
      </div>
      {children}
    </article>
  )
}

export function DelegationScreen(): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const { data: d, loading, error } = useScreenData<DelegationView>(() => client.getDelegation(), (r) => (r.type === 'delegation' ? r.delegation : null))
  const [busy, setBusy] = useState(false)
  const [press, setPress] = useState(() => getPressSettings().pressersEnabled)

  /** Every switch and hand-over: run it, say what came of it, refresh every screen. */
  const act = async (run: () => Promise<WorkerResponse>, done?: string): Promise<void> => {
    setBusy(true)
    try {
      const r = await run()
      if (r.type === 'error') { toast(r.message, 'error'); return }
      const ok = !('ok' in r) || r.ok !== false
      const said = 'message' in r && r.message ? r.message : 'summary' in r && typeof r.summary === 'string' && r.summary ? r.summary : done
      if (said) toast(said, ok ? 'success' : 'error')
      bumpRefresh()
    } finally { setBusy(false) }
  }

  const run: Record<HandOverId, () => Promise<WorkerResponse>> = {
    camp: () => client.delegateTrainingCamp(), squadRoles: () => client.confirmSquadRoles(true), captain: () => client.nameCaptainByCoach(),
    trainingPlans: () => client.recommendPlayerFocuses(), devCamp: () => client.skipDevCamp(), staffMeeting: () => client.delegateStaffMeeting(),
    deadline: () => client.deadlineAdvance('buzzer', true), scoutJobs: () => client.autoAssignScouts(), scoutMeeting: () => client.delegateScoutMeeting(),
    warRoom: () => client.delegatePreDraftMeeting(), draft: () => client.autoDraft(),
  }
  const handOver = async (id: HandOverId, who: DelegateView): Promise<void> => {
    const h = HAND_OVER[id]
    const ok = await askChoice({ title: `${t(h.title)}: ${who.name}`, body: t(h.what), confirmLabel: t('deleg.handOver'), cancelLabel: t('deleg.keep') })
    if (ok) await act(run[id], t('deleg.handed', { name: who.name }))
  }

  return (
    <section className="dg">
      <ScreenStateNotices loading={loading} error={error} empty={!d} emptyText={t('deleg.none')} />
      {d && (
        <>
          <div className="dg-main">
            <h2>{t('screen.delegation')}</h2>
            <Duty
              title={t('deleg.lines')} screen="tactics" who={d.coach} his={d.lines.mode === 'coach'}
              says={t(d.lines.mode === 'fillGaps' ? 'deleg.lines.mine' : d.lines.ownBoard ? 'deleg.lines.shared' : 'deleg.lines.his')}
            >
              <Switch label={t('deleg.lines')} disabled={busy} value={d.lines.mode} options={[['fillGaps', t('deleg.you')], ['coach', last(d.coach.name)]]} onPick={(m) => { void act(() => client.setLineManagementMode(m)) }} />
            </Duty>
            <Duty
              title={t('deleg.practice')} screen="practice" who={d.coach} his={d.practice.source === 'staff'}
              says={d.practice.open ? d.practice.source === 'gm' ? t('deleg.practice.mine') : t('deleg.practice.his', { load: t(LOAD[d.practice.staffLoad]) }) : t('deleg.practice.closed')}
              {...(d.practice.open ? { done: d.practice.why.replace(/^Your call\. /, '') } : {})}
            >
              <Switch
                label={t('deleg.practice')} disabled={busy || !d.practice.open} value={d.practice.source === 'staff' ? 'staff' : d.practice.load}
                options={[['light', t(LOAD.light)], ['standard', t(LOAD.standard)], ['push', t(LOAD.push)], ['staff', last(d.coach.name)]].filter(([k]) => k !== d.practice.staffLoad) as Array<['light' | 'standard' | 'push' | 'staff', string]>}
                onPick={(l) => { void act(() => client.setWeekLoad(l === 'staff' ? null : l)) }}
              />
            </Duty>
            <Duty
              title={t('deleg.meetings')} screen="staffMeeting" who={d.agm} his={d.meetings.mode === 'delegate'}
              says={t(d.meetings.mode === 'weekly' ? 'deleg.meetings.weekly' : d.meetings.mode === 'onDemand' ? 'deleg.meetings.split' : 'deleg.meetings.his')}
              done={d.meetings.last ? t('deleg.last', { what: d.meetings.last }) : undefined}
            >
              <Switch
                label={t('deleg.meetings')} disabled={busy} value={d.meetings.mode}
                options={[['weekly', t('deleg.meetings.optWeekly')], ['onDemand', t('deleg.meetings.optSplit')], ['delegate', last(d.agm.name)]]}
                onPick={(m) => { void act(() => client.setStaffMeetingMode(m)) }}
              />
            </Duty>
            <Duty
              title={t('deleg.deals')} screen="staffDeals" who={d.agm} his={d.staffDeals.mode === 'agm'}
              says={t(d.staffDeals.mode === 'agm' ? 'deleg.deals.his' : 'deleg.deals.mine')} done={d.staffDeals.last ? t('deleg.last', { what: d.staffDeals.last }) : undefined}
            >
              <Switch label={t('deleg.deals')} disabled={busy} value={d.staffDeals.mode} options={[['gm', t('deleg.you')], ['agm', last(d.agm.name)]]} onPick={(m) => { void act(() => client.setStaffDealsMode(m)) }} />
            </Duty>
            <Duty title={t('deleg.press')} his={!press} says={t(press ? 'deleg.press.mine' : 'deleg.press.his')}>
              <Switch
                label={t('deleg.press')} value={press ? 'you' : 'pr'} options={[['you', t('deleg.you')], ['pr', t('deleg.prFull')]]}
                onPick={(v) => { setPressSettings({ pressersEnabled: v === 'you' }); setPress(v === 'you'); bumpRefresh() }}
              />
            </Duty>
          </div>

          <aside className="dg-side">
            <div className="dg-panel">
              <h4>{t('deleg.once')}</h4>
              <ul className="dg-once">
                {[...d.handOvers].sort((a, b) => Number(b.live) - Number(a.live)).map((h) => {
                  const who = h.holder === 'coach' ? d.coach : h.holder === 'agm' ? d.agm : d.scout
                  const m = HAND_OVER[h.id]
                  if (!who) return null
                  return (
                    <li key={h.id} className={h.live ? 'is-live' : ''}>
                      <span title={t(m.what)}>
                        {h.live ? <button className="dg-link" onClick={() => nav.navigate(m.screen)}>{t(m.title)}</button> : <b>{t(m.title)}</b>}
                        <small>{h.live || !m.when ? who.name : `${t(m.when)}. ${who.name}`}</small>
                      </span>
                      {h.live && <button className="btn btn-sm" disabled={busy} title={t(m.what)} onClick={() => { void handOver(h.id, who) }}>{t('deleg.handOver')}</button>}
                    </li>
                  )
                })}
              </ul>
            </div>
            <div className="dg-panel dg-always">
              <h4>{t('deleg.always', { name: d.agm.name })}</h4>
              <p>
                <button className="dg-link" onClick={() => nav.navigate('trades')}>{t('deleg.calls')}</button> {t('deleg.calls.what')}
                {d.handled.calls.length > 0 && <i>{t('deleg.calls.last', { count: d.handled.calls.length, club: d.handled.calls.at(-1)!.club, target: d.handled.calls.at(-1)!.target })}</i>}
              </p>
              <p>
                <button className="dg-link" onClick={() => nav.navigate('squad')}>{t('deleg.moves')}</button> {t('deleg.moves.what')}
                {d.handled.moves.length > 0 && <i>{d.handled.moves.at(-1)}</i>}
              </p>
              <p><b>{t('deleg.signings')}</b> {t('deleg.signings.what')}</p>
            </div>
          </aside>
        </>
      )}
    </section>
  )
}
