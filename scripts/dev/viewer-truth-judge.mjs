/**
 * The viewer-truth judge in node (W3 S9b): runs the VT1-VT22 detectors
 * (src/render3d/viewerTruth.ts, bundled for node with esbuild) over a clip's
 * WHOLE spool of drawn frames. The page's probe keeps a bounded window, so a
 * 20-minute period judged in the page saw only its last few minutes; the
 * runner (viewer-truth.mjs) drains the probe to <out>/probe/<label>.jsonl as
 * the clip plays and calls this in a child process with a big heap.
 *
 *   node --max-old-space-size=16384 scripts/dev/viewer-truth-judge.mjs <label.jsonl> <label.meta.json> <out.json>
 *
 * Re-judging a spooled clip after a detector change needs no app run:
 * point it at the clip's .jsonl and .meta.json again.
 */
import { createReadStream, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const [spool, metaFile, outFile] = process.argv.slice(2).map((p) => resolve(p))
if (!spool || !metaFile || !outFile) {
  console.error('usage: viewer-truth-judge.mjs <label.jsonl> <label.meta.json> <out.json>')
  process.exit(2)
}
const judge = join(dirname(outFile), `vt-judge-${process.pid}.mjs`)
const esbuild = await import('esbuild')
await esbuild.build({ entryPoints: [join(root, 'src', 'render3d', 'viewerTruth.ts')], bundle: true, platform: 'node', format: 'esm', tsconfig: join(root, 'tsconfig.web.json'), outfile: judge, logLevel: 'warning' })
const { runViewerTruth } = await import(pathToFileURL(judge).href)
const frames = []
const rl = createInterface({ input: createReadStream(spool, 'utf8'), crlfDelay: Infinity })
for await (const line of rl) if (line) frames.push(JSON.parse(line))
const meta = JSON.parse(readFileSync(metaFile, 'utf8'))
const vt = runViewerTruth({ frames, ...meta })
writeFileSync(outFile, JSON.stringify({ frames: frames.length, clock: frames.length ? [frames[0].clock, frames[frames.length - 1].clock] : null, vt }, null, 1))
const { rmSync } = await import('node:fs')
rmSync(judge, { force: true })
console.log(`judged ${frames.length} frames: red ${vt.filter((r) => r.status === 'red').map((r) => r.id).join(' ') || '-'}`)
