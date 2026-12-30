/**
 * The arena: ice, boards/glass, nets, benches, seating bowl + crowd, ribbon
 * boards, center-hung video board, overhead light rig, and the image-based
 * lighting environment. All procedural (no model files).
 *
 * Draw-call budget (static): ~31. The crowd is 3 instanced draws.
 */

import { SKIN_TONES } from '../domain/skinTone'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { buildIceCanvas, buildIceRoughnessCanvas, RINK_CORNER_R, RINK_HALF_L, RINK_HALF_W } from './iceCanvas'
import { ICE_SURFACE_MAP, ICE_SURFACE_PARS, ICE_SURFACE_REFLECT, IceSurface, periodProgress, type IceSurfaceSpec } from './iceLook'
import { SOFT_SHADOW_PARS } from './softShadow'
import { nearestBoards, outlineLength, rinkOutline, postsAtLens, stationsAlong, type ProfilePoint } from './rinkShape'
import type { ClassicEra } from '../domain/classicEra'
import { paintedFascia, plainBoards, STREET } from './classic/oldArena'
import { BANNER_W, bannerCloth, bannerSheet, hangCloth, paintRafterBanner, whenBannerFont, type BannerCloth } from './rafterBanner'
import { buildBenchBannerCanvas, buildBlobCanvas, buildBoxWallCanvas, buildDasherCanvas, buildNetCanvas, buildRibbonCanvas, DASHER_PERIOD_FT, type LogoImage, type RafterBanner } from './textures'
import { panelColour, Scoreboard, type BoardClubs, type BoardGuest, type BoardScorer } from './scoreboard'
import { IceWear, type SheetSource } from './iceWear'
import { mulberry32 } from './rng'
import { kitFor } from './palette'
import type { ArenaArt } from './arenaArt'
import { FIXED_STAND } from './camera/broadcast'
import { HouseLights, type HouseState } from './houseLights'
import { StandLight, type StandLook } from './standLight'
import { NearSide } from './nearSide'
import { buildGoalRibbonCanvas, goalShow } from './goalShow'
import { emptySeats, GLASS_ROWS, ImpostorCrowd, SEAT_FT, NEAR_ROWS, NEAR_SIDE_ROWS, NEAR_SINK_FT, nearSeatClear, variantOf, type CrowdColours, type CrowdReact, type FanSeat } from './crowdImpostor'
import { bakePeopleCards, PeopleTables } from './people'
import { CrowdBodies } from './crowdBodies'
import { buildAisles, buildParapet, buildRinkside, buildRoofDeck, buildTopDeck, ClubDrapes, FrontWall, inAisle, buildConcourse, buildRoof, inPortal, keepClear, OUTLINE, rinksideStaff, stairWalkers, sweptMesh } from './arenaFit'
import { BOARD_DETAIL, BOARD_SHINE, buildGlassMarksCanvas, GLASS_FRAGMENT, GLASS_PARS } from './rinkWall'

/** The net's shudder when the puck rings the iron (Arena.ringNet): peak rad, ring rate, decay. */
export const NET_RING = { rad: 0.035, hz: 9, decayS: 0.16 } as const

export const BOARD_H = 3.5
export const GLASS_H = 6
export const NET_X = 89
/** Width (ft) of the glass pane that flexes when a man is driven into the boards. */
const FLEX_W = 10


function srgb(tex: THREE.Texture): THREE.Texture {
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export interface ArenaState {
  homeScore: number
  awayScore: number
  period: number
  clock: string
  /** 0..1 crowd excitement (goal surge). */
  excite: number
  /** Seconds remaining of the GOAL flash on the video board (0 = none). */
  goalFlash: number
  /** Whose goal it was: the board only celebrates the home club's. */
  goalSide?: 'home' | 'away'
  /** Seconds since the last goal, and who scored it (the board shows him). */
  sinceGoal?: number
  scorer?: BoardScorer
}

/** How strong the goal show's beams are on the stands, against their everyday light. */
const SHOW_LIGHT = 2.2

/** Objects on this layer are drawn into the ice's planar reflection. */
export const REFLECT_LAYER = 1

function reflective<T extends THREE.Object3D>(o: T): T {
  o.traverse((c) => {
    if (!c.userData.noReflect && !(c instanceof THREE.Mesh && c.material instanceof THREE.MeshStandardMaterial && c.material.alphaTest > 0)) {
      c.layers.enable(REFLECT_LAYER)
    }
  })
  return o
}

/** The two team benches sit on the far boards (z > 0), 30 ft each, centred on x = -26 and +26: no glass in front of them (men hop the boards there). */
const BENCH_OPEN = { x0: 11, x1: 41 } as const
function atBench(x: number, z: number): boolean {
  return z > 30 && Math.abs(x) > BENCH_OPEN.x0 && Math.abs(x) < BENCH_OPEN.x1
}
/**
 * The boards' straights are one long panel each, so the opening is cut in the material: nothing
 * of it is drawn in front of a bench.
 */
// The sliding gate cuts through both the dasher and the pane above it.
const gateShader = `
uniform vec2 boxDoors;
void gate(vec3 p) {
  float gap = p.x < 0.0 ? boxDoors.x : boxDoors.y;
  if (p.z < -40.0 && abs(abs(p.x) - 9.0) < gap * 1.85) discard;
}`
/** The ice's lines carried up the boards (white boards above the kick plate, between the cap and the ice). */
const BOARD_LINES = `{
  float ax = abs(vCutWorld.x);
  float aa = fwidth(vCutWorld.x) + 1e-4;
  float side = step(30.0, abs(vCutWorld.z)) * step(0.78, vCutWorld.y);
  float blue = side * (1.0 - smoothstep(0.5 - aa * 0.5, 0.5 + aa * 0.5, abs(ax - 25.0)));
  float red = side * (1.0 - smoothstep(0.5 - aa * 0.5, 0.5 + aa * 0.5, ax));
  float goal = side * (1.0 - smoothstep(0.1, 0.1 + aa, abs(ax - 89.0)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.075, 0.36), blue);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.025, 0.045), max(red, goal));
}`
function openAtBenches<T extends THREE.Material>(mat: T, doors: { value: THREE.Vector2 }, haze: { value: number } = { value: 1 }): T {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.boxDoors = doors
    sh.uniforms.uHaze = haze
    const NL = String.fromCharCode(10)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>' + NL + 'varying vec3 vBenchW;')
      .replace('#include <project_vertex>', '#include <project_vertex>' + NL + 'vBenchW = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>' + NL + 'varying vec3 vBenchW;' + NL + 'uniform float uHaze;' + gateShader)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>' + NL + `gate(vBenchW); if (vBenchW.z > 30.0 && abs(vBenchW.x) > ${BENCH_OPEN.x0.toFixed(1)} && abs(vBenchW.x) < ${BENCH_OPEN.x1.toFixed(1)}) discard;`)
    if (mat.transparent) {
      // More of the bowl reflects at grazing angles. Keep play legible
      // through the near glass and leave the opaque top rail alone.
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
        float grazing = 1.0 - abs(dot(normalize(vViewPosition), normal));
        diffuseColor.a += 0.16 * grazing * grazing * uHaze;
        // A cool band of reflected ice on the glass, following the viewing angle.
        vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
        float strip = 1.0 - smoothstep(0.0, 0.065, abs(ray.y + 0.48));
        outgoingLight += (vec3(0.15, 0.24, 0.32) * grazing + vec3(0.32, 0.48, 0.65) * strip) * uHaze;
        // the hole in the glass a TV camera shoots through: a pane right at the lens would lay its haze over the whole picture
        diffuseColor.a *= smoothstep(5.0, 14.0, distance(vBenchW, cameraPosition));
        #include <opaque_fragment>`)
    }
  }
  mat.customProgramCacheKey = () => mat.transparent ? 'bench-glass' : 'open-at-benches'
  return mat
}

/** Outdoor snow: flakes in the air, and the height they fall from (feet). */
const SNOWFLAKES = 5000
const SNOW_TOP = 60

/** How bright the lamps' own faces are. */
const HOUSING_LIGHT = 3.2

/** The wall behind a penalty box: over the head of a man sitting in front of it, under the first row behind. */
const BOX_WALL_FT = 5.2

/**
 * How much is left of the near boards where they open for the wide camera (setNearCut): [upright faces, top of the rail]. The
 * face the men lean on stays as a thin veil and the rail as a line, so it still reads as a wall; its back, the rail's outer
 * side and the tops of the walls behind the boxes go.
 */
const NEAR_KEPT = { face: [0.12, 0.12], rail: [0, 0.5], skin: [0, 0], wall: 0.12 } as const
/** 0..1: how far the near side is open here. Only for a camera behind these boards: from the ice they are solid, whatever the last one was. */
const NEAR_WINDOW = `uniform vec3 uNearCut;
float nearOpen(vec3 p) {
  if (uNearCut.z <= 0.0 || p.z > -14.0 || cameraPosition.z > -${RINK_HALF_W.toFixed(1)}) return 0.0;
  return uNearCut.z * (1.0 - smoothstep(uNearCut.y * 0.45, uNearCut.y * 1.9, abs(p.x - uNearCut.x)));
}`

export class Arena {
  readonly group = new THREE.Group()
  /** Rig + video board: hidden for the top-down camera, which sits above them. */
  readonly ceiling = new THREE.Group()
  readonly reflectUniforms = {
    tReflect: { value: null as THREE.Texture | null },
    uReflectMatrix: { value: new THREE.Matrix4() },
    /** Light panels and pools painted on the ice by its shader (1 = as built, 0 = the real lights only). */
    uPanels: { value: 1 },
    /** The rig's lamps mirrored in the sheet (0 = none): soft bright pools that travel with the camera. */
    uLamps: { value: 0 },
    uReflectStrength: { value: 0 }, // ice reflections off (owner 2026-12-14: "just remove reflections")
  }
  /** The men's soft shadows on the ice (softShadow.ts); x = 0: three's own. */
  readonly softShadow = { value: new THREE.Vector4(0, 0, 0, 1) }
  /** Skate cuts, snow and the boards' reflection (iceLook.ts). */
  private readonly surface: IceSurface
  setIceSurface(spec: IceSurfaceSpec): void {
    this.surface.setSpec(spec)
  }
  setBoardReflection(share: number): void {
    this.surface.setBoardShare(share)
  }
  /** Goal-light housings behind each net: [-X end, +X end]. */
  readonly goalLamps: THREE.MeshStandardMaterial[] = []
  /** The two nets' frames ([-X end, +X end]) and their ring after the puck rings the iron (ringNet). */
  private readonly netFrames: THREE.Group[] = []
  private readonly netRings: Array<{ t: number; amp: number; bar: boolean }> = [{ t: 9, amp: 0, bar: false }, { t: 9, amp: 0, bar: false }]
  private readonly crowdUniforms = { uTime: { value: 0 }, uExcite: { value: 0 } }
  /** W3 S7: the near dasher softened around board play (x: centre, y: half-width ft, z: strength 0..1). */
  private readonly boxDoors = { value: new THREE.Vector2() }
  setBoxDoor(side: 'home' | 'away', open: number): void {
    this.boxDoors.value[side === 'home' ? 'x' : 'y'] = open
  }
  private readonly hazeUniform = { value: 1 }
  private paneUniform: { value: THREE.Vector4 } | null = null
  private readonly ribbonTint = { value: new THREE.Color() }
  private railMat: THREE.MeshStandardMaterial | null = null
  /** Puck streaks and smears, for the glass and the boards. */
  private readonly marks = { value: null as THREE.Texture | null }
  private railColor(): THREE.Color {
    const c = new THREE.Color(this.homeColor), h = { h: 0, s: 0, l: 0 }
    c.getHSL(h)
    return c.setHSL(h.h, Math.min(h.s, 0.75), Math.min(0.2, Math.max(0.03, h.l * 0.55)))
  }
  private readonly glowUniform = { value: 0 }
  private glow = 0
  /** How far the lamps over the ice are up, and their housings in the roof. */
  private readonly rigUp = { value: 1 }
  private housings: THREE.MeshStandardMaterial | null = null
  /** The boards' own brightness under the lights (0 = as built) and how much the glass hazes what is behind it (1 = as built). */
  setBoardLook(glow: number, haze: number): void {
    this.glow = glow
    this.glowUniform.value = glow * this.rigUp.value
    this.hazeUniform.value = haze
    if (this.paneUniform) this.paneUniform.value.w = Math.min(1, 0.4 + haze * 2)
  }
  private readonly nearCutUniform = { value: new THREE.Vector3(0, 26, 0) }
  private ribbonTex: THREE.CanvasTexture | null = null
  private ribbonMat: THREE.MeshBasicMaterial | null = null
  private goalRibbon: THREE.CanvasTexture | null = null
  /** How far the man the camera is on stands (ft; far = nobody close): the marks on the glass behind him fade. */
  readonly glassFocus = { value: 1e4 }
  private readonly goalLamp = { value: new THREE.Vector4(0, 0, 0, 0) }
  private readonly clubLight = new THREE.Color()
  private iceMap: THREE.Texture | null = null
  private iceLogo: (CanvasImageSource & { width: number; height: number }) | null = null
  /** Art style (artStyle.ts): a freshly flooded sheet, no skate scuffs. Off = the default look. */
  private cleanIce = false

