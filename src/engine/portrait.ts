import { ART_V3, acceptedArt } from './art'
import { FRAME_H } from './rigs'
import type { CharId } from '@/story/story.types'

/**
 * Вертикальный режим для телефона: кадр рисуется из отдельного набора 1200×1800 (`<кадр>_p_far/mid/near`, `p_obj_*`),
 * фон на весь экран. Нет набора или экран широкий — работает обычный режим (см. engine/fit.ts).
 * Источник цифр: `art-pipeline-v3/scene-layouts/<кадр>-portrait-v001.json`.
 */
export const CANVAS_W = 1200
export const CANVAS_H = 1800
export const CANVAS_ASPECT = CANVAS_W / CANVAS_H

/** Вертикальный режим включается на экранах уже этого соотношения сторон (ширина / высота). */
const PORTRAIT_MAX_ASPECT = 0.75
/** Запас холста по высоте: слои чуть больше экрана, чтобы покачивание камеры не открывало края. */
export const PORTRAIT_OVERSCAN = 1.05
/** Линия земли (низ позы героя) на холсте, доля высоты; в зонах ТЗ — 80% плюс пара пикселей запаса под ступнями. */
const FEET_Y = 1446 / CANVAS_H

export const portraitAvailable = (frame: string): boolean =>
  ART_V3 && ['far', 'mid', 'near'].every((layer) => acceptedArt(`${frame}_p_${layer}`) !== undefined)

export const usePortrait = (frame: string, viewW: number, viewH: number): boolean =>
  viewW / viewH < PORTRAIT_MAX_ASPECT && portraitAvailable(frame)

/** Где стоит герой в вертикальной сцене: центр по X (пиксели холста) и высота позы (доля высоты холста). */
export interface PortraitActor {
  x: number
  h: number
  /** Линия ног, доля высоты холста (по умолчанию общая 0.8): ближний к камере герой стоит ниже и выглядит крупнее. */
  feet?: number
}

/** Позиции героев по layout-файлам принятых сцен: ноги на линии земли, масштаб по числу героев (1 — 0.5, 2 — 0.43, 3 — 0.35). */
export const PORTRAIT_ACTORS: Record<string, Partial<Record<CharId, PortraitActor>>> = {
  cover: { lyokha: { x: 700, h: 0.47 } },
  alarm: { lyokha: { x: 432, h: 0.47 } },
  idea: { lyokha: { x: 500, h: 0.47 } },
  friends: { gosha: { x: 375, h: 0.38 }, dima: { x: 610, h: 0.38 }, sanya: { x: 835, h: 0.38 } },
  strategy: { gosha: { x: 340, h: 0.42 }, lyokha: { x: 600, h: 0.42 } },
  // Лёха один, справа от монитора
  crypto: { lyokha: { x: 800, h: 0.47 } },
  // та же комната, что в «Подъёме»: трое чуть меньше и сдвинуты влево, чтобы не закрывать будильник на тумбочке (x 741-853)
  // Гоша на переднем плане и крупнее остальных: раздетый он должен читаться сразу
  finale: { gosha: { x: 320, h: 0.5, feet: 0.84 }, lyokha: { x: 555, h: 0.38 }, dima: { x: 715, h: 0.35 } },
}

/** Рамки предметов [x0, y0, x1, y1] в пикселях холста 1200×1800 (непрозрачные пиксели `p_obj_*`). */
export const PORTRAIT_BOXES_PX: Record<string, [number, number, number, number]> = {
  alarm_obj_alarm: [741, 839, 853, 979],
  idea_obj_phone: [792, 948, 967, 1085],
  idea_obj_idea: [394, 335, 579, 518],
  strategy_obj_napkin: [780, 1029, 963, 1109],
  crypto_obj_monitor: [266, 375, 672, 717],
  finale_obj_alarm: [741, 838, 852, 978],
  finale_obj_can: [690, 882, 732, 973],
}

/** Пиксельная рамка → доли холста. */
export const px = (b: readonly [number, number, number, number]): [number, number, number, number] =>
  [b[0] / CANVAS_W, b[1] / CANVAS_H, b[2] / CANVAS_W, b[3] / CANVAS_H]

/**
 * Геометрия вертикального холста на экране: холст «cover» по высоте (по ширине, если экран шире холста), по центру.
 * Все длины — в мировых единицах сцены (FRAME_H = высота экрана); `x(px)`, `y(py)` переводят пиксели холста в мир.
 */
export interface PortraitGeom {
  /** Полуширина экрана в мире. */
  halfW: number
  /** Высота и ширина холста в мире (с запасом). */
  height: number
  width: number
  x: (pxX: number) => number
  y: (pxY: number) => number
  /** Низ позы героя в мире. */
  feetY: number
  /** Длина в мире по высоте холста: доля высоты холста → мир. */
  len: (fraction: number) => number
}

export function portraitGeom(viewW: number, viewH: number): PortraitGeom {
  const halfW = (FRAME_H / 2) * (viewW / viewH)
  const height = Math.max(FRAME_H, (halfW * 2) / CANVAS_ASPECT) * PORTRAIT_OVERSCAN
  const width = height * CANVAS_ASPECT
  const y = (pxY: number) => (0.5 - pxY / CANVAS_H) * height
  return {
    halfW,
    height,
    width,
    x: (pxX) => (pxX / CANVAS_W - 0.5) * width,
    y,
    feetY: y(FEET_Y * CANVAS_H),
    len: (fraction) => fraction * height,
  }
}

/** Ориентиры анимаций в вертикальной сцене (доли холста). Листы те же, что и в горизонтальной версии. */
export const PORTRAIT_ANIM_BOXES: Record<string, [number, number, number, number]> = {
  cover_smoke: [0.735, 0.3344, 0.8892, 0.4333],
  alarm_ring: [0.58, 0.445, 0.748, 0.556],
  finale_ring: [0.58, 0.445, 0.748, 0.556],
  idea_phone_pulse: px([792, 948, 967, 1085]),
  friends_laundry: [0.4417, 0.3406, 0.6017, 0.4239],
  strategy_steam: px([781, 786, 931, 955]),
  crypto_chart: px([292, 399, 655, 629]),
}

/** Прямоугольник статической ткани на `p_mid` у «Друзей», который вырезается под анимацию белья (доли холста). */
export const FRIENDS_LAUNDRY_CUT = px([558, 625, 706, 752])
