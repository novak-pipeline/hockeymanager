/** The playback bar's hockey glyphs: our own line drawings on a 24 grid, one colour (currentColor). */
import type { MarkKind } from '../../../render2d/playback/marks'

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

export function MarkIcon({ kind, size = 14 }: { kind: MarkKind; size?: number }): JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      {kind === 'goal' && ( // the lamp, lit
        <g {...S}>
          <path d="M7 15a5 5 0 0 1 10 0v2H7z" fill="currentColor" />
          <path d="M5.5 20.5h13M12 3.5v2.6M4.2 7.2l2 1.8M19.8 7.2l-2 1.8" />
        </g>
      )}
      {kind === 'penalty' && ( // the referee's arm up
        <g {...S}>
          <circle cx="9" cy="8.5" r="2.6" fill="currentColor" />
          <path d="M4.5 20.5v-3.2a4.4 4.4 0 0 1 8.8 0v3.2M12.6 14.6l3.2-4V3.5" />
          <path d="M14 3.5h3.6" />
        </g>
      )}
      {kind === 'fight' && ( // two gloves on the ice
        <g {...S}>
          <path d="M3.5 17.5v-6a2.4 2.4 0 0 1 4.8 0v2.2l1.6-.7a1.6 1.6 0 0 1 1.2 3l-2.8 1.5z" />
          <path d="M20.5 17.5v-6a2.4 2.4 0 0 0-4.8 0v2.2l-1.6-.7a1.6 1.6 0 0 0-1.2 3l2.8 1.5z" />
          <path d="M3.5 20.5h5M15.5 20.5h5M12 4v3M8.6 5l1 2M15.4 5l-1 2" />
        </g>
      )}
      {kind === 'injury' && (
        <g {...S} strokeWidth={3}><path d="M12 5v14M5 12h14" /></g>
      )}
      {kind === 'bigHit' && ( // a shoulder into the boards
        <g {...S}><path d="M19.5 3.5v17" strokeWidth={3} /><path d="M3.5 12h10M9.5 7.5 14 12l-4.5 4.5M16 6.5l-1.5-2M16 17.5l-1.5 2" /></g>
      )}
      {kind === 'bigSave' && ( // a goalie pad, the puck off it
        <g {...S}><path d="M5 3.5h6l1 13.5 4.5 1v2.5H6z" fill="currentColor" fillOpacity={0.35} /><ellipse cx="18.5" cy="8.5" rx="3" ry="1.8" fill="currentColor" /></g>
      )}
      {kind === 'period' && ( // the horn
        <g {...S}><path d="M4 10v4h3.5l6 4.5v-13l-6 4.5z" fill="currentColor" /><path d="M17 9.2a4 4 0 0 1 0 5.6M19.6 6.8a7.4 7.4 0 0 1 0 10.4" /></g>
      )}
    </svg>
  )
}
