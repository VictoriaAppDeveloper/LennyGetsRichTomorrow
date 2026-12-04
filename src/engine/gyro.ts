/**
 * Наклон телефона как «курсор» для параллакса. Возвращает те же -1..1, что и указатель мыши.
 * Источник: событие `deviceorientation` (beta — наклон вперёд-назад, gamma — влево-вправо, в градусах), только HTTPS.
 * На iOS 13+ нужен явный жест пользователя: `DeviceOrientationEvent.requestPermission()`.
 */

/** Наклон на столько градусов от «нейтрали» даёт полный размах параллакса (-1..1). */
const RANGE_DEG = 14
/** Нейтраль плавно следует за хваткой: постоянная времени, в событиях (~60 Гц → около 4 с). */
const RECENTER = 0.004
/** Знаки подобраны «на глаз»: наклон вправо двигает камеру вправо, как курсор. */
const SIGN_X = 1
const SIGN_Y = -1

type PermissionedEvent = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> }

const clamp = (v: number) => Math.min(Math.max(v, -1), 1)

/** Для диагностики (`?gyro=debug`): сколько событий пришло и последние углы. */
export const gyroStats = { events: 0, beta: 0, gamma: 0 }

/** Есть ли смысл предлагать наклон: безопасный контекст, поддержка API и сенсорное устройство (или явный `?gyro=1`). */
export function gyroAvailable(): boolean {
  if (typeof window === 'undefined' || !window.isSecureContext || typeof DeviceOrientationEvent === 'undefined') return false
  return new URLSearchParams(location.search).has('gyro') || window.matchMedia('(pointer: coarse)').matches
}

/** iOS: разрешение запрашивается только по жесту (тап по кнопке). */
export function gyroNeedsPermission(): boolean {
  return typeof (DeviceOrientationEvent as PermissionedEvent).requestPermission === 'function'
}

/** Вызывать из обработчика тапа. true — доступ дан. */
export async function requestGyroPermission(): Promise<boolean> {
  const ask = (DeviceOrientationEvent as PermissionedEvent).requestPermission
  if (!ask) return true
  try {
    return (await ask.call(DeviceOrientationEvent)) === 'granted'
  } catch {
    return false
  }
}

function screenAngle(): number {
  return screen.orientation?.angle ?? 0
}

/** Подписка на наклон. Возвращает функцию отписки. */
export function startGyro(onTilt: (x: number, y: number) => void): () => void {
  let baseA: number | null = null
  let baseB: number | null = null
  const handler = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return
    gyroStats.events++
    gyroStats.beta = e.beta
    gyroStats.gamma = e.gamma
    // оси привязаны к корпусу: при повороте экрана меняем их местами
    let a = e.gamma
    let b = e.beta
    switch (screenAngle()) {
      case 90: [a, b] = [e.beta, -e.gamma]; break
      case 180: [a, b] = [-e.gamma, -e.beta]; break
      case 270: [a, b] = [-e.beta, e.gamma]; break
    }
    if (baseA === null || baseB === null) {
      baseA = a
      baseB = b
    }
    baseA += (a - baseA) * RECENTER
    baseB += (b - baseB) * RECENTER
    onTilt(clamp(((a - baseA) / RANGE_DEG) * SIGN_X), clamp(((b - baseB) / RANGE_DEG) * SIGN_Y))
  }
  const reset = () => {
    baseA = baseB = null
  }
  window.addEventListener('deviceorientation', handler)
  screen.orientation?.addEventListener('change', reset)
  return () => {
    window.removeEventListener('deviceorientation', handler)
    screen.orientation?.removeEventListener('change', reset)
  }
}
