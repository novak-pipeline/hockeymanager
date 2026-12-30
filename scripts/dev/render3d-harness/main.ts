import displayFace from '../../../src/renderer/assets/fonts/BarlowCondensed-ExtraBold.ttf?url'
import { ROUND } from '@render3d/roundCloth'
import { DOWN_CLEAR } from '@render3d/downClear'
import { SOFT_CLIPS } from '@render3d/gltfAthlete'
if (new URLSearchParams(location.search).get('soft') === '0') SOFT_CLIPS.on = false
import { GENTLE } from '@render3d/liveBlend'
import { EASY_SET } from '@render3d/faceoffPose'
import { ActionLayer } from '@render3d/animLayer'
if (new URLSearchParams(location.search).get('gentle') === '0') { GENTLE.on = false; EASY_SET.on = false; ActionLayer.easedRelease = false; STOP_LEAN.hl = 0.065; CLIPS.hockey_stop!.fadeIn = 0.2; Object.assign(CLIPS.faceoff_crouch!, { fadeIn: 0.3, fadeOut: 0.15 }); Object.assign(CLIPS.faceoff_wing!, { fadeIn: 0.35, fadeOut: 0.2 }) }
import { STICK_WEAR } from '@render3d/stickMesh'
if (new URLSearchParams(location.search).get('wear') === '0') STICK_WEAR.on = false
import { LEG_FIT } from '@render3d/legFit'
import { DRESS } from '@render3d/dressCloth'
import { BENCH_RIDE } from '../../../src/render3d/camera/directorCams'
import { DETAIL } from '../../../src/render3d/detail'
import { NEW_SKATER } from '../../../src/render3d/newSkater'
import { NET_TIE } from '@render3d/netFront'
import { CLIPS } from '@render3d/animCatalog'
import { AthleteRig } from '@render3d/athlete'
import * as THREE from 'three'
import { generateLeague } from '@data/generate'
import { bodyBuild, type BodyBuild, type Player, type PlayerId } from '@domain'
import { fullSimGame } from '@engine/full/fullSim'
import { AFTER_WHISTLE, agentSimGame } from '@engine/agent/agentSim'
import * as agentTables from '@engine/agent/agentSim'
import { GOALIE_GOAL } from '@engine/shared/goalieGoal'
import * as brainTables from '@engine/agent/brain'
import * as physicsTables from '@engine/agent/physics'
import { TRIP_FALL } from '@engine/agent/constraints'
import { RinkRenderer } from '@render2d/rinkRenderer'
import { MatchTimeline } from '@render2d/timeline'
import type { RinkColors } from '@render2d/rendererContract'
import { teamKitArt } from '@render2d/clubArt/kit'
import { DEKE_PUCK } from '@render3d/dekeMove'
import { crestImageReady, preloadCrestImages } from '@render2d/clubArt/crestImages'
import { setMadeUniforms, wearMade } from '@render2d/clubArt/customUniforms'
import { readUniformSet } from '@domain/uniform'
import { Rink3dRenderer, type CameraPreset } from '@render3d'
import { CUBIC_SAMPLING } from '@render3d/animLayer'
import { INERTIA } from '@render3d/inertia'
import { FOOT_LOCK } from '@render3d/footLock'
import { ROLL } from '@render3d/pose'
import { BLOCKED, CELLY } from '@render3d/choreo'
import { CARRY_BACK, CARRY_OFF, CARRY_ASIDE, PATH_BANK, SHOT_SWEEP, STOP_LEAN } from '@render3d/rink3dRenderer'
import { FIXED_STAND } from '@render3d/camera/broadcast'
import { PACE } from '@render3d/camera/director'
import { planFor } from '@render2d/playbackDirector'
import { runningOrder } from '@render2d/broadcast/pregameScript'
import type { DirectorPace } from '@render3d/camera/director'

type Win = Record<string, unknown>
const q = new URLSearchParams(location.search)
if (q.get('mc') === '1') {
  const takes = import.meta.glob('../../../build/owner-assets/reauthor/skater.glb', { query: '?url', import: 'default' })
  const load = Object.values(takes)[0]
  const url = import.meta.env.VITE_MOCAP_URL || (load && await load())
  if (url) (await import('@render3d/gltfAthlete')).previewOwnerSkater(String(url))
}
const seed = Number(q.get('seed') ?? 3)
// ?set=TURN.on=0,FACE_PLAY.spin=0: play the game with an engine table changed (before / after on the same game)
for (const kv of (q.get('set') ?? '').split(',').filter(Boolean)) {
  const [path, v] = kv.split('=') as [string, string]
  const [table, key] = path.split('.') as [string, string]
  const t = ({ ...agentTables, ...brainTables, ...physicsTables, GOALIE_GOAL } as unknown as Record<string, Record<string, number | boolean>>)[table]
  if (!t || !(key in t)) throw new Error(`unknown ${path}`)
  t[key] = typeof t[key] === 'boolean' ? v === '1' : Number(v)
}
// (no size given: the biggest 16:9 picture the window holds, so a narrow pane never crops it)
const fitW = Math.min(1280, window.innerWidth || 1280, Math.round(((window.innerHeight || 720) * 16) / 9))
const w = Number(q.get('w') ?? fitW)
const h = Number(q.get('h') ?? Math.round((w * 9) / 16))
const host = document.getElementById('host')!
host.style.width = `${w}px`
host.style.height = `${h}px`
const hud = document.getElementById('hud')!

// ?league=99&homeIdx=3&simseed=5003 (&awayIdx=8, else the next club): a game the measuring tests played (docs/SLOT-LOOKS.md lists its moments that way)
const data = generateLeague({ seed: Number(q.get('league') ?? seed) })
const teamAt = (i: number) => data.teams.get(data.league.teams[i % data.league.teams.length]!)!
const hi = Number(q.get('homeIdx') ?? 0)
const resolve = (id: PlayerId): Player => data.players.get(id)!
// ?homeClub=BOS&awayClub=TOR picks the two clubs by abbreviation (default: the league's first two)
const byAbbr = (a: string | null) => (a ? [...data.teams.values()].find((t) => t.abbreviation === a) : undefined)
const home = byAbbr(q.get('homeClub')) ?? teamAt(hi)
const away = byAbbr(q.get('awayClub')) ?? teamAt(Number(q.get('awayIdx') ?? hi + 1))
// ?engine=agent plays the game with the agent engine (src/engine/agent).
const sim = q.get('engine') === 'agent' ? agentSimGame : fullSimGame
// ?scrumhold=0: the engine's scrums before 2026-12-14 (the men skate to the next dot from the whistle)
if (q.get('scrumhold') === '0') AFTER_WHISTLE.hold = false
// ?tripfall=0: a tripped carrier keeps his feet, as before 2026-12-23
if (q.get('tripfall') === '0') TRIP_FALL.on = false
const out = q.has('shootout')
  ? (await import('@engine/agent/shootoutFixture')).tied(hi, true).out
  : sim(home, away, resolve, { seed: Number(q.get('simseed') ?? seed * 7) })
