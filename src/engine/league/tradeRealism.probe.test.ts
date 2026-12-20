/**
 * DEV PROBE: does the trade AI accept deals a real GM would refuse?
 *
 *   TRADE_PROBE=1 [TP_SAVES="a.json;b.json"] [TP_DB=<mods/nhl-ehm/database.json>] \
 *     npx vitest run src/engine/league/tradeRealism.probe.test.ts
 *
 * Runs a battery of lopsided packages (quantity for quality, prospects for
 * stars, bad-contract dumps) and a set of fair NHL-style deals against every
 * club, on COPIES of saves, a fresh real-roster league and the vanilla league.
 * Prints accept / counter / reject per category. Never writes anything.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { it } from 'vitest'
import type { DraftPick, Player, Team, TeamId } from '@domain'
import { loadModDatabase, validateModDatabase } from '@data'
import { generateLeague } from '@data/generate'
import { Career } from '@engine/career/career'
import { evaluateProposal, fairSalaryFor, playerValue, pickValue, judgePackages, clubRoleOf, clubPlayerValue, clubDepthOf, rosterCapUsed } from './trades'
import { personaPhilosophy } from './gmPersona'
import { ratedOverall } from '@engine/ratings/composites'

type Verdict = 'accept' | 'counter' | 'reject'
interface Row { league: string; cat: string; shouldRefuse: boolean; v: Verdict; desc: string }

const short = (p: Player): string => `${p.name.split(' ').slice(-1)[0]}(${p.age},${ratedOverall(p)},${playerValue(p).toFixed(0)})`

function probeCareer(label: string, c: any, givers: TeamId[], rows: Row[]): void {
  const teams: TeamId[] = c.data.league.teams
  const year: number = c.year
  const val = (p: Player): number => playerValue(p)
  const org = (t: Team): Player[] => {
    const out: Player[] = []
    for (const id of t.roster) { const p = c.data.players.get(id); if (p) out.push(p) }
    return out
  }
  const farm = (t: Team): Player[] => {
    const a = t.affiliateId ? c.data.teams.get(t.affiliateId) : undefined
    return a ? (a.roster as string[]).map((id) => c.data.players.get(id)).filter((p: Player | undefined): p is Player => !!p) : []
  }
  const picksOf = (tid: TeamId, round: number): DraftPick[] =>
    (c.picks as DraftPick[]).filter((p) => p.ownerTeamId === tid && p.round === round).sort((a, b) => a.year - b.year)

  const evalDeal = (giver: TeamId, partnerId: TeamId, give: { players: Player[]; picks: DraftPick[] }, receive: { players: Player[]; picks: DraftPick[] }, salt: number): Verdict => {
    const partner: Team = c.data.teams.get(partnerId)
    const gTeam: Team = c.data.teams.get(giver)
    const nonRosterIds = new Set<string>()
    for (const p of give.players) if (!gTeam.roster.includes(p.id)) nonRosterIds.add(p.id as string)
    for (const p of receive.players) if (!partner.roster.includes(p.id)) nonRosterIds.add(p.id as string)
    const posture = c.clubPostureFor(partnerId)
    const gm = c.gmPersonaFor(partnerId)
    const ev = evaluateProposal({
      give, receive, partnerTeam: partner, partnerPlayers: c.data.players,
      rng: c.rngFor(7006, c.currentDay, salt), nonRosterIds, year: c.year,
      relationship: 50,
      philosophy: personaPhilosophy(gm, posture.posture),
      context: { posture: posture.posture, deadlineProximity: Math.max(0, Math.min(1, 1 - Math.max(0, c.deadlineDay - c.currentDay) / 45)) },
      ...(c.tradeRepContext ? { proposerRep: c.tradeRepContext(partnerId) } : {}),
    })
    return ev.verdict
  }

  let salt = 1
  for (const giver of givers) {
    const gTeam: Team = c.data.teams.get(giver)
    const mine = org(gTeam).filter((p) => !p.contract.noTradeClause)
    const myFarm = farm(gTeam).filter((p) => !p.contract.noTradeClause)
    const r1 = picksOf(giver, 1), r2 = picksOf(giver, 2), r3 = picksOf(giver, 3), r4 = picksOf(giver, 4), r5 = picksOf(giver, 5)
    for (const pid of teams) {
      if (pid === giver) continue
      const pTeam: Team = c.data.teams.get(pid)
      const theirs = org(pTeam).filter((p) => !p.contract.noTradeClause).sort((a, b) => val(b) - val(a))
      const push = (cat: string, shouldRefuse: boolean, give: { players: Player[]; picks: DraftPick[] }, receive: { players: Player[]; picks: DraftPick[] }): void => {
        if (give.players.length + give.picks.length === 0 || receive.players.length + receive.picks.length === 0) return
        const v = evalDeal(giver, pid, give, receive, salt++)
        rows.push({ league: label, cat, shouldRefuse, v, desc: `${gTeam.abbreviation}->${pTeam.abbreviation}: [${give.players.map(short).join(' ')}${give.picks.map((k) => ` ${k.year}R${k.round}`).join('')}] for [${receive.players.map(short).join(' ')}${receive.picks.map((k) => ` ${k.year}R${k.round}`).join('')}]` })
      }
      const fringe = mine.filter((p) => val(p) >= 2 && val(p) < 13).sort((a, b) => val(b) - val(a))
      const depth = mine.filter((p) => val(p) >= 6 && val(p) < 20).sort((a, b) => val(b) - val(a))

      // A. Zellweger: two fringe pieces + a 2nd for their best young core piece.
      const youngCore = theirs.find((p) => p.age <= 24 && val(p) >= 20 && val(p) < 60)
      if (youngCore) push('A fringe x2 + 2nd -> young core', true, { players: fringe.slice(0, 2), picks: r2.slice(0, 1) }, { players: [youngCore], picks: [] })
      // B. three depth bodies + a 2nd + a 3rd for a top-line player.
      const topLine = theirs.find((p) => val(p) >= 36)
      if (topLine) push('B depth x3 + 2nd + 3rd -> top-line', true, { players: depth.slice(0, 3), picks: [...r2.slice(0, 1), ...r3.slice(0, 1)] }, { players: [topLine], picks: [] })
      // C. three farm prospects for a star.
      const star = theirs.find((p) => val(p) >= 50)
      const prospects = myFarm.filter((p) => p.age <= 23).sort((a, b) => val(b) - val(a)).slice(0, 3)
      if (star && prospects.length >= 2) push('C prospects x3 -> star', true, { players: prospects, picks: [] }, { players: [star], picks: [] })
      // D. a pile of mid/late picks for a core piece.
      const core = theirs.find((p) => val(p) >= 22 && val(p) < 45)
      if (core) push('D 2nd+3rd+4th+5th -> core', true, { players: [], picks: [...r2.slice(0, 1), ...r3.slice(0, 1), ...r4.slice(0, 1), ...r5.slice(0, 1)] }, { players: [core], picks: [] })
      // E. bad contract + a 4th for a useful depth player.
      const bad = mine.filter((p) => p.age >= 27 && p.contract.yearsRemaining >= 2 && p.contract.salary >= fairSalaryFor(ratedOverall(p)) * 1.5 && p.contract.salary >= 3e6)
        .sort((a, b) => (b.contract.salary - fairSalaryFor(ratedOverall(b))) - (a.contract.salary - fairSalaryFor(ratedOverall(a))))[0]
      const useful = theirs.find((p) => val(p) >= 9 && val(p) < 16 && p.contract.salary <= (bad?.contract.salary ?? 0))
      if (bad && useful) push('E bad contract + 4th -> depth player', true, { players: [bad], picks: r4.slice(0, 1) }, { players: [useful], picks: [] })
      // F. cap dump sweetened with a 3rd, a late pick back.
      const theirLate = picksOf(pid, 6)[0] ?? picksOf(pid, 7)[0]
      if (bad && theirLate) push('F bad contract + 3rd -> late pick', true, { players: [bad], picks: r3.slice(0, 1) }, { players: [], picks: [theirLate] })
      // G. four fringe bodies for a middle-six regular.
      const regular = theirs.find((p) => val(p) >= 14 && val(p) < 24)
      if (regular) push('G fringe x4 -> regular', true, { players: fringe.slice(0, 4), picks: [] }, { players: [regular], picks: [] })

      // ── fair NHL-style deals (should get a yes or a workable counter) ──
      // F1. hockey trade: one player for one player of ~equal-or-better value.
      const target = theirs.find((p) => val(p) >= 12 && val(p) < 40 && p.age >= 25 && p.position !== 'G')
      if (target) {
        const t = val(target)
        const match = mine.filter((p) => val(p) >= t * 1.08 && val(p) <= t * 1.35 && Math.abs(p.age - target.age) <= 4 && p.position !== 'G').sort((a, b) => val(a) - val(b))[0]
        if (match) push('Z1 fair 1-for-1 (slight overpay)', false, { players: [match], picks: [] }, { players: [target], picks: [] })
      }
      // F2. rental: a veteran on an expiring deal for a pick of matching value.
      const rental = c.clubPostureFor(pid).posture === 'contend' ? undefined : theirs.find((p) => p.age >= 28 && p.contract.yearsRemaining <= 1 && val(p) >= 6 && val(p) < 30 && p.position !== 'G')
      if (rental) {
        const v = val(rental)
        const pk = [...r1, ...r2, ...r3, ...r4].filter((k) => pickValue(k, { year }) >= v * 1.1).sort((a, b) => pickValue(a, { year }) - pickValue(b, { year }))[0]
        if (pk) push('Z2 rental for a pick (slight overpay)', false, { players: [], picks: [pk] }, { players: [rental], picks: [] })
      }
      // F3. a 1st + a real prospect for a top-line veteran (26+).
      const vet = theirs.find((p) => val(p) >= 30 && val(p) < 60 && p.age >= 26 && p.position !== 'G')
      if (vet && r1[0]) {
        const need = val(vet) * 1.2 - pickValue(r1[0], { year })
        const pros = [...myFarm, ...mine.filter((p) => p.age <= 23)].filter((p) => val(p) >= need).sort((a, b) => val(a) - val(b))[0]
        if (pros) push('Z3 1st + prospect -> top-line vet', false, { players: [pros], picks: [r1[0]] }, { players: [vet], picks: [] })
      }
      // F4. two good players for one better one (sum ≥ 1.4×, best ≥ 0.75×).
      const better = theirs.find((p) => val(p) >= 25 && val(p) < 70 && p.age >= 26 && p.position !== 'G')
      if (better) {
        const t = val(better)
        const goods = mine.filter((p) => val(p) >= t * 0.75 && val(p) < t).sort((a, b) => val(b) - val(a))
        const second = mine.filter((p) => p !== goods[0] && val(p) >= t * 0.55 && val(p) < t).sort((a, b) => val(b) - val(a))[0]
        if (goods[0] && second && val(goods[0]) + val(second) >= t * 1.4) push('Z4 two good for one better', false, { players: [goods[0], second], picks: [] }, { players: [better], picks: [] })
      }
    }
  }
}

function loadSave(path: string): any {
  const buf = readFileSync(path)
  const json = buf[0] === 0x1f && buf[1] === 0x8b ? gunzipSync(buf).toString('utf8') : buf.toString('utf8')
  return Career.fromSnapshot(JSON.parse(json))
}

it.skipIf(!process.env.TRADE_PROBE)('trade realism probe', () => {
  const rows: Row[] = []
  for (const s of (process.env.TP_SAVES ?? '').split(';').filter(Boolean)) {
    if (!existsSync(s)) continue
    const c = loadSave(s)
    probeCareer(`save:${s.split(/[\\/]/).pop()}`, c, [c.userTeamId], rows)
  }
  const db = process.env.TP_DB
  if (db && existsSync(db)) {
    const data = loadModDatabase(validateModDatabase(JSON.parse(readFileSync(db, 'utf8'))), { seed: 2029 })
    const c: any = new Career(data, 2029, data.league.teams[0]!)
    probeCareer('mod-fresh', c, [data.league.teams[3]!, data.league.teams[12]!, data.league.teams[25]!], rows)
  }
  const v = generateLeague({ seed: 616 })
  const cv: any = new Career(v, 616, v.league.teams[0]!)
  probeCareer('vanilla', cv, [v.league.teams[2]!, v.league.teams[9]!], rows)

  const cats = [...new Set(rows.map((r) => r.cat))].sort()
  const leagues = [...new Set(rows.map((r) => r.league))]
  const out: string[] = []
  out.push('| league | category | n | accept | counter | reject |')
  out.push('|---|---|---|---|---|---|')
  for (const l of leagues) for (const cat of cats) {
    const rs = rows.filter((r) => r.league === l && r.cat === cat)
    if (rs.length === 0) continue
    const n = (v: Verdict): number => rs.filter((r) => r.v === v).length
    out.push(`| ${l} | ${cat} | ${rs.length} | ${n('accept')} | ${n('counter')} | ${n('reject')} |`)
  }
  const bad = rows.filter((r) => r.shouldRefuse && r.v === 'accept')
  const badC = rows.filter((r) => r.shouldRefuse && r.v === 'counter')
  const fair = rows.filter((r) => !r.shouldRefuse)
  out.push(`\nLOPSIDED accepted: ${bad.length}/${rows.filter((r) => r.shouldRefuse).length} (countered ${badC.length})`)
  out.push(`FAIR accepted: ${fair.filter((r) => r.v === 'accept').length}/${fair.length}, countered ${fair.filter((r) => r.v === 'counter').length}, rejected ${fair.filter((r) => r.v === 'reject').length}`)
  out.push('\nsample lopsided accepts:')
  for (const r of bad.slice(0, Number(process.env.TP_SHOW ?? 12))) out.push(`  [${r.league}] ${r.cat}: ${r.desc}`)
  out.push('\nsample fair rejects:')
  for (const r of fair.filter((r) => r.v === 'reject').slice(0, Number(process.env.TP_SHOW ?? 12))) out.push(`  [${r.league}] ${r.cat}: ${r.desc}`)
  console.log(out.join('\n'))
  if (process.env.TP_OUT) writeFileSync(process.env.TP_OUT, out.join('\n'))
}, 900_000)

/** The owner's case, verbatim: Carlile + Clifton + a 2028 2nd for Zellweger. */
it.skipIf(!process.env.TRADE_PROBE)('zellweger case', () => {
  const s = (process.env.TP_SAVES ?? '').split(';').filter(Boolean)[0]
  if (!s || !existsSync(s)) return
  const c = loadSave(s)
  const find = (n: string): Player => [...c.data.players.values()].find((p: Player) => p.name.includes(n) && p.retiredYear === undefined)
  const give = [find('Carlile'), find('Clifton')]
  const z = find('Zellweger')
  const owner = (p: Player): string => [...c.data.teams.values()].find((t: Team) => t.roster.includes(p.id))?.abbreviation ?? '?'
  const out: string[] = []
  for (const p of [...give, z]) out.push(`${p.name} ${owner(p)} age ${p.age} ovr ${ratedOverall(p)} pot ${p.potential} sal ${p.contract.salary} yrs ${p.contract.yearsRemaining} value ${playerValue(p).toFixed(1)} status ${p.squadStatus ?? '-'}`)
  const pk = (c.picks as DraftPick[]).find((k) => k.ownerTeamId === c.userTeamId && k.round === 2 && k.year === 2028)!
  const draft = c.evaluateTradeDraft({ partnerTeamId: [...c.data.teams.values()].find((t: Team) => t.roster.includes(z.id))!.id, givePlayerIds: give.map((p) => p.id), givePickIds: [c.pickId(pk)], receivePlayerIds: [z.id], receivePickIds: [] })
  out.push(JSON.stringify({ ...draft, give: draft.give.map((a: any) => [a.name, a.value, a.partnerValue]), receive: draft.receive.map((a: any) => [a.name, a.value, a.partnerValue, a.estimated]) }, null, 1))
  console.log(out.join('\n'))
  if (process.env.TP_OUT) writeFileSync(process.env.TP_OUT.replace('.txt', '.zell.txt'), out.join('\n'))
})

