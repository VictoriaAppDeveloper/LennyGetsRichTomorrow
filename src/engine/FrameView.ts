import { Group, LinearFilter, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4, type Texture, type WebGLRenderer } from 'three'
import { Actor } from './Actor'
import { layerCanvas } from './placeholders'
import { frameLayers, portraitLayers, CAMERA_DISTANCE, FRAME_H, layerUrl } from './rigs'
import { ANIMS, animCell, type AnimSpec } from './anims'
import { ART_V3, acceptedArt } from './art'
import { BOIL_AMP, FX_CODES, LAYER_FX } from './motion'
import { LAYER_ASPECT } from './objectBoxes'
import { LITE } from './quality'
import { layerFragment, layerVertex } from './shaders'
import { computeFit, estimateTextHeight, type Fit } from './fit'
import {
  CANVAS_ASPECT,
  FRIENDS_LAUNDRY_CUT,
  PORTRAIT_ACTORS,
  PORTRAIT_ANIM_BOXES,
  portraitGeom,
} from './portrait'
import { lumaThresholds } from './tones'
import type { TextureStore } from './textures'
import type { Frame } from '@/story/story.types'

/** Запас размера слоя, чтобы параллакс и покачивание камеры не открывали края. */
const LAYER_OVERSCAN = 1.25
/** Ближние слои v3 перекрывают персонажей с renderOrder = 10. */
const FOREGROUND_RENDER_ORDER = 20
/** Стилизация «чернила + розовый». Для сравнения с оригиналом: открыть страницу с `?ink=0`. */
const INK_STYLE = new URLSearchParams(location.search).get('ink') !== '0'
/** Толщина чёрной рамки шва между кадрами в v3, в мировых единицах (на каждый из двух кадров). */
const SEAM_V3 = 0.05
/** Размах неровности шва между кадрами, в мировых единицах. */
const TEAR = 0.22

/** Насколько слой может выходить за границу кадра (в долях FRAME_H): при покачивании у края виден запас своего кадра, а не соседний. */
const BAND_MARGIN = 0.16

/** Отладка: `?nofx=riso,bleed,snap,halftone` выключает «печатные» эффекты по одному (см. PRINT в shaders.ts). */
const NOFX = new Set((new URLSearchParams(location.search).get('nofx') ?? '').split(','))
/** На «лёгком» профиле дорогие эффекты слоёв выключены (см. quality.ts). */
const HEAVY = new Set(['riso', 'bleed'])
const fxOn = (name: string) => (ART_V3 && !NOFX.has(name) && !(LITE && HEAVY.has(name)) ? 1 : 0)

/** Сила растра воздушной перспективы по слоям: чем дальше слой, тем гуще точки к низу кадра. */
const HALFTONE: Record<string, number> = { far: 1, back: 0.55 }

/** В вертикальной версии на стене и так много штриховки: растр мягче. */
const PORTRAIT_HALFTONE = 0.5

/**
 * Вход обложки в духе нарезки аниме-опенинга: небо остаётся, остальное врывается с разных сторон.
 * Дома (back) и крыши с антеннами (mid) нарисованы друг на друге (на обложке mid едет вместе с back), поэтому у них одно направление и одна задержка: иначе антенна отрывается от дома.
 * Направление и расстояние (мировые единицы; кадр ~18 в ширину и 10 в высоту), задержка и длительность рывка, с.
 */
const INTRO_DIR: Record<string, [number, number]> = { back: [-34, 0], mid: [-34, 0], near: [0, -16], actor: [26, -3] }
/** Вертикальный набор: дома запечены в far (стоят на месте), а вентблок с антенной (mid) стоит на крыше у парапета, поэтому поднимается снизу вместе с near. */
const INTRO_DIR_PORTRAIT: Record<string, [number, number]> = { ...INTRO_DIR, mid: [0, -16] }
const INTRO_DELAY_PORTRAIT: Record<string, number> = { mid: 0.3 }
const INTRO_DELAY: Record<string, number> = { back: 0.05, mid: 0.05, near: 0.3, actor: 0.5 }
/** Отладка: `?introslow=6` растягивает вход обложки в 6 раз. */
const INTRO_SECONDS = 0.75 * (Number(new URLSearchParams(location.search).get('introslow')) || 1)

