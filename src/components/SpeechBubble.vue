<script setup lang="ts">
import type { Tone } from '@/story/story.types'

defineProps<{ name: string; tone?: Tone }>()
</script>

<template>
  <p class="bubble" :class="`bubble--${tone ?? 'say'}`">
    <b class="bubble__name">{{ name }}</b>
    <slot />
  </p>
</template>

<style scoped>
.bubble {
  position: relative;
  margin: 0;
  padding: 0.7rem 1rem;
  max-width: 22rem;
  background: var(--cream);
  color: var(--ink);
  border: 3px solid var(--ink);
  border-radius: 1.1rem 1.1rem 1.1rem 0.2rem;
  font-weight: 700;
  line-height: 1.25;
  box-shadow: 4px 4px 0 var(--ink);
}

.bubble__name {
  display: block;
  font-size: 0.7rem;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  opacity: 0.6;
}

.bubble--think {
  border-radius: 2rem;
  border-style: dashed;
}

.bubble--shout {
  background: var(--pink);
  font-size: 1.2rem;
  text-transform: uppercase;
  border-radius: 0.3rem;
  transform: rotate(-2deg);
}
</style>
