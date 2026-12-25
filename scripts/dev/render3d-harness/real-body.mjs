// Says which body the harness page draws, and stops a film or a meter that got the stand-in man when it asked for the owner's.
//   stopOnStandIn(page)              // before goto: the page itself refuses to start without the owner's man (main.ts)
//   await realBody(page)             // once __r3d is up; also catches older copies whose page does not check
// --standin lets the stand-in through (the page wants &standin=1 as well)
const WHY = 'the owner models did not load'
const stop = () => { console.error(`STOPPED: ${WHY} (missing, or outside the folders this vite server may serve). --standin to go on with the stand-in.`); process.exit(2) }
export function stopOnStandIn(page) { page.on('pageerror', (e) => { if (String(e).includes(WHY)) stop() }) }
export async function realBody(page) {
  const body = await page.evaluate(() => { const o = window.__r3d.owner; return o ? (o.fresh ? 'owner, new skater' : 'owner') : 'STAND-IN' })
  console.log(`body drawn: ${body}`)
  if (body === 'STAND-IN' && !process.argv.includes('--standin')) stop()
}
