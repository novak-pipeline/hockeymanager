import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, it, vi } from 'vitest'

const dataDir = mkdtempSync(join(tmpdir(), 'hockey-lists-'))
vi.mock('electron', () => ({ app: { getPath: () => dataDir } }))

import { csvFileName, exportListCsv } from './listExport'
import { listSaves, savesDir } from './saves'

afterAll(() => rmSync(dataDir, { recursive: true, force: true }))

it('names a file Windows will take, and never leaves the folder', () => {
  expect(csvFileName('2027 draft class')).toBe('2027 draft class.csv')
  expect(csvFileName('../../etc: "x"?')).toBe('.. .. etc x.csv')
  expect(csvFileName('NUL')).toBe('list.csv')
  expect(csvFileName('...')).toBe('list.csv')
})

it('writes beside the saves without becoming one', async () => {
  const path = await exportListCsv('Goalies', 'Player\r\nHäkkinen')
  expect(path).toBe(join(savesDir(), 'lists', 'Goalies.csv'))
  expect(readFileSync(path, 'utf8')).toBe('\ufeffPlayer\r\nHäkkinen')
  expect(await listSaves()).toEqual([])
})
