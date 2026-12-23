/**
 * GOOD LOOKS IN THE SLOT, read off the event stream (owner, 2026-12-14 and again 2026-12-22: "there's still so many times a player
 * will get a great position in the slot and pass it backwards instead of just shooting"). A look is what a viewer would call one,
 * drawn from the picture and not from the engine's own rules (brain.ts SLOT_LOOK / DANGER):
 *   - the man with the puck within `ft` of the net and between the dots (`halfW`), not at a sharp angle (`deg`);
 *   - his body to the net or side-on to it (`faceDeg`);
 *   - nobody of theirs in the shooting lane (`laneFt` either side of the line, their goalie apart);
 *   - nobody on him (`roomFt`).
 * It opens on the first frame all of that is true and is followed until he shoots, passes, loses it, or skates out of the area.
 * Pure: a stream in, a list of looks out. Every strength (`pp` marks a man advantage), empty nets left out.
 */
import type { FrameEvent, GameStream } from '@domain'
import { playAbsT } from '@domain/streamTime'

export const LOOK = { ft: 35, halfW: 22, deg: 58, faceDeg: 110, laneFt: 2.5, roomFt: 5, minDx: 4, outFt: 40, outHalfW: 26, backFt: 5, slotFt: 30, openFt: 8, betterFt: 2, wideDeg: 40, midDeg: 25 }

export type LookEnd = 'shot' | 'pass forward' | 'pass across' | 'pass back' | 'carried out' | 'carried behind' | 'lost'

export interface SlotLook {
  id: string
  end: LookEnd
  period: number
  /** Period clock at the opening and at the end (s), and the playback second it opened and ended. */
  t: number
  endT: number
  playT: number
  endPlayT: number
  /** Seconds from the look opening to what he did; seconds of it with the look on. */
  holdS: number
  onS: number
  /** The look was still on at the last frame he had it (within `0.5 s` of the pass or the shot). */
  onAtEnd: boolean
  /** Where it opened: ft from the net, ft off the middle. */
  dist: number
  off: number
  /** Lane clear, and ft to the nearest of them, when it opened. */
  clear: boolean
  room: number
  /** How he came by it. */
  how: 'pass' | 'carry' | 'loose'
  pp: boolean
  /** A pass: ft it went back, and whether a viewer would agree with it - his own look had gone, or the man it went to had a better one (as near the net, or in the middle when he was wide of it; open, a clear lane). */
  backBy?: number
  agreed?: boolean
}

interface Man { id: string; x: number; y: number; f: number | null }

/** x is ft out from the goal line attacked, y ft off the middle. */
function laneClear(x: number, y: number, opps: readonly Man[]): boolean {
  const L = Math.max(1, Math.hypot(x, y))
  for (const o of opps) {
    const u = ((x - o.x) * x + (y - o.y) * y) / L
    if (u > 1.5 && u < L - 4 && Math.abs((x - o.x) * y - (y - o.y) * x) / L < LOOK.laneFt) return false
  }
  return true
}

const near = (x: number, y: number, opps: readonly Man[]): number => opps.reduce((m, o) => Math.min(m, Math.hypot(o.x - x, o.y - y)), Infinity)

