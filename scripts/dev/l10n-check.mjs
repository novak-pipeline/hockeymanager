/**
 * l10n check — runs the prose translation gate (src/engine/story/l10n/l10nCheck.test.ts) and writes the coverage report to docs/autopilot/l10n-coverage.md; with L10N_EXPORT=<pool,…> also writes the translator's worksheet to build/l10n/worksheet.json. Exit code is the gate's.
 *
 *   node scripts/dev/l10n-check.mjs
 *   L10N_EXPORT=GAME_STORY_POOL,INJURY_POOL node scripts/dev/l10n-check.mjs
 */
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
// npx finds vitest wherever node_modules lives (a worktree resolves it from the main checkout).
const r = spawnSync('npx --no-install vitest run src/engine/story/l10n/l10nCheck.test.ts --no-file-parallelism', {
  cwd: root, stdio: 'inherit', shell: true, env: { ...process.env, L10N_REPORT: '1' },
})
process.exit(r.status ?? 1)
