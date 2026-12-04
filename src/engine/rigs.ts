import type { CharId, Mood } from '@/story/story.types'
import { ART_V3, acceptedArt, acceptedObjects, acceptedPortraitObjects, v3Url } from './art'

export const ART_BASE = '/art'

/** Высота одного кадра в мировых единицах; ширина = высота × соотношение сторон окна. */
export const FRAME_H = 10

/** Доля высоты кадра, которую занимает персонаж. */
export const ACTOR_HEIGHT = 0.88

/** Настройки деформации и области лица. Все значения — доли картинки (uv, начало внизу слева). */
export interface Rig {
  /** Прямоугольник лица [x0, y0, x1, y1], который подменяется картинкой-вариацией. */
  faceBox: [number, number, number, number]
  /** Шея — ось поворота головы. */
  neck: [number, number]
  /** Линия бёдер: ниже — ноги, выше — корпус. */
  hip: number
}

const rig = (faceBox: Rig['faceBox']): Rig => ({ faceBox, neck: [0.5, 0.83], hip: 0.5 })

/** Подогнано под арты из game_art_complete: faceBox — по голове на pose.webp с небольшим запасом. */
export const RIGS: Record<CharId, Rig> = {
  lyokha: rig([0.45, 0.83, 0.64, 0.94]),
  gosha: rig([0.4, 0.83, 0.62, 0.95]),
  dima: rig([0.4, 0.83, 0.62, 0.94]),
  sanya: rig([0.44, 0.84, 0.61, 0.93]),
}

export type BgLayer = 'far' | 'back' | 'mid' | 'near' | 'fore' | `obj_${string}`

/** Расстояние камеры до плоскости персонажей (z = 0). По нему подбирается угол обзора: кадр ровно по высоте экрана. */
export const CAMERA_DISTANCE = 20
/** Размах покачивания камеры за курсором, в мировых единицах. Смещение слоёв получается из их глубины z. */
export const SWAY_X = 2.5
export const SWAY_Y = 0.8

/**
 * Слои фона в 3D: z — глубина (персонажи на 0), depth — насколько слой «прилипает» к камере при скролле,
 * zoom — наезд слоя, пока кадр приходит на экран (ближний слой увеличивается сильнее).
 */
export const BG_LAYERS: { name: BgLayer; depth: number; zoom: number; z: number }[] = [
  { name: 'far', depth: 0.3, zoom: 0.03, z: -8 },
  ...(ART_V3 ? [{ name: 'back' as const, depth: 0.22, zoom: 0.05, z: -5 }] : []),
  { name: 'mid', depth: 0.12, zoom: 0.07, z: -3 },
  { name: 'near', depth: -0.15, zoom: 0.14, z: 4 },
]

/** Поза v3 не использует варианты лица от старого персонажа. */
export const poseUrl = (id: CharId) => ART_V3 ? v3Url(`${id}_pose`) : `${ART_BASE}/${id}/pose.webp`
export const faceUrl = (id: CharId, mood: Mood) => `${ART_BASE}/${id}/face_${mood}.webp`
/** Врезка v3 — самостоятельный крупный план, а не полноразмерная поза. */
export const insetUrl = (id: CharId, mood: Mood) => ART_V3
  ? acceptedArt(`inset_${id}_${mood}`)
  : faceUrl(id, mood)
/** Слои v3 хранятся непосредственно в папке сцены. */
export const layerUrl = (frame: string, layer: BgLayer | string) => ART_V3
  ? v3Url(`${frame}_${layer}`)
  : `${ART_BASE}/frames/${frame}/${layer}.webp`

/**
 * Кадры, где мелкие предметы слоя `mid` нарисованы стоящими на объектах слоя `back` (дымоходы и антенны на крышах):
 * при разной глубине они «отклеиваются» от крыш, когда камера качается за курсором, поэтому mid едет вместе с back.
 */
const MID_LOCKED_TO_BACK = new Set(['cover'])

/** Принятые предметы движутся вместе с мебелью; передний слой добавляется после них. */
export const frameLayers = (frame: string) => {
  if (!ART_V3) return BG_LAYERS

  const back = BG_LAYERS.find((l) => l.name === 'back')!
  const layers = BG_LAYERS.flatMap((l) => {
    const layer = l.name === 'mid' && MID_LOCKED_TO_BACK.has(frame) ? { ...l, depth: back.depth, zoom: back.zoom, z: back.z } : l
    if (layer.name !== 'mid') return [layer]
    const objects = acceptedObjects(frame)
    return [layer, ...objects.map((name) => ({ ...layer, name }))]
  })
  return acceptedArt(`${frame}_fore`)
    ? [...layers, { name: 'fore' as const, depth: -0.2, zoom: 0.16, z: 6 }]
    : layers
}

/**
 * Слои вертикального набора кадра: far, mid (+ предметы на глубине mid), near. Параметры глубины те же, что у горизонтальных.
 * Имена слоёв с префиксом `p_`, файлы `<кадр>_p_<слой>`.
 */
export const portraitLayers = (frame: string): { name: string; depth: number; zoom: number; z: number }[] => {
  const by = (name: BgLayer) => BG_LAYERS.find((l) => l.name === name)!
  const mid = by('mid')
  return [
    { ...by('far'), name: 'p_far' },
    { ...mid, name: 'p_mid' },
    ...acceptedPortraitObjects(frame).map((name) => ({ ...mid, name })),
    { ...by('near'), name: 'p_near' },
  ]
}
