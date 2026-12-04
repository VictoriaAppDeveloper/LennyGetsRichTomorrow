<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import CryptoChart from '@/components/widgets/CryptoChart.vue'
import FaceInset from '@/components/FaceInset.vue'
import IdeaPicker from '@/components/widgets/IdeaPicker.vue'
import SpeechBubble from '@/components/SpeechBubble.vue'
import StrategyCloud from '@/components/widgets/StrategyCloud.vue'
import { ART_V3 } from '@/engine/art'
import { PAGE } from '@/story/layout'
import { LAYER_ASPECT, diveSlot, diveUrl, objectBox } from '@/engine/objectBoxes'
import { CANVAS_ASPECT, PORTRAIT_OVERSCAN } from '@/engine/portrait'
import { preloadImage, whenReady } from '@/engine/preload'
import { watch } from 'vue'
import { characters, ui } from '@/story/story.en'
import { outcome, result } from '@/story/outcome'
import type { Dive } from '@/components/DiveView.vue'
import type { Frame, WidgetId } from '@/story/story.types'

const props = defineProps<{ frame: Frame; active: boolean; isCover: boolean; isLast: boolean; portrait?: boolean }>()
const emit = defineEmits<{ restart: []; flash: [frameId: string, layer: string]; dive: [dive: Dive] }>()

const widgets = { idea: IdeaPicker, strategy: StrategyCloud, crypto: CryptoChart } satisfies Record<WidgetId, object>

/** Пузырь прижимается к той стороне, где стоит говорящий. */
const sideOf = (who: string) => {
  const to = props.frame.actors.find((a) => a.id === who)?.to ?? 0
  return to < -0.3 ? 'start' : to > 0.3 ? 'end' : 'center'
}
/** Название обложки по словам и буквам: буквы собираются по одной. Сквозной индекс задаёт задержку. */
const titleWords = computed(() => {
  let n = 0
  return ui.title.split(' ').map((word) => [...word].map((ch) => ({ ch, i: n++ })))
})
/** Нажимаемые предметы: только когда принят и сам предмет, и его крупный план (режим `?art=v3`). */
const spots = computed(() =>
  ART_V3
    ? (props.frame.hotspots ?? []).flatMap((h) => {
        const box = objectBox(props.frame.id, h.obj, h.dive, props.portrait)
        const src = diveUrl(props.frame.id, h.dive)
        return box && src ? [{ ...h, box, src }] : []
      })
    : [],
)
type Spot = (typeof spots.value)[number]
const openDive = async (s: Spot) => {
  // картинка уже декодирована (см. предзагрузку ниже); если нет, ждём не дольше ~0.9 с
  await whenReady(s.src)
  emit('dive', {
    frameId: props.frame.id,
    src: s.src,
    slot: diveSlot(props.frame.id, s.dive),
    widget: s.widget,
    face: s.face,
    label: s.label,
    caption: s.caption,
    origin: { x: ((s.box.x0 + s.box.x1) / 2) * 100, y: ((s.box.y0 + s.box.y1) / 2) * 100 },
  })
}

/** Крупные планы грузятся и декодируются, когда кадр становится активным (человек обычно ещё читает реплики): не раньше, чтобы не тормозить скролл. */
const warmSpots = () => spots.value.forEach((s) => void preloadImage(s.src))
onMounted(() => {
  if (props.active) warmSpots()
})
watch(() => props.active, (on) => on && warmSpots())
/** Положение звукоподражания: в вертикальном режиме у кадра может быть своё. */
const sfxPos = computed(() => {
  const at = (props.portrait && props.frame.sfxAtPortrait) || props.frame.sfxAt
  return at ? { left: `${at.x}%`, top: `${at.y}%`, right: 'auto', translate: '-50% -50%' } : undefined
})
/** Реплики кадра; в финале зависят от исхода на бирже (`result()` реактивен: читает reactive-состояние). */
const lines = computed(() =>
  ((outcome.borrowed && props.frame.linesBorrowed) || props.frame.linesByResult?.[result()] || props.frame.lines || []).map((l, i) => ({ ...l, i, side: sideOf(l.who) })),
)

/**
 * Реплики на узком экране: сначала уменьшаем плотность текста, пока всё не влезет; если не влезло совсем — область
 * становится прокручиваемой и показывает «ещё ↓». Так ничего не режется и понятно, когда листать.
 */
