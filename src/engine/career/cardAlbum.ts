/** Standing pages. Index distinct men per pocket from printed facts, then fill gaps with printable examples. */
import { finishOf, isRookieCard, type CardFacts } from './cardPacks'
import type { CardDesk } from './cardDesk'

export interface AlbumPage {
  id: string
  chapter: string
  label: string
  need: number
  have: number
  prize: number
  slots: { name: string; card?: string; pid: string }[]
}
type Entry = CardFacts & { pid: string }
function groups(c: Entry, parent: (id: string) => string): string[] {
  const keys = ['positions:' + c.pos]
  if (c.tid) {
    keys.push('clubs:' + parent(c.tid))
    if (c.pos === 'G' && !c.where) keys.push('pairs:' + parent(c.tid))
  }
  if (c.num && c.num <= 99) keys.push('numbers:#' + c.num)
  if (c.nat) keys.push('nations:' + c.nat)
  if (c.age && c.age < 20) keys.push('age:≤19')
  if (c.age && c.age >= 35) keys.push('age:35+')
  if (c.ht && c.ht >= 195) keys.push('size:≥195 cm')
  if (c.ht && c.ht <= 175) keys.push('size:≤175 cm')
  if (c.draft?.r) keys.push('rounds:' + c.draft.r)
  if (c.draft?.o === 1) keys.push('rounds:#1')
  for (const n of [500,1000]) if ((c.career?.gp ?? 0) >= n) keys.push('games:' + n + '+')
  if ((c.line?.g ?? 0) >= 40) keys.push('season:40 G')
  if ((c.line?.g ?? 0) + (c.line?.a ?? 0) >= 100) keys.push('season:100 P')
  return keys
}
export function albumPages(d: CardDesk, ownedOnly = false): AlbumPage[] {
  const s = d.state
  const clubs = new Map(d.missions.clubs.map(c => [c.id,c.abbr]))
  const index = new Map<string, Map<string, AlbumPage['slots'][number]>>()
  const put = (key: string, c: Entry, card?: string): void => {
    let group = index.get(key)
    if (!group) index.set(key, group = new Map())
    if (!group.has(c.pid)) group.set(c.pid, { pid: c.pid, name: c.name, ...(card ? { card } : {}) })
  }
  const years = new Map<string, Set<number>>()
  for (const c of s.cards) {
    for (const k of groups(c,d.missions.parentOf)) put(k,c,c.id)
    const fin = finishOf(c)
    if (fin) put('finishes:' + fin,c,c.id)
    if (isRookieCard(c)) put('prints:RC',c,c.id)
    if (c.print !== 'base') put('prints:' + c.print,c,c.id)
    const set = years.get(c.pid) ?? new Set<number>()
    years.set(c.pid,set.add(c.y))
    if (set.size >= 2) put('years:2+',c,c.id)
  }
  if (!ownedOnly) for (const p of d.world.pool()) {
    const f = d.world.albumFacts?.(p.pid) ?? d.world.facts(p.pid)
    if (!f) continue
    const c = { ...f, pid:p.pid }
    for (const k of groups(c,d.missions.parentOf)) put(k,c)
    for (const fin of ['holo','prism','gold','one']) put('finishes:' + fin,c)
    if (p.rookie) put('prints:RC',c)
    if (years.has(c.pid) && !years.get(c.pid)?.has(d.world.year)) put('years:2+',c)
  }
  const pages: AlbumPage[] = []
  for (const [key,group] of index) {
    const split = key.indexOf(':'), chapter = key.slice(0,split), value = key.slice(split+1)
    const label = clubs.get(value) ?? value
    const targets = chapter === 'clubs' ? [5,12,20] : chapter === 'pairs' ? [2] :
      chapter === 'numbers' ? [5,12,20] : chapter === 'positions' ? [10,50,150] :
      chapter === 'finishes' ? (value === 'holo' ? [1,5,25] : [1,3,10]) :
      chapter === 'years' ? [5,50,150] : [1,5,20]
    const all = [...group.values()]
    const have = all.filter(x => x.card).length
    targets.forEach((need,i) => {
      if (all.length < need) return
      pages.push({id:key + '/' + need,chapter,label,need,have:Math.min(have,need),prize:i+1,slots:all.slice(0,need)})
    })
  }
  return pages.sort((a,b) => a.id < b.id ? -1 : 1)
}

export function settleAlbum(d: CardDesk): void {
  const s = d.state
  if (!d.world.albumFacts) return
  const backfill = !s.album && s.cards.length > 0
  s.album ??= {}
  if (!s.cards.length) return
  let credit = 0
  for (const p of albumPages(d,true)) if (p.have === p.need && !s.album[p.id]) {
    s.album[p.id] = d.world.year
    credit += p.prize
  }
  s.credit = (s.credit ?? 0) + (backfill ? Math.min(120,credit) : credit)
}
