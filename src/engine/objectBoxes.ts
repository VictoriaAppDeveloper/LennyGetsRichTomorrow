import { acceptedArt } from './art'
import { CANVAS_H, CANVAS_W, PORTRAIT_BOXES_PX } from './portrait'

/** Исходный размер слоёв v3, пиксели. */
const W = 3000
const H = 1688

/** Рамки предметов [x0, y0, x1, y1] в пикселях слоя: непрозрачные пиксели `obj_*.webp`. */
const BOXES_PX: Record<string, [number, number, number, number]> = {
  alarm_obj_alarm: [1581, 626, 1792, 894],
  idea_obj_phone: [2216, 965, 2593, 1254],
  strategy_obj_napkin: [1714, 949, 2090, 1104],
  crypto_obj_monitor: [573, 334, 1288, 838],
}

/** Соотношение сторон слоёв: нужно CSS, чтобы повторить «cover» из FrameView. */
export const LAYER_ASPECT = W / H

/** Рамка предмета в долях слоя, либо undefined, если предмет или его крупный план не приняты. `portrait` — вертикальный набор. */
export const objectBox = (frame: string, obj: string, dive: string, portrait = false) => {
  const box = (portrait ? PORTRAIT_BOXES_PX : BOXES_PX)[`${frame}_${obj}`]
  const objId = portrait ? `${frame}_p_${obj}` : `${frame}_${obj}`
  if (!box || !acceptedArt(objId) || !acceptedArt(`${frame}_${dive}`)) return undefined
  const [x0, y0, x1, y1] = box
  const [w, h] = portrait ? [CANVAS_W, CANVAS_H] : [W, H]
  return { x0: x0 / w, y0: y0 / h, x1: x1 / w, y1: y1 / h }
}

/** «Экран» крупного плана [x0, y0, x1, y1] в долях картинки: пустая поверхность, куда ложится виджет или текст. */
const SLOTS: Record<string, [number, number, number, number]> = {
  alarm_dive_alarm: [0.4, 0.42, 0.6, 0.78],
  idea_dive_phone: [0.33, 0.1, 0.69, 0.92],
  strategy_dive_napkin: [0.1, 0.14, 0.9, 0.86],
  crypto_dive_monitor: [0.07, 0.12, 0.93, 0.9],
}

export const diveSlot = (frame: string, dive: string) => {
  const s = SLOTS[`${frame}_${dive}`]
  return s ? { x0: s[0], y0: s[1], x1: s[2], y1: s[3] } : undefined
}

export const diveUrl = (frame: string, dive: string) => acceptedArt(`${frame}_${dive}`)
