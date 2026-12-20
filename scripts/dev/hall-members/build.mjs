#!/usr/bin/env node
/**
 * Writes the real Hall roll into a mod database, as `history.hallOfFame`.
 *
 * The repo ships fictional by default: no real name lives here or in src/. This
 * script reads a list saved locally and writes only into a mod database, which
 * is git-ignored. The game reads the optional field and nothing else.
 *
 *   node scripts/dev/hall-members/build.mjs --source <wikitext> --db <database.json> [--write] [--report <out.txt>]
 *
 * --source  The raw wikitext of Wikipedia's list of Hall members, saved once:
 *           index.php?title=List_of_members_of_the_Hockey_Hall_of_Fame&action=raw
 *           One request, kept beside the mod. Never fetched from here.
 * --db      The mod database. Default mods/nhl-ehm/database.json in this checkout.
 * --write   Without it nothing is written: the match report is the whole output.
 *           With it the database is backed up first, to <db>.pre-hall.bak.json
 *           (never overwritten), and then rewritten. Re-running is safe: the field
 *           is replaced, never appended to.
 * --report  Write the match report to this file (it holds real names, so keep it
 *           out of the repo).
 *
 * Matching is by exact name and, for players, needs evidence. Someone on a roster
 * today cannot be a member who retired years ago, so a name match against a
 * current player is reported as a collision and never linked.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : dflt
}
const source = opt('source')
const dbPath = opt('db', 'mods/nhl-ehm/database.json')
const reportPath = opt('report')
if (!source) {
  console.error('usage: build.mjs --source <wikitext> [--db <database.json>] [--write] [--report <file>]')
  process.exit(2)
}

/* ── parse ─────────────────────────────────────────────────────────────── */

const POSITIONS = new Map([['C', 'C'], ['LW', 'W'], ['RW', 'W'], ['F', 'F'], ['R', 'F'], ['D', 'D'], ['G', 'G']])

/** `[[Target|Text]]` → Text, `[[Target]]` → Target. */
const unlink = (s) => s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')

/** A row header cell: `{{sortname|First|Last|Display|dab=...}}` or a plain link. */
function nameOf(cell) {
  const tpl = cell.match(/\{\{\s*sortname\s*\|([^{}]*)\}\}/i)
  if (tpl) {
    const parts = tpl[1].split('|').map((p) => p.trim())
    const positional = parts.filter((p) => !/^[a-z]+\s*=/i.test(p))
    const [first, last, display] = positional
    if (display) return unlink(display)
    return `${first} ${last}`.trim()
  }
  return unlink(cell)
    .replace(/\{\{[^{}]*\}\}/g, '')
    .replace(/<ref[^>]*\/>|<ref.*?<\/ref>/g, '')
    .replace(/^[!|]\s*(scope="?row"?\s*\|)?/, '')
    .replace(/\s*[*†‡]\s*$/, '')
    .trim()
}

/**
 * Walk one wikitable. A year cell (`| rowspan="6" |2026`, `| 1962`) sets the
 * class for the rows below it; each `! scope="row"` line is a member.
 */
function parseTable(lines, category) {
  const out = []
  let year = null
  let member = null
  const flush = () => { if (member) out.push(member); member = null }
  for (const raw of lines) {
    const line = raw.trim()
    if (line.startsWith('|-') || line.startsWith('|}')) { flush(); continue }
    if (/^!\s*scope="?row"?/i.test(line)) {
      flush()
      const cell = line.replace(/^!\s*scope="?row"?\s*\|/i, '').trim()
      member = { name: nameOf(cell), year, category }
      continue
    }
    if (line.startsWith('|')) {
      const yearCell = line.match(/^\|\s*(?:rowspan="?\d+"?\s*\|\s*)?(\d{4})\b/)
      if (yearCell && !member) { year = Number(yearCell[1]); continue }
      if (member && member.position === undefined && category === 'player') {
        // A man who played two spots ("C–LW") is filed under the first.
        const pos = line.replace(/^\|/, '').split(/[/–-]/)[0].replace(/\{\{[^{}]*\}\}|<[^>]*>/g, '').trim()
        if (POSITIONS.has(pos)) member.position = POSITIONS.get(pos)
      }
    }
  }
  flush()
  return out
}

function tablesIn(lines) {
  const tables = []
  let cur = null
  for (const l of lines) {
    if (l.startsWith('{|')) cur = []
    else if (cur && l.startsWith('|}')) { cur.push(l); tables.push(cur); cur = null }
    else if (cur) cur.push(l)
  }
  return tables
}