/** `L` loosens the definition for the cases just outside it (bodies in the lane: `laneFt` 0; further out: `ft`); each look says whether the lane was clear when it opened. */
export function slotLooks(stream: GameStream, L: typeof LOOK = LOOK): SlotLook[] {
  const out: SlotLook[] = []
  let live = false
  let fr = null as { c: string | null; me: Man[]; opp: Man[]; home: boolean; a: number } | null
  let v = null as (SlotLook & { lastOn: number }) | null
  let hadId: string | null = null
  let lastPass = -9
  let play = 0
  const close = (end: LookEnd, e: { t: number }, at: number, pass?: { backBy: number; better: boolean }): void => {
    if (!v) return
    v.end = end
    v.endT = e.t
    v.endPlayT = at
    v.holdS = at - v.playT
    v.onAtEnd = at - v.lastOn <= 0.5
    if (pass) {
      v.backBy = pass.backBy
      v.agreed = !v.onAtEnd || pass.better
    }
    const { lastOn, ...look } = v
    void lastOn
    out.push(look)
    v = null
  }
  const read = (f: FrameEvent): void => {
    const c = f.puckCarrier as string | null
    const home = f.home.some((s) => s.player === c)
    const own = home ? f.homeGoalie : f.awayGoalie
    const theirs = home ? f.awayGoalie : f.homeGoalie
    // the net attacked: the one their goalie stands in (an empty one: the far end from ours)
    const a = Math.abs(theirs.pos.x) > 0.5 ? Math.sign(theirs.pos.x) : -Math.sign(own.pos.x || 1)
    const man = (s: FrameEvent['home'][number]): Man => ({ id: s.player as string, x: 89 - s.pos.x * 100 * a, y: s.pos.y * 42.5 * a, f: s.facing === undefined ? null : s.facing + (a < 0 ? Math.PI : 0) })
    const me = (home ? f.home : f.away).map(man)
    const opp = (home ? f.away : f.home).map(man)
    fr = { c, me, opp, home, a }
    const m = c === null ? undefined : me.find((q) => q.id === c)
    const emptied = Math.abs(theirs.pos.x) < 0.5
    if (v && (!live || !m || v.id !== c)) {
      // (a shot or a pass closes it at its own event; a frame with the puck off his stick is a loss)
      close('lost', f, play)
    }
    if (!live || !m || emptied) {
      hadId = c
      return
    }
    const d = Math.hypot(m.x, m.y)
    if (v && (d > L.outFt || Math.abs(m.y) > L.outHalfW || m.x < 1)) close(m.x < 1 ? 'carried behind' : 'carried out', f, play)
    // facing: 0 = toward +x of the rink, which is the net attacked once turned; the net is (m.x, -m.y) from him
    const facing = m.f === null ? 0 : Math.abs(Math.atan2(Math.sin(m.f - Math.atan2(-m.y, m.x)), Math.cos(m.f - Math.atan2(-m.y, m.x))))
    const on = d < L.ft && Math.abs(m.y) < L.halfW && m.x > L.minDx && (Math.atan2(Math.abs(m.y), m.x) * 180) / Math.PI < L.deg &&
      (facing * 180) / Math.PI < L.faceDeg && near(m.x, m.y, opp) > L.roomFt && (L.laneFt <= 0 || laneClear(m.x, m.y, opp))
    if (on && !v) {
      v = { id: m.id, end: 'lost', period: f.period, t: f.t, endT: f.t, playT: play, endPlayT: play, holdS: 0, onS: 0, onAtEnd: true, dist: d, off: Math.abs(m.y), clear: laneClear(m.x, m.y, opp), room: near(m.x, m.y, opp), how: hadId === c ? 'carry' : play - lastPass < 2 ? 'pass' : 'loose', pp: me.length > opp.length, lastOn: play }
    }
    if (v && on) {
      v.onS += Math.min(0.25, play - v.lastOn)
      v.lastOn = play
    }
    hadId = c
  }
  for (const e of stream) {
    play = playAbsT(e)
    if (e.type === 'faceoff') live = true
    else if (e.type === 'whistle' || e.type === 'periodEnd') {
      if (v) close('lost', e, play)
      live = false
    } else if (e.type === 'shot' || e.type === 'missedShot' || e.type === 'blockedShot') {
      // (a tip is credited to the tipper: the man who let it go is `tippedFrom`; a block is written when it hits the blocker, after the
      // frames already show the puck off his stick: that look, just closed as lost, was a shot)
      const by = ('tippedFrom' in e && e.tippedFrom ? e.tippedFrom.by : e.shooter) as string
      const last = out[out.length - 1]
      if (v && by === v.id) close('shot', e, play)
      else if (e.type === 'blockedShot' && last && last.end === 'lost' && last.id === by && play - last.endPlayT < 1.5) last.end = 'shot'
    } else if (e.type === 'pass') {
      if (v && (e.from as string) === v.id && fr) {
        const f = fr
        const bx = 89 - e.b.x * 100 * f.a
        const by = e.b.y * 42.5 * f.a
        const ax = 89 - e.a.x * 100 * f.a
        const ay = e.a.y * 42.5 * f.a
        const back = bx - ax
        const d = Math.hypot(bx, by)
        const deg = (x: number, y: number): number => (Math.atan2(Math.abs(y), Math.max(x, 0.1)) * 180) / Math.PI
        const better = d < L.slotFt && bx > L.minDx && (d < Math.hypot(ax, ay) + L.betterFt || (deg(ax, ay) > L.wideDeg && deg(bx, by) < L.midDeg)) && near(bx, by, f.opp) > L.openFt && laneClear(bx, by, f.opp)
        close(back > L.backFt ? 'pass back' : back < -L.backFt ? 'pass forward' : 'pass across', e, play, { backBy: back, better })
      }
      lastPass = play
    } else if (e.type === 'frame') read(e)
  }
  return out
}

export interface LookSplit {
  n: number
  by: Record<LookEnd, number>
  /** Passes back, and carries out or behind, with the look still on and no better man: what the owner complains about. */
  wasted: number
  holdS: number
}

export function lookSplit(looks: readonly SlotLook[]): LookSplit {
  const by: Record<LookEnd, number> = { shot: 0, 'pass forward': 0, 'pass across': 0, 'pass back': 0, 'carried out': 0, 'carried behind': 0, lost: 0 }
  let wasted = 0
  let holdS = 0
  for (const l of looks) {
    by[l.end]++
    holdS += l.holdS
    if (l.onAtEnd && ((l.end === 'pass back' && !l.agreed) || l.end === 'carried out')) wasted++
  }
  return { n: looks.length, by, wasted, holdS: holdS / Math.max(1, looks.length) }
}
