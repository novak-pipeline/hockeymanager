#!/usr/bin/env node
/**
 * Prepare a mod folder for the Steam Workshop from the command line: the same checks as the Mods screen's "Prepare for upload" (src/main/modPackage.ts), run on any folder.
 *
 *   node scripts/modding/prepare-upload.mjs <modFolder> [--out <dir>] [--init]
 *        [--title "..."] [--author "..."] [--version 1.0.0] [--kind database|facepack|kits|era]
 *
 *   --out    where the upload folder goes (default: <modFolder>-upload beside it)
 *   --init   when the folder has no mod.json, save the one this writes into it too
 *   --title/--author/--version/--kind  fill a mod.json made from scratch
 *
 * Writes <out>/content (the mod as players get it), <out>/preview.png and
 * <out>/checklist.txt; prints the checklist; exits 1 when a check fails.
 * Reads the mod folder only (except --init). Never uploads anything: the
 * Workshop upload is an owner step until the Steamworks SDK is approved
 * (docs/WORKSHOP.md). Uses the esbuild that ships with the dev tools to load
 * the game's TypeScript; installs nothing.
 */
import { readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

function args(argv) {
  const out = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--init') out.init = true
    else if (a.startsWith('--')) out[a.slice(2)] = argv[++i]
    else out._.push(a)
  }
  return out
}

const a = args(process.argv.slice(2))
if (!a._[0] || a.help) {
  console.log('usage: node scripts/modding/prepare-upload.mjs <modFolder> [--out <dir>] [--init] [--title ..] [--author ..] [--version x.y.z] [--kind database|facepack|kits|era]')
  process.exit(a._[0] ? 0 : 2)
}

const src = resolve(a._[0])
const out = resolve(a.out ?? join(dirname(src), `${basename(src)}-upload`))
const gameVersion = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version

const { build } = await import('esbuild')
const bundle = join(tmpdir(), `dhm-prepare-${process.pid}.mjs`)
const entry = [
  `export { prepareMod, checklistText } from ${JSON.stringify(join(ROOT, 'src/main/modPackage.ts').replace(/\\/g, '/'))}`,
  `export { validateModDatabase } from ${JSON.stringify(join(ROOT, 'src/data/modSchema.ts').replace(/\\/g, '/'))}`,
].join('\n')
await build({
  stdin: { contents: entry, resolveDir: ROOT, loader: 'ts', sourcefile: 'prepare-entry.ts' },
  bundle: true, platform: 'node', format: 'esm', outfile: bundle, tsconfig: join(ROOT, 'tsconfig.node.json'), logLevel: 'error',
})
let mod
try {
  mod = await import(pathToFileURL(bundle).href)
} finally {
  rmSync(bundle, { force: true })
}

const defaults = {}
for (const k of ['title', 'author', 'version', 'kind']) if (a[k]) defaults[k] = a[k]
const report = mod.prepareMod(src, out, {
  gameVersion,
  validateDatabase: (db) => { mod.validateModDatabase(db) },
  manifestDefaults: defaults,
  writeManifestInPlace: !!a.init,
})
process.stdout.write(mod.checklistText(report))
console.log(report.ok ? `\nReady: ${report.outDir}` : '\nNot ready: fix the [FAIL] lines and run it again.')
process.exit(report.ok ? 0 : 1)
