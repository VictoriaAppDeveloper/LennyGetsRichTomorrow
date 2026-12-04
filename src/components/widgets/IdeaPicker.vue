<script setup lang="ts">
import { computed, ref } from 'vue'
import SpeechBubble from '@/components/SpeechBubble.vue'
import { characters, ideas } from '@/story/story.en'

const emit = defineEmits<{ pick: [] }>()
const pickedId = ref<string | null>(null)
const picked = computed(() => ideas.find((idea) => idea.id === pickedId.value))
</script>

<template>
  <div class="ideas">
    <ul class="ideas__list">
      <li v-for="idea in ideas" :key="idea.id">
        <button
          type="button"
          class="ideas__btn"
          :aria-pressed="idea.id === pickedId"
          @click="pickedId = idea.id; emit('pick')"
        >
          <b>{{ idea.title }}</b>
          <small>{{ idea.pitch }}</small>
        </button>
      </li>
    </ul>

    <div v-if="picked" class="ideas__result" aria-live="polite">
      <SpeechBubble
        v-for="(line, i) in picked.reaction"
        :key="i"
        :name="characters[line.who].name"
        :tone="line.tone"
      >
        {{ line.text }}
      </SpeechBubble>
      <p class="ideas__stamp">{{ picked.verdict }}</p>
    </div>
  </div>
</template>

<style scoped>
.ideas {
  display: grid;
  gap: 0.8rem;
  width: 100%;
}

.ideas__list {
  display: grid;
  gap: 0.6rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ideas__btn {
  display: grid;
  gap: 0.15rem;
  width: 100%;
  padding: 0.6rem 0.9rem;
  text-align: left;
  background: transparent;
  color: var(--ink);
  border: 3px solid var(--ink);
  font: inherit;
  cursor: pointer;
  transition: transform 0.15s;
}

.ideas__btn:hover,
.ideas__btn:focus-visible {
  transform: translate(-2px, -2px);
  box-shadow: 4px 4px 0 var(--ink);
}

.ideas__btn[aria-pressed='true'] {
  background: var(--ink);
  color: var(--cream);
}

.ideas__result {
  display: grid;
  gap: 0.6rem;
  justify-items: start;
}

.ideas__stamp {
  margin: 0;
  padding: 0.2rem 0.6rem;
  border: 3px solid var(--pink-ink);
  color: var(--pink-ink);
  font-weight: 900;
  text-transform: uppercase;
  transform: rotate(-3deg);
}
</style>
