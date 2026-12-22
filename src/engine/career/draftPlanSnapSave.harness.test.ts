/**
 * Save maker for the draft-plan photo walk (scripts/dev/draft-plan-snap.mjs): a career sitting in the pre-draft
 * war room, with a few names on the GM's Watching list. Runs only when asked; writes into an ISOLATED user-data
 * folder:
 *
 *   DRAFTPLAN_SNAP_SAVES=<dir> npx vitest run src/engine/career/draftPlanSnapSave.harness.test.ts --no-file-parallelism
 */
import { describe, expect, it } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

const OUT = process.env.DRAFTPLAN_SNAP_SAVES ?? ''

describe.skipIf(!OUT)('save maker for the draft plan', () => {
  it('a career in the war room, three of the class on the GM\'s list', () => {
    const data = generateLeague({ seed: 5151 })
    const career = new Career(data, 5151, data.league.teams[2]!)
    // A season on autopilot first, so the scouts have a board of their own; stop the moment the war room sits.
    if (process.env.DRAFTPLAN_SEASON) {
      try {
        runAutopilot(career, { seasons: 1, source: 'draftPlanSnap', onStep: (c) => { if (c.getPreDraftMeeting()) throw new Error('war room') } })
      } catch (e) { if (!/war room/.test(String(e))) throw e }
    } else {
      ;(career as unknown as { enterOffseason: () => void }).enterOffseason()
    }
    let view = career.getPreDraftMeeting()
    for (let i = 0; i < 10 && !view && career.getOffseason()?.stage === 'awards'; i++) {
      career.advanceOffseason()
      view = career.getPreDraftMeeting()
    }
    expect(view?.pickPlan).toBeDefined()
    // The GM stashed a few of the class: one high, one around our later picks, one the scouts never ranked.
    const kids = view!.pickPlan!.kids
    const later = kids.filter((k) => k.consensusRank > 100)
    for (const k of [kids[2], later[1], later[later.length - 1]]) if (k) career.toggleWatching(k.playerId)
    const unranked = (career as unknown as { remainingProspects: () => Array<{ playerId: string }> }).remainingProspects()
      .find((dp) => !kids.some((k) => k.playerId === (dp.playerId as string)))
    if (unranked) career.toggleWatching(unranked.playerId as string)
    // Rebuild the room so his names are on it, as a save loaded the next day would.
    ;(career as unknown as { preDraftScene: unknown; buildPreDraftSceneNow: () => unknown }).preDraftScene =
      (career as unknown as { buildPreDraftSceneNow: () => unknown }).buildPreDraftSceneNow()
    mkdirSync(join(OUT, 'saves'), { recursive: true })
    writeFileSync(join(OUT, 'saves', 'draft-plan.json'), JSON.stringify(career.exportSnapshot('draft-plan', new Date(0).toISOString())))
    writeFileSync(join(OUT, 'draft-plan.meta.json'), JSON.stringify({
      lines: career.getPreDraftMeeting()!.pickPlan!.lines.map((l) => ({ overall: l.overall, kind: l.kind, text: l.text })),
    }, null, 2))
  }, 600_000)
})