const homeIds = new Set<PlayerId>(home.roster)
const tl = new MatchTimeline(out.stream, (id) => homeIds.has(id))
// ?hand=R|L forces every skater's handedness (mirroring checks); default = the player's own
const forceHand = q.get('hand') as 'L' | 'R' | null
// ?letters=1: every other skater is a captain, the rest alternates (a real sheet has one and two: this is for looking at the letter)
let lettered = 0
const labels: Record<string, { lastName: string; letter?: 'C' | 'A'; handedness: 'L' | 'R'; heightCm?: number; weightKg?: number; build?: BodyBuild }> = {}
for (const [id, p] of data.players) labels[id] = { lastName: p.name.split(' ').pop() ?? p.name, handedness: forceHand ?? p.handedness, ...(q.get('letters') === '1' && p.position !== 'G' ? { letter: lettered++ % 2 ? 'A' as const : 'C' as const } : {}), ...(p.heightCm && p.weightKg ? { heightCm: p.heightCm, weightKg: p.weightKg } : {}), ...(q.get('build') === '0' ? {} : { build: bodyBuild(p) }) }

// ?coaches=<head>~48,<head>~61,...: made-up men behind the benches (home head coach, his assistant, then the visitors'), by their head's files and age;
// `look:grey/short/full~55` = a real man as a mod's words have him
;(q.get('coaches') ?? '').split(',').filter(Boolean).forEach((c, i) => {
  const [who, age] = c.split('~') as [string, string], w = who.startsWith('look:') ? who.slice(5).split('/') : null
  ;(labels as Record<string, unknown>)[`staff:${i}-${who}`] = { lastName: 'Coach', coach: { side: i < 2 ? 'home' : 'away', seat: i % 2, age: Number(age) }, ...(w ? { look: { hair: w[0], cut: w[1], beard: w[2] } } : { head: who }) }
})
const colors: RinkColors = { home: Number(q.get('home') ?? 0x1f4fbf), away: Number(q.get('away') ?? 0xc8102e) }
// ?home=0x000000&home2=0xfcb514: a club with colours but no identity, as in an imported league
if (q.has('home2')) colors.homeClub = [colors.home, Number(q.get('home2'))]
if (q.has('away2')) colors.awayClub = [colors.away, Number(q.get('away2'))]
// ?kits=1 (or picking clubs): the clubs' own identity sweaters, as the game dresses them
if (q.get('kits') === '1' || (q.has('homeClub') && q.get('kits') !== '0')) {
  if (!q.has('home')) colors.home = home.colors.primary
  colors.homeName = home.name
  colors.awayName = away.name
  if (!q.has('away')) colors.away = away.colors.primary
  await preloadCrestImages() // as the game does at start-up
  if (home.identity) colors.homeKit = teamKitArt(home.identity, home.colors, 'home', home.abbreviation)
  if (away.identity) colors.awayKit = teamKitArt(away.identity, away.colors, 'away', away.abbreviation)
}
// ?sweater=scripts/release/store/sweater: the home side in a sweater of nobody's (the store art): a folder with a uniform.json,
// its `uniforms` block as the uniform editor writes it, and a crest picture
declare const __REPO__: string // vite.config.mjs
const sweater = q.get('sweater')
if (sweater) {
  const at = `/@fs/${__REPO__}/${sweater}`
  const own = await (await fetch(`${at}/uniform.json`)).json() as { name: string; abbreviation: string; colors: { primary: string; secondary: string }; crest: string; uniforms: unknown }
  const { set, problems } = readUniformSet(own.uniforms)
  if (!set || problems.length) throw new Error(`uniform.json: ${JSON.stringify(problems)}`)
  const hex = (c: string): number => parseInt(c.slice(1), 16)
  const palette = { primary: hex(own.colors.primary), secondary: hex(own.colors.secondary) }
  setMadeUniforms([{ club: own.name, set, mod: 'store' }], {}, () => Promise.resolve(null))
  const crest = `${at}/${own.crest}`
  await crestImageReady(crest)
  colors.home = palette.primary
  colors.homeClub = [palette.primary, palette.secondary]
  colors.homeName = own.name
  const art = teamKitArt(wearMade(undefined, own.name)!, palette, 'home', own.abbreviation)
  colors.homeKit = { ...art, crest: { ...art.crest, image: crest } }
}
// ?round=2: the owner clothes rounded off (roundCloth.ts)
if (q.has('round')) ROUND.pieces = Number(q.get('round'))
// ?dress=0: the bought sweater instead of the hung one (dressCloth.ts)
if (q.get('benchride') === '0') BENCH_RIDE.on = false // ?benchride=0: without the shot along the bench with the scorer
// ?skater=today: today's men instead of the new ones (newSkater.ts); &maps=1024 for the lighter setting
if (q.get('dekepuck') === '0') DEKE_PUCK.on = false // (a deke at its own time, puck or no puck, and off the blade at a blue line)
if (q.get('skater') === 'today') NEW_SKATER.on = false
if (q.get('detail') === '0') DETAIL.on = false // (&detail=0: the full mesh however small he is, detail.ts)
Object.assign(window, { __detail: DETAIL })
if (q.get('goalies') === '0') NEW_SKATER.goalies = false // (&goalies=0: today's goalies)
if (q.get('teams') === 'home') NEW_SKATER.teams = ['home'] // (&teams=home: the new man against today's)
if (q.has('maps')) NEW_SKATER.maps = Number(q.get('maps'))
if (q.get('helmet') === 'own') NEW_SKATER.todaysHelmet = false // (the helmet that came with the body)
if (q.has('body') && q.get('body') !== '1') NEW_SKATER.body = q.get('body') as typeof NEW_SKATER.body // whole (default), bought (cut to our bones), own (the one we built)
if (q.get('dress') === '0') { DRESS.on = false; LEG_FIT.on = false }
// The arena art (npm run build:arena → $ARENA_LAB/export) through the same bridge the app's preload
// gives (src/main/arenaArt.ts), served by the dev server. ?arena=0: no bridge = the procedural arena.
if (q.get('arena') !== '0') {
  const lab = q.get('lab') ?? 'K:/arena-lab'
  const hw = window as unknown as { hockey?: Record<string, unknown> }
  hw.hockey = {
    ...(hw.hockey ?? {}),
    arena: {
      file: async (name: string) => {
        if (!/^[a-z_]{1,24}\.(json|png|jpg)$/.test(name)) return null
        const r = await fetch(`/@fs/${lab}/export/${name}`)
        return r.ok ? new Uint8Array(await r.arrayBuffer()) : null
      },
    },
  }
}
// ?old=1 mounts the pre-upgrade renderer (scripts/dev/render3d-harness/old-*.ts,
// extracted from git, untracked) for A/B screenshots + perf.
// The path is a variable so Vite's import analysis skips it: the old-*.ts files are
// untracked, and a literal specifier breaks the harness on a clean checkout.
const oldPath = './old-rink3dRenderer.ts'
const Impl: typeof Rink3dRenderer =
  q.get('old') === '1' ? ((await import(/* @vite-ignore */ oldPath)).Rink3dRenderer as typeof Rink3dRenderer) : Rink3dRenderer
