import { DoubleSide, LinearFilter, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector4, type Texture } from 'three'
import { dollCanvas } from './placeholders'
import { ACTOR_HEIGHT, FRAME_H, RIGS, faceUrl, poseUrl } from './rigs'
import { actorFragment, actorVertex, shadowFragment, shadowVertex } from './shaders'
import type { TextureStore } from './textures'
import type { ActorConfig } from '@/story/story.types'
import { characters } from '@/story/story.en'
import { ART_V3, acceptedArt, acceptedCharacterAnimation } from './art'
import { outcome } from '@/story/outcome'
import type { Fit } from './fit'
import { LITE } from './quality'
import { CANVAS_H, type PortraitActor, type PortraitGeom } from './portrait'
import { characterAnimationSample, SpeechTimeline } from './characterAnims'
import type { CharacterAnimationArt } from './characterAnim.types'

/** Доля полуширины кадра, до которой доходит персонаж при |x| = 1. */
const X_REACH = 0.8
/** Радианы фазы шага на единицу пройденного пути. */
const STRIDE = 2.2
const WALK_SPEED_REF = 2

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max)
const ease = (t: number) => t * t * (3 - 2 * t)

/** Персонаж кадра: одна картинка в вершинном шейдере. Идёт при скролле, дышит, смотрит на курсор. */
export class Actor {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>
  /** Штрихованная тень на полу (только v3). */
  readonly shadow: Mesh<PlaneGeometry, ShaderMaterial> | null = null
  private phase = 0
  private walk = 0
  private lastNx: number
  private facing = 1
  private hasMoved = false
  /** Вписывание кадра в экран: на телефоне кадр уменьшен, герои вместе с ним (см. fit.ts). */
  private fit: Fit = { s: 1, vHalfW: 1, dx: 0, dy: 0, bandTop: 0, bandH: 1, spread: 1 }
  private readonly feetY = -FRAME_H / 2 + 0.2
  private geom: PortraitGeom | null = null
  private readonly baseTexture: Texture
  private variantOn = false
  private readonly height: number

  private constructor(
    private readonly cfg: ActorConfig,
    base: Texture,
    face: Texture,
    private readonly reduced: boolean,
    private readonly speech: SpeechTimeline,
    private readonly animation: CharacterAnimationArt | undefined,
    faceAnim: Texture | null,
    poseB: Texture | null,
    poseGesture: Texture | null,
    /** Альтернативная поза «занял у него» (раздетый Гоша): когда есть и Лёха занял, подменяет основную. */
    private readonly variantBase: Texture | null = null,
    /** Место героя в вертикальной сцене (пиксели холста), если кадр собран из вертикального набора. */
    private readonly portraitPlace?: PortraitActor,
  ) {
    this.baseTexture = base
    const rig = RIGS[cfg.id]
    const image = base.image as { width: number; height: number }
    const height = FRAME_H * ACTOR_HEIGHT
    this.height = height
    const width = (height * image.width) / image.height

    const material = new ShaderMaterial({
      vertexShader: actorVertex,
      fragmentShader: actorFragment,
      transparent: true,
      depthTest: false,
      side: DoubleSide, // при зеркалировании scale.x = -1 грани разворачиваются
      uniforms: {
        uBase: { value: base },
        uFace: { value: face },
        uFaceBox: { value: new Vector4(...rig.faceBox) },
        uFaceAnim: { value: faceAnim ?? base },
        uHasFaceAnim: { value: faceAnim ? 1 : 0 },
        uFaceAnimBox: { value: new Vector4(...(animation?.face?.box ?? [0, 0, 1, 1])) },
        uFaceAnimGrid: { value: new Vector2(...(animation?.face?.grid ?? [4, 3])) },
        uFaceAnimCellSize: { value: new Vector2(...(animation?.face?.cellSize ?? [320, 320])) },
        uEyeCell: { value: 0 },
        uMouthCell: { value: 4 },
        uPoseB: { value: poseB ?? base },
        uPoseMix: { value: 0 },
        uPoseGesture: { value: poseGesture ?? base },
        uGestureMix: { value: 0 },
        uSize: { value: new Vector2(width, height) },
        uNeck: { value: new Vector2(...rig.neck) },
        uHip: { value: rig.hip },
        uTime: { value: 0 },
        uWalk: { value: 0 },
        uPhase: { value: 0 },
        uLook: { value: 0 },
        uFade: { value: 1 },
        uStyle: { value: ART_V3 ? 1 : 0 },
        // рисо-смещение дважды собирает героя: на «лёгком» профиле выключено
        uRiso: { value: LITE ? 0 : 1 },
        uHide: { value: 0 },
      },
    })
    this.mesh = new Mesh(new PlaneGeometry(width, height, 12, 36), material)
    this.mesh.position.y = this.feetY + height / 2
    this.mesh.renderOrder = 10
    if (ART_V3) {
      this.shadow = new Mesh(
        new PlaneGeometry(width, height),
        new ShaderMaterial({
          vertexShader: shadowVertex,
          fragmentShader: shadowFragment,
          transparent: true,
          depthTest: false,
          uniforms: { uBase: { value: base }, uSize: { value: new Vector2(width, height) }, uFlip: { value: 1 }, uHide: { value: 0 } },
        }),
      )
      this.shadow.position.y = this.feetY + height / 2 - 0.3
      this.shadow.renderOrder = 9
    }
    this.lastNx = cfg.from
  }

