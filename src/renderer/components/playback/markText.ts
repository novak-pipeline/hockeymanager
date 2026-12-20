/** What a mark says when you point at it: the sheet's facts, no sentences. */
import type { PlaybackMark } from '../../../render2d/playback/marks'

const PERIOD = ['', '1st', '2nd', '3rd']
export const periodName = (p: number): string => PERIOD[p] ?? (p === 4 ? 'OT' : `OT${p - 3}`)

export const surname = (full: string): string => {
  const parts = full.trim().split(/\s+/)
  return parts.length > 1 ? parts.slice(1).join(' ') : full
}

/** How he was hurt, by the stream's cause. */
const HURT: Record<string, string> = {
  fight: 'Hurt in the fight', hit: 'Hurt on the hit', boards: 'Hurt going into the boards', block: 'Hurt blocking a shot',
  tangle: 'Hurt in a tangle', fall: 'Hurt in a fall', nonContact: 'Pulled up hurt',
}

export function markText(m: PlaybackMark, names: Record<string, string>, abbrs: { home: string; away: string }): { title: string; detail: string; when: string } {
  const n = (id: string | undefined): string => (id ? surname(names[id] ?? '') : '')
  const when = `${periodName(m.period)} ${Math.floor(m.clock / 60)}:${String(Math.floor(m.clock % 60)).padStart(2, '0')}`
  const team = m.side ? abbrs[m.side] : ''
  switch (m.kind) {
    case 'goal': {
      const helpers = m.who.slice(1).map(n)
      const s = m.score
      return { title: `${team} goal: ${n(m.who[0])}${m.note ? ` (${m.note})` : ''}`, detail: [helpers.length ? `from ${helpers.join(' and ')}` : 'unassisted', s ? `${abbrs.away} ${s.away}, ${abbrs.home} ${s.home}` : ''].filter(Boolean).join(' · '), when }
    }
    case 'penalty': return { title: `${team} penalty: ${n(m.who[0])}`, detail: m.note ?? '', when }
    case 'fight': return { title: 'Fight', detail: `${n(m.who[0])} and ${n(m.who[1])}`, when }
    case 'injury': return { title: `${team} injury: ${n(m.who[0])}`, detail: HURT[m.note ?? ''] ?? '', when }
    case 'bigHit': return { title: `Big hit: ${n(m.who[0])}`, detail: `on ${n(m.who[1])}`, when }
    case 'bigSave': return { title: `Big save: ${n(m.who[0])}`, detail: `on ${n(m.who[1])}`, when }
    case 'period': return { title: `End of ${m.period <= 3 ? `the ${periodName(m.period)}` : periodName(m.period)}`, detail: '', when }
  }
}