/** Сюжетные предметы скрыты, пока их не включит триггер (см. `setLayerVisible`). */
const HIDDEN_UNTIL_TRIGGER: readonly string[] = ['obj_idea']

interface Layer {
  name: string
  mesh: Mesh<PlaneGeometry, ShaderMaterial>
  aspect: number
  depth: number
  zoom: number
  /** Глубина слоя в покое (z, мировые единицы). */
  baseZ: number
  /** Компенсация перспективы: слой на глубине z выглядит так же, как на z = 0. */
  k: number
  baseW: number
  baseH: number
  /** Нижняя и верхняя границы кадра на этой глубине: соседние кадры не заползают друг на друга. */
  band: Vector2
  /** Покадровая анимация: прямоугольник на слое (доли, центр и размер) и ячейка листа по времени. */
  anim?: { spec: AnimSpec; cx: number; cy: number; w: number; h: number }
}

/** Эффекты слоя (motion.ts) в виде uniform'ов шейдера. Без движения (`reduced`) эффекты выключены, кроме мгновенного показа. */
function fxUniforms(frameId: string, layer: string, boil: boolean, reduced: boolean, portrait = false) {
  // у вертикального набора имена слоёв с префиксом `p_`, а рамка эффекта — своя; нет её — эффект выключен
  const found = ART_V3 && !reduced ? LAYER_FX.find((f) => f.frame === frameId && f.layer === layer.replace(/^p_/, '')) : undefined
  const fx = found && (!portrait || found.pbox) ? found : undefined
  const [x0, y0, x1, y1] = (portrait ? fx?.pbox : fx?.box) ?? [0, 0, 1, 1]
  return {
    uTime: { value: 0 },
    uBoil: { value: boil && ART_V3 && !reduced ? BOIL_AMP : 0 },
    // рамка в uv: ось y смотрит вверх, поэтому верх/низ меняются местами
    uFxBox: { value: new Vector4(x0, 1 - y1, x1, 1 - y0) },
    uFx: { value: new Vector4(fx ? FX_CODES[fx.mode] : 0, fx?.amp ?? 0, fx?.freq ?? 0, fx?.period ?? 1) },
    uAppearAt: { value: -1e4 },
  }
}

const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1)
const smooth01 = (v: number) => {
  const t = clamp01(v)
  return t * t * (3 - 2 * t)
}

/** Один кадр манги в мире сцены: фоновые слои на разной глубине и персонажи. */
export class FrameView {
  readonly group = new Group()
  /** Положение центра кадра в мире. */
  private centerY = 0
  /** Вписывание кадра в экран (на телефоне кадр меньше экрана, см. fit.ts). */
  private fit: Fit = computeFit(16, 9)

  private constructor(
    private readonly layers: Layer[],
    private readonly actors: Actor[],
    private readonly reduced: boolean,
    private readonly frame: Frame,
    /** Кадр собран из вертикального набора (см. portrait.ts). */
    readonly portrait: boolean,
  ) {
    layers.forEach((l) => this.group.add(l.mesh))
    actors.forEach((a) => {
      if (a.shadow) this.group.add(a.shadow)
      this.group.add(a.mesh)
    })
  }