  /** Repaint the ice with the home club's logo at centre ice (null = the league roundel). */
  setCenterLogo(img: (CanvasImageSource & { width: number; height: number }) | null): void {
    if (!this.iceMap) return
    this.iceLogo = img
    this.iceMap.image = buildIceCanvas({ centerLogo: img, clean: this.cleanIce, plain: this.old !== null })
    this.iceMap.needsUpdate = true
  }

  /** Art-style look test: repaint the sheet clean (no scuffs). */
  /** This period's skate marks (iceWear.ts): `pxPerFt` 0 = none. */
  setIceWear(pxPerFt: number): void {
    if (this.wear && pxPerFt > 0) return this.wear.resize(pxPerFt)
    this.wear?.dispose()
    this.wear = pxPerFt > 0 ? new IceWear(pxPerFt, 4) : null
    this.surface.uniforms.tSheet.value = this.wear?.target.texture ?? null
    this.surface.uniforms.uSheet.value = this.wear ? 1 : 0
  }
  updateIceWear(src: SheetSource, t: number): void {
    this.wear?.update(this.renderer, src, t)
    const p = periodProgress(src.clockAt(t).text)
    if (p !== null) this.surface.setPeriodProgress(p)
  }
  resetIceWear(): void { this.wear?.reset() }
  get hasIceWear(): boolean { return this.wear !== null }
  private wear: IceWear | null = null
  setCleanIce(on: boolean): void {
    if (this.cleanIce === on) return
    this.cleanIce = on
    this.setCenterLogo(this.iceLogo)
  }

  private homeLogo: LogoImage | null = null
  private awayLogo: LogoImage | null = null
  private dasherTex: THREE.CanvasTexture | null = null
  private readonly benchBanners: Array<{ tex: THREE.CanvasTexture; home: boolean; box?: boolean }> = []
  /** Home-colour accents: video-board rings, the bowl trim bands. */
  private readonly accentMats: THREE.MeshStandardMaterial[] = []

  /**
   * Club branding around the building (mod logo-pack images; null = none):
   * the home logo at centre ice, on every third dasher panel (the fictional
   * sponsors stay in between), on the ribbon board and on the banners behind
   * the benches; both logos on the video board's matchup.
   */
  setLogos(logos: { home?: LogoImage | null; away?: LogoImage | null }): void {
    if (logos.home !== undefined) {
      this.homeLogo = logos.home
      this.setCenterLogo(logos.home)
      if (this.dasherTex) {
        this.dasherTex.image = this.boardsCanvas(logos.home)
        this.dasherTex.needsUpdate = true
      }
    }
    if (logos.away !== undefined) this.awayLogo = logos.away
    this.repaintClubArt()
  }

  /** What the fans' clothes are chosen from: the clubs' colours, or the coats and shirts of the years before everybody wore a sweater. */
  private crowdWear(): CrowdColours { return this.old && this.old !== 'videotape' ? { ...this.crowdColours, ...STREET } : this.crowdColours }
  private boardsCanvas(logo?: LogoImage | null): HTMLCanvasElement { return this.old && this.old !== 'videotape' ? plainBoards(this.old) : buildDasherCanvas(logo) }
  private ribbonCanvas(): HTMLCanvasElement { return this.old ? paintedFascia(this.homeColor) : buildRibbonCanvas(this.homeColor, this.homeLogo) }

  /** Ribbon, bench banners, accents and the video board — after a logo or colour change. */
  private repaintClubArt(): void {
    if (this.ribbonTex) {
      this.ribbonTex.image = this.ribbonCanvas()
      this.ribbonTex.needsUpdate = true
    }
    for (const b of this.benchBanners) {
      const logo = b.home ? this.homeLogo : this.awayLogo ?? null
      b.tex.image = b.box ? buildBoxWallCanvas(this.boxColour(b.home), logo) : buildBenchBannerCanvas(new THREE.Color(this.boxColour(b.home)).getHex(), logo)
      b.tex.needsUpdate = true
    }
    const lit = panelColour(this.homeColor, this.crowdColours.homeAccent)
    if (this.goalRibbon) {
      this.goalRibbon.image = buildGoalRibbonCanvas(lit, this.names.home ?? '')
      this.goalRibbon.needsUpdate = true
    }
    // (as light: its hue at one strength, whatever club it is)
    this.clubLight.set(lit)
    this.clubLight.multiplyScalar(1 / Math.max(this.clubLight.r, this.clubLight.g, this.clubLight.b, 0.05))
    for (const m of this.accentMats) m.emissive.setHex(this.homeColor)
    this.railMat?.color.copy(this.railColor())
    this.ribbonTint.value.setHex(this.homeColor).multiplyScalar(this.houseNow.signs)
    const pads = this.group.getObjectByName('bench-pads')
    if (pads instanceof THREE.Mesh) (pads.material as THREE.MeshBasicMaterial).color.set(lit).lerp(new THREE.Color(0xa4a9b0), 0.8)
    this.board?.setClubs(this.clubs())
    this.nearSide?.paint(this.clubs())
    this.near?.setCrests(this.homeLogo, this.awayLogo)
    this.drapes?.paint(lit, `#${new THREE.Color(this.crowdColours.homeAccent ?? kitFor(this.homeColor, 'home').trim).getHexString()}`, this.homeLogo, this.names.home)
    this.frontWall?.paint(lit, this.names.home ?? 'DYNASTY')
    if (this.rafterBanners.length) this.paintRafters()
  }
  private drapes: ClubDrapes | null = null
  private frontWall: FrontWall | null = null
  private homeColor: number
  private crowdColours: CrowdColours
  private awayColor: number
  private benchFans: THREE.InstancedMesh | null = null
  readonly blobTex: THREE.CanvasTexture
  private readonly envRT: THREE.WebGLRenderTarget

  /** The impostor crowd + seats (arena art present), else null: the procedural crowd. */
  private impostors: ImpostorCrowd | null = null
  private seats: { mesh: THREE.InstancedMesh; light: Float32Array } | null = null
  private readonly rafters = new THREE.Group()
  private roof: THREE.Mesh | null = null
  private sky: 'clear' | 'cloud' | 'snow' | null = null
  private snow: THREE.Points | null = null
  private rafterBanners: RafterBanner[] = []