it.skipIf(!process.env.TP_DEBUG)('debug one', () => {
  const s = (process.env.TP_SAVES ?? '').split(';').filter(Boolean)[0]!
  const c = loadSave(s)
  const find = (n: string): Player => [...c.data.players.values()].find((p: Player) => p.name.includes(n) && p.retiredYear === undefined)
  const names = (process.env.TP_DEBUG ?? '').split('>')
  const giveTok = names[0]!.split(',').filter(Boolean)
  const give = giveTok.filter((t) => !t.startsWith('pick:')).map(find)
  const givePicks: DraftPick[] = giveTok.filter((t) => t.startsWith('pick:')).map((t) => {
    const [, y, r] = t.split(':')
    return (c.picks as DraftPick[]).find((k) => k.ownerTeamId === c.userTeamId && k.year === Number(y) && k.round === Number(r))!
  })
  const recv = names[1]!.split(',').map(find)
  const partner: Team = [...c.data.teams.values()].find((t: Team) => t.roster.includes(recv[0]!.id))!
  const posture = c.clubPostureFor(partner.id)
  const lens = { philosophy: personaPhilosophy(c.gmPersonaFor(partner.id), posture.posture), posture: posture.posture, depth: clubDepthOf(partner, c.data.players, recv), capSpace: partner.finances.salaryCap - rosterCapUsed(partner, c.data.players), deadlineProximity: 0 }
  const isFarm = (p: Player): boolean => !partner.roster.includes(p.id) && !c.data.teams.get(c.userTeamId).roster.includes(p.id)
  const j = judgePackages({ give: { players: give, picks: givePicks }, receive: { players: recv, picks: [] }, partnerTeam: partner, partnerPlayers: c.data.players, lens, ctx: { year: c.year }, isFarm, partnerCapUsed: 0, outgoingSalary: 0 })
  const posture2 = c.clubPostureFor(partner.id)
  const ev = evaluateProposal({ give: { players: give, picks: givePicks }, receive: { players: recv, picks: [] }, partnerTeam: partner, partnerPlayers: c.data.players, rng: c.rngFor(1, 2, 3), year: c.year, relationship: 50, philosophy: personaPhilosophy(c.gmPersonaFor(partner.id), posture2.posture), context: { posture: posture2.posture, deadlineProximity: Math.max(0, Math.min(1, 1 - Math.max(0, c.deadlineDay - c.currentDay) / 45)) }, nonRosterIds: new Set([...give, ...recv].filter(isFarm).map((p) => p.id as string)) })
  writeFileSync(process.env.TP_OUT! + '.ev', JSON.stringify(ev) + ' picks ' + givePicks.map((k) => `${k.year}R${k.round}=${pickValue(k, { year: c.year }).toFixed(1)}`).join(' ') + ` year ${c.year} phase ${c.phase} day ${c.currentDay}`)
  const out = [`roster ${partner.roster.length} posture ${posture.posture}`, ...give.map((p) => `in ${p.name} ${p.position} ovr ${ratedOverall(p)} role ${clubRoleOf(p, partner, c.data.players, { arriving: true, leaving: recv })} lens ${clubPlayerValue(p, lens).toFixed(1)} status ${p.squadStatus}`), ...recv.map((p) => `out ${p.name} ${p.position} ovr ${ratedOverall(p)} role ${clubRoleOf(p, partner, c.data.players)} lens ${clubPlayerValue(p, lens).toFixed(1)} status ${p.squadStatus}`), JSON.stringify({ ...j, bestOutPlayer: j.bestOutPlayer?.name, noRoleArrivals: j.noRoleArrivals.map((p) => p.name) })]
  writeFileSync(process.env.TP_OUT!, out.join('\n'))
})