  static async create(frame: Frame, textures: TextureStore, reduced: boolean, portrait = false): Promise<FrameView> {
    const geometry = new PlaneGeometry(1, 1)
    const layers = await Promise.all(
      (portrait ? portraitLayers(frame.id) : frameLayers(frame.id)).map(async ({ name, depth, zoom, z }, order): Promise<Layer> => {
        const map: Texture = await textures.load(layerUrl(frame.id, name), () => layerCanvas(name, frame.tint))
        const image = map.image as { width: number; height: number }
        const k = (CAMERA_DISTANCE - z) / CAMERA_DISTANCE
        const band = new Vector2()
        const material = new ShaderMaterial({
          vertexShader: layerVertex,
          fragmentShader: layerFragment,
          // дальний слой v3 непрозрачный (небо, стена, пол): без смешивания каждый пиксель дешевле, а он занимает весь экран
          transparent: !(ART_V3 && (name === 'far' || name === 'p_far')),
          depthTest: false,
          uniforms: {
            uMap: { value: map },
            uTexel: { value: new Vector2(1 / image.width, 1 / image.height) },
            // пороги яркости нужны только старому стилю; у v3 арт уже в стиле, а чтение пикселей с канваса на каждый слой дорогое
            uQ: { value: ART_V3 ? new Vector3(0, 0, 0) : new Vector3(...lumaThresholds(map.image as CanvasImageSource, frame.night)) },
            uInk: { value: INK_STYLE && !ART_V3 ? 1 : 0 },
            uAspect: { value: image.width / image.height },
            uK: { value: k },
            uBand: { value: band },
            uTear: { value: ART_V3 ? 0 : TEAR },
            // v3: тонкая чёрная рамка шва на каждом слое (края всех слоёв совпадают); старый стиль — широкая кромка только у far
            uTearInk: { value: ART_V3 || name === 'far' ? 1 : 0 },
            uCut: { value: new Vector4(0, 0, 0, 0) },
            uSlide: { value: new Vector2(0, 0) },
            uSkew: { value: 0 },
            uSeam: { value: ART_V3 ? SEAM_V3 : 0.16 },
            // «печатные» эффекты v3 (см. PRINT в shaders.ts); у старого стиля и листов-спрайтов выключены
            uRiso: { value: fxOn('riso') },
            uBleed: { value: fxOn('bleed') },
            uSnap: { value: fxOn('snap') * 0.6 },
            uHalftone: { value: fxOn('halftone') * (HALFTONE[name.replace(/^p_/, '')] ?? 0) * (portrait ? PORTRAIT_HALFTONE : 1) },
            uHide: { value: 0 },
            uGrid: { value: new Vector2(1, 1) },
            uCell: { value: 0 },
            ...fxUniforms(frame.id, name, true, reduced, portrait),
          },
        })
        const mesh = new Mesh(geometry, material)
        mesh.position.z = z
        mesh.renderOrder = ART_V3 && (name === 'near' || name === 'fore')
          ? FOREGROUND_RENDER_ORDER + (name === 'fore' ? 1 : 0)
          : order
        mesh.visible = !HIDDEN_UNTIL_TRIGGER.includes(name.replace(/^p_/, ''))
        return {
          name,
          mesh,
          baseZ: z,
          aspect: image.width / image.height,
          depth,
          zoom,
          k,
          baseW: 1,
          baseH: 1,
          band,
        }
      }),
    )
    const anims = ART_V3 ? await FrameView.createAnims(frame, textures, geometry, layers.length, portrait) : []
    // A sprite owns the visible motion only after its texture actually loaded.
    for (const sprite of anims) {
      const stable = sprite.anim?.spec.stabilizeLayer
      if (!stable) continue
      const name = portrait ? `p_${stable}` : stable
      const source = layers.find((layer) => layer.name === name)
      if (!source) continue
      source.mesh.material.uniforms.uFx!.value.set(0, 0, 0, 1)
      source.mesh.material.uniforms.uBoil!.value = 0
      // у «Друзей» в вертикали старая ткань вырезается из слоя: лист рисует её сам
      if (portrait && sprite.anim?.spec.id === 'friends_laundry') {
        const [x0, y0, x1, y1] = FRIENDS_LAUNDRY_CUT
        source.mesh.material.uniforms.uCut!.value.set(x0, 1 - y1, x1, 1 - y0)
      }
    }
    const actors = await Promise.all(frame.actors.map((cfg) => Actor.create(cfg, textures, reduced,
      (frame.lines ?? []).flatMap((line, index) => line.who === cfg.id ? [index] : []),
      portrait ? PORTRAIT_ACTORS[frame.id]?.[cfg.id] : undefined)))
    return new FrameView([...layers, ...anims], actors, reduced, frame, portrait)
  }

