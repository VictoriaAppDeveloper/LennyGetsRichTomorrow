<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import DiveView, { type Dive } from '@/components/DiveView.vue'
import PanelFrame from '@/components/PanelFrame.vue'
import FrameOverlay from '@/components/FrameOverlay.vue'
import type { Stage } from '@/engine/Stage'
import { PAGE } from '@/story/layout'
import { frames, ui } from '@/story/story.en'
import { activeFrameIndex } from '@/engine/characterAnims'
import { computeFit, estimateTextHeight } from '@/engine/fit'
import { FRAME_H } from '@/engine/rigs'
import { usePortrait } from '@/engine/portrait'
import { gyroAvailable, gyroNeedsPermission, gyroStats, requestGyroPermission, startGyro } from '@/engine/gyro'
import { REDUCED, SYSTEM_REDUCED, enableMotion } from '@/engine/motionPref'

const canvas = ref<HTMLCanvasElement | null>(null)
const frameEls = ref<HTMLElement[]>([])
const track = ref<HTMLElement | null>(null)
/** Скроллится не документ, а этот контейнер: так адресная строка телефона не прячется и высота экрана не прыгает. */
const scroller = ref<HTMLElement | null>(null)
const active = ref(0)
const ready = ref(false)
/** Какие кадры уже в сцене: остальные грузятся в фоне, пока вместо них заглушка-«страница». */
const frameReady = ref<boolean[]>(frames.map(() => false))
const webglFailed = ref(false)
const dive = ref<Dive | null>(null)
/** Размер окна: от него зависит, насколько кадр уменьшен на узком экране (та же формула, что у сцены). */
const viewport = ref({ w: window.innerWidth, h: window.innerHeight })
/** Кадры, которым на этом экране подходит вертикальный набор артов (фон на весь экран, см. engine/portrait.ts). */
const portraits = computed(() => frames.map((f) => usePortrait(f.id, viewport.value.w, viewport.value.h)))
const fits = computed(() =>
  frames.map((f, i) => {
    if (!portraits.value[i]) {
      return computeFit(viewport.value.w, viewport.value.h, f.mobile, estimateTextHeight(f, viewport.value.w))
    }
    // вертикальный набор занимает экран целиком: ни панели, ни сдвига
    const halfW = (FRAME_H / 2) * (viewport.value.w / viewport.value.h)
    return { s: 1, vHalfW: halfW, dx: 0, dy: 0, bandTop: 0, bandH: 1, spread: 1 }
  }),
)
const fitStyle = (i: number) => {
  const fit = fits.value[i]!
  const px = viewport.value.h / FRAME_H
  return {
    '--fit-s': fit.s,
    '--fit-dx': `${fit.dx * px}px`,
    '--fit-dy': `${-fit.dy * px}px`,
    '--vaspect': portraits.value[i] ? viewport.value.w / viewport.value.h : fit.vHalfW / (FRAME_H / 2),
    '--band-top': `${fit.bandTop * 100}%`,
    '--band-h': `${fit.bandH * 100}%`,
  }
}
/** Наклон телефона: 'off' — нет датчика, 'ask' — ждёт тапа (разрешение), 'wait' — слушаем, сигнала пока нет, 'on' — работает. */
const tilt = ref<'off' | 'ask' | 'wait' | 'on'>('off')
/** `?gyro=debug`: показать, что видит датчик (для проверки на телефоне). */
const gyroDebug = new URLSearchParams(location.search).get('gyro') === 'debug'
const debugText = ref('')
let debugTimer = 0
let stopGyro: (() => void) | null = null

const reduced = REDUCED
const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth'
let stage: Stage | null = null
let resizeObserver: ResizeObserver | null = null

const frameHeight = () => scroller.value?.clientHeight || window.innerHeight
const scrollPos = () => scroller.value?.scrollTop ?? 0
const goTo = (i: number) =>
  scroller.value?.scrollTo({ top: Math.min(Math.max(i, 0), frames.length - 1) * frameHeight(), behavior })

/** «Страница»: DOM едет не от родного скролла, а от transform в том же rAF, что и сцена, — без рассинхрона и дрожи. */
function syncPage() {
  const h = frameHeight()
  stage?.setScroll(scrollPos() / h)
  if (track.value) track.value.style.transform = `translate3d(0, ${-scrollPos()}px, 0)`
}

