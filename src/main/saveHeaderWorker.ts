/**
 * Worker thread: unpack and parse one save file and post back its display header (saveHeader.ts), so the main
 * process, and with it the window, never stops for a ~60 MB career. One file per worker; it exits when done.
 */
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { parentPort, workerData } from 'node:worker_threads'
import { extractHeader } from './saveHeader'

const raw = readFileSync((workerData as { path: string }).path)
const json = raw.length >= 2 && raw[0] === 0x1f && raw[1] === 0x8b ? gunzipSync(raw) : raw
parentPort?.postMessage(extractHeader(JSON.parse(json.toString('utf8'))))
