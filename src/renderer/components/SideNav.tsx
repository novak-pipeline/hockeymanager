import type { DashboardView } from '../../worker/protocol'
import { useNav } from './NavContext'
import { buildNav } from './navConfig'
import { NavIcon } from './NavIcon'
import { t, useT } from '../i18n'
import { MusicMini } from './MusicMini'

/**
 * FM-style left sidebar: a flat, labelled list of every top-level destination.
 * Clicking opens that destination's primary screen; sub-views appear as page
 * tabs (see <SubTabBar>). The active item is the one whose `match` includes the
 * current screen.
 */
export function SideNav(props: { dashboard: DashboardView | null }): JSX.Element {
  const nav = useNav()
  useT()
  const phase = props.dashboard?.phase ?? 'regularSeason'
  const unread = props.dashboard?.unreadNews ?? 0
  const deskCalls = props.dashboard?.offseasonDecisions ?? 0
  const texts = props.dashboard?.phoneUnread ?? 0
  const packs = props.dashboard?.cardPacks ?? 0
  const items = buildNav(phase)

  return (
    <nav className="sidebar">
      <div className="sidebar-scroll">
        {items.map((item, i) => {
          const active = item.match.includes(nav.screen)
          const newSection = i > 0 && items[i - 1]!.section !== item.section
          return (
            <div key={item.id}>
              {newSection && <div className="sidebar-divider" />}
              <button
                className={active ? 'sidebar-item active' : 'sidebar-item'}
                onClick={() => nav.navigate(item.screen)}
                title={item.label}
              >
                <NavIcon name={item.icon} active={active} />
                <span className="sidebar-label">{item.label}</span>
                {item.badge === 'unread' && unread > 0 && (
                  <span className="sidebar-badge">{unread > 9 ? '9+' : unread}</span>
                )}
                {item.badge === 'phone' && texts > 0 && <span className="sidebar-badge">{texts > 9 ? '9+' : texts}</span>}
                {item.badge === 'cards' && packs > 0 && (
                  <span className="sidebar-badge" title={t('nav.packs', { count: packs })}>{packs > 9 ? '9+' : packs}</span>
                )}
                {item.badge === 'offseason' && deskCalls > 0 && (
                  <span className="sidebar-badge" title={t('nav.deskWaiting', { count: deskCalls })}>{deskCalls > 9 ? '9+' : deskCalls}</span>
                )}
              </button>
            </div>
          )
        })}
      </div>
      <MusicMini />
    </nav>
  )
}
