<script setup lang="ts">
import { computed } from 'vue'

/** band — какая часть кадра (доли высоты) отдана панели: на телефоне панель меньше экрана, под ней реплики. */
const props = withDefaults(defineProps<{ index: number; bandTop?: number; bandH?: number }>(), { bandTop: 0, bandH: 1 })

/**
 * Панели в процентах кадра: углы TL, TR, BR, BL. Часть панелей заметно скошена, как в рефе, остальные — слегка «от руки».
 * Края не уходят глубже ~12%, чтобы персонажи у краёв не обрезались.
 */
const PANELS: [number, number][][] = [
  [[6, 4], [94, 3.5], [94.5, 96], [5.5, 95]],
  [[9, 5], [95, 3], [90, 96], [5, 94]],
  [[4, 4], [97, 6], [98, 95], [10, 92]],
  [[12, 5], [94, 4], [88, 95], [6, 96]],
  [[6, 5], [91, 5], [95, 95], [8, 94]],
  [[5, 3.5], [95, 5], [93, 96], [9, 95]],
  [[8, 5], [92, 4], [94, 95], [6, 96]],
]

const quad = computed(() =>
  PANELS[props.index % PANELS.length]!.map(([x, y]): [number, number] => [x, (props.bandTop + (y / 100) * props.bandH) * 100]),
)
const points = computed(() => quad.value.map(([x, y]) => `${x},${y}`).join(' '))
/** Бумага = весь кадр минус окно панели (even-odd). */
const mat = computed(() => `M-1 -1H101V101H-1Z M${points.value.replaceAll(' ', ' L')}Z`)
</script>

<template>
  <svg class="panel" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <path :d="mat" fill="var(--paper)" fill-rule="evenodd" />
    <polygon
      :points="points"
      fill="none"
      stroke="var(--ink)"
      stroke-width="3"
      stroke-linejoin="round"
      vector-effect="non-scaling-stroke"
    />
  </svg>
</template>

<style scoped>
.panel {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
</style>