// Defaults follow the app (RENDER3D_DEFAULTS): ?model=owner|blender|procedural|auto, &loco=code|clip|hybrid override
const r = await Impl.create(host, colors, {
  ...(q.has('model') ? { athletes: q.get('model') as 'auto' | 'owner' | 'blender' | 'procedural' } : {}),
  ...(q.has('loco') ? { locomotion: q.get('loco') as 'code' | 'clip' | 'hybrid' } : {}),
  // ?mocap=1: the video-mocap pilot clips stand in for their slots (docs/MOCAP-PIPELINE.md)
  ...(q.get('mocap') === '1' ? { mocap: true } : {}),
  // ?style=current|cleanBroadcast|cartoony: the art-direction look test (src/render3d/artStyle.ts)
  ...(/^(auto|high|medium|low)$/.test(q.get('quality') ?? '') ? { quality: q.get('quality') as 'auto' | 'high' | 'medium' | 'low' } : {}),
  // ?classic=film|earlyColour|videotape[&strength=0..1][&gear=0]: an old broadcast (src/render3d/classic)
  ...(q.has('classic') ? { classic: { era: q.get('classic') as 'film', strength: Number(q.get('strength') ?? 0.7), gear: q.get('gear') !== '0' } } : {}),
  ...(q.has('style') ? { artStyle: q.get('style') as 'current' | 'cleanBroadcast' | 'cartoony' } : {}),
})
if (q.get('blocked') === '0') BLOCKED.on = false // (?blocked=0: before the stream is set, the cues are read there)
// which body is drawn, said out loud: asked for the owner's man and got the stand-in, the page stops here, so no film or
// meter goes on with the wrong one (?standin=1 lets it)
const drawn = (r as unknown as { owner: { fresh: unknown } | null }).owner
const body = drawn ? (drawn.fresh ? 'owner, new skater' : 'owner') : 'STAND-IN'
console.info(`[harness] body drawn: ${body}`)
document.documentElement.dataset.body = body
if (q.get('model') === 'owner' && !drawn && q.get('standin') !== '1') {
  const m = document.createElement('div')
  m.textContent = 'STAND-IN BODY: the owner models did not load'
  m.style.cssText = 'position:fixed;inset:0;z-index:99;display:grid;place-items:center;background:#a00;color:#fff;font:700 28px sans-serif'
  document.body.appendChild(m)
  throw new Error('model=owner was asked for, but the owner models did not load (missing, or outside the folders this vite server may serve)')
}
r.setEventStream(out.stream)
if (q.has('shootout') && !q.has('bare')) {
  // The tied boundary fixture omits regulation, where the renderer learns the dressed lines.
  const cast = (r as unknown as { dressed: Record<string, { skaters: string[] }> }).dressed
  for (const [side, club] of [['home', home], ['away', away]] as const)
    cast[side]!.skaters = [...club.lines.forwards.flat(), ...club.lines.defensePairs.flat()]
}
if (q.has('core')) r.skatingCore = q.get('core') === '1' // (?core=1: the skating core, motion/core.ts)
if (q.get('body') === '1') r.oneSolve = true // (?body=1: one owner for trunk and legs, motion/bodyWord.ts)
// ?logo=1: generated stand-in club logos (the real ones are mod logo-pack data, never in the repo)
if (q.get('logo') === '1') {
  const standIn = (fill: number, ring: string, mark: string) => {
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const g = c.getContext('2d')!
    g.fillStyle = ring
    g.beginPath(); g.arc(128, 128, 122, 0, Math.PI * 2); g.fill()
    g.fillStyle = `#${fill.toString(16).padStart(6, '0')}`
    g.beginPath(); g.arc(128, 128, 104, 0, Math.PI * 2); g.fill()
    g.fillStyle = ring
    g.font = '900 120px "Arial Black", Impact, sans-serif'
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText(mark, 128, 136)
    return c.toDataURL('image/png')
  }
  void r.setTeamLogos({ home: standIn(Number(q.get('home') ?? 0x1f4fbf), '#ffffff', 'H'), away: standIn(Number(q.get('away') ?? 0xc8102e), '#f2c14e', 'A') })
}
// ?cam=director[&cuts=calm|normal|lively]: the Director camera; its cut log is __r3d.directorLog
if (q.has('cuts')) r.setDirectorPace(q.get('cuts') as DirectorPace)
r.setCamera((q.get('cam') ?? 'broadcast') as CameraPreset)
const scoreboard = q.has('shootout') && !q.has('bare') ? await import('./shootoutBug').then(m => m.mountBug(out.stream, {
  home: home.abbreviation, away: away.abbreviation,
  name: id => resolve(id as PlayerId).name,
  number: id => (r as unknown as { numberOf(id: string): number }).numberOf(id),
  skip: q.has('checkSkip') ? () => r.seekFraction(1) : undefined
})) : null
let last = ''
r.onUpdate((v) => {
  scoreboard?.(v.progress * tl.duration)
  const s = `P${v.period} ${v.clock}  ${v.homeScore}-${v.awayScore}`
  if (s !== last) { hud.textContent = s; last = s }
})
r.load(tl, colors, labels)
r.setSpeed(Number(q.get('speed') ?? 1))
if (q.has('t')) r.seekFraction(Number(q.get('t')))
let actorId: string | null = null
// When each goal goes in, on the TIMELINE's own clock (it carries the stoppages; period * 1200 + t does not and cut to the wrong moment)
const goalTimes: number[] = []
{
  let was = 0
  for (let t = 0; t <= tl.duration; t += 0.25) { const sc = tl.scoreAt(t); const n = sc.home + sc.away; if (n > was) goalTimes.push(t); was = n }
}
// ?goal=N&lead=3 → start playing `lead` seconds before the Nth goal
// (&ev=save|shot|hit picks another event type)
if (q.has('goal')) {
  const kind = q.get('ev') ?? 'goal'
  const goals = out.stream
    .filter((e) => e.type === kind)
    .map((e) => {
      const g = e as unknown as { period: number; t: number }
      return (g.period - 1) * 1200 + g.t
    })
  const at = (kind === 'goal' ? goalTimes[Number(q.get('goal'))] : undefined) ?? goals[Number(q.get('goal'))] ?? 0
  const evObj = out.stream.filter((e) => e.type === kind)[Number(q.get('goal'))] as unknown as Record<string, unknown> | undefined
  // the event's main actor (for ?closeup=actor,…)
  actorId = (evObj?.['by'] ?? evObj?.['shooter'] ?? evObj?.['scorer'] ?? evObj?.['goalie'] ?? evObj?.['from'] ?? evObj?.['winner'] ?? null) as string | null
  r.seekFraction(Math.max(0, at - Number(q.get('lead') ?? 3)) / tl.duration)
  r.play()
}
if (q.get('play') === '1') r.play()
// ?fly=1 holds both goalies in the butterfly (pose inspection)
if (q.get('fly') === '1') {
  const g = r as unknown as { homeGoaliePose: { butterflyTimer: number }; awayGoaliePose: { butterflyTimer: number } }
  g.homeGoaliePose.butterflyTimer = 1e6
  g.awayGoaliePose.butterflyTimer = 1e6
  r.setSpeed(0.05)
  r.play()
}
// ?closeup=home:0,14,35[,h[,lookY]] (&solo=1 hides everyone else) pins a debug camera `dist` ft from one player at azimuth `az`° (0 = his front)
if (q.has('closeup')) {
  const [who, dist, az, hgt, lookY] = q.get('closeup')!.split(',')
  const [team, idx] = who!.split(':')
  void team
  const R = r as unknown as {
    homePoses: Array<{ worldX: { pos: number }; worldZ: { pos: number }; angle: number; rig: { visible: boolean } }>
    awayPoses: Array<{ worldX: { pos: number }; worldZ: { pos: number }; angle: number; rig: { visible: boolean } }>
    homeGoaliePose: { worldX: { pos: number }; worldZ: { pos: number }; angle: number }
    awayGoaliePose: { worldX: { pos: number }; worldZ: { pos: number }; angle: number }
    setDebugCamera: (p: { px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov?: number }) => void
  }
  const all = () => [...R.homePoses, ...R.awayPoses, R.homeGoaliePose, R.awayGoaliePose] as unknown as Array<{ playerId: string | null; rig: { visible: boolean }; worldX: { pos: number }; worldZ: { pos: number }; angle: number }>
  const pick = () =>
    who === 'actor' ? all().find((p) => p.playerId === actorId && p.rig.visible)! : idx === 'g' ? (team === 'home' ? R.homeGoaliePose : R.awayGoaliePose) : (team === 'home' ? R.homePoses : R.awayPoses).filter((p) => p.rig.visible && (p as { mode?: string }).mode !== 'idle')[Number(idx)]!
  const solo = q.get('solo') === '1'
  const aim = () => {
    const p = pick()
    if (!p) return
    // ?solo=1: hide every other athlete (and labels) so close-ups aren't blocked
    if (solo) for (const o of all() as unknown as Array<{ rig: { mesh: { visible: boolean } }; labelSprite?: { visible: boolean } }>) {
      o.rig.mesh.visible = o === (p as unknown)
      if (o.labelSprite) o.labelSprite.visible = false
    }
    const a = p.angle + (Number(az ?? 30) * Math.PI) / 180
    const d = Number(dist ?? 14)
    const h = Number(hgt ?? 4.5)
    R.setDebugCamera({ px: p.worldX.pos + Math.sin(a) * d, py: h, pz: p.worldZ.pos + Math.cos(a) * d, lx: p.worldX.pos, ly: Number(lookY ?? 3), lz: p.worldZ.pos, fov: 30 })
    requestAnimationFrame(aim)
  }
  aim()
}
// ?clip=shot_slap&who=home:2&at=0.5&freeze=1 plays (or freezes) one authored clip on one
// player (index among the VISIBLE rigs, like ?closeup; 'g' = goalie)
if (q.has('clip')) {
  const [team, idx] = (q.get('who') ?? 'home:0').split(':')
  const R = r as unknown as {
    homePoses: Array<{ rig: { visible: boolean } }>
    awayPoses: Array<{ rig: { visible: boolean } }>
    debugClip?: (t: 'home' | 'away', i: number, n: string, at: number, f: boolean) => boolean
  }
  const list = team === 'home' ? R.homePoses : R.awayPoses
  const raw = idx === 'g' ? 99 : list.indexOf(list.filter((p) => p.rig.visible && (p as { mode?: string }).mode !== 'idle')[Number(idx)]!)
  R.debugClip?.(team as 'home' | 'away', raw, q.get('clip')!, Number(q.get('at') ?? 0), q.get('freeze') === '1')
}
if (q.get('hud') === '0') hud.style.display = 'none'
// ?look=px,py,pz,lx,ly,lz[,fov] pins a debug camera (close-ups of the athletes)
if (q.has('look')) {
  const [px, py, pz, lx, ly, lz, fov] = q.get('look')!.split(',').map(Number)
  const pose = { px: px!, py: py!, pz: pz!, lx: lx!, ly: ly!, lz: lz!, ...(fov ? { fov } : {}) }
  const anyR = r as unknown as {
    setDebugCamera?: (p: typeof pose) => void
    updateCamera: (dt: number) => void
    camera: THREE.PerspectiveCamera
  }
  if (anyR.setDebugCamera) anyR.setDebugCamera(pose)
  else {
    // the pre-upgrade renderer has no debug hook: pin the camera after its update
    const orig = anyR.updateCamera.bind(anyR)
    anyR.updateCamera = (dt: number) => {
      orig(dt)
      anyR.camera.fov = pose.fov ?? 35
      anyR.camera.updateProjectionMatrix()
      anyR.camera.position.set(pose.px, pose.py, pose.pz)
      anyR.camera.lookAt(pose.lx, pose.ly, pose.lz)
    }
  }
}