  /** Слои анимаций кадра; листы, которых ещё нет, пропускаются. */
  private static async createAnims(
    frame: Frame,
    textures: TextureStore,
    geometry: PlaneGeometry,
    firstOrder: number,
    portrait: boolean,
  ): Promise<Layer[]> {
    const base = portrait ? portraitLayers(frame.id) : frameLayers(frame.id)
    const made = await Promise.all(
      ANIMS.filter((a) => a.frame === frame.id).map(async (spec, i): Promise<Layer | null> => {
        const target = base.find((l) => l.name === (portrait ? `p_${spec.layer}` : spec.layer))
        const box = portrait ? PORTRAIT_ANIM_BOXES[spec.id] : spec.box
        const url = spec.requiresApproval ? acceptedArt(spec.id) : `/art/v3/${frame.id}/${spec.file}`
        if (!target || !url || !box) return null
        const sheet = await textures.loadOptional(url)
        if (!sheet) return null
        // ячейки листа не должны «подтекать» друг в друга через мипмапы
        sheet.generateMipmaps = false
        sheet.minFilter = LinearFilter
        const k = (CAMERA_DISTANCE - target.z) / CAMERA_DISTANCE
        const band = new Vector2()
        const [x0, y0, x1, y1] = box
        const material = new ShaderMaterial({
          vertexShader: layerVertex,
          fragmentShader: layerFragment,
          transparent: true,
          depthTest: false,
          uniforms: {
            uMap: { value: sheet },
            uTexel: { value: new Vector2(1, 1) },
            uQ: { value: new Vector3(0, 0, 0) },
            uInk: { value: 0 },
            uAspect: { value: portrait ? CANVAS_ASPECT : LAYER_ASPECT },
            uK: { value: k },
            uBand: { value: band },
            uTear: { value: 0 },
            uTearInk: { value: 0 },
            uSeam: { value: SEAM_V3 },
            uCut: { value: new Vector4(0, 0, 0, 0) },
            uSlide: { value: new Vector2(0, 0) },
            uSkew: { value: 0 },
            // шейдер общий со слоями: без явных нулей uniform'ы остаются от предыдущей отрисовки и портят лист
            uRiso: { value: 0 },
            uBleed: { value: 0 },
            uSnap: { value: 0 },
            uHalftone: { value: 0 },
            uHide: { value: 0 },
            uGrid: { value: new Vector2(spec.cols, spec.rows) },
            uCell: { value: spec.poster },
            ...fxUniforms(frame.id, '', false, true),
          },
        })
        const mesh = new Mesh(geometry, material)
        mesh.position.z = target.z
        mesh.renderOrder = firstOrder + i // выше слоёв фона и предметов, но ниже персонажей и ближних слоёв
        return {
          name: `anim_${spec.id}`,
          mesh,
          baseZ: target.z,
          aspect: portrait ? CANVAS_ASPECT : LAYER_ASPECT,
          depth: target.depth,
          zoom: target.zoom,
          k,
          baseW: 1,
          baseH: 1,
          band,
          anim: { spec, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 },
        }
      }),
    )
    return made.filter((l): l is Layer => l !== null)
  }

  /** Показывает или прячет слой по имени, например `obj_idea` после выбора идеи. */
  setLayerVisible(name: string, visible: boolean) {
    for (const l of this.layers) {
      if (l.name.replace(/^p_/, '') !== name) continue
      l.mesh.visible = visible
      if (visible) l.mesh.material.uniforms.uAppearAt!.value = performance.now() / 1000
    }
  }

  /** @param centerY положение центра кадра в мире */
  setBand(centerY: number) {
    this.centerY = centerY
  }