const linesEl = ref<HTMLElement | null>(null)
const captionEl = ref<HTMLElement | null>(null)
const dense = ref(0)
const scrollable = ref(false)
const atEnd = ref(true)
let linesObserver: ResizeObserver | null = null
let fitting = false

function onLinesScroll() {
  const el = linesEl.value
  if (el) atEnd.value = el.scrollTop + el.clientHeight >= el.scrollHeight - 2
}

async function fitLines() {
  const el = linesEl.value
  if (!el || fitting) return
  fitting = true
  // подпись может занять две строки: реплики заканчиваются выше неё, а не под ней
  const cap = captionEl.value
  const root = el.parentElement
  if (cap && root) root.style.setProperty('--caption-h', `${root.clientHeight - cap.offsetTop}px`)
  for (let level = 0; level <= 2; level++) {
    dense.value = level
    await nextTick()
    if (el.scrollHeight <= el.clientHeight + 1) break
  }
  scrollable.value = el.scrollHeight > el.clientHeight + 1
  onLinesScroll()
  fitting = false
}

onMounted(() => {
  if (!linesEl.value) return
  linesObserver = new ResizeObserver(() => void fitLines())
  linesObserver.observe(linesEl.value)
})
onUnmounted(() => linesObserver?.disconnect())
</script>

<template>
  <div class="overlay" :class="{ 'is-active': active, 'has-card': frame.widget, 'has-caption': PAGE && frame.caption, 'is-pov': frame.pov }">
    <!-- глазами Лёхи: веки моргают поверх кадра; текст и подсказки лежат выше и остаются читаемыми -->
    <div v-if="frame.pov" class="pov" :class="{ 'pov--portrait': portrait }" aria-hidden="true">
      <span class="pov__lid pov__lid--top" />
      <span class="pov__lid pov__lid--bottom" />
    </div>

    <template v-if="isCover">
      <p class="overlay__kicker">{{ ui.kicker }}</p>
      <h1 class="overlay__title" :aria-label="ui.title">
        <span v-for="(word, wi) in titleWords" :key="wi" class="word" aria-hidden="true">
          <span v-for="l in word" :key="l.i" class="letter" :style="{ '--i': l.i, '--from': l.i % 2 ? '110vw' : '-110vw' }">{{ l.ch }}</span>
        </span>
      </h1>
      <p class="overlay__sub">{{ ui.subtitle }}</p>
      <p class="overlay__hint" aria-hidden="true">{{ ui.hint }} ↓</p>
    </template>

    <template v-else>
      <header class="overlay__head">
        <time v-if="frame.time" class="overlay__time">{{ frame.time }}</time>
        <h2 class="overlay__heading">{{ frame.title }}</h2>
        <p v-if="frame.caption && !PAGE" class="overlay__caption">{{ frame.caption }}</p>
      </header>
      <p v-if="frame.caption && PAGE" ref="captionEl" class="overlay__caption">{{ frame.caption }}</p>

      <span
        v-if="frame.sfx"
        class="overlay__sfx"
        :style="sfxPos"
        aria-hidden="true"
      >{{ frame.sfx }}</span>

      <FaceInset v-if="frame.inset" class="overlay__inset" :who="frame.inset.who" :mood="frame.inset.mood" />

      <div
        ref="linesEl"
        class="overlay__lines"
        :class="[`is-dense-${dense}`, { 'is-scrollable': scrollable, 'has-more': scrollable && !atEnd }]"
        @scroll.passive="onLinesScroll"
      >
        <SpeechBubble
          v-for="l in lines"
          :key="l.i"
          class="overlay__bubble"
          :class="`side-${l.side}`"
          :style="{ '--i': l.i }"
          :name="characters[l.who].name"
          :tone="l.tone"
        >
          {{ l.text }}
        </SpeechBubble>
        <span v-if="scrollable && !atEnd" class="overlay__more" aria-hidden="true">↓</span>
      </div>

      <div
        v-if="spots.length"
        class="overlay__spots"
        :style="{ '--aspect': portrait ? CANVAS_ASPECT : LAYER_ASPECT, '--over': portrait ? PORTRAIT_OVERSCAN : 1.25 }"
      >
        <!-- «виртуальный кадр»: тот же прямоугольник и тот же сдвиг/масштаб, что у сцены (engine/fit.ts) -->
        <div class="spots__frame">
          <button
            v-for="s in spots"
            :key="s.obj"
            type="button"
            class="spot"
            :class="{ 'spot--right': s.box.x0 + s.box.x1 > 1.3, 'spot--left': s.box.x0 + s.box.x1 < 0.7, 'spot--emphasis': s.emphasis }"
            :style="{ '--x0': s.box.x0, '--y0': s.box.y0, '--x1': s.box.x1, '--y1': s.box.y1 }"
            :tabindex="active ? 0 : -1"
            :aria-label="`${s.label}: ${ui.diveHint}`"
            @click="openDive(s)"
          >
            <span class="spot__tag" aria-hidden="true">{{ s.cta ?? s.label }}</span>
          </button>
        </div>
      </div>

      <div v-if="frame.widget && !spots.length" class="overlay__card" :class="{ 'overlay__card--ink': frame.widget === 'crypto' }">
        <component :is="widgets[frame.widget]" @pick="emit('flash', frame.id, 'obj_idea')" />
      </div>

      <button v-if="isLast" type="button" class="btn btn--accent overlay__restart" @click="emit('restart')">
        {{ ui.restart }}
      </button>
    </template>
  </div>
