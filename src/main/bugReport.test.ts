/**
 * Problem reports are local folders: the right files, a career that loads as a save, the log ring capped, and the
 * open-folder call never leaves the reports folder.
 */
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { LOG_LINES, insideDir, listReports, logLine, machineInfo, recentLog, writeReport } from './bugReport'

describe('problem reports', () => {
  it('writes the note, info, log and a loadable career into its own folder', async () => {
    const base = mkdtempSync(join(tmpdir(), 'hm-report-'))
    logLine('page:error', 'TypeError: x is undefined')
    const save = JSON.stringify({ version: 9, saveName: 'Problem report' })
    const now = new Date('2026-12-20T10:11:12Z')
    const r = await writeReport(base, { note: '  Trade screen froze  ', saveJson: save, context: { screen: 'trades' } }, machineInfo('0.0.1'), now)
    expect(r.dir).toBe(join(base, 'report-20261220-101112'))
    expect(r.files.sort()).toEqual(['README.txt', 'career.json', 'info.json', 'log.txt', 'note.txt'])
    expect(readFileSync(join(r.dir, 'note.txt'), 'utf8').trim()).toBe('Trade screen froze')
    expect(readFileSync(join(r.dir, 'log.txt'), 'utf8')).toContain('TypeError: x is undefined')
    const info = JSON.parse(readFileSync(join(r.dir, 'info.json'), 'utf8'))
    expect(info.app.version).toBe('0.0.1')
    expect(info.game.screen).toBe('trades')
    expect(typeof info.cpu.threads).toBe('number')
    // The same gzip-in-.json a save is, so it loads from the saves folder.
    expect(gunzipSync(readFileSync(join(r.dir, 'career.json'))).toString('utf8')).toBe(save)
    expect(readFileSync(join(r.dir, 'README.txt'), 'utf8')).toContain('Nothing in this folder has been sent anywhere')
    // A second report in the same second gets its own folder.
    const r2 = await writeReport(base, {}, machineInfo('0.0.1'), now)
    expect(r2.dir).not.toBe(r.dir)
    expect(r2.files).not.toContain('career.json')
    expect(readFileSync(join(r2.dir, 'note.txt'), 'utf8').trim()).toBe('(no note)')
    expect(listReports(base)).toEqual(readdirSync(base).sort().reverse())
  })

  it('keeps only the last lines of the log', () => {
    for (let i = 0; i < LOG_LINES + 50; i++) logLine('info', `line ${i}`)
    const log = recentLog()
    expect(log.length).toBe(LOG_LINES)
    expect(log[log.length - 1]).toContain(`line ${LOG_LINES + 49}`)
  })

  it('opens nothing outside the reports folder', () => {
    const base = join(tmpdir(), 'reports')
    expect(insideDir(base, base)).toBe(true)
    expect(insideDir(base, join(base, 'report-1'))).toBe(true)
    expect(insideDir(base, join(base, '..', 'saves'))).toBe(false)
    expect(insideDir(base, 'C:\\Windows')).toBe(false)
  })

  it('puts no user name or home path in the machine info', () => {
    const text = JSON.stringify(machineInfo('0.0.1'))
    const home = (process.env.USERPROFILE ?? process.env.HOME ?? '').toLowerCase()
    if (home) expect(text.toLowerCase()).not.toContain(home.replace(/\\/g, '\\\\'))
    const user = (process.env.USERNAME ?? process.env.USER ?? '').toLowerCase()
    if (user.length > 2) expect(text.toLowerCase()).not.toContain(user)
  })
})
