import { MathUtils, Mesh, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderer } from 'three'
import { FrameView } from './FrameView'
import { CAMERA_DISTANCE, FRAME_H, SWAY_X, SWAY_Y } from './rigs'
import { overlayFragment, overlayVertex } from './shaders'
import { TextureStore } from './textures'
import type { Frame } from '@/story/story.types'
import { activeFrameIndex } from './characterAnims'
import { usePortrait } from './portrait'
import { LITE } from './quality'

/** Верхняя граница плотности пикселей; ниже её по необходимости опускает адаптивное качество (QUALITY_SCALE). */
const MAX_DPR = 2
/** Кадры дальше этого расстояния (в экранах) от камеры не рисуются. */
const VISIBLE_RANGE = 1.3
/** В версии «страница» соседний кадр за пределами экрана не рисуется: меньше перекрытий слоёв. */
const PAGE_VISIBLE_RANGE = 0.99
const SCROLL_SMOOTHING = 9
/** Простой: сколько секунд ничего не двигалось и частота в простое (кадров в секунду = 1 / IDLE_FRAME_S). */
const IDLE_SCROLL_S = 1.2
const IDLE_FRAME_S = 1 / 30
/** Кадры дальше этого расстояния (в экранах) от текущего выгружаются из видеопамяти, ближе — греются заранее. */
const EVICT_FROM = 3
/** Столько кадров ждём до показа страницы; остальные грузятся в фоне. */
const INITIAL_FRAMES = 2
/** Сколько секунд скролл должен стоять, чтобы фоновая загрузка продолжилась. */
const CALM_AFTER = 0.5
/** Множители разрешения для адаптивного качества (уровень 0 — полное). */
const QUALITY_SCALE = [1, 0.85, 0.72]
/** Скоростные линии появляются от этой скорости прокрутки (кадров/с) и выходят на полную силу через SPAN. */
const SPEED_LINES_FROM = 0.9
const SPEED_LINES_SPAN = 1.6
const POINTER_SMOOTHING = 5
/** Покачивание без ввода: через сколько секунд после последнего движения мыши/наклона и с какой амплитудой (доли хода курсора). */
const IDLE_AFTER = 3
const IDLE_X = 0.5
const IDLE_Y = 0.22
/** Верхняя граница dt, чтобы после паузы вкладки анимация не прыгала. */
const MAX_DT = 0.1

/** Один fixed-canvas: все кадры стоят в мире друг под другом, камера едет за скроллом. */
export class Stage {
  private readonly renderer: WebGLRenderer
  // угол обзора подобран так, что плоскость z = 0 (персонажи) занимает ровно высоту кадра
  private readonly camera = new PerspectiveCamera(
    MathUtils.radToDeg(2 * Math.atan(FRAME_H / 2 / CAMERA_DISTANCE)),
    1,
    0.1,
    80,
  )
  private readonly scene = new Scene()
  private readonly textures = new TextureStore()
  private readonly overlay: Mesh<PlaneGeometry, ShaderMaterial>
  /** Кадры появляются по мере загрузки: пока кадр грузится, его место пусто (null). */
  private views: (FrameView | null)[] = []
  private size = { w: 1, h: 1 }
  private disposed = false
  /** Триггеры слоёв, пришедшие раньше, чем кадр загрузился. */
  private pendingLayers: [number, string, boolean][] = []
  private raf = 0
  private last = 0
  private scroll = 0
  private scrollTarget = 0
  /** Сглаженная скорость прокрутки в кадрах/с: питает скоростные линии. */
  private scrollSpeed = 0
  private lastScroll = 0
  private pointer = { x: 0, y: 0 }
  private pointerTarget = { x: 0, y: 0 }
  /** Лёгкое покачивание, когда ни мыши, ни наклона нет (телефон без датчика): без него параллакса не видно. */
  private idleSway = false
  private lastPointerAt = -1e9
  /** Время последнего движения скролла (с): фоновая загрузка ждёт, пока страница не успокоится. */
  private lastMovedAt = -1e9
  /** Адаптивное разрешение: средняя длительность кадра и текущий уровень (0 — полное). */
  private frameAvg = 1 / 60
  private quality = 0
  private lastQualityChange = 0

