import assert from 'node:assert/strict'
import test from 'node:test'
import {
  activeFrameIndex, blinkCell, blinkPeriod, characterAnimationSample, poseMix, SpeechTimeline,
} from './characterAnims.ts'

test('text and speech share exact half-frame boundaries and clamped scroll targets', () => {
  for (const [scroll, expected] of [[-10, 0], [0.4999, 0], [0.5, 1], [0.6, 1],
    [1.4999, 1], [1.5, 2], [20, 2], [NaN, 0]]) {
    assert.equal(activeFrameIndex(scroll, 3), expected)
  }
})

test('each hero has a deterministic 3–6 second blink with the full sequence', () => {
  const periods = []
  for (const id of ['lyokha', 'gosha', 'dima', 'sanya']) {
    const period = blinkPeriod(id)
    periods.push(period)
    assert.ok(period >= 3 && period <= 6)
    assert.equal(period, blinkPeriod(id))
    const seed = (period - 3) / 3
    const end = period - seed * (period - 0.2)
    assert.deepEqual([-0.25, -0.175, -0.1, -0.025, 0.025].map((t) => blinkCell(end + t, id)),
      [0, 1, 2, 1, 0])
    // Sample a complete cycle: 0.1 s squint and 0.1 s closed, ± one sample.
    const counts = [0, 0, 0]
    const steps = 10000
    for (let i = 0; i < steps; i++) counts[blinkCell(i * period / steps, id)]++
    for (const cell of [1, 2]) assert.ok(Math.abs(counts[cell] * period / steps - 0.1) < 0.002)
  }
  assert.equal(new Set(periods).size, 4)
})

test('speech plays exactly two four-cell cycles and rests after the line', () => {
  const speech = new SpeechTimeline([0])
  speech.setActive(true, 10)
  assert.deepEqual(Array.from({ length: 8 }, (_, i) => speech.mouthCell(10 + (i + 0.5) / 6)),
    [8, 9, 10, 11, 8, 9, 10, 11])
  assert.equal(speech.mouthCell(10 + 8 / 6 + 0.001), 4)
  assert.equal(speech.mouthCell(100), 4)
  assert.equal(speech.mouthCell(9), 4)
})

test('matching line indexes preserve frame order and leave rest gaps', () => {
  const firstHero = new SpeechTimeline([0, 2])
  const secondHero = new SpeechTimeline([1])
  firstHero.setActive(true, 0)
  secondHero.setActive(true, 0)
  assert.equal(firstHero.mouthCell(0.01), 8)
  assert.equal(secondHero.mouthCell(0.01), 4)
  assert.equal(firstHero.mouthCell(1.5), 4)
  assert.equal(secondHero.mouthCell(1.61), 8)
  assert.equal(firstHero.mouthCell(3.21), 8)
  assert.equal(secondHero.mouthCell(3.21), 4)
  assert.equal(new SpeechTimeline([]).mouthCell(1), 4)
})

test('active updates never restart speech; exit closes and re-entry replays', () => {
  const speech = new SpeechTimeline([0])
  speech.setActive(true, 10)
  speech.setActive(true, 10.5)
  assert.equal(speech.mouthCell(10.6), 11)
  speech.setActive(false, 10.6)
  assert.equal(speech.mouthCell(10.6), 4)
  speech.setActive(true, 20)
  assert.equal(speech.mouthCell(20.01), 8)
  speech.setActive(true, 100)
  assert.equal(speech.mouthCell(100), 4)
})

test('gesture eases in, holds through both mouth cycles and eases back once', () => {
  const speech = new SpeechTimeline([0])
  speech.setActive(true, 10)
  const duration = 8 / 6
  for (const [local, expected] of [[0, 0], [0.1, 0.5], [0.2, 1],
    [duration, 1], [duration + 0.125, 0.5], [duration + 0.25, 0], [100, 0]]) {
    assert.ok(Math.abs(speech.gestureMix(10 + local) - expected) < 1e-10)
  }
  assert.equal(speech.gestureMix(9), 0)
  assert.equal(speech.mouthCell(10 + duration + 0.125), 4)
})

test('gestures follow only matching lines with rest gaps and no trailing loop', () => {
  const firstHero = new SpeechTimeline([0, 2])
  const secondHero = new SpeechTimeline([1])
  firstHero.setActive(true, 0)
  secondHero.setActive(true, 0)
  for (const [time, first, second] of [[0.3, 1, 0], [1.59, 0, 0],
    [1.9, 0, 1], [3.19, 0, 0], [3.5, 1, 0], [4.79, 0, 0], [100, 0, 0]]) {
    assert.equal(firstHero.gestureMix(time), first)
    assert.equal(secondHero.gestureMix(time), second)
  }
  const silent = new SpeechTimeline([])
  silent.setActive(true, 0)
  assert.equal(silent.gestureMix(0.3), 0)
})

test('gesture entry stays fixed, exit resets immediately and re-entry replays', () => {
  const speech = new SpeechTimeline([0])
  assert.equal(speech.gestureMix(0.3), 0)
  speech.setActive(true, 10)
  speech.setActive(true, 10.3)
  assert.equal(speech.gestureMix(10.3), 1)
  speech.setActive(false, 10.3)
  assert.equal(speech.gestureMix(10.3), 0)
  speech.setActive(true, 20)
  assert.equal(speech.gestureMix(20), 0)
  assert.ok(Math.abs(speech.gestureMix(20.1) - 0.5) < 1e-10)
  speech.setActive(true, 100)
  assert.equal(speech.gestureMix(100), 0)
})

test('gesture samples remain finite and bounded, and reduced motion always disables them', () => {
  const speech = new SpeechTimeline([0, 2])
  speech.setActive(true, 0)
  const times = [-1e6, -1, 1e12, Number.MAX_VALUE, NaN, Infinity,
    ...Array.from({ length: 501 }, (_, index) => index / 100)]
  for (const time of times) {
    const mix = speech.gestureMix(time)
    assert.ok(Number.isFinite(mix) && mix >= 0 && mix <= 1)
    assert.equal(speech.gestureMix(time, true), 0)
  }
})

test('reduced motion disables every animation sample and retains base poster', () => {
  for (const time of [-1, 0, 0.1, 100, 1e12]) {
    assert.deepEqual(characterAnimationSample(time, 'gosha', 11, 7, true),
      { eyes: -1, mouth: -1, pose: 0, motionTime: 0 })
  }
})

test('pose crossfade has safe periods, starts at A, reaches B and returns', () => {
  for (const requested of [-10, 0, 6, 7.5, 10, 50, NaN, Infinity]) {
    const period = Number.isFinite(requested) ? Math.min(10, Math.max(6, requested)) : 8
    assert.equal(poseMix(0, requested), 0)
    assert.equal(poseMix(period / 2, requested), 1)
    assert.equal(poseMix(period, requested), 0)
    assert.equal(poseMix(period / 2, requested, true), 0)
  }
})

test('negative, nonfinite and large elapsed times produce finite bounded values', () => {
  for (const time of [-1e6, -1, 0, 1e12, Number.MAX_VALUE, NaN, Infinity]) {
    const speech = new SpeechTimeline([0, 1])
    speech.setActive(true, time)
    const sample = characterAnimationSample(time, 'lyokha', speech.mouthCell(time), 8, false)
    assert.ok([0, 1, 2].includes(sample.eyes))
    assert.ok([4, 8, 9, 10, 11].includes(sample.mouth))
    assert.ok(Number.isFinite(sample.pose) && sample.pose >= 0 && sample.pose <= 1)
    assert.ok(Number.isFinite(sample.motionTime) && sample.motionTime >= 0)
  }
})
