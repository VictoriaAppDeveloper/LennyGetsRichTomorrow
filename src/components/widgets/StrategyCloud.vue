<script setup lang="ts">
import { computed, ref } from 'vue'
import { strategySteps, strategyUi } from '@/story/story.en'

const revealed = ref(0)
const isDone = computed(() => revealed.value >= strategySteps.length)
</script>

<template>
  <div class="strategy">
    <ol class="strategy__steps" aria-live="polite">
      <li v-for="(step, i) in strategySteps.slice(0, revealed)" :key="i" class="strategy__cloud">
        {{ step }}
      </li>
    </ol>
    <button v-if="!isDone" type="button" class="strategy__btn" @click="revealed++">
      {{ strategyUi.reveal }}
    </button>
    <p v-else class="strategy__done">{{ strategyUi.done }}</p>
  </div>
</template>

<style scoped>
.strategy {
  display: grid;
  gap: 0.6rem;
  justify-items: start;
}

.strategy__steps {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.strategy__cloud {
  padding: 0.3rem 0.9rem;
  background: var(--cream);
  color: var(--ink);
  border: 3px dashed var(--ink);
  border-radius: 2rem;
  font-weight: 800;
  animation: pop 0.35s ease-out;
}

.strategy__btn {
  padding: 0.5rem 1rem;
  background: var(--ink);
  color: var(--cream);
  border: 3px solid var(--cream);
  font: inherit;
  font-weight: 800;
  text-transform: uppercase;
  cursor: pointer;
}

.strategy__done {
  margin: 0;
  font-weight: 900;
  text-transform: uppercase;
}

@keyframes pop {
  from {
    opacity: 0;
    transform: scale(0.6);
  }
}

@media (prefers-reduced-motion: reduce) {
  .strategy__cloud {
    animation: none;
  }
}
</style>
