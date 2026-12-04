<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { RIGS, insetUrl } from '@/engine/rigs'
import { ART_V3 } from '@/engine/art'
import type { CharId, Mood } from '@/story/story.types'

const props = defineProps<{ who: CharId; mood: Mood }>()

const canvas = ref<HTMLCanvasElement | null>(null)
let drawVersion = 0
onUnmounted(() => { drawVersion += 1 })

/** Вырезает лицо из картинки-вариации по faceBox и убирает ключевой зелёный фон. */
async function draw() {
  const version = ++drawVersion
  const el = canvas.value
  const ctx = el?.getContext('2d', { willReadFrequently: true })
  if (!el || !ctx) return
  const img = new Image()
  ctx.clearRect(0, 0, el.width, el.height)
  const url = insetUrl(props.who, props.mood)
  if (!url) return
  img.src = url
  try {
    await img.decode()
  } catch {
    console.debug(`[art] Inset not available: ${img.src}`)
    return // арта нет: врезка просто не показывается
  }
  if (version !== drawVersion) return
  const [x0, y0, x1, y1] = ART_V3 ? [0, 0, 1, 1] as const : RIGS[props.who].faceBox
  const sx = x0 * img.naturalWidth
  const sy = (1 - y1) * img.naturalHeight
  const sw = (x1 - x0) * img.naturalWidth
  const sh = (y1 - y0) * img.naturalHeight
  el.width = Math.round(sw)
  el.height = Math.round(sh)
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, el.width, el.height)
  const data = ctx.getImageData(0, 0, el.width, el.height)
  for (let i = 0; i < data.data.length; i += 4) {
    const r = data.data[i]!
    const g = data.data[i + 1]!
    const b = data.data[i + 2]!
    if (g - Math.max(r, b) > 60) data.data[i + 3] = 0
  }
  ctx.putImageData(data, 0, 0)
}

onMounted(draw)
watch(() => [props.who, props.mood], draw)
</script>

<template>
  <figure class="inset" aria-hidden="true">
    <canvas ref="canvas" class="inset__face" />
  </figure>
</template>

<style scoped>
.inset {
  margin: 0;
  width: clamp(8rem, 18vw, 13rem);
  background: var(--cream);
  border: 4px solid var(--ink);
  box-shadow: 6px 6px 0 var(--pink);
  rotate: 3deg;
  overflow: hidden;
}

.inset__face {
  display: block;
  width: 100%;
  height: auto;
  image-rendering: auto;
  /* лицо «живёт» в рамке: покачивание и дыхание, кадр шире рамки, чтобы углы не открывались */
  animation: face-idle 5.5s ease-in-out infinite;
  transform-origin: 50% 60%;
}

.inset {
  animation: inset-float 4.2s ease-in-out infinite;
}

/* быстрый «кивок» раз в несколько секунд, как будто реплика */
.inset__face {
  animation:
    face-idle 5.5s ease-in-out infinite,
    face-nod 3.7s ease-in-out infinite;
}

@keyframes face-idle {
  0%,
  100% {
    transform: scale(1.06) rotate(-1.6deg) translate(-1%, 0);
  }
  50% {
    transform: scale(1.08) rotate(1.8deg) translate(1%, -1%);
  }
}

@keyframes face-nod {
  0%,
  82%,
  100% {
    translate: 0 0;
  }
  88% {
    translate: 0 3%;
  }
  94% {
    translate: 0 -1.5%;
  }
}

@keyframes inset-float {
  0%,
  100% {
    translate: 0 0;
  }
  50% {
    translate: 0 -5px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .inset,
  .inset__face {
    animation: none;
  }
}
</style>