  resize(viewW: number, viewH: number) {
    if (this.portrait) {
      // вертикальный набор: холст на весь экран, героев ставят по пикселям холста (portrait.ts)
      const geom = portraitGeom(viewW, viewH)
      this.fit = { s: 1, vHalfW: geom.halfW, dx: 0, dy: 0, bandTop: 0, bandH: 1, spread: 1 }
      for (const l of this.layers) {
        l.baseH = geom.height * l.k
        l.baseW = l.baseH * l.aspect
      }
      for (const a of this.actors) a.setPortrait(geom)
      return
    }
    this.fit = computeFit(viewW, viewH, this.frame.mobile, estimateTextHeight(this.frame, viewW))
    const width = this.fit.vHalfW * 2
    for (const l of this.layers) {
      const height = Math.max(FRAME_H, width / l.aspect) * LAYER_OVERSCAN * l.k * this.fit.s
      l.baseH = height
      l.baseW = height * l.aspect
    }
    for (const a of this.actors) a.setFit(this.fit)
  }

  /**
   * @param lf прогресс кадра относительно экрана: 0 — кадр ровно на экране
   * @param camY положение камеры по вертикали в мире
   * @param pointer курсор, -1..1 (y вверх); горизонтальное смещение слоёв даёт сама перспектива
   */
  update(
    dt: number,
    time: number,
    lf: number,
    camY: number,
    pointer: { x: number; y: number },
    parallax: number,
    /** 0 — слои не едут и не наезжают при скролле (кадр в рамке «страницы»), 1 — глубина при скролле как в полноэкранном виде. */
    scrollDepth = 1,
  ) {
    const arrive = 1 - clamp01(Math.abs(lf))
    // запас за границей есть только у кадра, который почти на экране: у соседей к середине перехода он сходит на нет,
    // и их слои не накладываются друг на друга
    const fit = this.fit
    const margin = BAND_MARGIN * (1 - clamp01(Math.abs(lf) * 2))
    // видимая позиция точки относительно оси камеры домножается на k: так слой на глубине z не «уезжает» от своего места
    const world = (yApp: number, k: number) => camY + (yApp - camY) * k

    for (const l of this.layers) {
      const zoom = 1 + l.zoom * arrive * parallax * scrollDepth
      const a = l.anim
      // анимация — прямоугольник внутри слоя: размер и сдвиг считаются от размеров слоя
      l.mesh.scale.set(l.baseW * zoom * (a?.w ?? 1), l.baseH * zoom * (a?.h ?? 1), 1)
      const yApp = this.centerY + fit.dy - lf * FRAME_H * l.depth * scrollDepth
      l.mesh.position.y = world(yApp, l.k) - this.centerY - (a ? (a.cy - 0.5) * l.baseH * zoom : 0)
      l.mesh.position.x = fit.dx * l.k + (a ? (a.cx - 0.5) * l.baseW * zoom : 0)
      l.mesh.material.uniforms.uTime!.value = time
      if (a) l.mesh.material.uniforms.uCell!.value = animCell(a.spec, time, this.reduced)

      l.band.set(
        world(this.centerY + fit.dy - FRAME_H * fit.s * (0.5 + margin), l.k),
        world(this.centerY + fit.dy + FRAME_H * fit.s * (0.5 + margin), l.k),
      )
    }
    // чернильный разлив: в «странице» кадр проявляется из чёрной заливки, пока подъезжает на экран
    // чернильный разлив только на панелях и не на слабых устройствах: на весь экран он заливает кадр чёрным
    const hide = scrollDepth === 0 && !this.reduced && !LITE && !this.portrait ? smooth01((Math.abs(lf) - 0.3) / 0.6) : 0
    for (const l of this.layers) l.mesh.material.uniforms.uHide!.value = hide
    this.updateIntro(time)
    for (const a of this.actors) {
      a.update(dt, time, lf, pointer.x)
      if (this.frame.id === 'cover' && !this.reduced) a.setSlide(...this.actorSlide(time))
      a.setHide(hide)
    }
  }