function onScroll() {
  const f = scrollPos() / frameHeight()
  active.value = activeFrameIndex(f, frames.length)
  stage?.setScroll(f)
}

function onPointer(e: PointerEvent) {
  // палец тянет страницу: его координаты не должны дёргать параллакс (за него отвечает наклон)
  if (e.pointerType === 'touch') return
  stage?.setPointer((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2)
}

let asking = false

/**
 * Наклон: слушаем сразу (Android разрешения не просит, события просто пойдут), а на iOS показываем кнопку
 * и пробуем запросить доступ при первом тапе: Safari разрешает это только из жеста пользователя.
 */
function setupTilt() {
  if (reduced || !gyroAvailable()) return
  stopGyro = startGyro((x, y) => {
    stage?.setPointer(x, y)
    if (tilt.value !== 'on') tilt.value = 'on'
  })
  if (gyroNeedsPermission()) {
    tilt.value = 'ask'
    window.addEventListener('click', askTilt, { once: true })
  } else {
    tilt.value = 'wait'
  }
}

async function askTilt() {
  if (asking || tilt.value === 'on') return
  asking = true
  const granted = await requestGyroPermission()
  asking = false
  if (!granted) tilt.value = 'off'
}

/** Пока открыт крупный план, вспышка ждёт: её «выскакивание» должно быть видно на сцене, а не под диалогом. */
let pendingFlash: [string, string][] = []
const flash = (frameId: string, layer: string) => {
  if (dive.value) pendingFlash.push([frameId, layer])
  else stage?.setLayerVisible(frameId, layer, true)
}
function closeDive() {
  dive.value = null
  pendingFlash.forEach(([frameId, layer]) => stage?.setLayerVisible(frameId, layer, true))
  pendingFlash = []
}

function onKey(e: KeyboardEvent) {
  if (dive.value) return
  if (e.key === 'ArrowRight') goTo(active.value + 1)
  else if (e.key === 'ArrowLeft') goTo(active.value - 1)
}

onMounted(async () => {
  const el = canvas.value
  if (!el) return
  try {
    // three.js — тяжёлый, поэтому движок подгружается отдельным чанком после первого рендера
    const { Stage } = await import('@/engine/Stage')
    stage = new Stage(el, frames, reduced, PAGE, PAGE ? syncPage : undefined, (i) => {
      frameReady.value[i] = true
    })
  } catch (err) {
    // WebGL недоступен или чанк не загрузился: текст и виджеты работают и без сцены
    console.warn('[stage] WebGL init failed', err)
    webglFailed.value = true
    ready.value = true
    return
  }
  const s = stage
  await s.init()
  onScroll()
  s.start()
  ready.value = true
  // экран загрузки гаснет за ~0.5 с: вход обложки стартует, когда он почти ушёл
  window.setTimeout(() => s.playIntro(), 350)

  s.setIdleSway(window.matchMedia('(pointer: coarse)').matches)
  setupTilt()
  if (gyroDebug) {
    debugTimer = window.setInterval(() => {
      debugText.value = [
        `events ${gyroStats.events}  β ${gyroStats.beta.toFixed(0)}  γ ${gyroStats.gamma.toFixed(0)}`,
        `tilt ${tilt.value}  secure ${window.isSecureContext}  coarse ${window.matchMedia('(pointer: coarse)').matches}`,
        `reduced ${REDUCED} (system ${SYSTEM_REDUCED})  api ${typeof DeviceOrientationEvent}  ask ${gyroNeedsPermission()}`,
        stage ? (() => { const st = stage.stats(); return `fps ${st.fps}${st.idle ? ' (idle)' : ''}  worst ${st.worstMs}ms  q ${st.quality}  tex ${st.textures}  calls ${st.calls}  frames ${st.frames}` })() : '',
      ].join('\n')
    }, 400)
  }

  scroller.value?.addEventListener('scroll', onScroll, { passive: true })
  scroller.value?.focus({ preventScroll: true })
  window.addEventListener('pointermove', onPointer, { passive: true })
  window.addEventListener('keydown', onKey)
  resizeObserver = new ResizeObserver(() => {
    viewport.value = { w: el.clientWidth, h: el.clientHeight }
    s.resize(el.clientWidth, el.clientHeight)
    // высота кадра изменилась (поворот экрана): остаёмся на том же кадре, а не на случайной доле
    scroller.value?.scrollTo({ top: active.value * frameHeight(), behavior: 'auto' })
  })
  resizeObserver.observe(el)
})

onUnmounted(() => {
  scroller.value?.removeEventListener('scroll', onScroll)
  window.removeEventListener('pointermove', onPointer)
  window.removeEventListener('keydown', onKey)
  resizeObserver?.disconnect()
  stopGyro?.()
  window.clearInterval(debugTimer)
  window.removeEventListener('click', askTilt)
  stage?.dispose()
  stage = null
})

const total = computed(() => frames.length)
</script>

<template>
  <canvas ref="canvas" class="stage" aria-hidden="true" />

  <Transition name="loader">
    <div v-if="!ready" class="loader" role="status" aria-live="polite">
      <p class="loader__title">{{ ui.title }}</p>
      <div class="loader__bar" aria-hidden="true"><span /></div>
      <p class="loader__text">{{ ui.loading }}</p>
    </div>
  </Transition>

  <div ref="scroller" class="scroller" tabindex="-1">
  <main :class="{ virtual: PAGE }" :aria-busy="!ready">
    <p v-if="webglFailed" class="status" role="status">{{ ui.noWebgl }}</p>

    <div ref="track" class="track">
      <section
        v-for="(frame, i) in frames"
        :key="frame.id"
        :ref="(el) => { if (el) frameEls[i] = el as HTMLElement }"
        class="frame"
        :class="{ 'is-fit': fits[i]!.s < 1, 'is-portrait': portraits[i] }"
        :style="fitStyle(i)"
        :aria-label="ui.frameOf(i + 1, total)"
      >
        <Transition name="pending">
          <div v-if="!frameReady[i] && !webglFailed" class="frame__pending" aria-hidden="true">
            <span>{{ ui.pending }}</span>
          </div>
        </Transition>
        <PanelFrame v-if="PAGE && !portraits[i]" :index="i" :band-top="fits[i]!.bandTop" :band-h="fits[i]!.bandH" />
        <FrameOverlay
          :frame="frame"
          :active="active === i"
          :is-cover="i === 0"
          :is-last="i === total - 1"
          :portrait="portraits[i]"
          @restart="goTo(0)"
          @flash="flash"
          @dive="(d) => (dive = d)"
        />
      </section>
    </div>
  </main>

  <div v-if="PAGE" class="spacer" aria-hidden="true">
    <div v-for="frame in frames" :key="frame.id" class="spacer__snap" />
  </div>
  </div>

  <pre v-if="gyroDebug" class="gyro-debug">{{ debugText }}</pre>

  <DiveView :dive="dive" @close="closeDive" @flash="flash" />

  <nav v-if="PAGE" class="pagenav" :class="{ 'pagenav--cover': active === 0 }" aria-label="Panels">
    <span class="pagenav__title">{{ ui.title }}</span>
    <span class="pagenav__count" aria-live="polite">{{ String(active + 1).padStart(2, '0') }} / {{ String(total).padStart(2, '0') }}</span>
    <button v-if="SYSTEM_REDUCED && REDUCED" type="button" class="pagenav__tilt" @click="enableMotion">{{ ui.motionOn }}</button>
    <button v-else-if="tilt === 'ask' || tilt === 'wait'" type="button" class="pagenav__tilt" :aria-label="ui.tiltLabel" @click="askTilt">{{ tilt === 'wait' ? ui.tiltWait : ui.tilt }}</button>
    <button type="button" class="pagenav__btn" :disabled="active === 0" :aria-label="ui.prev" @click="goTo(active - 1)">↑</button>
    <button type="button" class="pagenav__btn" :disabled="active === total - 1" :aria-label="ui.next" @click="goTo(active + 1)">↓</button>
  </nav>

  <nav v-else class="dots" aria-label="Panels">
    <button
      v-for="(frame, i) in frames"
      :key="frame.id"
      type="button"
      class="dots__dot"
      :aria-current="active === i"
      :aria-label="ui.frameOf(i + 1, total)"
      @click="goTo(i)"
    />
  </nav>
</template>

<style scoped>
.stage {
  position: fixed;
  inset: 0;
  z-index: 0;
  width: 100%;
  height: 100%;
}

/* единственный скролл-контейнер: размер фиксирован по экрану, документ не скроллится (см. main.css) */
.scroller {
  position: fixed;
  inset: 0;
  z-index: 1;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: none;
  scroll-snap-type: y mandatory;
  container-type: size;
  outline: none;
}

main {
  position: relative;
  z-index: 1;
}

/* страница: основной скролл — у пустого спейсера, а содержимое прижато (sticky) и едет по transform */
main.virtual {
  position: sticky;
  top: 0;
  height: 100cqh;
  margin-bottom: -100cqh;
  overflow: hidden;
}

.virtual .track {
  will-change: transform;
}

.spacer__snap {
  height: 100cqh;
  scroll-snap-align: start;
  scroll-snap-stop: always;
}

.frame {
  position: relative;
  height: 100cqh;
  overflow: hidden;
  scroll-snap-align: start;
  scroll-snap-stop: always;
}

/* загрузка: бумага, название и «печатающая» полоса — чтобы пауза не выглядела поломкой */
.loader {
  position: fixed;
  inset: 0;
  z-index: 5;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 1.2rem;
  padding: 2rem;
  background: var(--paper, #f4f3ee);
  color: var(--ink);
  text-align: center;
}

.loader__title {
  margin: 0;
  font-family: var(--display);
  font-size: clamp(1.8rem, 8vw, 3.4rem);
  font-weight: 900;
  line-height: 0.95;
  text-transform: uppercase;
  text-shadow: 3px 3px 0 var(--pink);
}

.loader__bar {
  position: relative;
  width: min(16rem, 70vw);
  height: 0.9rem;
  overflow: hidden;
  border: 3px solid var(--ink);
}

.loader__bar span {
  position: absolute;
  inset: 0 auto 0 0;
  width: 40%;
  background: var(--pink);
  animation: print 1.1s ease-in-out infinite alternate;
}

.loader__text {
  margin: 0;
  font-family: var(--pixel);
  font-stretch: normal;
  font-size: 0.95rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

@keyframes print {
  to {
    translate: 150% 0;
  }
}

.loader-leave-active {
  transition: opacity 0.5s;
}

.loader-leave-to {
  opacity: 0;
}

/* кадр, который ещё грузится: заштрихованная бумага вместо чёрной пустоты */
.frame__pending {
  position: absolute;
  inset: 0;
  background:
    repeating-linear-gradient(135deg, transparent 0 9px, color-mix(in srgb, var(--ink) 9%, transparent) 9px 11px),
    var(--paper, #f4f3ee);
}

.frame__pending span {
  position: absolute;
  top: calc(var(--band-top, 0%) + var(--band-h, 100%) / 2);
  left: 50%;
  translate: -50% -50%;
  padding: 0.2em 0.8em;
  border: 2px solid var(--ink);
  background: var(--paper, #f4f3ee);
  color: var(--ink);
  font-family: var(--pixel);
  font-stretch: normal;
  font-size: 0.9rem;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  animation: blink 1.2s ease-in-out infinite;
}

@keyframes blink {
  50% {
    opacity: 0.45;
  }
}

.pending-leave-active {
  transition: opacity 0.45s;
}

.pending-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .loader__bar span,
  .frame__pending span {
    animation: none;
  }
}

.gyro-debug {
  position: fixed;
  bottom: 0.4rem;
  left: 0.4rem;
  z-index: 9;
  margin: 0;
  padding: 0.3rem 0.5rem;
  background: var(--ink);
  color: #fff;
  font: 0.7rem/1.3 monospace;
  pointer-events: none;
}

.status {
  position: fixed;
  top: 1rem;
  left: 50%;
  z-index: 3;
  translate: -50% 0;
  margin: 0;
  padding: 0.3rem 0.8rem;
  background: var(--ink);
  border: 3px solid var(--cream);
}

.dots {
  position: fixed;
  top: 50%;
  right: 0.8rem;
  z-index: 2;
  display: grid;
  gap: 0.7rem;
  translate: 0 -50%;
}

.dots__dot {
  width: 0.8rem;
  height: 0.8rem;
  padding: 0;
  background: var(--ink);
  border: 2px solid var(--cream);
  border-radius: 50%;
  cursor: pointer;
}

.dots__dot[aria-current='true'] {
  background: var(--pink);
  border-color: var(--pink);
}
</style>
