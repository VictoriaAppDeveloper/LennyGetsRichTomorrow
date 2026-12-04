<script setup lang="ts">
import { nextTick, onUnmounted, ref, watch } from 'vue'
import { REDUCED } from '@/engine/motionPref'
import CryptoChart from '@/components/widgets/CryptoChart.vue'
import IdeaPicker from '@/components/widgets/IdeaPicker.vue'
import StrategyCloud from '@/components/widgets/StrategyCloud.vue'
import { ui } from '@/story/story.en'
import type { WidgetId } from '@/story/story.types'

export interface Dive {
  frameId: string
  src: string
  label: string
  caption: string
  /** Откуда «ныряем»: центр предмета в процентах экрана. */
  origin: { x: number; y: number }
  slot?: { x0: number; y0: number; x1: number; y1: number }
  widget?: WidgetId
  face?: string
}

const props = defineProps<{ dive: Dive | null }>()
const emit = defineEmits<{ close: []; flash: [frameId: string, layer: string] }>()

const widgets = { idea: IdeaPicker, strategy: StrategyCloud, crypto: CryptoChart } satisfies Record<WidgetId, object>

const dialog = ref<HTMLDialogElement | null>(null)
/** Последний открытый крупный план остаётся в DOM под закрытым диалогом: состояние виджетов (баланс, выбранная идея) не теряется. */
const current = ref<Dive | null>(null)

/** Длительность анимации закрытия: окно закрывается после неё (без движения — сразу). */
const CLOSE_MS = REDUCED ? 0 : 230
let closeTimer = 0

watch(
  () => props.dive,
  async (dive) => {
    if (dive) current.value = dive
    await nextTick()
    const el = dialog.value
    if (!el) return
    window.clearTimeout(closeTimer)
    if (dive) {
      el.classList.remove('is-closing')
      if (!el.open) el.showModal()
    } else if (el.open) {
      // сначала играет анимация закрытия, потом диалог закрывается по-настоящему
      el.classList.add('is-closing')
      closeTimer = window.setTimeout(() => {
        el.close()
        el.classList.remove('is-closing')
      }, CLOSE_MS)
    }
  },
)

onUnmounted(() => window.clearTimeout(closeTimer))
</script>

<template>
  <dialog
    ref="dialog"
    class="dive"
    :aria-label="current?.label"
    @cancel.prevent="emit('close')"
    @close="emit('close')"
    @click.self="emit('close')"
  >
    <figure
      v-for="d in current ? [current] : []"
      :key="d.frameId + d.src"
      class="dive__fig"
      :style="{ '--ox': `${d.origin.x}%`, '--oy': `${d.origin.y}%` }"
    >
      <div class="dive__bar">
        <p class="dive__title">{{ d.label }}</p>
        <button type="button" class="btn dive__close" autofocus @click="emit('close')">{{ ui.diveClose }}</button>
      </div>
      <div class="dive__stage">
        <img class="dive__img" :src="d.src" alt="" decoding="sync" />
        <div
          v-if="d.slot && (d.widget || d.face)"
          class="dive__slot"
          :class="{ 'dive__slot--ink': d.widget === 'crypto', 'dive__slot--bare': !d.widget || d.widget === 'strategy', 'dive__slot--widget': !!d.widget, 'dive__slot--face': !d.widget }"
          :style="{
            left: `${d.slot.x0 * 100}%`,
            top: `${d.slot.y0 * 100}%`,
            width: `${(d.slot.x1 - d.slot.x0) * 100}%`,
            height: `${(d.slot.y1 - d.slot.y0) * 100}%`,
          }"
        >
          <p v-if="d.face" class="dive__face">{{ d.face }}</p>
          <component :is="widgets[d.widget]" v-if="d.widget" @pick="emit('flash', d.frameId, 'obj_idea')" />
        </div>
      </div>
      <figcaption class="dive__cap">{{ d.caption }}</figcaption>
    </figure>
  </dialog>
</template>

<style scoped>
.dive {
  width: min(64rem, calc(100vw - 2rem));
  max-width: none;
  max-height: calc(100dvh - 2rem);
  padding: 0;
  overflow: visible;
  background: transparent;
  border: 0;
  color: var(--cream);
}

.dive::backdrop {
  background: color-mix(in srgb, var(--ink) 80%, transparent);
  animation: backdrop-in 0.3s ease-out both;
}

.dive.is-closing::backdrop {
  animation: backdrop-out 0.23s ease-in both;
}

.dive.is-closing .dive__fig {
  animation: dive-out 0.23s cubic-bezier(0.5, 0, 0.8, 0.3) both;
}

.dive__fig {
  display: grid;
  margin: 0;
  background: var(--ink);
  border: 4px solid var(--cream);
  box-shadow: 8px 8px 0 var(--pink);
  transform-origin: var(--ox) var(--oy);
  animation: dive-in 0.4s cubic-bezier(0.2, 0.9, 0.3, 1) both;
}

.dive__stage {
  position: relative;
}

.dive__slot {
  position: absolute;
  display: grid;
  align-content: safe center;
  padding: 0.5rem;
  overflow: auto;
  background: var(--cream);
  color: var(--ink);
  border: 3px solid var(--ink);
}

