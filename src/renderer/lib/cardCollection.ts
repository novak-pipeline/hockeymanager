/**
 * The All Careers card binder, renderer side (docs/CARD-PACKS.md): asks the loaded career for its cards
 * and hands them to the main process, which files each one once (src/main/cardCollection.ts). Called
 * when a career is loaded, a pack is opened, the career autosaves and the binder is looked at. A failure
 * here never gets in the way of the game: the cards are in the save, and are filed the next time.
 */
import type { CardCollection } from '@domain/cardCollection'
import type { SimClient } from '../../worker/client'

interface CardsBridge { read(): Promise<unknown>; sync(report: unknown): Promise<unknown> }
const bridge = (): CardsBridge | undefined => (window as unknown as { hockey?: { cards?: CardsBridge } }).hockey?.cards

let running: Promise<CardCollection | null> | null = null

/** File the loaded career's cards and get the whole collection back. Null when there is nowhere to file them. */
export function syncCardCollection(client: SimClient): Promise<CardCollection | null> {
  if (running) return running
  const b = bridge()
  if (!b) return Promise.resolve(null)
  running = (async () => {
    try {
      const r = await client.getCardReport()
      return (await (r.type === 'cardReport' ? b.sync(r.report) : b.read())) as CardCollection
    } catch (err) {
      console.warn('[cards] the All Careers binder was not updated', err)
      return null
    } finally { running = null }
  })()
  return running
}
