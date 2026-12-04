import registry from './art.generated.json'
import animationRegistry from './character-anim.generated.json'
import type { CharacterAnimationArt } from './characterAnim.types'

/** Набор v3 — основной и единственный рабочий: используются только технически принятые файлы (параметр `?art=v3` больше не нужен). Ветки старого стиля в движке пока остаются как мёртвый код. */
export const ART_V3 = true

/** Конечный реестр создаёт pnpm art:sync; черновики сюда не попадают. */
const accepted: Readonly<Record<string, string>> = registry

/** URL принятого ассета; пустой результат означает, что нужен плейсхолдер. */
export const acceptedArt = (id: string): string | undefined => accepted[id]

/** Предметные слои текущего кадра; крупные планы и непринятые арты исключены. */
export const acceptedObjects = (frame: string): `obj_${string}`[] => {
  const prefix = `${frame}_obj_`
  return Object.keys(accepted)
    .filter((id) => id.startsWith(prefix))
    .map((id) => `obj_${id.slice(prefix.length)}` as const)
}

/** Предметные слои вертикальной версии кадра (`<кадр>_p_obj_*`), имена слоёв начинаются с `p_`. */
export const acceptedPortraitObjects = (frame: string): `p_obj_${string}`[] => {
  const prefix = `${frame}_p_obj_`
  return Object.keys(accepted)
    .filter((id) => id.startsWith(prefix))
    .map((id) => `p_obj_${id.slice(prefix.length)}` as const)
}

/** Непринятые файлы получают ключ плейсхолдера и никогда не запрашиваются по сети. */
export const v3Url = (id: string): string => acceptedArt(id) ?? `placeholder:art-v3/${id}`

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

const isQuad = (value: unknown): value is readonly [number, number, number, number] =>
  Array.isArray(value) && value.length === 4 && value.every((item: unknown) => typeof item === 'number' && Number.isFinite(item))

const isPair = (value: unknown): value is readonly [number, number] =>
  Array.isArray(value) && value.length === 2 && value.every((item: unknown) => typeof item === 'number' && Number.isFinite(item))

const acceptedAnimations: Readonly<Record<string, unknown>> = animationRegistry

/** Геометрия и URL принятых анимаций; черновые позы отсутствуют в экспорте. */
export function acceptedCharacterAnimation(id: string): CharacterAnimationArt | undefined {
  if (!ART_V3) return undefined
  const raw = acceptedAnimations[id]
  if (!isRecord(raw) || typeof raw.posePeriod !== 'number' || !Number.isFinite(raw.posePeriod)
      || raw.posePeriod < 6 || raw.posePeriod > 10) return undefined
  const entry: CharacterAnimationArt = { posePeriod: raw.posePeriod }
  if (typeof raw.poseB === 'string') entry.poseB = raw.poseB
  if (typeof raw.poseGesture === 'string') entry.poseGesture = raw.poseGesture
  const face = raw.face
  if (isRecord(face) && typeof face.url === 'string' && isQuad(face.box)
      && isPair(face.grid) && face.grid[0] === 4 && face.grid[1] === 3
      && isPair(face.cellSize) && face.cellSize[0] === 320 && face.cellSize[1] === 320
      && (face.posterMouth === -1 || face.posterMouth === 4)) {
    entry.face = { url: face.url, box: face.box, grid: face.grid,
      cellSize: face.cellSize, posterMouth: face.posterMouth }
  }
  return entry.face || entry.poseB || entry.poseGesture ? entry : undefined
}