  /**
   * @param art the arena art (npm run build:arena; arenaArt.ts) — the impostor crowd, seats,
   *   CC0 bowl textures, rafter banners. null = today's procedural arena, unchanged.
   */
  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    colors: CrowdColours,
    private readonly art: ArenaArt | null = null,
    environment?: THREE.WebGLRenderTarget,
    /** A classic look (classic/oldArena.ts): the building of its years. null = today's. */
    private readonly old: ClassicEra | null = null,
    /** true: the seats are built and the people wait for `raiseCrowd` (an empty house needs none: the office's window) */
    private readonly crowdLater = false
  ) {
    this.homeColor = colors.home
    this.awayColor = colors.away
    this.crowdColours = colors
    this.blobTex = srgb(new THREE.CanvasTexture(buildBlobCanvas())) as THREE.CanvasTexture
    this.envRT = environment ?? Arena.buildEnvironment(renderer)
    this.surface = new IceSurface(this.renderer.capabilities.getMaxAnisotropy())
    const marks = new THREE.CanvasTexture(buildGlassMarksCanvas())
    marks.wrapS = marks.wrapT = THREE.RepeatWrapping
    marks.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    this.marks.value = marks
    this.buildIce()
    this.buildBoards()
    this.buildNets()
    this.buildBenches()
    this.buildPenaltyBoxes()
    this.group.add(buildRinkside(this.stands, (m, key) => this.openNearWall(m, 0, key)))
    this.buildBowl()
    this.buildRig()
    this.buildJumbotron()
    this.repaintClubArt()
    this.group.add(this.ceiling)
    this.group.add(this.rafters)
  }

  /** Is the arena art (impostor crowd, seats, banners) in use? */
  get hasArt(): boolean {
    return this.art !== null
  }

  setCeilingVisible(v: boolean): void {
    this.ceiling.visible = v && this.sky === null
  }

  /**
   * An outdoor game (engine/league/outdoorGames.ts): no roof rig, video board or banners, the sky above the stands, and
   * snow when it snows. The ice and the lights on it stay as they are, so the play reads the same.
   */
  setOutdoor(sky: 'clear' | 'cloud' | 'snow'): void {
    this.sky = sky
    this.ceiling.visible = false
    this.rafters.visible = false
    const night = { clear: 0x0d2147, cloud: 0x232b38, snow: 0x2c3644 }[sky]
    if (this.roof) (this.roof.material as THREE.MeshBasicMaterial).color.setHex(night)
    if (sky !== 'snow' || this.snow) return
    const at = new Float32Array(SNOWFLAKES * 3)
    let r = 7
    const next = (): number => (r = (r * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < SNOWFLAKES; i++) at.set([next() * 260 - 130, next() * SNOW_TOP, next() * 170 - 85], i * 3)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(at, 3))
    // a soft round flake, not a square pixel
    const c = document.createElement('canvas')
    c.width = c.height = 32
    const g = c.getContext('2d')!
    const dot = g.createRadialGradient(16, 16, 0, 16, 16, 16)
    dot.addColorStop(0, 'rgba(255,255,255,1)')
    dot.addColorStop(0.45, 'rgba(255,255,255,0.8)')
    dot.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = dot
    g.fillRect(0, 0, 32, 32)
    this.snow = new THREE.Points(geo, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), color: 0xffffff, size: 0.6, transparent: true, opacity: 0.85, depthWrite: false }))
    this.snow.frustumCulled = false
    this.group.add(this.snow)
    this.snow.updateMatrixWorld(true)
  }

  /** The snow falls, drifting a little. `dt` 0 = the game is paused, and so is the weather. */
  updateSnow(dt: number): void {
    if (!this.snow || dt <= 0) return
    const pos = this.snow.geometry.getAttribute('position') as THREE.BufferAttribute
    const a = pos.array as Float32Array
    for (let i = 0; i < a.length; i += 3) {
      const own = (i % 21) / 21
      a[i] = a[i]! + (1.5 + own) * dt
      a[i + 1] = a[i + 1]! - (5 + own * 3) * dt
      if (a[i + 1]! < 0) a[i + 1] = SNOW_TOP
      if (a[i]! > 130) a[i] = -130
    }
    pos.needsUpdate = true
  }

  /** How much the sheet shines (1 = as built). */
  setIceGloss(k: number): void {
    const ice = this.group.getObjectByName('ice') as THREE.Mesh | undefined
    const m = ice?.material
    if (!(m instanceof THREE.MeshPhysicalMaterial)) return
    m.clearcoat = k
    m.specularIntensity = 0.6 * k
  }

  /** The glass posts and the glass's top edge: colour and thickness (1 = as built). */
  setPosts(color: number, thick: number): void {
    if (!this.posts) return
    const m = this.posts.mesh.material as THREE.MeshStandardMaterial
    m.color.setHex(color)
    this.posts.mesh.geometry.scale(thick, 1, thick)
    this.glassEdge?.color.setHex(color).lerp(new THREE.Color(0xcfd8e0), 0.35)
  }
  private glassEdge: THREE.MeshStandardMaterial | null = null

  /** Crowd brightness and tint (artStyle.ts `crowd`). */
  setCrowdLight(bright: number, tint: number, rinkside = 0, overhead = 0, building?: StandLook): void {
    this.crowdLook = [bright, tint, rinkside, overhead]
    if (building) this.standLook = building
    this.setHouse(this.houseNow)
  }
  /** The light on everything in the stands but the people (standLight.ts). */
  private readonly stands = new StandLight()
  private standLook: StandLook | undefined
  private crowdLook: [bright: number, tint: number, rinkside: number, overhead: number] | null = null
  private houseNow: HouseState = { stands: 1, signs: 1, rig: 1 }
  /** How far the house lights are up (1 = as in play, 0 = dark). The goal show and its beams stay as bright as they are. */
  setHouse(h: HouseState): void {
    this.rigUp.value = h.rig
    this.ribbonTint.value.setHex(this.homeColor).multiplyScalar(h.signs)
    this.glowUniform.value = this.glow * h.rig
    if (this.housings) this.housings.emissiveIntensity = HOUSING_LIGHT * h.rig
    this.houseNow = { ...h }
    this.stands.set(this.standLook, h.stands)
    if (!this.impostors || !this.crowdLook) return
    this.impostors.setLight(...this.crowdLook)
    const u = this.impostors.uniforms.uHouse.value, k = h.stands
    u.set(u.x * k, u.y * k, u.z * k, u.w)
  }

  get environment(): THREE.Texture {
    return this.envRT.texture
  }

  // ── image-based lighting: an abstract arena (dark bowl, bright rig) ──────
  static buildEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
    const env = new THREE.Scene()
    env.background = new THREE.Color(0x06080c)
    const bowl = new THREE.Mesh(
      new THREE.CylinderGeometry(260, 200, 140, 32, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.055, 0.07), side: THREE.BackSide })
    )
    bowl.position.y = 40
    env.add(bowl)
    // warm crowd band
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(190, 150, 30, 32, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.18, 0.15), side: THREE.BackSide })
    )
    band.position.y = 22
    env.add(band)
    // overhead light rig: bright HDR panels
    const panelMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 13.5, 13) })
    const panel = new THREE.PlaneGeometry(10, 3)
    for (let ix = -4; ix <= 4; ix++) {
      for (const iz of [-1.5, -0.5, 0.5, 1.5]) {
        const m = new THREE.Mesh(panel, panelMat)
        m.rotation.x = Math.PI / 2
        m.position.set(ix * 22, 85, iz * 26)
        env.add(m)
      }
    }
    // video board glow
    const jb = new THREE.Mesh(new THREE.BoxGeometry(26, 14, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.9, 1.1) }))
    jb.position.y = 58
    env.add(jb)
    const pmrem = new THREE.PMREMGenerator(renderer)
    const rt = pmrem.fromScene(env, 0.035, 0.5, 600)
    pmrem.dispose()
    env.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose()
        ;(o.material as THREE.Material).dispose()
      }
    })
    return rt
  }

  // ── ice ──────────────────────────────────────────────────────────────────
  private buildIce(): void {
    const shape = new THREE.Shape()
    const r = RINK_CORNER_R
    const L = RINK_HALF_L
    const Wd = RINK_HALF_W
    shape.moveTo(-L + r, -Wd)
    shape.lineTo(L - r, -Wd)
    shape.absarc(L - r, -Wd + r, r, -Math.PI / 2, 0, false)
    shape.lineTo(L, Wd - r)
    shape.absarc(L - r, Wd - r, r, 0, Math.PI / 2, false)
    shape.lineTo(-L + r, Wd)
    shape.absarc(-L + r, Wd - r, r, Math.PI / 2, Math.PI, false)
    shape.lineTo(-L, -Wd + r)
    shape.absarc(-L + r, -Wd + r, r, Math.PI, Math.PI * 1.5, false)
    const geo = new THREE.ShapeGeometry(shape, 24)
    geo.rotateX(-Math.PI / 2)
    // UVs from final world coords: canvas x ↔ world x, canvas y ↔ world z
    const pos = geo.getAttribute('position') as THREE.BufferAttribute
    const uv = geo.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getX(i) + L) / (2 * L), 1 - (pos.getZ(i) + Wd) / (2 * Wd))
    }
    const aniso = this.renderer.capabilities.getMaxAnisotropy()
    const map = srgb(new THREE.CanvasTexture(buildIceCanvas({ plain: this.old !== null })))
    this.iceMap = map
    map.anisotropy = aniso
    const rough = new THREE.CanvasTexture(buildIceRoughnessCanvas())
    rough.anisotropy = aniso
    const mat = new THREE.MeshPhysicalMaterial({
      map,
      roughness: 1,
      roughnessMap: rough,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.85,
      clearcoatRoughnessMap: rough,
      envMapIntensity: 0.85,
      specularIntensity: 0.6,
    })
    // Planar reflection: the renderer draws REFLECT_LAYER (players, puck,
    // boards, nets) from a mirrored camera into a half-res target; here it is
    // blurred a touch, faded by Fresnel and killed where the ice is scuffed.
    const u = this.reflectUniforms
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.tReflect = u.tReflect
      shader.uniforms.uReflectMatrix = u.uReflectMatrix
      shader.uniforms.uReflectStrength = u.uReflectStrength
      shader.uniforms.uPanels = u.uPanels
      shader.uniforms.uLamps = u.uLamps
      shader.uniforms.uRigUp = this.rigUp
      shader.uniforms.uSoftShadow = this.softShadow
      Object.assign(shader.uniforms, this.surface.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uReflectMatrix;\nvarying vec4 vReflectUv;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\n\tvReflectUv = uReflectMatrix * (modelMatrix * vec4(transformed, 1.0));')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tReflect;\nuniform float uReflectStrength;\nuniform float uPanels;\nuniform float uRigUp;\nuniform float uLamps;\nvarying vec4 vReflectUv;' + ICE_SURFACE_PARS)
        .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n' + SOFT_SHADOW_PARS)
        // polished where nobody has been, dull where it is cut up and under snow
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  if (uSheet > 0.0) roughnessFactor = mix(mix(0.2, roughnessFactor, 0.25 + 0.5 * uSurface.x), 0.62, iceTop.x);')
        .replace('#include <map_fragment>', '#include <map_fragment>\n' + ICE_SURFACE_MAP)
        .replace(
          '#include <opaque_fragment>',
          `{
  // Project the reflected view ray onto the light grid. The outer banks
  // sit above the stands so their highlights travel with a broadcast pan.
  vec3 eye = inverseTransformDirection(vViewPosition, viewMatrix);
  vec2 rig = cameraPosition.xz - eye.xz * ((cameraPosition.y + 85.0) / max(eye.y, 0.08));
  vec2 bank = abs(mod(rig + vec2(11.0, 13.0), vec2(22.0, 26.0)) - vec2(11.0, 13.0));
  vec2 ice = cameraPosition.xz - eye.xz * (cameraPosition.y / max(eye.y, 0.08));
  // Broad overlapping cones of white light on a cool ambient sheet.
  vec2 pools = cos(ice * vec2(0.116, 0.142));
  float fill = 0.5 + 0.25 * (pools.x + pools.y);
  // (owner 2026-12-14: the strong pools and hard light panels read as blocky; keep them faint and soft)
  outgoingLight *= mix(vec3(1.0), mix(vec3(0.94, 0.97, 1.0), vec3(1.03, 1.03, 1.04), fill), uPanels);
  float panel = (1.0 - smoothstep(0.0, 11.0, bank.x)) * (1.0 - smoothstep(0.0, 13.0, bank.y));
  // Thin paired tubes inside each diffuse pool, broken up by the scuff map.
  float tube = (1.0 - smoothstep(0.0, 1.6, abs(bank.y - 1.15))) * (1.0 - smoothstep(2.0, 5.5, bank.x));
  panel = uPanels * uRigUp * (0.16 * panel * panel + 0.0 * tube);
  float extent = 1.0 - smoothstep(1.0, 1.5, max(abs(rig.x) / 105.0, abs(rig.y) / 104.0));
  outgoingLight += vec3(0.54, 0.64, 0.76) * panel * smoothstep(0.38, 0.84, diffuseColor.g) * extent * (1.0 - smoothstep(0.22, 0.48, roughnessFactor));

  if (uLamps > 0.0) {
    // a row of lamps high over each side's stands (where a side camera finds them in the near ice); rough ice draws each one out toward the eye and breaks it up in the scuffs
    vec2 off = mod(rig + vec2(24.0, 0.0), vec2(48.0, 1e4)) - vec2(24.0, 0.0);
    off.y = abs(rig.y) - 150.0;
    vec2 toEye = eye.xz / max(length(eye.xz), 1e-3);
    float along = dot(off, toEye);
    float side = length(off - along * toEye);
    float lamp = exp(-(side * side) / 10.0 - (along * along) / 260.0) + 0.16 * exp(-(side * side) / 60.0 - (along * along) / 900.0);
    // (from high up, as the wide camera looks, real ice shows next to nothing of them)
    lamp *= mix(1.0, 0.2, smoothstep(0.22, 0.5, eye.y));
    outgoingLight += vec3(1.0, 0.99, 0.96) * uLamps * lamp * (1.0 - smoothstep(70.0, 130.0, abs(rig.x))) * (1.0 - smoothstep(0.3, 0.75, roughnessFactor)) * (1.0 + 0.9 * iceTop.y * uSheet);
  }

${ICE_SURFACE_REFLECT}
  if (uReflectStrength > 0.0) {
    vec2 ruv = vReflectUv.xy / vReflectUv.w;
    float ndv = clamp(eye.y, 0.0, 1.0);
    // a mirror at a glance, a smear from above: what stands in the ice is drawn out down the picture, more the steeper the
    // look and the more the ice is cut up; the marks nudge it sideways
    float smear = mix(0.0012, 0.0125, smoothstep(0.03, 0.55, ndv)) * (0.75 + 1.1 * iceTop.x);
    // (never narrower than the mirror's own pixels, or its edges come out in steps: it is drawn at a half or a quarter of the size)
    vec2 texel = 1.0 / vec2(textureSize(tReflect, 0));
    float side = max(smear * 0.22, texel.x);
    smear = max(smear, texel.y * 1.6);
    ruv.x += (iceTop.y - 0.25) * 0.0022 * uSheet;
    vec4 sum = vec4(0.0);
    float turn = fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    for (int i = -3; i <= 3; i++) {
      float at = (float(i) + turn * 0.9) / 3.0, w = 1.0 - 0.72 * at * at;
      vec4 t = texture2D(tReflect, ruv + vec2((mod(float(i) + 3.0, 2.0) - 0.5) * 2.0 * side * (0.6 + 0.8 * abs(turn) + 0.1 * float(i)), at * smear));
      // (its alpha says how much of the pixel something stands in, so an edge is as soft as the filter makes it: asking
      // whether there was any colour at all made whole square pixels of it. A lit lamp in it is not let run away)
      sum += vec4(min(t.rgb, vec3(1.2)), t.a) * w;
    }
    float have = sum.a / 3.92;
    vec3 refl = sum.rgb / max(sum.a, 1e-3);
    float gloss = 1.0 - smoothstep(0.2, 0.62, roughnessFactor);
    float fres = 0.24 + 1.5 * pow(1.0 - ndv, 4.0);
    outgoingLight = mix(outgoingLight, refl, clamp(uReflectStrength * gloss * fres, 0.0, 0.75) * clamp(have, 0.0, 1.0));
  }
}
#include <opaque_fragment>`
        )
    }
    mat.customProgramCacheKey = () => 'ice-surface'
    const ice = new THREE.Mesh(geo, mat)
    ice.receiveShadow = true
    ice.name = 'ice'
    this.group.add(ice)

    // Concrete deck / floor beyond the boards (so nothing floats)
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(700, 500),
      new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.95 })
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -0.05
    this.group.add(floor)
  }

  // ── boards, glass, stanchions ──────────────────────────────────────────
  private buildBoards(): void {
    const dasher = srgb(new THREE.CanvasTexture(this.boardsCanvas())) as THREE.CanvasTexture
    this.dasherTex = dasher
    this.surface.uniforms.tBoards.value = dasher
    this.surface.uniforms.uSurface.value.z = DASHER_PERIOD_FT
    dasher.wrapS = THREE.RepeatWrapping
    dasher.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    const faceMat = new THREE.MeshStandardMaterial({ map: dasher, roughness: 0.32, side: THREE.DoubleSide })
    // inner face (ice side): the yellow kick plate stands a little proud of the boards above it
    // (drawn after the ice, the men and the marks on the ice, so the near side can fade over them)
    const wall = sweptMesh([{ o: -0.06, y: 0 }, { o: -0.06, y: 0.7 }, { o: 0, y: 0.76 }, { o: 0, y: BOARD_H }], faceMat, 0, DASHER_PERIOD_FT)
    const wp = wall.geometry.getAttribute('position'), wuv = wall.geometry.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < wp.count; i++) wuv.setY(i, wp.getY(i) / BOARD_H)
    const face = reflective(wall)
    // (from the seats: this face, then the rail, then the back of the boards; each over what is behind it)
    face.renderOrder = 1.885
    this.group.add(face)
    // the rail along the top (club colour, rounded, a hand's width over the ice) + outer skin
    const capMat = new THREE.MeshStandardMaterial({ color: this.railColor(), roughness: 0.34, side: THREE.DoubleSide })
    this.railMat = capMat
    this.softenNearBoards(faceMat, NEAR_KEPT.face, true)
    this.softenNearBoards(capMat, NEAR_KEPT.rail)
    const T = BOARD_H + 0.12
    const cap = reflective(sweptMesh([{ o: 0, y: T - 0.24 }, { o: -0.07, y: T - 0.2 }, { o: -0.09, y: T - 0.1 }, { o: -0.05, y: T - 0.015 }, { o: 0.03, y: T }, { o: 0.75, y: T }, { o: 0.75, y: 0 }], capMat))
    cap.renderOrder = 1.89
    this.group.add(cap)

    // glass: clear panes that show themselves by their seams, their marks and what they mirror (rinkWall.ts)
    const total = outlineLength(OUTLINE), postEvery = total / Math.round(total / 8)
    const glassMat = new THREE.MeshBasicMaterial({ transparent: true, premultipliedAlpha: true, forceSinglePass: true, side: THREE.DoubleSide, depthWrite: false, fog: false })
    const pane = { value: new THREE.Vector4(postEvery / 2, 2, total, 1) }
    this.paneUniform = pane
    glassMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { boxDoors: this.boxDoors, tMarks: this.marks, uPane: pane, uRibbonTint: this.ribbonTint, uGoalLamp: this.goalLamp, uGlassFocus: this.glassFocus, uRigUp: this.rigUp })
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
varying vec3 vWallW; varying vec3 vWallN; varying float vWallS;`)
        .replace('#include <project_vertex>', `#include <project_vertex>
  vWallW = (modelMatrix * vec4(transformed, 1.0)).xyz; vWallN = normalize(mat3(modelMatrix) * vec3(uv.y > 1.5 ? 0.0 : 0.0, 0.0, 0.0) + wallOut(vWallW.xz)); vWallS = uv.x;`)
        .replace('void main() {', `// out of the rink, square to the wall
