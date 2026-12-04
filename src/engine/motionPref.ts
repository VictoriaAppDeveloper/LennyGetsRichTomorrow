/**
 * Уважаем системную настройку «меньше движения», но человек может явно включить анимацию: на телефоне её часто включает
 * режим энергосбережения, и тогда пропадает весь параллакс и оживание героев без всякого объяснения.
 */
const KEY = 'motion'

const system = window.matchMedia('(prefers-reduced-motion: reduce)').matches

function override(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on' || new URLSearchParams(location.search).get('motion') === '1'
  } catch {
    return false
  }
}

/** Система просит меньше движения. */
export const SYSTEM_REDUCED = system
/** Итог: движение выключено (система просит, и человек не включил его сам). */
export const REDUCED = system && !override()

export function enableMotion(): void {
  try {
    localStorage.setItem(KEY, 'on')
  } catch {
    /* приватный режим: включим только через ?motion=1 */
  }
  location.reload()
}
