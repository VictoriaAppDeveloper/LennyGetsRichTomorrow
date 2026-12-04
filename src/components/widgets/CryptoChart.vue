<script setup lang="ts">
import { computed, ref } from 'vue'
import { cryptoUi, ui } from '@/story/story.en'
import { START_BALANCE, outcome } from '@/story/outcome'

const MAX_BARS = 24
const WIN_CHANCE = 0.4

const rub = new Intl.NumberFormat('en-US', { style: 'currency', currency: ui.currency, maximumFractionDigits: 0 })

const balance = ref(START_BALANCE)
// ограничено MAX_BARS, чтобы история не росла бесконечно
const history = ref<number[]>([START_BALANCE])
const message = ref<string>(cryptoUi.hint)

const isBroke = computed(() => balance.value <= 0)
const bars = computed(() => {
  const max = Math.max(...history.value, 1)
  return history.value.map((v, i, all) => ({ h: Math.max((v / max) * 100, 2), up: v >= (all[i - 1] ?? v) }))
})

const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)] ?? ''

function trade() {
  const isWin = Math.random() < WIN_CHANCE
  const delta = Math.round(balance.value * (0.2 + Math.random() * 0.5)) + 2
  balance.value = Math.max(0, balance.value + (isWin ? delta : -delta))
  history.value = [...history.value, balance.value].slice(-MAX_BARS)
  message.value = isBroke.value ? cryptoUi.broke : pick(isWin ? cryptoUi.win : cryptoUi.lose)
  outcome.trades++
  outcome.balance = balance.value
}

function refill() {
  outcome.borrowed = true
  outcome.balance = START_BALANCE
  balance.value = START_BALANCE
  history.value = [START_BALANCE]
  message.value = cryptoUi.hint
}
</script>

<template>
  <div class="crypto">
    <p class="crypto__balance">
      {{ cryptoUi.balance }}: <b>{{ rub.format(balance) }}</b>
    </p>
    <div class="crypto__chart" aria-hidden="true">
      <span
        v-for="(bar, i) in bars"
        :key="i"
        class="crypto__bar"
        :class="{ 'crypto__bar--up': bar.up }"
        :style="{ height: `${bar.h}%` }"
      />
    </div>
    <p class="crypto__msg" aria-live="polite">{{ message }}</p>
    <button v-if="!isBroke" type="button" class="crypto__btn" @click="trade">{{ cryptoUi.action }}</button>
    <button v-else type="button" class="crypto__btn" @click="refill">{{ cryptoUi.refill }}</button>
  </div>
</template>

<style scoped>
.crypto {
  display: grid;
  gap: 0.6rem;
  width: 100%;
  color: var(--cream);
}

.crypto__balance,
.crypto__msg {
  margin: 0;
}

.crypto__balance b {
  color: var(--pink);
  font-size: 1.4rem;
}

.crypto__chart {
  display: flex;
  align-items: flex-end;
  gap: 3px;
  height: 7rem;
  border-bottom: 3px solid var(--cream);
}

.crypto__bar {
  flex: 1;
  background: var(--cream);
  transition: height 0.3s;
}

.crypto__bar--up {
  background: var(--pink);
}

.crypto__btn {
  justify-self: start;
  padding: 0.5rem 1.2rem;
  background: transparent;
  color: var(--cream);
  border: 3px solid var(--cream);
  font: inherit;
  font-weight: 800;
  text-transform: uppercase;
  cursor: pointer;
}

.crypto__btn:hover,
.crypto__btn:focus-visible {
  background: var(--pink);
  color: var(--ink);
}
</style>