  /** Бросает ошибку, если WebGL недоступен. */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly frames: Frame[],
    private readonly reduced: boolean,
    /** Без сглаживания скролла: слой страницы (DOM) должен двигаться ровно вместе со сценой. */
    private readonly instantScroll = false,
    /** Вызывается в начале каждого кадра: страница двигает DOM в том же rAF, что и сцена. */
    private readonly beforeRender?: () => void,
    /** Кадр загружен и добавлен в сцену: UI убирает заглушку. */
    private readonly onFrameReady?: (index: number) => void,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_DPR))
    this.textures.setRenderer(this.renderer)
    this.renderer.setClearColor('#0c0c0c')
    this.camera.position.z = CAMERA_DISTANCE

    this.overlay = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        vertexShader: overlayVertex,
        fragmentShader: overlayFragment,
        // в «странице» арт на весь экран, тёмные углы виньетки там лишние (раньше их закрывала бумажная рамка)
        uniforms: { uTime: { value: 0 }, uSpeed: { value: 0 }, uAspect: { value: 1 }, uFlash: { value: 0 }, uVig: { value: instantScroll ? 0.12 : 0.45 } },
        transparent: true,
        premultipliedAlpha: true,
        depthTest: false,
      }),
    )
    this.overlay.frustumCulled = false
    this.overlay.renderOrder = 100
    this.scene.add(this.overlay)
  }

  /** Ждёт только первые кадры; остальные догружаются в фоне, ближайшие к текущему — первыми. */
  async init(): Promise<void> {
    this.views = this.frames.map(() => null)
    this.size = { w: this.canvas.clientWidth || 1, h: this.canvas.clientHeight || 1 }
    const first = Math.min(INITIAL_FRAMES, this.frames.length)
    await Promise.all(Array.from({ length: first }, (_, i) => this.loadFrame(i, false)))
    void this.loadRest(first)
  }

  private async loadFrame(i: number, gradual: boolean): Promise<void> {
    const frame = this.frames[i]!
    const view = await FrameView.create(frame, this.textures, this.reduced, usePortrait(frame.id, this.size.w, this.size.h))
    if (this.disposed) {
      view.dispose()
      return
    }
    view.group.position.y = -i * FRAME_H
    view.setBand(-i * FRAME_H)
    view.resize(this.size.w, this.size.h)
    for (const [index, layer, visible] of this.pendingLayers) if (index === i) view.setLayerVisible(layer, visible)
    // текстуры в видеопамять: у фоновых кадров по одной за отрисовку, чтобы скролл не подвисал
    await this.textures.warm(this.renderer, gradual ? () => this.whenCalm() : undefined)
    if (this.disposed) {
      view.dispose()
      return
    }
    // смена режима (поворот экрана): старый вид кадра уходит, когда новый готов
    const old = this.views[i]
    if (old) {
      this.scene.remove(old.group)
      old.dispose()
    }
    this.scene.add(view.group)
    this.views[i] = view
    this.onFrameReady?.(i)
  }

  private async loadRest(from: number): Promise<void> {
    const todo = new Set<number>()
    for (let i = from; i < this.frames.length; i++) todo.add(i)
    while (todo.size && !this.disposed) {
      const active = Math.round(this.scrollTarget)
      let next = -1
      for (const i of todo) if (next < 0 || Math.abs(i - active) < Math.abs(next - active)) next = i
      todo.delete(next)
      await this.whenCalm()
      try {
        await this.loadFrame(next, true)
      } catch (err) {
        console.warn(`[stage] frame ${next} failed to load`, err)
      }
      await new Promise((resolve) => setTimeout(resolve, 60))
    }
  }

  /** @param frame непрерывный номер кадра: scrollTop / высота кадра */
  setScroll(frame: number) {
    this.scrollTarget = frame
  }

  /** Включает сюжетный слой кадра, например вспышку идеи. */
  setLayerVisible(frameId: string, layer: string, visible: boolean) {
    const i = this.frames.findIndex((f) => f.id === frameId)
    const view = this.views[i]
    if (view) view.setLayerVisible(layer, visible)
    else this.pendingLayers.push([i, layer, visible])
  }

  /** @param x,y положение курсора в -1..1 (y вверх) */
  setPointer(x: number, y: number) {
    this.pointerTarget = { x, y }
    this.lastPointerAt = performance.now() / 1000
  }

  /** Сводка для отладки (`?gyro=debug`): частота, режим, память GPU и вызовы отрисовки. */
  stats() {
    const info = this.renderer.info
    return {
      fps: Math.round(this.fpsAvg),
      worstMs: Math.round(this.worstMs),
      idle: this.idleNow,
      quality: QUALITY_SCALE[this.quality]!,
      textures: info.memory.textures,
      calls: info.render.calls,
      triangles: info.render.triangles,
      frames: this.views.filter((v) => v && v.resident).length,
    }
  }

  private residencyAt = 0

  /** Выгружает из видеопамяти текстуры слоёв кадров дальше EVICT_FROM экранов и заранее возвращает ближние. Картинка остаётся в ОЗУ. */
  private manageResidency(time: number) {
    if (time - this.residencyAt < 0.8) return
    this.residencyAt = time
    const active = Math.round(this.scrollTarget)
    let warmed = false
    this.views.forEach((view, i) => {
      if (!view) return
      const far = Math.abs(i - active) >= EVICT_FROM
      if (far && view.resident) view.evict()
      else if (!far && !view.resident && !warmed) {
        // по одному кадру за проход, чтобы не было подвисания
        view.warm(this.renderer)
        warmed = true
      }
    })
  }

  /** Запускает вход обложки (слои взлетают из глубины); вызывать, когда спал экран загрузки. */
  playIntro() {
    this.introUntil = performance.now() / 1000 + 3 * (Number(new URLSearchParams(location.search).get('introslow')) || 1)
    this.views[0]?.startIntro(performance.now() / 1000)
  }

  /** Включает покачивание камеры, пока нет ввода от мыши или датчика. */
  setIdleSway(on: boolean) {
    this.idleSway = on
  }

  private reloading = false

  /** Если после поворота экрана кадру нужен другой набор артов (вертикальный/горизонтальный), пересобирает его. */
  private async reloadChangedModes(): Promise<void> {
    if (this.reloading || this.disposed) return
    this.reloading = true
    try {
      for (let i = 0; i < this.views.length; i++) {
        const view = this.views[i]
        if (view && view.portrait !== usePortrait(this.frames[i]!.id, this.size.w, this.size.h)) {
          await this.loadFrame(i, true)
        }
      }
    } finally {
      this.reloading = false
    }
  }

  /** Ждёт, пока скролл не стоит на месте: подгрузка кадров не должна мешать листанию. */
  private async whenCalm(): Promise<void> {
    while (!this.disposed && performance.now() / 1000 - this.lastMovedAt < CALM_AFTER) {
      await new Promise((resolve) => setTimeout(resolve, 120))
    }
  }

  resize(width: number, height: number) {
    if (!width || !height) return
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.overlay.material.uniforms.uAspect!.value = width / height
    this.camera.updateProjectionMatrix()
    this.size = { w: width, h: height }
    this.views.forEach((v) => v?.resize(width, height))
    void this.reloadChangedModes()
  }

  start() {
    if (this.raf) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.tick)
    document.addEventListener('visibilitychange', this.onVisibility)
  }

  stop() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    document.removeEventListener('visibilitychange', this.onVisibility)
  }

  dispose() {
    this.disposed = true
    this.stop()
    this.views.forEach((v) => v?.dispose())
    this.overlay.geometry.dispose()
    this.overlay.material.dispose()
    void this.textures.dispose()
    this.renderer.dispose()
  }

  // на скрытой вкладке цикл останавливается
  private onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
    } else if (!this.raf) {
      this.last = performance.now()
      this.raf = requestAnimationFrame(this.tick)
    }
  }

  /**
   * Подбирает разрешение под скорость устройства: если кадры дольше ~25 мс, снижает плотность пикселей, если запас есть — возвращает.
   * Всплески (подгрузка, пауза вкладки) в среднее не попадают.
   */
  private adaptQuality(raw: number, time: number) {
    if (raw > 0.1) return
    this.frameAvg += (raw - this.frameAvg) * 0.05
    const since = time - this.lastQualityChange
    let next = this.quality
    if (since > 2 && this.frameAvg > 0.03 && this.quality < QUALITY_SCALE.length - 1) next++
    else if (since > 8 && this.frameAvg < 0.0185 && this.quality > 0) next--
    if (next === this.quality) return
    this.quality = next
    this.lastQualityChange = time
    this.applyPixelRatio()
  }

  private applyPixelRatio() {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_DPR) * QUALITY_SCALE[this.quality]!)
    this.renderer.setSize(this.size.w, this.size.h, false)
  }

  /** Время (с) до которого идёт вход обложки: пока он идёт, рисуем на полной частоте. */
  private introUntil = 1e9
  private idleNow = false
  private fpsAvg = 60
  /** Самый долгий кадр (мс) за последнее окно в 2 с, только для отладочной строки: среднее fps рывки прячет. */
  private worstMs = 0
  private windowWorst = 0
  private windowStart = 0

  /** Простой: скролл стоит, мыши и наклона нет, входа нет — картинка меняется только медленными анимациями. */
  private isIdle(time: number): boolean {
    return (
      time > this.introUntil &&
      time - this.lastMovedAt > IDLE_SCROLL_S &&
      time - this.lastPointerAt > IDLE_SCROLL_S &&
      Math.abs(this.scrollTarget - this.scroll) < 0.002
    )
  }

  private tick = (now: number) => {
    const time = now / 1000
    const idle = this.isIdle(time)
    // в простое рисуем 30 кадров в секунду вместо 60: картинка та же, батарея и нагрев ниже
    if (idle && (now - this.last) / 1000 < IDLE_FRAME_S - 0.004) {
      this.raf = requestAnimationFrame(this.tick)
      return
    }
    this.beforeRender?.()
    const raw = (now - this.last) / 1000
    const dt = Math.min(raw, MAX_DT)
    this.last = now
    // кадры простоя (30 fps по замыслу) в среднее не берём, иначе счётчик занижает частоту после остановки скролла
    if (!idle && raw > 0 && raw < 0.5) {
      this.fpsAvg += (1 / raw - this.fpsAvg) * 0.05
      this.windowWorst = Math.max(this.windowWorst, raw * 1000)
      if (time - this.windowStart > 2) {
        this.worstMs = this.windowWorst
        this.windowWorst = 0
        this.windowStart = time
      }
    }
    // замеры частоты для адаптивного качества берём только на полной частоте
    if (!idle) this.adaptQuality(raw, time)
    this.idleNow = idle

    const k = (rate: number) => (this.reduced ? 1 : 1 - Math.exp(-dt * rate))
    this.scroll = this.instantScroll ? this.scrollTarget : this.scroll + (this.scrollTarget - this.scroll) * k(SCROLL_SMOOTHING)
    const swaying = this.idleSway && !this.reduced && time - this.lastPointerAt > IDLE_AFTER
    const targetX = swaying ? IDLE_X * Math.sin(time * 0.5) : this.pointerTarget.x
    const targetY = swaying ? IDLE_Y * Math.sin(time * 0.37 + 1) : this.pointerTarget.y
    this.pointer.x += (targetX - this.pointer.x) * k(POINTER_SMOOTHING)
    this.pointer.y += (targetY - this.pointer.y) * k(POINTER_SMOOTHING)

    // скоростные линии только в «странице» (там кадры листаются рывками) и без reduced motion
    const instant = Math.abs(this.scroll - this.lastScroll) / Math.max(dt, 1e-3)
    if (Math.abs(this.scroll - this.lastScroll) > 0.0005) this.lastMovedAt = time
    this.lastScroll = this.scroll
    this.scrollSpeed += (instant - this.scrollSpeed) * (1 - Math.exp(-dt * 8))
    this.overlay.material.uniforms.uSpeed!.value =
      this.instantScroll && !this.reduced && !LITE && !this.views[Math.round(this.scrollTarget)]?.portrait ? Math.min(Math.max((this.scrollSpeed - SPEED_LINES_FROM) / SPEED_LINES_SPAN, 0), 1) : 0

    const camY = -this.scroll * FRAME_H
    const parallax = this.reduced ? 0 : 1
    // вход обложки: скоростные линии на ходу, вспышка и тряска камеры на ударе
    const fx = this.views[0]?.introFx(time) ?? { streak: 0, flash: 0, shake: 0 }
    this.overlay.material.uniforms.uFlash!.value = fx.flash
    if (fx.streak > 0) this.overlay.material.uniforms.uSpeed!.value = Math.max(this.overlay.material.uniforms.uSpeed!.value, fx.streak * 0.9)
    const shakeX = Math.sin(time * 90) * 0.35 * fx.shake
    const shakeY = Math.cos(time * 77) * 0.25 * fx.shake
    // камера покачивается за курсором, но всегда смотрит в центр кадра: дальние слои сдвигаются меньше ближних
    this.camera.position.set(
      this.pointer.x * SWAY_X * parallax + shakeX,
      shakeY + camY + this.pointer.y * SWAY_Y * parallax * (this.instantScroll ? 0.6 : 1),
      CAMERA_DISTANCE,
    )
    this.camera.lookAt(0, camY, 0)
    const active = activeFrameIndex(this.scrollTarget, this.views.length)
    this.views.forEach((view, i) => {
      if (!view) return
      const lf = this.scroll - i
      view.setActive(i === active, time)
      view.group.visible = Math.abs(lf) < (this.instantScroll ? PAGE_VISIBLE_RANGE : VISIBLE_RANGE)
      if (view.group.visible) view.update(dt, time, lf, camY, this.pointer, parallax, this.instantScroll ? 0 : 1)
    })

    this.overlay.material.uniforms.uTime!.value = time
    this.manageResidency(time)
    this.renderer.render(this.scene, this.camera)
    this.raf = requestAnimationFrame(this.tick)
  }
}