</template>

<style scoped>
.overlay {
  position: relative;
  display: grid;
  grid-template-rows: auto 1fr;
  height: 100%;
  padding: 1.2rem clamp(1rem, 4vw, 3rem);
  pointer-events: none;
}

.overlay > * {
  transition:
    opacity 0.6s,
    transform 0.6s;
  opacity: 0;
  transform: translateY(1rem);
}

.overlay.is-active > * {
  opacity: 1;
  transform: none;
}

/* на обложке всё по центру */
.overlay__kicker,
.overlay__title,
.overlay__sub,
.overlay__hint {
  position: absolute;
  left: 0;
  right: 0;
  margin: 0;
  text-align: center;
}

.overlay__kicker {
  top: 14%;
  width: fit-content;
  margin-inline: auto;
  padding: 0.2em 0.8em;
  background: var(--ink);
  font-family: var(--display);
  font-size: clamp(1.1rem, 3.5vw, 1.8rem);
  letter-spacing: 0.3em;
  text-transform: uppercase;
}

.overlay__title {
  top: 20%;
  padding: 0 1rem;
  font-family: var(--title);
  font-size: clamp(3.2rem, 13vw, 8.5rem);
  font-weight: 400;
  line-height: 0.95;
  letter-spacing: 0.01em;
  text-transform: uppercase;
  perspective: 700px;
  -webkit-text-stroke: 0.05em var(--ink);
  paint-order: stroke fill;
  text-shadow: 6px 6px 0 var(--pink);
}

.overlay__sub {
  top: 62%;
  font-family: var(--pixel);
  width: fit-content;
  margin-inline: auto;
  padding: 0.15em 0.7em;
  background: var(--ink);
  font-size: clamp(1.1rem, 3vw, 1.5rem);
  font-stretch: normal;
  color: var(--cream);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.overlay__hint {
  bottom: 6%;
  font-family: var(--pixel);
  width: fit-content;
  margin-inline: auto;
  padding: 0.15em 0.7em;
  background: var(--ink);
  font-size: 1.2rem;
  font-stretch: normal;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  animation: nudge 1.6s ease-in-out infinite;
}

.overlay__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.2rem 1rem;
}

/* чёрная плашка, как в «2K17»-подписях */
.overlay__time {
  padding: 0.1em 0.3em;
  background: var(--ink);
  font-family: var(--pixel);
  font-stretch: normal;
  font-size: clamp(2.5rem, 9vw, 5rem);
  font-weight: 700;
  line-height: 1;
  color: var(--pink);
}

.overlay__heading {
  margin: 0;
  padding: 0.05em 0.35em;
  background: var(--ink);
  font-size: clamp(1.6rem, 5vw, 2.8rem);
  font-stretch: normal;
  font-style: italic;
  font-weight: 900;
  color: #fff;
  text-transform: uppercase;
  /* розовая обводка и свечение, как у «ВЛОГ» в рефе */
  -webkit-text-stroke: 0.14em var(--pink);
  paint-order: stroke fill;
  text-shadow:
    0 0 0.3em var(--pink),
    0 0 0.8em color-mix(in srgb, var(--pink) 60%, transparent);
}

