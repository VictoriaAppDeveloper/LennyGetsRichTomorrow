/** Pure visual timing; seconds throughout, independent of rendering and audio. */
const MOUTH_FPS = 6
const MOUTH_FRAMES = 8
const SPEECH_DURATION = MOUTH_FRAMES / MOUTH_FPS
const LINE_SPACING = 1.6
const GESTURE_IN = 0.2
const GESTURE_OUT = 0.25
const BLINK_DURATION = 0.2
const REST_MOUTH = 4

const seconds = (time: number): number => Number.isFinite(time) ? Math.max(0, time) : 0
const smooth = (fraction: number): number => fraction * fraction * (3 - 2 * fraction)

/** Shared by DOM text and actor speech; use the raw scroll target. */
export function activeFrameIndex(scroll: number, count: number): number {
  return Math.min(Math.max(Math.round(Number.isFinite(scroll) ? scroll : 0), 0), Math.max(0, count - 1))
}

function heroSeed(id: string): number {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  return (hash % 997) / 997
}

/** Deterministic per-character blink spacing, between three and six seconds. */
export function blinkPeriod(id: string): number {
  return 3 + heroSeed(id) * 3
}

/** Open → squint → closed → squint → open, with a 0.2-second blink. */
export function blinkCell(time: number, id: string): number {
  const period = blinkPeriod(id)
  const phase = (seconds(time) + heroSeed(id) * (period - BLINK_DURATION)) % period
  const remaining = period - phase
  if (remaining > BLINK_DURATION) return 0
  if (remaining > BLINK_DURATION * 0.75) return 1
  if (remaining > BLINK_DURATION * 0.25) return 2
  return 1
}

/** A→B→A crossfade, with a safe six-to-ten-second period. */
export function poseMix(time: number, period: number, reduced = false): number {
  if (reduced) return 0
  const safePeriod = Number.isFinite(period) ? Math.min(10, Math.max(6, period)) : 8
  return (1 - Math.cos((seconds(time) % safePeriod) / safePeriod * Math.PI * 2)) / 2
}

/** One finite schedule per actor, reset on exit and replayed only on re-entry. */
export class SpeechTimeline {
  private enteredAt: number | null = null
  private readonly starts: readonly number[]

  constructor(lineIndexes: readonly number[]) {
    // No audio or line durations exist: use fixed visual timing, not text length.
    this.starts = lineIndexes.map((index) => index * LINE_SPACING)
  }

  /** Repeated active updates preserve the original entry time. */
  setActive(active: boolean, time: number): void {
    if (!active) this.enteredAt = null
    else if (this.enteredAt === null) this.enteredAt = seconds(time)
  }

  /** Two four-cell cycles per matching line, then the approved closed mouth. */
  mouthCell(time: number): number {
    if (this.enteredAt === null) return REST_MOUTH
    const elapsed = seconds(time) - this.enteredAt
    for (const start of this.starts) {
      const local = elapsed - start
      if (local >= 0 && local < SPEECH_DURATION) {
        return 8 + Math.floor(local * MOUTH_FPS) % 4
      }
    }
    return REST_MOUTH
  }

  /** Ease into a matching line's gesture, hold through speech, then return once. */
  gestureMix(time: number, reduced = false): number {
    if (reduced || this.enteredAt === null) return 0
    const elapsed = seconds(time) - this.enteredAt
    for (const start of this.starts) {
      const local = elapsed - start
      if (local < 0 || local >= SPEECH_DURATION + GESTURE_OUT) continue
      if (local < GESTURE_IN) return smooth(local / GESTURE_IN)
      if (local <= SPEECH_DURATION) return 1
      return 1 - smooth((local - SPEECH_DURATION) / GESTURE_OUT)
    }
    return 0
  }
}

/** Reduced motion retains the original poster, including its original mouth. */
export function characterAnimationSample(time: number, id: string, mouth: number,
                                         period: number, reduced: boolean) {
  return {
    eyes: reduced ? -1 : blinkCell(time, id),
    mouth: reduced ? -1 : mouth,
    pose: poseMix(time, period, reduced),
    motionTime: reduced ? 0 : seconds(time),
  }
}