.dive__slot--bare {
  background: none;
  border: 0;
}

.dive__slot--ink {
  background: var(--ink);
  color: var(--cream);
  border-color: var(--cream);
}

.dive__slot--face {
  container-type: inline-size;
  overflow: visible;
  padding: 0;
  align-content: center;
}

.dive__face {
  margin: 0;
  font-family: var(--pixel);
  /* время целиком по ширине циферблата, любой экран: «07:00» ≈ 3.2 ширины символа */
  font-size: min(3rem, 29cqw);
  white-space: nowrap;
  font-stretch: normal;
  font-weight: 700;
  line-height: 1;
  text-align: center;
}

.dive__img {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
}

.dive__cap {
  padding: 0.6rem 1rem;
  font-family: var(--pixel);
  font-size: 1.2rem;
  font-stretch: normal;
  font-weight: 700;
  text-transform: uppercase;
}

.dive__bar {
  display: contents;
}

.dive__title {
  display: none;
}

.dive__close {
  position: absolute;
  z-index: 3;
  top: -1.2rem;
  right: -0.6rem;
}

/* Узкий экран: картинка 16:9 была бы крошечной, и виджет в её «экране» раздавило бы. Виджет уходит под картинку отдельной карточкой,
   окно прокручивается целиком, «Закрыть» внутри окна. Подпись-циферблат (будильник) остаётся на картинке. */
@media (max-width: 40rem) {
  .dive {
    width: calc(100vw - 1.2rem);
    max-height: calc(100dvh - 1.2rem);
  }

  .dive__fig {
    max-height: calc(100dvh - 1.2rem);
    overflow-y: auto;
    overscroll-behavior: contain;
    box-shadow: 5px 5px 0 var(--pink);
  }

  /* строка заголовка: название слева, компактное «Закрыть» справа; при прокрутке остаётся сверху */
  .dive__bar {
    position: sticky;
    top: 0;
    z-index: 3;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    padding: 0.4rem 0.5rem 0.4rem 0.8rem;
    background: var(--ink);
    border-bottom: 3px solid var(--cream);
  }

  .dive__title {
    display: block;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    font-family: var(--pixel);
    font-size: 0.95rem;
    font-stretch: normal;
    font-weight: 700;
    text-overflow: ellipsis;
    text-transform: uppercase;
    white-space: nowrap;
  }

  .dive__close {
    position: static;
    flex: none;
    padding: 0.3rem 0.75rem;
    border-width: 2px;
    font-size: 0.72rem;
    letter-spacing: 0.06em;
  }

  .dive__slot--widget {
    position: static;
    width: auto !important;
    height: auto !important;
    margin: 0.7rem;
    padding: 0.8rem;
    overflow: visible;
    background: var(--cream);
    border: 3px solid var(--ink);
  }

  .dive__slot--widget.dive__slot--ink {
    background: var(--ink);
    border-color: var(--cream);
  }

  .dive__slot--bare.dive__slot--widget {
    background: var(--cream);
    border: 3px solid var(--ink);
  }

  .dive__stage {
    display: grid;
  }

  /* картинка телефона декоративна: не выше трети экрана */
  .dive__img {
    max-height: 32dvh;
  }

  /* у биржи и салфетки картинка — пустой экран и пустой лист: убираем, виджет сразу под заголовком */
  .dive__stage:has(.dive__slot--widget.dive__slot--ink) .dive__img,
  .dive__stage:has(.dive__slot--widget.dive__slot--bare) .dive__img {
    display: none;
  }

  .dive__cap {
    padding: 0.5rem 0.8rem;
    font-size: 0.9rem;
  }

  /* текст виджетов на узком экране мельче: названия идей, подписи, кнопки */
  .dive__slot--widget {
    font-size: 0.78rem;
  }

  .dive__slot--widget :deep(button) {
    font-size: 0.78rem;
  }

  .dive__slot--widget :deep(.ideas__btn) {
    padding: 0.45rem 0.65rem;
  }

  .dive__slot--widget :deep(.ideas__btn b) {
    font-size: 0.86rem;
  }

  .dive__slot--widget :deep(.ideas__btn small) {
    font-size: 0.68rem;
  }

  .dive__slot--widget :deep(.bubble) {
    padding: 0.4rem 0.7rem;
    font-size: 0.74rem;
  }

  .dive__slot--widget :deep(.bubble__name) {
    font-size: 0.58rem;
  }

  .dive__slot--widget :deep(.ideas__stamp) {
    font-size: 0.7rem;
  }

  .dive__slot--widget :deep(.crypto__balance b) {
    font-size: 1.05rem;
  }
}

@keyframes backdrop-in {
  from {
    opacity: 0;
  }
}

@keyframes backdrop-out {
  to {
    opacity: 0;
  }
}

@keyframes dive-out {
  from {
    opacity: 1;
    transform: none;
  }
  to {
    opacity: 0;
    transform: scale(0.5);
  }
}

@keyframes dive-in {
  from {
    opacity: 0;
    transform: scale(0.4);
  }
  to {
    opacity: 1;
    transform: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .dive__fig {
    animation: none;
  }
}
</style>