if (q.get('nobloom') === '1') (r as unknown as { bloom: { enabled: boolean } }).bloom.enabled = false
const win = window as unknown as Win
win.__r3d = r
if (q.has('shootout')) Object.assign(window, {
  async shootout2D() {
    const panel = document.body.appendChild(document.createElement('div'))
    panel.style.cssText = 'position:absolute;inset:0;background:black;z-index:4'
    r.onUpdate(() => {})
    const flat = await RinkRenderer.create(panel, colors)
    flat.load(tl, colors)
    flat.onUpdate(v => scoreboard?.(v.progress * tl.duration))
    return flat
  },
  highlightPlan: planFor(out.stream, 'key'),
})
// ?pregame=all|rookie|warmup|lights|banner|number|ceremony[&gone=1 (number: the man is not there)][&titles=<how many>][&length=full|short|key][&debut=1][&show=<seed>]: the show before the game
if (q.has('pregame')) {
  const dressed = (t: typeof home): string[] => [...t.lines.forwards.flat(), ...t.lines.defensePairs.flat()] as string[]
  const only = q.get('pregame')!, d = { home: dressed(home), away: dressed(away) }
  // (the app has its display letters from its style sheet)
  document.fonts.add(new FontFace('Barlow Condensed', `url(${displayFace})`, { weight: '800' }))
  const raise = q.has('titles') || only === 'banner'
  if (raise) r.setRafterBanners(Array.from({ length: Number(q.get('titles') ?? 3) }, (_, i) => ({ kind: 'title' as const, year: 2030 - i * 3 })))
  // (number night: one of the home men stands in for the retired one)
  const his = q.has('number') || only === 'number', man = d.home[7]!
  if (his) r.setRafterBanners([9, 17, 24].map((n, i) => ({ kind: 'number' as const, number: n, name: ['Hallberg', 'Novotny', 'Reyes'][i]! })))
  const number = { id: man, name: 'Marcus Hallberg', number: 9, here: !q.has('gone'), years: 'Here 2009 to 2028', rows: [['Games', '1,214'], ['Goals', '412'], ['Points', '988']] as Array<[string, string]>, of: 'Career numbers', age: Number(q.get('age') ?? 42) }
  // (&head=<folder>/dhm-0280.a36&face=<picture>&tone=3&age=42: a made-up man's own head and portrait, files from outside the repo)
  if (his && q.has('tone')) (labels[man] as { skinTone?: number }).skinTone = Number(q.get('tone'))
  if (his && q.has('head')) r.setHeads((id) => (id === man ? q.get('head') : null))
  if (his && q.has('face')) { const im = new Image(); im.src = q.get('face')!; r.setShowFaces((id) => (id === man && im.complete && im.width ? im : null)) }
  // (tonight's times, as the match screen has them; the cards share the warm-up out between them)
  const night = Number(q.get('show') ?? seed), order = runningOrder('full', q.has('debut') || only === 'rookie', night, raise, his ? (number.here ? 'with' : 'gone') : null), warm = order.find((p) => p.name === 'warmup')!, cards = q.has('debut') ? 2 : 4, each = (warm.to - warm.from - 3.6) / cards
  const show = r.planPregame({ ...(raise ? { banner: true as const } : {}), ...(his ? { number } : {}), seed: night, length: (q.get('length') ?? 'full') as 'full', ...((q.get('length') ?? 'full') === 'full' ? { order } : {}), dressed: d, cards: [[d.home[2]], [away.lines.goalies[0], home.lines.goalies[0]], [d.away[1]], []].slice(0, cards).map((ids, i) => ({ at: warm.from + 3.6 + i * each, hold: each - 0.7, ids: ids as string[] })), ...(q.has('debut') || only === 'rookie' ? { rookie: { id: d.home[4]!, side: 'home' } } : {}), ...(only && only !== 'all' ? { only } : {}) })
  Object.assign(window, { __show: show, __pregame: () => r.startPregame(show), __raycaster: () => new THREE.Raycaster() /* pregame-feet.mjs: the floor under a man */ })
  r.startPregame(show)
}
// ?after=series|won|lost[&won=away][&mvp=g][&show=<seed>]: what follows the last horn of a series (src/render3d/cup)
if (q.has('after')) {
  const dressed = (t: typeof home): string[] => [...t.lines.forwards.flat(), ...t.lines.defensePairs.flat()] as string[]
  const d = { home: dressed(home), away: dressed(away) }
  const show = r.planAfterShow({ dressed: d, winner: (q.get('won') ?? 'home') as 'home', captains: { home: d.home[1]!, away: d.away[0]! }, seed: Number(q.get('show') ?? seed), colours: { home: [colors.home, 0xffffff], away: [colors.away, 0xffffff] }, ...(q.get('after') !== 'series' ? { cup: { ours: q.get('after') as 'won', lap: (q.get('won') === 'away' ? d.away : d.home).slice(4, 8), mvp: q.get('mvp') === 'g' ? { id: r.goalieIds()[q.get('won') === 'away' ? 'away' : 'home'], side: (q.get('won') ?? 'home') as 'home' } : { id: (q.get('won') === 'away' ? d.away : d.home)[2]!, side: (q.get('won') ?? 'home') as 'home' } } } : {}) })
  if (q.get('warm') !== '0') r.warmAfterShow()
  Object.assign(window, { __show: show, __pregame: () => r.startAfterShow(show!) })
}
// ?pace=1: true real-time speed at 1x (the default is the renderer's own watch pace, 0.8)
if (q.has('pace')) (r as unknown as { pace: number }).pace = Number(q.get('pace'))
// ?goalslow=1: the eased slow motion through scoring shots (off by default)
if (q.get('goalslow') === '1') (r as unknown as { goalSlowMo: boolean }).goalSlowMo = true
// ?hold=0: the baked neutral two-hand hold off (before/after)
if (q.get('hold') === '0') (r as unknown as { neutralHold: boolean }).neutralHold = false
// ?carryhold=1: the carrier takes the keyed hold_carry (default: he keeps the two-handed skating hold)
if (q.get('carryhold') === '1') (r as unknown as { carryHold: boolean }).carryHold = true
// ?ride=0: the stick locked to the hands the old way (before/after; rideGrip.ts)
if (q.get('ride') === '0') AthleteRig.rideOff = true
// ?dyn=0: body dynamics off (before/after clips)
if (q.get('dyn') === '0') r.bodyDynamics = false
// ?cloth=0: every sweater held stiff (before/after; jerseyCloth.ts)
if (q.get('cloth') === '0') r.stiffenSweaters()
// ?stand=truck: the wide camera trucking along the boards, as it was before the fixed stand (before/after)
if (q.get('stand') === 'truck') Object.assign(FIXED_STAND, { on: false })
// ?livecuts=1: the Director may cut during live play at the normal pace too, as it did (before/after)
if (q.get('livecuts') === '1') PACE.normal.liveCuts = true
// ?pathbank=0: men lean by how fast the body swings round, not by how much the path curves (before/after)
if (q.get('pathbank') === '0') PATH_BANK.on = false
// ?effort=1: the legs driven by the sim's acceleration (skateEffort.ts; off by default)
if (q.get('effort') === '1') r.effortLegs = true
// ?habits=0: every skater in the one crouch, two hands, blade down (before/after; skaterHabits.ts)
if (q.get('habits') === '0') r.skaterHabits = false
// ?fightpose=0: fights on their solo clips, the two-body solver off (before/after)
if (q.get('fightpose') === '0') r.fightPose = false
// ?netfront=0: net-front tie-ups and rebounds as before (no brace, no hands on the man, no jabs)
if (q.has('blur')) r.motionBlur = Number(q.get('blur'))
if (q.get('ease') === '0') r.easeSwitches = false
if (q.get('netfront') === '0') r.netFront = false
// ?boards=0: board battles as before (no tie-up drawn on the wall)
if (q.get('boards') === '0') {
  r.boardBattles = false
  ;(r as unknown as { buildTies(): void }).buildTies()
}
// ?rlead=0: no release lead (the shooter's body is not moved onto the puck at his release); ?rlead=old: the old 1 ft lead + touch + quick spring; ?rleadft=<ft>
if (q.get('rlead') === '0') r.leadOn = false
if (q.get('scrumsurge') === '0') r.scrumSurge = false
// the checks before 2026-12-14 (no load or directed recoil, trunks closer): hitBody.ts
if (q.get('hits') === 'old') r.hitBody = false
if (q.get('dekemove') === '0') r.dekeMove = false
if (q.get('stroke') === '0') r.strokeMove = false
if (q.get('swing') === '0') r.swingMove = false
if (q.get('shots') === '0') r.shotMoves = false
if (q.get('passes') === '0') r.passMoves = false
if (q.get('idle') === '0') r.idleMoves = false
else if (q.get('idle')) r.idleForce = q.get('idle') as never
if (q.has('hold')) r.holdRoom = q.get('hold') === 'all' ? 'all' : q.get('hold') === '0' ? null : 'faceoff'
if (q.get('catch') === '0') r.softCatch = false
if (q.get('take') === '0') r.softTake = false
if (q.get('load') === '0') r.loadWaits = false
if (q.get('jams') === '0') r.jamMoves = false
if (q.get('tips') === '0') r.tipMoves = false
if (q.get('armswing') === '1') r.armSwing = true
if (q.get('hands') === '0') r.carryHands = false
if (q.get('stand') === '0') r.carryBack = false
if (q.has('back')) { const [v, a, m] = q.get('back')!.split(',').map(Number); CARRY_BACK.ftS = v!; if (a) CARRY_BACK.ftS2 = a; if (m) CARRY_BACK.midS = m } // (?back=<ft/s>[,<ft/s2>,<s>]: how he drifts back from it)
if (q.has('off')) { const [v, a, w] = q.get('off')!.split(',').map(Number); CARRY_OFF.ftS = v!; if (a) CARRY_OFF.ftS2 = a; if (w) CARRY_OFF.alongFtS = w } // (?off=<ft/s>[,<ft/s2>[,<ft/s along his way>]]: how fast the whole offset may move)
if (q.get('aside') === '0') r.carrySide = false // (?aside=<ft>[,<most>]: he stands to the side of the puck he carries)
else if (q.has('aside')) { r.carrySide = true; const [ft, most] = q.get('aside')!.split(',').map(Number); CARRY_ASIDE.ft = ft!; if (most) CARRY_ASIDE.maxFt = most }
if (q.get('sway') === '0') r.puckCurve = false
if (q.get('icefloor') === '0') r.iceFloor = false
if (q.get('wallroom') === '0') r.wallApart = false
if (q.has('wall')) r.wallForce = q.get('wall') as never
if (q.has('sroom')) r.shotRoom = q.get('sroom') !== '0'
if (q.has('back')) r.backMove = q.get('back') === '0' ? 'old' : q.get('back') === 'auto' ? null : q.get('back') === 'roof' ? 'back_roof' : q.get('back') === 'across' ? 'back_across' : 'back_sweep'
if (q.has('shield')) r.shieldMoves = q.get('shield') === '1'
if (q.has('takes')) r.takeMoves = q.get('takes') === '1'
if (q.get('pass')) r.passForce = q.get('pass') as never
if (q.get('move')) r.shotForce = q.get('move') as never
;(r as unknown as { swingsOf: unknown }).swingsOf = null // (the list of shots is read again with these)
if (q.get('touch') === '0') r.touchEased = false
if (q.get('spray') === '0') r.sprayNew = false
if (q.get('soft3') === '0') r.setSoftShadows(false)
// ?quality=1..3: the picture as a slower machine gets it (qualityLadder.ts); a name (high, medium, low) is the player's own setting
if (Number(q.get('quality'))) r.setQuality(Number(q.get('quality')))
if (q.get('getup') === '0') r.getupMove = false
// ?down=0: a man on the ice before 2026-12-23 (knees through it, stick through him, others in him: downClear.ts)
if (q.get('down') === '0') DOWN_CLEAR.on = false
if (q.get('cellydelay')) CELLY.delay = Number(q.get('cellydelay'))
if (q.get('rlead') === 'old') { r.leadMaxFt = 1; r.leadTouch = true; r.leadTouchFt = 3.5; r.leadQuick = true }
if (q.get('rtouch')) r.leadTouchFt = Number(q.get('rtouch'))
if (q.get('rleadft')) r.leadMaxFt = Number(q.get('rleadft'))
// ?inertia=0: the old cross-fades between clips (no inertialization; docs/3D-ANIM-HANDOFF.md "Animation smoothness")
if (q.get('inertia') === '0') r.inertia = false
if (q.get('inertia') === '1') r.inertia = true
// animation smoothness switches (docs/3D-ANIM-HANDOFF.md): ?cubic=0 linear key sampling, ?ihl=<s> inertia half-life,
// ?feet=0 no skate contact at all, ?plant=0 / ?hips=0 one half of it, ?hiphl=<s> the hips spring's half-life
if (q.get('cubic') === '0') CUBIC_SAMPLING.on = false
if (q.get('ihl')) INERTIA.halflife = Number(q.get('ihl'))
if (q.get('ilegs') === '1') INERTIA.skip.clear()
if (q.get('feet') === '0') r.footLock = false
if (q.get('plant') === '0') FOOT_LOCK.plant = false
if (q.get('hips') === '0') FOOT_LOCK.hipSmooth = false
if (q.get('roll') === '0') ROLL.physics = false
if (q.get('hiphl')) FOOT_LOCK.hipHalflife = Number(q.get('hiphl'))
if (q.get('glovetap') === '0') r.gloveTap = false
if (q.get('benchlife') === '0') r.benchLife = false
// ?shotsweep=0: the old shot facing (within 70 deg of the net) instead of the body set so the clip's sweep runs down the shot line
if (q.get('shotsweep') === '0') SHOT_SWEEP.on = false
// ?sweepk=0.5 scales every clip's sweep offset (tuning)
if (q.has('sweepk')) for (const k of Object.keys(SHOT_SWEEP.deg)) SHOT_SWEEP.deg[k]! *= Number(q.get('sweepk'))
if (q.get('dejected') === '0') r.dejectedGoalie = false
if (q.get('marks') === '0') r.marks = false
if (q.get('press') === '0') r.pressing = false
if (q.get('lunge') === '0') r.lunging = false
if (q.get('turnin') === '0') r.turningIn = false
if (q.get('rush') === '0') r.rushing = false
if (q.get('chase') === '0') r.chasing = false
if (q.get('cover') === '1') r.covering = true
if (q.get('jab') === '0') r.jabbing = false
// ?nftie=dropF:0,tipFt:3: try net-front numbers (netFront.ts NET_TIE) without a rebuild
if (q.get('nftie')) for (const kv of q.get('nftie')!.split(',')) { const [k, v] = kv.split(':'); if (k && v !== undefined && k in NET_TIE) (NET_TIE as unknown as Record<string, number>)[k] = Number(v) }
// ?punchphys=0: a landed punch is the keyed rock, not a physical impact (before/after)
if (q.get('punchphys') === '0') r.fightPhysics = false
win.__stream = out.stream
win.__duration = tl.duration
// the full-game cut of the dead time, as the match screen plays it (director-meter.mjs, director-reel.mjs)
win.__fullPlan = planFor(out.stream, 'full')
win.__goals = out.stream
  .filter((e) => e.type === 'goal')
  .map((e) => {
    const g = e as unknown as { period: number; t: number }
    return (g.period - 1) * 1200 + g.t
  })