  static async create(cfg: ActorConfig, textures: TextureStore, reduced: boolean,
                      lineIndexes: readonly number[] = [], portraitPlace?: PortraitActor): Promise<Actor> {
    const hair = characters[cfg.id].hair
    const animation = acceptedCharacterAnimation(cfg.id)
    const variantUrl = ART_V3 && cfg.variantWhenBorrowed ? acceptedArt(`${cfg.id}_pose_${cfg.variantWhenBorrowed}`) : undefined
    const [base, legacyFace, faceAnim, poseB, poseGesture, variantBase] = await Promise.all([
      textures.load(poseUrl(cfg.id), () => dollCanvas(hair, null)),
      ART_V3 ? Promise.resolve(null) : textures.load(faceUrl(cfg.id, cfg.mood), () => dollCanvas(hair, cfg.mood)),
      !reduced && animation?.face ? textures.loadOptional(animation.face.url) : Promise.resolve(null),
      !reduced && animation?.poseB ? textures.loadOptional(animation.poseB) : Promise.resolve(null),
      !reduced && animation?.poseGesture ? textures.loadOptional(animation.poseGesture) : Promise.resolve(null),
      variantUrl ? textures.loadOptional(variantUrl) : Promise.resolve(null),
    ])
    if (faceAnim) {
      // Shared atlas configuration is identical for every actor using this URL.
      faceAnim.generateMipmaps = false
      faceAnim.minFilter = LinearFilter
    }
    return new Actor(cfg, base, legacyFace ?? base, reduced,
      new SpeechTimeline(lineIndexes), animation, faceAnim, poseB, poseGesture, variantBase, portraitPlace)
  }

  /** Frame entry starts a bounded visual speech schedule; exit closes the mouth. */
  setFrameActive(active: boolean, time: number) {
    this.speech.setActive(active && !this.reduced, time)
  }

