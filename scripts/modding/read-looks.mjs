#!/usr/bin/env node
/**
 * Reads hair colour, hair kind and beard off a face pack's pictures and writes them as plain words to looks.json beside database.json, so the 3D players look like their men (MODDING.md, "Hair and beards").
 *
 *   node scripts/modding/read-looks.mjs <modFolder> [--again] [--sheet <file.html>]
 *
 *   --again   read the pictures of men already in the file once more (after a picture changed)
 *   --sheet   also write a page with every picture and its words, to check them by eye
 *
 * Runs on this PC only, sends nothing anywhere, needs nothing but Node. An entry a person has changed is never touched:
 * `read` holds what the script read, and where the words differ from it, or there is no `read`, the entry is yours.
 * Reads faces/*.png; other kinds of picture are counted and left out. Keeps no face shape and no measurements.
 */
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { measure, readPng, words } from './look-reader.mjs'

const say = (w) => `${w.hair}, ${w.cut}, ${w.beard}`
/** Whether an entry is the script's own still, or a person's. */
export const byHand = (e) => !e || typeof e !== 'object' || e.read !== say(e)

/** The new file: what was there, and every man in `faces` who has no entry yet (`again`: or one that is still the script's own). `read(id)` gives his words. */
export function addLooks(had, faces, read, again = false) {
  const out = { ...had }
  let fresh = 0, kept = 0
  for (const id of faces) {
    if (Object.hasOwn(had, id) && (byHand(had[id]) || !again)) { if (byHand(had[id])) kept++; continue }
    const w = read(id)
    out[id] = { ...w, read: say(w) }
    fresh++
  }
  return { out, fresh, kept }
}

/** One man a line, by id: easy to find, easy to compare. */
export const asText = (looks) => `{\n${Object.keys(looks).sort().map((id) => `  ${JSON.stringify(id)}: ${JSON.stringify(looks[id])}`).join(',\n')}\n}\n`

/** faceIds of the pictures here; not the shirt masks, and not the pictures of other ages. */
export const faceIds = (names) => names.filter((n) => /\.png$/i.test(n) && !/\.mask\.png$/i.test(n) && !/\.a\d+\.png$/i.test(n)).map((n) => n.slice(0, -4))

function main(argv) {
  const at = argv.indexOf('--sheet'), sheet = at >= 0 ? argv[at + 1] : null, again = argv.includes('--again'), folder = argv.find((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1))
  if (!folder || (at >= 0 && !sheet)) { console.error('usage: node scripts/modding/read-looks.mjs <modFolder> [--again] [--sheet <file.html>]'); return 2 }
  const mod = resolve(folder), dir = join(mod, 'faces'), file = join(mod, 'looks.json')
  if (!existsSync(dir)) { console.error(`no faces folder in ${mod}`); return 1 }
  let had = {}
  if (existsSync(file)) {
    try { had = JSON.parse(readFileSync(file, 'utf8')) } catch (e) { console.error(`looks.json cannot be read, so it was left as it is: ${e.message}`); return 1 }
    if (!had || typeof had !== 'object' || Array.isArray(had)) { console.error('looks.json is not a list of men, so it was left as it is'); return 1 }
  }
  const names = readdirSync(dir), ids = faceIds(names), other = names.filter((n) => /\.(webp|jpe?g)$/i.test(n)).length
  let n = 0
  const { out, fresh, kept } = addLooks(had, ids, (id) => {
    if (++n % 250 === 0) console.log(`  ${n} read`)
    const image = readPng(readFileSync(join(dir, `${id}.png`)))
    return words(image && measure(image))
  }, again)
  if (fresh) { writeFileSync(`${file}.new`, asText(out)); renameSync(`${file}.new`, file) }
  const mine = ids.map((id) => out[id]).filter(Boolean), blank = mine.filter((e) => ['hair', 'cut', 'beard'].every((k) => (e[k] ?? 'unknown') === 'unknown')).length
  console.log(`${fresh} men read, ${kept} entries of yours kept, ${blank} pictures without a face to read${other ? `, ${other} pictures left out (save them as PNG to have them read)` : ''}`)
  if (sheet) {
    const esc = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
    writeFileSync(sheet, `<!doctype html><meta charset="utf-8"><title>Looks</title><style>body{font:13px sans-serif;background:#9ab09a;display:flex;flex-wrap:wrap;gap:10px}figure{margin:0;width:170px}img{height:170px}</style>${ids.map((id) => `<figure><img loading="lazy" src="${esc(pathToFileURL(join(dir, `${id}.png`)).href)}"><figcaption>${esc(id)}<br><b>${esc(say(out[id] ?? {}))}</b></figcaption></figure>`).join('')}`)
    console.log(`sheet: ${resolve(sheet)}`)
  }
  return 0
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2))
