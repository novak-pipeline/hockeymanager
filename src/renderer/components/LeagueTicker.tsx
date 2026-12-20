import { useEffect, useState } from 'react'
import type { ScoreboardView, LeagueWireView, InboxView } from '../../engine/career/views'
import type { DashboardView } from '../../worker/protocol'
import { Icons } from './icons'
import { Icon } from './primitives'
import { useClient, useScreenData } from '../hooks/useSim'
import { useNav } from './NavContext'
import { fmtDate } from './format'

/**
 * The LED ribbon under the top bar (Home only). Presentation-only:
 * it consumes views the engine already emits (scoreboard, transactions ledger,
 * news) and refreshes on the global version bus after every sim. Three modes —
 * around-the-league Scores (led by your own next game and who is out), the
 * transactions/streaks Wire, and headline News.
 * Toggleable, pauses on hover, click-to-deep-link, honours prefers-reduced-motion.
 */

type Mode = 'scores' | 'wire' | 'news'
const MODES: Mode[] = ['scores', 'wire', 'news']
const MODE_LABEL: Record<Mode, string> = { scores: 'Scores', wire: 'Wire', news: 'News' }
const LS_MODE = 'hg.ticker.mode'
const LS_ON = 'hg.ticker.on'

interface TickerItem {
  key: string
  text: string
  accent?: boolean | undefined
  onClick: () => void
}

export function LeagueTicker(props: { dashboard: DashboardView | null }): JSX.Element {
  const client = useClient()
  const nav = useNav()
  const [on, setOn] = useState(() => localStorage.getItem(LS_ON) !== '0')
  const [mode, setMode] = useState<Mode>(() => {
    const saved = localStorage.getItem(LS_MODE)
    return MODES.includes(saved as Mode) ? (saved as Mode) : 'scores'
  })

  useEffect(() => { localStorage.setItem(LS_ON, on ? '1' : '0') }, [on])
  useEffect(() => { localStorage.setItem(LS_MODE, mode) }, [mode])

  const scoreboard = useScreenData<ScoreboardView>(
    () => client.getScoreboard(),
    (r) => (r.type === 'scoreboard' ? r.scoreboard : null)
  )
  const wire = useScreenData<LeagueWireView>(
    () => client.getLeagueWire(),
    (r) => (r.type === 'leagueWire' ? r.leagueWire : null)
  )
  const inbox = useScreenData<InboxView>(
    () => client.getInbox(),
    (r) => (r.type === 'inbox' ? r.inbox : null)
  )

  if (!on) {
    return (
      <div className="ticker ticker--collapsed">
        <button className="ticker-handle" onClick={() => setOn(true)} title="Show the league ticker">
          ▸ League Ticker
        </button>
      </div>
    )
  }

  let items: TickerItem[]
  if (mode === 'scores') {
    const next = props.dashboard?.nextGame
    const own: TickerItem[] = [
      ...(next
        ? [{
            key: 'next',
            text: `Next: ${next.home ? 'vs' : '@'} ${next.opponentName}, ${fmtDate(next.date)}`,
            accent: true,
            onClick: () => nav.navigate('calendar'),
          }]
        : []),
      ...(props.dashboard?.injuries ?? []).map((p) => ({
        key: `inj-${p.playerId}`,
        text: `${p.name}: ${p.injury.description}, ${p.injury.gamesRemaining} ${p.injury.gamesRemaining === 1 ? 'game' : 'games'}`,
        onClick: () => nav.navigate('teamMedical'),
      })),
    ]
    items = own.concat((scoreboard.data?.entries ?? [])
      .filter((e) => e.final)
      .map((e) => ({
        key: e.gameId,
        // Away @ Home is the broadcast convention; star the bigger margin.
        text: `${e.awayAbbr} ${e.awayGoals} – ${e.homeGoals} ${e.homeAbbr}`,
        accent: Math.abs(e.homeGoals - e.awayGoals) >= 4,
        onClick: () => nav.navigate('leagueScoreboard'),
      })))
  } else if (mode === 'wire') {
    items = (wire.data?.items ?? []).map((it, i) => ({
      key: `${it.kind}-${i}`,
      text: it.text,
      accent: it.accent,
      onClick: () => nav.navigate(it.kind === 'streak' ? 'standings' : 'leagueTransactions'),
    }))
  } else {
    // News: recent headlines from the feed (newest first).
    items = (inbox.data?.items ?? [])
      .slice(0, 25)
      .map((n) => ({
        key: n.id,
        text: n.headline,
        accent: !n.read,
        onClick: () => nav.navigate('inbox'),
      }))
  }

  // Keep a CONSTANT crawl speed (px/sec) across every mode by scaling the
  // duration to the total text width, not the item count — so long news
  // headlines crawl at the same pace as short scores instead of racing past.
  const totalChars = items.reduce((sum, it) => sum + it.text.length + 4, 0)
  const durationSec = Math.max(18, totalChars * 0.3)

  return (
    <div className="ticker">
      <div className="ticker-controls">
        <span className="ticker-brand">{MODE_LABEL[mode].toUpperCase()}</span>
        {MODES.map((m) => (
          <button
            key={m}
            className={`ticker-mode ${mode === m ? 'is-active' : ''}`}
            onClick={() => setMode(m)}
          >
            {MODE_LABEL[m]}
          </button>
        ))}
        <button className="ticker-hide" onClick={() => setOn(false)} title="Hide the ticker" aria-label="Hide the ticker">
          <Icon size={14}><Icons.Close /></Icon>
        </button>
      </div>
      <div className="ticker-viewport">
        {items.length === 0 ? (
          <span className="ticker-empty">
            {mode === 'scores'
              ? 'No final scores yet — sim a day to see results.'
              : mode === 'wire'
                ? 'No transactions on the wire yet.'
                : 'No news yet.'}
          </span>
        ) : (
          // Two copies of the track give a seamless loop; the second is aria-hidden.
          <div className="ticker-track" style={{ animationDuration: `${durationSec}s` }}>
            {[0, 1].map((copy) => (
              <div className="ticker-run" key={copy} aria-hidden={copy === 1}>
                {items.map((it) => (
                  <button
                    key={`${copy}-${it.key}`}
                    className={`ticker-item ${it.accent ? 'is-accent' : ''}`}
                    onClick={it.onClick}
                    tabIndex={copy === 1 ? -1 : 0}
                  >
                    {it.text}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