.overlay__caption {
  margin: 0;
  padding: 0.25rem 0.7rem;
  background: var(--ink);
  color: var(--cream);
  font-family: var(--pixel);
  font-size: 1.25rem;
  font-stretch: normal;
  font-weight: 700;
  text-transform: uppercase;
}

.overlay__inset {
  position: absolute;
  top: 4%;
  right: clamp(1.5rem, 5vw, 4rem);
}

.overlay__sfx {
  position: absolute;
  right: 6%;
  top: 36%;
  font-family: var(--pixel);
  font-stretch: normal;
  font-size: clamp(3rem, 14vw, 9rem);
  font-weight: 700;
  line-height: 1;
  color: var(--pink);
  -webkit-text-stroke: 0.06em var(--ink);
  paint-order: stroke fill;
  opacity: 0.9 !important;
  transform: rotate(6deg) !important;
}

/* Контейнер повторяет раскладку слоя «mid»: cover по высоте/ширине экрана, запас 1.25 и наезд 1.07. */
.overlay__spots {
  position: absolute;
  inset: 0;
  container-type: size;
  pointer-events: none;
}

/* высота — экран, ширина — как у кадра сцены (--vaspect); на узком экране сдвиг и масштаб, как у слоёв */
.spots__frame {
  /* 1.25 — запас слоя; --zoom — наезд при скролле (в «странице» его нет) */
  --s: calc(max(100cqh, 100cqw / var(--aspect)) * var(--over, 1.25) * var(--zoom, 1.07));
  position: absolute;
  top: 50%;
  left: 50%;
  width: calc(100cqh * var(--vaspect, 1.78));
  height: 100cqh;
  translate: calc(-50% + var(--fit-dx, 0px)) calc(-50% + var(--fit-dy, 0px));
  scale: var(--fit-s, 1);
  container-type: size;
  pointer-events: none;
}

.spot {
  position: absolute;
  left: calc(50cqw + (var(--x0) - 0.5) * var(--s) * var(--aspect));
  top: calc(50cqh + (var(--y0) - 0.5) * var(--s));
  width: calc((var(--x1) - var(--x0)) * var(--s) * var(--aspect));
  height: calc((var(--y1) - var(--y0)) * var(--s));
  /* запас под сдвиг слоя при покачивании камеры */
  padding: 0;
  background: transparent;
  border: 3px dashed transparent;
  outline-offset: 0.6rem;
  cursor: zoom-in;
  pointer-events: auto;
}

/* площадь нажатия не должна уменьшаться вместе с кадром: минимум ~44 px на телефоне */
.spot::before {
  position: absolute;
  inset: calc(-1.4rem / var(--fit-s, 1));
  content: '';
}

.spot:hover,
.spot:focus-visible {
  border-color: var(--pink);
}

.spot::after {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 1.5rem;
  height: 1.5rem;
  translate: -50% -50%;
  content: '+';
  scale: calc(1 / var(--fit-s, 1));
  display: grid;
  place-items: center;
  background: var(--pink);
  border: 3px solid var(--ink);
  border-radius: 50%;
  color: var(--ink);
  font-weight: 900;
  line-height: 1;
  animation: pulse 1.8s ease-out infinite;
}

@keyframes pulse {
  0% {
    box-shadow: 0 0 0 0 color-mix(in srgb, var(--pink) 70%, transparent);
  }
  100% {
    box-shadow: 0 0 0 0.9rem transparent;
  }
}

.spot__tag {
  position: absolute;
  left: 50%;
  bottom: calc(100% + 0.4rem);
  translate: -50% 0;
  scale: calc(1 / var(--fit-s, 1));
    padding: 0.1em 0.6em;
  background: var(--ink);
  color: var(--cream);
  font-family: var(--pixel);
  font-size: 1rem;
  font-stretch: normal;
  text-transform: uppercase;
  white-space: nowrap;
}

.overlay__lines {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  justify-content: flex-end; /* низ кадра — под лицами, там у персонажей ноги */
  padding-bottom: 6%;
}

.overlay__bubble {
  transition-delay: calc(var(--i) * 0.35s);
}

.side-start {
  align-self: flex-start;
}
.side-end {
  align-self: flex-end;
}
.side-center {
  align-self: center;
}