// Perf probe: await __perf(3000) → frame-time stats over a window.
win.__perf = (ms = 3000) =>
  new Promise((res) => {
    const times: number[] = []
    let prev = performance.now()
    const t0 = prev
    const step = (now: number) => {
      times.push(now - prev)
      prev = now
      if (now - t0 < ms) requestAnimationFrame(step)
      else {
        times.sort((a, b) => a - b)
        const avg = times.reduce((a, b) => a + b, 0) / times.length
        res({ frames: times.length, avgMs: +avg.toFixed(2), p95Ms: +times[Math.floor(times.length * 0.95)]!.toFixed(2) })
      }
    }
    requestAnimationFrame(step)
  })
// Jiggle probe: await __camTrace(ms) → per-frame camera positions + look dirs
win.__camTrace = (ms = 2000) =>
  new Promise((res) => {
    const cam = (r as unknown as { camera: THREE.PerspectiveCamera }).camera
    const out: number[][] = []
    const t0 = performance.now()
    const v = new THREE.Vector3()
    const step = (now: number) => {
      const d = cam.getWorldDirection(v)
      out.push([now - t0, cam.position.x, cam.position.y, cam.position.z, d.x, d.y, d.z])
      if (now - t0 < ms) requestAnimationFrame(step)
      else res(out)
    }
    requestAnimationFrame(step)
  })
