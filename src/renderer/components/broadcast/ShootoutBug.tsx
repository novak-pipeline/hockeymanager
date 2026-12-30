/** Shared by the two rink views. The marks follow the live puck even on a seek. */
import { tryMarks, type Take } from '@render2d/broadcast/shootout'
import { t } from '../../i18n'

interface Props {
  takes: Take[]
  take: Take
  now: number
  home: string
  away: string
  name: string
  number: number | undefined
  goals: number | undefined
  skip?: () => void
}

export function ShootoutBug(p: Props) {
  const { round, side } = p.take.end
  return <div style={{ position: 'absolute', left: '3%', top: '5%', color: 'white', background: '#09172bf5',
    font: 'bold 14px/1.45 system-ui', boxShadow: '0 3px 14px #0004', minWidth: 176, borderTop: '3px solid #6cccf6' }}>
    <div style={{ padding: '4px 12px', fontSize: 12, letterSpacing: 1 }}>{t('so.round', { n: round })}</div>
    {(['away', 'home'] as const).map(team => <div key={team} style={{ display: 'flex', alignItems: 'center', gap: 9,
      padding: '3px 12px', background: team === side ? '#24446b' : '#142940' }}>
      <span style={{ minWidth: 46 }}>{p[team]}</span>
      {tryMarks(p.takes, p.now, team, round).map((m, i) => <span key={i} style={{ textAlign: 'center', width: 13, height: 13,
        lineHeight: '11px', borderRadius: '50%', border: '1px solid ' + (m === 'pending' ? '#91a3bf' : 'transparent'),
        background: m === 'made' ? '#56e2af' : 'transparent', color: '#ff9585', fontSize: 18 }}>{m === 'miss' ? '\u00d7' : ''}</span>)}
    </div>)}
    <div style={{ padding: '6px 12px' }}>{p.number} {p.name}
      {p.goals !== undefined && <span style={{ color: '#9edafa', marginLeft: 12 }}>{t(p.goals === 1 ? 'so.goal' : 'so.goals', { n: p.goals })}</span>}
    </div>
    {p.skip && <button style={{ pointerEvents: 'auto', position: 'absolute', top: 0, left: 'calc(100% + 6px)', color: 'white',
      background: '#09172bde', border: 0, cursor: 'pointer', padding: '5px 12px', whiteSpace: 'nowrap' }} onClick={p.skip}>{t('so.skip')}</button>}
  </div>
}