  /** Вход обложки: слои и герой «поднимаются» из глубины по оси z, дальние первыми, с лёгким перелётом. */
  private introAt: number | null = null

  /** Сколько осталось проехать слою (1 — за кадром, 0 — на месте): быстрый рывок и мягкая остановка, как в нарезке аниме-опенинга. */
  private introLeft(time: number, key: string): number {
    // до запуска все слои за кадром: под экраном загрузки их не видно
    const delay = (this.portrait ? INTRO_DELAY_PORTRAIT[key] : undefined) ?? INTRO_DELAY[key] ?? 0
    const t = this.introAt === null ? 0 : clamp01((time - this.introAt - delay) / INTRO_SECONDS)
    return t >= 1 ? 0 : Math.pow(2, -10 * t) * (1 - t)
  }

  startIntro(time: number) {
    if (this.introAt === null) this.introAt = time
  }

  private updateIntro(time: number) {
    if (this.frame.id !== 'cover' || this.reduced) return
    for (const l of this.layers) {
      const key = l.anim ? 'mid' : l.name.replace(/^p_/, '')
      const dir = (this.portrait ? INTRO_DIR_PORTRAIT : INTRO_DIR)[key]
      const left = this.introLeft(time, key)
      ;(l.mesh.material.uniforms.uSlide!.value as Vector2).set(dir ? dir[0] * left : 0, dir ? dir[1] * left : 0)
      // скос только у горизонтальных заездов: тянется в сторону движения
      l.mesh.material.uniforms.uSkew!.value = dir && dir[0] !== 0 ? Math.sign(dir[0]) * left * 0.14 : 0
    }
  }

  /**
   * Эффекты входа для сцены: `streak` — скоростные линии, пока что-то ещё едет; `flash` и `shake` — удар, когда всё встало на место.
   * Для остальных кадров и без движения нули.
   */
  introFx(time: number): { streak: number; flash: number; shake: number } {
    const zero = { streak: 0, flash: 0, shake: 0 }
    if (this.frame.id !== 'cover' || this.reduced || this.introAt === null) return zero
    const streak = Math.max(this.introLeft(time, 'back'), this.introLeft(time, 'near'), this.introLeft(time, 'actor'))
    const impactAt = this.introAt + INTRO_DELAY.actor! + INTRO_SECONDS
    const since = time - impactAt
    const hit = since < 0 ? 0 : Math.exp(-since * 9)
    return { streak: since < 0 ? streak : 0, flash: since < 0.4 ? hit * 0.85 : 0, shake: since < 0.7 ? hit : 0 }
  }

  /** Смещение героя на входе обложки (мировые единицы). */
  private actorSlide(time: number): [number, number] {
    const left = this.introLeft(time, 'actor')
    return [INTRO_DIR.actor![0] * left, INTRO_DIR.actor![1] * left]
  }

  /** Called even when this frame is culled, so leaving always resets speech. */
  setActive(active: boolean, time: number) {
    // вход обложки запускает не активация кадра, а `startIntro` (когда спадает экран загрузки)
    for (const actor of this.actors) actor.setFrameActive(active, time)
  }

  /** Текстуры слоёв этого кадра в видеопамяти (герои и лица общие между кадрами и не выгружаются). */
  resident = true

  private layerTextures(): Texture[] {
    return this.layers.map((l) => l.mesh.material.uniforms.uMap!.value as Texture)
  }

  /** Освобождает GPU-копии слоёв: когда кадр снова нужен, three.js загрузит их заново из ОЗУ. */
  evict() {
    this.resident = false
    for (const t of new Set(this.layerTextures())) t.dispose()
  }

  warm(renderer: WebGLRenderer) {
    this.resident = true
    for (const t of new Set(this.layerTextures())) renderer.initTexture(t)
  }

  dispose() {
    this.layers.forEach((l) => l.mesh.material.dispose())
    this.layers[0]?.mesh.geometry.dispose()
    this.actors.forEach((a) => a.dispose())
  }
}
