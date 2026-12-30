/**
 * The war room's items as arguments (scoutRoom.ts): the same choices, ids and
 * defaults preDraftMeeting.ts builds, with the scouts who saw the kid making
 * their own case for each side of it. An item nobody can argue about stays the
 * plain card it was. Pure and seeded.
 */
import type { PreDraftItem } from './preDraftMeeting'
import { caseFor, moreOf, ord, react, speakCases, splitEnds, type Case, type ScoutAsk, type ScoutAskOption, type ScoutKid, type ScoutRank, type ScoutSeat, type ScoutView } from './scoutRoom'
import { lastNameOf, type Stance } from './meetingTakes'
import type { EyeLens } from './scoutEye'

export interface WarRoomAsk {
  /** The item's id. */
  id: string
  title: string
  ask: ScoutAsk
  options: Array<Omit<ScoutAskOption, 'action' | 'detail'>>
  defaultOptionId: string
}

interface Row { p: ScoutSeat; stance: Stance; c: Case; v?: ScoutView | undefined }

const joined = (lines: ReadonlyArray<{ text: string }>): string => lines.map((l) => l.text).join(' ')

export function warRoomAsks(items: readonly PreDraftItem[], kids: ReadonlyMap<string, ScoutKid>, seats: ReadonlyMap<string, ScoutSeat>, key0: string, used: Set<string>): WarRoomAsk[] {
  const out: WarRoomAsk[] = []
  for (const it of items) {
    if (it.info || it.options.length < 2) continue
    const ids = it.options.flatMap((o) => (o.action.type === 'boost' || o.action.type === 'sink' || o.action.type === 'dnd' ? [o.action.id] : []))
    const kid = kids.get(ids[0] ?? '')
    const speaker = seats.get(it.speakerId)
    const key = `${key0}:${it.id}`
    const has = (id: string): boolean => it.options.some((o) => o.id === id)
    const said = new Set<string>()
    const rows: Row[] = []
    const own = (v: ScoutView | undefined, stance: Stance): void => {
      if (!v || rows.some((r) => r.p.id === v.scout.id)) return
      const c = caseFor(v, stance, `${key}:${v.scout.id}`, said, used, true)
      if (c) rows.push({ p: v.scout, stance, c, v })
    }
    const written = (id: string, stance: Stance, text: string): void => {
      const p = seats.get(id)
      if (p && text && !rows.some((r) => r.p.id === p.id)) rows.push({ p, stance, c: { text, kind: 'written' } })
    }
    const lowest = (not: string | undefined): ScoutView | undefined => kid && [...kid.views].filter((v) => v.scout.id !== not && v.lean < -0.5).sort((a, b) => b.rank - a.rank)[0]
    const highest = (not: string | undefined): ScoutView | undefined => kid && [...kid.views].filter((v) => v.scout.id !== not && v.lean > 0.5).sort((a, b) => a.rank - b.rank)[0]
    let sides: [string, string]
    let why: string
    let options: WarRoomAsk['options']
    const men = [...new Set(ids)].flatMap((id) => { const k = kids.get(id); return k ? [k] : [] })

    if (has('hi') && has('lo') && kid) {
      const e = splitEnds(kid)
      if (!e) continue
      own(e.hi, 'for'); own(e.lo, 'against')
      if (rows.length < 2) continue
      const [H, W] = [lastNameOf(e.hi.scout.name), lastNameOf(e.lo.scout.name)]
      sides = [`Higher, ${ord(e.hi.rank)}`, `Lower, ${ord(e.lo.rank)}`]
      why = `${e.hi.scout.name} has him ${ord(e.hi.rank)}. ${e.lo.scout.name} has him ${ord(e.lo.rank)}.`
      options = [
        { id: 'hi', side: 'for', label: `Go with ${H}`, stake: `He's ${ord(kid.book)} on the public lists. If ${H} is wrong, you take him too early`, result: `We push ${kid.name} up our list for draft day` },
        { id: 'lo', side: 'against', label: `Go with ${W}`, stake: `If ${H} is right, another club gets him`, result: `We push ${kid.name} down our list for draft day` },
        { id: 'room', side: 'none', label: 'Leave him where he is', stake: 'Neither man gets his way', result: `${kid.name} stays around ${ord(kid.ours)}, where the scouts average out` },
      ]
    } else if (has('boost') && kid) {
      // The scout who wants him, and whoever of ours saw something else. His old calls come back with him.
      const mine = kid.views.find((v) => v.scout.id === speaker?.id)
      own(mine, 'for')
      if (rows.length === 0) written(it.speakerId, 'for', it.intro[0]?.text ?? '')
      const callback = it.intro.slice(1)
      if (rows[0] && callback.length > 0) rows[0].c = { ...rows[0].c, text: `${rows[0].c.text} ${joined(callback)}` }
      own(lowest(speaker?.id), 'against')
      written(it.replies?.[0]?.speakerId ?? '', 'against', joined(it.replies ?? []))
      const L = lastNameOf(kid.name)
      sides = [`Move ${L} up`, 'Leave him']
      why = `Our board has him ${ord(kid.ours)}, the public lists ${ord(kid.book)}.`
      const up = it.options.find((o) => o.id === 'boost')!
      options = [
        { id: 'boost', side: 'for', label: up.label, stake: `Somebody you have ahead of him may go to another club`, result: up.detail },
        { id: 'hold', side: 'against', label: 'Leave him where he is', stake: speaker ? `${speaker.name} said it in front of the room, and he'll remember` : '', result: `${kid.name} stays around ${ord(kid.ours)} on our list` },
      ]
    } else if (has('dnd') && kid) {
      written(it.speakerId, 'for', joined(it.intro))
      own(highest(speaker?.id), 'against')
      const L = lastNameOf(kid.name)
      sides = ['Take him off', 'Keep him on']
      why = `Our board has him ${ord(kid.ours)}, the public lists ${ord(kid.book)}.`
      options = [
        { id: 'dnd', side: 'for', label: 'Take him off our board', stake: `If ${L} turns out fine, he does it for somebody else`, result: `${kid.name} won't be picked or recommended on draft day` },
        { id: 'keep', side: 'against', label: 'Keep him on the board', stake: 'You could spend a pick on the problem', result: `${kid.name} stays around ${ord(kid.ours)} on our list` },
      ]
    } else if (it.options.some((o) => o.id.startsWith('slp:')) && kid) {
      written(it.speakerId, 'for', joined(it.intro))
      own(lowest(speaker?.id), 'against')
      sides = [`For ${lastNameOf(kid.name)}`, 'Not yet']
      why = men.length > 1 ? 'We have each of them well ahead of the public lists.' : `Our board has him ${ord(kid.ours)}, the public lists ${ord(kid.book)}.`
      options = it.options.map((o) => ({
        id: o.id, side: o.id === `slp:${kid.id}` ? 'for' as const : o.id === 'hold' ? 'against' as const : 'none' as const, label: o.label,
        stake: o.id === 'hold' ? 'Another club may have found one of them' : 'You could be taking him a round early', result: o.id === 'hold' ? o.detail : 'He goes higher on our list for draft day',
      }))
    } else if (has('bpa') && has('need')) {
      const need = it.options.find((o) => o.id === 'need')!
      const bpa = it.options.find((o) => o.id === 'bpa')!
      written(it.speakerId, 'against', joined(it.intro))
      const coach = it.replies?.[0]
      if (coach) {
        // He backs the need when it is his kind of player; otherwise he wants something else, and only the open board gives it to him.
        const same = need.action.type === 'plan' && coach.text.toLowerCase().includes(need.label.replace(/^Lean to /, '').toLowerCase())
        written(coach.speakerId, same ? 'against' : 'for', coach.text)
      }
      sides = ['Best available', need.label]
      why = it.facts?.[0] ? `${it.facts[0]}.` : ''
      options = [
        { id: 'bpa', side: 'for', label: bpa.label, stake: 'The hole in the system stays a hole', result: bpa.detail },
        { id: 'need', side: 'against', label: need.label, stake: 'You could pass on a better player', result: need.detail },
      ]
    } else continue
    if (rows.length === 0) continue

    const cast = rows.map((r) => r.p)
    const takes = speakCases(rows, cast, key, used)
    const ranked = rows.filter((r) => r.v)
    const lens = rows.flatMap((r): Array<[string, EyeLens]> => (r.c.lens ? [[r.p.id, r.c.lens]] : []))
    const ranks: ScoutRank[] | undefined = kid && men.length === 1 && kid.views.length > 0 ? [
      ...(ranked.length > 0 ? ranked.map((r) => r.v!) : kid.views.slice(0, 3)).map((v) => ({ name: v.scout.name, rank: v.rank, scoutId: v.scout.id, ...(v.scout.faceId ? { faceId: v.scout.faceId } : {}) })),
      { name: 'Our board', rank: kid.ours, mark: 'ours' as const }, { name: 'Public lists', rank: kid.book, mark: 'book' as const },
    ] : undefined
    // Everybody has him in the same place: a ruler would only draw one dot.
    const spread = ranks ? Math.max(...ranks.map((r) => r.rank)) - Math.min(...ranks.map((r) => r.rank)) : 0
    out.push({
      id: it.id, title: it.title.replace(/^Where we split: (.+)$/, 'How good is $1?'), options, defaultOptionId: it.defaultOptionId,
      ask: {
        kind: has('hi') ? 'split' : 'war', why, men: men.map((k) => k.man), ...(ranks && spread >= 4 ? { ranks } : {}), sides, takes,
        more: Object.fromEntries(rows.map((r) => [r.p.id, moreOf(r.v, r.p, r.stance, key, said, used, r.p.seat !== 'sc')])),
        after: react(options, takes, cast, key, used, 'leave'),
        ranksBy: Object.fromEntries(ranked.map((r) => [r.p.id, r.v!.rank])), lensBy: Object.fromEntries(lens),
        subject: { a: kid?.id ?? '' }, was: kid ? { [kid.id]: { rank: kid.ours } } : {},
      },
    })
  }
  return out
}
