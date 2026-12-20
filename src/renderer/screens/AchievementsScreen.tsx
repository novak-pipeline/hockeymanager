/**
 * Achievements (docs/STEAM-DECK.md): every achievement by group, unlocked ones with the season they came in, locked
 * ones greyed, hidden ones kept hidden until earned. Read-only; the career decides what is unlocked.
 */
import type { AchievementCategory, AchievementsView } from '../../worker/protocol'
import { seasonLabel } from '@engine/shared/seasonLabel'
import { Notice, ScreenHeader } from '../components/ui'
import { Icon } from '../components/primitives'
import { Icons } from '../components/icons'
import { useClient, useScreenData } from '../hooks/useSim'
import { t, useT } from '../i18n'
import { achievementDesc, achievementName } from '../lib/achievements'

const ORDER: AchievementCategory[] = ['firsts', 'season', 'playoffs', 'building', 'trades', 'players', 'gm']

export function AchievementsScreen(): JSX.Element {
  useT()
  const client = useClient()
  const { data, loading, error } = useScreenData<AchievementsView>(
    () => client.getAchievements(),
    (r) => (r.type === 'achievements' ? r.achievements : null)
  )
  if (error) return <Notice kind="warn">{error}</Notice>
  if (loading && !data) return <Notice kind="info">{t('common.loading')}</Notice>
  if (!data) return <Notice kind="info">{t('ach.empty')}</Notice>

  const pct = data.total ? Math.round((data.unlockedCount / data.total) * 100) : 0
  return (
    <section className="stack ach-screen">
      <ScreenHeader title={t('ach.title')}>
        <div className="ach-progress" aria-label={t('ach.progress', { count: data.unlockedCount, total: data.total })}>
          <span className="ach-progress-text">{t('ach.progress', { count: data.unlockedCount, total: data.total })}</span>
          <span className="ach-progress-bar"><span style={{ width: `${pct}%` }} /></span>
        </div>
      </ScreenHeader>
      {data.unlockedCount === 0 && <Notice kind="info">{t('ach.empty')}</Notice>}
      {ORDER.map((cat) => {
        const rows = data.rows.filter((r) => r.category === cat)
        if (!rows.length) return null
        return (
          <div className="panel ach-group" key={cat}>
            <div className="panel-title">
              {t(`ach.cat.${cat}` as never)} <span className="muted">{rows.filter((r) => r.unlocked).length}/{rows.length}</span>
            </div>
            <ul className="ach-grid">
              {rows.map((r) => {
                const secret = r.hidden && !r.unlocked
                return (
                  <li key={r.id} className={`ach-card${r.unlocked ? ' unlocked' : ' locked'}`} tabIndex={0}
                    aria-label={`${secret ? t('ach.hiddenName') : achievementName(r.id)}. ${r.unlocked ? t('ach.unlockedOn', { season: seasonLabel(r.year ?? 0) }) : t('ach.locked')}`}>
                    <span className="ach-icon"><Icon size={20}>{r.unlocked ? <Icons.Trophy /> : <Icons.Lock />}</Icon></span>
                    <span className="ach-body">
                      <span className="ach-name">{secret ? t('ach.hiddenName') : achievementName(r.id)}</span>
                      <span className="ach-desc">{secret ? t('ach.hiddenDesc') : achievementDesc(r.id)}</span>
                      <span className="ach-when">{r.unlocked ? t('ach.unlockedOn', { season: seasonLabel(r.year ?? 0) }) : t('ach.locked')}</span>
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </section>
  )
}
