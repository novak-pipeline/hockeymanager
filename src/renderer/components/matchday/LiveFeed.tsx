/**
 * The match's play-by-play. It stays on the newest line by itself; scroll up and it holds still where you are reading, with a small
 * button back to the live line (Max, 2026-12-25: "I always want to bump down to the bottom unless I want to go back").
 */
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { CommentaryLine } from '@render2d'

/** How many lines are kept to scroll back through: about a whole game's. */
export const FEED_KEEP = 400
/** Within this of the foot (px) he is at the live line. */
const FOOT = 24
export const atFoot = (e: { scrollHeight: number; scrollTop: number; clientHeight: number }): boolean => e.scrollHeight - e.scrollTop - e.clientHeight <= FOOT

export const LiveFeed = memo(function LiveFeed(props: { lines: readonly CommentaryLine[]; empty: string }): JSX.Element {
  const { lines } = props
  const box = useRef<HTMLDivElement>(null)
  const live = useRef(true)
  const [away, setAway] = useState(false)
  const toFoot = useCallback(() => {
    live.current = true
    setAway(false)
    const el = box.current
    if (el) el.scrollTop = el.scrollHeight
  }, [])
  // (before the picture: a new line is never seen below the edge first)
  useLayoutEffect(() => { if (live.current) toFoot() }, [lines, toFoot])
  // the panel grows and shrinks with the window
  useLayoutEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => { if (live.current) toFoot() })
    ro.observe(el)
    return () => ro.disconnect()
  }, [toFoot])
  return (
    <div className="md-feed">
      <div className="md-feed-box" ref={box} onScroll={(e) => { live.current = atFoot(e.currentTarget); setAway(!live.current) }}>
        {lines.length === 0 ? <div className="md-feed-empty">{props.empty}</div> : lines.map((line, i) => (
          <div key={`${line.absT}-${line.text}-${i > 0 && lines[i - 1]!.absT === line.absT && lines[i - 1]!.text === line.text ? i : ''}`} className={`md-feed-line i${line.importance}`}>
            <span className="t">{line.clock}</span>{line.text}
          </div>
        ))}
      </div>
      {away && <button className="md-feed-live" onClick={toFoot}>Back to live</button>}
    </div>
  )
})
