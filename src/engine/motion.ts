/**
 * Шейдерные анимации поверх существующих слоёв v3, без новых артов: дрожь, качание, пульс, глитч и «выскакивание».
 * Эффект искажает UV внутри прямоугольника слоя (`box`), с мягким краем. Прямоугольники — доли слоя 3000×1688, начало слева сверху.
 */
export type FxMode = 'shake' | 'sway' | 'pulse' | 'glitch' | 'appear'

export interface LayerFx {
  frame: string
  /** Имя слоя в кадре: `obj_alarm`, `far`, `mid`… */
  layer: string
  mode: FxMode
  box: [number, number, number, number]
  /** Рамка в вертикальной версии кадра (доли холста 1200×1800); без неё в вертикальном режиме эффект выключен. */
  pbox?: [number, number, number, number]
  /** Амплитуда: для shake/sway/glitch — доли слоя по ширине, для pulse — относительное изменение масштаба. */
  amp: number
  /** Угловая частота, рад/с (для glitch — число строк в рамке). */
  freq: number
  /** Только shake: раз во сколько секунд повторяется всплеск (звенит треть периода). */
  period?: number
}

export const FX_CODES: Record<FxMode, number> = { shake: 1, sway: 2, pulse: 3, glitch: 4, appear: 5 }

/** Слабое «кипение» контура у всех слоёв v3: смещение UV, меняющееся 8 раз в секунду, в долях слоя. */
export const BOIL_AMP = 0.0008

export const LAYER_FX: LayerFx[] = [
  { frame: 'cover', layer: 'far', mode: 'pulse', box: [0, 0, 1, 1], pbox: [0, 0, 1, 1], amp: 0.02, freq: 0.8 },
  { frame: 'alarm', layer: 'obj_alarm', mode: 'shake', box: [0.51, 0.34, 0.61, 0.55], pbox: [0.595, 0.455, 0.725, 0.565], amp: 0.0035, freq: 55, period: 2.5 },
  { frame: 'idea', layer: 'obj_phone', mode: 'pulse', box: [0.72, 0.55, 0.88, 0.76], pbox: [0.64, 0.51, 0.82, 0.62], amp: 0.03, freq: 2 },
  { frame: 'idea', layer: 'obj_idea', mode: 'appear', box: [0.37, 0.45, 0.475, 0.63], pbox: [0.3, 0.17, 0.51, 0.31], amp: 0, freq: 0 },
  { frame: 'friends', layer: 'mid', mode: 'sway', box: [0.5, 0.36, 0.6, 0.52], amp: 0.005, freq: 2.2 },
  { frame: 'strategy', layer: 'obj_napkin', mode: 'sway', box: [0.55, 0.54, 0.72, 0.67], pbox: [0.63, 0.55, 0.83, 0.63], amp: 0.004, freq: 1.6 },
  { frame: 'finale', layer: 'obj_alarm', mode: 'shake', box: [0.51, 0.34, 0.61, 0.55], pbox: [0.595, 0.455, 0.725, 0.565], amp: 0.0035, freq: 55, period: 2.5 },
]