function section(all, start, end) {
  const a = all.findIndex((l) => l.trim() === start)
  const b = all.findIndex((l, i) => i > a && l.trim() === end)
  if (a < 0 || b < 0) throw new Error(`section ${start} .. ${end} not found`)
  return all.slice(a, b)
}

const text = readFileSync(source, 'utf8').replace(/\r\n/g, '\n')
const all = text.split('\n')
const biggest = (ts) => ts.reduce((x, y) => (y.length > x.length ? y : x))
const members = [
  ...parseTable(biggest(tablesIn(section(all, '===Players===', '===Builders==='))), 'player'),
  ...parseTable(biggest(tablesIn(section(all, '===Builders===', '====Former members===='))), 'builder'),
  ...parseTable(biggest(tablesIn(section(all, '===On-ice officials===', '==Notes=='))), 'official'),
]
const bad = members.filter((m) => !m.name || !m.year || /[{}|[\]]/.test(m.name))
if (bad.length > 0) throw new Error(`unparsed rows: ${JSON.stringify(bad.slice(0, 5))}`)

/* ── match against the database ────────────────────────────────────────── */

const db = JSON.parse(readFileSync(dbPath, 'utf8'))
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim()

const staffByName = new Map()
const playerByName = new Map()
const clubs = [
  ...db.conferences.flatMap((c) => c.divisions.flatMap((d) => d.teams)),
  ...db.competitions.flatMap((c) => c.teams),
]
for (const t of clubs) {
  for (const s of t.staff ?? []) {
    const k = fold(s.name)
    if (!staffByName.has(k)) staffByName.set(k, { role: s.role, club: `${t.city} ${t.nickname}` })
  }
  for (const p of t.players ?? []) {
    const k = fold(p.name)
    if (!playerByName.has(k)) playerByName.set(k, { age: p.age, club: `${t.city} ${t.nickname}` })
  }
}
const recordBook = new Set((db.history?.clubRecords ?? []).map((r) => fold(r.player)))

const report = { members: members.length, byCategory: {}, staff: [], recordBook: [], collisions: [], none: 0 }
for (const m of members) {
  report.byCategory[m.category] = (report.byCategory[m.category] ?? 0) + 1
  const k = fold(m.name)
  const staff = staffByName.get(k)
  const book = recordBook.has(k)
  const player = playerByName.get(k)
  if (staff) report.staff.push(`${m.name} (${m.category}, ${m.year}): ${staff.role}, ${staff.club}`)
  if (book) report.recordBook.push(`${m.name} (${m.year})`)
  if (player) report.collisions.push(`${m.name} (${m.category}, ${m.year}) shares a name with ${player.club} player, age ${player.age}`)
  if (!staff && !book) report.none++
}

const lines = [
  `source: ${source}`,
  `database: ${dbPath}`,
  `members parsed: ${report.members} (${Object.entries(report.byCategory).map(([k, v]) => `${k} ${v}`).join(', ')})`,
  `class years: ${Math.min(...members.map((m) => m.year))}-${Math.max(...members.map((m) => m.year))}`,
  `players with a position: ${members.filter((m) => m.category === 'player' && m.position).length}`,
  `on a staff in the database: ${report.staff.length}`,
  `on a club record board in the database: ${report.recordBook.length}`,
  `no record of the man in the database (shown by name and year): ${report.none}`,
  `name shared with a current player (never linked): ${report.collisions.length}`,
  '',
  '-- on a staff --', ...report.staff,
  '',
  '-- on a record board --', ...report.recordBook,
  '',
  '-- name collisions --', ...report.collisions,
]
if (reportPath) writeFileSync(reportPath, `${lines.join('\n')}\n`)
console.log(lines.slice(0, 9).join('\n'))

/* ── write ─────────────────────────────────────────────────────────────── */

if (!flag('write')) {
  console.log('dry run: pass --write to back up and rewrite the database')
  process.exit(0)
}
const backup = dbPath.replace(/\.json$/, '.pre-hall.bak.json')
if (!existsSync(backup)) copyFileSync(dbPath, backup)
db.history = { ...(db.history ?? {}), hallOfFame: members }
writeFileSync(dbPath, JSON.stringify(db))
console.log(`wrote ${members.length} members to ${dbPath} (backup: ${backup})`)