  /**
   * @param lf прогресс кадра: от -1 (кадр ниже экрана) до 0 (кадр на экране)
   * @param pointerX положение курсора, -1..1
   */
  update(dt: number, time: number, lf: number, pointerX: number) {
    const nx = this.cfg.from + (this.cfg.to - this.cfg.from) * ease(clamp(lf + 1, 0, 1))
    // первый кадр: страницу могли открыть посреди скролла — не «бежим» к позиции
    const portrait = this.portraitPlace && this.geom ? { place: this.portraitPlace, geom: this.geom } : null
    const reach = portrait
      ? portrait.geom.halfW * X_REACH
      : this.fit.vHalfW * X_REACH * this.fit.spread * this.fit.s
    const dx = this.hasMoved ? (nx - this.lastNx) * reach : 0
    this.hasMoved = true
    this.lastNx = nx
    const speed = Math.abs(dx) / Math.max(dt, 1e-3)

    this.walk += (clamp(speed / WALK_SPEED_REF, 0, 1) - this.walk) * (1 - Math.exp(-dt * 10))
    this.phase += Math.abs(dx) * STRIDE
    if (Math.abs(dx) > 1e-4) this.facing = Math.sign(dx)

    let s: number
    if (portrait) {
      // конечная точка — из layout сцены; на подходе герой выходит с той стороны, откуда шёл бы в горизонтальной версии
      s = (portrait.geom.len(portrait.place.h)) / this.height
      this.mesh.position.x = portrait.geom.x(portrait.place.x) + (nx - this.cfg.to) * reach
      const feetY = portrait.place.feet === undefined ? portrait.geom.feetY : portrait.geom.y(portrait.place.feet * CANVAS_H + 6)
      this.mesh.position.y = feetY + (this.height * s) / 2
    } else {
      s = this.fit.s
      this.mesh.position.x = nx * reach + this.fit.dx
      this.mesh.position.y = this.fit.dy + s * this.feetY + (this.height * s) / 2
    }
    this.mesh.scale.set(this.facing * s, s, 1)
    this.mesh.position.x += this.slide[0]
    this.mesh.position.y += this.slide[1]
    if (this.shadow) {
      this.shadow.position.x = this.mesh.position.x
      this.shadow.position.y = this.mesh.position.y - 0.3 * s
      this.shadow.scale.set(s, s, 1)
      this.shadow.material.uniforms.uFlip!.value = this.facing
    }
    const u = this.mesh.material.uniforms
    // «занял у него»: подменяем тело на вариант (лицо и голова те же, так что моргание и речь ложатся как обычно)
    const variant = !!this.variantBase && outcome.borrowed
    if (variant !== this.variantOn) {
      this.variantOn = variant
      const tex = variant ? this.variantBase! : this.baseTexture
      u.uBase!.value = tex
      if (this.shadow) this.shadow.material.uniforms.uBase!.value = tex
    }
    const sample = characterAnimationSample(time, this.cfg.id, this.speech.mouthCell(time),
      this.animation?.posePeriod ?? 8, this.reduced)
    u.uTime!.value = sample.motionTime
    u.uWalk!.value = this.reduced ? 0 : this.walk
    u.uPhase!.value = this.reduced ? 0 : this.phase
    u.uLook!.value = this.reduced ? 0 : clamp((pointerX - nx * X_REACH) * this.facing, -1, 1)
    u.uEyeCell!.value = sample.eyes
    u.uMouthCell!.value = sample.mouth
    // у варианта своей второй позы и жеста нет: позы A/B и жест рисуют старое тело поверх нового
    u.uPoseMix!.value = variant || u.uPoseB!.value === this.baseTexture ? 0 : sample.pose
    u.uGestureMix!.value = variant || u.uPoseGesture!.value === this.baseTexture ? 0 : this.speech.gestureMix(time, this.reduced)
  }

  /** Вход обложки: герой заезжает со стороны; сдвиг в мировых единицах. */
  private slide: [number, number] = [0, 0]
  setSlide(x: number, y: number) {
    this.slide = [x, y]
  }

  setFit(fit: Fit) {
    this.fit = fit
  }

  /** Вертикальный режим: ставим героя по пикселям холста, масштаб — от высоты холста. */
  setPortrait(geom: PortraitGeom) {
    this.geom = geom
  }

  /** 0 — герой виден, 1 — скрыт чернильным разливом (переход между панелями). */
  setHide(value: number) {
    this.mesh.material.uniforms.uHide!.value = value
    if (this.shadow) this.shadow.material.uniforms.uHide!.value = value
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.shadow?.geometry.dispose()
    this.shadow?.material.dispose()
  }
}
