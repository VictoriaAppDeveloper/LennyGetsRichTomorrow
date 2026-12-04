import { FRAME_H } from './rigs'
import { LAYER_ASPECT } from './objectBoxes'

/**
 * Как кадр вписывается в экран. Широкий экран: кадр на весь экран (s = 1, как раньше).
 * Узкий (телефон в портрете): кадр остаётся «горизонтальной панелью» из своих 16:9, уменьшается до s, смещается по X к
 * фокусу и прижимается к верху; под ним остаётся место под реплики. Одна и та же формула считает сцену (WebGL) и DOM.
 * Все длины — в мировых единицах сцены (FRAME_H = высота экрана), кроме долей.
 */
export interface Fit {
  /** Масштаб кадра, 1 — на весь экран. */
  s: number
  /** Полуширина «виртуального» кадра: по ней расходятся герои и считаются слои. */
  vHalfW: number
  /** Сдвиг кадра по X и Y (вверх положительный). */
  dx: number
  dy: number
  /** Панель на экране в долях высоты экрана сверху: верх и высота. */
  bandTop: number
  bandH: number
  /** Во сколько раз герои стоят ближе друг к другу: узкая панель не вмещает широкий разброс. */
  spread: number
}

export interface MobileFraming {
  /** Точка в центре экрана, доля ширины «виртуального кадра» (по нему стоят герои; арт шире на 25%), 0..1. */
  focus?: number
  /** Какую долю ширины кадра показывать на экране (меньше — крупнее). */
  crop?: number
  /** Сколько высоты экрана оставить сверху под текст (по умолчанию — под навигацию и шапку). */
  top?: number
}

/** Доля высоты экрана над панелью: навигация и шапка кадра. */
const TOP_RESERVE = 0.15
const ART_HALF_W = (FRAME_H / 2) * LAYER_ASPECT
const DEFAULT_CROP = 0.5
const NARROW_SPREAD = 0.75

/** Минимум масштаба панели: меньше уже не читается, дальше текст сжимается и прокручивается. */
const MIN_S = 0.3

/** Грубая оценка высоты блока реплик и подписи под панелью (px): по длине текста и ширине экрана, без DOM. */
export function estimateTextHeight(
  frame: { lines?: { text: string }[]; caption?: string },
  viewW: number,
): number {
  const font = 13.6 // 0.85rem
  const charW = font * 0.56
  const lineH = font * 1.35
  const contentW = Math.min(22 * 16, viewW * 0.92) - 2 * 8 - 18 // ширина пузыря минус поля
  const perLine = Math.max(Math.floor(contentW / charW), 8)
  let total = 0
  for (const line of frame.lines ?? []) {
    total += 32 + Math.ceil(line.text.length / perLine) * lineH + 6.4
  }
  if (frame.caption) {
    const w = viewW * 0.92 - 28
    // подпись + отступ кадра под ней (5% + 1rem) и зазор до реплик
    total += 24 + Math.ceil(frame.caption.length / Math.max(Math.floor(w / charW), 8)) * lineH + 12 + 56
  }
  return total + 24
}

export function computeFit(viewW: number, viewH: number, mobile: MobileFraming = {}, textH = 0): Fit {
  const halfW = (FRAME_H / 2) * (viewW / viewH)
  const crop = mobile.crop ?? DEFAULT_CROP
  if (halfW >= crop * ART_HALF_W) {
    return { s: 1, vHalfW: halfW, dx: 0, dy: 0, bandTop: 0, bandH: 1, spread: 1 }
  }
  const wanted = halfW / (crop * ART_HALF_W)
  const focus = mobile.focus ?? 0.5
  const top = mobile.top ?? TOP_RESERVE
  // панель не должна отнимать место у реплик: уменьшаем её, пока текст не поместится под ней
  const s = Math.min(wanted, Math.max(1 - top - textH / viewH - 0.02, MIN_S))
  const slack = Math.max(s * ART_HALF_W - halfW, 0)
  const dx = Math.min(Math.max(-(focus - 0.5) * 2 * ART_HALF_W * s, -slack), slack)
  const dy = FRAME_H * (0.5 - top - s / 2)
  return { s, vHalfW: ART_HALF_W, dx, dy, bandTop: top, bandH: s, spread: NARROW_SPREAD }
}