if (hud.textContent === 'loading…') hud.textContent = 'ready'

// ?viewer=1: fly down to one skater. Drag = orbit, wheel = zoom, right-drag / W S = height.
// Panel: slow motion, pause, pick the skater, and loop one authored clip on him (or watch live play).
if (q.get('viewer') === '1') {
  type P = { worldX: { pos: number }; worldZ: { pos: number }; angle: number; mode?: string; rig: { visible: boolean; mesh: { visible: boolean } }; labelSprite?: { visible: boolean } }
  const R = r as unknown as { homePoses: P[]; awayPoses: P[]; setDebugCamera: (p: object | null) => void; debugClip: (t: 'home' | 'away', i: number, n: string, at: number, f: boolean) => boolean }
  const cam = { az: Number(q.get('vaz') ?? 0.6), h: 4.5, dist: Number(q.get('vdist') ?? 14), look: 3 }
  const st = { team: 'home' as 'home' | 'away', idx: 0, clip: '', len: 1.0, at: 0, speed: Number(q.get('vspeed') ?? 0.25), paused: false, solo: false, whole: true }
  const maskWas: Record<string, string> = {}
  hud.style.display = 'none'
  const ui = document.createElement('div')
  ui.style.cssText = 'position:absolute;left:8px;top:8px;z-index:5;background:rgba(0,0,0,.72);padding:8px 10px;font:13px sans-serif;color:#eee;line-height:1.9;border-radius:6px'
  // every skater clip in the catalogue (the hand-picked list missed some, e.g. shot_onetimer_knee), plus the capture clips
  const clips = [...Object.keys(CLIPS).filter((k) => !(CLIPS as Record<string, { goalie?: boolean }>)[k]!.goalie && !k.startsWith('g_') && !k.startsWith('bench_') && !k.startsWith('official_')), 'mocap_exmr_shot'].sort()
  ui.innerHTML = `<b>Animation viewer</b><br>
    Speed <input id="vs" type="range" min="0.05" max="1" step="0.05" value="0.25" style="vertical-align:middle;width:140px"> <span id="vsl">0.25x</span>
    <button id="vp">Pause</button> <button id="vb">&lt; frame</button> <button id="vf">frame &gt;</button><br>
    Skater <button id="vprev">&lt;</button> <span id="vwho">home 1</span> <button id="vnext">&gt;</button>
    <label><input id="vsolo" type="checkbox"> alone</label> <label><input id="vwhole" type="checkbox" checked> whole body</label><br>
    Rewind <button id="vr10">&lt;&lt; 10s</button> <button id="vr3">&lt; 3s</button> <button id="vf3">3s &gt;</button> <button id="vf10">10s &gt;&gt;</button><br>
    <input id="vtl" type="range" min="0" max="1" step="0.0005" value="0" style="width:300px;vertical-align:middle"> <span id="vtt"></span><br>
    Goals <button id="vgp">&lt; prev</button> <span id="vgn">-</span> <button id="vgx">next &gt;</button> <label><input id="vbc" type="checkbox"> broadcast camera</label> <label><input id="vpc" type="checkbox"> follow the puck carrier</label><br>
    Clip <select id="vc"><option value="">(live play)</option>${clips.map((c) => `<option>${c}</option>`).join('')}</select>
    length <input id="vl" type="number" value="1.0" step="0.1" min="0.2" style="width:52px"> s<br>
    <span style="color:#aaa">drag: orbit &nbsp; wheel: zoom &nbsp; right-drag: height</span>`
  host.appendChild(ui)
  if (q.get('vclip')) { st.clip = q.get('vclip')!; (ui.querySelector('#vc') as HTMLSelectElement).value = st.clip; st.len = Number(q.get('vlen') ?? 1.6); (ui.querySelector('#vl') as HTMLInputElement).value = String(st.len) }
  const $ = <T extends HTMLElement>(id: string): T => ui.querySelector('#' + id) as T
  const list = (): P[] => (st.team === 'home' ? R.homePoses : R.awayPoses).filter((p) => p.rig.visible && p.mode !== 'idle')
  const live = (): void => { r.setSpeed(st.speed); if (st.paused) r.pause(); else r.play() }
  $<HTMLInputElement>('vs').oninput = (e) => { st.speed = Number((e.target as HTMLInputElement).value); $('vsl').textContent = st.speed.toFixed(2) + 'x'; live() }
  $('vp').onclick = () => { st.paused = !st.paused; $('vp').textContent = st.paused ? 'Play' : 'Pause'; live() }
  $('vb').onclick = () => { st.paused = true; $('vp').textContent = 'Play'; st.at = Math.max(0, st.at - 1 / 30); live() }
  $('vf').onclick = () => { st.paused = true; $('vp').textContent = 'Play'; st.at += 1 / 30; live() }
  const who = (d: number): void => {
    st.idx += d
    const n = list().length || 5
    if (st.idx >= n) { st.idx = 0; st.team = st.team === 'home' ? 'away' : 'home' }
    if (st.idx < 0) { st.team = st.team === 'home' ? 'away' : 'home'; st.idx = (list().length || 5) - 1 }
    $('vwho').textContent = `${st.team} ${st.idx + 1}`
  }
  $('vprev').onclick = () => who(-1)
  $('vnext').onclick = () => who(1)
  // rewind / skip on the game's own timeline (live play; a looping clip has its own frame buttons)
  const nowT = (): number => (r as unknown as { clockPos: number }).clockPos
  const jump = (d: number): void => { st.clip = ''; ($('vc') as HTMLSelectElement).value = ''; r.seekFraction(Math.max(0, Math.min(tl.duration - 0.1, nowT() + d)) / tl.duration); live() }
  $('vr10').onclick = () => jump(-10)
  $('vr3').onclick = () => jump(-3)
  $('vf3').onclick = () => jump(3)
  $('vf10').onclick = () => jump(10)
  let scrubbing = false
  const tlIn = $<HTMLInputElement>('vtl')
  tlIn.onpointerdown = () => { scrubbing = true }
  tlIn.onpointerup = () => { scrubbing = false }
  tlIn.oninput = () => { st.clip = ''; ($('vc') as HTMLSelectElement).value = ''; r.seekFraction(Number(tlIn.value)); live() }
  setInterval(() => { if (!scrubbing) tlIn.value = String(nowT() / tl.duration); $('vtt').textContent = hud.textContent ?? '' }, 250)
  let goalI = -1
  const toGoal = (dI: number): void => {
    if (!goalTimes.length) { $('vgn').textContent = 'none'; return }
    goalI = (goalI + dI + goalTimes.length) % goalTimes.length
    $('vgn').textContent = `${goalI + 1} of ${goalTimes.length}`
    st.clip = ''; ($('vc') as HTMLSelectElement).value = ''; st.paused = false; $('vp').textContent = 'Pause'
    r.seekFraction(Math.max(0, goalTimes[goalI]! - 6) / tl.duration)
    live()
  }
  $('vgp').onclick = () => toGoal(-1)
  $('vgx').onclick = () => toGoal(1)
  let broadcast = false
  let followPuck = q.get('vfollow') === '1'
  ;($('vpc') as HTMLInputElement).checked = followPuck
  $<HTMLInputElement>('vpc').onchange = (e) => { followPuck = (e.target as HTMLInputElement).checked }
  let carrier: P | null = null
  $<HTMLInputElement>('vbc').onchange = (e) => { broadcast = (e.target as HTMLInputElement).checked; if (broadcast) R.setDebugCamera(null) }
  $<HTMLInputElement>('vwhole').onchange = (e) => { st.whole = (e.target as HTMLInputElement).checked }
  $<HTMLInputElement>('vsolo').onchange = (e) => { st.solo = (e.target as HTMLInputElement).checked }
  $<HTMLSelectElement>('vc').onchange = (e) => { st.clip = (e.target as HTMLSelectElement).value; st.at = 0 }
  $<HTMLInputElement>('vl').oninput = (e) => { st.len = Math.max(0.2, Number((e.target as HTMLInputElement).value) || 1) }
  let drag: { x: number; y: number; b: number } | null = null
  host.addEventListener('contextmenu', (e) => e.preventDefault())
  host.addEventListener('pointerdown', (e) => { if (!ui.contains(e.target as Node)) drag = { x: e.clientX, y: e.clientY, b: e.button } })
  window.addEventListener('pointerup', () => { drag = null })
  window.addEventListener('pointermove', (e) => {
    if (!drag) return
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y
    drag.x = e.clientX; drag.y = e.clientY
    if (drag.b === 2) { cam.look = Math.max(0.5, Math.min(7, cam.look + dy * 0.02)) } else { cam.az -= dx * 0.008; cam.h = Math.max(0.6, Math.min(40, cam.h + dy * 0.05)) }
  })
  host.addEventListener('wheel', (e) => { e.preventDefault(); cam.dist = Math.max(3, Math.min(120, cam.dist * (e.deltaY > 0 ? 1.1 : 0.9))) }, { passive: false })
  let last = performance.now()
  const loop = (now: number): void => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now
    const all = [...R.homePoses, ...R.awayPoses]
    let p = list()[st.idx] ?? list()[0]
    if (followPuck && !st.clip) {
      // the skater nearest the puck; he keeps the camera until another is clearly closer (no flicker in a scrum)
      const pk = (r as unknown as { puck: { x: number; z: number } }).puck
      const d = (o: P): number => Math.hypot(o.worldX.pos - pk.x, o.worldZ.pos - pk.z)
      const near = all.filter((o) => o.rig.visible && o.mode !== 'idle').sort((a, b) => d(a) - d(b))[0]
      if (near && (!carrier || !carrier.rig.visible || d(near) < d(carrier) - 2.5)) carrier = near
      if (carrier) p = carrier
    }
    if (p) {
      for (const o of all) { if (o !== p && !o.rig.mesh.visible && !st.solo) o.rig.mesh.visible = true; if (st.solo) o.rig.mesh.visible = o === p }
      // ?reel=1: every clip the rig has, one after another, on a fixed clock (window.__reel = the schedule)
      if (q.get('reel') === '1') {
        const W = window as unknown as { __reel?: Array<{ name: string; start: number; end: number; span: number }>; __reelT0?: number }
        const L = (p as unknown as { layer: { has: (n: string) => boolean; span: (n: string) => number | null } }).layer
        if (!W.__reel) {
          let t = 0
          W.__reel = clips.filter((c) => L.has(c)).map((name) => { const span = L.span(name) ?? 1; const o = { name, start: t, end: t + span / st.speed + 0.5, span }; t = o.end; return o })
          st.solo = true
        }
        if (W.__reelT0 !== undefined) {
          const e = (now - W.__reelT0) / 1000
          const c = W.__reel.find((x) => e >= x.start && e < x.end) ?? W.__reel[W.__reel.length - 1]!
          st.clip = c.name; st.len = c.span + 1; st.paused = true
          st.at = Math.max(0, Math.min(c.span - 0.001, (e - c.start) * st.speed))
        }
      }
      if (st.clip) {
        if (!st.paused) st.at = (st.at + dt * st.speed) % st.len
        // The game holds still under the clip. 'whole body' plays the clip's own legs and hips too
        // (most stick clips drive only the upper body in play, over the skating legs).
        r.pause()
        const meta = (CLIPS as Record<string, { mask: string } | undefined>)[st.clip]
        if (meta) { if (!(st.clip in maskWas)) maskWas[st.clip] = meta.mask; meta.mask = st.whole ? 'full' : maskWas[st.clip]! }
        R.debugClip(st.team, (st.team === 'home' ? R.homePoses : R.awayPoses).indexOf(p), st.clip, st.at % st.len, true)
      }
      const a = p.angle + cam.az
      if (!broadcast) R.setDebugCamera({ px: p.worldX.pos + Math.sin(a) * cam.dist, py: cam.h, pz: p.worldZ.pos + Math.cos(a) * cam.dist, lx: p.worldX.pos, ly: cam.look, lz: p.worldZ.pos, fov: 32 })
    }
    requestAnimationFrame(loop)
  }
  live()
  requestAnimationFrame(loop)
}
