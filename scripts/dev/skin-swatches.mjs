/** Run with Node 24. Read the local roster and facepack, export only drawing swatches to scratch. */
import sharp from 'sharp'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { SKIN_TONES, isSkinTone } from '../../src/domain/skinTone.ts'

const root = 'K:/Hockey Game/mods/nhl-ehm'
const out = 'K:/codex-lab/skin'
mkdirSync(out, { recursive: true })
const overrides = new Map() // externalId -> palette index, e.g. ['example-id', 2]
const load = name => JSON.parse(readFileSync(root + '/' + name + '.json', 'utf8'))
const faces = load('faces')
const db = load('database')
const teams = db.conferences.flatMap(c => c.divisions.flatMap(d => d.teams))
const main = teams.flatMap(t => t.players)
const farm = teams.flatMap(t => t.affiliate?.players ?? [])
const other = db.competitions.flatMap(c => c.teams.flatMap(t => t.players))
const players = [...main, ...farm, ...other]
const rgb = hex => [hex >> 16, (hex >> 8) & 255, hex & 255]
const light = ([r,g,b]) => .3*r + .59*g + .11*b
const levels = SKIN_TONES.map(hex => light(rgb(hex)))
const median = a => a.sort((a,b) => a-b)[Math.floor(a.length/2)]

// Standard headshots. Median of forehead and both cheek patches limits
// highlights, beard and background. Reject sparse or inconsistent samples.
async function sample(file) {
  const data = await sharp(file).resize(100,100,{fit:'fill'}).ensureAlpha().raw().toBuffer()
  // A headshot has a continuous central bridge between these regions.
  // Reject distant action shots, backgrounds and large occlusions.
  let bridge = 0
  for (let y=24;y<44;y++) {
    const i = (y*100+50)*4
    const [r,g,b,a] = data.subarray(i,i+4)
    if (a>220 && r>g+4 && g>=b-6 && r>b+10 && b>22) bridge++
  }
  if (bridge<14) return {confidence:0}
  const patches = []
  let count = 0
  for (const [cx,cy] of [[50,21],[37,41],[63,41]]) {
    const values = []
    for (let y=cy-4;y<=cy+4;y++) for (let x=cx-5;x<=cx+5;x++) {
      const i = (y*100+x)*4
      const [r,g,b,a] = data.subarray(i,i+4)
      if (a>220 && r>g+6 && g>=b-5 && r>b+12 && b>20 && g<240) values.push(light([r,g,b]))
    }
    count += values.length
    if (values.length>=40) patches.push(median(values))
  }
  if (patches.length<3) return {confidence:0}
  const value = median(patches)
  const spread = Math.max(...patches)-Math.min(...patches)
  const confidence = Math.round(100 * count/297 * Math.max(0,1-spread/125))/100
  if (confidence<.6) return {confidence}
  const skinTone = levels.reduce((best,l,i) => Math.abs(l-value)<Math.abs(levels[best]-value)?i:best,0)
  return {skinTone,confidence}
}

const results = Object.create(null), samples = new Map(), accepted = []
let missing = 0, unreadable = 0
for (const {externalId:id,faceId} of players) {
  const name = faces[faceId]
  const file = name && basename(name)===name ? root+'/faces/'+name : null
  if (!file) missing++
  if (file && !samples.has(file)) {
    try { samples.set(file, await sample(file)) }
    catch { unreadable++; samples.set(file,{confidence:0}) }
  }
  const manual = overrides.get(id)
  const result = isSkinTone(manual) ? {skinTone:manual,confidence:1,manual:true} : samples.get(file) ?? {confidence:0}
  results[id] = result
  if (file && result.skinTone!==undefined) accepted.push({file,...result})
}
writeFileSync(out+'/tones.json',JSON.stringify(results,null,2))
for (const group of [main, farm, other]) {
  console.log(group.length, group.filter(p=>faces[p.faceId]).length,
    group.filter(p=>results[p.externalId].skinTone !== undefined).length)
}
accepted.sort((a,b)=>a.skinTone-b.skinTone)
const cells = []
for (let i=0;i<Math.min(40,accepted.length);i++) {
  const {file,skinTone,confidence} = accepted[Math.round(i*(accepted.length-1)/39)]
  const left = i%8*170, top = Math.floor(i/8)*150
  cells.push({left,top,input:await sharp(file).resize(110,140,{fit:'contain',background:'#222222'}).png().toBuffer()})
  cells.push({left:left+110,top,input:Buffer.from(`<svg width="55" height="140"><rect width="55" height="105" fill="#${SKIN_TONES[skinTone].toString(16)}"/><text x="3" y="125" fill="white" font-size="13">${skinTone} · ${confidence.toFixed(2)}</text></svg>`)})
}
await sharp({create:{width:1360,height:750,channels:3,background:'#222222'}}).composite(cells).png().toFile(out+'/photos.png')
console.log({players:players.length,unique:Object.keys(results).length,missing,unreadable,sampled:samples.size,accepted:accepted.length,counts:levels.map((_,i)=>accepted.filter(r=>r.skinTone===i).length)})
