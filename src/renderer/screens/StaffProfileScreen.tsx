/**
 * One staff member's page: who he is, what he is good at, and the GM's own
 * notes on him: how he has leaned in meetings, and how often he was right.
 * Reached by clicking his name in a meeting or on the Personnel tab.
 */
import type { StaffRowView, StaffView } from '../../engine/career/views'
import { fmtMoney } from '../components/format'
import { PlayerFace } from '../components/PlayerFace'
import { useNav } from '../components/NavContext'
import { ScreenStateNotices } from '../components/ui'
import { StaffNotes } from '../components/StaffNotes'
import { StaffPlayingDays } from '../components/StaffPlayingDays'
import { useClient, useScreenData } from '../hooks/useSim'
import { DEMEANOR_COLOR, STAFF_ATTR_GROUPS, staffAttrColor } from './TeamScreen'
import './staffMeeting.css'

export function StaffProfileScreen({ staffId }: { staffId: string }): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const { data, loading, error } = useScreenData<StaffView>(() => client.getTeamStaff(), (r) => (r.type === 'teamStaff' ? r.staff : null))
  const m: StaffRowView | undefined = data
    ? [data.headCoach, ...data.assistantCoaches, data.assistantGM, ...(data.dataAnalyst ? [data.dataAnalyst] : []), ...data.physios, ...data.scouts, data.owner].find((x) => x.id === staffId)
    : undefined
  const notes = m?.notes
  const groups = STAFF_ATTR_GROUPS.map((g) => ({ ...g, attrs: g.attrs.filter(([k]) => m?.attributes?.[k] !== undefined) })).filter((g) => g.attrs.length > 0)
  const about = !!m && ((m.biography?.length ?? 0) > 0 || groups.length > 0)
  return (
    <section className="sp">
      <div className="sp-head">
        {nav.canGoBack && <button className="btn btn-ghost small" onClick={nav.goBack}>← Back</button>}
        {m && (
          <>
            <PlayerFace faceId={m.faceId} name={m.name} size={64} />
            <div>
              <h2>{m.name}</h2>
              <div className="muted">{m.roleLabel}{m.specialty ? `, ${m.specialty}` : ''}{m.demeanorLabel && <>, <span style={{ color: DEMEANOR_COLOR[m.demeanorLabel] ?? 'var(--muted)' }}>{m.demeanorLabel.toLowerCase()}</span></>}</div>
              {m.deal && <div className="small">{fmtMoney(m.deal.pay)} a year. {m.deal.open ? 'His deal is up' : m.deal.term}. <button className="btn btn-ghost small" onClick={() => nav.navigate('staffDeals', { staffId: m.id })}>His deal</button></div>}
            </div>
          </>
        )}
      </div>
      <ScreenStateNotices loading={loading} error={error} empty={!m} emptyText="He is not on your staff any more." />
      {m && (
        <div className={`sp-body${about ? '' : ' is-one'}`}>
          <div>
            <h3>Notes</h3>
            <StaffNotes notes={notes} />
            {m.former && <StaffPlayingDays former={m.former} />}
          </div>
          {about && (
            <div>
              <h3>About him</h3>
              {m.biography?.map((para, i) => <p key={i} style={{ margin: '0 0 8px', lineHeight: 1.6 }}>{para}</p>)}
              {groups.length > 0 && (
                <div className="sp-attrs">
                  {groups.map((g) => (
                    <div key={g.title}>
                      <div className="pp-attr-head">{g.title}</div>
                      {g.attrs.map(([k, label]) => (
                        <div key={k} className="pp-attr-row"><span className="pp-attr-name">{label}</span><span className="pp-attr-val" style={{ color: staffAttrColor(m.attributes![k]!) }}>{m.attributes![k]}</span></div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
