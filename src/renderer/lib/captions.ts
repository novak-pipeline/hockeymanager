/**
 * captions.ts — which lower captions may be up over the picture that is on now.
 *
 * A caption about a man belongs to the shot of that man, or to the wide shot; over somebody else's face it names the wrong
 * man. One that is due at the wrong moment waits, counts its time only while it is seen, and is dropped when it is stale.
 * Pure: the viewer asks the renderer what it is showing (shotNow) and steps the desk once a picture.
 */
import type { OverlayCue } from '../../render2d/broadcast/types'

/** What the picture is: the game camera, a shot of one man, a replay, or a view with no man of its own (a faceoff, the crowd). */
export interface ShotOn {
  kind: 'wide' | 'man' | 'replay' | 'other'
  who?: string
  /** Seconds until the next planned cut. */
  untilS: number
}

export const WIDE: ShotOn = { kind: 'wide', untilS: Infinity }

/** The men a caption is about; none = the clubs or the night. `call`: a referee's call, at home over the referee too. */
export interface CaptionOwner {
  players: readonly string[]
  call?: boolean
}

export function captionFits(owner: CaptionOwner, shot: ShotOn): boolean {
  if (shot.kind === 'wide') return true
  if (shot.kind !== 'man' || !shot.who) return false
  return owner.players.includes(shot.who) || (owner.call === true && shot.who === 'referee')
}

/** Whose caption an overlay is; null = not a lower caption about somebody (tags over a man's head, the lines strip, full-screen cards). */
export function overlayOwner(d: OverlayCue['data']): CaptionOwner | null {
  switch (d.kind) {
    case 'penaltyCall': return { players: [d.playerId], call: true }
    case 'lowerThird': return { players: [d.goal.scorerId] }
    case 'milestone': return { players: [d.playerId] }
    case 'injuryCard': return { players: [d.playerId] }
    case 'fightCard': return { players: [d.homeId, d.awayId] }
    default: return null
  }
}

/** A caption that has been read this long is not brought back after a cut. */
const READ_S = 3.5
/** It does not go up over the game camera with a cut this near (a call does: it stays on over the referee and the man). */
const ROOM_S = 3
/** After this long without its picture it is dropped (replays not counted). */
const STALE_S = 16

interface Item {
  id: string
  owner: CaptionOwner
  holdS: number
  up: boolean
  shownS: number
  waitedS: number
}

export class CaptionDesk {
  private items: Item[] = []

  /** `first`: ahead of what is waiting (a penalty call before a story). */
  add(id: string, owner: CaptionOwner, holdS: number, first = false): void {
    const it: Item = { id, owner, holdS, up: false, shownS: 0, waitedS: 0 }
    this.items = this.items.filter((q) => q.id !== id)
    if (first) this.items.unshift(it)
    else this.items.push(it)
  }

  clear(): void {
    this.items = []
  }

  get waiting(): number {
    return this.items.length
  }

  /** One picture later: the caption that is up, or null. One at a time, the first in line that belongs to this shot. */
  step(dtS: number, shot: ShotOn): string | null {
    const dt = Math.max(0, Math.min(0.25, dtS))
    let up: string | null = null
    for (const it of this.items) {
      const ok = up === null && captionFits(it.owner, shot) && (it.up || it.owner.call === true || shot.kind === 'man' || shot.untilS >= ROOM_S)
      if (it.up && !ok && it.shownS >= READ_S) it.shownS = it.holdS
      it.up = ok && it.shownS < it.holdS
      if (it.up) {
        up = it.id
        it.shownS += dt
      } else if (shot.kind !== 'replay') it.waitedS += dt
    }
    this.items = this.items.filter((it) => it.shownS < it.holdS && it.waitedS < STALE_S)
    return up
  }
}