vec3 wallOut(vec2 p) { vec2 q = max(abs(p) - vec2(${(RINK_HALF_L - RINK_CORNER_R).toFixed(1)}, ${(RINK_HALF_W - RINK_CORNER_R).toFixed(1)}), 0.0); return normalize(vec3(q.x * sign(p.x), 0.0, q.y * sign(p.y)) + vec3(0.0, 1e-5, 0.0)); }
void main() {`)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
${GLASS_PARS}${gateShader}`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  gate(vWallW); if (vWallW.z > 30.0 && abs(vWallW.x) > ${BENCH_OPEN.x0.toFixed(1)} && abs(vWallW.x) < ${BENCH_OPEN.x1.toFixed(1)}) discard;`)
        .replace('#include <opaque_fragment>', `${GLASS_FRAGMENT}
  gl_FragColor = vec4(rgb, clamp(cover, 0.0, 1.0));`)
        .replace('#include <premultiplied_alpha_fragment>', '')
    }
    glassMat.customProgramCacheKey = () => 'rink-glass'
    const glass = sweptMesh([{ o: 0.35, y: BOARD_H + 0.12 }, { o: 0.35, y: BOARD_H + GLASS_H }], glassMat)
    glass.renderOrder = 2
    this.group.add(glass)
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0xcfd8e0, roughness: 0.3, metalness: 0.4, side: THREE.DoubleSide })
    this.glassEdge = edgeMat
    this.buildGlassFlex(edgeMat)
    this.group.add(sweptMesh([{ o: 0.28, y: BOARD_H + GLASS_H }, { o: 0.42, y: BOARD_H + GLASS_H }, { o: 0.42, y: BOARD_H + GLASS_H - 0.1 }], openAtBenches(edgeMat, this.boxDoors)))

    // stanchions every ~8 ft (skip the bench doors on the far side)
    const st = stationsAlong(OUTLINE, 8, 2).filter((p) => !atBench(p.x, p.z) && !(p.z < -40 && Math.abs(Math.abs(p.x) - 9) < 2))
    const post = new THREE.BoxGeometry(0.16, GLASS_H, 0.16)
    post.translate(0, BOARD_H + GLASS_H / 2, 0)
    const posts = new THREE.InstancedMesh(post, new THREE.MeshStandardMaterial({ color: 0xb4bcc4, roughness: 0.5, metalness: 0.15 }), st.length)
    const m = new THREE.Matrix4()
    st.forEach((s, i) => {
      m.makeTranslation(s.x + s.nx * 0.35, 0, s.z + s.nz * 0.35)
      posts.setMatrixAt(i, m)
    })
    this.group.add(posts)
    this.posts = { mesh: posts, at: st.map((s) => ({ x: s.x + s.nx * 0.35, z: s.z + s.nz * 0.35 })), hidden: '' }
  }

  private posts: { mesh: THREE.InstancedMesh; at: Array<{ x: number; z: number }>; hidden: string } | null = null

  /** Per frame: the glass posts right beside a low camera behind the glass are taken out of its picture (postsAtLens). */
  clearLens(cam: { x: number; y: number; z: number }): void {
    const p = this.posts
    if (!p) return
    const out = postsAtLens(p.at, cam)
    if (out.join() === p.hidden) return
    p.hidden = out.join()
    const m = new THREE.Matrix4()
    p.at.forEach((q, i) => {
      m.makeScale(1, out.includes(i) ? 0 : 1, 1).setPosition(q.x, 0, q.z)
      p.mesh.setMatrixAt(i, m)
    })
    p.mesh.instanceMatrix.needsUpdate = true
  }

  /**
   * W3 S7: board play on the near boards (the camera's side) is hidden by the
   * dasher - a pinned man's legs, the puck on the wall. While the broadcast
   * camera's boom is up, the near dasher and cap fade to see-through in a
   * window around the play, so the pin reads; the glass above (and its flex)
   * is untouched. One thin layer is left of them (`kept`: x the upright faces, y the top of the rail): three layers at 30% each
   * lay over men and puck as a grey slab. (A true blend: the old screen-door dots crawled on every pan.)
   * `lines` also paints the blue, red and goal lines up the boards, as in a real rink.
   */
  private softenNearBoards(mat: THREE.MeshStandardMaterial, kept: readonly [number, number], lines = false): void {
    mat.transparent = true
    mat.forceSinglePass = true
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.boxDoors = this.boxDoors
      shader.uniforms.uNearCut = this.nearCutUniform
      shader.uniforms.uKept = { value: new THREE.Vector2(...kept) }
      shader.uniforms.uGlow = this.glowUniform
      shader.uniforms.uRigUp = this.rigUp
      shader.uniforms.tMarks = this.marks
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
varying vec3 vCutWorld;`)
        .replace('#include <project_vertex>', `#include <project_vertex>
#ifdef USE_INSTANCING
  vCutWorld = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
  vCutWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
#endif`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vCutWorld;
${NEAR_WINDOW}
uniform vec2 uKept;
uniform float uGlow;
uniform float uRigUp;
uniform sampler2D tMarks;
${gateShader}`)
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  gate(vCutWorld);
  float fadeKeep = 1.0 - (1.0 - (vCutWorld.y > ${(BOARD_H - 0.14).toFixed(2)} ? uKept.y : uKept.x)) * nearOpen(vCutWorld);
  if (fadeKeep < 0.01) discard;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
${lines ? BOARD_LINES + BOARD_DETAIL(DASHER_PERIOD_FT) : ''}`)
        .replace('#include <opaque_fragment>', `diffuseColor.a = fadeKeep;\noutgoingLight += diffuseColor.rgb * uGlow;\n${BOARD_SHINE}\n${lines ? 'outgoingLight = mix(outgoingLight, vec3(0.3), nearOpen(vCutWorld)); // (its paint goes with it: the blue line on it lay on an official\'s legs)' : ''}\n#include <opaque_fragment>`)
    }
    mat.customProgramCacheKey = () => lines ? 'near-cut-lines' : 'near-cut'
  }

  /** The walls behind the penalty boxes and the desk between them open with the boards in front of them: legs and puck were behind them. */
  private openNearWall(mat: THREE.Material, order: number, key: string): number {
    const own = mat.onBeforeCompile
    mat.transparent = true
    mat.forceSinglePass = true
    mat.onBeforeCompile = (shader, renderer) => {
      own.call(mat, shader, renderer)
      shader.uniforms.uNearCut = this.nearCutUniform
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutWorld;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n  vCutWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;')
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vCutWorld;
${NEAR_WINDOW}`)
        .replace('#include <opaque_fragment>', `// only as far as it stands before the ice: where the line of sight comes down. Lower it is a wall, with the men's legs behind it
  float land = cameraPosition.z + (vCutWorld.z - cameraPosition.z) * cameraPosition.y / max(cameraPosition.y - vCutWorld.y, 0.1);
  diffuseColor.a = 1.0 - ${(1 - NEAR_KEPT.wall).toFixed(2)} * nearOpen(vCutWorld) * smoothstep(-43.8, -42.7, land);\n#include <opaque_fragment>`)
    }
    mat.customProgramCacheKey = () => key
    return 1.9 + 0.005 * order
  }

  /** W3 S7: soften the near dasher around world x `x` by `strength` (0 = solid). */
  setNearCut(strength: number, x: number): void {
    this.nearCutUniform.value.set(x, 26, Math.max(0, Math.min(1, strength)))
  }

  // ── glass flex (a body driven into the boards) ─────────────────────────
  // One 10 ft pane laid over the glass where the man hit the boards: it bows
  // out and rings down (the glass is near-invisible, so its bright top rail
  // carries the read). Hidden when still. Visual only; never shatters.
  private flex: { pane: THREE.Mesh; rail: THREE.Mesh; base: Float32Array; baseRail: Float32Array; t: number; amp: number } | null = null

  private buildGlassFlex( edgeMat: THREE.MeshStandardMaterial): void {
    const H = GLASS_H - 0.12
    const paneGeo = new THREE.PlaneGeometry(FLEX_W, H, 12, 4)
    paneGeo.translate(0, H / 2, 0)
    const railGeo = new THREE.BoxGeometry(FLEX_W, 0.1, 0.14, 12, 1, 1)
    railGeo.translate(0, H, 0)
    const paneMat = new THREE.MeshPhysicalMaterial({ color: 0xdfeaf2, transparent: true, opacity: 0.07, roughness: 0.16, side: THREE.DoubleSide, depthWrite: false })
    const pane = new THREE.Mesh(paneGeo, paneMat)
    pane.renderOrder = 2
    const rail = new THREE.Mesh(railGeo, edgeMat)
    const g = new THREE.Group()
    g.add(pane, rail)
    g.visible = false
    this.group.add(g)
    this.flex = {
      pane, rail,
      base: (paneGeo.getAttribute('position').array as Float32Array).slice(),
      baseRail: (railGeo.getAttribute('position').array as Float32Array).slice(),
      t: 0, amp: 0,
    }
  }

  /** A man driven into the boards at (x, z) with impact 0..1: the glass there flexes. */
  flexGlass(x: number, z: number, impact: number): void {
    const f = this.flex
    if (!f) return
    const b = nearestBoards(x, z, RINK_HALF_L, RINK_HALF_W, RINK_CORNER_R)
    const g = f.pane.parent!
    g.position.set(b.x + b.nx * 0.33, BOARD_H + 0.12, b.z + b.nz * 0.33)
    g.rotation.set(0, Math.atan2(b.nx, b.nz), 0)
    f.t = 0
    f.amp = 0.12 + 0.28 * Math.min(1, Math.max(0, impact))
    g.visible = true
  }

  /** Advance the flex on game time (0 while paused). */
  updateFlex(dt: number): void {
    const f = this.flex
    if (!f || !f.pane.parent!.visible || dt <= 0) return
    f.t += dt
    // a stiff pane: bows out at once, rings at ~6 Hz, settles in under a second
    const k = Math.exp(-f.t / 0.22) * Math.cos(2 * Math.PI * 6 * f.t) * (1 - Math.exp(-f.t / 0.02))
    if (Math.abs(k) * f.amp < 0.003 && f.t > 0.2) {
      f.pane.parent!.visible = false
      return
    }
    const H = GLASS_H - 0.12
    const bend = (pos: THREE.BufferAttribute, base: Float32Array): void => {
      const a = pos.array as Float32Array
      for (let i = 0; i < a.length; i += 3) {
        const u = (base[i]! + FLEX_W / 2) / FLEX_W
        const v = Math.min(1, Math.max(0, base[i + 1]! / H))
        a[i + 2] = base[i + 2]! + f.amp * k * Math.sin(Math.PI * u) * Math.pow(v, 0.8)
      }
      pos.needsUpdate = true
    }
    bend(f.pane.geometry.getAttribute('position') as THREE.BufferAttribute, f.base)
    bend(f.rail.geometry.getAttribute('position') as THREE.BufferAttribute, f.baseRail)
  }

  /** Current flex displacement (ft) at the pane's middle top — for tests/probes. */
  get flexNow(): number {
    const f = this.flex
    if (!f || !f.pane.parent!.visible) return 0
    return f.amp * Math.exp(-f.t / 0.22) * Math.cos(2 * Math.PI * 6 * f.t) * (1 - Math.exp(-f.t / 0.02))
  }

  /**
   * The puck rang the iron (MissedShotEvent.iron, 2026-12-13): the net shudders on its pegs - a post knocks the
   * frame round on its own spot, the crossbar rocks it back - ringing at ~9 Hz and gone in under half a second.
   * `amp` 0..1 (the shot's speed).
   */
  ringNet(sign: -1 | 1, bar: boolean, amp: number): void {
    this.netRings[sign < 0 ? 0 : 1] = { t: 0, amp: Math.max(0, Math.min(1, amp)), bar }
  }

  /** The net's ring now (rad of shudder; probes): 0 at rest. */
  netRing(sign: -1 | 1): number {
    const r = this.netRings[sign < 0 ? 0 : 1]!
    return r.amp * NET_RING.rad * Math.exp(-r.t / NET_RING.decayS) * Math.sin(2 * Math.PI * NET_RING.hz * r.t)
  }

  private readonly meshPanels: THREE.Mesh[][] = []

  // Stretch only the cord behind the goal line. The posts stay pegged.
  shootoutNet(end: number, elapsed: number): void {
    for (const [i, panels] of this.meshPanels.entries()) {
      const hit = i === (end < 0 ? 0 : 1) && elapsed > 0 && elapsed < .7
      const stretch = hit ? .32 * Math.sin(19 * elapsed) * Math.exp(-5 * elapsed) : 0
      for (const panel of panels) panel.scale.x = 1 + stretch
    }
  }

  updateNets(dt: number): void {
    for (const sign of [-1, 1] as const) {
      const i = sign < 0 ? 0 : 1
      const g = this.netFrames[i]
      const r = this.netRings[i]!
      if (!g) continue
      if (r.t > 1.5) {
        if (g.rotation.y !== 0 || g.rotation.z !== 0) g.rotation.set(0, 0, 0)
        continue
      }
      r.t += Math.max(0, dt)
      const a = this.netRing(sign)
      // a post: round the vertical (the frame twists on its pegs); the bar: about the goal line (it rocks back)
      g.rotation.set(0, r.bar ? 0 : a, r.bar ? a * sign : 0)
    }
  }

  // ── nets ────────────────────────────────────────────────────────────────
  private buildNets(): void {
    const netTex = new THREE.CanvasTexture(buildNetCanvas())
    netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping
    const meshMat = new THREE.MeshStandardMaterial({ map: netTex, color: 0xffffff, side: THREE.DoubleSide, roughness: 0.9, transparent: true, forceSinglePass: true, depthWrite: false })
    // Blended, not cut out: at the broadcast camera the cord is thinner than a pixel, and a cut-out net vanished
    // (only the red frame and a shadow were left). Cord is boosted there so it reads as the white haze a real one is.
    meshMat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n\tdiffuseColor.a = min(1.0, diffuseColor.a * 2.4);')
    }
    meshMat.customProgramCacheKey = () => 'net-cord'
    const netDepth = new THREE.MeshDepthMaterial({ map: netTex, alphaTest: 0.35, side: THREE.DoubleSide })
    const skirtMat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.8, side: THREE.DoubleSide })
    const red = new THREE.MeshStandardMaterial({ color: 0xc81d25, roughness: 0.35, metalness: 0.25 })
    const white = new THREE.MeshStandardMaterial({ color: 0xe9ecef, roughness: 0.5, metalness: 0.2 })
    const H = 4
    const HW = 3
    const CELL = 0.33

    // frame curves in net-local space (x = depth behind the goal line, z = across)
    const topCurve = (t: number) => {
      const a = Math.PI * t
      return new THREE.Vector3(Math.sin(a) * 1.7, H, -Math.cos(a) * HW)
    }
    const baseCurve = (t: number) => {
      const a = Math.PI * t
      // flatter back than a semicircle — the NHL base frame is deep and wide
      const k = Math.sin(a)
      return new THREE.Vector3(Math.pow(k, 0.55) * 3.6, 0.05, -Math.cos(a) * (HW + 0.25 * k))
    }

    for (const sign of [-1, 1] as const) {
      const g = new THREE.Group()
      g.position.set(sign * NET_X, 0, 0)
      // net opens toward center ice: depth goes toward the end boards
      g.scale.set(sign, 1, 1)

      const N = 24
      const pos: number[] = []
      const uv: number[] = []
      const idx: number[] = []
      let arc = 0
      let prevB: THREE.Vector3 | null = null
      for (let i = 0; i <= N; i++) {
        const t = i / N
        const a = topCurve(t)
        const b = baseCurve(t)
        if (prevB) arc += b.distanceTo(prevB)
        prevB = b
        const hgt = a.distanceTo(b)
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z)
        uv.push(arc / CELL, hgt / CELL, arc / CELL, 0)
        if (i < N) {
          const k = i * 2
          idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
        }
      }
      const netGeo = new THREE.BufferGeometry()
      netGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      netGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      netGeo.setIndex(idx)
      netGeo.computeVertexNormals()
      const net = new THREE.Mesh(netGeo, meshMat)
      net.castShadow = true
      net.customDepthMaterial = netDepth
      net.renderOrder = 1.95 // (after the boards behind it)
      net.userData.noReflect = true // half-res alpha-tested netting moirés in the mirror
      g.add(net)

      // roof: crossbar line → top curve
      const rpos: number[] = []
      const ruv: number[] = []
      const ridx: number[] = []
      for (let i = 0; i <= N; i++) {
        const t = i / N
        const a = topCurve(t)
        const z = -Math.cos(Math.PI * t) * HW
        rpos.push(0, H, z, a.x, a.y, a.z)
        ruv.push((z + HW) / CELL, 0, (z + HW) / CELL, a.x / CELL)
        if (i < N) {
          const k = i * 2
          ridx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
        }
      }
      const roofGeo = new THREE.BufferGeometry()
      roofGeo.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3))
      roofGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ruv, 2))
      roofGeo.setIndex(ridx)
      roofGeo.computeVertexNormals()
      const roof = new THREE.Mesh(roofGeo, meshMat)
      roof.renderOrder = 1.95
      roof.userData.noReflect = true
      g.add(roof)
      this.meshPanels[sign < 0 ? 0 : 1] = [net, roof]

      // white skirt along the base
      const spos: number[] = []
      const sidx: number[] = []
      for (let i = 0; i <= N; i++) {
        const t = i / N
        const a = topCurve(t)
        const b = baseCurve(t)
        const top = b.clone().lerp(a, 0.14)
        spos.push(b.x * 0.985, b.y, b.z * 0.985, top.x * 0.985, top.y, top.z * 0.985)
        if (i < N) {
          const k = i * 2
          sidx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
        }
      }
      const skirtGeo = new THREE.BufferGeometry()
      skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(spos, 3))
      skirtGeo.setIndex(sidx)
      skirtGeo.computeVertexNormals()
      g.add(new THREE.Mesh(skirtGeo, skirtMat))

      // posts + crossbar (red), frames
      for (const z of [-HW, HW]) {
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, H, 12), red)
        p.position.set(0, H / 2, z)
        p.castShadow = true
        g.add(p)
      }
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, HW * 2 + 0.2, 12), red)
      bar.rotation.x = Math.PI / 2
      bar.position.set(0, H, 0)
      bar.castShadow = true
      g.add(bar)
      const topFrame = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => topCurve(i / 12))), 24, 0.06, 6),
        red
      )
      g.add(topFrame)
      const baseFrame = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => baseCurve(i / 12))), 24, 0.07, 6),
        white
      )
      g.add(baseFrame)
      this.group.add(reflective(g))
      this.netFrames[sign < 0 ? 0 : 1] = g

      // goal lamp behind the glass
      const lampMat = new THREE.MeshStandardMaterial({ color: 0x400808, emissive: 0xff1a1a, emissiveIntensity: 0, roughness: 0.3 })
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 1.4, 16), lampMat)
      // up behind the glass in the end stands — clear of the endzone camera (x=±110, y=14)
      lamp.position.set(sign * (RINK_HALF_L + 14), 21, 0)
      this.group.add(reflective(lamp))
      this.goalLamps[sign < 0 ? 0 : 1] = lampMat
    }
  }

  // ── benches (far side, opposite the main camera) ─────────────────────────
  private buildBenches(): void {
    const z0 = RINK_HALF_W + 0.75
    const deck = this.stands.surface({ color: 0x2c3038 }, 'plain'), seat = this.stands.surface({ color: 0x59606a }, 'plain'), back = this.stands.surface({ color: 0x7b818a }, 'plain')
    const fanGeo = this.fanGeometry(true)
    const count = 18
    const fans = new THREE.InstancedMesh(fanGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), count)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
    let n = 0
    for (const [cx, color] of [[-26, this.homeColor], [26, this.awayColor]] as const) {
      const floor = new THREE.Mesh(new THREE.BoxGeometry(30, 0.6, 6), deck)
      floor.position.set(cx, 0.3, z0 + 3)
      this.group.add(floor)
      const bench = new THREE.Mesh(new THREE.BoxGeometry(30, 1.6, 1.6), seat)
      bench.position.set(cx, 1.4, z0 + 5)
      this.group.add(bench)
      const wall = new THREE.Mesh(new THREE.BoxGeometry(31, 5, 0.6), back)
      wall.position.set(cx, 2.5, z0 + 6.3)
      this.group.add(wall)
      // the club banner along the wall behind the bench (faces the ice)
      const home = cx < 0
      const tex = srgb(new THREE.CanvasTexture(buildBenchBannerCanvas(color))) as THREE.CanvasTexture
      this.benchBanners.push({ tex, home })
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(30, 4.6), this.stands.surface({ map: tex }, 'plain'))
      banner.position.set(cx, 2.7, z0 + 5.98)
      banner.rotation.y = Math.PI
      this.group.add(banner)
      const kit = kitFor(color, cx < 0 ? 'home' : 'away')
      for (let i = 0; i < 9; i++) {
        m.compose(new THREE.Vector3(cx - 12 + i * 3 + (i % 2) * 0.4, 1.6, z0 + 5), q, new THREE.Vector3(1.05, 1.05, 1.05))
        fans.setMatrixAt(n, m)
        fans.setColorAt(n, new THREE.Color(kit.jersey))
        n++
      }
    }
    fans.castShadow = true
    this.benchFans = fans
    // the real rigs stand on the benches now (rink3dRenderer parks idle skaters
    // there); these block figures stay built for the colour API but are hidden
    fans.visible = false
    this.group.add(fans)
  }

  /** A dark club's second colour: a man in black against a black wall is lost. */
  private boxColour(home: boolean): string {
    return home ? panelColour(this.homeColor, this.crowdColours.homeAccent) : panelColour(this.awayColor, this.crowdColours.awayAccent)
  }

  /** The penalty boxes: near side, either side of centre (W2: a penalised man
   *  now has somewhere to go). Matches rink3dRenderer PENALTY_BOX. */
  private buildPenaltyBoxes(): void {
    const z0 = -(RINK_HALF_W + 0.75)
    const deck = new THREE.MeshStandardMaterial({ color: 0x3a3e45, roughness: 0.9 })
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 0.6 })
    const back = new THREE.MeshStandardMaterial({ color: 0x12161d, roughness: 0.8 })
    const backOrder = this.openNearWall(back, 1, 'near-wall')
    // the door frame: as deep as the boards up to the rail, over it a post like the other glass posts (it was a dark plank)
    const frame = mergeGeometries([new THREE.BoxGeometry(0.12, BOARD_H, 0.82).translate(0, BOARD_H / 2, 0), new THREE.BoxGeometry(0.11, GLASS_H, 0.11).translate(0, BOARD_H + GLASS_H / 2, 0)])!
    const jambs = new THREE.InstancedMesh(frame, new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.5, metalness: 0.15 }), 4)
    let n = 0
    for (const cx of [-9, 9]) {
      for (const dx of [-1.88, 1.88]) jambs.setMatrixAt(n++, new THREE.Matrix4().makeTranslation(cx + dx, 0, z0 + 0.38))
      const floor = new THREE.Mesh(new THREE.BoxGeometry(10, 0.6, 5), deck)
      floor.position.set(cx, 0.3, z0 - 2.5)
      this.group.add(floor)
      const bench = new THREE.Mesh(new THREE.BoxGeometry(9, 1.6, 1.4), wood)
      bench.position.set(cx, 1.4, z0 - 4.2)
      this.group.add(bench)
      const wall = new THREE.Mesh(new THREE.BoxGeometry(10.5, BOX_WALL_FT, 0.5), back)
      wall.position.set(cx, BOX_WALL_FT / 2, z0 - 5.3)
      wall.renderOrder = backOrder
      this.group.add(wall)
      // (what the lens on the ice sees behind the man: his club's wall, not the bare steps)
      const home = cx < 0
      const tex = srgb(new THREE.CanvasTexture(buildBoxWallCanvas(this.boxColour(home)))) as THREE.CanvasTexture
      this.benchBanners.push({ tex, home, box: true })
      const faceMat = new THREE.MeshLambertMaterial({ map: tex, color: 0x9a9a9a })
      const face = new THREE.Mesh(new THREE.PlaneGeometry(10.5, BOX_WALL_FT), faceMat)
      face.renderOrder = this.openNearWall(faceMat, 0, 'near-wall')
      face.position.set(cx, BOX_WALL_FT / 2, z0 - 5.04)
      this.group.add(face)
    }
    this.group.add(jambs)
  }

  /** Seated figure: torso block + head (head baked slightly darker via vertex colors). */
  private fanGeometry(player: boolean): THREE.BufferGeometry {
    const torso = new THREE.BoxGeometry(player ? 1.5 : 1.25, player ? 2.0 : 1.7, 0.9)
    torso.translate(0, player ? 1.0 : 0.85, 0)
    const head = new THREE.IcosahedronGeometry(player ? 0.42 : 0.36, 0)
    head.translate(0, player ? 2.35 : 2.0, 0.05)
    const t = torso.toNonIndexed()
    const h = head.index ? head.toNonIndexed() : head
    const colorize = (g: THREE.BufferGeometry, v: number) => {
      const n = g.getAttribute('position').count
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(v), 3))
    }
    colorize(t, 1)
    colorize(h, player ? 0.35 : 0.55)
    t.deleteAttribute('uv')
    h.deleteAttribute('uv')
    const merged = new THREE.BufferGeometry()
    const pos = new Float32Array(t.getAttribute('position').count * 3 + h.getAttribute('position').count * 3)
    pos.set(t.getAttribute('position').array as Float32Array, 0)
    pos.set(h.getAttribute('position').array as Float32Array, t.getAttribute('position').count * 3)
    const col = new Float32Array(pos.length)
    col.set(t.getAttribute('color').array as Float32Array, 0)
    col.set(h.getAttribute('color').array as Float32Array, t.getAttribute('position').count * 3)
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    merged.setAttribute('color', new THREE.BufferAttribute(col, 3))
    merged.computeVertexNormals()
    return merged
  }

  // ── seating bowl + crowd ────────────────────────────────────────────────
  private buildBowl(): void {
    const rng = mulberry32(0xc40d)
    const art = this.art
    const stepMat = this.stands.surface({ color: 0x5c5f64, side: THREE.DoubleSide }, 'steps', NEAR_ROWS, 'transformed.y -= nearDrop(transformed, cameraPosition);')
    const tiers = [
      // Crowd sits in the spill of the rig, darker than the ice (broadcast look)
      // (with the art it stops three rows short, under a concourse: no head reaches the ribbon board above it)
      { o0: 9, y0: 4.5, rows: art ? 17 : 20, depth: 2.8, rise: 1.25, light: 0.37 },
      { o0: 73, y0: 39, rows: 14, depth: 2.9, rise: 1.9, light: art ? 0.36 : 0.24 },
    ]
    const fans: FanSeat[] = []
    /** Every seat, filled or not: the art path puts a real seat at each. */
    const seatRows: FanSeat[] = []
    if (art?.concrete) {
      // CC0 concrete (ambientCG) on the risers and treads, 8 ft a tile along the bowl
      stepMat.map = art.concrete
      stepMat.color.setHex(0xa6a8ab)
    }
    // Rinkside: two rows right at the glass, on the far side and round the ends (not behind the benches; the camera's
    // side is filled further down).
    for (const [o, y] of GLASS_ROWS) {
      const row = rinkOutline(RINK_HALF_L + o, RINK_HALF_W + o, RINK_CORNER_R + o, 14)
      for (const s of stationsAlong(row, 2.15, rng() * 2)) {
        if (s.z < -16 || (s.z > 30 && Math.abs(s.x) < 43.8) || keepClear(s.x, s.z) || (art && inAisle(s.x, s.z)) || rng() < 0.03) continue
        const seat = { x: s.x, y, z: s.z, ry: Math.atan2(-s.nx, -s.nz), light: 0.42 }
        seatRows.push(seat)
        fans.push(seat)
      }
    }
    for (const t of tiers) {
      const prof: ProfilePoint[] = [{ o: t.o0 - 3, y: t.y0 - 1.2 }, { o: t.o0, y: t.y0 }]
      for (let r = 0; r < t.rows; r++) {
        const o = t.o0 + r * t.depth
        const y = t.y0 + r * t.rise
        prof.push({ o, y: y + t.rise }, { o: o + t.depth, y: y + t.rise })
        const row = rinkOutline(RINK_HALF_L + o + t.depth * 0.45, RINK_HALF_W + o + t.depth * 0.45, RINK_CORNER_R + o, 14)
        const seats = stationsAlong(row, art ? SEAT_FT : 2.15, rng() * 2)
        const gone = emptySeats(rng, r / t.rows, t === tiers[1])
        seats.forEach((s, i) => {
          if (art ? inAisle(s.x, s.z) || inPortal(s.x, s.z, r, tiers.indexOf(t)) : i % 15 === 7) return
          const seat = { x: s.x, y: y + t.rise, z: s.z, ry: Math.atan2(-s.nx, -s.nz), light: t.light * (1 - r * 0.012) }
          seatRows.push(seat)
          if (gone()) return
          fans.push(seat)
        })
      }
      const stands = sweptMesh(prof, stepMat, 0, art?.concrete ? 8 : 1)
      this.group.add(stands)
    }
    if (art) {
      this.group.add(buildAisles(tiers, NEAR_ROWS, this.stands), buildConcourse(56.6, 25.75, this.stands), buildParapet(this.stands), buildTopDeck(this.stands))
      this.drapes = new ClubDrapes(this.stands)
      this.frontWall = new FrontWall(this.stands)
      this.group.add(this.frontWall.group)
      this.ceiling.add(buildRoof(this.stands), buildRoofDeck(this.stands), this.drapes.mesh)
      // the floor the front rows stand on: two broad steps from the boards to the foot of the bowl (not at the benches, nor on
      // the camera's side while the wide camera is on: its rows are lower then)
      const deck = this.stands.surface({ color: 0x55585d, side: THREE.DoubleSide }, 'front-deck', '', '', 'if ((vStand.z < -16.0 && (cameraPosition.z < -60.0 && abs(cameraPosition.y) > 28.0 || (vStand.z < -40.0 && abs(vStand.x) < 15.5))) || (vStand.z > 30.0 && abs(vStand.x) < 43.4)) discard;')
      this.group.add(sweptMesh([{ o: 0.9, y: 0 }, { o: 0.9, y: 1.1 }, { o: 3.7, y: 1.1 }, { o: 3.7, y: 2.3 }, { o: 6.1, y: 2.3 }, { o: 6.1, y: 3.4 }], deck))
    }
    // The best seats in the house on the camera's side too (not behind the penalty boxes): the wide camera used to look
    // over an empty ring there. Two low rows, and only the seats whose man, sitting, hides none of the boards or the ice from
    // the wide camera (nearSeatClear); he stays down while it is on, and a low camera behind him does not see him at all
    // (crowdImpostor.ts, NEAR_ROWS).
    if (art) for (const [o, y] of NEAR_SIDE_ROWS) {
      const row = rinkOutline(RINK_HALF_L + o, RINK_HALF_W + o, RINK_CORNER_R + o, 14)
      for (const s of stationsAlong(row, 2.15, rng() * 2)) {
        if (s.z >= -16 || (s.z < -40 && Math.abs(s.x) < 16) || rng() < 0.05) continue
        const seat = { x: s.x, y, z: s.z, ry: Math.atan2(-s.nx, -s.nz), light: 0.66 }
        // (as he sits: sunk into his seat)
        if (!nearSeatClear({ ...seat, y: y - NEAR_SINK_FT }, FIXED_STAND)) continue
        seatRows.push(seat)
        fans.push(seat)
      }
    }
    // back wall of the lower bowl up to the ribbon
    const fasciaMat = this.stands.surface({ color: 0x3b3f47, side: THREE.DoubleSide }, 'plain')
    this.group.add(sweptMesh([{ o: 65, y: 29.5 }, { o: 65, y: 33 }, { o: 71, y: 33 }, { o: 71, y: 38 }], fasciaMat))
    // home-colour trim: a lit band along the front of the lower bowl and under the club-level fascia
    const trim = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: this.homeColor, emissiveIntensity: 2.3, side: THREE.DoubleSide })
    this.accentMats.push(trim)
    // (the lower band stops where the camera-side rows sit in front of it)
    const lowTrim = art ? trim.clone() : trim
    if (art) {
      this.accentMats.push(lowTrim)
      lowTrim.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vBandZ;')
          .replace('#include <project_vertex>', '#include <project_vertex>\n  vBandZ = (modelMatrix * vec4(transformed, 1.0)).z;')
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBandZ;')
          .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  if (vBandZ < -16.0) discard;')
      }
      lowTrim.customProgramCacheKey = () => 'low-trim'
    }
    this.group.add(sweptMesh([{ o: 5.95, y: 2.9 }, { o: 5.95, y: 3.65 }], lowTrim, 0, 64))
    if (!art) this.group.add(sweptMesh([{ o: 64.95, y: 30.2 }, { o: 64.95, y: 30.9 }], trim, 0, 64))

    // LED ribbon on the club-level fascia (emissive, scrolls)
    const ribbonTex = srgb(new THREE.CanvasTexture(this.ribbonCanvas())) as THREE.CanvasTexture
    ribbonTex.wrapS = THREE.RepeatWrapping
    this.ribbonTex = ribbonTex
    this.goalRibbon = srgb(new THREE.CanvasTexture(buildGoalRibbonCanvas('#000000', ''))) as THREE.CanvasTexture
    this.goalRibbon.wrapS = THREE.RepeatWrapping
    const ribbonMat = new THREE.MeshBasicMaterial({ map: ribbonTex, side: THREE.DoubleSide, toneMapped: true, color: new THREE.Color(1.6, 1.6, 1.6) })
    this.ribbonMat = ribbonMat
    this.group.add(sweptMesh([{ o: art ? 64.7 : 70.8, y: 34 }, { o: art ? 64.7 : 70.8, y: 37.4 }], ribbonMat, 0, outlineLength(OUTLINE) / Math.round(outlineLength(OUTLINE) / 64)))

    if (art) this.buildArtCrowd(fans, seatRows, art)
    else this.buildProceduralCrowd(fans, rng)
    this.buildBowlShell()
  }

  /** Today's crowd (no arena art): low-poly figures, 3 instanced draws. */
  private buildProceduralCrowd(fans: FanSeat[], rng: () => number): void {
    // crowd: 3 instanced draws (bodies, faces, hair/caps) sharing one motion shader
    // Tapered 6-sided torso (shoulders narrower than a box, rounded silhouette)
    // + low-poly head: ~44 tris a fan, reads as people rather than blocks.
    const body = new THREE.CylinderGeometry(0.5, 0.64, 1.75, 6, 1)
    body.scale(1, 1, 0.72)
    body.rotateY(Math.PI / 6)
    body.translate(0, 0.88, 0.1)
    const head = new THREE.IcosahedronGeometry(0.33, 0)
    head.scale(0.9, 1.1, 0.95)
    head.translate(0, 2.05, 0.15)
    // hair / a cap: a flattened cap over the back and top of the head, so the
    // face toward the ice reads as skin (all-hair heads read as dark blobs)
    const hairGeo = new THREE.IcosahedronGeometry(0.35, 0)
    hairGeo.scale(0.95, 0.55, 0.95)
    hairGeo.translate(0, 2.27, 0.04)
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0xffffff })
    const headMat = new THREE.MeshLambertMaterial({ color: 0xffffff })
    const hairMat = new THREE.MeshLambertMaterial({ color: 0xffffff })
    for (const mat of [bodyMat, headMat, hairMat]) {
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = this.crowdUniforms.uTime
        shader.uniforms.uExcite = this.crowdUniforms.uExcite
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uExcite;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>
#ifdef USE_INSTANCING
  vec2 seat = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
  float h = fract(sin(dot(seat, vec2(12.9898, 78.233))) * 43758.5453);
  float sway = sin(uTime * (0.6 + h) + h * 6.2831) * 0.05;
  float jump = uExcite * max(0.0, sin(uTime * (7.0 + 3.0 * h) + h * 6.2831)) * (0.6 + 0.8 * h);
  float stand = uExcite * step(0.25, h) * 0.55;
  transformed.y += sway + jump + stand;
  transformed.x += sin(uTime * 0.4 + h * 20.0) * 0.04;
#endif`
          )
      }
      mat.customProgramCacheKey = () => 'crowd-motion'
    }
    const bodies = new THREE.InstancedMesh(body, bodyMat, fans.length)
    const heads = new THREE.InstancedMesh(head, headMat, fans.length)
    const hairs = new THREE.InstancedMesh(hairGeo, hairMat, fans.length)
    // winter-coat darks dominate a real crowd; a few whites / brights for texture
    const shirts = [0x1c1f26, 0x16181d, 0x2b3a55, 0x4d5159, 0x6b6f76, 0x8b1e2d, 0x3d5a40, 0x1f2f4f, 0x5c4630, 0xd8d8d2, 0x9aa0a8]
    const hair = [0x2a1d14, 0x121212, 0x5a3b22, 0x8a6a45, 0xbfae95, 0x3b2a1f, 0x6d6d6d]
    const skin = SKIN_TONES
    const homeKit = kitFor(this.homeColor, 'home')
    const awayKit = kitFor(this.awayColor, 'away')
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    const c = new THREE.Color()
    const grey = new THREE.Color()
    fans.forEach((f, i) => {
      q.setFromAxisAngle(up, f.ry)
      const s = 0.9 + rng() * 0.2
      m.compose(new THREE.Vector3(f.x, f.y, f.z), q, new THREE.Vector3(s, s, s))
      bodies.setMatrixAt(i, m)
      heads.setMatrixAt(i, m)
      hairs.setMatrixAt(i, m)
      const roll = rng()
      const shirt = roll < 0.26 ? homeKit.jersey : roll < 0.3 ? homeKit.trim : roll < 0.34 ? awayKit.jersey : shirts[Math.floor(rng() * shirts.length)]!
      // desaturate a touch — a real crowd is a textured mid-tone, not a flag
      c.setHex(shirt).lerp(grey.setScalar(0.12), 0.38).multiplyScalar(f.light * (0.72 + rng() * 0.3))
      bodies.setColorAt(i, c)
      c.setHex(skin[Math.floor(rng() * skin.length)]!).multiplyScalar(f.light * 0.9)
      heads.setColorAt(i, c)
      // one in five wears a cap (mostly the home colour)
      const cap = rng()
      c.setHex(cap < 0.14 ? homeKit.jersey : cap < 0.2 ? 0x1a1a1a : hair[Math.floor(rng() * hair.length)]!).multiplyScalar(f.light)
      hairs.setColorAt(i, c)
    })
    bodies.frustumCulled = false
    heads.frustumCulled = false
    hairs.frustumCulled = false
    this.group.add(bodies, heads, hairs)
  }

  /**
   * Arena art: a real seat under every place (filled or not; standing fans leave it showing) and
   * the impostor crowd (crowdImpostor.ts) — one draw for ~10k fans.
   */
  private buildArtCrowd(fans: FanSeat[], seatRows: FanSeat[], art: ArenaArt): void {
    // seat: pan + back, set back from the fan's anchor so the figure is drawn in front of it
    const pan = new THREE.BoxGeometry(1.55, 0.22, 0.95)
    pan.translate(0, 1.38, -0.55)
    const back = new THREE.BoxGeometry(1.6, 1.35, 0.16)
    back.rotateX(-0.12)
    back.translate(0, 2.1, -1.05)
    const post = new THREE.BoxGeometry(0.3, 1.27, 0.5)
    post.translate(0, 0.64, -0.7)
    const geo = mergeGeometries([pan, back, post])!
    const seatMat = this.stands.surface({ color: 0xffffff }, 'seat', NEAR_ROWS, `if (instanceMatrix[3].y >= 4.0) transformed.y -= nearDrop(instanceMatrix[3].xyz, cameraPosition);
vec2 up2 = nearRowUp(instanceMatrix[3].xyz, cameraPosition); transformed.yz += up2.yx;
//after//  if (nearRowHidden(instanceMatrix[3].xyz, instanceMatrix[2].xyz, cameraPosition)) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);`)
    this.house = new HouseLights(outlineLength(OUTLINE), fans, this.renderer.capabilities.getMaxAnisotropy(), this.stands)
    this.group.add(this.house.group)
    this.nearSide = new NearSide(this.renderer.capabilities.getMaxAnisotropy(), BOARD_H, (m) => this.softenNearBoards(m, NEAR_KEPT.skin), (m) => this.openNearWall(m, 2, 'near-wall'), this.stands)
    this.group.add(this.nearSide.group)
    const seats = new THREE.InstancedMesh(geo, seatMat, seatRows.length)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const up = new THREE.Vector3(0, 1, 0)
    const light = new Float32Array(seatRows.length)
    seatRows.forEach((s, i) => {
      q.setFromAxisAngle(up, s.ry)
      m.compose(new THREE.Vector3(s.x, s.y, s.z), q, new THREE.Vector3(1, 1, 1))
      seats.setMatrixAt(i, m)
      light[i] = s.light
    })
    this.seats = { mesh: seats, light }
    this.paintSeats()
    this.group.add(seats)
    this.seatPeople = () => this.buildPeople(fans, art)
    if (!this.crowdLater) this.raiseCrowd()
  }

  private seatPeople: (() => void) | null = null
  /** Let the people in, if they are still at the doors (`crowdLater`). Returns whether anybody came. */
  raiseCrowd(): boolean {
    const go = this.seatPeople
    if (!go) return false
    this.seatPeople = null
    go()
    if (this.homeLogo || this.awayLogo) this.near?.setCrests(this.homeLogo, this.awayLogo)
    return true
  }

  private buildPeople(fans: FanSeat[], art: ArenaArt): void {
    // everybody has a card; whoever is near the camera is drawn as a real body instead (crowdBodies.ts)
    const tables = new PeopleTables(art.people), cards = bakePeopleCards(this.renderer, tables)
    this.cards = cards
    const cast = art.people.people, wear = (top: string): number => Math.max(0, cast.findIndex((p) => p.spec.top === top))
    this.impostors = new ImpostorCrowd(fans, { variants: cast.map(variantOf), mask: cards.mask.texture, form: cards.form.texture }, this.crowdWear(), 1, [...rinksideStaff(wear), ...stairWalkers(cast.flatMap((p, i) => (p.spec.kid || p.spec.top === 'suit' ? [] : [i])))])
    this.group.add(this.impostors.mesh)
    this.near = new CrowdBodies(this.impostors.people, tables, this.impostors.uniforms, this.impostors.mesh.geometry.getAttribute('aBody') as THREE.InstancedBufferAttribute)
    this.dressNear()
    this.group.add(this.near.group)
    // (the picture's haze is for the ice: over the stands it was a black curtain, and turned black cloth blue)
    for (const o of [this.impostors.mesh, this.near.group]) o.traverse((x) => { if (x instanceof THREE.Mesh) (x.material as THREE.Material & { fog?: boolean }).fog = false })
  }
  private near: CrowdBodies | null = null
  private cards: { mask: THREE.WebGLRenderTarget; form: THREE.WebGLRenderTarget } | null = null
  private dressNear(): void {
    this.near?.dress((i) => this.impostors!.coloursOf(i))
  }
  /** The people near the camera as real bodies (true) or everybody on cards. */
  setPeopleNear(on: boolean): void {
    if (this.near) this.near.enabled = on
  }
  /** Before a picture: who is near this camera (crowdBodies.ts). */
  lookAtCrowd(camera: THREE.PerspectiveCamera, time: number): void {
    this.near?.look(camera, time)
  }
  /** The stands in a dark house before the game: ImpostorCrowd.setPregame. */
  setCrowdPregame(p: Parameters<ImpostorCrowd['setPregame']>[0]): void {
    this.impostors?.setPregame(p)
  }

  /** The bowl's seats (arena art only): they stay when the people go home. */
  get seatMesh(): THREE.InstancedMesh | null { return this.seats?.mesh ?? null }

  /** Seats in the club's colour, a shade deeper than its sweater. */
  private paintSeats(): void {
    if (!this.seats) return
    const { mesh, light } = this.seats
    const c = new THREE.Color()
    const tint = new THREE.Color(this.homeColor)
    for (let i = 0; i < mesh.count; i++) {
      c.setHex(0x434343).lerp(tint, 0.6).multiplyScalar(0.55 + light[i]! * 0.8)
      mesh.setColorAt(i, c)
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  }

  /**
   * Rafter banners (arena art only): the home club's championships and retired numbers, hung
   * above the far side's upper bowl, facing the gantry. An empty list takes them down.
   */
  setRafterBanners(banners: RafterBanner[]): void {
    this.rafterBanners = banners
    if (banners.length) whenBannerFont(() => this.paintRafters())
    this.paintRafters()
  }

  /** The banner that goes up tonight (the newest title, or this retired number) is not up there yet (its place stays free), or it is. */
  holdNew(held: boolean, number?: number): void {
    if (this.heldNew === held && this.newNumber === number) return
    this.heldNew = held
    this.newNumber = number
    this.showHeld()
  }
  private heldNew = false
  private newNumber: number | undefined
  /** What hangs, with its cloth. */
  private hung: Array<{ b: RafterBanner; mesh: THREE.Mesh }> = []
  private tonights(number?: number): { b: RafterBanner; mesh: THREE.Mesh } | undefined { return this.hung.find(({ b }) => (number === undefined ? b.kind === 'title' : b.kind === 'number' && b.number === number)) }
  private showHeld(): void {
    const up = this.tonights(this.newNumber)
    for (const h of this.hung) h.mesh.visible = !(this.heldNew && h === up)
  }
  /** The building's clock, for what hangs in its air. */
  readonly clothTime = { value: 0 }
  /** Tonight's banner as it is painted and where it hangs (null = this building has none to hang). */
  newBanner(number?: number): { x: number; y: number; z: number; paint: () => HTMLCanvasElement } | null {
    const up = this.tonights(number), at = up?.mesh.position
    return up && at ? { x: at.x, y: at.y, z: at.z, paint: () => paintRafterBanner(up.b, this.bannerCloth(), this.homeLogo, this.names.home) } : null
  }

  private bannerCloth(): BannerCloth {
    const { homeAccent, homeClub } = this.crowdColours
    return bannerCloth(this.homeColor, [...(homeClub ?? []), ...(homeAccent === undefined ? [] : [homeAccent])])
  }

  private paintRafters(): void {
    for (const c of [...this.rafters.children]) {
      this.rafters.remove(c)
      if (c instanceof THREE.Mesh) {
        c.geometry.dispose()
        const mt = c.material as THREE.MeshBasicMaterial
        mt.map?.dispose()
        mt.dispose()
      }
    }
    this.hung = []
    if (!this.art || !this.rafterBanners.length) return
    // two rows either side of the video board, over the far upper bowl, facing the gantry:
    // the titles (newest first) to the left as the camera sees them, the numbers to the right
    const cloth = this.bannerCloth()
    const W = BANNER_W
    const gap = 3
    const geo = bannerSheet()
    const titles = this.rafterBanners.filter((b) => b.kind === 'title').slice(0, 6)
    const numbers = this.rafterBanners.filter((b) => b.kind === 'number').slice(0, 12)
    const hang = (list: RafterBanner[], centreX: number, y = 76): void => {
      const span = list.length * W + (list.length - 1) * gap
      list.forEach((b, i) => {
        const tex = srgb(new THREE.CanvasTexture(paintRafterBanner(b, cloth, this.homeLogo, this.names.home))) as THREE.CanvasTexture
        tex.anisotropy = 4
        const mat = hangCloth(this.stands.surface({ map: tex, color: new THREE.Color(1.7, 1.7, 1.72), side: THREE.DoubleSide }, 'plain'), this.clothTime, i + (centreX > 0 ? 0 : 7))
        const mesh = new THREE.Mesh(geo.clone(), mat)
        // the camera looks toward +z: screen-left is +x, so the list runs from +x to -x
        mesh.position.set(centreX + span / 2 - W / 2 - i * (W + gap), y, RINK_HALF_W + 58)
        mesh.rotation.set(0, Math.PI, 0)
        this.rafters.add(mesh)
        this.hung.push({ b, mesh })
      })
    }
    hang(titles, 46 + (titles.length * (W + gap)) / 2)
    // (a club with more than six has a second row over the first)
    for (const [k, row] of [numbers.slice(0, 6), numbers.slice(6)].entries()) if (row.length) hang(row, -46 - (row.length * (W + gap)) / 2, 76 + 19.4 * k)
    geo.dispose()
    this.showHeld()
    for (const c of this.rafters.children) c.updateMatrix()
    this.rafters.updateMatrixWorld(true)
  }

  private buildBowlShell(): void {
    // roof
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(700, 500), new THREE.MeshBasicMaterial({ color: 0x030406, fog: !this.art }))
    roof.rotation.x = Math.PI / 2
    roof.position.y = 105
    this.roof = roof
    this.group.add(roof)
    // outer wall behind the upper bowl
    this.group.add(sweptMesh([{ o: 120, y: 60 }, { o: 125, y: 105 }], new THREE.MeshBasicMaterial({ color: 0x0b0d11, fog: !this.art, side: THREE.DoubleSide })))
  }

  // ── overhead rig: trusses + light fixtures (emissive → bloom) ───────────
  private buildRig(): void {
    const truss = new THREE.MeshStandardMaterial({ color: 0x20242b, roughness: 0.7, metalness: 0.5 })
    for (const z of [-36, -12, 12, 36]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(230, 1.2, 1.2), truss)
      b.position.set(0, 86, z)
      this.ceiling.add(b)
    }
    const fixtures: THREE.Vector3[] = []
    for (const z of [-36, -12, 12, 36]) for (let x = -100; x <= 100; x += 12.5) fixtures.push(new THREE.Vector3(x, 85, z))
    this.housings = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff6e8, emissiveIntensity: HOUSING_LIGHT })
    const fx = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, 0.6, 2.2), this.housings, fixtures.length)
    const m = new THREE.Matrix4()
    fixtures.forEach((p, i) => fx.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)))
    this.ceiling.add(fx)
  }

  // ── center-hung video board ─────────────────────────────────────────────
  private buildJumbotron(): void {
    this.board = new Scoreboard(this.clubs(), this.renderer.capabilities.getMaxAnisotropy(), this.stands, this.renderer, this.old === 'film' || this.old === 'earlyColour')
    this.board.group.position.set(0, 62, 0)
    this.ceiling.add(this.board.group)
  }
  /** What the scoreboard shows in place of the score, before a game (pregame/boardShow.ts); null = the score again. */
  setBoardGuest(g: BoardGuest | null): void { this.board?.setGuest(g) }
  private board: Scoreboard | null = null
  private house: HouseLights | null = null
  private nearSide: NearSide | null = null
  private clubs(): BoardClubs { return { homeColor: this.homeColor, awayColor: this.awayColor, homeAccent: this.crowdColours.homeAccent, awayAccent: this.crowdColours.awayAccent, homeLogo: this.homeLogo, awayLogo: this.awayLogo, homeName: this.names.home, awayName: this.names.away } }

  private names: { home?: string | undefined; away?: string | undefined } = {}
  /** The clubs' names, for the scoreboard and the ribbon. */
  setNames(home: string | undefined, away: string | undefined): void {
    if (home === this.names.home && away === this.names.away) return
    this.names = { home, away }
    this.repaintClubArt()
  }

  /** The lamp behind a net is lit: the glass round it takes its light (0 = dark). */
  setGoalLamp(x: number, y: number, z: number, k: number): void { this.goalLamp.value.set(x, y, z, k) }

  /** After a home goal the building goes over to the club's colour for a few seconds (goalShow.ts). */
  /** The pregame's hold on the building (pregame/lightShow.ts): `k` = how far down the house lights are, the club's colour going round the stands. */
  showDim = { k: 0, turn: 0, club: new THREE.Color() }
  get homeCrest(): (CanvasImageSource & { width: number; height: number }) | null { return this.homeLogo }
  private updateShow(time: number, s: ArenaState): void {
    const g = goalShow(s.sinceGoal ?? Infinity, s.goalSide === 'home'), c = this.clubLight
    if (this.ribbonTex && this.goalRibbon && this.ribbonMat) {
      const map = g.on > 0.5 && !this.old ? this.goalRibbon : this.ribbonTex
      this.ribbonMat.map = map
      map.offset.x = g.on > 0.5 ? (time * 0.055) % 1 : (time * 0.02) % 1
      // (it dips as one picture gives way to the other, then swells a little once a second and a half)
      if (this.old) this.ribbonMat.color.setScalar(0.5 * this.houseNow.signs)
      else this.ribbonMat.color.setScalar(1.6 * this.houseNow.signs * (g.on > 0 && g.on < 1 ? 0.35 + 0.65 * Math.abs(g.on * 2 - 1) : 1) * (1 + 0.14 * g.on * Math.sin(time * 4.2)))
    }
    for (const m of this.accentMats) m.emissiveIntensity = 2.3 * this.houseNow.signs * (1 + 0.7 * g.on)
    this.ribbonTint.value.setHex(this.homeColor).lerp(c, g.on).multiplyScalar(this.houseNow.signs)
    this.crowdShow(c.r * g.on, c.g * g.on, c.b * g.on, g.turn)
    this.house?.show(c, g.on)
    const d = this.showDim
    if (d.k > 0) { const b = d.k * d.k * 0.07; this.crowdShow(d.club.r * b, d.club.g * b, d.club.b * b, d.turn); this.house?.show(d.club, d.k * 0.12) }
  }
  private crowdShow(r: number, g: number, b: number, turn: number): void {
    this.impostors?.uniforms.uShow.value.set(r * SHOW_LIGHT, g * SHOW_LIGHT, b * SHOW_LIGHT, turn)
  }

  private updateJumbotron(s: ArenaState): void {
    const p = periodProgress(s.clock)
    if (p !== null) this.surface.setPeriodProgress(p)
    this.board?.update(s)
  }

  /** Per-frame: crowd motion, ribbon scroll, video board. */
  update(time: number, s: ArenaState): void {
    this.crowdUniforms.uTime.value = time
    this.clothTime.value = time
    this.crowdUniforms.uExcite.value = s.excite
    this.updateShow(time, s)
    this.house?.update(time)
    this.updateJumbotron(s)
  }

  /**
   * Per-frame, the impostor crowd (arena art): how it reacts
   * (which side scored, a big hit near the boards, the building's mood). No-op without the art.
   */
  updateCrowd(time: number, react: CrowdReact): void {
    this.impostors?.update(time, react)
  }

  /** Recolor team-dependent art when a new game loads. */
  setColors(colors: CrowdColours): void {
    const was = this.crowdColours
    if (colors.home === was.home && colors.away === was.away && colors.homeAccent === was.homeAccent && colors.awayAccent === was.awayAccent && String(colors.homeClub) === String(was.homeClub) && String(colors.awayClub) === String(was.awayClub)) return
    this.crowdColours = colors
    this.homeColor = colors.home
    this.awayColor = colors.away
    this.repaintClubArt()
    this.impostors?.setColors(this.crowdWear())
    this.dressNear()
    this.paintSeats()
    if (this.benchFans) {
      const hk = kitFor(colors.home, 'home')
      const ak = kitFor(colors.away, 'away')
      const c = new THREE.Color()
      for (let i = 0; i < this.benchFans.count; i++) this.benchFans.setColorAt(i, c.setHex(i < 9 ? hk.jersey : ak.jersey))
      if (this.benchFans.instanceColor) this.benchFans.instanceColor.needsUpdate = true
    }
  }

  dispose(): void {
    this.near?.dispose()
    this.frontWall?.dispose()
    this.cards?.mask.dispose()
    this.cards?.form.dispose()
    this.envRT.dispose()
    this.surface.dispose()
    this.wear?.dispose()
    this.board?.dispose()
    this.house?.dispose()
    this.drapes?.dispose()
    this.nearSide?.dispose()
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose()
        const mats = Array.isArray(o.material) ? o.material : [o.material]
        for (const m of mats) {
          // (the arena art's textures are shared by every game of the session: kept)
          for (const v of Object.values(m)) if (v instanceof THREE.Texture && !v.userData.shared) v.dispose()
          m.dispose()
        }
      }
    })
  }
}
