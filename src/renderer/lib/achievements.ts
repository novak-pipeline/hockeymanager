/**
 * Achievements, renderer side (docs/STEAM-DECK.md). The career decides what is unlocked (src/engine/career/
 * achievements.ts) and keeps it in the save; this module announces new unlocks (a toast each) and hands every unlock
 * to the AchievementSinks: the local per-install record (src/main/achievements.ts) now, Steam later.
 *
 * A sink is fire-and-forget and idempotent: sending an id twice is harmless, and a failure never gets in the way of
 * the game (the career still holds the unlock and is re-sent on the next sync).
 */
import { useEffect, useRef } from 'react'
import type { SimClient } from '../../worker/client'
import type { AchievementsView } from '../../worker/protocol'
import { t } from '../i18n'
import { toast, useUiStore } from '../components/store'

/** Where unlocks go besides the save. */
export interface AchievementSink {
  readonly name: string
  /** False when the platform is not there (no Steam client, no desktop bridge). */
  available(): boolean
  /** Record these as unlocked. `apiNames` are the Steamworks API names, in the same order as `ids`. */
  unlock(ids: string[], apiNames: string[]): Promise<void>
}

interface AchievementBridge { read(): Promise<unknown>; unlock(ids: string[]): Promise<unknown> }
const bridge = (): AchievementBridge | undefined =>
  (window as unknown as { hockey?: { achievements?: AchievementBridge } }).hockey?.achievements

/** The per-install record in <userData>/achievements.json, through the desktop bridge. */
export const localAchievementSink: AchievementSink = {
  name: 'local',
  available: () => !!bridge(),
  async unlock(ids) {
    const b = bridge()
    if (b && ids.length) await b.unlock(ids)
  },
}

/**
 * Steam, for later. When the Steamworks SDK is added (a native module, so it waits on the owner's OK and the app ID),
 * this calls SetAchievement(apiName) for each id and StoreStats() once, from the main process over IPC. Until then it
 * is never available, so nothing is sent anywhere.
 */
export const steamAchievementSink: AchievementSink = {
  name: 'steam',
  available: () => false,
  async unlock() { /* Steamworks not integrated yet: see docs/STEAM-DECK.md §Achievements */ },
}

const SINKS: readonly AchievementSink[] = [localAchievementSink, steamAchievementSink]

/** Send every unlocked achievement to every available sink. */
export async function syncAchievementSinks(view: AchievementsView, sinks: readonly AchievementSink[] = SINKS): Promise<void> {
  const rows = view.rows.filter((r) => r.unlocked)
  if (!rows.length) return
  for (const s of sinks) {
    if (!s.available()) continue
    try {
      await s.unlock(rows.map((r) => r.id), rows.map((r) => r.steamApiName))
    } catch (err) {
      console.warn(`[achievements] the ${s.name} record was not updated`, err)
    }
  }
}

/** The display name of an achievement in the active language. */
export const achievementName = (id: string): string => t(`ach.${id}.name` as never)
export const achievementDesc = (id: string): string => t(`ach.${id}.desc` as never)

/**
 * Announce what is new and pass every unlock to the sinks. Nothing is said, marked or sent while `held()`: a watched game is
 * decided before the first faceoff, and "first win" or "you won the cup" over the opening draw gave it away (Max, 2026-12-27).
 * Returns the count the sinks now have.
 */
export async function announceAchievements(client: Pick<SimClient, 'getAchievements' | 'markAchievementsSeen'>, held: () => boolean, synced: number, sinks: readonly AchievementSink[] = SINKS): Promise<number> {
  if (held()) return synced
  const res = await client.getAchievements()
  // (asked before the game was opened, answered after)
  if (res.type !== 'achievements' || held()) return synced
  const v = res.achievements
  if (v.fresh.length) {
    for (const id of v.fresh) toast(t('ach.toast', { name: achievementName(id) }), 'success')
    await client.markAchievementsSeen(v.fresh)
  }
  if (v.fresh.length || synced !== v.unlockedCount) await syncAchievementSinks(v, sinks)
  return v.unlockedCount
}

/**
 * Watch the refresh bus: after anything moves the career, announce what it unlocked. While a game is being opened or watched
 * (`hold`) it waits; the unlocks come up when the GM is back from it. Mounted once in the shell.
 */
export function useAchievementAnnouncer(client: SimClient, hold: boolean): void {
  const version = useUiStore((s) => s.version)
  const inFlight = useRef(false)
  const synced = useRef(-1)
  const held = useRef(hold)
  held.current = hold
  useEffect(() => {
    if (hold || inFlight.current) return
    inFlight.current = true
    void (async () => {
      try {
        synced.current = await announceAchievements(client, () => held.current, synced.current)
      } catch {
        /* no career yet, or the worker is busy: the next refresh asks again */
      } finally {
        inFlight.current = false
      }
    })()
  }, [client, version, hold])
}
