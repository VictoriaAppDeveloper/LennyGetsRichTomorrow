/**
 * Покадровые анимации поверх слоёв v3: спрайт-лист привязан к прямоугольнику слоя и едет вместе с ним (глубина, наезд, параллакс).
 * Лист кладётся в `public/art/v3/<кадр>/<file>`; пока файла нет, слой просто не создаётся.
 * Формат листа и ТЗ на сами арты — `art-pipeline-v3/animated-art-spec.md`.
 */
export interface AnimSpec {
  id: string
  /** Кадр манги, `Frame.id`. */
  frame: string
  /** Имя файла листа в папке кадра. */
  file: string
  /** Слой, с которым анимация двигается: `mid` для предметов среднего плана и т. п. */
  layer: 'back' | 'mid' | 'near'
  /** Loaded sprite takes over motion; keep this source layer still to avoid double silhouettes. */
  stabilizeLayer?: string
  /** Registry-backed sheets are requested only after art:sync includes their acceptance. */
  requiresApproval?: boolean
  /** Прямоугольник на слое 3000×1688 в долях [x0, y0, x1, y1]; начало слева сверху. */
  box: [number, number, number, number]
  cols: number
  rows: number
  /** Сколько ячеек листа занято (с первой, слева направо, сверху вниз). */
  count: number
  fps: number
  /** Ячейка, которую видит человек с `prefers-reduced-motion`. */
  poster: number
  /** Туда-обратно вместо «по кругу»: для качания, дыхания, дыма. */
  pingPong?: boolean
}

/** Позиции `box` для предметов, уже вынесенных в `obj_*`, взяты из `objectBoxes.ts`; остальные — оценка по арту, уточнить при приёмке. */
export const ANIMS: AnimSpec[] = [
  { id: 'cover_smoke', frame: 'cover', file: 'anim_smoke.webp', layer: 'mid', box: [0.738, 0.13, 0.878, 0.37], cols: 3, rows: 2, count: 6, fps: 6, poster: 0 },
  { id: 'alarm_ring', frame: 'alarm', file: 'anim_ring.webp', layer: 'mid', box: [0.5, 0.33, 0.625, 0.55], cols: 2, rows: 2, count: 4, fps: 10, poster: 0 },
  { id: 'idea_phone_pulse', frame: 'idea', file: 'anim_phone.webp', layer: 'mid', requiresApproval: true, stabilizeLayer: 'obj_phone', box: [2217 / 3000, 966 / 1688, 2593 / 3000, 1254 / 1688], cols: 2, rows: 2, count: 4, fps: 3, poster: 0, pingPong: true },
  { id: 'friends_laundry', frame: 'friends', file: 'anim_laundry.webp', layer: 'mid', requiresApproval: true, stabilizeLayer: 'mid', box: [1500 / 3000, 608 / 1688, 1800 / 3000, 880 / 1688], cols: 2, rows: 2, count: 4, fps: 4, poster: 0, pingPong: true },
  { id: 'strategy_steam', frame: 'strategy', file: 'anim_steam.webp', layer: 'mid', box: [0.65, 0.3, 0.74, 0.48], cols: 3, rows: 2, count: 6, fps: 6, poster: 0, pingPong: true },
  { id: 'crypto_chart', frame: 'crypto', file: 'anim_chart.webp', layer: 'mid', box: [0.208, 0.226, 0.415, 0.425], cols: 3, rows: 2, count: 6, fps: 3, poster: 0 },
  { id: 'finale_ring', frame: 'finale', file: 'anim_ring.webp', layer: 'mid', box: [0.5, 0.33, 0.625, 0.55], cols: 2, rows: 2, count: 4, fps: 10, poster: 0 },
]

/** Номер ячейки на момент `time` (секунды). */
export const animCell = (a: AnimSpec, time: number, reduced: boolean): number => {
  if (reduced || a.count <= 1) return a.poster
  const step = Math.floor(time * a.fps)
  if (!a.pingPong) return step % a.count
  const period = (a.count - 1) * 2
  const i = step % period
  return i < a.count ? i : period - i
}