.overlay__card {
  position: absolute;
  right: clamp(1rem, 4vw, 3rem);
  bottom: 12%;
  width: min(24rem, calc(100vw - 2rem));
  max-height: 50dvh;
  padding: 1rem;
  overflow: auto;
  background: var(--cream);
  color: var(--ink);
  border: 4px solid var(--ink);
  box-shadow: 6px 6px 0 var(--pink);
  pointer-events: auto;
}

.overlay__card--ink {
  background: var(--ink);
  color: var(--cream);
  border-color: var(--cream);
}

.overlay__restart {
  position: absolute;
  left: 50%;
  bottom: 8%;
  translate: -50% 0;
  pointer-events: auto;
}

/* название обложки: буквы вылетают по одной */
.word {
  display: inline-block;
  white-space: nowrap;
}

.word + .word {
  margin-left: 0.28em;
}

.letter {
  display: inline-block;
  opacity: 0;
  transform-origin: 50% 100%;
}

.overlay.is-active .letter {
  animation: letter-in 0.45s cubic-bezier(0.1, 0.9, 0.2, 1) both;
  animation-delay: calc(0.7s + var(--i) * 40ms);
}

@keyframes letter-in {
  from {
    opacity: 1;
    transform: translateX(var(--from, 110vw)) skewX(-28deg);
  }
  70% {
    transform: translateX(-1.5%) skewX(4deg);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

/* звукоподражание дрожит коротко, когда кадр приходит на экран */
.overlay.is-active .overlay__sfx {
  animation: tremble 0.12s linear 0.35s 6;
}

@keyframes tremble {
  25% {
    translate: -5px 3px;
  }
  50% {
    translate: 4px -4px;
  }
  75% {
    translate: -3px -3px;
  }
}

@keyframes nudge {
  50% {
    translate: 0 0.5rem;
  }
}

/* реплики не должны залезать под карточку виджета */
@media (min-width: 56rem) {
  .has-card .overlay__lines {
    max-width: calc(100% - min(24rem, 100vw - 2rem) - 2rem);
  }
}

@media (max-width: 55.99rem) {
  .has-card .overlay__lines {
    justify-content: flex-start;
    max-height: calc(100% - 44dvh);
    padding-bottom: 0;
    overflow: auto;
  }

  .overlay__card {
    max-height: 40dvh;
  }
}

@media (max-width: 40rem) {
  .overlay__card {
    right: 1rem;
    left: 1rem;
    width: auto;
    bottom: 6%;
  }
}

/* взгляд от первого лица: два века смыкаются и размыкаются, редко и неровно, первое моргание медленное, как при пробуждении */
.pov {
  position: absolute;
  inset: 4% 6%;
  overflow: hidden;
  pointer-events: none;
}

.pov--portrait {
  inset: 0;
}

/* всё остальное выше век */
.is-pov > :not(.pov) {
  z-index: 1;
}

.pov__lid {
  position: absolute;
  left: -4%;
  width: 108%;
  height: 56%;
  background: var(--ink);
  translate: 0 0;
}

.pov__lid--top {
  top: 0;
  border-radius: 0 0 50% 50% / 0 0 22% 22%;
  translate: 0 -105%;
}

.pov__lid--bottom {
  bottom: 0;
  border-radius: 50% 50% 0 0 / 22% 22% 0 0;
  translate: 0 105%;
}

.overlay.is-active .pov__lid--top {
  animation: lid-top 7s ease-in-out 0.8s infinite;
}

.overlay.is-active .pov__lid--bottom {
  animation: lid-bottom 7s ease-in-out 0.8s infinite;
}

@keyframes lid-top {
  0%, 38%, 100% { translate: 0 -105%; }
  41% { translate: 0 -8%; }
  44% { translate: 0 -105%; }
  72% { translate: 0 -105%; }
  74% { translate: 0 -12%; }
  76.5% { translate: 0 -105%; }
}

@keyframes lid-bottom {
  0%, 38%, 100% { translate: 0 105%; }
  41% { translate: 0 8%; }
  44% { translate: 0 105%; }
  72% { translate: 0 105%; }
  74% { translate: 0 12%; }
  76.5% { translate: 0 105%; }
}

@media (prefers-reduced-motion: reduce) {
  .pov {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .overlay > *,
  .overlay__hint {
    transition: none;
    animation: none;
  }

  .spot::after {
    animation: none;
  }

  .letter {
    opacity: 1;
    animation: none !important;
  }

  .overlay.is-active .overlay__sfx {
    animation: none;
  }
}
</style>
